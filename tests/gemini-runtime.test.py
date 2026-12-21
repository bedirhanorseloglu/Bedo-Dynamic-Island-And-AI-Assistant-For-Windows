"""Black-box & regression tests for Bedo Gemini runtime modules.

Covers:
- `rag/llm_client.py` (default model, ranking, auth-before-404 precedence, key-scoped caches, all-cooldown probe)
- `actions/screen_vision.py` & `actions/webcam_vision.py` (canonical VISION_MODELS, immediate 404 fallback without sleep, auth fail-fast)
- `main.py` (`LIVE_MODEL` default and `BEDO_LIVE_MODEL` override)
"""

from __future__ import annotations

import importlib.util
import io
import json
import os
import sys
import tempfile
import types
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

RUNTIME_DIR = Path(__file__).resolve().parent.parent / "electron" / "bedo-runtime"
if str(RUNTIME_DIR) not in sys.path:
    sys.path.insert(0, str(RUNTIME_DIR))


def _ensure_google_genai_stub() -> None:
    """Install lightweight google.genai stubs only if the SDK is absent in system Python."""
    try:
        from google import genai as _g  # noqa: F401
        from google.genai import errors as _e, types as _t  # noqa: F401
        return
    except Exception:
        pass

    class _ServerError(Exception):
        pass

    class _ClientError(Exception):
        pass

    class _APIError(Exception):
        pass

    errors_mod = types.ModuleType("google.genai.errors")
    errors_mod.ServerError = _ServerError
    errors_mod.ClientError = _ClientError
    errors_mod.APIError = _APIError

    types_mod = types.ModuleType("google.genai.types")
    types_mod.Part = types.SimpleNamespace(
        from_text=lambda text="": {"text": text},
        from_bytes=lambda data=b"", mime_type="image/png": {"data": data, "mime_type": mime_type},
    )
    types_mod.GenerateContentConfig = lambda **kwargs: kwargs

    genai_mod = types.ModuleType("google.genai")
    genai_mod.Client = lambda api_key="": types.SimpleNamespace(models=types.SimpleNamespace())
    genai_mod.errors = errors_mod
    genai_mod.types = types_mod

    google_mod = sys.modules.get("google")
    if google_mod is None:
        google_mod = types.ModuleType("google")
        sys.modules["google"] = google_mod
    google_mod.genai = genai_mod
    sys.modules["google.genai"] = genai_mod
    sys.modules["google.genai.errors"] = errors_mod
    sys.modules["google.genai.types"] = types_mod


_ensure_google_genai_stub()

from actions import screen_vision, webcam_vision  # noqa: E402
from rag import llm_client  # noqa: E402
from rag.config import ProviderKeys  # noqa: E402


class _FakeHTTPResponse:
    def __init__(self, payload: dict) -> None:
        self._body = json.dumps(payload).encode("utf-8")

    def read(self) -> bytes:
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False


def _make_http_error(url: str, code: int, body: str) -> urllib.error.HTTPError:
    return urllib.error.HTTPError(
        url=url,
        code=code,
        msg=f"HTTP {code}",
        hdrs=None,  # type: ignore[arg-type]
        fp=io.BytesIO(body.encode("utf-8")),
    )


class RagLlmClientGeminiTests(unittest.TestCase):
    def setUp(self) -> None:
        llm_client.clear_llm_caches()

    def tearDown(self) -> None:
        llm_client.clear_llm_caches()

    def test_canonical_defaults_and_model_ranking(self) -> None:
        self.assertEqual(llm_client.DEFAULT_GEMINI_MODEL, "gemini-3.5-flash-lite")
        self.assertEqual(
            llm_client._GEMINI_FALLBACK_CHAIN,
            (
                "gemini-3.5-flash-lite",
                "gemini-flash-lite-latest",
                "gemini-flash-latest",
                "gemini-2.5-flash-lite",
                "gemini-2.5-flash",
            ),
        )
        self.assertEqual(
            llm_client._PREFERRED_FAST_GEMINI,
            (
                "gemini-3.5-flash-lite",
                "gemini-flash-lite-latest",
                "gemini-flash-latest",
            ),
        )

        # Empty input returns fallback chain
        self.assertEqual(llm_client.rank_gemini_models([]), list(llm_client._GEMINI_FALLBACK_CHAIN))

        # 3.x / 4.x models rank ahead of 2.5-*, -latest aliases are kept, 1.x/2.0/excluded are filtered
        ranked = llm_client.rank_gemini_models(
            [
                "models/gemini-1.5-flash",
                "models/gemini-2.0-flash",
                "models/gemini-2.0-flash-lite",
                "models/gemini-embedding-001",
                "models/gemini-2.5-flash-native-audio-latest",
                "models/gemini-2.5-flash",
                "models/gemini-2.5-flash-lite",
                "models/gemini-3.6-flash-preview",
                "models/gemini-3.6-flash",
                "models/gemini-4.0-flash-lite",
                "models/gemini-flash-latest",
                "models/gemini-flash-lite-latest",
                "models/gemini-3.5-flash-lite",
            ]
        )
        self.assertNotIn("gemini-1.5-flash", ranked)
        self.assertNotIn("gemini-2.0-flash", ranked)
        self.assertNotIn("gemini-2.0-flash-lite", ranked)
        self.assertNotIn("gemini-embedding-001", ranked)
        self.assertNotIn("gemini-2.5-flash-native-audio-latest", ranked)

        # Preferred 3.5+ and -latest aliases appear first in canonical order
        self.assertEqual(
            ranked[:3],
            ["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-flash-latest"],
        )
        # Newer 3.x / 4.x stable models outrank preview and 2.5-*
        self.assertLess(ranked.index("gemini-4.0-flash-lite"), ranked.index("gemini-2.5-flash"))
        self.assertLess(ranked.index("gemini-3.6-flash"), ranked.index("gemini-3.6-flash-preview"))
        self.assertLess(ranked.index("gemini-3.6-flash"), ranked.index("gemini-2.5-flash"))

    def test_auth_before_404_classifier_precedence(self) -> None:
        # "403 API key not found" must classify as auth, NEVER model_unavailable
        self.assertTrue(llm_client.is_gemini_auth_error("403 API key not found. Please pass a valid API key."))
        self.assertFalse(llm_client.is_gemini_model_unavailable_error("403 API key not found. Please pass a valid API key."))

        self.assertTrue(llm_client.is_gemini_auth_error("401 Unauthorized: model not found"))
        self.assertFalse(llm_client.is_gemini_model_unavailable_error("401 Unauthorized: model not found"))

        sdk_403 = type("Err", (Exception,), {"code": 403, "status": "PERMISSION_DENIED"})("API key not found")
        self.assertTrue(llm_client.is_gemini_auth_error(sdk_403))
        self.assertFalse(llm_client.is_gemini_model_unavailable_error(sdk_403))

        sdk_404 = type("Err", (Exception,), {"code": 404, "status": "NOTFOUND"})("no longer available to new users")
        self.assertFalse(llm_client.is_gemini_auth_error(sdk_404))
        self.assertTrue(llm_client.is_gemini_model_unavailable_error(sdk_404))

    def test_call_gemini_404_fallback_auth_failfast_key_isolation_and_cooldown_probe(self) -> None:
        # 1) 404 NOTFOUND triggers immediate fallback to next model
        calls_404: list[str] = []

        def urlopen_404_then_ok(req, timeout=15.0):
            calls_404.append(req.full_url)
            if "/v1beta/models?" in req.full_url:
                return _FakeHTTPResponse(
                    {
                        "models": [
                            {"name": "models/gemini-2.5-flash", "supportedGenerationMethods": ["generateContent"]},
                            {"name": "models/gemini-3.5-flash-lite", "supportedGenerationMethods": ["generateContent"]},
                            {"name": "models/gemini-flash-lite-latest", "supportedGenerationMethods": ["generateContent"]},
                        ]
                    }
                )
            if "gemini-3.5-flash-lite:generateContent" in req.full_url:
                raise _make_http_error(
                    req.full_url,
                    404,
                    '{"error":{"code":404,"message":"This model models/gemini-3.5-flash-lite is no longer available to new users.","status":"NOTFOUND"}}',
                )
            return _FakeHTTPResponse({"candidates": [{"content": {"parts": [{"text": "Yanıt hazır"}]}}]})

        client_a = llm_client.MultiProviderLLMClient(ProviderKeys(gemini="key-rag-a"))
        with mock.patch("urllib.request.urlopen", side_effect=urlopen_404_then_ok):
            out = client_a.generate_text("Merhaba")
        self.assertEqual(out, "Yanıt hazır")
        gen_urls = [u for u in calls_404 if ":generateContent" in u]
        self.assertEqual(len(gen_urls), 2)
        self.assertIn("gemini-3.5-flash-lite:generateContent", gen_urls[0])
        self.assertIn("gemini-flash-lite-latest:generateContent", gen_urls[1])

        # 2) Key-scoped cache isolation: swapping to key-rag-b must NOT inherit key-rag-a's
        #    _LAST_WORKING_GEMINI or model cooldowns
        calls_b: list[str] = []

        def urlopen_key_b(req, timeout=15.0):
            calls_b.append(req.full_url)
            if "/v1beta/models?" in req.full_url:
                return _FakeHTTPResponse(
                    {
                        "models": [
                            {"name": "models/gemini-3.5-flash-lite", "supportedGenerationMethods": ["generateContent"]},
                        ]
                    }
                )
            return _FakeHTTPResponse({"candidates": [{"content": {"parts": [{"text": "Key B ok"}]}}]})

        client_b = llm_client.MultiProviderLLMClient(ProviderKeys(gemini="key-rag-b"))
        with mock.patch("urllib.request.urlopen", side_effect=urlopen_key_b):
            out_b = client_b.generate_text("Merhaba")
        self.assertEqual(out_b, "Key B ok")
        gen_b = [u for u in calls_b if ":generateContent" in u]
        self.assertEqual(len(gen_b), 1)
        self.assertIn("gemini-3.5-flash-lite:generateContent", gen_b[0])

        # 3) Auth-before-404 fail-fast: 403 "API key not found" stops after 1 generateContent attempt
        calls_auth: list[str] = []

        def urlopen_auth_err(req, timeout=15.0):
            calls_auth.append(req.full_url)
            if "/v1beta/models?" in req.full_url:
                raise _make_http_error(req.full_url, 403, '{"error":{"code":403,"message":"API key not found"}}')
            raise _make_http_error(req.full_url, 403, '{"error":{"code":403,"message":"API key not found"}}')

        client_auth = llm_client.MultiProviderLLMClient(ProviderKeys(gemini="key-rag-bad"))
        with mock.patch("urllib.request.urlopen", side_effect=urlopen_auth_err):
            with self.assertRaises(Exception):
                client_auth._call_gemini("Merhaba", system_prompt="", max_tokens=200, temperature=0.1, json_mode=False)
        self.assertEqual(len([u for u in calls_auth if ":generateContent" in u]), 1)

        # 4) All-models-on-cooldown still probes candidates[0] instead of silently returning ""
        phase = {"allow": False}
        probe_urls: list[str] = []

        def urlopen_all_cool(req, timeout=15.0):
            probe_urls.append(req.full_url)
            if "/v1beta/models?" in req.full_url:
                return _FakeHTTPResponse({"models": []})
            if not phase["allow"]:
                raise _make_http_error(req.full_url, 404, '{"error":{"code":404,"status":"NOTFOUND"}}')
            return _FakeHTTPResponse({"candidates": [{"content": {"parts": [{"text": "Recovered probe"}]}}]})

        client_cool = llm_client.MultiProviderLLMClient(ProviderKeys(gemini="key-rag-cool"))
        with mock.patch("urllib.request.urlopen", side_effect=urlopen_all_cool):
            with self.assertRaises(Exception):
                client_cool._call_gemini("Test", system_prompt="", max_tokens=200, temperature=0.1, json_mode=False)
            before_probe = len([u for u in probe_urls if ":generateContent" in u])
            self.assertGreaterEqual(before_probe, 2)

            phase["allow"] = True
            recovered = client_cool._call_gemini("Test", system_prompt="", max_tokens=200, temperature=0.1, json_mode=False)
            self.assertEqual(recovered, "Recovered probe")
            after_gen = [u for u in probe_urls if ":generateContent" in u]
            self.assertEqual(len(after_gen), before_probe + 1)
            self.assertIn("gemini-3.5-flash-lite:generateContent", after_gen[-1])


class VisionActionsGeminiTests(unittest.TestCase):
    CANONICAL_VISION_MODELS = (
        "models/gemini-3.5-flash-lite",
        "models/gemini-flash-lite-latest",
        "models/gemini-flash-latest",
        "models/gemini-2.5-flash-lite",
        "models/gemini-2.5-flash",
    )

    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self._img = Path(self._tmp.name) / "frame.png"
        # Minimal 1x1 PNG bytes
        self._img.write_bytes(
            b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
            b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xff\xff?"
            b"\x00\x05\xfe\x02\xfeA\xe2&\x05\x00\x00\x00\x00IEND\xaeB`\x82"
        )

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_vision_models_canonical_list(self) -> None:
        self.assertEqual(screen_vision.VISION_MODELS, self.CANONICAL_VISION_MODELS)
        self.assertEqual(webcam_vision.VISION_MODELS, self.CANONICAL_VISION_MODELS)

    def test_screen_vision_404_immediate_fallback_and_auth_failfast(self) -> None:
        seen_models: list[str] = []

        class _FakeErr(Exception):
            def __init__(self, msg: str, code: int, status: str) -> None:
                super().__init__(msg)
                self.code = code
                self.status_code = code
                self.status = status

        def gen_404_then_ok(model: str, contents=None, config=None):
            seen_models.append(model)
            if len(seen_models) == 1:
                raise _FakeErr(
                    "404 NOTFOUND. This model models/gemini-2.5-flash is no longer available to new users.",
                    code=404,
                    status="NOTFOUND",
                )
            return types.SimpleNamespace(text="Ekranda ayarlar penceresi açık.")

        fake_client_cls = lambda api_key="": types.SimpleNamespace(
            models=types.SimpleNamespace(generate_content=gen_404_then_ok)
        )

        with (
            mock.patch.object(screen_vision, "get_app_config_value", return_value="AIza_screen"),
            mock.patch.object(screen_vision.genai, "Client", side_effect=fake_client_cls),
            mock.patch("actions.screen_vision.time.sleep") as m_sleep,
        ):
            out = screen_vision._analyze_with_gemini("Ne var?", self._img, "Settings")
        self.assertEqual(out, "Ekranda ayarlar penceresi açık.")
        self.assertEqual(seen_models, ["models/gemini-3.5-flash-lite", "models/gemini-flash-lite-latest"])
        self.assertEqual(m_sleep.call_count, 0)

        # Auth fail-fast (403 API key not found)
        auth_models: list[str] = []

        def gen_403(model: str, contents=None, config=None):
            auth_models.append(model)
            raise _FakeErr("403 API key not found", code=403, status="PERMISSION_DENIED")

        with (
            mock.patch.object(screen_vision, "get_app_config_value", return_value="AIza_bad"),
            mock.patch.object(
                screen_vision.genai,
                "Client",
                side_effect=lambda api_key="": types.SimpleNamespace(
                    models=types.SimpleNamespace(generate_content=gen_403)
                ),
            ),
            mock.patch("actions.screen_vision.time.sleep") as m_sleep_auth,
        ):
            with self.assertRaises(RuntimeError):
                screen_vision._analyze_with_gemini("Ne var?", self._img, "Settings")
        self.assertEqual(len(auth_models), 1)
        self.assertEqual(m_sleep_auth.call_count, 0)

    def test_webcam_vision_404_immediate_fallback_and_auth_failfast(self) -> None:
        seen_models: list[str] = []

        class _FakeErr(Exception):
            def __init__(self, msg: str, code: int, status: str) -> None:
                super().__init__(msg)
                self.code = code
                self.status_code = code
                self.status = status

        def gen_404_then_ok(model: str, contents=None, config=None):
            seen_models.append(model)
            if len(seen_models) == 1:
                raise _FakeErr(
                    "404 NOTFOUND. This model models/gemini-3.5-flash-lite is no longer available to new users.",
                    code=404,
                    status="NOTFOUND",
                )
            return types.SimpleNamespace(text="Kamerada kahve kupası görünüyor.")

        with (
            mock.patch.object(webcam_vision, "get_app_config_value", return_value="AIza_cam"),
            mock.patch.object(
                webcam_vision.genai,
                "Client",
                side_effect=lambda api_key="": types.SimpleNamespace(
                    models=types.SimpleNamespace(generate_content=gen_404_then_ok)
                ),
            ),
            mock.patch("actions.webcam_vision.time.sleep") as m_sleep,
        ):
            out = webcam_vision._analyze("Ne görüyorsun?", self._img)
        self.assertEqual(out, "Kamerada kahve kupası görünüyor.")
        self.assertEqual(seen_models, ["models/gemini-3.5-flash-lite", "models/gemini-flash-lite-latest"])
        self.assertEqual(m_sleep.call_count, 0)

        # Auth fail-fast (401 Unauthorized: key not found)
        auth_models: list[str] = []

        def gen_401(model: str, contents=None, config=None):
            auth_models.append(model)
            raise _FakeErr("401 Unauthorized: API key not found", code=401, status="UNAUTHENTICATED")

        with (
            mock.patch.object(webcam_vision, "get_app_config_value", return_value="AIza_bad"),
            mock.patch.object(
                webcam_vision.genai,
                "Client",
                side_effect=lambda api_key="": types.SimpleNamespace(
                    models=types.SimpleNamespace(generate_content=gen_401)
                ),
            ),
            mock.patch("actions.webcam_vision.time.sleep") as m_sleep_auth,
        ):
            with self.assertRaises(RuntimeError):
                webcam_vision._analyze("Ne görüyorsun?", self._img)
        self.assertEqual(len(auth_models), 1)
        self.assertEqual(m_sleep_auth.call_count, 0)


class MainLiveModelTests(unittest.TestCase):
    def _load_main_live_model(self, env_overrides: dict[str, str]) -> str:
        main_path = RUNTIME_DIR / "main.py"

        fake_pyaudio = types.ModuleType("pyaudio")
        fake_pyaudio.paInt16 = 8
        fake_pyaudio.PyAudio = lambda: types.SimpleNamespace()

        fake_audio_clean = types.ModuleType("audio_clean")
        fake_audio_clean.PitchPreservingTimeScaler = object
        fake_audio_clean.RealTimeSpeechDenoiser = object

        fake_tool_defs = types.ModuleType("tool_defs")
        fake_tool_defs.TOOL_DECLARATIONS = []

        fake_memory_pkg = types.ModuleType("memory")
        fake_memory_mgr = types.ModuleType("memory.memory_manager")
        for fn_name in (
            "load_memory",
            "update_memory",
            "delete_memory",
            "format_memory_for_prompt",
            "search_memory",
            "remember_conversation_turn",
        ):
            setattr(fake_memory_mgr, fn_name, lambda *a, **kw: None)
        fake_memory_pkg.memory_manager = fake_memory_mgr

        spec = importlib.util.spec_from_file_location("bedo_main_live_model_test", main_path)
        assert spec is not None and spec.loader is not None
        mod = importlib.util.module_from_spec(spec)

        clean_env = dict(os.environ)
        clean_env.pop("BEDO_LIVE_MODEL", None)
        clean_env.update(env_overrides)

        stubs = {
            "pyaudio": fake_pyaudio,
            "audio_clean": fake_audio_clean,
            "tool_defs": fake_tool_defs,
            "memory": fake_memory_pkg,
            "memory.memory_manager": fake_memory_mgr,
        }
        with mock.patch.dict(os.environ, clean_env, clear=True):
            with mock.patch.dict(sys.modules, stubs):
                spec.loader.exec_module(mod)
        return mod.LIVE_MODEL

    def test_live_model_default_and_env_override(self) -> None:
        self.assertEqual(self._load_main_live_model({}), "models/gemini-2.5-flash-native-audio-latest")
        self.assertEqual(
            self._load_main_live_model({"BEDO_LIVE_MODEL": ""}),
            "models/gemini-2.5-flash-native-audio-latest",
        )
        self.assertEqual(
            self._load_main_live_model({"BEDO_LIVE_MODEL": "models/gemini-2.5-flash-native-audio-preview-09-2025"}),
            "models/gemini-2.5-flash-native-audio-preview-09-2025",
        )


if __name__ == "__main__":
    unittest.main()
