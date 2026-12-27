import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  normalizeForMatch,
  normalizeChannelName,
  parseDurationSeconds,
  buildSearchQueries,
  extractYoutubeCandidates,
  scoreCandidate,
  extractBestVideoId,
  fetchYouTubeHdThumbnail,
} = require('../electron/youtube-cover.cjs');

function makeSearchHtml(videos) {
  const payload = {
    contents: {
      twoColumnSearchResultsRenderer: {
        primaryContents: {
          sectionListRenderer: {
            contents: [
              {
                itemSectionRenderer: {
                  contents: videos.map((v) => ({
                    videoRenderer: {
                      videoId: v.videoId,
                      title: { runs: [{ text: v.title }] },
                      ownerText: { runs: [{ text: v.channel }] },
                      ...(v.lengthText ? { lengthText: { simpleText: v.lengthText } } : {}),
                    },
                  })),
                },
              },
            ],
          },
        },
      },
    },
  };
  return `<html><head></head><body><script>var ytInitialData = ${JSON.stringify(payload)};</script></body></html>`;
}

test('normalizeForMatch handles Turkish dotted/dotless I without splitting words', () => {
  assert.equal(
    normalizeForMatch('-15 DERECEDE BİR GÜN GEÇİRMEK! - KAÇKAR DAĞLARI'),
    '15 derecede bir gün geçirmek kaçkar dağlari'
  );
  assert.equal(
    normalizeForMatch('-15 derecede bir gün geçirmek! - kaçkar dağları'),
    '15 derecede bir gün geçirmek kaçkar dağlari'
  );
  assert.equal(normalizeForMatch('IŞIKLI İSTANBUL'), 'işikli istanbul');
  assert.equal(normalizeChannelName('Mabel Matiz - Topic'), 'mabel matiz');
  assert.equal(normalizeChannelName('TheWeekndVEVO'), 'theweeknd');
});

test('parseDurationSeconds parses MM:SS and H:MM:SS and rejects live/invalid', () => {
  assert.equal(parseDurationSeconds('26:05'), 1565);
  assert.equal(parseDurationSeconds('1:02:15'), 3735);
  assert.equal(parseDurationSeconds('LIVE'), 0);
  assert.equal(parseDurationSeconds(''), 0);
});

test('buildSearchQueries strips leading minus exclusion operators while preserving separators', () => {
  const queries = buildSearchQueries('-15 DERECEDE BİR GÜN GEÇİRMEK! - KAÇKAR DAĞLARI', 'Kafalar');
  assert.deepEqual(queries, [
    'Kafalar 15 DERECEDE BİR GÜN GEÇİRMEK! - KAÇKAR DAĞLARI',
    '15 DERECEDE BİR GÜN GEÇİRMEK! - KAÇKAR DAĞLARI',
  ]);

  const hyphenated = buildSearchQueries('Spider-Man: No Way Home - "Trailer"', 'Sony');
  assert.deepEqual(hyphenated, [
    'Sony Spider-Man: No Way Home - Trailer',
    'Spider-Man: No Way Home - Trailer',
  ]);

  const noArtist = buildSearchQueries('-15 DERECEDE TEST', '');
  assert.deepEqual(noArtist, ['15 DERECEDE TEST', '"15 DERECEDE TEST"']);
});

test('extractBestVideoId rejects channel-only match (exact Kafalar regression)', () => {
  const html = makeSearchHtml([
    {
      videoId: 'aFdbpHEOGVQ',
      title: 'ATAKAN ÖZYURT\'A KIŞKIRTMA " EGOM 131\'İ YAKTIK"',
      channel: 'Kafalar',
      lengthText: '18:00',
    },
  ]);

  assert.equal(
    extractBestVideoId(html, '-15 DERECEDE BİR GÜN GEÇİRMEK! - KAÇKAR DAĞLARI', 'Kafalar', {
      duration: 1564,
    }),
    ''
  );
});

test('extractBestVideoId returns empty on missing or truncated HTML (no regex fallback)', () => {
  const truncatedHtml =
    '<script>var ytInitialData = {"videoRenderer":{"videoId":"aFdbpHEOGVQ"},"cut":';
  assert.deepEqual(extractYoutubeCandidates(truncatedHtml), []);
  assert.equal(
    extractBestVideoId(truncatedHtml, '-15 DERECEDE BİR GÜN GEÇİRMEK! - KAÇKAR DAĞLARI', 'Kafalar'),
    ''
  );
  assert.equal(extractBestVideoId('<html><body>no data</body></html>', 'Test', 'Channel'), '');
});

test('extractBestVideoId disambiguates similar Kafalar videos and enforces duration', () => {
  const html = makeSearchHtml([
    {
      videoId: 'uMr4-eU8BTM',
      title: '-15 DERECEDE BİR GÜN GEÇİRMEK!',
      channel: 'Kafalar',
      lengthText: '15:30',
    },
    {
      videoId: 'M6EYxwR5FgI',
      title: '-15 DERECEDE BİR GÜN GEÇİRMEK! - KAÇKAR DAĞLARI',
      channel: 'Kafalar',
      lengthText: '26:05',
    },
  ]);

  assert.equal(
    extractBestVideoId(html, '-15 DERECEDE BİR GÜN GEÇİRMEK! - KAÇKAR DAĞLARI', 'Kafalar', {
      duration: 1564,
    }),
    'M6EYxwR5FgI'
  );

  // Target missing from results: partial title must be rejected
  const partialOnlyHtml = makeSearchHtml([
    {
      videoId: 'uMr4-eU8BTM',
      title: '-15 DERECEDE BİR GÜN GEÇİRMEK!',
      channel: 'Kafalar',
      lengthText: '15:30',
    },
  ]);
  assert.equal(
    extractBestVideoId(
      partialOnlyHtml,
      '-15 DERECEDE BİR GÜN GEÇİRMEK! - KAÇKAR DAĞLARI',
      'Kafalar',
      { duration: 1564 }
    ),
    ''
  );
});

test('scoreCandidate rejects numeric mismatches such as -15 vs -30', () => {
  assert.equal(
    scoreCandidate(
      {
        videoId: 'pvu1HBgca_0',
        title: '-30 DERECEDE BİR GÜN GEÇİRMEK!',
        channel: 'Kafalar',
        durationSec: 1100,
      },
      '-15 DERECEDE BİR GÜN GEÇİRMEK!',
      'Kafalar',
      1100
    ),
    null
  );
});

test('extractBestVideoId supports music video uploaded by label channel', () => {
  const html = makeSearchHtml([
    {
      videoId: 'AbCdEf12345',
      title: 'Mabel Matiz - Antidepresan (Official Video)',
      channel: 'netd müzik',
      lengthText: '3:42',
    },
  ]);

  assert.equal(
    extractBestVideoId(html, 'Antidepresan', 'Mabel Matiz', { duration: 222 }),
    'AbCdEf12345'
  );
});

test('extractBestVideoId rejects unrelated channel for short generic title', () => {
  const html = makeSearchHtml([
    {
      videoId: 'ZxCvBn09876',
      title: 'Home',
      channel: 'Random Reupload',
      lengthText: '3:10',
    },
  ]);

  assert.equal(extractBestVideoId(html, 'Home', 'Actual Artist', { duration: 190 }), '');
});

test('extractBestVideoId allows exact 4+ word title with exact duration when channel name differs', () => {
  const html = makeSearchHtml([
    {
      videoId: 'QwErTy54321',
      title: 'Bir Yaz Gecesi Rüyası',
      channel: 'Official Archive',
      lengthText: '4:00',
    },
  ]);

  assert.equal(
    extractBestVideoId(html, 'Bir Yaz Gecesi Rüyası', 'Different Handle', { duration: 241 }),
    'QwErTy54321'
  );
});

test('fetchYouTubeHdThumbnail falls back to secondary query and picks first available HD variant', async () => {
  const queriedUrls = [];
  const checkedImages = [];

  const result = await fetchYouTubeHdThumbnail(
    '-15 DERECEDE BİR GÜN GEÇİRMEK! - KAÇKAR DAĞLARI',
    'Kafalar',
    {
      duration: 1564,
      httpsGetText: async (url) => {
        queriedUrls.push(url);
        if (queriedUrls.length === 1) {
          // First query returns only an unrelated Kafalar video
          return makeSearchHtml([
            {
              videoId: 'aFdbpHEOGVQ',
              title: 'ATAKAN ÖZYURT\'A KIŞKIRTMA " EGOM 131\'İ YAKTIK"',
              channel: 'Kafalar',
              lengthText: '18:00',
            },
          ]);
        }
        return makeSearchHtml([
          {
            videoId: 'M6EYxwR5FgI',
            title: '-15 DERECEDE BİR GÜN GEÇİRMEK! - KAÇKAR DAĞLARI',
            channel: 'Kafalar',
            lengthText: '26:05',
          },
        ]);
      },
      checkImageExists: async (url) => {
        checkedImages.push(url);
        return url.endsWith('/sddefault.jpg');
      },
    }
  );

  assert.equal(queriedUrls.length, 2);
  assert.ok(queriedUrls[0].includes(encodeURIComponent('Kafalar 15 DERECEDE')));
  assert.ok(queriedUrls[1].includes(encodeURIComponent('15 DERECEDE')));
  assert.deepEqual(checkedImages, [
    'https://i.ytimg.com/vi/M6EYxwR5FgI/maxresdefault.jpg',
    'https://i.ytimg.com/vi/M6EYxwR5FgI/sddefault.jpg',
  ]);
  assert.equal(result, 'https://i.ytimg.com/vi/M6EYxwR5FgI/sddefault.jpg');
});
