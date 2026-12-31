"""
End-to-End Agentic Hybrid RAG Pipeline (`BedoRagPipeline`).

Orchestrates:
1. Incremental Local Ingestion & Structure-Aware Chunking (`HybridIndexStore` + `IntelligentChunker`)
2. Hybrid Dense (Qdrant / FastEmbed Multilingual) + Sparse (Turkish BM25Okapi) Search via RRF (`top-15`)
3. Cross-Encoder Reranking (`top-15 -> top-5`)
4. Retrieval Grading & Temporal Freshness Audit (`LLM-as-a-Judge` + Confidence Gate)
5. Conditional Agentic Web Search Fallback & Deep Webpage Extraction (`Tavily/Serper/DDG/Yahoo/News/Wiki`)
6. Strict Hallucination-Controlled Grounded Synthesis & Citation Formatting (`[L1]`, `[W1]`, `### Kaynaklar`)

Also provides a JSON CLI (`python -m rag.pipeline --query "..." --mode retrieve|answer`)
for seamless IPC integration with Electron's Node main process.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
import threading
import time
from typing import Literal, Sequence

# Ensure parent runtime directory is importable when invoked via `python -m rag.pipeline`
_RUNTIME_ROOT = Path(__file__).resolve().parent.parent
if str(_RUNTIME_ROOT) not in sys.path:
    sys.path.insert(0, str(_RUNTIME_ROOT))

from rag.config import RagConfig
from rag.evidence import focused_excerpt
from rag.generator import GroundedGenerator
from rag.grader import RetrievalGrader, build_optimized_search_queries
from rag.index_store import EmbeddingProvider, HybridIndexStore
from rag.llm_client import LLMClient, MultiProviderLLMClient, clear_llm_caches
from rag.models import RagResponse, RetrievalGrade, ScoredCandidate, WebSearchResult
from rag.reranker import CrossEncoderReranker, Reranker
from rag.text_utils import fold_ascii, has_temporal_or_live_intent
from rag.web_search import AgenticWebSearcher, WebSearcher

PipelineMode = Literal["auto", "local_only", "web_only"]


class BedoRagPipeline:
    """Production-grade, dependency-injectable Agentic Hybrid RAG Engine."""

    def __init__(
        self,
        config: RagConfig | None = None,
        *,
        embedder: EmbeddingProvider | None = None,
        index_store: HybridIndexStore | None = None,
        reranker: Reranker | None = None,
        llm_client: LLMClient | None = None,
        grader: RetrievalGrader | None = None,
        web_searcher: WebSearcher | None = None,
        generator: GroundedGenerator | None = None,
    ) -> None:
        self.config = config or RagConfig.from_env()
        self.llm: LLMClient = llm_client or MultiProviderLLMClient(self.config.keys)
        self.index_store = index_store or HybridIndexStore(self.config, embedder=embedder)
        self.reranker: Reranker = reranker or CrossEncoderReranker(self.config)
        self.grader = grader or RetrievalGrader(self.config, llm_client=self.llm)
        self.web_searcher: WebSearcher = web_searcher or AgenticWebSearcher(self.config)
        self.generator = generator or GroundedGenerator(self.config, llm_client=self.llm)

    def close(self) -> None:
        self.index_store.close()

    @staticmethod
    def _fetch_semantic_memories(query: str, scope: str, limit: int = 4) -> list[str]:
        sc = fold_ascii(scope or "all")
        if sc not in {"all", "hepsi", "genel", "memory", "hafiza", "bellek"}:
            return []
        try:
            from memory.mem0_layer import search_semantic_memories

            hits = search_semantic_memories(query, limit=limit)
            notes: list[str] = []
            for h in hits:
                txt = str(h.get("memory") or "").strip()
                if txt and txt not in notes:
                    notes.append(txt)
            return notes
        except Exception:
            return []

    def retrieve_and_grade(
        self,
        query: str,
        *,
        scope: str = "all",
        top_n: int | None = None,
        explicit_files: Sequence[Path] | None = None,
    ) -> tuple[list[ScoredCandidate], RetrievalGrade, list[str]]:
        """
        Executes Hybrid Retrieval (`top-15`), Cross-Encoder Reranking (`top-5`),
        and Retrieval Grading without final LLM text synthesis.
        """
        clean_q = str(query or "").strip()
        if not clean_q:
            empty_grade = RetrievalGrade(
                status="insufficient",
                confidence=0.0,
                needs_web_search=False,
                reason="Boş sorgu.",
            )
            return [], empty_grade, []

        sc = fold_ascii(scope or "all")
        memory_notes = [] if explicit_files is not None else self._fetch_semantic_memories(clean_q, scope=scope)
        if sc in {"memory", "hafiza", "bellek"}:
            grade = RetrievalGrade(
                status="sufficient" if memory_notes else "insufficient",
                confidence=0.85 if memory_notes else 0.0,
                needs_web_search=False,
                reason="Semantik hafıza sorgulandı.",
            )
            return [], grade, memory_notes

        candidates = self.index_store.hybrid_search(
            clean_q,
            scope=scope,
            candidates_k=self.config.hybrid_candidates_k,
            explicit_files=explicit_files,
        )
        effective_top_n = max(1, int(top_n or self.config.rerank_top_n))
        reranked = self.reranker.rerank(clean_q, candidates, top_n=effective_top_n)
        grade = self.grader.grade(clean_q, reranked)
        return reranked, grade, memory_notes

    def run(
        self,
        query: str,
        *,
        scope: str = "all",
        mode: PipelineMode = "auto",
        detail: str = "concise",
        top_n: int | None = None,
        explicit_files: Sequence[Path] | None = None,
    ) -> RagResponse:
        """Executes the full Agentic Hybrid RAG pipeline and returns a structured `RagResponse`."""
        t0 = time.perf_counter()
        clean_q = str(query or "").strip()
        if not clean_q:
            empty_grade = RetrievalGrade(
                status="insufficient",
                confidence=0.0,
                needs_web_search=False,
                reason="Aranacak geçerli bir soru belirtilmedi.",
            )
            return RagResponse(
                query="",
                answer_markdown="Lütfen araştırılacak geçerli bir soru veya konu belirtin.",
                route="abstained",
                confidence=0.0,
                grade=empty_grade,
                abstained=True,
                latency_ms=0.0,
            )

        is_deep = str(detail or "").strip().lower() == "deep"
        effective_top_n = max(1, int(top_n or max(self.config.rerank_top_n, 6 if is_deep else 1)))

        reranked_local: list[ScoredCandidate] = []
        memory_notes: list[str] = []
        web_results: list[WebSearchResult] = []

        if mode == "web_only":
            temporal = has_temporal_or_live_intent(clean_q)
            opt_queries = build_optimized_search_queries(
                clean_q,
                has_temporal=temporal,
                max_queries=self.config.max_web_queries,
            )
            grade = RetrievalGrade(
                status="insufficient",
                confidence=0.0,
                needs_web_search=True,
                reason="Doğrudan web araştırması modu seçildi.",
                optimized_queries=opt_queries,
                has_temporal_intent=temporal,
            )
            web_results = self.web_searcher.search(
                opt_queries,
                original_question=clean_q,
                max_results=self.config.max_web_results,
            )
        else:
            reranked_local, grade, memory_notes = self.retrieve_and_grade(
                clean_q,
                scope=scope,
                top_n=effective_top_n,
                explicit_files=explicit_files,
            )
            if mode == "auto" and grade.needs_web_search and self.config.enable_web_fallback:
                search_queries = grade.optimized_queries or build_optimized_search_queries(
                    clean_q,
                    has_temporal=grade.has_temporal_intent,
                    max_queries=self.config.max_web_queries,
                )
                web_results = self.web_searcher.search(
                    search_queries,
                    original_question=clean_q,
                    max_results=self.config.max_web_results,
                )
            elif mode == "local_only":
                grade.needs_web_search = False

        response = self.generator.synthesize(
            query=clean_q,
            grade=grade,
            local_sources=reranked_local,
            web_sources=web_results,
            memory_notes=memory_notes,
            detail=detail,
        )
        response.latency_ms = (time.perf_counter() - t0) * 1000.0
        return response


# ── Process-wide Lazy Singleton Management ──────────────────────────────────

_PIPELINE_LOCK = threading.RLock()
_DEFAULT_PIPELINE: BedoRagPipeline | None = None
_DEFAULT_KEY_SIGNATURE: str = ""


def get_default_pipeline(explicit_gemini_key: str = "") -> BedoRagPipeline:
    global _DEFAULT_PIPELINE, _DEFAULT_KEY_SIGNATURE
    cfg = RagConfig.from_env(explicit_gemini_key=explicit_gemini_key)
    sig = "|".join([
        cfg.keys.gemini[-6:],
        cfg.keys.openai[-6:],
        cfg.keys.anthropic[-6:],
        cfg.keys.tavily[-6:],
        cfg.keys.serper[-6:],
        str(cfg.index_dir),
        cfg.embedding_backend,
    ])
    with _PIPELINE_LOCK:
        if _DEFAULT_PIPELINE is None or sig != _DEFAULT_KEY_SIGNATURE:
            if _DEFAULT_PIPELINE is not None:
                _DEFAULT_PIPELINE.close()
            _DEFAULT_PIPELINE = BedoRagPipeline(config=cfg)
            _DEFAULT_KEY_SIGNATURE = sig
        return _DEFAULT_PIPELINE


def reset_default_pipeline() -> None:
    global _DEFAULT_PIPELINE, _DEFAULT_KEY_SIGNATURE
    clear_llm_caches()
    with _PIPELINE_LOCK:
        if _DEFAULT_PIPELINE is not None:
            _DEFAULT_PIPELINE.close()
            _DEFAULT_PIPELINE = None
        _DEFAULT_KEY_SIGNATURE = ""


def _cli_main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description="Bedo Production Hybrid RAG CLI")
    parser.add_argument("--query", required=True, help="User question to retrieve or answer")
    parser.add_argument("--scope", default="all", help="Search scope (all, desktop, documents, downloads, or path)")
    parser.add_argument("--action", choices=["retrieve", "answer"], default="answer")
    parser.add_argument("--mode", choices=["auto", "local_only", "web_only"], default="auto")
    parser.add_argument("--detail", choices=["concise", "deep"], default="concise")
    parser.add_argument("--top-n", type=int, default=5)
    args = parser.parse_args(argv)

    pipeline = get_default_pipeline()
    try:
        if args.action == "retrieve":
            chunks, grade, mem_notes = pipeline.retrieve_and_grade(
                args.query,
                scope=args.scope,
                top_n=args.top_n,
            )
            sources = [c.to_dict() for c in chunks]
            # Electron forwards at most 1400 characters per result to chat.
            for item in sources:
                chunk = item["chunk"]
                chunk["text"] = focused_excerpt(args.query, chunk["text"], 1400)
            payload = {
                "ok": True,
                "query": args.query,
                "grade": grade.to_dict(),
                "local_sources": sources,
                "memory_notes": mem_notes,
            }
        else:
            resp = pipeline.run(
                args.query,
                scope=args.scope,
                mode=args.mode,  # type: ignore[arg-type]
                detail=args.detail,
                top_n=args.top_n,
            )
            payload = {"ok": True, **resp.to_dict()}
        sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
        sys.stdout.flush()
        return 0
    except Exception as exc:
        sys.stdout.write(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False) + "\n")
        sys.stdout.flush()
        return 1
    finally:
        pipeline.close()


if __name__ == "__main__":
    raise SystemExit(_cli_main())
