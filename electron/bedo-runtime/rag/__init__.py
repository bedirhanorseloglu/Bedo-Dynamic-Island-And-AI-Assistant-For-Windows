"""
Bedo Production Hybrid RAG Package (`electron/bedo-runtime/rag`).

Exports the typed configuration, domain models, structure-aware chunker,
incremental Qdrant+BM25 hybrid store, Cross-Encoder reranker, LLM-as-a-Judge
retrieval grader, multi-provider web researcher, grounded generator, and
end-to-end `BedoRagPipeline`.
"""

from rag.chunker import IntelligentChunker
from rag.config import ProviderKeys, RagConfig
from rag.generator import ABSTENTION_MARKER, GroundedGenerator
from rag.grader import RetrievalGrader, build_optimized_search_queries
from rag.index_store import (
    EmbeddingProvider,
    FastEmbedEmbedder,
    HashNgramEmbedder,
    HybridIndexStore,
)
from rag.llm_client import (
    DEFAULT_GEMINI_MODEL,
    LLMClient,
    MultiProviderLLMClient,
    clear_llm_caches,
    http_json,
    is_gemini_auth_error,
    is_gemini_model_unavailable_error,
    rank_gemini_models,
    select_latest_anthropic_model,
    select_latest_gemini_model,
    select_latest_openai_model,
)
from rag.models import (
    ChunkMetadata,
    CitationRef,
    DocumentChunk,
    QueryRoute,
    RagResponse,
    RetrievalGrade,
    ScoredCandidate,
    WebSearchResult,
)
from rag.pipeline import BedoRagPipeline, get_default_pipeline, reset_default_pipeline
from rag.reranker import CrossEncoderReranker, Reranker
from rag.web_search import AgenticWebSearcher, WebSearcher

__all__ = [
    "ABSTENTION_MARKER",
    "AgenticWebSearcher",
    "BedoRagPipeline",
    "ChunkMetadata",
    "CitationRef",
    "CrossEncoderReranker",
    "DEFAULT_GEMINI_MODEL",
    "DocumentChunk",
    "EmbeddingProvider",
    "FastEmbedEmbedder",
    "GroundedGenerator",
    "HashNgramEmbedder",
    "HybridIndexStore",
    "IntelligentChunker",
    "LLMClient",
    "MultiProviderLLMClient",
    "ProviderKeys",
    "QueryRoute",
    "RagConfig",
    "RagResponse",
    "Reranker",
    "RetrievalGrade",
    "RetrievalGrader",
    "ScoredCandidate",
    "WebSearchResult",
    "WebSearcher",
    "build_optimized_search_queries",
    "clear_llm_caches",
    "get_default_pipeline",
    "http_json",
    "is_gemini_auth_error",
    "is_gemini_model_unavailable_error",
    "rank_gemini_models",
    "reset_default_pipeline",
    "select_latest_anthropic_model",
    "select_latest_gemini_model",
    "select_latest_openai_model",
]
