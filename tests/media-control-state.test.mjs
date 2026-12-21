import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyOptimisticMediaAction,
  reconcileIncomingMediaState,
  normalizeMediaAction,
} from '../src/components/media/mediaControlState.mjs';

const BASE_MEDIA = {
  hasSession: true,
  title: 'Midnight City',
  artist: 'M83',
  isPlaying: true,
  position: 62.5,
  duration: 243,
  sourceApp: 'chrome',
};

test('normalizeMediaAction handles mixed-case action names consistently', () => {
  assert.equal(normalizeMediaAction('playPause'), 'playpause');
  assert.equal(normalizeMediaAction('PLAYPAUSE'), 'playpause');
  assert.equal(normalizeMediaAction('Next'), 'next');
  assert.equal(normalizeMediaAction('prev'), 'prev');
  assert.equal(normalizeMediaAction('seek'), 'seek');
});

test('playpause toggles immediately and suppresses stale pre-click status polls', () => {
  const t0 = 10_000;
  const { nextMedia, pending } = applyOptimisticMediaAction(BASE_MEDIA, 'playpause', null, t0);
  assert.equal(nextMedia.isPlaying, false);
  assert.equal(pending.expectedPlaying, false);

  // Stale status poll arrives 120ms later still claiming isPlaying=true
  const stale = reconcileIncomingMediaState(nextMedia, { ...BASE_MEDIA, isPlaying: true, position: 63 }, pending, t0 + 120);
  assert.equal(stale.mergedMedia.isPlaying, false);
  assert.ok(stale.nextPending);

  // Authoritative confirmation arrives claiming isPlaying=false
  const confirmed = reconcileIncomingMediaState(
    stale.mergedMedia,
    { ...BASE_MEDIA, isPlaying: false, position: 63 },
    stale.nextPending,
    t0 + 180
  );
  assert.equal(confirmed.mergedMedia.isPlaying, false);
  assert.equal(confirmed.nextPending, null);
});

test('seek updates position immediately and prevents scrubber snap-back from stale polls', () => {
  const t0 = 20_000;
  const { nextMedia, pending } = applyOptimisticMediaAction(BASE_MEDIA, 'seek', 180.4, t0);
  assert.equal(nextMedia.position, 180.4);

  // Stale poll still at 62.5s must not snap scrubber back
  const stale = reconcileIncomingMediaState(nextMedia, { ...BASE_MEDIA, position: 63.0 }, pending, t0 + 100);
  assert.equal(stale.mergedMedia.position, 180.4);
  assert.ok(stale.nextPending);

  // Confirmed poll near target (181.2s) clears pending state
  const confirmed = reconcileIncomingMediaState(
    stale.mergedMedia,
    { ...BASE_MEDIA, position: 181.2 },
    stale.nextPending,
    t0 + 250
  );
  assert.equal(confirmed.mergedMedia.position, 181.2);
  assert.equal(confirmed.nextPending, null);
});

test('next/prev resets position optimistically and clears once track changes or restarts', () => {
  const t0 = 30_000;
  const { nextMedia, pending } = applyOptimisticMediaAction(BASE_MEDIA, 'next', null, t0);
  assert.equal(nextMedia.position, 0);

  // Stale poll still on old track at 63s keeps position 0
  const stale = reconcileIncomingMediaState(nextMedia, { ...BASE_MEDIA, position: 63 }, pending, t0 + 80);
  assert.equal(stale.mergedMedia.position, 0);
  assert.ok(stale.nextPending);

  // Track changes to new song
  const changed = reconcileIncomingMediaState(
    stale.mergedMedia,
    { ...BASE_MEDIA, title: 'Wait', position: 0.4 },
    stale.nextPending,
    t0 + 220
  );
  assert.equal(changed.mergedMedia.title, 'Wait');
  assert.equal(changed.mergedMedia.position, 0.4);
  assert.equal(changed.nextPending, null);
});

test('expired optimistic hold always yields to incoming authoritative state', () => {
  const t0 = 40_000;
  const { nextMedia, pending } = applyOptimisticMediaAction(BASE_MEDIA, 'playpause', null, t0);
  const afterExpiry = reconcileIncomingMediaState(
    nextMedia,
    { ...BASE_MEDIA, isPlaying: true },
    pending,
    t0 + 2000
  );
  assert.equal(afterExpiry.mergedMedia.isPlaying, true);
  assert.equal(afterExpiry.nextPending, null);
});
