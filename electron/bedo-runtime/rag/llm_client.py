"""
Multi-Provider Fault-Tolerant LLM Client for Bedo RAG (Gemini, OpenAI, Anthropic).

Provides:
- Dynamic latest-model discovery & automatic per-model / per-provider cooldowns.
- Low-temperature factual text generation (`generate_text`) and strict JSON generation
  (`generate_json`) for LLM-as-a-Judge retrieval grading and query rewriting.
- Clean `LLMClient` protocol for dependency injection and deterministic testing.
"""

from __future__ import annotations

import hashlib
import json
import re
import time
from typing import Any, Iterable, Protocol
import urllib.error
import urllib.request

from rag.config import ProviderKeys

_MODEL_CACHE: dict[str, str] = {}
_GEMINI_RANKED_CACHE: dict[str, list[str]] = {}
_LAST_WORKING_GEMINI: dict[str, str] = {}
_PROVIDER_COOLDOWN_UNTIL: dict[str, float] = {}
_MODEL_COOLDOWN_UNTIL: dict[str, float] = {}

DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"

_GEMINI_FALLBACK_CHAIN: tuple[str, ...] = (
    "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-flash-latest",
    "gemini-2.5-flash-lite",
    "gemini-2.5-flash",
)

# Strictly 3.5+ and -latest aliases ahead of discovered/compatibility tiers
_PREFERRED_FAST_GEMINI: tuple[str, ...] = (
    "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-flash-latest",
)


def _key_fingerprint(api_key: str) -> str:
    clean = str(api_key or "").strip()
    if not clean:
        return "anon"
    return hashlib.sha256(clean.encode("utf-8")).hexdigest()[:16]


def _extract_error_code_and_text(exc_or_msg: object) -> tuple[int | None, str]:
    code_val: int | None = None
    for attr in ("code", "status_code"):
        raw = getattr(exc_or_msg, attr, None)
        if raw is not None:
            try:
                code_val = int(raw)
                break
            except (TypeError, ValueError):
                pass
    status_text = str(getattr(exc_or_msg, "status", "") or "").strip()
    msg_text = str(exc_or_msg or "").strip()
    return code_val, f"{status_text} {msg_text}".lower()


def is_gemini_auth_error(exc_or_msg: object) -> bool:
    """Returns True for 401/403/auth-fatal Gemini errors (takes precedence over 404/model-unavailable)."""
    code_val, low = _extract_error_code_and_text(exc_or_msg)
    if code_val in (401, 403):
        return True
    if re.search(r"\b(?:401|403)\b", low):
        return True
    auth_markers = (
        "api_key_invalid",
        "invalid api key",
        "api key not found",
        "permission_denied",
        "permission denied",
        "unauthenticated",
        "unauthorized",
    )
    return any(marker in low for marker in auth_markers)


def is_gemini_model_unavailable_error(exc_or_msg: object) -> bool:
    """Returns True for 404 / deprecated / unavailable Gemini model errors (excluding auth errors)."""
    if is_gemini_auth_error(exc_or_msg):
        return False
    code_val, low = _extract_error_code_and_text(exc_or_msg)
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


def clear_llm_caches() -> None:
    """Resets discovered model caches and provider cooldown timers when API keys change."""
    _MODEL_CACHE.clear()
    _GEMINI_RANKED_CACHE.clear()
    _LAST_WORKING_GEMINI.clear()
    _PROVIDER_COOLDOWN_UNTIL.clear()
    _MODEL_COOLDOWN_UNTIL.clear()


def extract_version_tuple(model_id: str) -> tuple[int, ...]:
    cleaned = re.sub(r"[-_]?20\d{2}(?:[-_]?\d{2}){1,2}\b", "", model_id or "")
    nums = [int(x) for x in re.findall(r"\d+", cleaned)]
    return tuple(nums[:4]) if nums else (0,)


def rank_gemini_models(model_names: Iterable[str]) -> list[str]:
    """
    Ranks ACTUALLY AVAILABLE Gemini models from `/v1beta/models`.
    Prioritizes canonical `3.5+` and `-latest` models ahead of newer discovered versions
    and keeps `2.5-*` strictly as trailing compatibility fallback.
    """
    available_clean: list[str] = []
    excluded = (
        "embedding", "imagen", "veo", "tts", "audio", "robotics", "aqa", "live",
        "learnlm", "gemma", "banana", "lyria", "omni", "computer", "image", "transcribe",
        "customtools", "thinking",
    )
    for raw in model_names:
        name = str(raw or "").replace("models/", "").strip()
        low = name.lower()
        if not low.startswith("gemini-") or any(bad in low for bad in excluded):
            continue
        if "exp" in low:
            continue
        ver = extract_version_tuple(low)
        if ver and ver[0] == 1:
            continue
        if ver and ver[:2] == (2, 0):
            continue
        available_clean.append(name)

    if not available_clean:
        return list(_GEMINI_FALLBACK_CHAIN)

    available_set = set(available_clean)
    ordered: list[str] = []
    seen: set[str] = set()

    # 1) Proven low-latency models that exist in `/v1beta/models`
    for fast_id in _PREFERRED_FAST_GEMINI:
        if fast_id in available_set and fast_id not in seen:
            seen.add(fast_id)
            ordered.append(fast_id)

    # 2) Remaining models sorted by stability -> version -> tier (so 3.x+ outranks 2.5-*)
    candidates: list[tuple[int, tuple[int, ...], int, str]] = []
    for name in available_clean:
        if name in seen:
            continue
        low = name.lower()
        ver = extract_version_tuple(low)
        is_stable = 0 if "preview" in low else 1
        if "flash-lite" in low:
            tier = 6
        elif "flash" in low:
            tier = 5
        elif "hydrogen" in low:
            tier = 4
        elif "neon" in low:
            tier = 3
        elif "pro" in low:
            tier = 2
        else:
            tier = 1
        candidates.append((is_stable, ver, tier, name))

    candidates.sort(key=lambda item: (item[0], item[1], item[2]), reverse=True)
    for _, _, _, name in candidates:
        if name not in seen:
            seen.add(name)
            ordered.append(name)
    for fb in _GEMINI_FALLBACK_CHAIN:
        if fb not in seen:
            seen.add(fb)
            ordered.append(fb)
    return ordered


def select_latest_gemini_model(model_names: Iterable[str]) -> str | None:
    ranked = rank_gemini_models(model_names)
    return ranked[0] if ranked else None


def select_latest_openai_model(model_ids: Iterable[str]) -> str | None:
    candidates: list[tuple[tuple[int, ...], int, str]] = []
    excluded = (
        "audio", "realtime", "transcribe", "tts", "image",
        "embedding", "whisper", "dall-e", "moderation",
    )
    for raw in model_ids:
        mid = str(raw or "").strip()
        low = mid.lower()
        if not low.startswith("gpt-") or any(bad in low for bad in excluded):
            continue
        ver = extract_version_tuple(low)
        tier = 5 if "astra" in low else 4 if "sol" in low else 3 if "pro" in low else 2
        candidates.append((ver, tier, mid))
    if not candidates:
        return None
    candidates.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return candidates[0][2]


def select_latest_anthropic_model(model_ids: Iterable[str]) -> str | None:
    candidates: list[tuple[tuple[int, ...], int, str]] = []
    for raw in model_ids:
        mid = str(raw or "").strip()
        low = mid.lower()
        if not low.startswith("claude-"):
            continue
        ver = extract_version_tuple(low)
        tier = (
            5 if "fable" in low
            else 4 if "opus" in low
            else 3 if "sonnet" in low
            else 2 if "haiku" in low
            else 1
        )
        candidates.append((ver, tier, mid))
    if not candidates:
        return None
    candidates.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return candidates[0][2]


def http_json(
    url: str,
    headers: dict[str, str],
    payload: dict[str, Any] | None = None,
    timeout: float = 15.0,
) -> dict[str, Any]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        url,
        data=data,
        headers=headers,
        method="POST" if payload is not None else "GET",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}


def _extract_json_object(raw_text: str) -> dict[str, Any] | None:
    cleaned = str(raw_text or "").strip()
    if not cleaned:
        return None
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.IGNORECASE).strip()
    try:
        obj = json.loads(cleaned)
        if isinstance(obj, dict):
            return obj
    except Exception:
        pass
    match = re.search(r"\{[\s\S]*\}", cleaned)
    if match:
        try:
            obj = json.loads(match.group(0))
            if isinstance(obj, dict):
                return obj
        except Exception:
            return None
    return None


class LLMClient(Protocol):
    """Protocol for LLM text & structured JSON generation."""

    def is_available(self) -> bool: ...

    def generate_text(
        self,
        prompt: str,
        *,
        system_prompt: str = "",
        max_tokens: int = 1200,
        temperature: float = 0.1,
    ) -> str: ...

    def generate_json(
        self,
        prompt: str,
        *,
        system_prompt: str = "",
        max_tokens: int = 450,
    ) -> dict[str, Any] | None: ...


class MultiProviderLLMClient:
    """Fault-tolerant LLM client cascading across configured Gemini, OpenAI, and Anthropic keys."""

    def __init__(self, keys: ProviderKeys, timeout_sec: float = 16.0) -> None:
        self.keys = keys
        self.timeout_sec = timeout_sec

    def is_available(self) -> bool:
        return self.keys.has_any_llm()

    def _resolve_gemini_models(self) -> list[str]:
        fp = _key_fingerprint(self.keys.gemini)
        cached = _GEMINI_RANKED_CACHE.get(fp)
        if cached:
            base = list(cached)
        else:
            base = list(_GEMINI_FALLBACK_CHAIN)
            try:
                resp = http_json(
                    "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100",
                    headers={"x-goog-api-key": self.keys.gemini},
                    timeout=4.0,
                )
                names: list[str] = []
                for m in resp.get("models", []):
                    if not isinstance(m, dict):
                        continue
                    methods = m.get("supportedGenerationMethods") or []
                    if methods and not any("generatecontent" in str(a).lower() for a in methods):
                        continue
                    m_name = str(m.get("name") or "").strip()
                    if m_name:
                        names.append(m_name)
                if names:
                    ranked = rank_gemini_models(names)[:6]
                    _GEMINI_RANKED_CACHE[fp] = ranked
                    base = list(ranked)
            except Exception:
                pass

        last_working = _LAST_WORKING_GEMINI.get(fp, "")
        if last_working:
            return [last_working, *[m for m in base if m != last_working]]
        return base

    def _call_gemini(
        self,
        prompt: str,
        *,
        system_prompt: str,
        max_tokens: int,
        temperature: float,
        json_mode: bool,
    ) -> str:
        """
        Direct REST `/v1beta/models/{model}:generateContent` client with strict per-request timeout.
        Eliminates `google-genai` SDK's internal `tenacity` 60-second retry stall on 503/429 models.
        """
        fp = _key_fingerprint(self.keys.gemini)
        models = self._resolve_gemini_models()
        candidates_window = models[:6]
        now_m = time.monotonic()
        active_models = [
            m for m in candidates_window
            if now_m >= _MODEL_COOLDOWN_UNTIL.get(f"gemini:{fp}:{m}", 0.0)
        ]
        if not active_models and candidates_window:
            active_models = [candidates_window[0]]

        last_err: Exception | None = None
        req_timeout = min(6.0, self.timeout_sec)

        for model_id in active_models:
            cool_key = f"gemini:{fp}:{model_id}"
            try:
                gen_cfg: dict[str, Any] = {
                    "temperature": temperature,
                    "maxOutputTokens": max(384, max_tokens),
                }
                if json_mode:
                    gen_cfg["responseMimeType"] = "application/json"

                payload: dict[str, Any] = {
                    "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                    "generationConfig": gen_cfg,
                }
                if system_prompt:
                    payload["systemInstruction"] = {"parts": [{"text": system_prompt}]}

                try:
                    resp = http_json(
                        f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent",
                        headers={
                            "Content-Type": "application/json",
                            "x-goog-api-key": self.keys.gemini,
                        },
                        payload=payload,
                        timeout=req_timeout,
                    )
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

                candidates = resp.get("candidates") or []
                if candidates and isinstance(candidates[0], dict):
                    parts = candidates[0].get("content", {}).get("parts") or []
                    texts = [
                        str(p.get("text", ""))
                        for p in parts
                        if isinstance(p, dict) and not p.get("thought") and p.get("text")
                    ]
                    joined = "".join(texts).strip()
                    if joined:
                        _LAST_WORKING_GEMINI[fp] = model_id
                        return joined
            except Exception as exc:
                last_err = exc
                if is_gemini_auth_error(exc):
                    _PROVIDER_COOLDOWN_UNTIL[f"gemini:{fp}"] = time.monotonic() + 120.0
                    break
                if _LAST_WORKING_GEMINI.get(fp) == model_id:
                    _LAST_WORKING_GEMINI.pop(fp, None)
                _MODEL_COOLDOWN_UNTIL[cool_key] = time.monotonic() + 600.0
                continue
        if last_err is not None:
            raise last_err
        return ""

    def _call_openai(
        self,
        prompt: str,
        *,
        system_prompt: str,
        max_tokens: int,
        temperature: float,
        json_mode: bool,
    ) -> str:
        headers = {
            "Authorization": f"Bearer {self.keys.openai}",
            "Content-Type": "application/json",
        }
        model_id = _MODEL_CACHE.get("openai")
        if not model_id:
            try:
                models_resp = http_json("https://api.openai.com/v1/models", headers=headers, timeout=6.0)
                ids = [m.get("id", "") for m in models_resp.get("data", []) if isinstance(m, dict)]
                model_id = select_latest_openai_model(ids)
            except Exception:
                model_id = None
            model_id = model_id or "gpt-4o-mini"
            _MODEL_CACHE["openai"] = model_id

        messages: list[dict[str, str]] = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})
        messages.append({"role": "user", "content": prompt})

        payload: dict[str, Any] = {
            "model": model_id,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if json_mode:
            payload["response_format"] = {"type": "json_object"}

        resp = http_json(
            "https://api.openai.com/v1/chat/completions",
            headers=headers,
            payload=payload,
            timeout=self.timeout_sec,
        )
        choices = resp.get("choices", [])
        if choices and isinstance(choices[0], dict):
            return str(choices[0].get("message", {}).get("content", "") or "").strip()
        return ""

    def _call_anthropic(
        self,
        prompt: str,
        *,
        system_prompt: str,
        max_tokens: int,
        temperature: float,
    ) -> str:
        headers = {
            "x-api-key": self.keys.anthropic,
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
        }
        model_id = _MODEL_CACHE.get("anthropic")
        if not model_id:
            try:
                models_resp = http_json("https://api.anthropic.com/v1/models", headers=headers, timeout=6.0)
                ids = [m.get("id", "") for m in models_resp.get("data", []) if isinstance(m, dict)]
                model_id = select_latest_anthropic_model(ids)
            except Exception:
                model_id = None
            model_id = model_id or "claude-3-5-sonnet-latest"
            _MODEL_CACHE["anthropic"] = model_id

        payload: dict[str, Any] = {
            "model": model_id,
            "max_tokens": max_tokens,
            "temperature": temperature,
            "messages": [{"role": "user", "content": prompt}],
        }
        if system_prompt:
            payload["system"] = system_prompt

        resp = http_json(
            "https://api.anthropic.com/v1/messages",
            headers=headers,
            payload=payload,
            timeout=self.timeout_sec,
        )
        texts = [
            str(blk.get("text", ""))
            for blk in resp.get("content", [])
            if isinstance(blk, dict) and blk.get("type") == "text"
        ]
        return "\n".join(t for t in texts if t).strip()

    def generate_text(
        self,
        prompt: str,
        *,
        system_prompt: str = "",
        max_tokens: int = 1200,
        temperature: float = 0.1,
    ) -> str:
        now_m = time.monotonic()
        gem_fp = _key_fingerprint(self.keys.gemini)
        if self.keys.gemini and now_m >= _PROVIDER_COOLDOWN_UNTIL.get(f"gemini:{gem_fp}", 0.0):
            try:
                out = self._call_gemini(
                    prompt,
                    system_prompt=system_prompt,
                    max_tokens=max_tokens,
                    temperature=temperature,
                    json_mode=False,
                )
                if out:
                    return out
            except Exception:
                pass

        if self.keys.openai and now_m >= _PROVIDER_COOLDOWN_UNTIL.get("openai", 0.0):
            try:
                out = self._call_openai(
                    prompt,
                    system_prompt=system_prompt,
                    max_tokens=max_tokens,
                    temperature=temperature,
                    json_mode=False,
                )
                if out:
                    return out
            except Exception as exc:
                if "401" in str(exc) or "429" in str(exc):
                    _PROVIDER_COOLDOWN_UNTIL["openai"] = time.monotonic() + 120.0

        if self.keys.anthropic and now_m >= _PROVIDER_COOLDOWN_UNTIL.get("anthropic", 0.0):
            try:
                out = self._call_anthropic(
                    prompt,
                    system_prompt=system_prompt,
                    max_tokens=max_tokens,
                    temperature=temperature,
                )
                if out:
                    return out
            except Exception as exc:
                if "401" in str(exc) or "429" in str(exc):
                    _PROVIDER_COOLDOWN_UNTIL["anthropic"] = time.monotonic() + 120.0

        return ""

    def generate_json(
        self,
        prompt: str,
        *,
        system_prompt: str = "",
        max_tokens: int = 450,
    ) -> dict[str, Any] | None:
        now_m = time.monotonic()
        gem_fp = _key_fingerprint(self.keys.gemini)
        if self.keys.gemini and now_m >= _PROVIDER_COOLDOWN_UNTIL.get(f"gemini:{gem_fp}", 0.0):
            try:
                raw = self._call_gemini(
                    prompt,
                    system_prompt=system_prompt,
                    max_tokens=max_tokens,
                    temperature=0.0,
                    json_mode=True,
                )
                parsed = _extract_json_object(raw)
                if parsed is not None:
                    return parsed
            except Exception:
                pass

        if self.keys.openai and now_m >= _PROVIDER_COOLDOWN_UNTIL.get("openai", 0.0):
            try:
                raw = self._call_openai(
                    prompt,
                    system_prompt=system_prompt,
                    max_tokens=max_tokens,
                    temperature=0.0,
                    json_mode=True,
                )
                parsed = _extract_json_object(raw)
                if parsed is not None:
                    return parsed
            except Exception:
                pass

        if self.keys.anthropic and now_m >= _PROVIDER_COOLDOWN_UNTIL.get("anthropic", 0.0):
            try:
                json_sys = (
                    f"{system_prompt}\nReturn ONLY a valid JSON object without markdown fences."
                    if system_prompt
                    else "Return ONLY a valid JSON object without markdown fences."
                )
                raw = self._call_anthropic(
                    prompt,
                    system_prompt=json_sys,
                    max_tokens=max_tokens,
                    temperature=0.0,
                )
                parsed = _extract_json_object(raw)
                if parsed is not None:
                    return parsed
            except Exception:
                pass

        return None
