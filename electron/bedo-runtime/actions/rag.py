"""
Bedo RAG Action Facade (`actions/rag.py`).

Thin integration layer connecting Bedo's runtime tools (`rag_query`, `local_rag_query`,
`web_search_answer`) and `mem0_layer.py` model-discovery helpers to the modular
production Hybrid RAG architecture in `rag/*`.
"""

from __future__ import annotations

from rag import (
    DEFAULT_GEMINI_MODEL,
    RagResponse,
    get_default_pipeline,
    http_json as _http_json,
    is_gemini_auth_error,
    is_gemini_model_unavailable_error,
    rank_gemini_models,
    reset_default_pipeline,
    select_latest_anthropic_model,
    select_latest_gemini_model,
    select_latest_openai_model,
)
from rag.text_utils import fold_ascii


def clear_rag_caches() -> None:
    """Resets active RAG pipeline caches, model discovery caches, and cooldowns when API keys change."""
    reset_default_pipeline()


def rag_query_structured(
    query: str,
    *,
    scope: str = "all",
    mode: str = "auto",
    detail: str = "concise",
    top_k: int = 5,
    api_key: str = "",
) -> RagResponse:
    """Executes the full Agentic Hybrid RAG pipeline and returns the typed `RagResponse`."""
    normalized_mode = str(mode or "auto").strip().lower()
    if normalized_mode not in {"auto", "local_only", "web_only"}:
        normalized_mode = "auto"
    pipeline = get_default_pipeline(explicit_gemini_key=api_key)
    return pipeline.run(
        query,
        scope=scope,
        mode=normalized_mode,  # type: ignore[arg-type]
        detail=detail,
        top_n=max(1, int(top_k)),
    )


def rag_query(
    query: str,
    scope: str = "all",
    detail: str = "concise",
    top_k: int = 5,
    api_key: str = "",
) -> str:
    """
    Unified Agentic Hybrid RAG entry point:
    1. Searches local documents via Dense (Qdrant) + Sparse (BM25) Hybrid Search & Cross-Encoder Reranking.
    2. Audits relevance & freshness via Retrieval Grading (`LLM-as-a-Judge` + confidence thresholds).
    3. Automatically falls back to or synthesizes with live Web Search when local knowledge is missing or stale.
    4. Returns strictly grounded, cited Markdown (or honestly abstains if no verified evidence exists).
    """
    clean_q = str(query or "").strip()
    if not clean_q:
        return "Aranacak geçerli bir sorgu belirtilmedi."
    resp = rag_query_structured(
        clean_q,
        scope=scope,
        mode="auto",
        detail=detail,
        top_k=top_k,
        api_key=api_key,
    )
    return resp.answer_markdown


def local_rag_query(
    query: str,
    scope: str = "all",
    top_k: int = 5,
    detail: str = "concise",
    allow_web_fallback: bool = True,
) -> str:
    """
    Searches local documents (and semantic memory) with Hybrid Dense+BM25 retrieval,
    Cross-Encoder reranking, and automatic Agentic Web Search fallback when local
    documents lack sufficient/fresh answers (configurable via `allow_web_fallback`).
    """
    clean_q = str(query or "").strip()
    if not clean_q:
        return "Aranacak geçerli bir sorgu belirtilmedi."

    sc = fold_ascii(scope or "all")
    if sc in {"memory", "hafiza", "bellek"}:
        pipeline = get_default_pipeline()
        _, _, mem_notes = pipeline.retrieve_and_grade(clean_q, scope="memory", top_n=top_k)
        if mem_notes:
            max_chars = 420 if str(detail or "").strip().lower() == "deep" else 280
            lines = [f"[Hafıza] {note[:max_chars]}" for note in mem_notes]
            return "Semantik hafızadan bulunan ilgili bilgiler:\n" + "\n".join(lines)
        return f"Hafızada '{clean_q}' ile eşleşen bir kayıt bulunamadı."

    mode = "auto" if allow_web_fallback else "local_only"
    resp = rag_query_structured(
        clean_q,
        scope=scope,
        mode=mode,
        detail=detail,
        top_k=top_k,
    )
    return resp.answer_markdown


def web_search_answer(
    query: str,
    api_key: str = "",
    detail: str = "concise",
) -> str:
    """
    Executes multi-source Agentic Web Search + Deep Webpage Extraction + Strict Grounded Synthesis
    with inline `[W1]` citations and `### Kaynaklar` URL references.
    """
    clean_q = str(query or "").strip()
    if not clean_q:
        return "Aranacak soru belirtilmedi."

    resp = rag_query_structured(
        clean_q,
        scope="all",
        mode="web_only",
        detail=detail,
        api_key=api_key,
    )
    return resp.answer_markdown


__all__ = [
    "DEFAULT_GEMINI_MODEL",
    "_http_json",
    "clear_rag_caches",
    "is_gemini_auth_error",
    "is_gemini_model_unavailable_error",
    "local_rag_query",
    "rag_query",
    "rag_query_structured",
    "rank_gemini_models",
    "select_latest_anthropic_model",
    "select_latest_gemini_model",
    "select_latest_openai_model",
    "web_search_answer",
]
