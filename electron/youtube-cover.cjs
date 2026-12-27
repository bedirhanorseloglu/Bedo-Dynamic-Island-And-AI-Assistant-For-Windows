'use strict';

const https = require('https');

const YOUTUBE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const MAX_HTML_LENGTH = 3_500_000;
const YT_DATA_MARKERS = ['var ytInitialData = ', 'window["ytInitialData"] = '];
const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const NOISE_WORDS_RE = /\b(official|music|video|audio|lyric|lyrics|hd|4k|klip)\b/gi;
const ARTIST_SPLIT_RE = /\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|\bx\b)\s*/i;

function normalizeForMatch(str) {
  return String(str || '')
    .replace(/[İIı]/g, 'i')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/\p{M}+/gu, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeChannelName(str) {
  const cleaned = String(str || '')
    .replace(/\s*-\s*topic$/i, '')
    .replace(/vevo$/i, '')
    .trim();
  return normalizeForMatch(cleaned);
}

function parseDurationSeconds(lengthText) {
  const text = String(lengthText || '').trim();
  if (!text || !/^\d+(?::\d{1,2}){1,2}$/.test(text)) return 0;
  const parts = text.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function sanitizeSearchPart(str) {
  return String(str || '')
    .replace(/(^|\s)[-–—]+(?=\S)/g, '$1')
    .replace(/"/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildSearchQueries(title, artist) {
  const sanitizedTitle = sanitizeSearchPart(title);
  const sanitizedArtist = sanitizeSearchPart(artist);
  if (!sanitizedTitle) return [];

  const queries = [];
  const pushUnique = (q) => {
    const trimmed = String(q || '').trim();
    if (trimmed && !queries.includes(trimmed)) {
      queries.push(trimmed);
    }
  };

  if (sanitizedArtist) {
    pushUnique(`${sanitizedArtist} ${sanitizedTitle}`);
    pushUnique(sanitizedTitle);
  } else {
    pushUnique(sanitizedTitle);
    pushUnique(`"${sanitizedTitle}"`);
  }

  return queries.slice(0, 2);
}

function findYtInitialDataBounds(html) {
  if (!html) return null;
  for (const marker of YT_DATA_MARKERS) {
    const markerIdx = html.indexOf(marker);
    if (markerIdx === -1) continue;
    const jsonStart = markerIdx + marker.length;
    let jsonEnd = html.indexOf(';</script>', jsonStart);
    if (jsonEnd === -1) {
      jsonEnd = html.indexOf('</script>', jsonStart);
    }
    if (jsonEnd !== -1 && jsonEnd > jsonStart) {
      return { jsonStart, jsonEnd };
    }
  }
  return null;
}

function hasCompleteYtInitialData(body) {
  return findYtInitialDataBounds(body) !== null;
}

function httpsGetText(url, timeoutMs = 5000, redirectsLeft = 3) {
  return new Promise((resolve) => {
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': YOUTUBE_UA,
          'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
        },
        timeout: timeoutMs,
      },
      (res) => {
        if (
          redirectsLeft > 0 &&
          res.statusCode &&
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          const nextUrl = new URL(res.headers.location, url).toString();
          res.resume();
          return resolve(httpsGetText(nextUrl, timeoutMs, redirectsLeft - 1));
        }
        let body = '';
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve(body);
        };
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
          if (hasCompleteYtInitialData(body) || body.length >= MAX_HTML_LENGTH) {
            req.destroy();
          }
        });
        res.on('end', finish);
        res.on('close', finish);
      }
    );
    req.on('error', () => resolve(''));
    req.on('timeout', () => {
      req.destroy();
      resolve('');
    });
  });
}

function checkImageExists(url, timeoutMs = 3000) {
  return new Promise((resolve) => {
    const req = https.request(
      url,
      {
        method: 'HEAD',
        headers: { 'User-Agent': YOUTUBE_UA },
        timeout: timeoutMs,
      },
      (res) => {
        const ok =
          res.statusCode === 200 &&
          String(res.headers['content-type'] || '').startsWith('image/') &&
          Number(res.headers['content-length'] || 0) > 4096;
        res.resume();
        resolve(ok);
      }
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.end();
  });
}

function extractYoutubeCandidates(html, maxCandidates = 15) {
  const bounds = findYtInitialDataBounds(html);
  if (!bounds) return [];

  let data;
  try {
    data = JSON.parse(html.slice(bounds.jsonStart, bounds.jsonEnd).trim().replace(/;+$/, ''));
  } catch {
    return [];
  }

  const candidates = [];
  const sections =
    data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];

  for (const section of sections) {
    const items = section?.itemSectionRenderer?.contents || [];
    for (const item of items) {
      const v = item?.videoRenderer;
      if (!v || !VIDEO_ID_RE.test(String(v.videoId || ''))) continue;

      const title =
        v.title?.runs?.map((r) => r.text).join('') ||
        v.title?.simpleText ||
        '';
      const channel =
        v.ownerText?.runs?.map((r) => r.text).join('') ||
        v.longBylineText?.runs?.map((r) => r.text).join('') ||
        '';
      const lengthText =
        v.lengthText?.simpleText ||
        v.lengthText?.runs?.map((r) => r.text).join('') ||
        '';

      candidates.push({
        videoId: v.videoId,
        title,
        channel,
        durationSec: parseDurationSeconds(lengthText),
      });

      if (candidates.length >= maxCandidates) return candidates;
    }
  }

  return candidates;
}

function getArtistParts(targetArtist) {
  const full = normalizeChannelName(targetArtist);
  if (!full) return [];

  const parts = [full];
  const rawParts = String(targetArtist || '')
    .split(ARTIST_SPLIT_RE)
    .map((p) => normalizeChannelName(p))
    .filter((p) => p.length >= 3);

  for (const part of rawParts) {
    if (!parts.includes(part)) parts.push(part);
  }
  return parts;
}

function stripTitleNoise(title, artist) {
  let core = String(title || '')
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(NOISE_WORDS_RE, ' ');
  core = normalizeForMatch(core);
  if (!core) return '';

  const artistParts = getArtistParts(artist);
  for (const part of artistParts) {
    if (!part) continue;
    if (core.startsWith(`${part} `)) {
      const trimmed = core.slice(part.length + 1).trim();
      if (trimmed) core = trimmed;
    } else if (core.endsWith(` ${part}`)) {
      const trimmed = core.slice(0, -(part.length + 1)).trim();
      if (trimmed) core = trimmed;
    }
  }

  return core;
}

function scoreCandidate(candidate, targetTitle, targetArtist, targetDuration = 0) {
  if (!candidate || typeof candidate !== 'object') return null;

  const nt = normalizeForMatch(targetTitle);
  const ct = normalizeForMatch(candidate.title);
  if (!nt || !ct) return null;

  const targetTokens = nt.split(' ').filter(Boolean);
  const candTokens = ct.split(' ').filter(Boolean);
  if (targetTokens.length === 0 || candTokens.length === 0) return null;

  const targetTokenSet = new Set(targetTokens);
  const candTokenSet = new Set(candTokens);
  const targetNums = [...targetTokenSet].filter((tok) => /^\d+$/.test(tok));
  const allNumsPresent = targetNums.every((num) => candTokenSet.has(num));

  const ctCore = stripTitleNoise(candidate.title, targetArtist);
  const ntCore = stripTitleNoise(targetTitle, targetArtist);

  let titleScore = 0;
  if (ct === nt) {
    titleScore = 100;
  } else if (ctCore && (ctCore === nt || (ntCore && ctCore === ntCore)) && allNumsPresent) {
    titleScore = 92;
  } else {
    if (!allNumsPresent) return null;
    let hits = 0;
    for (const tok of targetTokenSet) {
      if (candTokenSet.has(tok)) hits += 1;
    }
    const recall = hits / targetTokenSet.size;
    const precision = hits / candTokenSet.size;
    const f1 = recall + precision > 0 ? (2 * recall * precision) / (recall + precision) : 0;
    if (recall < 0.75 || f1 < 0.72) return null;
    titleScore = Math.round(f1 * 90);
  }

  const durTarget = Number(targetDuration) || 0;
  const durCand = Number(candidate.durationSec) || 0;
  const exactDurationMatch = durTarget > 0 && durCand > 0 && Math.abs(durCand - durTarget) <= 3;

  const na = normalizeChannelName(targetArtist);
  const cc = normalizeChannelName(candidate.channel);
  let channelScore = 0;

  if (na && na !== 'youtube') {
    let artistVerified = false;
    const artistParts = getArtistParts(targetArtist).filter((p) => p.length >= 3);

    if (cc && cc === na) {
      artistVerified = true;
      channelScore = 30;
    } else if (cc && Math.min(cc.length, na.length) >= 3 && (cc.includes(na) || na.includes(cc))) {
      artistVerified = true;
      channelScore = 20;
    } else if (
      cc &&
      artistParts.some((part) => cc === part || (cc.length >= 3 && (cc.includes(part) || part.includes(cc))))
    ) {
      artistVerified = true;
      channelScore = 18;
    } else if (na.length >= 3 && ct.includes(na)) {
      artistVerified = true;
      channelScore = 15;
    }

    if (!artistVerified) {
      const allowExactFallback = ct === nt && targetTokens.length >= 4 && exactDurationMatch;
      if (!allowExactFallback) return null;
    }
  }

  let durationScore = 0;
  if (durTarget > 0 && durCand > 0) {
    const diff = Math.abs(durCand - durTarget);
    if (diff > Math.max(60, durTarget * 0.4)) {
      return null;
    }
    if (diff > Math.max(30, durTarget * 0.25)) {
      if (ct !== nt) return null;
      durationScore = -30;
    } else if (diff <= 3) {
      durationScore = 20;
    } else if (diff <= Math.max(8, durTarget * 0.05)) {
      durationScore = 10;
    }
  }

  return titleScore + channelScore + durationScore;
}

function extractBestVideoId(html, targetTitle, targetArtist, options = {}) {
  const candidates = extractYoutubeCandidates(html);
  if (candidates.length === 0) return '';

  const targetDuration = Number(options && options.duration) || 0;
  let bestVideoId = '';
  let bestScore = -Infinity;

  for (const candidate of candidates) {
    const score = scoreCandidate(candidate, targetTitle, targetArtist, targetDuration);
    if (score === null) continue;
    if (score > bestScore) {
      bestScore = score;
      bestVideoId = candidate.videoId;
    }
  }

  return bestVideoId;
}

async function fetchYouTubeHdThumbnail(title, artist, options = {}) {
  const cleanTitle = String(title || '').trim();
  const cleanArtist = String(artist || '').trim();
  if (!cleanTitle) return '';

  const getText = (options && options.httpsGetText) || httpsGetText;
  const imageExists = (options && options.checkImageExists) || checkImageExists;
  const duration = Number(options && options.duration) || 0;

  const queries = buildSearchQueries(cleanTitle, cleanArtist);
  let videoId = '';

  for (const query of queries) {
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    const html = await getText(searchUrl, 5000);
    videoId = extractBestVideoId(html, cleanTitle, cleanArtist, { duration });
    if (videoId) break;
  }

  if (!videoId) return '';

  const variants = [
    `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${videoId}/sddefault.jpg`,
    `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  ];

  for (const url of variants) {
    const ok = await imageExists(url);
    if (ok) return url;
  }
  return '';
}

module.exports = {
  normalizeForMatch,
  normalizeChannelName,
  parseDurationSeconds,
  buildSearchQueries,
  extractYoutubeCandidates,
  scoreCandidate,
  extractBestVideoId,
  fetchYouTubeHdThumbnail,
};
