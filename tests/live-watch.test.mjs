import assert from 'node:assert/strict';
import test from 'node:test';
import { createLiveWatch } from '../electron/live-watch.cjs';

const stream = { hasSession: true, isPlaying: true, sourceApp: 'Chrome', title: 'News', duration: 0, position: 12349446 };

test('stream timestamps never count as viewing time, pauses are excluded', () => {
  const update = createLiveWatch();
  assert.deepEqual(update(stream, 1000), { elapsedMs: 0, playingSince: 1000 });
  assert.deepEqual(update({ ...stream, position: 44444444 }, 22000), { elapsedMs: 0, playingSince: 1000 });
  const paused = { ...stream, isPlaying: false };
  assert.deepEqual(update(paused, 61000), { elapsedMs: 60000, playingSince: null });
  assert.deepEqual(update(paused, 92000), { elapsedMs: 60000, playingSince: null });
  assert.deepEqual(update(stream, 121000), { elapsedMs: 60000, playingSince: 121000 });
  assert.equal(update(paused, 151000).elapsedMs, 90000);
});

test('programme changes retain the clock while switching or reopening channels resets it', () => {
  const update = createLiveWatch();
  const one = { ...stream, liveChannel: 'one', duration: 3600 };
  update(one, 1000);
  assert.equal(update({ ...one, title: 'Weather' }, 5000).playingSince, 1000);
  assert.equal(update({ ...one, liveChannel: 'two' }, 6000).playingSince, 6000);
  assert.equal(update({ hasSession: false }, 7000), null);
  assert.equal(update(one, 9000).playingSince, 9000);
});

test('seekable videos and songs retain their normal scrubber', () => {
  const update = createLiveWatch();
  assert.equal(update({ ...stream, title: 'Live in London', position: 14, duration: 320 }), null);
  assert.equal(update({ ...stream, sourceApp: 'Spotify', position: 0 }), null);
  assert.equal(update({ ...stream, title: 'Canlı yayın', artist: 'Station', position: 0 }, 1).playingSince, 1);
});
