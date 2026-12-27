import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LYRIC_LEAD_SEC,
  resolveMediaPosition,
  computeLyricIndex,
  computeNextLyricDelayMs,
  clampLyricOffset,
  buildLyricsOffsetKey,
  saveLyricsOffset,
  readLyricsOffsetMap,
  formatLyricOffset,
} from '../src/components/media/lyricsTiming.mjs';
import {
  applyOptimisticMediaAction,
  reconcileIncomingMediaState,
} from '../src/components/media/mediaControlState.mjs';

function createMemoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
}

test('resolveMediaPosition compensates latency using positionUpdatedAt and clamps to duration', () => {
  const base = {
    hasSession: true,
    isPlaying: true,
    position: 10.0,
    duration: 15,
    positionUpdatedAt: 1000,
  };
  assert.equal(resolveMediaPosition(base, 1400), 10.4);
  assert.equal(resolveMediaPosition(base, 10000), 15);
});

test('async lyrics arrival with unchanged positionUpdatedAt does not rewind position', () => {
  const beforeLyrics = {
    hasSession: true,
    isPlaying: true,
    position: 20,
    duration: 180,
    positionUpdatedAt: 5000,
    lyrics: [],
  };
  const afterLyrics = {
    ...beforeLyrics,
    lyrics: [{ time: 21, text: 'Hello' }],
  };
  // At t=8500ms, both resolve to 23.5s instead of rewinding to 20s.
  assert.equal(resolveMediaPosition(beforeLyrics, 8500), 23.5);
  assert.equal(resolveMediaPosition(afterLyrics, 8500), 23.5);
});

test('paused media does not advance position over time', () => {
  const paused = {
    hasSession: true,
    isPlaying: false,
    position: 42.3,
    duration: 200,
    positionUpdatedAt: 1000,
  };
  assert.equal(resolveMediaPosition(paused, 99000), 42.3);
});

test('computeLyricIndex and computeNextLyricDelayMs respect leadSec and manual offsetSec', () => {
  const list = [
    { time: 10.0, text: 'First' },
    { time: 15.0, text: 'Second' },
    { time: 22.0, text: 'Third' },
  ];

  assert.equal(computeLyricIndex(list, 8.0), -2);
  // With default -0.2s latency compensation, 10.1s is still intro (effective 9.9s < 10.0s).
  assert.equal(computeLyricIndex(list, 10.1), -2);
  // At 10.25s, effective position is 10.05s >= 10.0s -> enters First line right on vocal.
  assert.equal(computeLyricIndex(list, 10.25), 0);
  // With -1.0s offset (shift lyrics later), 11.0s is still intro (effective 9.8s < 10.0s).
  assert.equal(computeLyricIndex(list, 11.0, { offsetSec: -1.0 }), -2);
  // With +1.0s offset (shift lyrics earlier), 14.3s enters Second line (effective 15.1s >= 15.0s).
  assert.equal(computeLyricIndex(list, 14.3, { offsetSec: 1.0 }), 1);

  const delay = computeNextLyricDelayMs(list, 0, 10.2, {
    leadSec: LYRIC_LEAD_SEC,
    offsetSec: 0,
  });
  assert.equal(delay, 5000);
  assert.equal(computeNextLyricDelayMs(list, 2, 25.0), null);
});

test('lyrics offset storage clamps values and deletes key on reset to 0', () => {
  const storage = createMemoryStorage();
  const key = buildLyricsOffsetKey('BABAS', 'LVBELC5');

  assert.equal(clampLyricOffset(22.4), 15);
  assert.equal(clampLyricOffset(-19), -15);
  assert.equal(formatLyricOffset(0), '0.0s');
  assert.equal(formatLyricOffset(0.5), '+0.5s');
  assert.equal(formatLyricOffset(-1.5), '-1.5s');

  saveLyricsOffset(storage, key, 1.5);
  assert.equal(readLyricsOffsetMap(storage)[key], 1.5);

  saveLyricsOffset(storage, key, 0);
  assert.equal(key in readLyricsOffsetMap(storage), false);
});

test('optimistic playpause freezes extrapolated position and stamps positionUpdatedAt', () => {
  const media = {
    hasSession: true,
    title: 'Test',
    artist: 'Artist',
    isPlaying: true,
    position: 30,
    duration: 180,
    positionUpdatedAt: 1000,
  };

  const { nextMedia, pending } = applyOptimisticMediaAction(media, 'playpause', null, 3500);
  assert.equal(nextMedia.isPlaying, false);
  assert.equal(nextMedia.position, 32.5);
  assert.equal(nextMedia.positionUpdatedAt, 3500);
  assert.ok(pending);

  const seeked = applyOptimisticMediaAction(nextMedia, 'seek', 90, 4000);
  assert.equal(seeked.nextMedia.positionUpdatedAt, 4000);

  const stale = reconcileIncomingMediaState(
    seeked.nextMedia,
    { ...media, position: 32.5, positionUpdatedAt: 3600 },
    seeked.pending,
    4100
  );
  assert.equal(stale.mergedMedia.position, 90);
  assert.equal(stale.mergedMedia.positionUpdatedAt, 4000);
});
