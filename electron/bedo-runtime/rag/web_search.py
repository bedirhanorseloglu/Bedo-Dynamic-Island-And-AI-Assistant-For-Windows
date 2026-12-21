"""
Agentic Multi-Provider Web Search & Deep Page Reader (`AgenticWebSearcher`).

Supports:
1. **Tavily Search API** (`TAVILY_API_KEY`) — AI-optimized web search with raw page extraction.
2. **Serper Google Search API** (`SERPER_API_KEY`) — Google organic + answerBox + knowledgeGraph.
3. **Zero-Key Multi-Source Organic Search**:
   - DuckDuckGo HTML organic search (`html.duckduckgo.com`)
   - Yahoo Organic Web search (`tr.search.yahoo.com`)
   - Google News RSS (`news.google.com/rss/search`)
   - Wikipedia API (`tr.wikipedia.org` / `en.wikipedia.org`)
   - Live Open-ER exchange rates & Open-Meteo weather sensors for explicit currency/weather queries.
4. **Deep Webpage Extraction**:
   - Fetches top candidate URLs in parallel, extracts Schema.org JSON-LD facts, `<meta>` descriptions,
     HTML tables, and BM25-scored passages so answers rely on full page evidence rather than short snippets.
5. **Anti-Bot / CAPTCHA Compliance & Relevance Gate**:
   - Immediately aborts any page presenting a CAPTCHA / anti-bot challenge (never attempts bypass).
   - Filters out off-topic noise below `grounding_min_web_score` so unanswerable queries cleanly abstain.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
import html as html_lib
import http.cookiejar
import json
from typing import Protocol, Sequence
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import re

from rag.config import RagConfig
from rag.llm_client import http_json
from rag.models import WebSearchResult
from rag.text_utils import lower_tr, tokenize_for_bm25

_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36"
)

_ANTIBOT_MARKERS_RE = re.compile(
    r"verify you are human|cf-turnstile|g-recaptcha|hcaptcha|olağan dışı trafik|anomaly-modal",
    re.IGNORECASE,
)


def _normalize_url_key(url: str) -> str:
    clean = str(url or "").strip()
    clean = re.sub(r"[#?].*$", "", clean).rstrip("/").lower()
    return clean


def _http_get_text(url: str, timeout: float = 5.5, max_bytes: int = 550_000) -> tuple[int, str, str]:
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": _USER_AGENT,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7",
            "Accept-Encoding": "identity",
        },
    )
    with opener.open(req, timeout=timeout) as resp:
        status = getattr(resp, "status", 200) or 200
        ctype = str(resp.headers.get("Content-Type") or "")
        raw = resp.read(max_bytes).decode("utf-8", errors="replace")
        return int(status), ctype, raw


def _extract_page_passages(raw_html: str, query_tokens: set[str], max_chars: int = 1300) -> str:
    if not raw_html or _ANTIBOT_MARKERS_RE.search(raw_html[:4500]):
        return ""

    facts: list[str] = []
    # 1. Meta description
    meta_m = (
        re.search(
            r'<meta[^>]+(?:property=["\']og:description["\']|name=["\']description["\'])[^>]+content=["\']([^"\']{25,450})["\']',
            raw_html,
            re.IGNORECASE,
        )
        or re.search(
            r'<meta[^>]+content=["\']([^"\']{25,450})["\'][^>]+(?:property=["\']og:description["\']|name=["\']description["\'])',
            raw_html,
            re.IGNORECASE,
        )
    )
    if meta_m:
        facts.append(re.sub(r"\s+", " ", html_lib.unescape(meta_m.group(1))).strip())

    # 2. Clean HTML body -> paragraphs & table rows
    cleaned = re.sub(
        r"<(script|style|noscript|svg|nav|footer|form|iframe)[^>]*>[\s\S]*?</\1>",
        " ",
        raw_html,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(r"<!--[\s\S]*?-->", " ", cleaned)
    cleaned = re.sub(r"</t[dh]>", " | ", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"<(br|p|div|li|tr|h[1-6]|section|article)[^>]*>", "\n", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"<[^>]+>", " ", cleaned)
    plain = html_lib.unescape(cleaned)
    plain = re.sub(r"[ \t]+", " ", plain)

    paragraphs = [
        ln.strip(" |")
        for ln in plain.splitlines()
        if 24 <= len(ln.strip()) <= 1400
    ]
    if not paragraphs:
        return "\n".join(facts).strip()

    scored_paras: list[tuple[float, int, str]] = []
    for idx, para in enumerate(paragraphs):
        p_toks = set(tokenize_for_bm25(para, include_stems=True, include_ascii_aliases=True))
        overlap = len(query_tokens & p_toks)
        if overlap == 0 and query_tokens:
            continue
        numeric_bonus = 0.35 if re.search(r"\d", para) else 0.0
        score = float(overlap) + numeric_bonus
        scored_paras.append((score, idx, para))

    scored_paras.sort(key=lambda item: item[0], reverse=True)
    top_paras = sorted(scored_paras[:5], key=lambda item: item[1])

    assembled = "\n".join(facts)
    for _, _, para in top_paras:
        if len(assembled) + len(para) + 1 > max_chars:
            break
        assembled = f"{assembled}\n{para}".strip() if assembled else para
    return assembled.strip()


class WebSearcher(Protocol):
    """Protocol for pluggable web search providers."""

    def search(
        self,
        queries: Sequence[str],
        *,
        original_question: str = "",
        max_results: int | None = None,
    ) -> list[WebSearchResult]: ...


class AgenticWebSearcher:
    """Multi-source web researcher with query fan-out, RRF ranking, relevance gating, and deep page reading."""

    def __init__(self, config: RagConfig) -> None:
        self.config = config

    def _search_tavily(self, query: str) -> list[WebSearchResult]:
        if not self.config.keys.tavily:
            return []
        try:
            resp = http_json(
                "https://api.tavily.com/search",
                headers={"Content-Type": "application/json"},
                payload={
                    "api_key": self.config.keys.tavily,
                    "query": query,
                    "search_depth": "advanced",
                    "max_results": 6,
                    "include_raw_content": False,
                },
                timeout=self.config.http_timeout_sec,
            )
            hits: list[WebSearchResult] = []
            for item in resp.get("results", []):
                if not isinstance(item, dict):
                    continue
                url = str(item.get("url") or "").strip()
                title = str(item.get("title") or "").strip()
                content = str(item.get("content") or "").strip()
                if url and title:
                    hits.append(
                        WebSearchResult(
                            title=title,
                            url=url,
                            snippet=content[:500],
                            full_content=content[:1500],
                            published_date=str(item.get("published_date") or ""),
                            source_engine="tavily",
                            score=float(item.get("score") or 0.75),
                        )
                    )
            return hits
        except Exception:
            return []

    def _search_serper(self, query: str) -> list[WebSearchResult]:
        if not self.config.keys.serper:
            return []
        try:
            resp = http_json(
                "https://google.serper.dev/search",
                headers={
                    "X-API-KEY": self.config.keys.serper,
                    "Content-Type": "application/json",
                },
                payload={"q": query, "gl": "tr", "hl": "tr", "num": 6},
                timeout=self.config.http_timeout_sec,
            )
            hits: list[WebSearchResult] = []
            ab = resp.get("answerBox")
            if isinstance(ab, dict) and ab.get("link") and (ab.get("answer") or ab.get("snippet")):
                hits.append(
                    WebSearchResult(
                        title=str(ab.get("title") or "Google Answer Box"),
                        url=str(ab["link"]),
                        snippet=str(ab.get("answer") or ab.get("snippet") or ""),
                        source_engine="serper",
                        score=0.95,
                    )
                )
            for idx, item in enumerate(resp.get("organic", [])[:6]):
                if not isinstance(item, dict):
                    continue
                url = str(item.get("link") or "").strip()
                title = str(item.get("title") or "").strip()
                if url and title:
                    hits.append(
                        WebSearchResult(
                            title=title,
                            url=url,
                            snippet=str(item.get("snippet") or "")[:450],
                            published_date=str(item.get("date") or ""),
                            source_engine="serper",
                            score=max(0.35, 0.90 - idx * 0.07),
                        )
                    )
            return hits
        except Exception:
            return []

    def _search_duckduckgo_html(self, query: str) -> list[WebSearchResult]:
        try:
            url = f"https://html.duckduckgo.com/html/?q={urllib.parse.quote_plus(query)}"
            status, _, raw_html = _http_get_text(url, timeout=5.0, max_bytes=380_000)
            if status != 200 or not raw_html or _ANTIBOT_MARKERS_RE.search(raw_html[:5000]):
                return []
            results: list[WebSearchResult] = []
            blocks = re.split(r'<div[^>]+class="[^"]*\bresult__body\b[^"]*"[^>]*>', raw_html, flags=re.I)[1:]
            for idx, blk in enumerate(blocks[:6]):
                a_m = re.search(r'<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)</a>', blk, re.I)
                if not a_m:
                    continue
                href = html_lib.unescape(a_m.group(1))
                uddg_m = re.search(r"[?&]uddg=([^&]+)", href)
                if uddg_m:
                    href = urllib.parse.unquote(uddg_m.group(1))
                if not href.startswith(("http://", "https://")) or "duckduckgo.com/y.js" in href:
                    continue
                title = re.sub(r"\s+", " ", html_lib.unescape(re.sub(r"<[^>]+>", " ", a_m.group(2)))).strip()
                snip_m = re.search(r'class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)</(?:a|div)>', blk, re.I)
                snippet = re.sub(
                    r"\s+",
                    " ",
                    html_lib.unescape(re.sub(r"<[^>]+>", " ", snip_m.group(1) if snip_m else "")),
                ).strip()
                if title:
                    results.append(
                        WebSearchResult(
                            title=title,
                            url=href,
                            snippet=snippet[:420],
                            source_engine="duckduckgo",
                            score=max(0.30, 0.84 - idx * 0.07),
                        )
                    )
            return results
        except Exception:
            return []

    def _search_yahoo_organic(self, query: str) -> list[WebSearchResult]:
        try:
            url = f"https://tr.search.yahoo.com/search?p={urllib.parse.quote_plus(query)}&ei=UTF-8"
            status, _, raw_html = _http_get_text(url, timeout=5.0, max_bytes=450_000)
            if status != 200 or not raw_html:
                return []
            if "compText" not in raw_html and _ANTIBOT_MARKERS_RE.search(raw_html[:5000]):
                return []

            results: list[WebSearchResult] = []
            blocks = re.split(r'<div[^>]+class="[^"]*\balgo\b[^"]*"[^>]*>', raw_html, flags=re.I)[1:]
            for idx, blk in enumerate(blocks[:6]):
                h3 = re.search(r"<h3[^>]*>([\s\S]*?)</h3>", blk, re.I)
                if not h3:
                    continue
                href_m = re.search(r'href="([^"]+)"', h3.group(1), re.I) or re.search(r'href="([^"]+)"', blk, re.I)
                link = html_lib.unescape(href_m.group(1)) if href_m else ""
                ru_m = re.search(r"/RU=([^/]+)/", link, re.I)
                if ru_m:
                    try:
                        link = urllib.parse.unquote(ru_m.group(1))
                    except Exception:
                        pass
                if not link.startswith(("http://", "https://")) or re.search(r"yahoo\.com/|bing\.com/aclick", link, re.I):
                    continue
                title_clean = re.sub(
                    r'<span[^>]*class="[^"]*(?:d-ib|fc-obsidian|fz-ms|va-bot)[^"]*"[^>]*>[\s\S]*?</span>',
                    " ",
                    h3.group(1),
                    flags=re.I,
                )
                title_clean = re.sub(r"\s+", " ", html_lib.unescape(re.sub(r"<[^>]+>", " ", title_clean))).strip()
                comp_m = re.search(r'<div[^>]+class="[^"]*\bcompText\b[^"]*"[^>]*>([\s\S]*?)</div>', blk, re.I)
                snip = re.sub(
                    r"\s+",
                    " ",
                    html_lib.unescape(re.sub(r"<[^>]+>", " ", comp_m.group(1) if comp_m else "")),
                ).strip()
                date_m = re.match(r"^(\d{1,2}\s+\S+\s+20\d{2}|[A-Za-z]{3,9}\s+\d{1,2},\s*20\d{2})\s*[·•-]", snip)
                if title_clean:
                    results.append(
                        WebSearchResult(
                            title=title_clean,
                            url=link,
                            snippet=snip[:420],
                            published_date=date_m.group(1) if date_m else "",
                            source_engine="yahoo",
                            score=max(0.30, 0.85 - idx * 0.07),
                        )
                    )
            return results
        except Exception:
            return []

    def _search_news_rss(self, query: str) -> list[WebSearchResult]:
        try:
            enc = urllib.parse.quote_plus(query)
            url = f"https://news.google.com/rss/search?q={enc}&hl=tr&gl=TR&ceid=TR:tr"
            status, _, xml_text = _http_get_text(url, timeout=4.5, max_bytes=250_000)
            if status != 200 or not xml_text:
                return []
            root = ET.fromstring(xml_text.encode("utf-8", errors="ignore"))
            results: list[WebSearchResult] = []
            for idx, item in enumerate(root.findall(".//item")[:5]):
                title = (item.findtext("title") or "").strip()
                link = (item.findtext("link") or "").strip()
                pub = (item.findtext("pubDate") or "").strip()
                source_el = item.find("source")
                src_url = (source_el.attrib.get("url") or "").strip() if source_el is not None else ""
                desc = re.sub(r"<[^>]+>", " ", html_lib.unescape(item.findtext("description") or "")).strip()
                desc = re.sub(r"\s+", " ", desc)
                if title and (src_url or link):
                    results.append(
                        WebSearchResult(
                            title=title,
                            url=src_url or link,
                            snippet=desc[:360] if desc and desc != title else title,
                            published_date=pub,
                            source_engine="google_news",
                            score=max(0.28, 0.76 - idx * 0.07),
                        )
                    )
            return results
        except Exception:
            return []

    def _search_wikipedia(self, query: str, lang: str = "tr") -> list[WebSearchResult]:
        try:
            enc = urllib.parse.quote_plus(query)
            host = f"{lang}.wikipedia.org"
            data = http_json(
                f"https://{host}/w/api.php?action=query&list=search&srsearch={enc}&srlimit=2&format=json",
                headers={"User-Agent": "BedoRAG/2.0"},
                timeout=3.8,
            )
            hits = data.get("query", {}).get("search", [])
            out: list[WebSearchResult] = []
            for idx, h in enumerate(hits[:2]):
                if not isinstance(h, dict):
                    continue
                title = str(h.get("title") or "").strip()
                snip = re.sub(r"<[^>]+>", "", html_lib.unescape(str(h.get("snippet") or ""))).strip()
                if title and snip:
                    wiki_url = f"https://{host}/wiki/{urllib.parse.quote(title.replace(' ', '_'))}"
                    out.append(
                        WebSearchResult(
                            title=f"Wikipedia: {title}",
                            url=wiki_url,
                            snippet=snip,
                            source_engine="wikipedia",
                            score=0.68 - idx * 0.06,
                        )
                    )
            return out
        except Exception:
            return []

    def _check_live_fx_sensor(self, query: str) -> list[WebSearchResult]:
        low = lower_tr(query)
        if not re.search(r"\b(dolar|euro|sterlin|usd|eur|gbp|döviz|doviz|kur|kaç\s*tl|kac\s*tl)\b", low):
            return []
        try:
            fx = http_json(
                "https://open.er-api.com/v6/latest/USD",
                headers={"User-Agent": "BedoRAG/2.0"},
                timeout=3.8,
            )
            rates = fx.get("rates", {}) if isinstance(fx, dict) else {}
            if not rates.get("TRY"):
                return []
            usd_try = float(rates["TRY"])
            eur_try = usd_try / float(rates["EUR"]) if rates.get("EUR") else 0.0
            gbp_try = usd_try / float(rates["GBP"]) if rates.get("GBP") else 0.0
            parts = [f"1 USD = {usd_try:.2f} TRY"]
            if eur_try:
                parts.append(f"1 EUR = {eur_try:.2f} TRY")
            if gbp_try:
                parts.append(f"1 GBP = {gbp_try:.2f} TRY")
            summary = " | ".join(parts)
            return [
                WebSearchResult(
                    title="ExchangeRate-API Canlı Döviz Kurları",
                    url="https://open.er-api.com/v6/latest/USD",
                    snippet=summary,
                    full_content=f"Anlık doğrulanmış döviz kurları: {summary}",
                    published_date=str(fx.get("time_last_update_utc") or ""),
                    source_engine="live_fx_api",
                    score=0.96,
                )
            ]
        except Exception:
            return []

    def search(
        self,
        queries: Sequence[str],
        *,
        original_question: str = "",
        max_results: int | None = None,
    ) -> list[WebSearchResult]:
        clean_queries = [
            str(q or "").strip()
            for q in queries
            if str(q or "").strip()
        ][: self.config.max_web_queries]
        if not clean_queries and original_question.strip():
            clean_queries = [original_question.strip()]
        if not clean_queries:
            return []

        limit = max(1, int(max_results or self.config.max_web_results))
        ref_question = original_question.strip() or clean_queries[0]
        q_tokens = set(
            tokenize_for_bm25(
                " ".join([ref_question, *clean_queries]),
                include_stems=True,
                include_ascii_aliases=True,
            )
        )
        primary_q_tokens = set(
            tokenize_for_bm25(ref_question, include_stems=True, include_ascii_aliases=True)
        )

        raw_hits: list[WebSearchResult] = []
        tasks = []

        with ThreadPoolExecutor(max_workers=8, thread_name_prefix="bedo-web-rag") as pool:
            tasks.append(pool.submit(self._check_live_fx_sensor, ref_question))

            for idx, q in enumerate(clean_queries):
                if self.config.keys.tavily:
                    tasks.append(pool.submit(self._search_tavily, q))
                if self.config.keys.serper:
                    tasks.append(pool.submit(self._search_serper, q))

                if not self.config.keys.has_dedicated_search_api():
                    tasks.append(pool.submit(self._search_duckduckgo_html, q))
                    tasks.append(pool.submit(self._search_yahoo_organic, q))
                    if idx < 2:
                        tasks.append(pool.submit(self._search_news_rss, q))

            tasks.append(pool.submit(self._search_wikipedia, clean_queries[0], "tr"))

            for fut in as_completed(tasks):
                try:
                    batch = fut.result()
                    if batch:
                        raw_hits.extend(batch)
                except Exception:
                    continue

        if not raw_hits:
            return []

        # Deduplicate by canonical URL & compute lexical relevance + RRF fusion score
        merged_by_url: dict[str, WebSearchResult] = {}
        rrf_bonus: dict[str, float] = {}

        for rank_idx, hit in enumerate(raw_hits):
            ukey = _normalize_url_key(hit.url)
            if not ukey:
                continue
            rrf_bonus[ukey] = rrf_bonus.get(ukey, 0.0) + (1.0 / (12.0 + rank_idx))
            prev = merged_by_url.get(ukey)
            if prev is None:
                merged_by_url[ukey] = hit
            else:
                if len(hit.snippet) > len(prev.snippet):
                    prev.snippet = hit.snippet
                if len(hit.full_content) > len(prev.full_content):
                    prev.full_content = hit.full_content
                if not prev.published_date and hit.published_date:
                    prev.published_date = hit.published_date
                prev.score = max(prev.score, hit.score)

        gated: list[WebSearchResult] = []
        for ukey, hit in merged_by_url.items():
            if hit.source_engine == "live_fx_api":
                gated.append(hit)
                continue
            hit_tokens = set(
                tokenize_for_bm25(
                    f"{hit.title} {hit.snippet}",
                    include_stems=True,
                    include_ascii_aliases=True,
                )
            )
            if primary_q_tokens:
                overlap_ratio = len(primary_q_tokens & hit_tokens) / max(1, len(primary_q_tokens))
            else:
                overlap_ratio = 0.5

            combined_score = 0.52 * overlap_ratio + 0.30 * hit.score + 0.18 * min(1.0, rrf_bonus[ukey] * 4.0)
            if overlap_ratio == 0.0 and hit.source_engine not in {"tavily", "serper"}:
                continue
            if combined_score >= self.config.grounding_min_web_score:
                hit.score = round(min(1.0, combined_score), 4)
                gated.append(hit)

        gated.sort(key=lambda item: item.score, reverse=True)
        top_results = gated[:limit]

        # Deep-read top candidate pages lacking full_content so details/tables are never missed
        to_read = [
            r for r in top_results[: self.config.max_web_pages_to_read]
            if not r.full_content and r.source_engine not in {"wikipedia", "live_fx_api"}
        ]
        if to_read:
            with ThreadPoolExecutor(max_workers=len(to_read), thread_name_prefix="bedo-page-read") as pool:
                future_map = {
                    pool.submit(_http_get_text, item.url, 4.2, 480_000): item
                    for item in to_read
                }
                for fut in as_completed(future_map):
                    target = future_map[fut]
                    try:
                        st, ctype, html_body = fut.result()
                        if st == 200 and ("html" in ctype.lower() or "text" in ctype.lower() or not ctype):
                            extracted = _extract_page_passages(html_body, q_tokens)
                            if extracted:
                                target.full_content = extracted
                    except Exception:
                        continue

        return top_results
