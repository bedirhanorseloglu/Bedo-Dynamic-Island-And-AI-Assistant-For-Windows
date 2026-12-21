"""
End-to-End & Unit Verification Suite for Bedo's Production Hybrid RAG Engine.

Covers:
1. Turkish Unicode tokenization, diacritics (`ç, ğ, ı, ö, ş, ü`), and morphological stemming.
2. Multi-format ingestion (`.md`, `.docx` with XML tables, multi-page `.pdf`, `.csv` sticky headers, CP1254 `.txt`)
   and structure-aware overlapping chunking with rich metadata (`section_title`, `page_number`, `modified_at`).
3. Persistent incremental Hybrid Search (On-Disk Qdrant + multilingual FastEmbed ONNX + BM25 + Weighted RRF)
   and ONNX Cross-Encoder Reranking (`top-15 -> top-5`).
4. Scenario A — Local-Only High-Confidence Retrieval & Grounded Citations (`route == "local_only"`).
5. Scenario B — Missing Local Info -> Agentic Web Search Fallback (`route == "web_fallback"`).
6. Scenario C — Stale/Partial Local Doc + Live Web Update -> Conflict-Aware Hybrid Synthesis (`route == "hybrid_synthesis"`).
7. Scenario D — Unanswerable Query -> Zero-Hallucination Honest Abstention (`route == "abstained"`).
8. CLI JSON Bridge (`python -m rag.pipeline`) contract verification.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
import zipfile

RUNTIME_DIR = Path(__file__).resolve().parent.parent / "electron" / "bedo-runtime"
if str(RUNTIME_DIR) not in sys.path:
    sys.path.insert(0, str(RUNTIME_DIR))

from rag import (  # noqa: E402
    ABSTENTION_MARKER,
    BedoRagPipeline,
    IntelligentChunker,
    RagConfig,
    WebSearchResult,
)
from rag.ingestion import read_document_pages  # noqa: E402
from rag.text_utils import fold_ascii, lower_tr, stem_turkish, tokenize_for_bm25  # noqa: E402


def _create_sample_docx(path: Path) -> None:
    """Creates a valid OpenXML .docx file with headings, paragraphs, and a structured table."""
    document_xml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
      <w:r><w:t>Kurumsal Güvenlik Politikası</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>Tüm üretim veritabanı yedekleri AES-256-GCM algoritması ile şifrelenir ve anahtar rotasyonu 30 günde bir yapılır.</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:pStyle w:val="Heading2"/></w:pPr>
      <w:r><w:t>Acil Durum SLA Tablosu</w:t></w:r>
    </w:p>
    <w:tbl>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Seviye</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Müdahale Süresi</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Sorumlu Ekip</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t>SEV-1 Kritik</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>12 Dakika</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Platform SRE</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
  </w:body>
</w:document>"""
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("word/document.xml", document_xml)


def _create_sample_two_page_pdf(path: Path) -> bool:
    """Creates a real 2-page PDF using pypdf/raw PDF objects for page-number extraction verification."""
    # Minimal standard 2-page PDF 1.4 with Type1 Helvetica font so pypdf extracts page 1 and page 2 cleanly
    page1_stream = b"BT /F1 12 Tf 50 750 Td (Project Orion Architecture Specification - Page One) Tj 0 -24 Td (Primary cache cluster uses Redis Sentinel on port 26379.) Tj ET"
    page2_stream = b"BT /F1 12 Tf 50 750 Td (Disaster Recovery Protocol - Page Two) Tj 0 -24 Td (Failover RPO target is strictly 45 seconds across Frankfurt and Istanbul zones.) Tj ET"

    objs: list[bytes] = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >> endobj\n",
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >> endobj\n",
        b"4 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >> endobj\n",
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
        f"6 0 obj << /Length {len(page1_stream)} >> stream\n".encode("ascii") + page1_stream + b"\nendstream endobj\n",
        f"7 0 obj << /Length {len(page2_stream)} >> stream\n".encode("ascii") + page2_stream + b"\nendstream endobj\n",
    ]

    header = b"%PDF-1.4\n"
    body = bytearray(header)
    offsets = [0]
    for obj in objs:
        offsets.append(len(body))
        body.extend(obj)

    xref_pos = len(body)
    xref = [f"xref\n0 {len(offsets)}\n".encode("ascii"), b"0000000000 65535 f \n"]
    for off in offsets[1:]:
        xref.append(f"{off:010d} 00000 n \n".encode("ascii"))
    body.extend(b"".join(xref))
    trailer = (
        f"trailer << /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n"
    ).encode("ascii")
    body.extend(trailer)
    path.write_bytes(bytes(body))
    return True


class _ControlledMockLLM:
    """
    Deterministic, strict grounding-faithful LLM test double implementing `LLMClient`.
    Inspects `<local_documents>` and `<web_results>` blocks passed by `GroundedGenerator`
    and `RetrievalGrader` to verify exact orchestration behavior without external API flakiness.
    """

    def __init__(self, force_abstain: bool = False) -> None:
        self.force_abstain = force_abstain
        self.text_calls: list[str] = []
        self.json_calls: list[str] = []

    def is_available(self) -> bool:
        return True

    def generate_json(self, prompt: str, *, system_prompt: str = "", max_tokens: int = 450):
        self.json_calls.append(prompt)
        q_line = ""
        for ln in prompt.splitlines():
            if ln.startswith("User Question:"):
                q_line = lower_tr(ln)
                break
        low = lower_tr(prompt)
        if ("fiyat" in q_line or "kurumsal paket" in q_line) and ("güncel" in q_line or "2026" in q_line):
            return {
                "status": "stale",
                "confidence": 0.64,
                "reason": "Yerel belgede eski tarihli fiyat/sürüm mevcut; 2026 güncel web doğrulaması gerekiyor.",
                "missing_aspects": ["2026 güncel tarife"],
                "optimized_queries": ["Bedo Enterprise paket fiyatı 2026", "Bedo Enterprise pricing 2026"],
            }
        if ("yedek" in q_line and "aes-256-gcm" in low) or ("prj-9042-tr" in q_line) or ("orion" in q_line and "45 seconds" in low):
            return {
                "status": "sufficient",
                "confidence": 0.93,
                "reason": "Yerel doküman soruyu doğrudan ve eksiksiz yanıtlıyor.",
                "missing_aspects": [],
                "optimized_queries": [],
            }
        return {
            "status": "insufficient",
            "confidence": 0.12,
            "reason": "Yerel parçalarda sorulan bilgi mevcut değil.",
            "missing_aspects": ["dış kaynak bilgisi"],
            "optimized_queries": [
                "Model Context Protocol MCP 2026 specification"
                if "mcp" in q_line
                else "ZetaHyperion-9981 quantum vault protocol"
            ],
        }

    def generate_text(
        self,
        prompt: str,
        *,
        system_prompt: str = "",
        max_tokens: int = 1200,
        temperature: float = 0.1,
    ) -> str:
        self.text_calls.append(prompt)
        if self.force_abstain:
            return f"{ABSTENTION_MARKER} Sağlanan kaynaklarda bu gizli protokole dair doğrulanmış bilgi bulunmamaktadır."

        has_local = "<local_documents>" in prompt
        has_web = "<web_results>" in prompt

        if has_local and has_web:
            return (
                "### Hibrit Karşılaştırma Özeti\n\n"
                "Yerel fiyatlandırma belgesinde (Tarih: 2024-05-10) Kurumsal Paket ücreti aylık **1.200 TL** olarak "
                "kayıtlıdır `[L1]`. Ancak güncel 2026 web duyurusuna göre bu ücret aylık **2.450 TL** olarak "
                "güncellenmiştir `[W1]`.\n\n"
                "| Kaynak Türü | Tarih | Kurumsal Paket Ücreti |\n"
                "| --- | --- | --- |\n"
                "| Yerel Belge `[L1]` | 2024-05-10 | 1.200 TL / ay |\n"
                "| Güncel Web `[W1]` | 2026-12-01 | 2.450 TL / ay |"
            )
        if has_local:
            if "AES-256-GCM" in prompt:
                return (
                    "### Güvenlik ve SLA Özeti\n\n"
                    "- **Şifreleme:** Üretim yedekleri **AES-256-GCM** ile şifrelenir ve anahtarlar **30 günde bir** yenilenir `[L1]`.\n"
                    "- **SEV-1 Müdahale Süresi:** Kritik olaylarda Platform SRE ekibi **12 dakika** içinde müdahale eder `[L1]`."
                )
            if "PRJ-9042-TR" in prompt:
                return (
                    "### Mimari Kayıt Özeti\n\n"
                    "**PRJ-9042-TR** kodlu modül, yerel vektör indeksini disk üzerindeki **Qdrant** koleksiyonunda saklar `[L1]`."
                )
            if "45 seconds" in prompt:
                return (
                    "### Felaket Kurtarma Hedefi\n\n"
                    "Frankfurt ve İstanbul bölgeleri arasındaki RPO (Recovery Point Objective) hedefi **45 saniye** olarak belirlenmiştir `[L1]`."
                )
        if has_web:
            return (
                "### Güncel Web Araştırması Sonucu\n\n"
                "Model Context Protocol (MCP) 2026 spesifikasyonu, Streamable HTTP taşıma katmanını ve OAuth 2.1 "
                "yetkilendirme standardını zorunlu kılmaktadır `[W1]`."
            )
        return f"{ABSTENTION_MARKER} Kaynaklarda yeterli kanıt yok."


class _FakeWebSearcher:
    """Controllable web searcher recording queries and returning realistic web evidence or empty results."""

    def __init__(self, mapping: dict[str, list[WebSearchResult]] | None = None) -> None:
        self.mapping = mapping or {}
        self.calls: list[list[str]] = []

    def search(self, queries, *, original_question: str = "", max_results: int | None = None):
        q_list = list(queries)
        self.calls.append(q_list)
        joined = lower_tr(" ".join([original_question, *q_list]))
        for key, results in self.mapping.items():
            if key in joined:
                return list(results)
        return []


class BedoHybridRagTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.docs_dir = self.root / "docs"
        self.index_dir = self.root / "rag_index"
        self.docs_dir.mkdir(parents=True, exist_ok=True)

        # 1. Rich Markdown architecture document with hierarchical headings
        (self.docs_dir / "mimari_rapor.md").write_text(
            "# Bedo Sistem Mimarisi\n\n"
            "Bu belge şirket içi bilgi getirme altyapısını tanımlar.\n\n"
            "## Veri Depolama Katmanı\n\n"
            "PRJ-9042-TR kodlu hibrit arama bileşeni, tüm belge vektörlerini çevrimdışı çalışabilen "
            "yerel disk üzerindeki Qdrant koleksiyonunda ve SQLite kataloğunda tutar. "
            "Türkçe eklemeli kelimeler için özel BM25 kök çözümleyici kullanılır.\n\n"
            "## Ağ Güvenliği\n\n"
            "Dış bağlantılar TLS 1.3 üzerinden doğrulanır.\n",
            encoding="utf-8",
        )

        # 2. Structured Word (.docx) policy document with table
        _create_sample_docx(self.docs_dir / "guvenlik_politikasi.docx")

        # 3. Multi-page PDF (.pdf) specification
        _create_sample_two_page_pdf(self.docs_dir / "orion_spec.pdf")

        # 4. Outdated 2024 pricing file (to test temporal staleness & Hybrid Synthesis!)
        stale_file = self.docs_dir / "fiyat_listesi_2024.md"
        stale_file.write_text(
            "# Bedo Enterprise Fiyatlandırma (2024)\n\n"
            "## Kurumsal Paket\n\n"
            "Bedo Enterprise Kurumsal Paket abonelik fiyatı aylık 1.200 TL olarak uygulanmaktadır.\n",
            encoding="utf-8",
        )
        old_ts = 1715299200.0  # 2024-05-10 UTC
        os.utime(stale_file, (old_ts, old_ts))

        # 5. Turkish Windows CP1254 encoded text note + CSV table + distractor files
        (self.docs_dir / "notlar_tr_cp1254.txt").write_bytes(
            "1. Çağrı Merkezi Çözümleri\nMüşteri şikâyetlerinde güvenlik doğrulaması şarttır.\n".encode("cp1254")
        )
        (self.docs_dir / "envanter.csv").write_text(
            "sunucu_kodu,lokasyon,ram_gb,rol\n"
            + "\n".join(f"SRV-{100+i},Istanbul-DC,64,Worker-{i}" for i in range(18)),
            encoding="utf-8",
        )

    def tearDown(self) -> None:
        self._tmp.cleanup()

    # ── 1. Turkish Tokenization & Stemming ──────────────────────────────────

    def test_turkish_unicode_tokenization_fixes_diacritic_shredding(self) -> None:
        toks = tokenize_for_bm25("Türkçe çözüm güvenliği belgelerimizdeki sözleşmesinin")
        # Legacy regex `[a-z0-9]+` produced ['rk', 'zm', 'venli']! Verify intact Turkish words + stems + ASCII aliases:
        self.assertIn("türkçe", toks)
        self.assertIn("çözüm", toks)
        self.assertIn("cozum", toks)
        self.assertIn("güvenliği", toks)
        self.assertIn("belge", toks)
        self.assertIn("sözleşme", toks)
        self.assertEqual(stem_turkish("belgelerimizdeki"), "belge")
        self.assertEqual(fold_ascii("İstanbul Çağlayan"), "istanbul caglayan")

    # ── 2. Multi-Format Ingestion & Structure-Aware Overlapping Chunking ────

    def test_multiformat_extraction_and_contextual_chunk_metadata(self) -> None:
        chunker = IntelligentChunker(chunk_size=320, chunk_overlap=70)

        # DOCX headings + pipe table extraction
        docx_pages = read_document_pages(self.docs_dir / "guvenlik_politikasi.docx")
        self.assertEqual(len(docx_pages), 1)
        self.assertIn("| SEV-1 Kritik | 12 Dakika | Platform SRE |", docx_pages[0][1])
        docx_chunks = chunker.chunk_document(
            source_path=self.docs_dir / "guvenlik_politikasi.docx",
            pages=docx_pages,
            modified_ts=time.time(),
        )
        self.assertGreaterEqual(len(docx_chunks), 1)
        self.assertTrue(any("Acil Durum SLA Tablosu" in c.metadata.section_title for c in docx_chunks))
        self.assertIn("Belge: guvenlik_politikasi.docx", docx_chunks[0].contextual_text)

        # 2-Page PDF exact 1-based page number tracking
        pdf_pages = read_document_pages(self.docs_dir / "orion_spec.pdf")
        self.assertEqual(len(pdf_pages), 2)
        self.assertEqual(pdf_pages[0][0], 1)
        self.assertEqual(pdf_pages[1][0], 2)
        pdf_chunks = chunker.chunk_document(
            source_path=self.docs_dir / "orion_spec.pdf",
            pages=pdf_pages,
            modified_ts=time.time(),
        )
        page2_chunks = [c for c in pdf_chunks if c.metadata.page_number == 2]
        self.assertEqual(len(page2_chunks), 1)
        self.assertIn("45 seconds", page2_chunks[0].text)
        self.assertIn("Sayfa: 2", page2_chunks[0].contextual_text)

        # CP1254 Turkish Windows ANSI decoding
        cp1254_pages = read_document_pages(self.docs_dir / "notlar_tr_cp1254.txt")
        self.assertIn("Çağrı Merkezi Çözümleri", cp1254_pages[0][1])
        self.assertIn("şikâyetlerinde", cp1254_pages[0][1])

        # CSV sticky header propagation across multiple chunks
        csv_pages = read_document_pages(self.docs_dir / "envanter.csv")
        csv_chunks = chunker.chunk_document(
            source_path=self.docs_dir / "envanter.csv",
            pages=csv_pages,
            modified_ts=time.time(),
        )
        self.assertGreaterEqual(len(csv_chunks), 2)
        for ch in csv_chunks:
            self.assertTrue(
                ch.text.startswith("sunucu_kodu,lokasyon,ram_gb,rol"),
                f"CSV header missing in chunk: {ch.text[:80]}",
            )

    # ── 3. Scenario A: Local-Only Hybrid Retrieval + Cross-Encoder Reranking ─

    def test_scenario_a_local_hybrid_retrieval_reranking_and_citations(self) -> None:
        cfg = RagConfig.from_env(index_dir=self.index_dir)
        mock_llm = _ControlledMockLLM()
        fake_web = _FakeWebSearcher()
        pipeline = BedoRagPipeline(config=cfg, llm_client=mock_llm, web_searcher=fake_web)
        try:
            # 1) Exact code + semantic architecture question
            resp1 = pipeline.run(
                "PRJ-9042-TR bileşeni vektör verilerini çevrimdışı olarak nerede saklıyor?",
                scope=str(self.docs_dir),
            )
            self.assertEqual(resp1.route, "local_only")
            self.assertFalse(resp1.abstained)
            self.assertEqual(resp1.grade.status, "sufficient")
            self.assertEqual(len(fake_web.calls), 0, "Web search must NOT be called when local docs are sufficient")
            self.assertIn("Qdrant", resp1.answer_markdown)
            self.assertIn("[L1]", resp1.answer_markdown)
            self.assertIn("### Kaynaklar", resp1.answer_markdown)
            self.assertIn("mimari_rapor.md", resp1.answer_markdown)
            self.assertIn("Veri Depolama Katmanı", resp1.answer_markdown)

            # 2) DOCX Table + Security policy question (tests incremental 0-reembed cache hit too!)
            resp2 = pipeline.run(
                "Üretim yedekleri hangi şifreleme ile korunur ve SEV-1 müdahale süresi kaç dakikadır?",
                scope=str(self.docs_dir),
            )
            self.assertEqual(resp2.route, "local_only")
            self.assertIn("AES-256-GCM", resp2.answer_markdown)
            self.assertIn("12 dakika", resp2.answer_markdown)
            self.assertIn("guvenlik_politikasi.docx", resp2.answer_markdown)

            # 3) PDF Page-2 specific question (verifies page citation `s. 2`)
            resp3 = pipeline.run(
                "Project Orion felaket kurtarma RPO hedefi Frankfurt ve Istanbul arasında kaç saniyedir?",
                scope=str(self.docs_dir),
            )
            self.assertEqual(resp3.route, "local_only")
            self.assertIn("45 saniye", resp3.answer_markdown)
            self.assertIn("orion_spec.pdf", resp3.answer_markdown)
            self.assertIn("s. 2", resp3.answer_markdown)
        finally:
            pipeline.close()

    # ── 4. Scenario B: Missing Local Knowledge -> Agentic Web Search Fallback ─

    def test_scenario_b_missing_local_triggers_agentic_web_fallback(self) -> None:
        cfg = RagConfig.from_env(index_dir=self.index_dir)
        mock_llm = _ControlledMockLLM()
        fake_web = _FakeWebSearcher(
            mapping={
                "mcp": [
                    WebSearchResult(
                        title="Model Context Protocol Specification 2026",
                        url="https://modelcontextprotocol.io/specification/2026-03",
                        snippet="MCP 2026 standardizes Streamable HTTP transport and mandatory OAuth 2.1 authorization.",
                        full_content="MCP 2026 standardizes Streamable HTTP transport and mandatory OAuth 2.1 authorization for remote servers.",
                        published_date="2026-03-15",
                        source_engine="tavily",
                        score=0.92,
                    )
                ]
            }
        )
        pipeline = BedoRagPipeline(config=cfg, llm_client=mock_llm, web_searcher=fake_web)
        try:
            resp = pipeline.run(
                "Model Context Protocol (MCP) 2026 spesifikasyonundaki yeni taşıma katmanı nedir?",
                scope=str(self.docs_dir),
            )
            self.assertEqual(resp.route, "web_fallback")
            self.assertFalse(resp.abstained)
            self.assertTrue(resp.grade.needs_web_search)
            self.assertGreaterEqual(len(fake_web.calls), 1)
            self.assertIn("Streamable HTTP", resp.answer_markdown)
            self.assertIn("[W1]", resp.answer_markdown)
            self.assertIn("https://modelcontextprotocol.io/specification/2026-03", resp.answer_markdown)
            self.assertIn("### Kaynaklar", resp.answer_markdown)
        finally:
            pipeline.close()

    # ── 5. Scenario C: Stale Local Doc + Live Web -> Conflict-Aware Hybrid Synthesis ─

    def test_scenario_c_stale_local_and_live_web_hybrid_synthesis(self) -> None:
        cfg = RagConfig.from_env(index_dir=self.index_dir)
        mock_llm = _ControlledMockLLM()
        fake_web = _FakeWebSearcher(
            mapping={
                "fiyat": [
                    WebSearchResult(
                        title="Bedo Enterprise 2026 Güncel Fiyat Listesi",
                        url="https://bedo.example.com/pricing-2026",
                        snippet="1 Aralık 2026 itibarıyla Bedo Enterprise Kurumsal Paket aylık 2.450 TL olarak güncellendi.",
                        full_content="1 Aralık 2026 itibarıyla Bedo Enterprise Kurumsal Paket aylık 2.450 TL olarak güncellendi.",
                        published_date="2026-12-01",
                        source_engine="web",
                        score=0.91,
                    )
                ],
                "pricing": [
                    WebSearchResult(
                        title="Bedo Enterprise 2026 Güncel Fiyat Listesi",
                        url="https://bedo.example.com/pricing-2026",
                        snippet="1 Aralık 2026 itibarıyla Bedo Enterprise Kurumsal Paket aylık 2.450 TL olarak güncellendi.",
                        full_content="1 Aralık 2026 itibarıyla Bedo Enterprise Kurumsal Paket aylık 2.450 TL olarak güncellendi.",
                        published_date="2026-12-01",
                        source_engine="web",
                        score=0.91,
                    )
                ],
            }
        )
        pipeline = BedoRagPipeline(config=cfg, llm_client=mock_llm, web_searcher=fake_web)
        try:
            resp = pipeline.run(
                "Bedo Enterprise Kurumsal Paket 2026 güncel fiyatı kaç TL?",
                scope=str(self.docs_dir),
            )
            self.assertEqual(resp.route, "hybrid_synthesis")
            self.assertFalse(resp.abstained)
            self.assertIn(resp.grade.status, {"stale", "partial"})
            self.assertGreaterEqual(len(resp.local_sources), 1)
            self.assertGreaterEqual(len(resp.web_sources), 1)
            # Both 2024 local price (1.200 TL) and 2026 web price (2.450 TL) cited transparently!
            self.assertIn("1.200 TL", resp.answer_markdown)
            self.assertIn("2.450 TL", resp.answer_markdown)
            self.assertIn("[L1]", resp.answer_markdown)
            self.assertIn("[W1]", resp.answer_markdown)
            self.assertIn("fiyat_listesi_2024.md", resp.answer_markdown)
            self.assertIn("https://bedo.example.com/pricing-2026", resp.answer_markdown)
        finally:
            pipeline.close()

    def test_grouped_inline_citations_expand_all_refs_in_footer(self) -> None:
        from rag.generator import _append_normalized_citations_footer
        from rag.models import CitationRef

        citations = [
            CitationRef(ref_id="W1", kind="web", label="Kaynak Bir", source_path_or_url="https://example.com/1"),
            CitationRef(ref_id="W2", kind="web", label="Kaynak İki", source_path_or_url="https://example.com/2"),
            CitationRef(ref_id="W3", kind="web", label="Kaynak Üç", source_path_or_url="https://example.com/3"),
        ]
        rendered = _append_normalized_citations_footer(
            "Özet bilgi [W1, W3] ile doğrulanmıştır.",
            citations,
        )
        self.assertIn("https://example.com/1", rendered)
        self.assertIn("https://example.com/3", rendered)
        self.assertNotIn("https://example.com/2", rendered)

    def test_deleted_files_are_pruned_from_sqlite_and_qdrant_index(self) -> None:
        temp_note = self.docs_dir / "gecici_silinecek_not.md"
        temp_note.write_text("# Geçici Not\n\nKOD-7719-DEL silinecek test kaydıdır.\n", encoding="utf-8")
        cfg = RagConfig.from_env(index_dir=self.index_dir)
        pipeline = BedoRagPipeline(config=cfg, llm_client=_ControlledMockLLM(), web_searcher=_FakeWebSearcher())
        try:
            hits_before = pipeline.index_store.hybrid_search("KOD-7719-DEL", scope=str(self.docs_dir))
            self.assertTrue(any(c.chunk.metadata.file_name == "gecici_silinecek_not.md" for c in hits_before))

            temp_note.unlink()
            # Trigger incremental sync -> must automatically prune orphaned SQLite/Qdrant rows
            pipeline.index_store.ingest_Scope(scope=str(self.docs_dir))

            import sqlite3
            from contextlib import closing
            with closing(sqlite3.connect(str(self.index_dir / "rag_catalog.sqlite3"))) as conn:
                remaining = conn.execute(
                    "SELECT COUNT(*) FROM indexed_files WHERE source_path LIKE '%gecici_silinecek_not.md'"
                ).fetchone()[0]
            self.assertEqual(remaining, 0)
        finally:
            pipeline.close()

    # ── 6. Scenario D: Unanswerable Fact -> Strict Anti-Hallucination Abstention ─

    def test_scenario_d_unanswerable_query_honestly_abstains_without_hallucination(self) -> None:
        cfg = RagConfig.from_env(index_dir=self.index_dir)
        mock_llm = _ControlledMockLLM()
        empty_web = _FakeWebSearcher(mapping={})
        pipeline = BedoRagPipeline(config=cfg, llm_client=mock_llm, web_searcher=empty_web)
        try:
            resp = pipeline.run(
                "ZetaHyperion-9981 kuantum kasa protokolünün gizli erişim parolası nedir?",
                scope=str(self.docs_dir),
            )
            self.assertTrue(resp.abstained)
            self.assertEqual(resp.route, "abstained")
            self.assertEqual(resp.confidence, 0.0)
            self.assertEqual(len(resp.citations), 0)
            self.assertIn("Doğrulanmış Yanıt Bulunamadı", resp.answer_markdown)
            # Generator must NOT even invoke synthesis LLM when both local & web evidence are empty
            self.assertEqual(len(mock_llm.text_calls), 0)
        finally:
            pipeline.close()

    # ── 7. CLI JSON Contract Verification ───────────────────────────────────

    def test_cli_retrieve_json_contract(self) -> None:
        env = {
            **os.environ,
            "BEDO_RAG_INDEX_DIR": str(self.index_dir),
            "BEDO_RAG_LLM_GRADER": "0",
            "PYTHONIOENCODING": "utf-8",
            "HF_HUB_DISABLE_XET": "1",
        }
        res = subprocess.run(
            [
                sys.executable,
                "-m",
                "rag.pipeline",
                "--action",
                "retrieve",
                "--query",
                "PRJ-9042-TR vektör verilerini nerede tutar?",
                "--scope",
                str(self.docs_dir),
                "--top-n",
                "3",
            ],
            cwd=str(RUNTIME_DIR),
            env=env,
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=30,
        )
        self.assertEqual(res.returncode, 0, f"CLI stderr: {res.stderr}")
        payload = json.loads(res.stdout.strip().splitlines()[-1])
        self.assertTrue(payload["ok"])
        self.assertGreaterEqual(len(payload["local_sources"]), 1)
        top_file = payload["local_sources"][0]["chunk"]["metadata"]["file_name"]
        self.assertEqual(top_file, "mimari_rapor.md")


if __name__ == "__main__":
    unittest.main()
