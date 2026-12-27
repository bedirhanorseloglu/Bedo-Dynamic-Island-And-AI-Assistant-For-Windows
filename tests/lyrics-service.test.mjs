import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  normalizeLyricsText,
  compactLyricsKey,
  splitArtistTokens,
  extractTrackMetadata,
  parseLrc,
  scoreLyricsCandidate,
  createLyricsService,
} = require('../electron/lyrics-service.cjs');

test('normalizes Turkish characters without deleting dotless ı', () => {
  assert.equal(normalizeLyricsText('Sıla - Yalnızlık'), 'sila yalnizlik');
  assert.equal(normalizeLyricsText('Çığlık İzmir Şarkı'), 'ciglik izmir sarki');
  assert.equal(compactLyricsKey('LVBEL C5'), 'lvbelc5');
  assert.equal(compactLyricsKey('LVBELC5'), 'lvbelc5');
  assert.deepEqual(splitArtistTokens('Lvbel C5, AKDO, ve SHAHMEN'), ['Lvbel C5', 'AKDO', 'SHAHMEN']);
});

test('extracts YouTube multi-artist screenshot track metadata accurately', () => {
  const meta = extractTrackMetadata('LVBEL C5, AKDO, SHAHMEN - BABAS', 'LVBELC5');
  assert.equal(meta.trackName, 'BABAS');
  assert.equal(meta.primaryArtist, 'LVBEL C5');
  assert.equal(meta.fullArtist, 'LVBEL C5, AKDO, SHAHMEN');
  assert.ok(meta.allArtists.some((a) => compactLyricsKey(a) === 'lvbelc5'));
  assert.ok(meta.allArtists.some((a) => compactLyricsKey(a) === 'akdo'));
  assert.ok(meta.allArtists.some((a) => compactLyricsKey(a) === 'shahmen'));
});

test('strips YouTube noise tags and pipe suffixes cleanly', () => {
  const meta = extractTrackMetadata(
    'Tarkan - Şımarık (Official Music Video) [4K] | netd müzik',
    'TarkanVEVO'
  );
  assert.equal(meta.trackName, 'Şımarık');
  assert.equal(meta.primaryArtist, 'Tarkan');
});

test('parseLrc handles offset, multi-timestamps, deduplication, and credit stripping', () => {
  const lrc = [
    '[offset:-500]',
    '[00:00.00] 作词 : Test Writer',
    '[00:01.00] 作曲 : Test Composer',
    '[00:02.00] 吉他：Nile Rodgers',
    '[00:10.50][00:40.00] Same chorus line',
    '[00:10.50] Same chorus line',
    '[00:14.25] Next verse line',
  ].join('\n');

  const parsed = parseLrc(lrc, { stripCredits: true });
  assert.deepEqual(parsed, [
    { time: 10, text: 'Same chorus line' },
    { time: 13.75, text: 'Next verse line' },
    { time: 39.5, text: 'Same chorus line' },
  ]);
});

test('scoreLyricsCandidate prefers matching duration and rejects >35s mismatch', () => {
  const expected = {
    trackName: 'BABAS',
    allArtists: ['LVBEL C5', 'LVBELC5'],
    albumName: '',
    duration: 159,
  };
  const validLrc = '[00:05.00] Line one\n[00:10.00] Line two\n[00:15.00] Line three';

  const studio = scoreLyricsCandidate(
    { trackName: 'BABAS', artistName: 'Lvbel C5', duration: 160, syncedLyrics: validLrc },
    expected
  );
  const slightlyOff = scoreLyricsCandidate(
    { trackName: 'BABAS', artistName: 'Lvbel C5', duration: 180, syncedLyrics: validLrc },
    expected
  );
  const wayOff = scoreLyricsCandidate(
    { trackName: 'BABAS', artistName: 'Lvbel C5', duration: 205, syncedLyrics: validLrc },
    expected
  );

  assert.ok(studio);
  assert.ok(slightlyOff);
  assert.equal(wayOff, null);
  assert.ok(studio.score > slightlyOff.score);
});

test('createLyricsService resolves screenshot track via LRCLIB search with duration', async () => {
  const calls = [];
  const sampleLrc = '[00:05.00] Lvbel C5 baba\n[00:08.00] AKDO\n[00:12.00] Biz geliyoruz';
  const service = createLyricsService({
    httpGetJson: async (url) => {
      calls.push(url);
      if (url.includes('lrclib.net/api/get')) {
        return {
          trackName: 'BABAS',
          artistName: 'Lvbel C5',
          duration: 160,
          syncedLyrics: sampleLrc,
        };
      }
      return null;
    },
  });

  const result = await service.fetchSyncedLyrics({
    title: 'LVBEL C5, AKDO, SHAHMEN - BABAS',
    artist: 'LVBELC5',
    duration: 159,
  });

  assert.equal(result.length, 3);
  assert.equal(result[0].text, 'Lvbel C5 baba');
  assert.ok(calls[0].includes('track_name=BABAS'));
  assert.ok(calls[0].includes('duration=159'));
});

test('createLyricsService falls back to Deezer canonical metadata -> LRCLIB retry', async () => {
  const sampleLrc = '[00:10.00] First line\n[00:15.00] Second line\n[00:20.00] Third line';
  const service = createLyricsService({
    httpGetJson: async (url) => {
      if (url.includes('lrclib.net/api/get') && url.includes('album_name=Real+Album')) {
        return {
          trackName: 'Canonical Song',
          artistName: 'Canonical Artist',
          duration: 180,
          syncedLyrics: sampleLrc,
        };
      }
      if (url.includes('api.deezer.com/search')) {
        return {
          data: [
            {
              title: 'Canonical Song',
              duration: 180,
              artist: { name: 'Canonical Artist' },
              album: { title: 'Real Album' },
            },
          ],
        };
      }
      return url.includes('lrclib.net/api/search') ? [] : null;
    },
  });

  const result = await service.fetchSyncedLyrics({
    title: 'Canonical Artist - Canonical Song (Lyrics)',
    artist: 'CanonicalArtist',
    duration: 180,
  });

  assert.equal(result.length, 3);
  assert.equal(result[1].text, 'Second line');
});

test('createLyricsService falls back to NetEase and strips credit headers', async () => {
  const service = createLyricsService({
    httpGetJson: async (url) => {
      if (url.includes('lrclib.net/api/search')) return [];
      if (url.includes('api.deezer.com/search')) return { data: [] };
      if (url.includes('music.163.com/api/search/get')) {
        return {
          result: {
            songs: [
              {
                id: 123456,
                name: 'Get Lucky',
                duration: 248000,
                artists: [{ name: 'Daft Punk' }],
              },
            ],
          },
        };
      }
      if (url.includes('music.163.com/api/song/lyric')) {
        return {
          lrc: {
            lyric: [
              '[00:00.000] 作曲 : Pharrell Williams',
              '[00:01.000] 作词 : Thomas Bangalter',
              '[00:30.900] Like the legend of the Phoenix',
              '[00:35.890] All ends with beginnings',
              '[00:39.850] What keeps the planet spinning',
            ].join('\n'),
          },
        };
      }
      return null;
    },
  });

  const result = await service.fetchSyncedLyrics({
    title: 'Get Lucky',
    artist: 'Daft Punk',
    duration: 248,
  });

  assert.equal(result.length, 3);
  assert.equal(result[0].text, 'Like the legend of the Phoenix');
});
