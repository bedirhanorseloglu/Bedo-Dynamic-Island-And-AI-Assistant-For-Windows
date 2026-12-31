"""Query-focused excerpts and validation shared by retrieval and synthesis."""
import re

from rag.text_utils import extract_key_phrases, fold_ascii, tokenize_for_bm25


def contains_phrase(text: str, phrase: str) -> bool:
    return bool(re.search(r"(?<!\w)" + re.escape(phrase) + r"(?!\w)", text))


def focused_excerpt(query: str, text: str, limit: int) -> str:
    """Choose an overlapping window, keeping the original spelling and line breaks."""
    text = text.strip()
    if len(text) <= limit:
        return text
    if limit < 4 or not query.strip():
        return text[:max(0, limit)]
    width = limit - 2
    terms = set(tokenize_for_bm25(fold_ascii(query)))
    phrases = [fold_ascii(p) for p in extract_key_phrases(query)]
    best, start = -1, 0
    for pos in range(0, len(text), max(1, width // 2)):
        pos = min(pos, len(text) - width)
        window = fold_ascii(text[pos:pos + width])
        score = len(terms.intersection(tokenize_for_bm25(window)))
        score += 4 * sum(contains_phrase(window, p) for p in phrases)
        if score > best:
            best, start = score, pos
        if pos + width >= len(text):
            break
    end = start + width
    return ("…" if start else "") + text[start:end].strip() + ("…" if end < len(text) else "")


def distinct_passages(ranked, limit):
    """Keep the strongest copy, preserving distinct section and table context."""
    selected, seen = [], set()
    for item in ranked:
        chunk = item.chunk
        key = (chunk.metadata.section_title, " ".join(chunk.text.split()))
        if key in seen:
            continue
        seen.add(key)
        selected.append(item)
        if len(selected) >= limit:
            break
    return selected


_MARKERS = re.compile(r"\[([LWM]\d+(?:\s*[,;]\s*[LWM]\d+)*)\]", re.I)


def valid_references(body, citations):
    allowed = {c.ref_id for c in citations}
    groups = _MARKERS.findall(body)
    return bool(groups) and all(
        ref in allowed for group in groups for ref in re.split(r"\s*[,;]\s*", group)
    )
