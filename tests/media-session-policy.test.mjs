import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  SKIP_DROPOUT_WINDOW_MS,
  SKIP_REPOLL_DELAY_MS,
  SKIP_BOUNCEBACK_WINDOW_MS,
  shouldSuppressTransientMediaSwap,
} = require('../electron/media-session-policy.cjs');

const CHROME_TAB_1 = {
  hasSession: true,
  title: 'BABAS',
  artist: 'LVBEL C5',
  isPlaying: true,
  sourceApp: 'Chrome',
};

const CHROME_TAB_2_PAUSED = {
  hasSession: true,
  title: 'Old Background Video',
  artist: 'Other Channel',
  isPlaying: false,
  sourceApp: 'Chrome',
};

const CHROME_TAB_1_NEXT = {
  hasSession: true,
  title: 'Next Song',
  artist: 'LVBEL C5',
  isPlaying: true,
  sourceApp: 'Chrome',
};

test('suppresses paused background browser tab flash during next/prev skip', () => {
  const res = shouldSuppressTransientMediaSwap({
    currentState: CHROME_TAB_1,
    incoming: CHROME_TAB_2_PAUSED,
    action: 'next',
    nowMs: 1000,
    lastSkipAt: 1000,
    lastSkipFromPlaying: true,
    lastSkipSourceApp: 'Chrome',
    isBrowserSource: true,
  });
  assert.equal(res.suppress, true);
  assert.equal(res.reason, 'skip-paused-swap');
  assert.equal(res.repollDelayMs, SKIP_REPOLL_DELAY_MS);
});

test('suppresses follow-up status poll seeing paused Tab 2 within skip window', () => {
  const res = shouldSuppressTransientMediaSwap({
    currentState: CHROME_TAB_1,
    incoming: CHROME_TAB_2_PAUSED,
    action: 'status',
    nowMs: 1450,
    lastSkipAt: 1000,
    lastSkipFromPlaying: true,
    lastSkipSourceApp: 'Chrome',
    isBrowserSource: true,
  });
  assert.equal(res.suppress, true);
  assert.equal(res.reason, 'paused-background-swap');
  assert.equal(res.repollDelayMs, SKIP_REPOLL_DELAY_MS);
});

test('accepts real next track once it starts playing', () => {
  const res = shouldSuppressTransientMediaSwap({
    currentState: CHROME_TAB_1,
    incoming: CHROME_TAB_1_NEXT,
    action: 'next',
    nowMs: 1300,
    lastSkipAt: 1000,
    lastSkipFromPlaying: true,
    lastSkipSourceApp: 'Chrome',
    isBrowserSource: true,
  });
  assert.equal(res.suppress, false);
});

test('suppresses brief empty SMTC dropout during skip and accepts after window', () => {
  const mid = shouldSuppressTransientMediaSwap({
    currentState: CHROME_TAB_1,
    incoming: { hasSession: false },
    action: 'status',
    nowMs: 1500,
    lastSkipAt: 1000,
    lastSkipFromPlaying: true,
    lastSkipSourceApp: 'Chrome',
    isBrowserSource: true,
  });
  assert.equal(mid.suppress, true);
  assert.equal(mid.reason, 'skip-dropout');
  assert.equal(mid.repollDelayMs, SKIP_REPOLL_DELAY_MS);

  const after = shouldSuppressTransientMediaSwap({
    currentState: CHROME_TAB_1,
    incoming: { hasSession: false },
    action: 'status',
    nowMs: 1000 + SKIP_DROPOUT_WINDOW_MS + 100,
    lastSkipAt: 1000,
    lastSkipFromPlaying: true,
    lastSkipSourceApp: 'Chrome',
    isBrowserSource: true,
  });
  assert.equal(after.suppress, false);
});

test('suppresses paused foreign sourceApp hijack during skip window but allows playing switch', () => {
  const spotify = {
    hasSession: true,
    title: 'Track A',
    artist: 'Artist A',
    isPlaying: true,
    sourceApp: 'Spotify.exe',
  };
  const hijack = shouldSuppressTransientMediaSwap({
    currentState: spotify,
    incoming: CHROME_TAB_2_PAUSED,
    action: 'next',
    nowMs: 1200,
    lastSkipAt: 1000,
    lastSkipFromPlaying: true,
    lastSkipSourceApp: 'Spotify.exe',
    isBrowserSource: true,
  });
  assert.equal(hijack.suppress, true);
  assert.equal(hijack.reason, 'foreign-paused-source');

  const userStartedChrome = shouldSuppressTransientMediaSwap({
    currentState: spotify,
    incoming: { ...CHROME_TAB_2_PAUSED, isPlaying: true },
    action: 'status',
    nowMs: 1200,
    lastSkipAt: 1000,
    lastSkipFromPlaying: true,
    lastSkipSourceApp: 'Spotify.exe',
    isBrowserSource: true,
  });
  assert.equal(userStartedChrome.suppress, false);
});

test('allows paused non-browser track skip when starting from paused state', () => {
  const pausedSpotify = {
    hasSession: true,
    title: 'Track A',
    artist: 'Artist A',
    isPlaying: false,
    sourceApp: 'Spotify.exe',
  };
  const nextPaused = {
    hasSession: true,
    title: 'Track B',
    artist: 'Artist B',
    isPlaying: false,
    sourceApp: 'Spotify.exe',
  };
  const res = shouldSuppressTransientMediaSwap({
    currentState: pausedSpotify,
    incoming: nextPaused,
    action: 'next',
    nowMs: 1200,
    lastSkipAt: 1000,
    lastSkipFromPlaying: false,
    lastSkipSourceApp: 'Spotify.exe',
    isBrowserSource: false,
  });
  assert.equal(res.suppress, false);

  // Follow-up status polls on paused non-browser skips must ALSO accept the new track
  const statusFollowup = shouldSuppressTransientMediaSwap({
    currentState: pausedSpotify,
    incoming: nextPaused,
    action: 'status',
    nowMs: 1350,
    lastSkipAt: 1000,
    lastSkipFromPlaying: false,
    lastSkipSourceApp: 'Spotify.exe',
    isBrowserSource: false,
  });
  assert.equal(statusFollowup.suppress, false);

  // Paused browser Next/Prev skips inside the skip window must also be accepted
  const pausedChrome = {
    hasSession: true,
    title: 'Paused Song 1',
    artist: 'Artist 1',
    isPlaying: false,
    sourceApp: 'Chrome',
  };
  const nextPausedChrome = {
    hasSession: true,
    title: 'Paused Song 2',
    artist: 'Artist 2',
    isPlaying: false,
    sourceApp: 'Chrome',
  };
  const browserPausedSkip = shouldSuppressTransientMediaSwap({
    currentState: pausedChrome,
    incoming: nextPausedChrome,
    action: 'status',
    nowMs: 1250,
    lastSkipAt: 1000,
    lastSkipFromPlaying: false,
    lastSkipSourceApp: 'Chrome',
    isBrowserSource: true,
  });
  assert.equal(browserPausedSkip.suppress, false);
});

test('suppresses transient Changing or early pause flicker on same track mid-skip from playing', () => {
  const changing = shouldSuppressTransientMediaSwap({
    currentState: CHROME_TAB_1,
    incoming: { ...CHROME_TAB_1, isPlaying: false, playbackStatus: 'Changing' },
    action: 'status',
    nowMs: 2200,
    lastSkipAt: 1000,
    lastSkipFromPlaying: true,
    lastSkipSourceApp: 'Chrome',
    isBrowserSource: true,
  });
  assert.equal(changing.suppress, true);
  assert.equal(changing.reason, 'smtc-changing');
  assert.equal(changing.repollDelayMs, SKIP_REPOLL_DELAY_MS);

  const earlyPause = shouldSuppressTransientMediaSwap({
    currentState: CHROME_TAB_1,
    incoming: { ...CHROME_TAB_1, isPlaying: false, playbackStatus: 'Paused' },
    action: 'status',
    nowMs: 1500,
    lastSkipAt: 1000,
    lastSkipFromPlaying: true,
    lastSkipSourceApp: 'Chrome',
    isBrowserSource: true,
  });
  assert.equal(earlyPause.suppress, true);
  assert.equal(earlyPause.reason, 'skip-transient-pause');

  // After 900ms, a genuine Paused status on the same track is allowed through
  const latePause = shouldSuppressTransientMediaSwap({
    currentState: CHROME_TAB_1,
    incoming: { ...CHROME_TAB_1, isPlaying: false, playbackStatus: 'Paused' },
    action: 'status',
    nowMs: 2100,
    lastSkipAt: 1000,
    lastSkipFromPlaying: true,
    lastSkipSourceApp: 'Chrome',
    isBrowserSource: true,
  });
  assert.equal(latePause.suppress, false);
});

test('suppresses SMTC Changing state unconditionally even on external browser skips', () => {
  const res = shouldSuppressTransientMediaSwap({
    currentState: CHROME_TAB_1,
    incoming: { ...CHROME_TAB_1_NEXT, isPlaying: false, playbackStatus: 'Changing' },
    action: 'status',
    nowMs: 5000,
    lastSkipAt: 0,
    lastSkipFromPlaying: false,
    lastSkipSourceApp: '',
    isBrowserSource: true,
  });
  assert.equal(res.suppress, true);
  assert.equal(res.reason, 'smtc-changing');
  assert.equal(res.repollDelayMs, SKIP_REPOLL_DELAY_MS);
});

test('suppresses stale status poll bouncing back to the previous track right after skip', () => {
  const bounce = shouldSuppressTransientMediaSwap({
    currentState: CHROME_TAB_1_NEXT,
    incoming: CHROME_TAB_1,
    action: 'status',
    nowMs: 1400,
    lastSkipAt: 1000,
    lastSkipFromPlaying: true,
    lastSkipSourceApp: 'Chrome',
    lastSkipPrevTitle: CHROME_TAB_1.title,
    lastSkipPrevArtist: CHROME_TAB_1.artist,
    lastSkipTransitionedAt: 1150,
    isBrowserSource: true,
  });
  assert.equal(bounce.suppress, true);
  assert.equal(bounce.reason, 'skip-bounceback');
  assert.equal(bounce.repollDelayMs, SKIP_REPOLL_DELAY_MS);

  // Allowed again once SKIP_BOUNCEBACK_WINDOW_MS expires (user genuinely went back)
  const allowedAfter = shouldSuppressTransientMediaSwap({
    currentState: CHROME_TAB_1_NEXT,
    incoming: CHROME_TAB_1,
    action: 'status',
    nowMs: 1150 + SKIP_BOUNCEBACK_WINDOW_MS + 100,
    lastSkipAt: 1000,
    lastSkipFromPlaying: true,
    lastSkipSourceApp: 'Chrome',
    lastSkipPrevTitle: CHROME_TAB_1.title,
    lastSkipPrevArtist: CHROME_TAB_1.artist,
    lastSkipTransitionedAt: 1150,
    isBrowserSource: true,
  });
  assert.equal(allowedAfter.suppress, false);
});
