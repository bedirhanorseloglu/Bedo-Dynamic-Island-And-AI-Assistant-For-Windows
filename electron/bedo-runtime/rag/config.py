"""
Production RAG Configuration & Provider Key Resolution for Bedo.

Centralizes environment variables (.env + process env), app_config (api_keys.json),
cache/index directories, chunking parameters, hybrid retrieval weights, reranker
settings, and retrieval grading thresholds.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import os
from pathlib import Path
from typing import Mapping

# Prevent Windows symlink warnings, hf_xet hangs, and tokenizer fork noise on Electron JSONL stdio
os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

RUNTIME_DIR = Path(__file__).resolve().parent.parent
WORKSPACE_ROOT = RUNTIME_DIR.parent.parent


def _parse_dotenv_file(dotenv_path: Path) -> dict[str, str]:
    """Lightweight, zero-dependency .env parser supporting quotes and comments."""
    values: dict[str, str] = {}
    if not dotenv_path.is_file():
        return values
    try:
        raw = dotenv_path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return values
    for raw_line in raw.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].strip()
        if "=" not in line:
            continue
        key, val = line.split("=", 1)
        clean_key = key.strip()
        clean_val = val.strip()
        if not clean_key:
            continue
        if len(clean_val) >= 2 and clean_val[0] == clean_val[-1] and clean_val[0] in {'"', "'"}:
            clean_val = clean_val[1:-1]
        else:
            # Strip trailing inline comments when unquoted
            comment_idx = clean_val.find(" #")
            if comment_idx != -1:
                clean_val = clean_val[:comment_idx].strip()
        values[clean_key] = clean_val
    return values


def _load_merged_env(explicit_env: Mapping[str, str] | None = None) -> dict[str, str]:
    merged: dict[str, str] = {}
    for candidate in (WORKSPACE_ROOT / ".env", RUNTIME_DIR / ".env"):
        merged.update(_parse_dotenv_file(candidate))
    merged.update(os.environ)
    if explicit_env:
        merged.update({k: str(v) for k, v in explicit_env.items() if v is not None})
    return merged


def _default_app_data_dir(env: Mapping[str, str]) -> Path:
    local_app_data = env.get("LOCALAPPDATA") or env.get("APPDATA")
    if local_app_data:
        return Path(local_app_data) / "Bedo"
    return Path.home() / ".bedo"


def _load_json_app_config() -> dict[str, object]:
    try:
        from app_config import load_app_config
        cfg = load_app_config()
        return cfg if isinstance(cfg, dict) else {}
    except Exception:
        return {}


@dataclass(slots=True)
class ProviderKeys:
    """Resolved API credentials across LLM and Web Search providers."""

    gemini: str = ""
    openai: str = ""
    anthropic: str = ""
    tavily: str = ""
    serper: str = ""

    def has_any_llm(self) -> bool:
        return bool(self.gemini or self.openai or self.anthropic)

    def has_dedicated_search_api(self) -> bool:
        return bool(self.tavily or self.serper)


@dataclass(slots=True)
class RagConfig:
    """Typed, immutable-by-convention configuration for Bedo's Hybrid RAG Engine."""

    # Storage & model cache directories
    index_dir: Path = field(default_factory=lambda: _default_app_data_dir(os.environ) / "rag_index")
    model_cache_dir: Path = field(default_factory=lambda: _default_app_data_dir(os.environ) / "models_cache")
    custom_roots: tuple[Path, ...] = ()

    # Ingestion & intelligent chunking
    chunk_size: int = 850
    chunk_overlap: int = 160
    min_chunk_chars: int = 36
    max_file_bytes: int = 4 * 1024 * 1024
    max_files_per_scope: int = 400
    max_chunks_per_file: int = 250

    # Dense + Sparse (BM25) Hybrid Retrieval
    embedding_backend: str = "fastembed"  # "fastembed" | "gemini" | "hash"
    dense_model_name: str = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
    dense_dim: int = 384
    dense_top_k: int = 20
    sparse_top_k: int = 20
    hybrid_candidates_k: int = 15
    rrf_k: int = 60
    dense_weight: float = 0.55
    sparse_weight: float = 0.45
    bm25_k1: float = 1.5
    bm25_b: float = 0.75

    # Cross-Encoder Reranking (top-15 -> top-5)
    reranker_backend: str = "fastembed"  # "fastembed" | "lexical_cross"
    reranker_model_name: str = "Xenova/ms-marco-MiniLM-L-6-v2"
    rerank_top_n: int = 5

    # Retrieval Grading & Agentic Web Search Fallback
    high_confidence_threshold: float = 0.58
    low_confidence_threshold: float = 0.30
    grounding_min_web_score: float = 0.24
    staleness_days_for_temporal: int = 45
    enable_llm_grader: bool = True
    enable_web_fallback: bool = True
    max_web_queries: int = 3
    max_web_results: int = 8
    max_web_pages_to_read: int = 3
    http_timeout_sec: float = 6.5

    # Credentials
    keys: ProviderKeys = field(default_factory=ProviderKeys)

    @classmethod
    def from_env(
        cls,
        explicit_gemini_key: str = "",
        explicit_env: Mapping[str, str] | None = None,
        index_dir: Path | None = None,
        custom_roots: tuple[Path, ...] | list[Path] | None = None,
    ) -> RagConfig:
        env = _load_merged_env(explicit_env)
        app_cfg = _load_json_app_config()
        app_data = _default_app_data_dir(env)

        def _pick_str(env_keys: tuple[str, ...], cfg_key: str = "", default: str = "") -> str:
            for ek in env_keys:
                val = (env.get(ek) or "").strip()
                if val:
                    return val
            if cfg_key:
                cval = str(app_cfg.get(cfg_key) or "").strip()
                if cval:
                    return cval
            return default

        keys = ProviderKeys(
            gemini=(explicit_gemini_key or "").strip()
            or _pick_str(("BEDO_GEMINI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY"), "gemini_api_key"),
            openai=_pick_str(("BEDO_OPENAI_API_KEY", "OPENAI_API_KEY"), "openai_api_key"),
            anthropic=_pick_str(("BEDO_ANTHROPIC_API_KEY", "ANTHROPIC_API_KEY"), "anthropic_api_key"),
            tavily=_pick_str(("BEDO_TAVILY_API_KEY", "TAVILY_API_KEY"), "tavily_api_key"),
            serper=_pick_str(("BEDO_SERPER_API_KEY", "SERPER_API_KEY"), "serper_api_key"),
        )

        # Voice tool calls should use the selected account for grading and synthesis.
        voice_provider = env.get("BEDO_VOICE_PROVIDER")
        if voice_provider in ("openai", "claude"):
            keys = ProviderKeys(openai=keys.openai if voice_provider == "openai" else "",
                                anthropic=keys.anthropic if voice_provider == "claude" else "",
                                tavily=keys.tavily, serper=keys.serper)

        resolved_index_dir = index_dir or Path(
            _pick_str(("BEDO_RAG_INDEX_DIR",), "rag_index_dir", str(app_data / "rag_index"))
        )
        resolved_model_cache = Path(
            _pick_str(("BEDO_RAG_MODELS_DIR",), "rag_models_dir", str(app_data / "models_cache"))
        )

        roots: list[Path] = []
        if custom_roots:
            roots.extend(Path(p) for p in custom_roots)
        else:
            raw_dirs = _pick_str(("BEDO_RAG_DIRS",), "")
            if raw_dirs:
                for part in raw_dirs.split(os.pathsep):
                    clean_p = part.strip()
                    if clean_p:
                        roots.append(Path(os.path.expandvars(os.path.expanduser(clean_p))))
            cfg_dirs = app_cfg.get("rag_directories")
            if isinstance(cfg_dirs, list):
                for item in cfg_dirs:
                    clean_p = str(item or "").strip()
                    if clean_p:
                        roots.append(Path(os.path.expandvars(os.path.expanduser(clean_p))))

        def _int_env(name: str, default: int) -> int:
            raw = (env.get(name) or "").strip()
            if not raw:
                return default
            try:
                return max(1, int(raw))
            except ValueError:
                return default

        def _float_env(name: str, default: float) -> float:
            raw = (env.get(name) or "").strip()
            if not raw:
                return default
            try:
                return float(raw)
            except ValueError:
                return default

        def _bool_env(name: str, default: bool) -> bool:
            raw = (env.get(name) or "").strip().lower()
            if not raw:
                return default
            return raw not in {"0", "false", "no", "off"}

        return cls(
            index_dir=resolved_index_dir,
            model_cache_dir=resolved_model_cache,
            custom_roots=tuple(roots),
            chunk_size=_int_env("BEDO_RAG_CHUNK_SIZE", 850),
            chunk_overlap=_int_env("BEDO_RAG_CHUNK_OVERLAP", 160),
            max_file_bytes=_int_env("BEDO_RAG_MAX_FILE_BYTES", 4 * 1024 * 1024),
            max_files_per_scope=_int_env("BEDO_RAG_MAX_FILES", 400),
            embedding_backend=_pick_str(("BEDO_RAG_EMBED_BACKEND",), "rag_embed_backend", "fastembed").lower(),
            dense_model_name=_pick_str(
                ("BEDO_RAG_DENSE_MODEL",),
                "rag_dense_model",
                "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2",
            ),
            hybrid_candidates_k=_int_env("BEDO_RAG_CANDIDATES_K", 15),
            reranker_backend=_pick_str(("BEDO_RAG_RERANK_BACKEND",), "rag_rerank_backend", "fastembed").lower(),
            reranker_model_name=_pick_str(
                ("BEDO_RAG_RERANK_MODEL",),
                "rag_rerank_model",
                "Xenova/ms-marco-MiniLM-L-6-v2",
            ),
            rerank_top_n=_int_env("BEDO_RAG_RERANK_TOP_N", 5),
            high_confidence_threshold=_float_env("BEDO_RAG_HIGH_CONFIDENCE", 0.58),
            low_confidence_threshold=_float_env("BEDO_RAG_LOW_CONFIDENCE", 0.30),
            enable_llm_grader=_bool_env("BEDO_RAG_LLM_GRADER", True),
            enable_web_fallback=_bool_env("BEDO_RAG_WEB_FALLBACK", True),
            keys=keys,
        )
