"""
Structure-Aware Semantic & Recursive Document Chunker with Rich Metadata.

Implements:
- Hierarchical section tracking (Markdown `#..####` breadcrumbs, numbered report headings,
  and Python/JS/TS `class`/`def`/`function` symbols).
- Recursive boundary-aware splitting (paragraphs -> lines/tables -> sentences -> words)
  that never slices words mid-token.
- Sentence/line-aligned overlap (`chunk_overlap`) to preserve cross-chunk continuity.
- CSV header propagation across multi-chunk tabular files.
- Anthropic-style Contextual Retrieval headers (`contextual_text`) embedding document title,
  section breadcrumb, page number, and modification date alongside chunk content.
"""

from __future__ import annotations

import hashlib
import re
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Sequence

from rag.models import ChunkMetadata, DocumentChunk

_MD_HEADING_RE = re.compile(r"^(#{1,4})\s+(.+?)\s*#*\s*$")
_NUM_HEADING_RE = re.compile(r"^(\d+(?:\.\d+){0,2})[.)]\s+([A-ZÇĞİÖŞÜ][^\n]{2,90})$")
_CODE_SYMBOL_RE = re.compile(
    r"^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?"
    r"(?:class|def|function)\s+([A-Za-z_][A-Za-z0-9_]*)"
)
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?…])\s+(?=[A-ZÇĞİÖŞÜ0-9\"'“(\[-])")

_CODE_EXTS = {".py", ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".ps1", ".sql"}


@dataclass(slots=True)
class _RawSection:
    section_title: str
    text: str
    page_number: int | None
    line_start: int | None
    line_end: int | None


def compute_doc_id(source_path: Path | str) -> str:
    norm = str(Path(source_path).resolve()).replace("\\", "/").lower()
    return hashlib.sha256(norm.encode("utf-8")).hexdigest()[:20]


def compute_content_hash(content: str) -> str:
    return hashlib.sha256((content or "").encode("utf-8", errors="replace")).hexdigest()[:24]


def _make_chunk_uuid(doc_id: str, chunk_index: int, content_hash: str) -> str:
    seed = f"bedo-rag://{doc_id}/{chunk_index}/{content_hash}"
    return str(uuid.uuid5(uuid.NAMESPACE_URL, seed))


def _format_iso_date(mtime_ts: float) -> str:
    if mtime_ts <= 0:
        return ""
    try:
        dt = datetime.fromtimestamp(mtime_ts, tz=timezone.utc).astimezone()
        return dt.strftime("%Y-%m-%d")
    except Exception:
        return ""


def _build_contextual_text(
    *,
    file_name: str,
    section_title: str,
    page_number: int | None,
    modified_at: str,
    chunk_body: str,
) -> str:
    header_parts = [f"Belge: {file_name}"]
    if section_title and section_title != "Genel":
        header_parts.append(f"Bölüm: {section_title}")
    if page_number is not None:
        header_parts.append(f"Sayfa: {page_number}")
    if modified_at:
        header_parts.append(f"Tarih: {modified_at}")
    header = "[" + " | ".join(header_parts) + "]"
    return f"{header}\n{chunk_body}"


def _extract_sections_from_page(
    text: str,
    *,
    file_ext: str,
    page_number: int | None,
    base_line_offset: int = 0,
) -> list[_RawSection]:
    lines = text.splitlines()
    if not lines:
        return []

    is_code = file_ext.lower() in _CODE_EXTS
    heading_stack: list[tuple[int, str]] = []
    current_title = "Genel"
    buf: list[str] = []
    sec_start_line = base_line_offset + 1
    sections: list[_RawSection] = []

    def _flush(end_line: int) -> None:
        body = "\n".join(buf).strip()
        buf.clear()
        if body:
            sections.append(
                _RawSection(
                    section_title=current_title,
                    text=body,
                    page_number=page_number,
                    line_start=sec_start_line if page_number is None else None,
                    line_end=max(sec_start_line, end_line) if page_number is None else None,
                )
            )

    for idx, raw_line in enumerate(lines):
        line_no = base_line_offset + idx + 1
        stripped = raw_line.strip()

        new_heading: tuple[int, str] | None = None
        if not is_code:
            md_m = _MD_HEADING_RE.match(stripped)
            if md_m:
                level = len(md_m.group(1))
                title = md_m.group(2).strip()
                new_heading = (level, title)
            elif len(stripped) <= 95:
                num_m = _NUM_HEADING_RE.match(stripped)
                if num_m:
                    depth = min(4, num_m.group(1).count(".") + 1)
                    title = f"{num_m.group(1)} {num_m.group(2).strip()}"
                    new_heading = (depth, title)
        else:
            code_m = _CODE_SYMBOL_RE.match(raw_line)
            if code_m and (not raw_line.startswith(("    ", "\t"))):
                new_heading = (1, code_m.group(1))

        if new_heading is not None:
            _flush(line_no - 1)
            level, title = new_heading
            while heading_stack and heading_stack[-1][0] >= level:
                heading_stack.pop()
            heading_stack.append((level, title))
            current_title = " > ".join(h[1] for h in heading_stack)
            sec_start_line = line_no
            buf.append(raw_line)
        else:
            if not buf:
                sec_start_line = line_no
            buf.append(raw_line)

    _flush(base_line_offset + len(lines))
    return sections


def _split_unit_recursively(text: str, max_chars: int) -> list[str]:
    """Splits text into atomic semantic units <= max_chars without cutting words."""
    clean = text.strip()
    if not clean:
        return []
    if len(clean) <= max_chars:
        return [clean]

    # 1. Paragraph split
    if "\n\n" in clean:
        parts = [p.strip() for p in re.split(r"\n\s*\n+", clean) if p.strip()]
        if len(parts) > 1:
            out: list[str] = []
            for p in parts:
                out.extend(_split_unit_recursively(p, max_chars))
            return out

    # 2. Line / bullet / table row split
    if "\n" in clean:
        lines = [ln.rstrip() for ln in clean.splitlines() if ln.strip()]
        if len(lines) > 1:
            out = []
            for ln in lines:
                out.extend(_split_unit_recursively(ln, max_chars))
            return out

    # 3. Sentence boundary split
    sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(clean) if s.strip()]
    if len(sentences) > 1:
        out = []
        for s in sentences:
            out.extend(_split_unit_recursively(s, max_chars))
        return out

    # 4. Clause / punctuation split
    clauses = [c.strip() for c in re.split(r"(?<=[;:,])\s+", clean) if c.strip()]
    if len(clauses) > 1:
        out = []
        cur = ""
        for c in clauses:
            cand = f"{cur} {c}".strip() if cur else c
            if len(cand) <= max_chars:
                cur = cand
            else:
                if cur:
                    out.append(cur)
                if len(c) <= max_chars:
                    cur = c
                else:
                    out.extend(_hard_word_wrap(c, max_chars))
                    cur = ""
        if cur:
            out.append(cur)
        return out

    # 5. Word-boundary wrap (last resort for giant unpunctuated strings)
    return _hard_word_wrap(clean, max_chars)


def _hard_word_wrap(text: str, max_chars: int) -> list[str]:
    words = text.split()
    if not words:
        return []
    chunks: list[str] = []
    cur_words: list[str] = []
    cur_len = 0
    for w in words:
        if len(w) > max_chars:
            if cur_words:
                chunks.append(" ".join(cur_words))
                cur_words = []
                cur_len = 0
            for start in range(0, len(w), max_chars):
                chunks.append(w[start : start + max_chars])
            continue
        added = len(w) + (1 if cur_words else 0)
        if cur_len + added <= max_chars:
            cur_words.append(w)
            cur_len += added
        else:
            chunks.append(" ".join(cur_words))
            cur_words = [w]
            cur_len = len(w)
    if cur_words:
        chunks.append(" ".join(cur_words))
    return chunks


def _pack_units_with_overlap(
    units: Sequence[str],
    *,
    chunk_size: int,
    chunk_overlap: int,
    sticky_prefix: str = "",
) -> list[str]:
    """Packs semantic units into chunks up to chunk_size with clean unit-aligned overlap."""
    effective_budget = max(120, chunk_size - (len(sticky_prefix) + 1 if sticky_prefix else 0))
    effective_overlap = max(0, min(chunk_overlap, effective_budget // 2))

    packed: list[str] = []
    cur_units: list[str] = []
    cur_len = 0

    for unit in units:
        u = unit.strip()
        if not u:
            continue
        sep_len = 2 if cur_units else 0
        if cur_units and cur_len + sep_len + len(u) > effective_budget:
            body = "\n\n".join(cur_units).strip()
            if sticky_prefix and not body.startswith(sticky_prefix):
                body = f"{sticky_prefix}\n{body}"
            packed.append(body)

            # Retain trailing units that fit within effective_overlap
            overlap_units: list[str] = []
            overlap_len = 0
            if effective_overlap > 0:
                for prev_u in reversed(cur_units):
                    add_len = len(prev_u) + (2 if overlap_units else 0)
                    if overlap_len + add_len <= effective_overlap:
                        overlap_units.insert(0, prev_u)
                        overlap_len += add_len
                    elif not overlap_units:
                        # Take trailing sentence/tail of prev_u up to effective_overlap on word boundary
                        tail = prev_u[-effective_overlap:]
                        space_idx = tail.find(" ")
                        if space_idx != -1 and len(tail) - space_idx >= 24:
                            tail = tail[space_idx + 1 :].strip()
                        if tail:
                            overlap_units.insert(0, tail)
                            overlap_len = len(tail)
                        break
                    else:
                        break
            cur_units = overlap_units
            cur_len = sum(len(x) for x in cur_units) + max(0, 2 * (len(cur_units) - 1))

        cur_units.append(u)
        cur_len += (2 if len(cur_units) > 1 else 0) + len(u)

    if cur_units:
        body = "\n\n".join(cur_units).strip()
        if sticky_prefix and not body.startswith(sticky_prefix):
            body = f"{sticky_prefix}\n{body}"
        if not packed or body != packed[-1]:
            packed.append(body)

    return packed


class IntelligentChunker:
    """Structure-aware, overlap-preserving chunker producing rich `DocumentChunk` records."""

    def __init__(
        self,
        chunk_size: int = 850,
        chunk_overlap: int = 160,
        min_chunk_chars: int = 36,
        max_chunks_per_file: int = 250,
    ) -> None:
        self.chunk_size = max(160, int(chunk_size))
        self.chunk_overlap = max(0, min(int(chunk_overlap), self.chunk_size // 2))
        self.min_chunk_chars = max(12, int(min_chunk_chars))
        self.max_chunks_per_file = max(10, int(max_chunks_per_file))

    def chunk_document(
        self,
        *,
        source_path: Path | str,
        pages: Sequence[tuple[int | None, str]],
        modified_ts: float = 0.0,
    ) -> list[DocumentChunk]:
        path_obj = Path(source_path)
        file_name = path_obj.name
        file_ext = path_obj.suffix.lower()
        doc_id = compute_doc_id(path_obj)
        modified_at = _format_iso_date(modified_ts)

        full_joined = "\n\n".join(txt for _, txt in pages if txt and txt.strip())
        if not full_joined.strip():
            return []
        doc_hash = compute_content_hash(full_joined)

        sticky_csv_header = ""
        if file_ext in {".csv", ".tsv"}:
            first_lines = full_joined.splitlines()
            if len(first_lines) >= 2 and len(first_lines[0]) <= 240:
                sticky_csv_header = first_lines[0].strip()

        raw_sections: list[_RawSection] = []
        running_lines = 0
        for page_num, page_text in pages:
            if not page_text or not page_text.strip():
                continue
            cleaned_page = re.sub(r"\r\n?", "\n", page_text)
            cleaned_page = re.sub(r"[ \t]+\n", "\n", cleaned_page)
            cleaned_page = re.sub(r"\n{4,}", "\n\n\n", cleaned_page)
            secs = _extract_sections_from_page(
                cleaned_page,
                file_ext=file_ext,
                page_number=page_num,
                base_line_offset=running_lines,
            )
            raw_sections.extend(secs)
            running_lines += len(cleaned_page.splitlines())

        # Merge tiny consecutive sections on the same page if under 25% of chunk_size
        merged_sections: list[_RawSection] = []
        for sec in raw_sections:
            if (
                merged_sections
                and merged_sections[-1].page_number == sec.page_number
                and len(merged_sections[-1].text) + len(sec.text) + 2 <= max(240, self.chunk_size // 2)
            ):
                prev = merged_sections[-1]
                if prev.section_title == "Genel" or sec.section_title.startswith(prev.section_title):
                    combined_title = sec.section_title
                elif sec.section_title == "Genel" or prev.section_title.startswith(sec.section_title):
                    combined_title = prev.section_title
                else:
                    combined_title = f"{prev.section_title} | {sec.section_title}"
                merged_sections[-1] = _RawSection(
                    section_title=combined_title,
                    text=f"{prev.text}\n\n{sec.text}",
                    page_number=prev.page_number,
                    line_start=prev.line_start,
                    line_end=sec.line_end,
                )
            else:
                merged_sections.append(sec)

        staged_entries: list[tuple[_RawSection, str]] = []
        unit_budget = max(120, self.chunk_size - (len(sticky_csv_header) + 1 if sticky_csv_header else 0))

        for sec in merged_sections:
            units = _split_unit_recursively(sec.text, unit_budget)
            packed_texts = _pack_units_with_overlap(
                units,
                chunk_size=self.chunk_size,
                chunk_overlap=self.chunk_overlap,
                sticky_prefix=sticky_csv_header,
            )
            for chunk_body in packed_texts:
                clean_body = chunk_body.strip()
                if len(clean_body) < self.min_chunk_chars and len(merged_sections) > 1:
                    # Attach tiny orphan fragment to previous chunk on same page if available
                    if staged_entries and staged_entries[-1][0].page_number == sec.page_number:
                        prev_sec, prev_txt = staged_entries[-1]
                        staged_entries[-1] = (prev_sec, f"{prev_txt}\n{clean_body}")
                        continue
                if clean_body:
                    staged_entries.append((sec, clean_body))
                if len(staged_entries) >= self.max_chunks_per_file:
                    break
            if len(staged_entries) >= self.max_chunks_per_file:
                break

        total = len(staged_entries)
        chunks: list[DocumentChunk] = []
        for idx, (sec, body) in enumerate(staged_entries):
            c_hash = compute_content_hash(body)
            chunk_id = _make_chunk_uuid(doc_id, idx, c_hash)
            meta = ChunkMetadata(
                doc_id=doc_id,
                chunk_id=chunk_id,
                source_path=str(path_obj.resolve()),
                file_name=file_name,
                file_ext=file_ext,
                section_title=sec.section_title or "Genel",
                page_number=sec.page_number,
                chunk_index=idx,
                total_chunks=total,
                line_start=sec.line_start,
                line_end=sec.line_end,
                modified_at=modified_at,
                modified_ts=modified_ts,
                content_hash=doc_hash,
            )
            ctx_text = _build_contextual_text(
                file_name=file_name,
                section_title=meta.section_title,
                page_number=meta.page_number,
                modified_at=modified_at,
                chunk_body=body,
            )
            chunks.append(
                DocumentChunk(
                    chunk_id=chunk_id,
                    text=body,
                    contextual_text=ctx_text,
                    metadata=meta,
                )
            )

        return chunks
