import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SKIP_INTENT_TTL_MS,
  TRANSITION_DURATION_MS,
  createTrackTransitionState,
  reduceTrackTransition,
} from '../src/components/music-tab/trackTransitionState.mjs';

const TRACK_A = {
  hasSession: true,
  title: 'BABAS',
  artist: 'LVBEL C5',
  album: 'Single',
  thumbnail: 'https://example.com/a.jpg',
};

const TRACK_B = {
  hasSession: true,
  title: 'Midnight City',
  artist: 'M83',
  album: 'Hurry Up',
  thumbnail: 'https://example.com/b.jpg',
};

test('same title and artist in two browsers cannot inherit the previous artwork or lyrics', () => {
  const initial = createTrackTransitionState({ ...TRACK_A, sourceApp: 'chrome.exe' }, { primaryLine: 'Old' });
  const next = reduceTrackTransition(initial, {
    type: 'MEDIA_UPDATED',
    media: { ...TRACK_A, sourceApp: 'msedge.exe', thumbnail: '' },
    display: { primaryLine: '' },
    nowMs: 100,
  });
  assert.equal(next.currentTrack.sourceApp, 'msedge.exe');
  assert.notEqual(next.currentTrack.key, initial.currentTrack.key);
  assert.equal(next.currentTrack.thumbnail, '');
  assert.equal(next.currentTrack.primaryLine, '');
});

const TRACK_C = {
  hasSession: true,
  title: 'Wait',
  artist: 'M83',
  album: 'Hurry Up',
  thumbnail: 'https://example.com/c.jpg',
};

test('playback toggles during a skip do not restart the cover or reverse Bedo', () => {
  let state = createTrackTransitionState(TRACK_A);
  state = reduceTrackTransition(state, { type: 'SKIP_CLICK', direction: 'prev', nowMs: 100 });
  state = reduceTrackTransition(state, { type: 'MEDIA_UPDATED', media: TRACK_B, nowMs: 180 });
  const transition = state;
  for (const isPlaying of [false, true, false]) {
    state = reduceTrackTransition(state, {
      type: 'MEDIA_UPDATED', media: { ...TRACK_B, isPlaying }, nowMs: 250,
    });
    assert.equal(state, transition);
    assert.equal(state.direction, 'prev');
    assert.equal(state.outgoingTrack.title, TRACK_A.title);
  }
});

test('SKIP_CLICK enters anticipating phase with monotonic buttonKickId', () => {
  let state = createTrackTransitionState(TRACK_A);
  state = reduceTrackTransition(state, { type: 'SKIP_CLICK', direction: 'next', nowMs: 1000 });
  assert.equal(state.phase, 'anticipating');
  assert.equal(state.direction, 'next');
  assert.equal(state.buttonKickDir, 'next');
  assert.equal(state.buttonKickId, 1);
  assert.equal(state.pendingIntentDir, 'next');

  state = reduceTrackTransition(state, { type: 'SKIP_CLICK', direction: 'prev', nowMs: 1120 });
  assert.equal(state.phase, 'anticipating');
  assert.equal(state.direction, 'prev');
  assert.equal(state.buttonKickDir, 'prev');
  assert.equal(state.buttonKickId, 2);
});

test('MEDIA_UPDATED transitions using clicked direction and preserves outgoingTrack', () => {
  let state = createTrackTransitionState(TRACK_A);
  state = reduceTrackTransition(state, { type: 'SKIP_CLICK', direction: 'prev', nowMs: 1000 });
  state = reduceTrackTransition(state, { type: 'MEDIA_UPDATED', media: TRACK_B, nowMs: 1250 });

  assert.equal(state.phase, 'transitioning');
  assert.equal(state.direction, 'prev');
  assert.equal(state.transitionId, 1);
  assert.equal(state.outgoingTrack?.title, 'BABAS');
  assert.equal(state.currentTrack?.title, 'Midnight City');
  assert.equal(state.pendingIntentDir, null);
});

test('TRANSITION_COMPLETE returns to idle only for matching transitionId', () => {
  let state = createTrackTransitionState(TRACK_A);
  state = reduceTrackTransition(state, { type: 'MEDIA_UPDATED', media: TRACK_B, nowMs: 2000 });
  const stale = reduceTrackTransition(state, { type: 'TRANSITION_COMPLETE', transitionId: 999 });
  assert.equal(stale.phase, 'transitioning');
  assert.ok(stale.outgoingTrack);

  const done = reduceTrackTransition(state, { type: 'TRANSITION_COMPLETE', transitionId: state.transitionId });
  assert.equal(done.phase, 'idle');
  assert.equal(done.outgoingTrack, null);
});

test('ANTICIPATION_TIMEOUT settles cleanly when Prev restarts same track', () => {
  let state = createTrackTransitionState(TRACK_A);
  state = reduceTrackTransition(state, { type: 'SKIP_CLICK', direction: 'prev', nowMs: 1000 });
  state = reduceTrackTransition(state, { type: 'ANTICIPATION_TIMEOUT' });
  assert.equal(state.phase, 'idle');
  assert.equal(state.currentTrack?.title, 'BABAS');
});

test('external track change or expired skip intent defaults direction to next', () => {
  let state = createTrackTransitionState(TRACK_A);
  state = reduceTrackTransition(state, { type: 'SKIP_CLICK', direction: 'prev', nowMs: 1000 });
  state = reduceTrackTransition(state, {
    type: 'MEDIA_UPDATED',
    media: TRACK_B,
    nowMs: 1000 + SKIP_INTENT_TTL_MS + 50,
  });
  assert.equal(state.phase, 'transitioning');
  assert.equal(state.direction, 'next');
});

test('late thumbnail update on same track updates snapshot without restarting transition', () => {
  let state = createTrackTransitionState({ ...TRACK_A, thumbnail: '' });
  state = reduceTrackTransition(state, { type: 'MEDIA_UPDATED', media: TRACK_A, nowMs: 1500 });
  assert.equal(state.phase, 'idle');
  assert.equal(state.transitionId, 0);
  assert.equal(state.currentTrack?.thumbnail, TRACK_A.thumbnail);
});

test('rapid skips preserve monotonic ids and honor latest intent', () => {
  let state = createTrackTransitionState(TRACK_A);
  state = reduceTrackTransition(state, { type: 'SKIP_CLICK', direction: 'next', nowMs: 1000 });
  state = reduceTrackTransition(state, { type: 'SKIP_CLICK', direction: 'next', nowMs: 1100 });
  state = reduceTrackTransition(state, { type: 'SKIP_CLICK', direction: 'prev', nowMs: 1200 });
  assert.equal(state.buttonKickId, 3);
  assert.equal(state.pendingIntentDir, 'prev');

  state = reduceTrackTransition(state, { type: 'MEDIA_UPDATED', media: TRACK_C, nowMs: 1350 });
  assert.equal(state.phase, 'transitioning');
  assert.equal(state.direction, 'prev');
  assert.equal(state.transitionId, 1);

  const clearedKick = reduceTrackTransition(state, { type: 'BUTTON_KICK_COMPLETE', buttonKickId: 2 });
  assert.equal(clearedKick.buttonKickDir, 'prev');
  const clearedLatest = reduceTrackTransition(state, { type: 'BUTTON_KICK_COMPLETE', buttonKickId: 3 });
  assert.equal(clearedLatest.buttonKickDir, null);
});

test('SKIP_CLICK during transitioning preserves active transition and tracks monotonic per-button kick IDs', () => {
  assert.ok(TRANSITION_DURATION_MS >= 380);

  let state = createTrackTransitionState(TRACK_A);
  state = reduceTrackTransition(state, { type: 'SKIP_CLICK', direction: 'next', nowMs: 1000 });
  assert.equal(state.nextKickId, 1);
  assert.equal(state.prevKickId, 0);

  state = reduceTrackTransition(state, { type: 'MEDIA_UPDATED', media: TRACK_B, nowMs: 1120 });
  assert.equal(state.phase, 'transitioning');
  assert.equal(state.direction, 'next');
  assert.equal(state.outgoingTrack?.title, 'BABAS');

  // Clicking Prev mid-transition must NOT abort or reverse the running transition
  state = reduceTrackTransition(state, { type: 'SKIP_CLICK', direction: 'prev', nowMs: 1200 });
  assert.equal(state.phase, 'transitioning');
  assert.equal(state.direction, 'next');
  assert.equal(state.outgoingTrack?.title, 'BABAS');
  assert.equal(state.pendingIntentDir, 'prev');
  assert.equal(state.prevKickId, 1);
  assert.equal(state.nextKickId, 1);

  // Subsequent track arrival uses the queued 'prev' intent
  state = reduceTrackTransition(state, { type: 'MEDIA_UPDATED', media: TRACK_C, nowMs: 1350 });
  assert.equal(state.phase, 'transitioning');
  assert.equal(state.direction, 'prev');
  assert.equal(state.outgoingTrack?.title, 'Midnight City');
});

test('same-title metadata hydration updates artist silently without replaying transition or blanking cover', () => {
  let state = createTrackTransitionState(TRACK_A);
  state = reduceTrackTransition(state, {
    type: 'MEDIA_UPDATED',
    media: { ...TRACK_B, artist: 'Old Artist' },
    nowMs: 2000,
  });
  assert.equal(state.phase, 'transitioning');
  assert.equal(state.transitionId, 1);

  // 150ms later Chromium hydrates the real artist with a temporarily empty thumbnail
  state = reduceTrackTransition(state, {
    type: 'MEDIA_UPDATED',
    media: { ...TRACK_B, artist: 'M83', thumbnail: '' },
    nowMs: 2150,
  });
  assert.equal(state.transitionId, 1);
  assert.equal(state.outgoingTrack?.title, 'BABAS');
  assert.equal(state.currentTrack?.artist, 'M83');
  assert.equal(state.currentTrack?.thumbnail, TRACK_B.thumbnail);
});

test('empty thumbnail update on same track preserves existing cover art', () => {
  let state = createTrackTransitionState(TRACK_A);
  state = reduceTrackTransition(state, {
    type: 'MEDIA_UPDATED',
    media: { ...TRACK_A, thumbnail: '' },
    nowMs: 1500,
  });
  assert.equal(state.phase, 'idle');
  assert.equal(state.transitionId, 0);
  assert.equal(state.currentTrack?.thumbnail, TRACK_A.thumbnail);
});

test('outgoingTrack preserves live synced lyrics snapshot across track skips without replaying transitions on lyric ticks', () => {
  let state = createTrackTransitionState(TRACK_A, {
    primaryLine: 'First lyric line',
    secondaryLine: 'Second lyric line',
    isLyricsMode: true,
  });

  // Advancing lyric line on the same track updates currentTrack silently
  state = reduceTrackTransition(state, {
    type: 'MEDIA_UPDATED',
    media: TRACK_A,
    display: {
      primaryLine: 'Second lyric line',
      secondaryLine: 'Third lyric line',
      isLyricsMode: true,
    },
    nowMs: 1200,
  });
  assert.equal(state.phase, 'idle');
  assert.equal(state.transitionId, 0);
  assert.equal(state.currentTrack.primaryLine, 'Second lyric line');
  assert.equal(state.currentTrack.isLyricsMode, true);

  // Skipping to Track B (which initially has no lyrics yet) preserves Track A's exact visible lyrics
  state = reduceTrackTransition(state, { type: 'SKIP_CLICK', direction: 'next', nowMs: 1500 });
  state = reduceTrackTransition(state, {
    type: 'MEDIA_UPDATED',
    media: TRACK_B,
    display: { primaryLine: '', secondaryLine: '', isLyricsMode: false },
    nowMs: 1620,
  });
  assert.equal(state.phase, 'transitioning');
  assert.equal(state.direction, 'next');
  assert.equal(state.outgoingTrack?.isLyricsMode, true);
  assert.equal(state.outgoingTrack?.primaryLine, 'Second lyric line');
  assert.equal(state.outgoingTrack?.secondaryLine, 'Third lyric line');
  assert.equal(state.currentTrack?.isLyricsMode, false);
});

test('anticipating skip freezes outgoing lyrics against same-track optimistic position=0 reset', () => {
  let state = createTrackTransitionState(TRACK_A, {
    primaryLine: 'Chorus vocal line',
    secondaryLine: 'Next chorus line',
    isLyricsMode: true,
  });

  state = reduceTrackTransition(state, { type: 'SKIP_CLICK', direction: 'next', nowMs: 1000 });
  assert.equal(state.phase, 'anticipating');

  // Optimistic position=0 reset on same track before Track B arrives must NOT wipe lyrics snapshot
  state = reduceTrackTransition(state, {
    type: 'MEDIA_UPDATED',
    media: TRACK_A,
    display: { primaryLine: '', secondaryLine: '', isLyricsMode: false },
    nowMs: 1005,
  });
  assert.equal(state.currentTrack.isLyricsMode, true);
  assert.equal(state.currentTrack.primaryLine, 'Chorus vocal line');
  assert.equal(state.currentTrack.secondaryLine, 'Next chorus line');

  // When Track B arrives, outgoingTrack retains Track A's exact pre-skip chorus line
  state = reduceTrackTransition(state, {
    type: 'MEDIA_UPDATED',
    media: TRACK_B,
    display: { primaryLine: '', secondaryLine: '', isLyricsMode: false },
    nowMs: 1180,
  });
  assert.equal(state.phase, 'transitioning');
  assert.equal(state.outgoingTrack?.isLyricsMode, true);
  assert.equal(state.outgoingTrack?.primaryLine, 'Chorus vocal line');
});

test('TRANSITION_COMPLETE keeps anticipating phase when a mid-transition skip is still awaiting its track', () => {
  let state = createTrackTransitionState(TRACK_A);
  state = reduceTrackTransition(state, { type: 'SKIP_CLICK', direction: 'next', nowMs: 1000 });
  state = reduceTrackTransition(state, { type: 'MEDIA_UPDATED', media: TRACK_B, nowMs: 1100 });
  const firstId = state.transitionId;

  // User clicks Prev mid-transition; Track C takes longer than TRANSITION_DURATION_MS to buffer
  state = reduceTrackTransition(state, { type: 'SKIP_CLICK', direction: 'prev', nowMs: 1250 });
  state = reduceTrackTransition(state, { type: 'TRANSITION_COMPLETE', transitionId: firstId });
  assert.equal(state.phase, 'anticipating');
  assert.equal(state.direction, 'prev');
  assert.equal(state.outgoingTrack, null);

  state = reduceTrackTransition(state, { type: 'MEDIA_UPDATED', media: TRACK_C, nowMs: 1700 });
  assert.equal(state.phase, 'transitioning');
  assert.equal(state.direction, 'prev');
  assert.equal(state.outgoingTrack?.title, TRACK_B.title);
});
