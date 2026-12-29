'use strict';

const https = require('https');

const EMPTY_MEDIA_STATE = {
  hasSession: false,
  title: '',
  artist: '',
  album: '',
  isPlaying: false,
  position: 0,
  duration: 0,
  positionUpdatedAt: 0,
  sourceApp: '',
  thumbnail: '',
  lyrics: [],
};

function getDataUrlDimensions(dataUrl, nativeImageImpl = null) {
  try {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return { width: 0, height: 0, minSide: 0 };
    }
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return { width: 0, height: 0, minSide: 0 };
    const buf = Buffer.from(dataUrl.slice(commaIdx + 1), 'base64');
    if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      const w = buf.readUInt32BE(16);
      const h = buf.readUInt32BE(20);
      if (w > 0 && h > 0) return { width: w, height: h, minSide: Math.min(w, h) };
    }
    if (!nativeImageImpl) return { width: 0, height: 0, minSide: 0 };
    const img = nativeImageImpl.createFromBuffer(buf);
    if (!img || img.isEmpty()) return { width: 0, height: 0, minSide: 0 };
    const size = img.getSize();
    const w = size.width || 0;
    const h = size.height || 0;
    return { width: w, height: h, minSide: Math.min(w, h) };
  } catch {
    return { width: 0, height: 0, minSide: 0 };
  }
}

function normalizeMatchText(str) {
  return String(str || '')
    .replace(/[İIı]/g, 'i')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/\p{M}+/gu, '')
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isCoverMetadataMatch(queryTitle, queryArtist, candTitle, candArtist) {
  const qt = normalizeMatchText(queryTitle);
  const qa = normalizeMatchText(queryArtist);
  const ct = normalizeMatchText(candTitle);
  const ca = normalizeMatchText(candArtist);
  if (!qt || !ct) return false;
  const titleMatch = ct === qt || ct.includes(qt) || qt.includes(ct);
  if (!titleMatch) return false;
  if (!qa) return true;
  if (!ca) return false;
  return ca === qa || ca.includes(qa) || qa.includes(ca);
}

function isBrowserMediaSource(sourceApp) {
  if (typeof sourceApp !== 'string' || !sourceApp.trim()) return false;
  return (
    /(?:chrome|msedge|microsoftedge|brave|opera|vivaldi|\barc\b|firefox|308046b0af4a39cb|0d797b6d|comet|zen|floorp|waterfox|librewolf|thorium|chromium|yandex)/i.test(sourceApp) &&
    !/_crx_/i.test(sourceApp)
  );
}

function createAlbumCoverFetcher({
  coverCacheMap,
  setBoundedCache,
  cacheLimit = 64,
  isKickStream = () => false,
  fetchKickStreamerCover = async () => '',
  httpsGet = https.get,
} = {}) {
  return async function fetchAlbumCover(title, artist, album, options = {}) {
    const { requireExactMatch = false } = options;
    if (!title) return '';
    if (isKickStream(title, artist, album)) {
      const kickCacheKey = `kick__${artist || ''}__${title}`.toLowerCase();
      if (coverCacheMap.has(kickCacheKey)) {
        return coverCacheMap.get(kickCacheKey);
      }
      const kickCover = await fetchKickStreamerCover(title, artist, album);
      if (kickCover) {
        setBoundedCache(coverCacheMap, kickCacheKey, kickCover, cacheLimit);
      }
      return kickCover;
    }

    const cleanTitle = (title || '')
      .replace(/\(.*?\)|\[.*?\]/g, ' ')
      .replace(/\b(official|music|video|audio|lyric|lyrics|live|performance|hd|4k|klip|akustik)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const cleanArtist = (artist || '')
      .replace(/\s*-\s*Topic$/i, '')
      .replace(/VEVO$/i, '')
      .trim();

    const cacheKey = `${requireExactMatch ? 'exact__' : ''}${cleanArtist}__${cleanTitle}`.toLowerCase();
    if (coverCacheMap.has(cacheKey)) {
      return coverCacheMap.get(cacheKey);
    }

    const queryTerms = [
      cleanArtist && cleanTitle ? `${cleanArtist} ${cleanTitle}` : cleanTitle,
      cleanTitle,
    ];

    for (const q of queryTerms) {
      if (!q) continue;
      // 1. Try iTunes Search API (very fast, high quality 600x600 cover)
      try {
        const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=1`;
        const coverUrl = await new Promise((resolve) => {
          const req = httpsGet(
            itunesUrl,
            { headers: { 'User-Agent': 'TwoCode-DynamicIsland/1.0' }, timeout: 3500 },
            (res) => {
              let body = '';
              res.on('data', (c) => (body += c));
              res.on('end', () => {
                try {
                  const parsed = JSON.parse(body);
                  const first = parsed.results && parsed.results[0];
                  if (first && first.artworkUrl100) {
                    if (
                      requireExactMatch &&
                      !isCoverMetadataMatch(cleanTitle, cleanArtist, first.trackName, first.artistName)
                    ) {
                      return resolve('');
                    }
                    return resolve(first.artworkUrl100.replace('100x100bb', '600x600bb'));
                  }
                } catch {}
                resolve('');
              });
            }
          );
          req.on('error', () => resolve(''));
          req.on('timeout', () => {
            req.destroy();
            resolve('');
          });
        });
        if (coverUrl) {
          setBoundedCache(coverCacheMap, cacheKey, coverUrl, cacheLimit);
          return coverUrl;
        }
      } catch {}

      // 2. Fallback Deezer
      try {
        const deezerUrl = `https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=1`;
        const coverUrl = await new Promise((resolve) => {
          const req = httpsGet(
            deezerUrl,
            { headers: { 'User-Agent': 'TwoCode-DynamicIsland/1.0' }, timeout: 3500 },
            (res) => {
              let body = '';
              res.on('data', (c) => (body += c));
              res.on('end', () => {
                try {
                  const parsed = JSON.parse(body);
                  const first = parsed.data && parsed.data[0];
                  const hiResCover = first && first.album && (first.album.cover_xl || first.album.cover_big);
                  if (hiResCover) {
                    if (
                      requireExactMatch &&
                      !isCoverMetadataMatch(cleanTitle, cleanArtist, first.title, first.artist && first.artist.name)
                    ) {
                      return resolve('');
                    }
                    return resolve(hiResCover);
                  }
                } catch {}
                resolve('');
              });
            }
          );
          req.on('error', () => resolve(''));
          req.on('timeout', () => {
            req.destroy();
            resolve('');
          });
        });
        if (coverUrl) {
          setBoundedCache(coverCacheMap, cacheKey, coverUrl, cacheLimit);
          return coverUrl;
        }
      } catch {}
    }

    return '';
  };
}

module.exports = {
  EMPTY_MEDIA_STATE,
  getDataUrlDimensions,
  normalizeMatchText,
  isCoverMetadataMatch,
  isBrowserMediaSource,
  createAlbumCoverFetcher,
};
