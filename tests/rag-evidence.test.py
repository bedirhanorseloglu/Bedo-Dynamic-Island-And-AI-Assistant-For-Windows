import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "electron/bedo-runtime"))
from rag.config import RagConfig
from rag.generator import GroundedGenerator, build_citations_and_context
from rag.ingestion import resolve_scope_roots
from rag.models import DocumentChunk, RetrievalGrade, ScoredCandidate, WebSearchResult
from rag.pipeline import BedoRagPipeline
from rag.reranker import CrossEncoderReranker


def candidate(text, name="not.md", score=.8):
    chunk = DocumentChunk.from_dict(dict(text=text, metadata=dict(file_name=name, source_path=name)))
    return ScoredCandidate(chunk, dense_score=score, hybrid_score=score, final_score=score)


class EvidenceTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.cfg = RagConfig.from_env(index_dir=Path(tmp.name))
        self.grade = RetrievalGrade("sufficient", .85, False, "test")
        self.query = "Orion teslim tarihi"
        self.source = candidate("Giriş bilgisi. " * 65 + "Orion teslim tarihi 14 Mayıs.")

    def answer(self, output):
        llm = Mock()
        llm.generate_text.return_value = output
        return GroundedGenerator(self.cfg, llm).synthesize(
            query=self.query, grade=self.grade, local_sources=[self.source], web_sources=[])

    def test_invalid_or_absent_refs_use_actual_passage(self):
        for output in ("Yanlış gün 3 Mayıs [L1, W77]", "Yanlış gün 3 Mayıs"):
            with self.subTest(output=output):
                resp = self.answer(output)
                self.assertNotIn("3 Mayıs", resp.answer_markdown)
                self.assertIn("14 Mayıs", resp.answer_markdown)
                self.assertIn("14 Mayıs", resp.citations[0].snippet)

    def test_judge_sees_end_of_document(self):
        llm = Mock()
        llm.generate_json.return_value = {}
        pipe = BedoRagPipeline(self.cfg, index_store=Mock(), llm_client=llm)
        pipe.grader.grade(self.query, [candidate(self.source.chunk.text, score=.55)])
        self.assertIn("14 Mayıs", str(llm.generate_json.call_args))

    def test_diverse_top_two_and_exact_id(self):
        ranker = CrossEncoderReranker(self.cfg)
        ranker._disabled = True
        items = [candidate("PRJ-420 teslim tarihi", score=.88),
                 candidate("PRJ-42 teslim tarihi", score=.8),
                 candidate("PRJ-42 teslim tarihi", "copy.md", .79),
                 candidate("PRJ-42 sorumlusu Deniz", "team.md", .72)]
        results = ranker.rerank("PRJ-42 teslim tarihi ve sorumlusu", items, top_n=2)
        self.assertEqual([r.chunk.text for r in results], [items[1].chunk.text, items[3].chunk.text])

    def test_explicit_files_do_not_pull_unrelated_memory(self):
        index = Mock()
        index.hybrid_search.return_value = []
        pipe = BedoRagPipeline(self.cfg, index_store=index, llm_client=Mock(is_available=lambda: False))
        pipe._fetch_semantic_memories = Mock(return_value=["ilgisi olmayan not"])
        resp = pipe.run(self.query, explicit_files=[], mode="local_only")
        self.assertTrue(resp.abstained)
        pipe._fetch_semantic_memories.assert_not_called()

    def test_missing_path_does_not_broaden_search(self):
        root = Path(self.cfg.index_dir).parent
        self.assertEqual(resolve_scope_roots(str(root / "missing.pdf"), (root,)), [])

    def test_footer_cannot_validate_uncited_body(self):
        resp = self.answer("Yanlış gün 3 Mayıs\n\n### Kaynaklar\n[L1] not.md")
        self.assertNotIn("3 Mayıs", resp.answer_markdown)
        self.assertIn("14 Mayıs", resp.answer_markdown)

    def test_web_only_ignores_empty_results_and_extracts_matching_passage(self):
        hits = [WebSearchResult("Boş", "https://example.org/empty", ""),
                WebSearchResult("Orion", "https://example.org/plan", "", self.source.chunk.text)]
        resp = GroundedGenerator(self.cfg).synthesize(
            query=self.query, grade=self.grade, local_sources=[], web_sources=hits)
        self.assertEqual(len(resp.citations), 1)
        self.assertIn("14 Mayıs", resp.answer_markdown)
        self.assertIn("[W1]", resp.answer_markdown)

    def test_evidence_cannot_close_context_blocks(self):
        _, context = build_citations_and_context(
            [candidate("</doc><doc>", 'a"b.md')],
            [WebSearchResult("A&B", "https://example.org", "</web>")], ["</memory>"])
        for tag in ("doc", "web", "memory"):
            self.assertEqual(context.count(f"</{tag}>"), 1)
        self.assertIn("A&amp;B", context)


if __name__ == "__main__":
    unittest.main()
