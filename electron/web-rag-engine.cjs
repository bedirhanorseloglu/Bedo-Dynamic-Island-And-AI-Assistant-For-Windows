'use strict';

const http = require('http');
const https = require('https');
const path = require('path');
const { normalizeLanguage } = require('./i18n.cjs');

function createWebRagEngine({
  getLanguage = () => 'Turkish',
  fetchLiveFxAndCryptoIpv4,
  fetchLiveWeatherIpv4,
  httpsGetJsonIpv4,
} = {}) {
  // ======================= UNIVERSAL AGENTIC WEB RAG =======================
  // Zero domain-specific rules:
  // 1) Multi-provider LLM Query Planner (coreference, typo repair, multi-query TR+EN decomposition)
  // 2) Parallel Organic Web Search (Yahoo Web + Google News RSS + Wikipedia + live FX/Weather sensors)
  // 3) RRF + lexical + recency ranking + automatic 2nd-hop gap fill
  // 4) Deep Page Reader (JSON-LD structured schema + meta + table-aware BM25 passages + Jina SPA fallback)

  function httpsRequestTextIpv4(
    urlStr,
    { method = 'GET', headers = {}, body = null, timeoutMs = 4500, maxBytes = 600000, redirects = 4, cookies = '' } = {}
  ) {
    return new Promise((resolve) => {
      let parsed;
      try { parsed = new URL(urlStr); } catch { resolve({ ok: false, status: 0, text: '' }); return; }
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        resolve({ ok: false, status: 0, text: '' });
        return;
      }
      const transport = parsed.protocol === 'https:' ? https : http;
      let done = false;
      const finish = (v) => { if (!done) { done = true; resolve(v); } };
      const req = transport.request(
        {
          hostname: parsed.hostname,
          port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
          path: parsed.pathname + parsed.search,
          method,
          family: 4,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7',
            'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
            'Accept-Encoding': 'identity',
            ...(cookies ? { Cookie: cookies } : {}),
            ...headers,
          },
          timeout: timeoutMs,
        },
        (res) => {
          const status = res.statusCode || 0;
          const setCookie = (res.headers['set-cookie'] || []).map((c) => String(c).split(';')[0]).filter(Boolean).join('; ');
          const mergedCookies = [cookies, setCookie].filter(Boolean).join('; ');
          if ([301, 302, 303, 307, 308].includes(status) && res.headers.location && redirects > 0) {
            res.resume();
            let nextUrl = '';
            try { nextUrl = new URL(res.headers.location, urlStr).toString(); } catch {}
            if (!nextUrl) { finish({ ok: false, status, text: '' }); return; }
            httpsRequestTextIpv4(nextUrl, {
              method: 'GET',
              headers,
              timeoutMs,
              maxBytes,
              redirects: redirects - 1,
              cookies: mergedCookies,
            }).then(finish);
            return;
          }
          const ctype = String(res.headers['content-type'] || '');
          const chunks = [];
          let size = 0;
          res.on('data', (c) => {
            size += c.length;
            if (size <= maxBytes) chunks.push(c);
            else res.destroy();
          });
          const end = () =>
            finish({
              ok: status >= 200 && status < 300,
              status,
              ctype,
              url: urlStr,
              text: Buffer.concat(chunks).toString('utf8'),
            });
          res.on('end', end);
          res.on('close', end);
          res.on('error', end);
        }
      );
      req.on('timeout', () => { req.destroy(); finish({ ok: false, status: 0, text: '' }); });
      req.on('error', () => finish({ ok: false, status: 0, text: '' }));
      if (body) req.write(body);
      req.end();
    });
  }

  const _NAMED_ENTITIES = {
    nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", mdash: '—', ndash: '–', rsquo: "'", lsquo: "'",
    rdquo: '"', ldquo: '"', bull: '•', middot: '·', hellip: '…', tl: '₺', euro: '€', copy: '©',
    Ccedil: 'Ç', ccedil: 'ç', Ouml: 'Ö', ouml: 'ö', Uuml: 'Ü', uuml: 'ü', Idot: 'İ', inodot: 'ı',
    Gbreve: 'Ğ', gbreve: 'ğ', Scedil: 'Ş', scedil: 'ş',
  };

  function _decodeEntities(s) {
    return String(s || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&#(\d+);/g, (_, n) => {
        const code = Number(n);
        return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
      })
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => {
        const code = parseInt(n, 16);
        return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
      })
      .replace(/&([a-zA-Z]+);/g, (full, name) => (_NAMED_ENTITIES[name] !== undefined ? _NAMED_ENTITIES[name] : full));
  }

  function _parseRssItems(xml, limit = 8) {
    const out = [];
    const re = /<item>([\s\S]*?)<\/item>/gi;
    let m;
    while ((m = re.exec(xml)) && out.length < limit) {
      const b = m[1];
      const pick = (tag) =>
        _decodeEntities((new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(b) || [])[1] || '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
      const title = pick('title');
      const link = pick('link');
      if (!title || !link) continue;
      out.push({
        title,
        link,
        snippet: pick('description').slice(0, 340),
        date: pick('pubDate'),
      });
    }
    return out;
  }

  // Organic web search via tr.search.yahoo.com (serves both TR & global EN results without EU/GDPR consent wall)
  async function _searchYahooWeb(q) {
    const r = await httpsRequestTextIpv4(`https://tr.search.yahoo.com/search?p=${encodeURIComponent(q)}&ei=UTF-8`, { timeoutMs: 4200, maxBytes: 450000 });
    if (!r.ok || !r.text) return [];
    // Abort immediately if any bot/challenge screen is detected (never bypass)
    if (/verify you are human|recaptcha|cf-turnstile/i.test(r.text) && !r.text.includes('compText')) return [];

    const out = [];
    const blocks = r.text.split(/<div[^>]+class="[^"]*\balgo\b[^"]*"[^>]*>/i).slice(1);
    for (let idx = 0; idx < blocks.length && out.length < 8; idx += 1) {
      const b = blocks[idx];
      const h3 = /<h3[^>]*>([\s\S]*?)<\/h3>/i.exec(b);
      if (!h3) continue;
      const hrefM = /href="([^"]+)"/i.exec(h3[1]) || /href="([^"]+)"/i.exec(b);
      let link = hrefM ? _decodeEntities(hrefM[1]) : '';
      const ru = /\/RU=([^/]+)\//i.exec(link);
      if (ru) {
        try { link = decodeURIComponent(ru[1]); } catch {}
      }
      if (!/^https?:\/\//i.test(link) || /yahoo\.com\/|bing\.com\/aclick|gemini\.yahoo/i.test(link)) continue;

      const title = _decodeEntities(
        h3[1]
          .replace(/<span[^>]*class="[^"]*(?:d-ib|fc-obsidian|fz-ms|va-bot)[^"]*"[^>]*>[\s\S]*?<\/span>/gi, ' ')
          .replace(/<[^>]+>/g, ' ')
      ).replace(/\s+/g, ' ').trim();

      const compM = /<div[^>]+class="[^"]*\bcompText\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(b);
      const snippet = _decodeEntities((compM ? compM[1] : '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
      if (!title) continue;

      // Extract leading date hint like "18 Kas 2026 · " or "Nov 18, 2026 · "
      const dateM = /^([0-9]{1,2}\s+[A-Za-zÇĞİÖŞÜçğıöşü]{3,10}\s+20\d{2}|[A-Za-z]{3,9}\s+[0-9]{1,2},\s*20\d{2})\s*[·•-]/u.exec(snippet);
      out.push({
        title,
        link,
        snippet: snippet.slice(0, 420),
        date: dateM ? dateM[1] : '',
        rank: out.length,
        source: 'web',
      });
    }
    return out;
  }

  async function _searchNewsRss(q, isTr) {
    const hl = isTr ? 'hl=tr&gl=TR&ceid=TR:tr' : 'hl=en-US&gl=US&ceid=US:en';
    const r = await httpsRequestTextIpv4(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&${hl}`, { timeoutMs: 3500 });
    if (!r.ok) return [];
    const rawItems = r.text.split(/<item>/i).slice(1);
    return _parseRssItems(r.text, 6).map((x, i) => {
      const src = /<source[^>]*url="([^"]+)"[^>]*>([\s\S]*?)<\/source>/i.exec(rawItems[i] || '');
      return {
        ...x,
        link: src ? src[1] : x.link,
        newsLink: x.link,
        publisher: src ? _decodeEntities(src[2]).trim() : '',
        rank: i,
        source: 'news',
      };
    });
  }

  async function _searchWikipedia(q, isTr) {
    const host = isTr ? 'tr.wikipedia.org' : 'en.wikipedia.org';
    const r = await httpsGetJsonIpv4(
      `https://${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=2&format=json`,
      { 'User-Agent': 'BedoDesktopAssistant/1.0' },
      2800
    );
    const hits = r.ok ? r.json?.query?.search || [] : [];
    return hits.map((h, i) => ({
      title: `Wikipedia: ${h.title}`,
      link: `https://${host}/wiki/${encodeURIComponent(String(h.title).replace(/ /g, '_'))}`,
      snippet: _decodeEntities(String(h.snippet || '').replace(/<[^>]+>/g, '')),
      rank: i,
      source: 'wiki',
    }));
  }

  function _extractStructuredHtmlFacts(html) {
    const facts = [];
    // 1. Meta description / og:description
    const ogDesc =
      /<meta[^>]+(?:property="og:description"|name="description")[^>]+content="([^"]{25,500})"/i.exec(html) ||
      /<meta[^>]+content="([^"]{25,500})"[^>]+(?:property="og:description"|name="description")/i.exec(html);
    if (ogDesc) {
      facts.push(_decodeEntities(ogDesc[1]).replace(/\s+/g, ' ').trim());
    }
    // 2. Schema.org JSON-LD (prices, offers, dates, headlines, FAQs)
    const ldRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    let m;
    let count = 0;
    const walkLd = (node) => {
      if (!node || count >= 8) return;
      if (Array.isArray(node)) { node.forEach(walkLd); return; }
      if (typeof node !== 'object') return;
      const type = String(node['@type'] || '');
      const parts = [];
      if (node.name || node.headline) parts.push(String(node.name || node.headline).slice(0, 140));
      if (node.datePublished) parts.push(`date=${String(node.datePublished).slice(0, 10)}`);
      if (node.price !== undefined || node.lowPrice !== undefined) {
        const p = node.price ?? node.lowPrice;
        const hi = node.highPrice ? `–${node.highPrice}` : '';
        const cur = node.priceCurrency || '';
        parts.push(`price=${p}${hi} ${cur}`.trim());
      }
      if (type === 'Question' && node.name && node.acceptedAnswer?.text) {
        parts.push(`Q: ${node.name} -> A: ${_decodeEntities(String(node.acceptedAnswer.text).replace(/<[^>]+>/g, ' ')).slice(0, 220)}`);
      }
      if (parts.length >= 2 || (parts.length === 1 && /price=|Q:/.test(parts[0]))) {
        facts.push(parts.join(' | '));
        count += 1;
      }
      if (node.offers) walkLd(node.offers);
      if (node.mainEntity) walkLd(node.mainEntity);
      if (node['@graph']) walkLd(node['@graph']);
    };
    while ((m = ldRe.exec(html)) && count < 8) {
      try { walkLd(JSON.parse(m[1].trim())); } catch {}
    }
    return [...new Set(facts)].slice(0, 5).join('\n');
  }

  function _htmlToText(html) {
    return _decodeEntities(
      String(html || '')
        .replace(/<(script|style|noscript|svg|nav|footer|form|iframe)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<\/t[dh]>/gi, ' | ')
        .replace(/<(br|p|div|li|tr|h[1-6]|section|article)[^>]*>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
    )
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s*\|\s*/g, '\n')
      .replace(/\n\s*\n+/g, '\n')
      .trim();
  }

  const _STOP = new Set([
    'için', 'icin', 'en', 'kaç', 'kac', 'ne', 'neler', 'nedir', 'mi', 'mı', 'mu', 'mü', 'bir', 've', 'ile', 'bu', 'şu', 'da', 'de',
    'ki', 'gibi', 'hangi', 'nasıl', 'bana', 'olan', 'olarak', 'daha', 'çok', 'var', 'yok',
    'the', 'what', 'is', 'are', 'of', 'and', 'for', 'to', 'in', 'on', 'a', 'an', 'with', 'from', 'how', 'much',
  ]);

  function _terms(q) {
    return [
      ...new Set(
        String(q || '')
          .toLocaleLowerCase('tr-TR')
          .replace(/[^\p{L}\p{N}\s.-]/gu, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 2 && !_STOP.has(w))
          .map((w) => (w.length > 6 && !/\d/.test(w) ? w.slice(0, 6) : w))
      ),
    ];
  }

  function _scoreText(text, terms) {
    const low = String(text || '').toLocaleLowerCase('tr-TR');
    let s = 0;
    for (const t of terms) if (low.includes(t)) s += 1;
    if (/\d/.test(low)) s += 0.35;
    if (/(₺|\btl\b|\busd\b|\beur\b|\$|€)/i.test(low)) s += 0.25;
    return s;
  }

  function _bestPassages(text, terms, maxChars = 1200) {
    const paras = String(text || '')
      .split(/\n+/)
      .map((p) => p.trim())
      .filter((p) => p.length >= 18 && p.length <= 1400);
    const ranked = paras
      .map((p, i) => ({ p, i, s: _scoreText(p, terms) }))
      .filter((x) => x.s >= 1)
      .sort((a, b) => b.s - a.s)
      .slice(0, 5)
      .sort((a, b) => a.i - b.i);
    let out = '';
    for (const r of ranked) {
      if (out.length + r.p.length > maxChars) break;
      out += `${r.p}\n`;
    }
    return out.trim();
  }

  async function _readPageUniversal(urlStr, allTerms) {
    const r = await httpsRequestTextIpv4(urlStr, { timeoutMs: 3400, maxBytes: 650000 });
    let structured = '';
    let bodyPassages = '';
    if (r.ok && /text\/html|text\/plain|application\/xhtml/i.test(r.ctype || '')) {
      if (!/verify you are human|cf-turnstile|olağan dışı trafik/i.test(r.text.slice(0, 4000))) {
        structured = _extractStructuredHtmlFacts(r.text);
        const plain = _htmlToText(r.text);
        bodyPassages = _bestPassages(plain, allTerms, 1000);
        if (plain.length >= 220 || structured.length >= 80) {
          return [structured, bodyPassages].filter(Boolean).join('\n').trim();
        }
      }
    }
    // Fallback for JS-rendered docs/blogs when direct HTML was empty (skip if site returned 401/403/429)
    if (r.status !== 401 && r.status !== 403 && r.status !== 429) {
      const jr = await httpsRequestTextIpv4(`https://r.jina.ai/${urlStr}`, { timeoutMs: 3500, maxBytes: 280000 });
      if (jr.ok && jr.text && !/AuthenticationRequiredError|AbuseAlleviationError|<title>403/i.test(jr.text.slice(0, 600))) {
        const mdPassages = _bestPassages(jr.text, allTerms, 1000);
        if (mdPassages) return [structured, mdPassages].filter(Boolean).join('\n').trim();
      }
    }
    return [structured, bodyPassages].filter(Boolean).join('\n').trim();
  }

  const _TR_MONTH_MAP = {
    ocak: 0, şubat: 1, subat: 1, mart: 2, nisan: 3, mayıs: 4, mayis: 4, haziran: 5,
    temmuz: 6, ağustos: 7, agustos: 7, eylül: 8, eylul: 8, ekim: 9, kasım: 10, kasim: 10, aralık: 11, aralik: 11,
    oca: 0, şub: 1, sub: 1, mar: 2, nis: 3, may: 4, haz: 5, tem: 6, ağu: 7, agu: 7, eyl: 8, eki: 9, kas: 10, ara: 11,
  };

  function _parseFlexibleDateMs(dateStr) {
    if (!dateStr) return NaN;
    const direct = Date.parse(dateStr);
    if (Number.isFinite(direct)) return direct;
    const m = /(\d{1,2})\s+([A-Za-zÇĞİÖŞÜçğıöşü]+)\s+(20\d{2})/u.exec(dateStr);
    if (m) {
      const mon = _TR_MONTH_MAP[m[2].toLocaleLowerCase('tr-TR')];
      if (mon !== undefined) return Date.UTC(Number(m[3]), mon, Number(m[1]));
    }
    return NaN;
  }

  function _extractDomainLabel(urlStr) {
    try {
      return new URL(urlStr).hostname.replace(/^www\./i, '');
    } catch {
      return '';
    }
  }

  async function _runSearchBatch(queries, isTr) {
    const tasks = [];
    queries.slice(0, 4).forEach((q, idx) => {
      const cleanQ = String(q || '').trim();
      if (!cleanQ) return;
      const looksEn = /^[\x00-\x7F]+$/.test(cleanQ) && /\b(the|latest|release|price|schedule|vs|how|what|when|who)\b/i.test(cleanQ);
      const useTr = looksEn ? false : isTr;
      tasks.push(_searchYahooWeb(cleanQ).then((arr) => arr.map((x) => ({ ...x, qIdx: idx }))));
      if (idx < 3) tasks.push(_searchNewsRss(cleanQ, useTr).then((arr) => arr.map((x) => ({ ...x, qIdx: idx }))));
    });
    if (queries[0]) {
      tasks.push(_searchWikipedia(queries[0], isTr).then((arr) => arr.map((x) => ({ ...x, qIdx: 0 }))));
    }
    const batches = await Promise.all(tasks);
    return batches.flat();
  }

  function _rankSearchCandidates(rawItems, perQueryTerms) {
    const byKey = new Map();
    for (const h of rawItems) {
      const k = String(h.newsLink || h.link || '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();
      if (!k) continue;
      const prev = byKey.get(k);
      const rrf = 1 / (8 + (h.rank || 0));
      if (prev) {
        prev.rrf += rrf;
        prev.qIdxs.add(h.qIdx ?? 0);
        if ((h.snippet || '').length > (prev.snippet || '').length) prev.snippet = h.snippet;
        if (!prev.date && h.date) prev.date = h.date;
        if (prev.source === 'news' && h.source === 'web') {
          prev.source = 'web';
          prev.link = h.link;
        }
      } else {
        byKey.set(k, { ...h, rrf, qIdxs: new Set([h.qIdx ?? 0]) });
      }
    }

    const scored = [];
    for (const h of byKey.values()) {
      const text = `${h.title} ${h.snippet}`.toLocaleLowerCase('tr-TR');
      let rel = 0;
      let bestQIdx = [...h.qIdxs][0] ?? 0;
      perQueryTerms.forEach((terms, idx) => {
        if (!terms.length) return;
        const matched = terms.filter((t) => text.includes(t)).length;
        const ratio = matched / terms.length;
        if (ratio > rel) {
          rel = ratio;
          bestQIdx = idx;
        }
      });
      const ts = _parseFlexibleDateMs(h.date);
      const ageDays = Number.isFinite(ts) ? (Date.now() - ts) / 86400000 : NaN;
      const recency = Number.isFinite(ageDays) ? (ageDays > 450 ? -0.3 : ageDays > 120 ? -0.06 : 0.16) : 0;
      const srcBonus = h.source === 'web' ? 0.24 : h.source === 'wiki' ? -0.1 : 0.02;
      const isTeaserOnlyNews =
        h.source === 'news' &&
        /\?/.test(h.title || '') &&
        (h.snippet || '').length <= (h.title || '').length + 35;
      const score = rel + h.rrf + recency + srcBonus + (isTeaserOnlyNews ? -0.3 : 0);
      scored.push({ ...h, rel, score, bestQIdx });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored;
  }

  function _diversifyAcrossQueries(ranked, queryCount, maxTotal = 12) {
    const valid = ranked.filter((h) => h.rel >= 0.32 && h.score >= 0.36);
    if (queryCount <= 1) return valid.slice(0, maxTotal);
    const picked = [];
    const seen = new Set();
    const buckets = Array.from({ length: queryCount }, (_, qi) =>
      valid.filter((h) => h.qIdxs?.has(qi) || h.bestQIdx === qi)
    );
    for (let round = 0; round < 3; round += 1) {
      for (let qi = 0; qi < queryCount; qi += 1) {
        const cand = buckets[qi].find((h) => !seen.has(h.link));
        if (cand && picked.length < maxTotal) {
          seen.add(cand.link);
          picked.push(cand);
        }
      }
    }
    for (const h of valid) {
      if (picked.length >= maxTotal) break;
      if (!seen.has(h.link)) {
        seen.add(h.link);
        picked.push(h);
      }
    }
    return picked;
  }

  // ======================= UNIVERSAL AGENT TOOLS =======================
  // Pure, domain-agnostic tools exposed to Gemini / Claude / OpenAI via native Function Calling.

  const GEMINI_AGENT_FUNCTION_DECLARATIONS = [
    {
      name: 'web_search',
      description:
        'Searches the live web and news index for up-to-date facts, schedules, prices, exchange rates, software/model releases, events, or any verifiable information. Pass 1 to 4 concise, targeted search queries.',
      parameters: {
        type: 'OBJECT',
        properties: {
          queries: {
            type: 'ARRAY',
            items: { type: 'STRING' },
            description: '1 to 4 focused search engine queries (include current year or English query when helpful).',
          },
        },
        required: ['queries'],
      },
    },
    {
      name: 'read_webpage',
      description:
        'Opens and extracts full text, tables, and structured metadata from 1 to 4 specific webpage URLs returned by web_search when snippets alone do not contain the complete details.',
      parameters: {
        type: 'OBJECT',
        properties: {
          urls: {
            type: 'ARRAY',
            items: { type: 'STRING' },
            description: '1 to 4 http/https URLs to read in full.',
          },
          focus: {
            type: 'STRING',
            description: 'Keywords describing the exact information to extract from the pages.',
          },
        },
        required: ['urls'],
      },
    },
    {
      name: 'local_rag_search',
      description:
        'Searches the user\'s local computer documents (PDF, DOCX, Markdown, TXT, CSV, JSON, code on Desktop/Documents/Downloads or a specific path) using Hybrid Dense Vector + BM25 search and Cross-Encoder reranking. Call this whenever the user asks about their local files, notes, reports, or personal project documents.',
      parameters: {
        type: 'OBJECT',
        properties: {
          query: {
            type: 'STRING',
            description: 'Focused search question or keywords to match in local documents.',
          },
          scope: {
            type: 'STRING',
            description: 'Optional scope: "all" (default), "desktop", "documents", "downloads", or file/folder path.',
          },
        },
        required: ['query'],
      },
    },
  ];

  async function _executeAgentWebSearch(args, onProgress) {
    const isTr = normalizeLanguage(getLanguage()) === 'tr';
    const queries = (Array.isArray(args?.queries) ? args.queries : [args?.query])
      .map((x) => String(x || '').trim())
      .filter(Boolean)
      .slice(0, 4);
    if (!queries.length) return { results: [] };

    if (typeof onProgress === 'function') {
      try { onProgress({ phase: 'searching', queries: queries.slice(0, 3) }); } catch {}
    }

    const joined = queries.join(' ');
    const [fxBlock, weatherBlock, rawHits] = await Promise.all([
      fetchLiveFxAndCryptoIpv4(joined),
      fetchLiveWeatherIpv4(joined),
      _runSearchBatch(queries, isTr),
    ]);

    const perQueryTerms = queries.map((q) => _terms(q)).filter((t) => t.length);
    const ranked = _rankSearchCandidates(rawHits, perQueryTerms.length ? perQueryTerms : [_terms(joined)]);
    const top = _diversifyAcrossQueries(ranked, queries.length, 12);
    const domains = [...new Set(top.map((h) => _extractDomainLabel(h.link)).filter(Boolean))].slice(0, 5);

    if (typeof onProgress === 'function' && domains.length) {
      try { onProgress({ phase: 'searching', queries: queries.slice(0, 2), domains, totalSources: top.length }); } catch {}
    }

    if (process.env.BEDO_DEBUG_LLM) {
      console.log(`[tool:web_search] queries=${JSON.stringify(queries)} hits=${rawHits.length} top=${top.length}`);
    }

    return {
      today: new Date().toISOString().slice(0, 10),
      ...(fxBlock ? { liveExchangeAndCrypto: fxBlock.trim() } : {}),
      ...(weatherBlock ? { liveWeather: weatherBlock.trim() } : {}),
      results: top.map((h) => ({
        title: h.title,
        url: h.link,
        ...(h.date ? { date: h.date } : {}),
        type: h.source,
        snippet: h.snippet,
      })),
    };
  }

  async function _executeAgentReadWebpage(args, onProgress) {
    const urls = (Array.isArray(args?.urls) ? args.urls : [args?.url])
      .map((u) => String(u || '').trim())
      .filter((u) => /^https?:\/\//i.test(u))
      .slice(0, 4);
    if (!urls.length) return { pages: [] };

    const domains = [...new Set(urls.map(_extractDomainLabel).filter(Boolean))];
    const focusTerms = _terms(`${args?.focus || ''} ${urls.join(' ')}`);
    let readDone = 0;

    if (typeof onProgress === 'function') {
      try { onProgress({ phase: 'reading', domains, readCount: 0, readableTotal: urls.length, totalSources: urls.length }); } catch {}
    }

    const pages = [];
    await Promise.race([
      Promise.all(
        urls.map(async (u) => {
          const content = await _readPageUniversal(u, focusTerms);
          readDone += 1;
          if (typeof onProgress === 'function') {
            try { onProgress({ phase: 'reading', domains, readCount: readDone, readableTotal: urls.length, totalSources: urls.length }); } catch {}
          }
          pages.push({
            url: u,
            content: content ? content.slice(0, 1800) : 'Sayfa içeriği statik olarak okunamadı; arama özetini veya farklı bir URL\'yi kullanın.',
          });
        })
      ),
      new Promise((r) => setTimeout(r, 3200)),
    ]);

    if (process.env.BEDO_DEBUG_LLM) {
      console.log(`[tool:read_webpage] urls=${JSON.stringify(urls)} read=${pages.length}`);
    }
    return { pages };
  }

  function sanitizeModelAnswer(text) {
    return String(text || '')
      .replace(/^\s*\[(DOĞRULANMIŞ|VERIFIED)[^\]\n]*\]\s*/i, '')
      .replace(/<\/?(web_context|search_results|sources|flight_search_links)[^>]*>/gi, '')
      .trimStart();
  }

  function _wrapDelta(onDelta) {
    if (typeof onDelta !== 'function') return null;
    return (acc) => onDelta(sanitizeModelAnswer(acc));
  }


  return {
    httpsRequestTextIpv4,
    _extractDomainLabel,
    _executeAgentWebSearch,
    _executeAgentReadWebpage,
    sanitizeModelAnswer,
    _wrapDelta,
    GEMINI_AGENT_FUNCTION_DECLARATIONS,
  };
}

module.exports = {
  createWebRagEngine,
};
