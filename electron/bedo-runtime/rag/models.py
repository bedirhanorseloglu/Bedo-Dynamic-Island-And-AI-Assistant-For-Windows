"""
Strongly-typed Domain Models for Bedo's Production Hybrid RAG Architecture.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any, Literal

GradeStatus = Literal["sufficient", "partial", "insufficient", "stale"]
QueryRoute = Literal["local_only", "web_fallback", "hybrid_synthesis", "abstained"]
CitationKind = Literal["local", "web", "memory"]


@dataclass(slots=True)
class ChunkMetadata:
    """Rich provenance metadata attached to every indexed document chunk."""

    doc_id: str
    chunk_id: str
    source_path: str
    file_name: str
    file_ext: str
    section_title: str = "Genel"
    page_number: int | None = None
    chunk_index: int = 0
    total_chunks: int = 1
    line_start: int | None = None
    line_end: int | None = None
    modified_at: str = ""
    modified_ts: float = 0.0
    content_hash: str = ""

    def format_locator(self) -> str:
        """Human-readable section/page locator for inline citations."""
        parts: list[str] = []
        if self.section_title and self.section_title not in {"Genel", "General"}:
            parts.append(f"Bölüm: {self.section_title}")
        if self.page_number is not None:
            parts.append(f"s. {self.page_number}")
        elif self.line_start is not None and self.line_end is not None:
            if self.line_start == self.line_end:
                parts.append(f"satır {self.line_start}")
            else:
                parts.append(f"satır {self.line_start}-{self.line_end}")
        if self.modified_at:
            parts.append(f"Tarih: {self.modified_at}")
        return ", ".join(parts)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, raw: dict[str, Any]) -> ChunkMetadata:
        return cls(
            doc_id=str(raw.get("doc_id") or ""),
            chunk_id=str(raw.get("chunk_id") or ""),
            source_path=str(raw.get("source_path") or ""),
            file_name=str(raw.get("file_name") or ""),
            file_ext=str(raw.get("file_ext") or ""),
            section_title=str(raw.get("section_title") or "Genel"),
            page_number=int(raw["page_number"]) if raw.get("page_number") is not None else None,
            chunk_index=int(raw.get("chunk_index") or 0),
            total_chunks=int(raw.get("total_chunks") or 1),
            line_start=int(raw["line_start"]) if raw.get("line_start") is not None else None,
            line_end=int(raw["line_end"]) if raw.get("line_end") is not None else None,
            modified_at=str(raw.get("modified_at") or ""),
            modified_ts=float(raw.get("modified_ts") or 0.0),
            content_hash=str(raw.get("content_hash") or ""),
        )


@dataclass(slots=True)
class DocumentChunk:
    """A structure-preserving text chunk paired with contextual embedding text and metadata."""

    chunk_id: str
    text: str
    contextual_text: str
    metadata: ChunkMetadata

    def to_dict(self) -> dict[str, Any]:
        return {
            "chunk_id": self.chunk_id,
            "text": self.text,
            "contextual_text": self.contextual_text,
            "metadata": self.metadata.to_dict(),
        }

    @classmethod
    def from_dict(cls, raw: dict[str, Any]) -> DocumentChunk:
        meta = ChunkMetadata.from_dict(raw.get("metadata") or {})
        return cls(
            chunk_id=str(raw.get("chunk_id") or meta.chunk_id),
            text=str(raw.get("text") or ""),
            contextual_text=str(raw.get("contextual_text") or raw.get("text") or ""),
            metadata=meta,
        )


@dataclass(slots=True)
class ScoredCandidate:
    """Retrieval candidate carrying dense, sparse (BM25), RRF hybrid, and Cross-Encoder scores."""

    chunk: DocumentChunk
    dense_score: float = 0.0
    sparse_score: float = 0.0
    hybrid_score: float = 0.0
    rerank_score: float = 0.0
    final_score: float = 0.0
    dense_rank: int | None = None
    sparse_rank: int | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "chunk": self.chunk.to_dict(),
            "dense_score": round(self.dense_score, 4),
            "sparse_score": round(self.sparse_score, 4),
            "hybrid_score": round(self.hybrid_score, 4),
            "rerank_score": round(self.rerank_score, 4),
            "final_score": round(self.final_score, 4),
            "dense_rank": self.dense_rank,
            "sparse_rank": self.sparse_rank,
        }


@dataclass(slots=True)
class WebSearchResult:
    """A single verified web search hit (with optional deep-extracted full page passages)."""

    title: str
    url: str
    snippet: str
    full_content: str = ""
    published_date: str = ""
    source_engine: str = "web"
    score: float = 0.0

    def effective_excerpt(self, max_chars: int = 1200) -> str:
        body = (self.full_content or self.snippet or "").strip()
        if len(body) <= max_chars:
            return body
        return body[:max_chars].rsplit(" ", 1)[0].strip() + "..."

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(slots=True)
class RetrievalGrade:
    """Outcome of local retrieval relevance, sufficiency, and freshness evaluation."""

    status: GradeStatus
    confidence: float
    needs_web_search: bool
    reason: str
    optimized_queries: list[str] = field(default_factory=list)
    has_temporal_intent: bool = False
    missing_aspects: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(slots=True)
class CitationRef:
    """Structured citation reference rendered inline and in the final 'Kaynaklar' footer."""

    ref_id: str
    kind: CitationKind
    label: str
    source_path_or_url: str
    section_or_page: str = ""
    date: str = ""
    snippet: str = ""

    def format_markdown_bullet(self) -> str:
        if self.kind == "web":
            date_part = f" ({self.date})" if self.date else ""
            return f"- **[{self.ref_id}]** [{self.label}]({self.source_path_or_url}){date_part}"
        if self.kind == "local":
            meta_parts = [p for p in (self.section_or_page, f"Tarih: {self.date}" if self.date and "Tarih:" not in self.section_or_page else "") if p]
            meta_suffix = f" — *{', '.join(meta_parts)}*" if meta_parts else ""
            file_uri = _path_to_file_uri(self.source_path_or_url)
            if file_uri:
                return f"- **[{self.ref_id}]** [{self.label}]({file_uri}){meta_suffix}"
            return f"- **[{self.ref_id}]** `{self.label}`{meta_suffix}"
        return f"- **[{self.ref_id}]** Kalıcı Hafıza: {self.label}"

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(slots=True)
class RagResponse:
    """Complete, transparent output of Bedo's Agentic Hybrid RAG Pipeline."""

    query: str
    answer_markdown: str
    route: QueryRoute
    confidence: float
    grade: RetrievalGrade
    local_sources: list[ScoredCandidate] = field(default_factory=list)
    web_sources: list[WebSearchResult] = field(default_factory=list)
    memory_notes: list[str] = field(default_factory=list)
    citations: list[CitationRef] = field(default_factory=list)
    latency_ms: float = 0.0
    abstained: bool = False

    def to_dict(self) -> dict[str, Any]:
        return {
            "query": self.query,
            "answer_markdown": self.answer_markdown,
            "route": self.route,
            "confidence": round(self.confidence, 4),
            "grade": self.grade.to_dict(),
            "local_sources": [s.to_dict() for s in self.local_sources],
            "web_sources": [w.to_dict() for w in self.web_sources],
            "memory_notes": list(self.memory_notes),
            "citations": [c.to_dict() for c in self.citations],
            "latency_ms": round(self.latency_ms, 2),
            "abstained": self.abstained,
        }


def _path_to_file_uri(raw_path: str) -> str:
    clean = str(raw_path or "").strip()
    if not clean:
        return ""
    if clean.startswith(("file://", "http://", "https://")):
        return clean
    try:
        from pathlib import Path
        p = Path(clean)
        if p.is_absolute():
            return p.as_uri()
    except Exception:
        pass
    normalized = clean.replace("\\", "/")
    if not normalized.startswith("/"):
        normalized = "/" + normalized
    return f"file://{normalized}"
