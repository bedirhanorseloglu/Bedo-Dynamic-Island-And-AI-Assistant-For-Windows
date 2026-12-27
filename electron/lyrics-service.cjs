'use strict';

const https = require('https');

const DEFAULT_USER_AGENT = 'TwoCode-DynamicIsland/1.0';
const CREDIT_LINE_REGEX =
  /^(作词|作曲|编曲|制作人|混音|录音|吉他|贝斯|鼓|和声|词|曲|监制|母带|歌词|lyrics\s*by|composed\s*by|produced\s*by|written\s*by)\s*[:：]/i;
const TITLE_NOISE_BRACKETS_REGEX =
  /\((?:[^)]*\b(?:official|music\s+video|video|audio|lyric|lyrics|hd|4k|klip|explicit|remaster(?:ed)?|visualizer|mv|hq|prod\.?|feat\.?|ft\.?|featuring)\b[^)]*)\)|\[(?:[^\]]*\b(?:official|music\s+video|video|audio|lyric|lyrics|hd|4k|klip|explicit|remaster(?:ed)?|visualizer|mv|hq|prod\.?|feat\.?|ft\.?|featuring)\b[^\]]*)\]/gi;
const TITLE_NOISE_WORDS_REGEX =
  /\b(?:official|music|video|audio|lyric|lyrics|hd|4k|klip|visualizer|mv|hq|explicit)\b/gi;
const CANDIDATE_SUFFIX_REGEX =
  /\s*(?:\((?:[^)]*\b(?:explicit|clean|feat\.?|ft\.?|featuring|remaster(?:ed)?|radio\s+edit|album\s+version|single\s+version|bonus\s+track)\b[^)]*)\)|\[(?:[^\]]*\b(?:explicit|clean|feat\.?|ft\.?|featuring|remaster(?:ed)?|radio\s+edit|album\s+version|single\s+version|bonus\s+track)\b[^\]]*)\])\s*/gi;

function transliterateTurkish(value) {
  return String(value || '')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'I')
    .replace(/ğ/g, 'g')
    .replace(/Ğ/g, 'G')
    .replace(/ş/g, 's')
    .replace(/Ş/g, 'S')
    .replace(/ç/g, 'c')
    .replace(/Ç/g, 'C')
    .replace(/ö/g, 'o')
    .replace(/Ö/g, 'O')
    .replace(/ü/g, 'u')
    .replace(/Ü/g, 'U');
}

function normalizeLyricsText(value) {
  return transliterateTurkish(value)
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(?:feat(?:uring)?|ft)\.?\b.*$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function compactLyricsKey(value) {
  return normalizeLyricsText(value).replace(/\s+/g, '');
}

function splitArtistTokens(value) {
  const raw = String(value || '').trim();
  if (!raw) return [];
  const parts = raw
    .split(/\s*(?:,|&|;|\/|\bx\b|\b×\b|\bve\b|\bwith\b|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b)\s*/i)
    .map((token) => token.trim())
    .filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const part of parts) {
    const key = compactLyricsKey(part);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(part);
  }
  return out;
}

function isGenericChannelName(value) {
  const key = normalizeLyricsText(value);
  if (!key) return true;
  return /^(?:youtube|youtube music|spotify|music|official|various artists|vevo|audio|lyrics|records|entertainment|tv|netd muzik|poll production|dmc|dogan music|dogan music company|avrupa muzik|dokuzsekiz muzik|pasaj muzik|sony music|sony music turkiye|warner music|universal music|hypers|kral muzik|joyturk|powerturk|mahzen media|bostanci gosteri merkezi)$/.test(
    key
  );
}

function looksLikeTrackDashPrefix(leftPart) {
  const norm = normalizeLyricsText(leftPart);
  if (!norm) return true;
  return /^(?:track\s*\d+|bolum\s*\d+|episode\s*\d+|part\s*\d+|\d+)$/.test(norm);
}

function artistNamesMatch(a, b) {
  const normA = normalizeLyricsText(a);
  const normB = normalizeLyricsText(b);
  if (!normA || !normB) return false;
  if (normA === normB) return true;

  const compactA = normA.replace(/\s+/g, '');
  const compactB = normB.replace(/\s+/g, '');
  if (compactA === compactB) return true;
  if (compactA.length >= 3 && compactB.length >= 3) {
    if (compactA.includes(compactB) || compactB.includes(compactA)) return true;
  }
  return false;
}

function cleanRawTitle(rawTitle) {
  let title = String(rawTitle || '').normalize('NFC').trim();
  if (!title) return '';
  // Drop trailing YouTube pipe segments like "Song | Official Video" or "Song | Channel".
  title = title.replace(/\s+\|\s+.*$/, ' ');
  title = title.replace(TITLE_NOISE_BRACKETS_REGEX, ' ');
  title = title.replace(/\s*\(\s*\)\s*|\s*\[\s*\]\s*/g, ' ');
  const withoutNoiseWords = title.replace(TITLE_NOISE_WORDS_REGEX, ' ').replace(/\s+/g, ' ').trim();
  // Keep original cleaned string if noise stripping emptied the title.
  const collapsed = (withoutNoiseWords || title.replace(/\s+/g, ' ')).trim();
  return collapsed.replace(/^[-–—:\s]+|[-–—:\s]+$/g, '').trim();
}

function cleanRawArtist(rawArtist) {
  return String(rawArtist || '')
    .normalize('NFC')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\s+\b(?:Official|Music)\b$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function addUniqueArtist(target, seen, value) {
  const trimmed = String(value || '').normalize('NFC').trim();
  const key = compactLyricsKey(trimmed);
  if (!key || seen.has(key)) return;
  seen.add(key);
  target.push(trimmed);
}

function extractTrackMetadata(rawTitle, rawArtist = '', rawAlbum = '') {
  const cleanedTitle = cleanRawTitle(rawTitle);
  const cleanedArtist = cleanRawArtist(rawArtist);
  const albumName = String(rawAlbum || '').normalize('NFC').trim();

  const splitParts = cleanedTitle.split(/\s+[–—-]\s+/).map((p) => p.trim()).filter(Boolean);
  let trackName = cleanedTitle;
  let fullArtist = cleanedArtist;
  let primaryArtist = splitArtistTokens(cleanedArtist)[0] || cleanedArtist;
  let altTrackName = '';

  const allArtists = [];
  const seenArtists = new Set();

  if (splitParts.length >= 2) {
    const left = splitParts[0];
    const right = splitParts.slice(1).join(' - ').trim();
    const leftTokens = splitArtistTokens(left);
    const leftHasMultiArtist = leftTokens.length >= 2;
    const leftMatchesArtist =
      Boolean(cleanedArtist) &&
      (artistNamesMatch(left, cleanedArtist) ||
        leftTokens.some((tok) => artistNamesMatch(tok, cleanedArtist)));
    const channelMissingOrGeneric = isGenericChannelName(cleanedArtist);
    const looksLikeArtistTrackTitle =
      Boolean(left && right) && !looksLikeTrackDashPrefix(left) && left.length <= 48;

    if (
      right &&
      (leftMatchesArtist || channelMissingOrGeneric || leftHasMultiArtist || looksLikeArtistTrackTitle)
    ) {
      trackName = right;
      altTrackName = cleanedTitle;
      fullArtist = left;
      primaryArtist = leftTokens[0] || left;
      addUniqueArtist(allArtists, seenArtists, left);
      for (const tok of leftTokens) addUniqueArtist(allArtists, seenArtists, tok);
    }
  }

  addUniqueArtist(allArtists, seenArtists, cleanedArtist);
  for (const tok of splitArtistTokens(cleanedArtist)) {
    addUniqueArtist(allArtists, seenArtists, tok);
  }

  // Strip trailing standalone "(feat. X)" from trackName for cleaner exact lookup.
  const strippedTrackName = trackName
    .replace(/\s*\((?:feat\.?|ft\.?|featuring)[^)]*\)/gi, '')
    .replace(/\s*\[(?:feat\.?|ft\.?|featuring)[^\]]*\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (strippedTrackName) {
    trackName = strippedTrackName;
  }

  return {
    trackName,
    altTrackName,
    primaryArtist,
    fullArtist,
    cleanArtist: cleanedArtist,
    cleanTitle: cleanedTitle,
    allArtists,
    albumName,
  };
}

function parseLrc(lrcText, { stripCredits = false } = {}) {
  if (!lrcText || typeof lrcText !== 'string') return [];
  const lines = lrcText.split(/\r?\n/);
  const parsed = [];
  const offsetMatch = lrcText.match(/^\[offset:([+-]?\d+)\]/im);
  const offset = offsetMatch ? Number(offsetMatch[1]) / 1000 : 0;
  const timeRegex = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const line of lines) {
    const text = line.replace(/\[[^\]]*\]/g, '').trim();
    if (!text) continue;
    let match;
    timeRegex.lastIndex = 0;
    while ((match = timeRegex.exec(line)) !== null) {
      const min = parseInt(match[1], 10);
      const sec = parseInt(match[2], 10);
      const ms = match[3] ? parseInt(match[3].padEnd(3, '0'), 10) : 0;
      const time = Math.max(0, min * 60 + sec + ms / 1000 + offset);
      if ((stripCredits || time < 15) && CREDIT_LINE_REGEX.test(text)) {
        continue;
      }
      parsed.push({ time, text });
    }
  }

  return parsed
    .sort((a, b) => a.time - b.time)
    .filter((line, i, all) => i === 0 || line.time > all[i - 1].time || line.text !== all[i - 1].text);
}

function cleanCandidateTitle(value) {
  return String(value || '')
    .replace(CANDIDATE_SUFFIX_REGEX, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function computeTitleScore(candTitle, wantedTitle) {
  const normCand = normalizeLyricsText(cleanCandidateTitle(candTitle));
  const normWanted = normalizeLyricsText(cleanCandidateTitle(wantedTitle));
  if (!normCand || !normWanted) return 0;
  if (normCand === normWanted) return 1;
  if (normCand.replace(/\s+/g, '') === normWanted.replace(/\s+/g, '')) return 1;

  const wantedWords = new Set(normWanted.split(' ').filter(Boolean));
  const candWords = new Set(normCand.split(' ').filter(Boolean));
  if (wantedWords.size === 0 || candWords.size === 0) return 0;

  let overlap = 0;
  for (const word of wantedWords) {
    if (candWords.has(word)) overlap += 1;
  }
  if (overlap === 0) return 0;
  return (2 * overlap) / (wantedWords.size + candWords.size);
}

function computeArtistMatch(candArtist, expectedArtists) {
  if (!Array.isArray(expectedArtists) || expectedArtists.length === 0) return true;
  const candRaw = String(candArtist || '').trim();
  if (!candRaw) return false;
  const candTokens = splitArtistTokens(candRaw);
  const candPool = [candRaw, ...candTokens];

  for (const cand of candPool) {
    for (const exp of expectedArtists) {
      if (artistNamesMatch(cand, exp)) return true;
    }
  }

  // Fallback token overlap check when both sides have multi-word artist lists.
  const candWords = new Set(normalizeLyricsText(candRaw).split(' ').filter((w) => w.length >= 2));
  if (candWords.size === 0) return false;
  for (const exp of expectedArtists) {
    const expWords = normalizeLyricsText(exp).split(' ').filter((w) => w.length >= 2);
    if (expWords.length === 0) continue;
    const overlap = expWords.filter((w) => candWords.has(w)).length;
    if (overlap / expWords.length >= 0.5) return true;
  }
  return false;
}

function scoreDurationDiff(expectedDuration, candidateDuration) {
  const expDur = Number(expectedDuration) || 0;
  const candDur = Number(candidateDuration) || 0;
  if (expDur <= 0 || candDur <= 0) {
    return { valid: true, bonus: 0, durationDiff: null };
  }
  const diff = Math.abs(candDur - expDur);
  if (diff > 35) return { valid: false, bonus: -99, durationDiff: diff };
  if (diff <= 1.5) return { valid: true, bonus: 0.5, durationDiff: diff };
  if (diff <= 3.0) return { valid: true, bonus: 0.35, durationDiff: diff };
  if (diff <= 6.0) return { valid: true, bonus: 0.15, durationDiff: diff };
  if (diff <= 12.0) return { valid: true, bonus: 0, durationDiff: diff };
  if (diff <= 25.0) return { valid: true, bonus: -0.25, durationDiff: diff };
  return { valid: true, bonus: -0.45, durationDiff: diff };
}

function scoreLyricsCandidate(candidate, expected) {
  if (!candidate || candidate.instrumental === true || !candidate.syncedLyrics || !candidate.trackName) {
    return null;
  }
  const parsed = parseLrc(candidate.syncedLyrics);
  if (parsed.length < 2) return null;

  const titleScore = computeTitleScore(candidate.trackName, expected?.trackName || '');
  if (titleScore < 0.7) return null;

  const expectedArtists = Array.isArray(expected?.allArtists) ? expected.allArtists : [];
  if (!computeArtistMatch(candidate.artistName, expectedArtists)) return null;

  const durEval = scoreDurationDiff(expected?.duration, candidate.duration);
  if (!durEval.valid) return null;

  let score = titleScore + durEval.bonus;
  if (expected?.albumName && candidate.albumName) {
    const expAlb = normalizeLyricsText(expected.albumName);
    const candAlb = normalizeLyricsText(candidate.albumName);
    if (expAlb && candAlb && (expAlb === candAlb || expAlb.includes(candAlb) || candAlb.includes(expAlb))) {
      score += 0.15;
    }
  }
  if (parsed.length >= 6) {
    score += 0.05;
  }

  return {
    candidate,
    parsed,
    score,
    durationDiff: durEval.durationDiff,
  };
}

function compareScoredMatches(a, b) {
  if (b.score !== a.score) return b.score - a.score;
  const da = a.durationDiff === null ? Number.POSITIVE_INFINITY : a.durationDiff;
  const db = b.durationDiff === null ? Number.POSITIVE_INFINITY : b.durationDiff;
  return da - db;
}

function defaultHttpGetJson(url, { headers = {}, timeoutMs = 4500 } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    try {
      const req = https.get(
        url,
        {
          headers: {
            'User-Agent': DEFAULT_USER_AGENT,
            Accept: 'application/json',
            ...headers,
          },
          timeout: timeoutMs,
        },
        (res) => {
          const statusCode = res.statusCode || 0;
          if (statusCode < 200 || statusCode >= 300) {
            res.resume();
            return finish(null);
          }
          let body = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => {
            body += chunk;
          });
          res.on('end', () => {
            try {
              finish(JSON.parse(body));
            } catch {
              finish(null);
            }
          });
        }
      );
      req.on('error', () => finish(null));
      req.on('timeout', () => {
        req.destroy();
        finish(null);
      });
    } catch {
      finish(null);
    }
  });
}

function setBoundedMapValue(map, key, value, maxSize) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > maxSize) {
    const oldest = map.keys().next().value;
    map.delete(oldest);
  }
}

function buildSearchQueries(meta) {
  const queries = [];
  const seen = new Set();
  const push = (q) => {
    const trimmed = String(q || '').replace(/\s+/g, ' ').trim();
    const key = normalizeLyricsText(trimmed);
    if (!key || seen.has(key)) return;
    seen.add(key);
    queries.push(trimmed);
  };

  if (meta.primaryArtist && meta.trackName) push(`${meta.primaryArtist} ${meta.trackName}`);
  if (meta.fullArtist && meta.fullArtist !== meta.primaryArtist && meta.trackName) {
    push(`${meta.fullArtist} ${meta.trackName}`);
  }
  if (meta.cleanArtist && meta.cleanArtist !== meta.primaryArtist && meta.cleanArtist !== meta.fullArtist && meta.trackName) {
    push(`${meta.cleanArtist} ${meta.trackName}`);
  }
  if (meta.trackName && meta.trackName.length >= 3) {
    push(meta.trackName);
  }
  return queries;
}

function scoreGenericTrackCandidate({ trackName, artistName, duration }, expected, maxDurationDiff = 20) {
  if (!trackName) return null;
  const titleScore = computeTitleScore(trackName, expected.trackName);
  if (titleScore < 0.7) return null;
  if (!computeArtistMatch(artistName, expected.allArtists)) return null;
  const expDur = Number(expected.duration) || 0;
  const candDur = Number(duration) || 0;
  let durationDiff = null;
  let durBonus = 0;
  if (expDur > 0 && candDur > 0) {
    durationDiff = Math.abs(candDur - expDur);
    if (durationDiff > maxDurationDiff) return null;
    if (durationDiff <= 2) durBonus = 0.45;
    else if (durationDiff <= 5) durBonus = 0.25;
    else if (durationDiff <= 10) durBonus = 0.1;
    else durBonus = -0.15;
  }
  return { score: titleScore + durBonus, durationDiff };
}

function createLyricsService({ httpGetJson = defaultHttpGetJson, cacheLimit = 60 } = {}) {
  const cache = new Map();

  async function tryLrclibGet(trackName, artistName, { albumName = '', duration = 0, expectedDuration = 0 } = {}) {
    if (!trackName) return [];
    const params = new URLSearchParams();
    params.set('track_name', trackName);
    params.set('artist_name', artistName || '');
    if (albumName) params.set('album_name', albumName);
    const targetDur = Number(duration) || 0;
    if (targetDur > 0) params.set('duration', String(Math.round(targetDur)));
    const url = `https://lrclib.net/api/get?${params.toString()}`;
    const data = await httpGetJson(url, { timeoutMs: 4000 });
    if (!data || data.instrumental === true || !data.syncedLyrics) return [];
    const durCheck = scoreDurationDiff(expectedDuration || duration, data.duration);
    if (!durCheck.valid) return [];
    const parsed = parseLrc(data.syncedLyrics);
    return parsed.length >= 2 ? parsed : [];
  }

  async function tryLrclibSearch(meta, duration) {
    const queries = buildSearchQueries(meta);
    const expected = {
      trackName: meta.trackName,
      allArtists: meta.allArtists,
      albumName: meta.albumName,
      duration,
    };

    for (const q of queries) {
      const url = `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`;
      const arr = await httpGetJson(url, { timeoutMs: 4500 });
      if (!Array.isArray(arr) || arr.length === 0) continue;
      const scored = arr
        .map((item) => scoreLyricsCandidate(item, expected))
        .filter(Boolean)
        .sort(compareScoredMatches);
      if (scored.length > 0) {
        return scored[0].parsed;
      }
    }
    return [];
  }

  async function tryDeezerCanonicalRetry(meta, duration) {
    const query = [meta.primaryArtist, meta.trackName].filter(Boolean).join(' ').trim();
    if (!query) return [];
    const url = `https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=5`;
    const payload = await httpGetJson(url, { timeoutMs: 4500 });
    const list = payload && Array.isArray(payload.data) ? payload.data : [];
    if (list.length === 0) return [];

    const ranked = list
      .map((item) => {
        const artistName = item?.artist?.name || '';
        const trackName = item?.title || '';
        const itemDuration = Number(item?.duration) || 0;
        const evalRes = scoreGenericTrackCandidate(
          { trackName, artistName, duration: itemDuration },
          { trackName: meta.trackName, allArtists: meta.allArtists, duration },
          20
        );
        if (!evalRes) return null;
        return {
          title: trackName,
          artist: artistName,
          album: item?.album?.title || '',
          duration: itemDuration,
          ...evalRes,
        };
      })
      .filter(Boolean)
      .sort(compareScoredMatches);

    if (ranked.length === 0) return [];
    const best = ranked[0];
    const canonicalDuration = duration > 0 ? duration : best.duration;

    const getRes = await tryLrclibGet(best.title, best.artist, {
      albumName: best.album,
      duration: canonicalDuration,
      expectedDuration: duration > 0 ? duration : best.duration,
    });
    if (getRes.length >= 2) return getRes;

    const canonicalMeta = extractTrackMetadata(best.title, best.artist, best.album);
    return tryLrclibSearch(canonicalMeta, duration > 0 ? duration : best.duration);
  }

  async function tryNetEaseFallback(meta, duration) {
    const query = [meta.primaryArtist, meta.trackName].filter(Boolean).join(' ').trim();
    if (!query) return [];
    const headers = {
      'User-Agent': 'Mozilla/5.0',
      Referer: 'https://music.163.com/',
    };
    const searchUrl = `https://music.163.com/api/search/get?s=${encodeURIComponent(query)}&type=1&limit=5`;
    const searchRes = await httpGetJson(searchUrl, { headers, timeoutMs: 4500 });
    const songs = searchRes && searchRes.result && Array.isArray(searchRes.result.songs)
      ? searchRes.result.songs
      : [];
    if (songs.length === 0) return [];

    const ranked = songs
      .map((song) => {
        const artistName = Array.isArray(song?.artists)
          ? song.artists.map((a) => a?.name).filter(Boolean).join(', ')
          : '';
        const durSec = Number(song?.duration) > 0 ? Number(song.duration) / 1000 : 0;
        const evalRes = scoreGenericTrackCandidate(
          { trackName: song?.name || '', artistName, duration: durSec },
          { trackName: meta.trackName, allArtists: meta.allArtists, duration },
          25
        );
        if (!evalRes || !song?.id) return null;
        return { id: song.id, ...evalRes };
      })
      .filter(Boolean)
      .sort(compareScoredMatches);

    if (ranked.length === 0) return [];
    const best = ranked[0];
    const lyricUrl = `https://music.163.com/api/song/lyric?id=${encodeURIComponent(best.id)}&lv=1&tv=-1`;
    const lyricRes = await httpGetJson(lyricUrl, { headers, timeoutMs: 4500 });
    const rawLrc = lyricRes && lyricRes.lrc && typeof lyricRes.lrc.lyric === 'string'
      ? lyricRes.lrc.lyric
      : '';
    if (!rawLrc) return [];
    const parsed = parseLrc(rawLrc, { stripCredits: true });
    return parsed.length >= 3 ? parsed : [];
  }

  async function fetchSyncedLyrics({ title, artist = '', album = '', duration = 0 } = {}) {
    if (!title) return [];
    const durSec = Number(duration) > 0 ? Number(duration) : 0;
    const meta = extractTrackMetadata(title, artist, album);
    if (!meta.trackName) return [];

    const cacheKey = `${compactLyricsKey(artist)}__${compactLyricsKey(title)}__${Math.round(durSec)}`;
    if (cache.has(cacheKey)) {
      return cache.get(cacheKey);
    }

    // 1. Direct LRCLIB /api/get
    let result = await tryLrclibGet(meta.trackName, meta.primaryArtist, {
      albumName: meta.albumName,
      duration: durSec,
      expectedDuration: durSec,
    });
    if (result.length === 0 && meta.fullArtist && meta.fullArtist !== meta.primaryArtist) {
      result = await tryLrclibGet(meta.trackName, meta.fullArtist, {
        albumName: meta.albumName,
        duration: durSec,
        expectedDuration: durSec,
      });
    }

    // 2. Scored LRCLIB /api/search
    if (result.length === 0) {
      result = await tryLrclibSearch(meta, durSec);
    }

    // 3. Deezer canonical metadata resolution -> LRCLIB retry
    if (result.length === 0) {
      result = await tryDeezerCanonicalRetry(meta, durSec);
    }

    // 4. NetEase Cloud Music fallback
    if (result.length === 0) {
      result = await tryNetEaseFallback(meta, durSec);
    }

    if (result.length > 0 || durSec > 0) {
      setBoundedMapValue(cache, cacheKey, result, cacheLimit);
    }
    return result;
  }

  return { fetchSyncedLyrics };
}

module.exports = {
  normalizeLyricsText,
  compactLyricsKey,
  splitArtistTokens,
  extractTrackMetadata,
  parseLrc,
  scoreLyricsCandidate,
  createLyricsService,
};
