'use strict';

const https = require('https');

const YOUTUBE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

function httpsGetText(url, timeoutMs = 4500) {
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
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return resolve(httpsGetText(res.headers.location, timeoutMs));
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
          // Early stop once we have enough HTML to inspect the initial videoRenderer block
          if (body.length > 1_200_000) {
            req.destroy();
          }
        });
        res.on('end', () => resolve(body));
        res.on('close', () => resolve(body));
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

function normalizeForMatch(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractBestVideoId(html, targetTitle, targetArtist) {
  if (!html) return '';
  const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  const candidates = [];

  if (match && match[1]) {
    try {
      const data = JSON.parse(match[1]);
      const sections =
        data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
      for (const section of sections) {
        const items = section?.itemSectionRenderer?.contents || [];
        for (const item of items) {
          const v = item?.videoRenderer;
          if (!v || !v.videoId) continue;
          const title =
            v.title?.runs?.map((r) => r.text).join('') ||
            v.title?.simpleText ||
            '';
          const channel =
            v.ownerText?.runs?.map((r) => r.text).join('') ||
            v.longBylineText?.runs?.map((r) => r.text).join('') ||
            '';
          candidates.push({ videoId: v.videoId, title, channel });
          if (candidates.length >= 6) break;
        }
        if (candidates.length >= 6) break;
      }
    } catch {
      // Fallback to regex below
    }
  }

  if (candidates.length === 0) {
    const idMatch = html.match(/"videoRenderer":\{"videoId":"([a-zA-Z0-9_-]{11})"/);
    return idMatch ? idMatch[1] : '';
  }

  const nt = normalizeForMatch(targetTitle);
  const na = normalizeForMatch(targetArtist);

  let best = candidates[0];
  let bestScore = -1;

  for (const c of candidates) {
    const ct = normalizeForMatch(c.title);
    const cc = normalizeForMatch(c.channel);
    let score = 0;
    if (nt && ct === nt) score += 100;
    else if (nt && (ct.includes(nt) || nt.includes(ct))) score += 60;
    else if (nt) {
      const words = nt.split(' ').filter((w) => w.length > 2);
      const hits = words.filter((w) => ct.includes(w)).length;
      if (words.length > 0) score += (hits / words.length) * 40;
    }

    if (na && cc === na) score += 50;
    else if (na && (cc.includes(na) || na.includes(cc))) score += 30;

    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }

  return bestScore >= 40 ? best.videoId : '';
}

async function fetchYouTubeHdThumbnail(title, artist) {
  const cleanTitle = String(title || '').trim();
  const cleanArtist = String(artist || '').trim();
  if (!cleanTitle) return '';

  const query = cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle;
  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  const html = await httpsGetText(searchUrl, 4500);
  const videoId = extractBestVideoId(html, cleanTitle, cleanArtist);
  if (!videoId) return '';

  const variants = [
    `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${videoId}/sddefault.jpg`,
    `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  ];

  for (const url of variants) {
    const ok = await checkImageExists(url);
    if (ok) return url;
  }
  return '';
}

module.exports = {
  fetchYouTubeHdThumbnail,
};
