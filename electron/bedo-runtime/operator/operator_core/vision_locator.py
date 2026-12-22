"""Screenshot capture, normalized coordinate mapping, and multimodal Vision locator."""

from __future__ import annotations

import base64
import ctypes
from ctypes import wintypes
import hashlib
import inspect
import io
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.request
from typing import Any, Callable, Protocol, runtime_checkable

from operator_core.models import (
    LocateStrategy,
    LocatorResult,
    ScreenBounds,
    ScreenCapture,
    TargetPoint,
    TargetRect,
)
from operator_core.screen_capture import (
    MAX_CAPTURE_WIDTH,
    MAX_INLINE_BYTES,
    Image,
    ImageGrab,
    _HAS_MSS,
    _HAS_PIL,
    _encode_scaled_pil_image,
    capture_screen,
    crop_zoom_capture,
    decode_data_url_to_capture,
    is_vision_capture_available,
    map_normalized_to_physical,
    mss,
)
from operator_core.uia_locator import get_virtual_screen_bounds

_GEMINI_VISION_MODELS: tuple[str, ...] = (
    "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-flash-latest",
    "gemini-3-flash-preview",
    "gemini-3.1-flash-lite-preview",
    "gemini-2.5-flash-lite",
    "gemini-2.5-flash",
)
_GEMINI_VISION_MODEL = _GEMINI_VISION_MODELS[0]
_OPENAI_VISION_MODELS: tuple[str, ...] = (
    "gpt-4o",
    "gpt-4.1",
    "gpt-4.1-mini",
    "gpt-4o-mini",
)
_OPENAI_VISION_MODEL = _OPENAI_VISION_MODELS[0]
_ANTHROPIC_VISION_MODELS: tuple[str, ...] = (
    "claude-sonnet-4-20250514",
    "claude-3-7-sonnet-latest",
    "claude-3-5-sonnet-latest",
)
_ANTHROPIC_VISION_MODEL = _ANTHROPIC_VISION_MODELS[0]

_GEMINI_CACHE_LOCK = threading.RLock()
_LAST_WORKING_GEMINI_MODEL: dict[str, str] = {}
_GEMINI_MODEL_COOLDOWN_UNTIL: dict[tuple[str, str], float] = {}
_GEMINI_DISCOVERED_MODELS_CACHE: dict[str, list[str]] = {}
_GEMINI_NO_THINKING_BUDGET_MODELS: set[tuple[str, str]] = set()
_GENAI_CLIENT_CACHE: dict[str, tuple[Any, Any]] = {}


def _key_fingerprint(api_key: str) -> str:
    clean = str(api_key or "").strip()
    if not clean:
        return "anon"
    return hashlib.sha256(clean.encode("utf-8")).hexdigest()[:16]


def clear_gemini_model_caches() -> None:
    """Clear key-scoped Gemini model selection, client, and cooldown caches."""
    with _GEMINI_CACHE_LOCK:
        _LAST_WORKING_GEMINI_MODEL.clear()
        _GEMINI_MODEL_COOLDOWN_UNTIL.clear()
        _GEMINI_DISCOVERED_MODELS_CACHE.clear()
        _GEMINI_NO_THINKING_BUDGET_MODELS.clear()
        _GENAI_CLIENT_CACHE.clear()


def _extract_gemini_error_code_and_text(exc: object) -> tuple[int | None, str]:
    code_val: int | None = None
    for attr in ("code", "status_code"):
        raw = getattr(exc, attr, None)
        if raw is not None:
            try:
                code_val = int(raw)
                break
            except (TypeError, ValueError):
                pass
    status_text = str(getattr(exc, "status", "") or "").strip()
    msg_text = str(exc or "").strip()
    return code_val, f"{status_text} {msg_text}".lower()


def _is_gemini_auth_error(exc: object) -> bool:
    code_val, low = _extract_gemini_error_code_and_text(exc)
    if code_val in (401, 403):
        return True
    if re.search(r"\b(?:401|403)\b", low):
        return True
    auth_markers = (
        "api_key_invalid",
        "invalid api key",
        "api key not valid",
        "api key not found",
        "permission_denied",
        "permission denied",
        "unauthenticated",
        "unauthorized",
    )
    return any(marker in low for marker in auth_markers)


def _is_gemini_model_unavailable_error(exc: object) -> bool:
    if _is_gemini_auth_error(exc):
        return False
    code_val, low = _extract_gemini_error_code_and_text(exc)
    if code_val == 404:
        return True
    unavailable_markers = (
        "404",
        "notfound",
        "not_found",
        "not found",
        "no longer available",
        "not supported for generatecontent",
        "model_not_found",
    )
    return any(marker in low for marker in unavailable_markers)


def _is_gemini_transient_error(exc: object) -> bool:
    if isinstance(exc, TimeoutError):
        return True
    if isinstance(exc, urllib.error.URLError) and not isinstance(exc, urllib.error.HTTPError):
        return True
    code_val, low = _extract_gemini_error_code_and_text(exc)
    if code_val in (429, 500, 502, 503, 504):
        return True
    transient_markers = (
        "429",
        "500",
        "502",
        "503",
        "504",
        "timeout",
        "timed out",
        "deadline",
        "unavailable",
        "resource exhausted",
        "busy",
        "overloaded",
        "try again later",
        "connection reset",
    )
    return any(marker in low for marker in transient_markers)


def _extract_gemini_version_tuple(model_id: str) -> tuple[int, ...]:
    cleaned = re.sub(r"[-_]?20\d{2}(?:[-_]?\d{2}){1,2}\b", "", model_id or "")
    nums = [int(x) for x in re.findall(r"\d+", cleaned)]
    return tuple(nums[:4]) if nums else (0,)


_GEMINI_EXCLUDED_MODEL_TAGS = (
    "embedding", "imagen", "veo", "tts", "audio", "robotics", "aqa", "live",
    "learnlm", "gemma", "banana", "lyria", "omni", "computer", "image", "transcribe",
    "customtools", "thinking",
)


def _rank_discovered_gemini_models(model_names: list[str]) -> list[str]:
    available_clean: list[str] = []
    for raw_name in model_names:
        name = str(raw_name or "").replace("models/", "").strip()
        low = name.lower()
        if not low.startswith("gemini-") or "exp" in low or any(bad in low for bad in _GEMINI_EXCLUDED_MODEL_TAGS):
            continue
        ver = _extract_gemini_version_tuple(low)
        if ver and (ver[0] == 1 or ver[:2] == (2, 0)):
            continue
        available_clean.append(name)

    if not available_clean:
        return []

    available_set = set(available_clean)
    seen: set[str] = set()
    discovered: list[str] = []
    preferred = (
        "gemini-3.5-flash-lite",
        "gemini-flash-lite-latest",
        "gemini-flash-latest",
        "gemini-3-flash-preview",
        "gemini-3.1-flash-lite-preview",
    )
    for pid in preferred:
        if pid in available_set and pid not in seen:
            seen.add(pid)
            discovered.append(pid)
    ranked: list[tuple[int, tuple[int, ...], int, str]] = []
    for name in available_clean:
        if name in seen:
            continue
        low = name.lower()
        ver = _extract_gemini_version_tuple(low)
        is_stable = 0 if "preview" in low else 1
        tier = 6 if "flash-lite" in low else 5 if "flash" in low else 2 if "pro" in low else 1
        ranked.append((is_stable, ver, tier, name))
    ranked.sort(key=lambda item: (item[0], item[1], item[2]), reverse=True)
    for _, _, _, name in ranked:
        if name not in seen:
            seen.add(name)
            discovered.append(name)
    return discovered


def _discover_gemini_vision_models_via_sdk(genai_client: Any, fp: str) -> list[str]:
    models_api = getattr(genai_client, "models", None)
    list_fn = getattr(models_api, "list", None) if models_api is not None else None
    if not callable(list_fn):
        return []

    with _GEMINI_CACHE_LOCK:
        cached = _GEMINI_DISCOVERED_MODELS_CACHE.get(fp)
        if cached is not None:
            return list(cached)

    names: list[str] = []
    try:
        for entry in list_fn() or []:
            methods = (
                getattr(entry, "supported_actions", None)
                or getattr(entry, "supported_generation_methods", None)
                or getattr(entry, "supportedGenerationMethods", None)
                or []
            )
            if methods and not any("generatecontent" in str(m).lower() for m in methods):
                continue
            name = str(getattr(entry, "name", "") or "").strip()
            if name:
                names.append(name)
    except Exception:
        return []

    discovered = _rank_discovered_gemini_models(names)
    if discovered:
        with _GEMINI_CACHE_LOCK:
            _GEMINI_DISCOVERED_MODELS_CACHE[fp] = list(discovered)
    return discovered


def _discover_gemini_vision_models(api_key: str, timeout_sec: float = 4.0) -> list[str]:
    fp = _key_fingerprint(api_key)
    with _GEMINI_CACHE_LOCK:
        cached = _GEMINI_DISCOVERED_MODELS_CACHE.get(fp)
        if cached is not None:
            return list(cached)

    discovered: list[str] = []
    try:
        req = urllib.request.Request(
            "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100",
            headers={"x-goog-api-key": api_key},
            method="GET",
        )
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
            payload = json.loads(resp.read().decode("utf-8", errors="replace"))
        names: list[str] = []
        for entry in payload.get("models", []) if isinstance(payload, dict) else []:
            if not isinstance(entry, dict):
                continue
            methods = entry.get("supportedGenerationMethods") or []
            if methods and not any("generatecontent" in str(m).lower() for m in methods):
                continue
            name = str(entry.get("name") or "").strip()
            if name:
                names.append(name)
        discovered = _rank_discovered_gemini_models(names)
    except Exception:
        discovered = []

    if discovered:
        with _GEMINI_CACHE_LOCK:
            _GEMINI_DISCOVERED_MODELS_CACHE[fp] = list(discovered)
    return discovered


def _resolve_gemini_vision_models(api_key: str) -> list[str]:
    fp = _key_fingerprint(api_key)
    ordered: list[str] = []
    seen: set[str] = set()

    def _push(model_id: str) -> None:
        clean = str(model_id or "").replace("models/", "").strip()
        if clean and clean not in seen:
            seen.add(clean)
            ordered.append(clean)

    env_override = (os.environ.get("BEDO_OPERATOR_GEMINI_MODEL") or "").strip()
    if env_override:
        _push(env_override)

    with _GEMINI_CACHE_LOCK:
        last_working = _LAST_WORKING_GEMINI_MODEL.get(fp, "")
    if last_working:
        _push(last_working)

    if os.environ.get("BEDO_OPERATOR_DISCOVER_MODELS", "").strip() == "1":
        for model_id in _discover_gemini_vision_models(api_key):
            _push(model_id)

    for model_id in _GEMINI_VISION_MODELS:
        _push(model_id)

    return ordered


def _log_diag(msg: str) -> None:
    try:
        sys.stderr.write(f"[vision-locator] {msg}\n")
        sys.stderr.flush()
    except Exception:
        pass


def _is_gemini_bad_request_error(exc: object) -> bool:
    if _is_gemini_auth_error(exc):
        return False
    code_val, low = _extract_gemini_error_code_and_text(exc)
    if code_val == 400:
        return True
    return "400" in low or "invalid_argument" in low or "invalid argument" in low


def _is_gemini_invalid_thinking_error(exc: object) -> bool:
    # Gemini 3.5+ models reject thinkingBudget=0 with HTTP 400 INVALID_ARGUMENT and
    # generic message "Request contains an invalid argument." (without mentioning "thinking").
    return _is_gemini_bad_request_error(exc)


def extract_json_object(raw_text: str) -> dict[str, Any]:
    """Parse JSON from an LLM response, stripping optional markdown fences or thought preamble."""
    txt = str(raw_text or "").strip()
    if not txt:
        return {}
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", txt, re.IGNORECASE)
    if fence:
        candidate = fence.group(1).strip()
        try:
            parsed = json.loads(candidate)
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass
    try:
        parsed = json.loads(txt)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass

    decoder = json.JSONDecoder()
    best_dict: dict[str, Any] = {}
    pos = 0
    while True:
        brace = txt.find("{", pos)
        if brace == -1:
            break
        try:
            obj, end_idx = decoder.raw_decode(txt, brace)
            if isinstance(obj, dict) and obj:
                if "done" in obj or "action" in obj or "action_type" in obj or "found" in obj:
                    return obj
                best_dict = obj
            pos = max(brace + 1, end_idx)
        except json.JSONDecodeError:
            pos = brace + 1

    if best_dict:
        return best_dict

    start = txt.find("{")
    end = txt.rfind("}")
    if start != -1 and end > start:
        try:
            parsed = json.loads(txt[start : end + 1])
            return parsed if isinstance(parsed, dict) else {}
        except json.JSONDecodeError:
            return {}
    return {}


def resolve_api_key(provider: str, explicit_keys: dict[str, str] | None = None) -> str:
    p = str(provider or "gemini").strip().lower()
    if explicit_keys:
        val = str(explicit_keys.get(p) or explicit_keys.get(f"{p}_api_key") or "").strip()
        if val:
            return val
    if p == "openai":
        return (os.environ.get("BEDO_OPENAI_API_KEY") or os.environ.get("OPENAI_API_KEY") or "").strip()
    if p == "anthropic":
        return (os.environ.get("BEDO_ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_API_KEY") or "").strip()
    return (os.environ.get("BEDO_GEMINI_API_KEY") or os.environ.get("GEMINI_API_KEY") or "").strip()


def _resolve_backup_api_key(provider: str, explicit_keys: dict[str, str] | None) -> str:
    p = str(provider or "").strip().lower()
    if explicit_keys is not None:
        return str(explicit_keys.get(p) or explicit_keys.get(f"{p}_api_key") or "").strip()
    if p == "openai":
        return (os.environ.get("BEDO_OPENAI_API_KEY") or "").strip()
    if p == "anthropic":
        return (os.environ.get("BEDO_ANTHROPIC_API_KEY") or "").strip()
    return (os.environ.get("BEDO_GEMINI_API_KEY") or "").strip()


def call_multimodal_json(
    prompt: str,
    capture: ScreenCapture | None,
    provider: str = "gemini",
    api_keys: dict[str, str] | None = None,
    timeout_sec: float = 25.0,
    extra_captures: list[tuple[str, ScreenCapture]] | None = None,
) -> dict[str, Any]:
    """Invoke Gemini/OpenAI/Anthropic (SDK if present, stdlib urllib REST fallback) with cross-provider fallback."""
    norm_provider = str(provider or "gemini").strip().lower()
    if norm_provider in ("claude", "anthropic"):
        norm_provider = "anthropic"
    elif norm_provider in ("codex", "gpt", "openai"):
        norm_provider = "openai"
    else:
        norm_provider = "gemini"

    primary_key = resolve_api_key(norm_provider, api_keys)
    if not primary_key:
        raise RuntimeError(f"Missing API key for provider '{norm_provider}'")

    provider_order = [norm_provider]
    for backup in ("gemini", "openai", "anthropic"):
        if backup != norm_provider and _resolve_backup_api_key(backup, api_keys):
            provider_order.append(backup)

    valid_extras = [
        (str(lbl or "Reference image"), cap)
        for lbl, cap in (extra_captures or [])
        if cap is not None and cap.image_bytes
    ]

    last_err: Exception | None = None
    for idx, active_prov in enumerate(provider_order):
        key = primary_key if idx == 0 else _resolve_backup_api_key(active_prov, api_keys)
        if not key:
            continue
        try:
            if active_prov == "gemini":
                return _call_gemini_json(prompt, capture, key, timeout_sec, extra_captures=valid_extras or None)
            if active_prov == "openai":
                return _call_openai_json(prompt, capture, key, timeout_sec, extra_captures=valid_extras or None)
            return _call_anthropic_json(prompt, capture, key, timeout_sec, extra_captures=valid_extras or None)
        except Exception as exc:
            last_err = exc
            if idx + 1 < len(provider_order):
                _log_diag(f"provider '{active_prov}' failed ({exc}), cascading to backup provider '{provider_order[idx + 1]}'")
                continue
            raise
    if last_err is not None:
        raise last_err
    return {}


def _extract_sdk_non_thought_text(resp: Any) -> str:
    try:
        cands = getattr(resp, "candidates", None) or []
        if cands:
            content = getattr(cands[0], "content", None)
            parts = getattr(content, "parts", None) or []
            if parts:
                chunks = [
                    str(getattr(p, "text", "") or "")
                    for p in parts
                    if not getattr(p, "thought", False) and getattr(p, "text", None)
                ]
                joined = "\n".join(c for c in chunks if c.strip()).strip()
                if joined:
                    return joined
    except Exception:
        pass
    return str(getattr(resp, "text", "") or "").strip()


def _extract_sdk_finish_reason(resp: Any) -> str:
    try:
        cands = getattr(resp, "candidates", None) or []
        if cands:
            fr = getattr(cands[0], "finish_reason", None)
            if fr is not None:
                return str(fr)
    except Exception:
        pass
    return ""


def _call_gemini_json(
    prompt: str,
    capture: ScreenCapture | None,
    api_key: str,
    timeout_sec: float,
    extra_captures: list[tuple[str, ScreenCapture]] | None = None,
) -> dict[str, Any]:
    fp = _key_fingerprint(api_key)
    candidates = _resolve_gemini_vision_models(api_key)
    now_m = time.monotonic()
    with _GEMINI_CACHE_LOCK:
        active = [
            m for m in candidates
            if now_m >= _GEMINI_MODEL_COOLDOWN_UNTIL.get((fp, m), 0.0)
        ]
    if not active and candidates:
        active = [candidates[0]]

    use_urllib = False
    genai_mod: Any = None
    genai_types: Any = None
    try:
        from google import genai as _genai  # type: ignore
        from google.genai import types as _genai_types  # type: ignore

        genai_mod = _genai
        genai_types = _genai_types
    except ImportError:
        use_urllib = True

    genai_client: Any = None
    if not use_urllib:
        client_cls = genai_mod.Client
        with _GEMINI_CACHE_LOCK:
            cached_entry = _GENAI_CLIENT_CACHE.get(fp)
            if cached_entry is not None and cached_entry[0] is client_cls:
                genai_client = cached_entry[1]
        if genai_client is None:
            genai_client = client_cls(api_key=api_key)
            with _GEMINI_CACHE_LOCK:
                _GENAI_CLIENT_CACHE[fp] = (client_cls, genai_client)
    last_err: Exception | None = None
    first_non_404_err: Exception | None = None
    timeout_ms = int(max(1000, round(float(timeout_sec or 25.0) * 1000.0)))
    tried_models: set[str] = set()
    did_sdk_discovery = False
    model_idx = 0

    while True:
        if model_idx >= len(active):
            if not use_urllib and genai_client is not None and not did_sdk_discovery:
                did_sdk_discovery = True
                discovered = _discover_gemini_vision_models_via_sdk(genai_client, fp)
                added = [m for m in discovered if m not in tried_models and m not in active]
                if added:
                    active.extend(added)
                    continue
            break

        model_id = active[model_idx]
        model_idx += 1
        tried_models.add(model_id)

        with _GEMINI_CACHE_LOCK:
            use_thinking = (fp, model_id) not in _GEMINI_NO_THINKING_BUDGET_MODELS
        retried_empty = False
        while True:
            try:
                if not use_urllib:
                    parts: list[Any] = [genai_types.Part.from_text(text=prompt)]
                    if extra_captures:
                        for lbl, ex_cap in extra_captures:
                            parts.append(genai_types.Part.from_text(text=f"[{lbl}]"))
                            parts.append(genai_types.Part.from_bytes(data=ex_cap.image_bytes, mime_type=ex_cap.mime_type))
                        if capture is not None and capture.image_bytes:
                            parts.append(genai_types.Part.from_text(text="[LIVE DESKTOP SCREENSHOT]"))
                    if capture is not None and capture.image_bytes:
                        parts.append(genai_types.Part.from_bytes(data=capture.image_bytes, mime_type=capture.mime_type))
                    cfg_kwargs: dict[str, Any] = {
                        "temperature": 0.1,
                        "response_mime_type": "application/json",
                        "max_output_tokens": 1536,
                    }
                    http_opts_cls = getattr(genai_types, "HttpOptions", None)
                    if http_opts_cls is not None:
                        http_kwargs: dict[str, Any] = {"timeout": timeout_ms}
                        retry_opts_cls = getattr(genai_types, "HttpRetryOptions", None)
                        if retry_opts_cls is not None:
                            http_kwargs["retry_options"] = retry_opts_cls(attempts=1)
                        cfg_kwargs["http_options"] = http_opts_cls(**http_kwargs)
                    thinking_cfg_cls = getattr(genai_types, "ThinkingConfig", None)
                    if use_thinking and thinking_cfg_cls is not None:
                        cfg_kwargs["thinking_config"] = thinking_cfg_cls(thinking_budget=0)

                    try:
                        gen_config_obj = genai_types.GenerateContentConfig(**cfg_kwargs)
                    except (TypeError, ValueError):
                        gen_config_obj = genai_types.GenerateContentConfig(
                            temperature=0.1,
                            response_mime_type="application/json",
                            max_output_tokens=1536,
                        )

                    resp = genai_client.models.generate_content(
                        model=model_id,
                        contents=parts,
                        config=gen_config_obj,
                    )
                    text = _extract_sdk_non_thought_text(resp)
                    parsed = extract_json_object(text) if text else {}
                    if not parsed:
                        fr = _extract_sdk_finish_reason(resp)
                        _log_diag(
                            f"gemini sdk empty/non-json response model={model_id} finish_reason={fr or 'unknown'} len={len(text)}"
                        )
                        if not retried_empty:
                            retried_empty = True
                            continue
                    with _GEMINI_CACHE_LOCK:
                        _LAST_WORKING_GEMINI_MODEL[fp] = model_id
                    return parsed

                # Stdlib urllib.request REST fallback (used only when google.genai raises ImportError)
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent"
                parts_payload: list[dict[str, Any]] = [{"text": prompt}]
                if extra_captures:
                    for lbl, ex_cap in extra_captures:
                        parts_payload.append({"text": f"[{lbl}]"})
                        parts_payload.append(
                            {
                                "inline_data": {
                                    "mime_type": ex_cap.mime_type,
                                    "data": base64.b64encode(ex_cap.image_bytes).decode("ascii"),
                                }
                            }
                        )
                    if capture is not None and capture.image_bytes:
                        parts_payload.append({"text": "[LIVE DESKTOP SCREENSHOT]"})
                if capture is not None and capture.image_bytes:
                    parts_payload.append(
                        {
                            "inline_data": {
                                "mime_type": capture.mime_type,
                                "data": base64.b64encode(capture.image_bytes).decode("ascii"),
                            }
                        }
                    )
                gen_cfg: dict[str, Any] = {
                    "temperature": 0.1,
                    "responseMimeType": "application/json",
                    "maxOutputTokens": 1536,
                }
                if use_thinking:
                    gen_cfg["thinkingConfig"] = {"thinkingBudget": 0}
                body = {
                    "contents": [{"parts": parts_payload}],
                    "generationConfig": gen_cfg,
                }
                req = urllib.request.Request(
                    url,
                    data=json.dumps(body).encode("utf-8"),
                    headers={
                        "Content-Type": "application/json",
                        "x-goog-api-key": api_key,
                    },
                    method="POST",
                )
                try:
                    with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
                        data = json.loads(resp.read().decode("utf-8", errors="replace"))
                except urllib.error.HTTPError as http_err:
                    err_body = ""
                    try:
                        err_body = http_err.read().decode("utf-8", errors="replace")
                    except Exception:
                        err_body = ""
                    wrapped = RuntimeError(f"{http_err.code}: {err_body or http_err.reason or http_err}")
                    setattr(wrapped, "code", http_err.code)
                    setattr(wrapped, "status", str(getattr(http_err, "reason", "") or ""))
                    raise wrapped from http_err

                resp_candidates = data.get("candidates") or []
                if resp_candidates:
                    c_parts = ((resp_candidates[0].get("content") or {}).get("parts")) or []
                    text = "\n".join(
                        str(p.get("text") or "")
                        for p in c_parts
                        if isinstance(p, dict) and not p.get("thought")
                    ).strip()
                    if not text:
                        text = "\n".join(str(p.get("text") or "") for p in c_parts if isinstance(p, dict)).strip()
                    parsed = extract_json_object(text)
                    fr = str(resp_candidates[0].get("finishReason") or "")
                else:
                    text = ""
                    parsed = {}
                    fr = "NO_CANDIDATES"
                if not parsed:
                    _log_diag(
                        f"gemini rest empty/non-json response model={model_id} finish_reason={fr or 'unknown'} len={len(text)}"
                    )
                    if not retried_empty:
                        retried_empty = True
                        continue
                with _GEMINI_CACHE_LOCK:
                    _LAST_WORKING_GEMINI_MODEL[fp] = model_id
                return parsed
            except Exception as exc:
                if _is_gemini_auth_error(exc):
                    code_val, _ = _extract_gemini_error_code_and_text(exc)
                    _log_diag(f"gemini auth error model={model_id} code={code_val} err={exc}")
                    raise
                if use_thinking and _is_gemini_invalid_thinking_error(exc):
                    _log_diag(f"gemini model={model_id} rejected thinkingConfig (400), retrying without it")
                    with _GEMINI_CACHE_LOCK:
                        _GEMINI_NO_THINKING_BUDGET_MODELS.add((fp, model_id))
                    use_thinking = False
                    continue
                code_val, _ = _extract_gemini_error_code_and_text(exc)
                _log_diag(f"gemini error model={model_id} code={code_val} err={exc}")
                is_unavailable = _is_gemini_model_unavailable_error(exc)
                if (
                    is_unavailable
                    or _is_gemini_transient_error(exc)
                    or _is_gemini_bad_request_error(exc)
                ):
                    last_err = exc
                    if not is_unavailable and first_non_404_err is None:
                        first_non_404_err = exc
                    cooldown_sec = 600.0 if is_unavailable else 20.0
                    with _GEMINI_CACHE_LOCK:
                        _GEMINI_MODEL_COOLDOWN_UNTIL[(fp, model_id)] = time.monotonic() + cooldown_sec
                        if _LAST_WORKING_GEMINI_MODEL.get(fp) == model_id:
                            _LAST_WORKING_GEMINI_MODEL.pop(fp, None)
                    break
                raise

    if first_non_404_err is not None:
        raise first_non_404_err
    if last_err is not None:
        raise last_err
    return {}


def _call_openai_json(
    prompt: str,
    capture: ScreenCapture | None,
    api_key: str,
    timeout_sec: float,
    extra_captures: list[tuple[str, ScreenCapture]] | None = None,
) -> dict[str, Any]:
    content_items: list[dict[str, Any]] = [{"type": "text", "text": prompt}]
    if extra_captures:
        for lbl, ex_cap in extra_captures:
            ex_b64 = base64.b64encode(ex_cap.image_bytes).decode("ascii")
            content_items.append({"type": "text", "text": f"[{lbl}]"})
            content_items.append(
                {
                    "type": "image_url",
                    "image_url": {"url": f"data:{ex_cap.mime_type};base64,{ex_b64}", "detail": "high"},
                }
            )
        if capture is not None and capture.image_bytes:
            content_items.append({"type": "text", "text": "[LIVE DESKTOP SCREENSHOT]"})
    if capture is not None and capture.image_bytes:
        b64 = base64.b64encode(capture.image_bytes).decode("ascii")
        content_items.append(
            {
                "type": "image_url",
                "image_url": {"url": f"data:{capture.mime_type};base64,{b64}", "detail": "high"},
            }
        )

    env_model = (os.environ.get("BEDO_OPERATOR_OPENAI_MODEL") or "").strip()
    models = ([env_model] if env_model else []) + [m for m in _OPENAI_VISION_MODELS if m != env_model]

    has_openai_sdk = True
    OpenAI: Any = None
    try:
        from openai import OpenAI as _OpenAI  # type: ignore
        OpenAI = _OpenAI
    except ImportError:
        has_openai_sdk = False

    last_err: Exception | None = None
    for model_id in models:
        for use_completion_tokens in (False, True):
            token_kw = {"max_completion_tokens": 1536} if use_completion_tokens else {"max_tokens": 1536}
            temp_kw = {} if use_completion_tokens else {"temperature": 0.1}
            try:
                if has_openai_sdk and OpenAI is not None:
                    client = OpenAI(api_key=api_key, timeout=timeout_sec, max_retries=1)
                    resp = client.chat.completions.create(
                        model=model_id,
                        response_format={"type": "json_object"},
                        messages=[{"role": "user", "content": content_items}],
                        **temp_kw,
                        **token_kw,
                    )
                    msg = resp.choices[0].message.content if resp.choices else ""
                    parsed = extract_json_object(str(msg or ""))
                    if not parsed:
                        fr = getattr(resp.choices[0], "finish_reason", "") if resp.choices else "NO_CHOICES"
                        _log_diag(f"openai sdk empty/non-json response model={model_id} finish_reason={fr}")
                    return parsed

                body: dict[str, Any] = {
                    "model": model_id,
                    "response_format": {"type": "json_object"},
                    "messages": [{"role": "user", "content": content_items}],
                    **temp_kw,
                    **token_kw,
                }
                req = urllib.request.Request(
                    "https://api.openai.com/v1/chat/completions",
                    data=json.dumps(body).encode("utf-8"),
                    headers={
                        "Content-Type": "application/json",
                        "Authorization": f"Bearer {api_key}",
                    },
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
                    data = json.loads(resp.read().decode("utf-8", errors="replace"))
                choices = data.get("choices") or []
                if choices:
                    msg = ((choices[0].get("message") or {}).get("content")) or ""
                    parsed = extract_json_object(str(msg))
                    if not parsed:
                        _log_diag(f"openai rest empty/non-json response model={model_id} finish_reason={choices[0].get('finish_reason')}")
                    return parsed
                _log_diag(f"openai rest returned no choices model={model_id}")
                return {}
            except Exception as exc:
                last_err = exc
                low = str(exc).lower()
                if any(a in low for a in ("401", "invalid_api_key", "incorrect api key", "unauthorized")):
                    _log_diag(f"openai auth error: {exc}")
                    raise
                if not use_completion_tokens and ("max_tokens" in low or "max_completion_tokens" in low or "temperature" in low):
                    continue
                _log_diag(f"openai error model={model_id}: {exc}")
                break

    if last_err is not None:
        raise last_err
    return {}


def _call_anthropic_json(
    prompt: str,
    capture: ScreenCapture | None,
    api_key: str,
    timeout_sec: float,
    extra_captures: list[tuple[str, ScreenCapture]] | None = None,
) -> dict[str, Any]:
    content_items: list[dict[str, Any]] = []
    if extra_captures:
        for lbl, ex_cap in extra_captures:
            ex_b64 = base64.b64encode(ex_cap.image_bytes).decode("ascii")
            content_items.append({"type": "text", "text": f"[{lbl}]"})
            content_items.append(
                {
                    "type": "image",
                    "source": {
                        "type": "base64",
                        "media_type": ex_cap.mime_type,
                        "data": ex_b64,
                    },
                }
            )
        if capture is not None and capture.image_bytes:
            content_items.append({"type": "text", "text": "[LIVE DESKTOP SCREENSHOT]"})
    if capture is not None and capture.image_bytes:
        b64 = base64.b64encode(capture.image_bytes).decode("ascii")
        content_items.append(
            {
                "type": "image",
                "source": {
                    "type": "base64",
                    "media_type": capture.mime_type,
                    "data": b64,
                },
            }
        )
    content_items.append({"type": "text", "text": prompt})

    env_model = (os.environ.get("BEDO_OPERATOR_ANTHROPIC_MODEL") or "").strip()
    models = ([env_model] if env_model else []) + [m for m in _ANTHROPIC_VISION_MODELS if m != env_model]

    has_anthropic_sdk = True
    anthropic_mod: Any = None
    try:
        import anthropic as _anthropic  # type: ignore
        anthropic_mod = _anthropic
    except ImportError:
        has_anthropic_sdk = False

    last_err: Exception | None = None
    for model_id in models:
        try:
            if has_anthropic_sdk and anthropic_mod is not None:
                client = anthropic_mod.Anthropic(api_key=api_key, timeout=timeout_sec, max_retries=1)
                create_kwargs: dict[str, Any] = {
                    "model": model_id,
                    "max_tokens": 1536,
                    "messages": [{"role": "user", "content": content_items}],
                }
                try:
                    sig_params = inspect.signature(client.messages.create).parameters
                    if "temperature" in sig_params or any(
                        p.kind == inspect.Parameter.VAR_KEYWORD for p in sig_params.values()
                    ):
                        create_kwargs["temperature"] = 0.1
                except Exception:
                    pass
                resp = client.messages.create(**create_kwargs)
                chunks = [getattr(block, "text", "") for block in (resp.content or []) if getattr(block, "type", "") == "text"]
                parsed = extract_json_object("\n".join(chunks))
                if not parsed:
                    _log_diag(f"anthropic sdk empty/non-json response model={model_id} stop_reason={getattr(resp, 'stop_reason', '')}")
                return parsed

            body = {
                "model": model_id,
                "max_tokens": 1536,
                "messages": [{"role": "user", "content": content_items}],
            }
            req = urllib.request.Request(
                "https://api.anthropic.com/v1/messages",
                data=json.dumps(body).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "x-api-key": api_key,
                    "anthropic-version": "2023-06-01",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
                data = json.loads(resp.read().decode("utf-8", errors="replace"))
            blocks = data.get("content") or []
            text = "\n".join(str(b.get("text") or "") for b in blocks if isinstance(b, dict) and b.get("type") == "text")
            parsed = extract_json_object(text)
            if not parsed:
                _log_diag(f"anthropic rest empty/non-json response model={model_id} stop_reason={data.get('stop_reason')}")
            return parsed
        except Exception as exc:
            last_err = exc
            low = str(exc).lower()
            if any(a in low for a in ("401", "authentication_error", "invalid x-api-key", "unauthorized")):
                _log_diag(f"anthropic auth error: {exc}")
                raise
            _log_diag(f"anthropic error model={model_id}: {exc}")
            continue

    if last_err is not None:
        raise last_err
    return {}


@runtime_checkable
class VisionModelAdapter(Protocol):
    """Protocol for multimodal vision element localization."""

    def locate_target(
        self,
        query: str,
        capture: ScreenCapture,
        provider: str = "gemini",
        language: str = "tr",
        context: str = "",
    ) -> dict[str, Any]: ...


class DefaultVisionModelAdapter:
    """Default multimodal Vision adapter supporting Gemini, OpenAI, and Anthropic."""

    def __init__(self, api_keys: dict[str, str] | None = None) -> None:
        self.api_keys = api_keys or {}

    def locate_target(
        self,
        query: str,
        capture: ScreenCapture,
        provider: str = "gemini",
        language: str = "tr",
        context: str = "",
    ) -> dict[str, Any]:
        prompt = (
            "You are a precise desktop UI vision locator.\n"
            f"Locate the UI element described as: {query!r}\n"
            f"Window/context: {context or capture.window_title or 'desktop'}\n"
            "Return ONLY a JSON object with normalized coordinates in [0, 1000] relative to this image:\n"
            '{"found": true|false, "x_norm": 0..1000, "y_norm": 0..1000, '
            '"width_norm": 0..1000, "height_norm": 0..1000, "label": "...", "confidence": 0.0..1.0}\n'
            "x_norm and y_norm MUST be the center of the target element. "
            "If the element is not visible in the screenshot, return {\"found\": false, \"confidence\": 0.0}."
        )
        return call_multimodal_json(
            prompt=prompt,
            capture=capture,
            provider=provider,
            api_keys=self.api_keys,
        )


class VisionLocator:
    """Screenshot + multimodal Vision coordinate resolver."""

    def __init__(
        self,
        model_adapter: VisionModelAdapter | None = None,
        capture_fn: Callable[..., ScreenCapture | None] | None = None,
        screen_bounds_fn: Callable[[], ScreenBounds] | None = None,
        min_confidence: float = 0.35,
    ) -> None:
        self.model_adapter: VisionModelAdapter = model_adapter or DefaultVisionModelAdapter()
        self.capture_fn = capture_fn or capture_screen
        self.screen_bounds_fn: Callable[[], ScreenBounds] = screen_bounds_fn or get_virtual_screen_bounds
        self.min_confidence = float(min_confidence)

    def locate(
        self,
        query: str,
        provider: str = "gemini",
        language: str = "tr",
        capture: ScreenCapture | None = None,
        context: str = "",
    ) -> LocatorResult:
        if not query:
            return LocatorResult(found=False, strategy=LocateStrategy.VISION.value, reason="Empty vision query")

        shot = capture if capture is not None else self.capture_fn()
        if shot is None:
            return LocatorResult(
                found=False,
                strategy=LocateStrategy.VISION.value,
                reason="Screen capture unavailable",
            )

        raw = self.model_adapter.locate_target(
            query=query,
            capture=shot,
            provider=provider,
            language=language,
            context=context,
        )
        if not isinstance(raw, dict) or not raw.get("found"):
            return LocatorResult(
                found=False,
                strategy=LocateStrategy.VISION.value,
                confidence=float(raw.get("confidence", 0.0) if isinstance(raw, dict) else 0.0),
                reason="Vision model did not locate target",
            )

        try:
            confidence = float(raw.get("confidence", 0.8))
        except (TypeError, ValueError):
            confidence = 0.8

        if confidence < self.min_confidence:
            return LocatorResult(
                found=False,
                strategy=LocateStrategy.VISION.value,
                confidence=round(confidence, 3),
                reason="Vision match below confidence threshold",
            )

        try:
            x_norm = float(raw["x_norm"])
            y_norm = float(raw["y_norm"])
        except (KeyError, TypeError, ValueError):
            return LocatorResult(
                found=False,
                strategy=LocateStrategy.VISION.value,
                reason="Vision model returned invalid coordinates",
            )

        w_norm = float(raw.get("width_norm") or 0.0)
        h_norm = float(raw.get("height_norm") or 0.0)
        bounds = self.screen_bounds_fn()
        point, rect = map_normalized_to_physical(x_norm, y_norm, w_norm, h_norm, shot, bounds)
        label = str(raw.get("label") or query).strip()

        return LocatorResult(
            found=True,
            strategy=LocateStrategy.VISION.value,
            rect=rect,
            point=point,
            label=label,
            confidence=round(confidence, 3),
            reason="Located via Vision coordinate layer",
        )
