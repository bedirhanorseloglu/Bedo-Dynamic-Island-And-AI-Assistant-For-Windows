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

test('transient pause on same track during pending skip preserves isPlaying when skip started playing', () => {
  const t0 = 50_000;
  const { nextMedia, pending } = applyOptimisticMediaAction(BASE_MEDIA, 'next', null, t0);
  assert.equal(pending.wasPlaying, true);

  // Transient Changing/paused poll on same track at position 0 must not shrink cover art or flicker play button
  const transient = reconcileIncomingMediaState(
    nextMedia,
    { ...BASE_MEDIA, isPlaying: false, position: 0.2 },
    pending,
    t0 + 180
  );
  assert.equal(transient.mergedMedia.isPlaying, true);
  assert.ok(transient.nextPending);

  // Once the track actually changes, incoming state is accepted cleanly
  const changed = reconcileIncomingMediaState(
    transient.mergedMedia,
    { ...BASE_MEDIA, title: 'Wait', isPlaying: true, position: 0.3 },
    transient.nextPending,
    t0 + 320
  );
  assert.equal(changed.mergedMedia.title, 'Wait');
  assert.equal(changed.mergedMedia.isPlaying, true);
  assert.equal(changed.mergedMedia.isPendingSkip, undefined);
  assert.equal(changed.nextPending, null);
});

test('main-process optimistic self-echo at 2ms never clears pending next/prev/playpause/seek guard', () => {
  const t0 = 60_000;
  const { nextMedia, pending } = applyOptimisticMediaAction(BASE_MEDIA, 'next', null, t0);
  assert.equal(nextMedia.isPendingSkip, true);
  assert.equal(nextMedia.position, 0);

  // 2ms later main.cjs echoes optimistic state { position: 0, optimistic: true } still on old track
  const echo = reconcileIncomingMediaState(
    nextMedia,
    { ...BASE_MEDIA, position: 0, positionUpdatedAt: t0, optimistic: true },
    pending,
    t0 + 2
  );
  assert.ok(echo.nextPending, 'pending skip guard must survive 2ms optimistic main-process echo');
  assert.equal(echo.mergedMedia.isPendingSkip, true);
  assert.equal(echo.mergedMedia.position, 0);

  // 50ms later a pre-skip stale SMTC snapshot still at 62.8s arrives — must NOT snap back!
  const stale = reconcileIncomingMediaState(
    echo.mergedMedia,
    { ...BASE_MEDIA, position: 62.8 },
    echo.nextPending,
    t0 + 50
  );
  assert.equal(stale.mergedMedia.position, 0);
  assert.equal(stale.mergedMedia.isPendingSkip, true);
  assert.ok(stale.nextPending);
});

test('rapid skip within first 2.5s of track keeps pending guard until track actually changes', () => {
  const t0 = 70_000;
  const earlyTrack = { ...BASE_MEDIA, position: 1.1, positionUpdatedAt: t0 };
  const { nextMedia, pending } = applyOptimisticMediaAction(earlyTrack, 'next', null, t0);

  // Stale poll at 1.2s (<= 2.5s) on same track must NOT be mistaken for a track restart
  const staleEarly = reconcileIncomingMediaState(
    nextMedia,
    { ...earlyTrack, position: 1.2 },
    pending,
    t0 + 110
  );
  assert.ok(staleEarly.nextPending);
  assert.equal(staleEarly.mergedMedia.position, 0);
  assert.equal(staleEarly.mergedMedia.isPendingSkip, true);
});

test('authoritative Prev same-track restart from >3.5s clears pending skip cleanly', () => {
  const t0 = 80_000;
  const { nextMedia, pending } = applyOptimisticMediaAction(BASE_MEDIA, 'prev', null, t0);
  assert.equal(nextMedia.isPendingSkip, true);

  const restarted = reconcileIncomingMediaState(
    nextMedia,
    { ...BASE_MEDIA, position: 0.25 },
    pending,
    t0 + 180
  );
  assert.equal(restarted.nextPending, null);
  assert.equal(restarted.mergedMedia.position, 0.25);
  assert.ok(!restarted.mergedMedia.isPendingSkip);
});
