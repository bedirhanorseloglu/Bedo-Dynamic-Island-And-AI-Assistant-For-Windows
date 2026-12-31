"""
Cross-Encoder Reranking Stage (`top-15 -> top-5`).

Scores hybrid retrieval candidates jointly against the user query using:
1. Local ONNX Cross-Encoder (`fastembed.rerank.cross_encoder.TextCrossEncoder`) with
   temperature-scaled sigmoid calibration (`logits -> [0.0, 1.0]`).
2. Multilingual contextual alignment & exact query-concept/phrase verification so Turkish
   inflected terms, technical identifiers, and multi-hop table rows are ranked with high precision.
"""

from __future__ import annotations

import math
from pathlib import Path
import threading
from typing import Protocol, Sequence

from rag.config import RagConfig
from rag.models import ScoredCandidate
from rag.evidence import contains_phrase, distinct_passages, focused_excerpt
from rag.text_utils import extract_key_phrases, lower_tr, tokenize_for_bm25


def _sigmoid(x: float, scale: float = 0.45) -> float:
    clamped = max(-30.0, min(30.0, float(x) * scale))
    return 1.0 / (1.0 + math.exp(-clamped))


def _lexical_cross_attention_score(query: str, contextual_doc: str) -> float:
    """
    Fine-grained query-document cross-interaction score measuring:
    - Unique query concept coverage in document + section header
    - Bigram / proximity ordering bonus (adjacent query terms appearing within a 45-char window)
    - Quoted phrase & version/identifier exact match bonus
    """
    q_toks = list(dict.fromkeys(tokenize_for_bm25(query, include_stems=True, include_ascii_aliases=False)))
    if not q_toks:
        return 0.0

    doc_toks = set(tokenize_for_bm25(contextual_doc, include_stems=True, include_ascii_aliases=True))
    matched = [t for t in q_toks if t in doc_toks]
    coverage = len(matched) / len(q_toks)

    doc_low = lower_tr(contextual_doc)
    # Proximity / bigram coherence check
    proximity_hits = 0
    if len(q_toks) >= 2:
        for i in range(len(q_toks) - 1):
            t1, t2 = q_toks[i], q_toks[i + 1]
            p1 = doc_low.find(t1[: min(len(t1), 5)])
            p2 = doc_low.find(t2[: min(len(t2), 5)])
            if p1 != -1 and p2 != -1 and abs(p2 - p1) <= 65:
                proximity_hits += 1
        proximity_ratio = proximity_hits / (len(q_toks) - 1)
    else:
        proximity_ratio = coverage

    phrase_bonus = 0.0
    for phr in extract_key_phrases(query):
        if contains_phrase(doc_low, phr):
            phrase_bonus = min(0.20, phrase_bonus + 0.12)

    return min(1.0, 0.68 * coverage + 0.22 * proximity_ratio + phrase_bonus)


class Reranker(Protocol):
    """Protocol for pluggable Cross-Encoder reranking implementations."""

    def rerank(
        self,
        query: str,
        candidates: Sequence[ScoredCandidate],
        top_n: int | None = None,
    ) -> list[ScoredCandidate]: ...


class CrossEncoderReranker:
    """
    Production Cross-Encoder Reranker combining ONNX `TextCrossEncoder` pair scoring
    with multilingual dense + cross-lexical calibration (`top-15 -> top-5`).
    """

    def __init__(self, config: RagConfig) -> None:
        self.config = config
        self._model = None
        self._lock = threading.Lock()
        self._disabled = (config.reranker_backend or "").strip().lower() == "lexical_cross"

    def _ensure_model(self):
        if self._disabled or self._model is not None:
            return self._model
        with self._lock:
            if self._disabled or self._model is not None:
                return self._model
            try:
                from fastembed.rerank.cross_encoder import TextCrossEncoder  # type: ignore[reportMissingImports]

                Path(self.config.model_cache_dir).mkdir(parents=True, exist_ok=True)
                self._model = TextCrossEncoder(
                    model_name=self.config.reranker_model_name,
                    cache_dir=str(self.config.model_cache_dir),
                )
                return self._model
            except Exception:
                self._disabled = True
                return None

    def rerank(
        self,
        query: str,
        candidates: Sequence[ScoredCandidate],
        top_n: int | None = None,
    ) -> list[ScoredCandidate]:
        if not candidates:
            return []

        limit = max(1, int(top_n or self.config.rerank_top_n))
        clean_q = str(query or "").strip()
        if not clean_q:
            return list(candidates[:limit])

        phrases = extract_key_phrases(clean_q)
        ce_probs: list[float] | None = None

        model = self._ensure_model()
        if model is not None:
            try:
                docs = [focused_excerpt(clean_q, c.chunk.contextual_text, 1400) for c in candidates]
                raw_logits = [float(s) for s in model.rerank(clean_q, docs)]
                if len(raw_logits) == len(candidates):
                    ce_probs = [_sigmoid(logit) for logit in raw_logits]
            except Exception:
                ce_probs = None

        reranked: list[ScoredCandidate] = []
        for idx, cand in enumerate(candidates):
            lex_cross = _lexical_cross_attention_score(clean_q, cand.chunk.contextual_text)
            if ce_probs is not None:
                ce_prob = ce_probs[idx]
                # Combine ONNX Cross-Encoder probability with multilingual bi-encoder & Turkish lexical interaction
                rerank_score = 0.42 * ce_prob + 0.32 * cand.dense_score + 0.26 * lex_cross
            else:
                rerank_score = 0.52 * lex_cross + 0.48 * cand.dense_score

            final_score = 0.68 * rerank_score + 0.32 * cand.hybrid_score
            if phrases:
                doc = lower_tr(cand.chunk.contextual_text)
                # Penalize misleading prefix collisions such as PRJ-42 vs PRJ-420.
                if any(p in doc and not contains_phrase(doc, p) for p in phrases):
                    final_score *= 0.45
            updated = ScoredCandidate(
                chunk=cand.chunk,
                dense_score=cand.dense_score,
                sparse_score=cand.sparse_score,
                hybrid_score=cand.hybrid_score,
                rerank_score=rerank_score,
                final_score=final_score,
                dense_rank=cand.dense_rank,
                sparse_rank=cand.sparse_rank,
            )
            reranked.append(updated)

        reranked.sort(key=lambda item: (-item.final_score, item.chunk.metadata.source_path,
                                        item.chunk.metadata.chunk_index))
        return distinct_passages(reranked, limit)
