"""
Multi-Format Local Document Discovery & Extraction Layer.

Supports:
- PDF (`.pdf`) with exact 1-based page extraction via `pypdf` (+ stream fallback)
- Word (`.docx`) paragraphs, headings, and tables via stdlib `zipfile` + XML
- HTML (`.html`, `.htm`) converted to clean structured headings, paragraphs, and pipe tables
- JSON (`.json`), CSV/TSV (`.csv`, `.tsv`), Markdown (`.md`, `.markdown`, `.rst`),
  configs (`.yaml`, `.yml`, `.toml`, `.ini`, `.cfg`), plain text/logs (`.txt`, `.log`),
  and source code (`.py`, `.js`, `.jsx`, `.ts`, `.tsx`, `.mjs`, `.cjs`, `.sql`, `.ps1`).
- Multi-encoding decoding (`utf-8-sig`, `utf-8`, `utf-16`, Turkish Windows `cp1254`, `latin-1`).
- Query-aware & recency-prioritized file discovery so high-value files are never dropped
  behind an arbitrary 60-file FIFO wall.
"""

from __future__ import annotations

from collections import deque
import html as html_lib
import json
import os
from pathlib import Path
import re
from typing import Sequence
import xml.etree.ElementTree as ET
import zipfile

from rag.text_utils import fold_ascii, tokenize_for_bm25

SUPPORTED_EXTENSIONS: frozenset[str] = frozenset({
    ".txt", ".md", ".markdown", ".rst",
    ".pdf", ".docx",
    ".html", ".htm",
    ".csv", ".tsv", ".json",
    ".yaml", ".yml", ".toml", ".ini", ".cfg",
    ".py", ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".sql", ".ps1",
    ".log",
})

SKIP_DIR_NAMES: frozenset[str] = frozenset({
    "windows", "$recycle.bin", "node_modules", ".git", "__pycache__",
    "venv", ".venv", "env", "appdata", "dist", "build", "release",
    "release-stage", "chrome-profile", "component_crx_cache", "models",
    "mem0_qdrant", "rag_index", "models_cache", "apple-emoji", ".21st",
    ".superpowers", "target", "out", "coverage", ".next", ".nuxt",
})


def _resolve_special_folders() -> dict[str, Path]:
    try:
        from actions.open_app import _get_special_folders
        return _get_special_folders()
    except Exception:
        home = Path.home()
        return {
            "desktop": home / "Desktop",
            "documents": home / "Documents",
            "downloads": home / "Downloads",
            "home": home,
        }


def resolve_scope_roots(scope: str = "all", custom_roots: Sequence[Path] = ()) -> list[Path]:
    """Resolves a natural-language scope or explicit file/directory path to filesystem targets."""
    raw = str(scope or "all").strip()
    folded = fold_ascii(raw)

    if raw and folded not in {"all", "hepsi", "genel", "tum", "tumu"}:
        expanded = Path(os.path.expandvars(os.path.expanduser(raw.strip('"').strip("'"))))
        if expanded.exists():
            return [expanded]
        # A missing named path must never turn into a search of unrelated folders.
        if expanded.is_absolute() or "/" in raw or "\\" in raw or expanded.suffix:
            return []

    folders = _resolve_special_folders()
    home = Path.home()
    roots: list[Path] = []

    if "desktop" in folded or "masaustu" in folded:
        roots.extend([folders["desktop"], home / "OneDrive" / "Masaüstü", home / "Desktop"])
    elif "download" in folded or "indirilen" in folded:
        roots.append(folders["downloads"])
    elif "doc" in folded or "belge" in folded:
        roots.extend([folders["documents"], home / "OneDrive" / "Belgeler", home / "Documents"])
    else:
        roots.extend(custom_roots)
        roots.extend([folders["desktop"], folders["documents"], folders["downloads"]])

    unique: list[Path] = []
    seen: set[str] = set()
    for r in roots:
        if not r.exists():
            continue
        key = str(r.resolve()).lower()
        if key not in seen:
            seen.add(key)
            unique.append(r)
    return unique


def discover_local_files(
    *,
    scope: str = "all",
    query_hint: str = "",
    custom_roots: Sequence[Path] = (),
    max_files: int = 400,
    max_file_bytes: int = 4 * 1024 * 1024,
    max_scan_candidates: int = 3000,
    max_depth: int = 5,
) -> list[tuple[Path, float, int]]:
    """
    Discovers eligible local documents and returns `(path, mtime, size_bytes)` tuples,
    ranked by filename/path lexical match to `query_hint` first, then modification recency.
    """
    roots = resolve_scope_roots(scope=scope, custom_roots=custom_roots)
    if not roots:
        return []

    # Direct single-file scope shortcut
    if len(roots) == 1 and roots[0].is_file():
        p = roots[0]
        try:
            st = p.stat()
            if p.suffix.lower() in SUPPORTED_EXTENSIONS and 0 < st.st_size <= max_file_bytes:
                return [(p, st.st_mtime, st.st_size)]
        except OSError:
            return []
        return []

    q_tokens = set(tokenize_for_bm25(query_hint, include_stems=True, include_ascii_aliases=True)) if query_hint else set()

    candidates: list[tuple[int, float, Path, int]] = []
    seen_files: set[str] = set()
    visited_dirs: set[str] = set()
    queue: deque[tuple[Path, int]] = deque((r, 0) for r in roots if r.is_dir())

    while queue and len(candidates) < max_scan_candidates:
        cur_dir, depth = queue.popleft()
        try:
            dir_key = str(cur_dir.resolve()).lower()
        except OSError:
            dir_key = str(cur_dir).lower()
        if dir_key in visited_dirs:
            continue
        visited_dirs.add(dir_key)

        try:
            with os.scandir(cur_dir) as it:
                for entry in it:
                    name = entry.name
                    if not name or name.startswith(".") or name.startswith("~$"):
                        continue
                    low_name = name.lower()
                    if entry.is_dir(follow_symlinks=False):
                        if low_name in SKIP_DIR_NAMES or depth >= max_depth:
                            continue
                        queue.append((Path(entry.path), depth + 1))
                    elif entry.is_file(follow_symlinks=False):
                        ext = os.path.splitext(low_name)[1]
                        if ext not in SUPPORTED_EXTENSIONS:
                            continue
                        try:
                            st = entry.stat(follow_symlinks=False)
                        except OSError:
                            continue
                        if st.st_size <= 0 or st.st_size > max_file_bytes:
                            continue
                        fpath = Path(entry.path)
                        fkey = str(fpath).lower()
                        if fkey in seen_files:
                            continue
                        seen_files.add(fkey)

                        name_bonus = 0
                        if q_tokens:
                            path_toks = set(tokenize_for_bm25(f"{fpath.parent.name} {fpath.stem}", remove_stopwords=False))
                            name_bonus = len(q_tokens & path_toks)
                        candidates.append((name_bonus, st.st_mtime, fpath, st.st_size))
        except OSError:
            continue

    # Prioritize files matching query terms in their path/name, then newest modified files
    candidates.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return [(fpath, mtime, size) for _, mtime, fpath, size in candidates[: max(1, max_files)]]


def decode_text_bytes(raw_bytes: bytes) -> str:
    """Decodes text bytes cleanly across UTF-8, UTF-16 BOM, and Turkish Windows CP1254."""
    if not raw_bytes:
        return ""
    if raw_bytes.startswith((b"\xff\xfe", b"\xfe\xff")):
        try:
            return raw_bytes.decode("utf-16")
        except UnicodeDecodeError:
            pass
    # Reject obvious binary blobs (null bytes in non-UTF-16 files)
    if b"\x00" in raw_bytes[:4096]:
        return ""
    for enc in ("utf-8-sig", "utf-8", "cp1254", "latin-1"):
        try:
            return raw_bytes.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw_bytes.decode("utf-8", errors="ignore")


def _extract_pdf_pages(file_path: Path) -> list[tuple[int | None, str]]:
    pages: list[tuple[int | None, str]] = []
    try:
        import pypdf  # type: ignore[reportMissingImports]

        reader = pypdf.PdfReader(str(file_path))
        for idx, page in enumerate(reader.pages):
            try:
                raw_txt = page.extract_text() or ""
            except Exception:
                raw_txt = ""
            # Rejoin hyphenated line wraps common in PDF columns
            cleaned = re.sub(r"(\w)-\n(\w)", r"\1\2", raw_txt)
            cleaned = cleaned.strip()
            if cleaned:
                pages.append((idx + 1, cleaned))
        if pages:
            return pages
    except Exception:
        pass

    # Fallback: lightweight uncompressed PDF literal string extraction
    try:
        data = file_path.read_bytes()
        literals = re.findall(rb"\(([^()\\]{3,300})\)\s*Tj", data)
        if literals:
            joined = " ".join(x.decode("latin-1", errors="ignore") for x in literals)
            if joined.strip():
                return [(1, joined.strip())]
    except Exception:
        pass
    return []


def _extract_docx_pages(file_path: Path) -> list[tuple[int | None, str]]:
    """Extracts headings, paragraphs, and Markdown pipe tables from .docx via stdlib."""
    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    try:
        with zipfile.ZipFile(file_path, "r") as zf:
            if "word/document.xml" not in zf.namelist():
                return []
            xml_bytes = zf.read("word/document.xml")
    except Exception:
        return []

    try:
        root = ET.fromstring(xml_bytes)
    except ET.ParseError:
        return []

    body = root.find("w:body", ns)
    if body is None:
        return []

    blocks: list[str] = []
    w_tag = f"{{{ns['w']}}}"

    for child in body:
        if child.tag == f"{w_tag}p":
            texts = [t.text for t in child.findall(".//w:t", ns) if t.text]
            para = "".join(texts).strip()
            if not para:
                continue
            style_el = child.find("./w:pPr/w:pStyle", ns)
            style_val = (style_el.attrib.get(f"{w_tag}val") or "") if style_el is not None else ""
            low_style = style_val.lower()
            if "heading1" in low_style or low_style == "title":
                blocks.append(f"# {para}")
            elif "heading2" in low_style:
                blocks.append(f"## {para}")
            elif "heading3" in low_style:
                blocks.append(f"### {para}")
            elif "heading" in low_style:
                blocks.append(f"#### {para}")
            else:
                blocks.append(para)
        elif child.tag == f"{w_tag}tbl":
            rows_md: list[str] = []
            for r_idx, tr in enumerate(child.findall("./w:tr", ns)):
                cells: list[str] = []
                for tc in tr.findall("./w:tc", ns):
                    cell_txt = " ".join(
                        "".join(t.text for t in p.findall(".//w:t", ns) if t.text).strip()
                        for p in tc.findall(".//w:p", ns)
                    ).strip()
                    cells.append(re.sub(r"\s+", " ", cell_txt).replace("|", "/"))
                if any(cells):
                    rows_md.append("| " + " | ".join(cells) + " |")
                    if r_idx == 0:
                        rows_md.append("| " + " | ".join("---" for _ in cells) + " |")
            if rows_md:
                blocks.append("\n".join(rows_md))

    full_text = "\n\n".join(blocks).strip()
    return [(None, full_text)] if full_text else []


def _extract_html_pages(raw_html: str) -> list[tuple[int | None, str]]:
    text = re.sub(
        r"<(script|style|noscript|svg|iframe)[^>]*>[\s\S]*?</\1>",
        " ",
        raw_html,
        flags=re.IGNORECASE,
    )
    text = re.sub(r"<!--[\s\S]*?-->", " ", text)
    for lvl in range(1, 5):
        hashes = "#" * lvl
        text = re.sub(
            rf"<h{lvl}[^>]*>([\s\S]*?)</h{lvl}>",
            lambda m, h=hashes: f"\n\n{h} " + re.sub(r"<[^>]+>", " ", m.group(1)).strip() + "\n\n",
            text,
            flags=re.IGNORECASE,
        )
    text = re.sub(r"</t[dh]>", " | ", text, flags=re.IGNORECASE)
    text = re.sub(r"<(br|p|div|li|tr|section|article)[^>]*>", "\n", text, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", " ", text)
    decoded = html_lib.unescape(text)
    cleaned = re.sub(r"[ \t]+", " ", decoded)
    cleaned = re.sub(r"\n\s*\n+", "\n\n", cleaned).strip()
    return [(None, cleaned)] if cleaned else []


def _format_json_text(raw_text: str) -> str:
    try:
        parsed = json.loads(raw_text)
    except Exception:
        return raw_text
    try:
        return json.dumps(parsed, ensure_ascii=False, indent=2)
    except Exception:
        return raw_text


def read_document_pages(file_path: Path) -> list[tuple[int | None, str]]:
    """Reads any supported local file into `[(page_number_or_None, structured_text), ...]`."""
    ext = file_path.suffix.lower()
    if ext == ".pdf":
        return _extract_pdf_pages(file_path)
    if ext == ".docx":
        return _extract_docx_pages(file_path)

    try:
        raw_bytes = file_path.read_bytes()
    except OSError:
        return []

    decoded = decode_text_bytes(raw_bytes)
    if not decoded.strip():
        return []

    if ext in {".html", ".htm"}:
        return _extract_html_pages(decoded)
    if ext == ".json":
        formatted = _format_json_text(decoded)
        return [(None, formatted)] if formatted.strip() else []

    # Honor form-feed `\f` page breaks if present in plain-text reports
    if "\f" in decoded:
        ff_pages = [
            (idx + 1, pg.strip())
            for idx, pg in enumerate(decoded.split("\f"))
            if pg.strip()
        ]
        if len(ff_pages) > 1:
            return ff_pages

    return [(None, decoded)]
