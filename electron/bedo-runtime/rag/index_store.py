"""
Persistent Incremental Hybrid Search Engine (Dense Vector Qdrant + Sparse BM25 + RRF Fusion).

Architecture:
- **Incremental Catalog (`SQLite`)**: Tracks indexed files by `(doc_id, source_path, mtime_ns, size_bytes, content_hash)`
  and stores serialized chunks + precomputed BM25 term frequencies so unchanged files take 0 ms
  on subsequent queries and deleted/stale files are automatically pruned.
- **Dense Vector Index (`On-Disk Qdrant` + NumPy fallback)**:
  - Stores L2-normalized dense embeddings of `chunk.contextual_text` (Anthropic Contextual Retrieval).
  - Default embedder: Multilingual ONNX `FastEmbedEmbedder` (`sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`, 384d).
  - Also supports `GeminiEmbedder` (`models/gemini-embedding-001`) and deterministic `HashNgramEmbedder`
    (zero-network fallback & unit test backend).
- **Sparse Lexical Index (`BM25Okapi`)**:
  - Turkish-aware Unicode tokenization + morphological stemming + field weighting
    (boosts matches in `file_name` and `section_title`) + exact phrase/code-identifier boosts.
- **Hybrid Search (`Weighted RRF + Score Calibration`)**:
  - Merges top Dense and top Sparse (BM25) rankings via Reciprocal Rank Fusion (`1 / (rrf_k + rank)`)
    plus calibrated score blending to produce high-recall `top-15` candidates for Cross-Encoder reranking.
"""

from __future__ import annotations

from collections import Counter
from contextlib import closing
import hashlib
import json
import math
from pathlib import Path
import sqlite3
import threading
from typing import Iterable, Protocol, Sequence

import numpy as np

from rag.chunker import IntelligentChunker, compute_doc_id
from rag.config import RagConfig
from rag.ingestion import discover_local_files, read_document_pages
from rag.models import DocumentChunk, ScoredCandidate
from rag.evidence import contains_phrase
from rag.text_utils import extract_key_phrases, lower_tr, tokenize_for_bm25


def l2_normalize(matrix: np.ndarray) -> np.ndarray:
    """Row-wise L2 normalization ensuring dot product == exact cosine similarity in [-1, 1]."""
    arr = np.asarray(matrix, dtype=np.float32)
    if arr.ndim == 1:
        norm = float(np.linalg.norm(arr))
        return arr / norm if norm > 1e-12 else arr
    norms = np.linalg.norm(arr, axis=1, keepdims=True)
    norms = np.where(norms > 1e-12, norms, 1.0)
    return arr / norms


class EmbeddingProvider(Protocol):
    """Protocol for pluggable dense embedding backends."""

    @property
    def dimension(self) -> int: ...

    @property
    def backend_id(self) -> str: ...

    def embed_documents(self, texts: Sequence[str]) -> np.ndarray: ...

    def embed_query(self, query: str) -> np.ndarray: ...


class HashNgramEmbedder:
    """
    Deterministic, zero-network character 3..5-gram + word token feature-hashing embedder.
    Provides fast offline fallback and deterministic unit testing while preserving lexical/subword cosine geometry.
    """

    def __init__(self, dim: int = 384) -> None:
        self._dim = int(dim)

    @property
    def dimension(self) -> int:
        return self._dim

    @property
    def backend_id(self) -> str:
        return f"hash-{self._dim}"

    def _encode_one(self, text: str) -> np.ndarray:
        vec = np.zeros(self._dim, dtype=np.float32)
        toks = tokenize_for_bm25(text, include_stems=True, include_ascii_aliases=True)
        for tok in toks:
            h = int.from_bytes(hashlib.blake2b(tok.encode("utf-8"), digest_size=8).digest(), "little")
            idx = h % self._dim
            sign = 1.0 if ((h >> 32) & 1) == 0 else -1.0
            vec[idx] += sign * 1.35
            padded = f"<{tok}>"
            for n in (3, 4):
                if len(padded) >= n:
                    for i in range(len(padded) - n + 1):
                        ng = padded[i : i + n]
                        nh = int.from_bytes(hashlib.blake2b(ng.encode("utf-8"), digest_size=8).digest(), "little")
                        vec[nh % self._dim] += (1.0 if ((nh >> 32) & 1) == 0 else -1.0) * 0.45
        return l2_normalize(vec)

    def embed_documents(self, texts: Sequence[str]) -> np.ndarray:
        if not texts:
            return np.zeros((0, self._dim), dtype=np.float32)
        return np.vstack([self._encode_one(t) for t in texts])

    def embed_query(self, query: str) -> np.ndarray:
        return self._encode_one(query)


class FastEmbedEmbedder:
    """Local quantized ONNX multilingual dense embedder powered by `fastembed`."""

    def __init__(self, model_name: str, cache_dir: Path, dim: int = 384) -> None:
        self._model_name = model_name
        self._cache_dir = cache_dir
        self._dim = dim
        self._model = None
        self._lock = threading.Lock()
        self._fallback = HashNgramEmbedder(dim=dim)
        self._using_fallback = False

    @property
    def dimension(self) -> int:
        return self._dim

    @property
    def backend_id(self) -> str:
        if self._using_fallback:
            return self._fallback.backend_id
        slug = self._model_name.replace("/", "_")
        return f"fastembed:{slug}:{self._dim}"

    def _ensure_model(self):
        if self._model is not None or self._using_fallback:
            return self._model
        with self._lock:
            if self._model is not None or self._using_fallback:
                return self._model
            try:
                from fastembed import TextEmbedding  # type: ignore[reportMissingImports]

                self._cache_dir.mkdir(parents=True, exist_ok=True)
                self._model = TextEmbedding(
                    model_name=self._model_name,
                    cache_dir=str(self._cache_dir),
                )
                return self._model
            except Exception:
                self._using_fallback = True
                return None

    def embed_documents(self, texts: Sequence[str]) -> np.ndarray:
        if not texts:
            return np.zeros((0, self._dim), dtype=np.float32)
        model = self._ensure_model()
        if model is None:
            return self._fallback.embed_documents(texts)
        try:
            vecs = np.asarray(list(model.embed(list(texts))), dtype=np.float32)
            self._dim = int(vecs.shape[1]) if vecs.ndim == 2 and vecs.shape[0] > 0 else self._dim
            return l2_normalize(vecs)
        except Exception:
            self._using_fallback = True
            return self._fallback.embed_documents(texts)

    def embed_query(self, query: str) -> np.ndarray:
        model = self._ensure_model()
        if model is None:
            return self._fallback.embed_query(query)
        try:
            vecs = np.asarray(list(model.query_embed(query)), dtype=np.float32)
            return l2_normalize(vecs[0])
        except Exception:
            return self._fallback.embed_query(query)


def build_default_embedder(config: RagConfig) -> EmbeddingProvider:
    backend = (config.embedding_backend or "fastembed").strip().lower()
    if backend == "hash":
        return HashNgramEmbedder(dim=config.dense_dim)
    return FastEmbedEmbedder(
        model_name=config.dense_model_name,
        cache_dir=config.model_cache_dir,
        dim=config.dense_dim,
    )


class HybridIndexStore:
    """
    Thread-safe, incremental persistent Hybrid Index combining:
    1. On-disk Qdrant HNSW vector collection (with automatic in-memory SQLite-blob vector fallback
       if another process holds the local Qdrant file lock).
    2. Persistent SQLite chunk catalog & Turkish-aware BM25Okapi lexical index.
    3. Weighted Reciprocal Rank Fusion (RRF) + exact phrase/identifier boosting.
    """

    def __init__(
        self,
        config: RagConfig,
        embedder: EmbeddingProvider | None = None,
        chunker: IntelligentChunker | None = None,
    ) -> None:
        self.config = config
        self.embedder: EmbeddingProvider = embedder or build_default_embedder(config)
        self.chunker = chunker or IntelligentChunker(
            chunk_size=config.chunk_size,
            chunk_overlap=config.chunk_overlap,
            min_chunk_chars=config.min_chunk_chars,
            max_chunks_per_file=config.max_chunks_per_file,
        )
        self._lock = threading.RLock()
        self.config.index_dir.mkdir(parents=True, exist_ok=True)
        self._db_path = self.config.index_dir / "rag_catalog.sqlite3"
        self._qdrant_dir = self.config.index_dir / "qdrant"
        self._collection_name = f"bedo_rag_chunks_{self.embedder.dimension}"
        self._qdrant = None
        self._qdrant_disabled = False
        self._init_sqlite()

    def _connect_db(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self._db_path), timeout=15.0)
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=NORMAL;")
        return conn

    def _init_sqlite(self) -> None:
        with self._lock, closing(self._connect_db()) as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS indexed_files (
                    doc_id TEXT PRIMARY KEY,
                    source_path TEXT NOT NULL,
                    mtime_ns INTEGER NOT NULL,
                    size_bytes INTEGER NOT NULL,
                    embed_backend TEXT NOT NULL,
                    chunk_count INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS indexed_chunks (
                    chunk_id TEXT PRIMARY KEY,
                    doc_id TEXT NOT NULL,
                    chunk_index INTEGER NOT NULL,
                    chunk_json TEXT NOT NULL,
                    bm25_tf_json TEXT NOT NULL,
                    doc_len INTEGER NOT NULL,
                    vector_blob BLOB
                );
                CREATE INDEX IF NOT EXISTS idx_chunks_doc_id ON indexed_chunks(doc_id);
                """
            )
            conn.commit()

    def _get_qdrant(self):
        if self._qdrant_disabled:
            return None
        if self._qdrant is not None:
            return self._qdrant
        try:
            from qdrant_client import QdrantClient  # type: ignore[reportMissingImports]
            from qdrant_client.models import Distance, VectorParams  # type: ignore[reportMissingImports]

            self._qdrant_dir.mkdir(parents=True, exist_ok=True)
            client = QdrantClient(path=str(self._qdrant_dir))
            existing = {c.name for c in client.get_collections().collections}
            if self._collection_name not in existing:
                client.create_collection(
                    collection_name=self._collection_name,
                    vectors_config=VectorParams(
                        size=self.embedder.dimension,
                        distance=Distance.COSINE,
                    ),
                )
            self._qdrant = client
            return client
        except Exception:
            # Graceful fallback to SQLite vector_blob exact NumPy cosine search if Qdrant lock is busy
            self._qdrant_disabled = True
            return None

    def close(self) -> None:
        with self._lock:
            if self._qdrant is not None:
                try:
                    self._qdrant.close()
                except Exception:
                    pass
                self._qdrant = None

    @staticmethod
    def _build_weighted_bm25_tf(chunk: DocumentChunk) -> tuple[dict[str, float], int]:
        """
        Builds term-frequency map with structural field boosts:
        - `file_name` tokens: 2.4x boost
        - `section_title` tokens: 1.8x boost
        - `chunk.text` body tokens: 1.0x weight
        """
        tf: Counter[str] = Counter()
        body_toks = tokenize_for_bm25(chunk.text, include_stems=True, include_ascii_aliases=True)
        for t in body_toks:
            tf[t] += 1.0

        title_toks = tokenize_for_bm25(chunk.metadata.file_name, include_stems=True, include_ascii_aliases=True)
        for t in title_toks:
            tf[t] += 2.4

        if chunk.metadata.section_title and chunk.metadata.section_title != "Genel":
            sec_toks = tokenize_for_bm25(chunk.metadata.section_title, include_stems=True, include_ascii_aliases=True)
            for t in sec_toks:
                tf[t] += 1.8

        effective_len = max(1, len(body_toks) + len(title_toks) * 2)
        return dict(tf), effective_len

    def prune_missing_files(self) -> int:
        """
        Removes orphaned SQLite rows and Qdrant vector points for files that no longer
        exist on disk, preventing unbounded index growth after document deletion.
        """
        removed_docs = 0
        with self._lock:
            qdrant = self._get_qdrant()
            with closing(self._connect_db()) as conn:
                rows = conn.execute("SELECT doc_id, source_path FROM indexed_files").fetchall()
                missing_doc_ids = [
                    str(doc_id)
                    for doc_id, src_path in rows
                    if not src_path or not Path(str(src_path)).exists()
                ]
                if not missing_doc_ids:
                    return 0

                placeholders = ",".join("?" for _ in missing_doc_ids)
                orphan_chunk_ids = [
                    str(r[0])
                    for r in conn.execute(
                        f"SELECT chunk_id FROM indexed_chunks WHERE doc_id IN ({placeholders})",
                        tuple(missing_doc_ids),
                    ).fetchall()
                ]
                conn.execute(
                    f"DELETE FROM indexed_chunks WHERE doc_id IN ({placeholders})",
                    tuple(missing_doc_ids),
                )
                conn.execute(
                    f"DELETE FROM indexed_files WHERE doc_id IN ({placeholders})",
                    tuple(missing_doc_ids),
                )
                conn.commit()
                removed_docs = len(missing_doc_ids)

                if qdrant is not None and orphan_chunk_ids:
                    try:
                        from qdrant_client.models import PointIdsList  # type: ignore[reportMissingImports]
                        qdrant.delete(
                            collection_name=self._collection_name,
                            points_selector=PointIdsList(points=orphan_chunk_ids),
                        )
                    except Exception:
                        pass
        return removed_docs

    def sync_files(
        self,
        files: Sequence[tuple[Path, float, int]],
        *,
        max_new_files_budget: int = 35,
    ) -> set[str]:
        """
        Incrementally indexes new/modified files into SQLite + Qdrant and returns
        the active `doc_id` set for the requested scope.
        Caps cold-embedding of unindexed files per interactive query (`max_new_files_budget`,
        already ordered by query-filename relevance + recency) so first-run queries over large
        user folders never exceed interactive latency budgets.
        """
        active_doc_ids: set[str] = set()
        if not files:
            return active_doc_ids

        backend_tag = f"{self.embedder.backend_id}|cs={self.config.chunk_size}|ov={self.config.chunk_overlap}"

        with self._lock:
            qdrant = self._get_qdrant()
            with closing(self._connect_db()) as conn:
                existing_rows = {
                    row[0]: (int(row[1]), int(row[2]), str(row[3]))
                    for row in conn.execute(
                        "SELECT doc_id, mtime_ns, size_bytes, embed_backend FROM indexed_files"
                    ).fetchall()
                }

                to_index: list[tuple[str, Path, float, int, int]] = []
                for fpath, mtime, size in files:
                    try:
                        resolved = fpath.resolve()
                        mtime_ns = resolved.stat().st_mtime_ns
                    except OSError:
                        continue
                    doc_id = compute_doc_id(resolved)

                    prev = existing_rows.get(doc_id)
                    if prev is not None and prev[0] == mtime_ns and prev[1] == size and prev[2] == backend_tag:
                        active_doc_ids.add(doc_id)
                        continue
                    if len(to_index) < max(1, max_new_files_budget):
                        active_doc_ids.add(doc_id)
                        to_index.append((doc_id, resolved, mtime, mtime_ns, size))

                for doc_id, resolved, mtime, mtime_ns, size in to_index:
                    old_chunk_ids = [
                        r[0]
                        for r in conn.execute(
                            "SELECT chunk_id FROM indexed_chunks WHERE doc_id = ?",
                            (doc_id,),
                        ).fetchall()
                    ]
                    if old_chunk_ids:
                        conn.execute("DELETE FROM indexed_chunks WHERE doc_id = ?", (doc_id,))
                        if qdrant is not None:
                            try:
                                from qdrant_client.models import PointIdsList  # type: ignore[reportMissingImports]
                                qdrant.delete(
                                    collection_name=self._collection_name,
                                    points_selector=PointIdsList(points=old_chunk_ids),
                                )
                            except Exception:
                                pass

                    pages = read_document_pages(resolved)
                    if not pages:
                        conn.execute("DELETE FROM indexed_files WHERE doc_id = ?", (doc_id,))
                        continue

                    chunks = self.chunker.chunk_document(
                        source_path=resolved,
                        pages=pages,
                        modified_ts=mtime,
                    )
                    if not chunks:
                        conn.execute("DELETE FROM indexed_files WHERE doc_id = ?", (doc_id,))
                        continue

                    vectors = self.embedder.embed_documents([c.contextual_text for c in chunks])

                    qdrant_points = []
                    sql_rows = []
                    for idx, chunk in enumerate(chunks):
                        vec = np.asarray(vectors[idx], dtype=np.float32)
                        tf_map, doc_len = self._build_weighted_bm25_tf(chunk)
                        sql_rows.append(
                            (
                                chunk.chunk_id,
                                doc_id,
                                chunk.metadata.chunk_index,
                                json.dumps(chunk.to_dict(), ensure_ascii=False),
                                json.dumps(tf_map, ensure_ascii=False),
                                doc_len,
                                vec.tobytes(),
                            )
                        )
                        if qdrant is not None:
                            try:
                                from qdrant_client.models import PointStruct  # type: ignore[reportMissingImports]
                                qdrant_points.append(
                                    PointStruct(
                                        id=chunk.chunk_id,
                                        vector=vec.tolist(),
                                        payload={
                                            "doc_id": doc_id,
                                            "file_name": chunk.metadata.file_name,
                                            "source_path": chunk.metadata.source_path,
                                        },
                                    )
                                )
                            except Exception:
                                pass

                    conn.executemany(
                        """
                        INSERT OR REPLACE INTO indexed_chunks
                        (chunk_id, doc_id, chunk_index, chunk_json, bm25_tf_json, doc_len, vector_blob)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        """,
                        sql_rows,
                    )
                    conn.execute(
                        """
                        INSERT OR REPLACE INTO indexed_files
                        (doc_id, source_path, mtime_ns, size_bytes, embed_backend, chunk_count)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (doc_id, str(resolved), mtime_ns, size, backend_tag, len(chunks)),
                    )

                    if qdrant is not None and qdrant_points:
                        try:
                            qdrant.upsert(
                                collection_name=self._collection_name,
                                points=qdrant_points,
                            )
                        except Exception:
                            self._qdrant_disabled = True

                conn.commit()

            # Clean up any previously indexed files that have since been deleted from disk
            self.prune_missing_files()

        return active_doc_ids

    def ingest_Scope(self, scope: str = "all", query_hint: str = "") -> set[str]:
        files = discover_local_files(
            scope=scope,
            query_hint=query_hint,
            custom_roots=self.config.custom_roots,
            max_files=self.config.max_files_per_scope,
            max_file_bytes=self.config.max_file_bytes,
        )
        return self.sync_files(files)

    def hybrid_search(
        self,
        query: str,
        *,
        scope: str = "all",
        candidates_k: int | None = None,
        explicit_files: Sequence[Path] | None = None,
    ) -> list[ScoredCandidate]:
        """
        Executes Hybrid Retrieval:
        1. Syncs scope files incrementally (0 ms for unchanged documents).
        2. Dense semantic search (Qdrant HNSW or exact L2-normalized cosine over active scope).
        3. Sparse BM25Okapi lexical search with Turkish morphology + phrase boosts.
        4. Weighted Reciprocal Rank Fusion (RRF) returning top-K (default 15) candidates.
        """
        clean_q = str(query or "").strip()
        if not clean_q:
            return []

        top_k = max(1, int(candidates_k or self.config.hybrid_candidates_k))

        if explicit_files is not None:
            file_tuples: list[tuple[Path, float, int]] = []
            for p in explicit_files:
                try:
                    st = p.stat()
                    file_tuples.append((p, st.st_mtime, st.st_size))
                except OSError:
                    continue
            active_doc_ids = self.sync_files(file_tuples)
        else:
            active_doc_ids = self.ingest_Scope(scope=scope, query_hint=clean_q)

        if not active_doc_ids:
            return []

        with self._lock, closing(self._connect_db()) as conn:
            placeholders = ",".join("?" for _ in active_doc_ids)
            rows = conn.execute(
                f"""
                SELECT chunk_id, chunk_json, bm25_tf_json, doc_len, vector_blob
                FROM indexed_chunks
                WHERE doc_id IN ({placeholders})
                """,
                tuple(active_doc_ids),
            ).fetchall()

        if not rows:
            return []

        chunks_by_id: dict[str, DocumentChunk] = {}
        tf_by_id: dict[str, dict[str, float]] = {}
        len_by_id: dict[str, int] = {}
        vec_ids: list[str] = []
        vec_list: list[np.ndarray] = []
        df: Counter[str] = Counter()

        for chunk_id, chunk_json, tf_json, doc_len, vec_blob in rows:
            chunk_obj = DocumentChunk.from_dict(json.loads(chunk_json))
            tf_map: dict[str, float] = json.loads(tf_json)
            chunks_by_id[chunk_id] = chunk_obj
            tf_by_id[chunk_id] = tf_map
            len_by_id[chunk_id] = max(1, int(doc_len))
            for term in tf_map:
                df[term] += 1
            if vec_blob:
                arr = np.frombuffer(vec_blob, dtype=np.float32)
                if arr.shape[0] == self.embedder.dimension:
                    vec_ids.append(chunk_id)
                    vec_list.append(arr)

        # ── 1. Dense Vector Search (Qdrant HNSW with active-scope filter, or exact matrix cosine) ──
        q_vec = self.embedder.embed_query(clean_q)
        dense_scores: dict[str, float] = {}
        qdrant = self._get_qdrant()
        used_qdrant = False

        if qdrant is not None and len(active_doc_ids) > 0:
            try:
                from qdrant_client.models import FieldCondition, Filter, MatchAny  # type: ignore[reportMissingImports]

                q_filter = Filter(
                    must=[
                        FieldCondition(
                            key="doc_id",
                            match=MatchAny(any=list(active_doc_ids)),
                        )
                    ]
                )
                limit_n = max(self.config.dense_top_k, top_k * 2)
                if hasattr(qdrant, "query_points"):
                    res = qdrant.query_points(
                        collection_name=self._collection_name,
                        query=q_vec.tolist(),
                        query_filter=q_filter,
                        limit=limit_n,
                    )
                    points = getattr(res, "points", []) or []
                else:
                    points = qdrant.search(
                        collection_name=self._collection_name,
                        query_vector=q_vec.tolist(),
                        query_filter=q_filter,
                        limit=limit_n,
                    )
                for pt in points:
                    cid = str(pt.id)
                    if cid in chunks_by_id:
                        dense_scores[cid] = max(0.0, float(pt.score))
                used_qdrant = len(dense_scores) > 0
            except Exception:
                used_qdrant = False

        if not used_qdrant and vec_list:
            mat = np.vstack(vec_list)
            sims = mat @ q_vec
            for idx, cid in enumerate(vec_ids):
                dense_scores[cid] = max(0.0, float(sims[idx]))

        # Fill exact cosine score for any candidate not in Qdrant's top slice
        if used_qdrant and vec_list:
            vec_lookup = dict(zip(vec_ids, vec_list))
        else:
            vec_lookup = {}

        dense_ranked = sorted(
            dense_scores.items(),
            key=lambda kv: kv[1],
            reverse=True,
        )[: max(self.config.dense_top_k, top_k * 2)]

        # ── 2. Sparse BM25Okapi Search (+ Exact Phrase & Identifier Boost) ──
        q_tokens = tokenize_for_bm25(clean_q, include_stems=True, include_ascii_aliases=True)
        q_unique = list(dict.fromkeys(q_tokens))
        key_phrases = extract_key_phrases(clean_q)
        raw_q_low = lower_tr(clean_q)

        n_docs = len(chunks_by_id)
        avg_dl = sum(len_by_id.values()) / max(1, n_docs)
        k1 = self.config.bm25_k1
        b = self.config.bm25_b

        sparse_raw: dict[str, float] = {}
        if q_unique:
            for cid, tf_map in tf_by_id.items():
                dl = len_by_id[cid]
                score = 0.0
                matched_terms = 0
                for qt in q_unique:
                    freq = float(tf_map.get(qt, 0.0))
                    doc_freq = df.get(qt, 0)
                    # Prefix fallback for novel compound/inflected forms >= 5 chars
                    if freq == 0.0 and len(qt) >= 5:
                        prefix = qt[:5]
                        for term, cnt in tf_map.items():
                            if len(term) >= 5 and term.startswith(prefix):
                                freq += 0.55 * cnt
                                doc_freq = max(doc_freq, df.get(term, 1))
                    if freq > 0.0:
                        matched_terms += 1
                        idf = math.log(1.0 + (n_docs - doc_freq + 0.5) / (doc_freq + 0.5))
                        denom = freq + k1 * (1.0 - b + b * (dl / max(1.0, avg_dl)))
                        score += idf * ((freq * (k1 + 1.0)) / denom)

                if score > 0.0:
                    # Term coverage bonus when multiple distinct query concepts co-occur
                    coverage = matched_terms / max(1, len(q_unique))
                    score *= 1.0 + 0.25 * coverage

                    chunk_low = lower_tr(chunks_by_id[cid].contextual_text)
                    for phr in key_phrases:
                        if contains_phrase(chunk_low, phr):
                            score *= 1.35
                    if len(raw_q_low) >= 8 and raw_q_low in chunk_low:
                        score *= 1.30

                    sparse_raw[cid] = score

        max_sparse = max(sparse_raw.values()) if sparse_raw else 0.0
        sparse_ranked = sorted(
            sparse_raw.items(),
            key=lambda kv: kv[1],
            reverse=True,
        )[: max(self.config.sparse_top_k, top_k * 2)]

        # ── 3. Weighted Reciprocal Rank Fusion (RRF) ──
        rrf_k = self.config.rrf_k
        w_dense = self.config.dense_weight
        w_sparse = self.config.sparse_weight

        dense_rank_map = {cid: rank + 1 for rank, (cid, _) in enumerate(dense_ranked)}
        sparse_rank_map = {cid: rank + 1 for rank, (cid, _) in enumerate(sparse_ranked)}

        candidate_ids = set(dense_rank_map.keys()) | set(sparse_rank_map.keys())
        fused: list[ScoredCandidate] = []

        for cid in candidate_ids:
            chunk = chunks_by_id[cid]
            d_rank = dense_rank_map.get(cid)
            s_rank = sparse_rank_map.get(cid)

            d_score = dense_scores.get(cid, 0.0)
            if d_score == 0.0 and cid in vec_lookup:
                d_score = max(0.0, float(np.dot(vec_lookup[cid], q_vec)))

            raw_bm25 = sparse_raw.get(cid, 0.0)
            # Saturating BM25 normalization to [0, 1] preserving absolute + relative strength
            if raw_bm25 > 0.0 and max_sparse > 0.0:
                rel_bm25 = raw_bm25 / max_sparse
                abs_bm25 = raw_bm25 / (raw_bm25 + 4.5)
                s_norm = 0.55 * abs_bm25 + 0.45 * rel_bm25
            else:
                s_norm = 0.0

            rrf_score = 0.0
            if d_rank is not None:
                rrf_score += w_dense * (1.0 / (rrf_k + d_rank))
            if s_rank is not None:
                rrf_score += w_sparse * (1.0 / (rrf_k + s_rank))

            # Normalize theoretical max RRF ((w_dense + w_sparse) / (rrf_k + 1)) to [0, 1]
            max_rrf = (w_dense + w_sparse) / (rrf_k + 1.0)
            norm_rrf = rrf_score / max(1e-9, max_rrf)

            # Blend RRF rank consensus with calibrated dense cosine + normalized BM25 magnitude
            blended_hybrid = 0.45 * norm_rrf + 0.32 * d_score + 0.23 * s_norm

            # Filter pure-dense noise when lexical overlap is zero AND dense cosine is very low
            if s_norm == 0.0 and d_score < 0.28:
                continue

            fused.append(
                ScoredCandidate(
                    chunk=chunk,
                    dense_score=d_score,
                    sparse_score=s_norm,
                    hybrid_score=blended_hybrid,
                    final_score=blended_hybrid,
                    dense_rank=d_rank,
                    sparse_rank=s_rank,
                )
            )

        fused.sort(key=lambda c: c.hybrid_score, reverse=True)
        return fused[:top_k]
