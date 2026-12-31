import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

import {
  DEFAULT_EQUALIZER_FPS,
  DEFAULT_INTERACTIVE_FPS,
  computeNextPacedDelayMs,
  computeSoundwaveScales,
  resolveFrameBudgetState,
  startFramePacedLoop,
} from '../src/performance/frameBudget.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');

const {
  POLL_INTERVALS_MS,
  resolveBackgroundPollIntervals,
  computeCursorPollDelay,
  computeFastPngSignature,
} = require('../electron/power-poll-policy.cjs');

test('computeNextPacedDelayMs sleeps across intermediate 240Hz VSyncs before requesting RAF', () => {
  assert.equal(DEFAULT_INTERACTIVE_FPS, 60);
  assert.equal(DEFAULT_EQUALIZER_FPS, 30);

  const delay60 = computeNextPacedDelayMs(60, 0);
  // 16.67ms - 2.5ms lead => 14ms sleep (wakes between 3rd VSync 12.5ms and 4th VSync 16.67ms)
  assert.ok(delay60 >= 13 && delay60 <= 15, `expected ~14ms delay for 60fps, got ${delay60}`);

  const delay30 = computeNextPacedDelayMs(30, 0);
  // 33.33ms - 2.5ms lead => 30ms sleep (wakes between 7th VSync 29.17ms and 8th VSync 33.33ms)
  assert.ok(delay30 >= 29 && delay30 <= 31, `expected ~30ms delay for 30fps, got ${delay30}`);
});

test('startFramePacedLoop caps 240Hz VSync stream to target FPS and cleans up completely', () => {
  let simNow = 1000;
  let nextTimerId = 1;
  let nextRafId = 1;
  const timers = new Map();
  const rafs = new Map();
  let rafRequests = 0;
  let paintedFrames = 0;

  const stop = startFramePacedLoop({
    fps: 60,
    nowFn: () => simNow,
    requestFrame: (cb) => {
      rafRequests += 1;
      const id = nextRafId++;
      rafs.set(id, cb);
      return id;
    },
    cancelFrame: (id) => {
      rafs.delete(id);
    },
    setTimer: (cb, ms) => {
      const id = nextTimerId++;
      timers.set(id, { cb, due: simNow + ms });
      return id;
    },
    clearTimer: (id) => {
      timers.delete(id);
    },
    onFrame: () => {
      paintedFrames += 1;
    },
  });

  // Simulate 1 full second of a 240Hz display (240 VSyncs, ~4.1667ms per VSync)
  for (let i = 0; i < 240; i += 1) {
    simNow += 1000 / 240;
    for (const [tid, entry] of [...timers.entries()]) {
      if (simNow >= entry.due) {
        timers.delete(tid);
        entry.cb();
      }
    }
    const pendingRafs = [...rafs.entries()];
    rafs.clear();
    for (const [, cb] of pendingRafs) {
      cb(simNow);
    }
  }

  // Must paint ~60 frames (not 240!) and avoid requesting 240 RAFs
  assert.ok(
    paintedFrames >= 55 && paintedFrames <= 65,
    `Expected ~60 painted frames in 1s on 240Hz clock, got ${paintedFrames}`
  );
  assert.ok(
    rafRequests <= 75,
    `Expected timer-paced RAF requests (<=75 instead of 240), got ${rafRequests}`
  );

  stop();
  assert.equal(timers.size, 0, 'All scheduled timers must be cleared on stop()');
  assert.equal(rafs.size, 0, 'All scheduled RAFs must be cancelled on stop()');
});

test('computeSoundwaveScales produces bounded organic [0.31..1.0] scales across all 4 bars', () => {
  for (const t of [0, 120, 350, 780, 1450]) {
    const scales = computeSoundwaveScales(t);
    assert.equal(scales.length, 4);
    for (const val of scales) {
      assert.ok(Number.isFinite(val) && val >= 0.31 && val <= 1.0, `Out of range scale: ${val}`);
    }
  }
  const sample = computeSoundwaveScales(250);
  assert.ok(new Set(sample).size >= 3, 'Bars must move with independent phase offsets');
});

test('resolveFrameBudgetState enforces 0-FPS resting idle and scopes equalizer strictly to visible playback', () => {
  // Normal idle (including thinking hook active with no one-shot reaction) -> resting 0-FPS idle
  assert.deepEqual(
    resolveFrameBudgetState({
      islandMode: 'idle',
      activeTab: 'robo',
      documentVisible: true,
      isShellMorphing: false,
      hasActiveReaction: false,
      isMediaPlaying: true,
    }),
    {
      isRestingIdle: true,
      isExpandedVisible: false,
      shouldAnimateEqualizer: false,
    }
  );

  // One-shot reaction in idle -> temporarily allows reaction animation
  assert.equal(
    resolveFrameBudgetState({
      islandMode: 'idle',
      documentVisible: true,
      hasActiveReaction: true,
    }).isRestingIdle,
    false
  );

  // Compact music-bar playing -> 0 FPS (soundwave commented out for zero background GPU/CPU load)
  assert.equal(
    resolveFrameBudgetState({
      islandMode: 'music-bar',
      documentVisible: true,
      isMediaPlaying: true,
    }).shouldAnimateEqualizer,
    false
  );

  // Compact music-bar paused -> 0 FPS
  assert.equal(
    resolveFrameBudgetState({
      islandMode: 'music-bar',
      documentVisible: true,
      isMediaPlaying: false,
    }).shouldAnimateEqualizer,
    false
  );

  // Expanded non-music tab while music plays in background -> equalizer off in expanded shell
  assert.equal(
    resolveFrameBudgetState({
      islandMode: 'expanded',
      activeTab: 'home',
      documentVisible: true,
      isMediaPlaying: true,
    }).shouldAnimateEqualizer,
    false
  );

  // Expanded music tab while music plays -> equalizer on
  assert.equal(
    resolveFrameBudgetState({
      islandMode: 'expanded',
      activeTab: 'music',
      documentVisible: true,
      isMediaPlaying: true,
    }).shouldAnimateEqualizer,
    true
  );
});

test('power-poll-policy keeps AC polling calm, relaxes stationary cursor, and fast-hashes PNG buffers', () => {
  const playing = resolveBackgroundPollIntervals({ hasMediaSession: true, isMediaPlaying: true });
  assert.equal(playing.mediaDelayMs, POLL_INTERVALS_MS.mediaPlaying);
  assert.equal(playing.agentHistoryDelayMs, 35000);
  assert.equal(playing.clipboardDelayMs, 6000);

  // Moving near notch -> instant 16ms tracking
  assert.equal(computeCursorPollDelay({ nearNotch: true, stationaryTicks: 0 }), 16);
  // Stationary near notch for >400ms -> relaxes to 64ms until 1px movement
  assert.equal(computeCursorPollDelay({ nearNotch: true, stationaryTicks: 30 }), 64);
  // Game mode / locked -> 300ms deep sleep
  assert.equal(computeCursorPollDelay({ gameModeActive: true, nearNotch: true }), 300);

  const bufA = Buffer.alloc(256, 0x41);
  const bufB = Buffer.alloc(256, 0x41);
  bufB[128] = 0x99;
  assert.equal(computeFastPngSignature(bufA), computeFastPngSignature( Buffer.from(bufA) ));
  assert.notEqual(computeFastPngSignature(bufA), computeFastPngSignature(bufB));
  assert.equal(computeFastPngSignature(Buffer.alloc(0)), '');
});

test('CSS and React integration guard against hidden-layer RAF and pseudo-element 240Hz leaks', () => {
  const frameCss = fs.readFileSync(
    path.join(ROOT, 'src', 'components', 'performance', 'frame-budget.css'),
    'utf8'
  );
  const appSrc = fs.readFileSync(path.join(ROOT, 'src', 'App.jsx'), 'utf8');
  const roboTabSrc = fs.readFileSync(
    path.join(ROOT, 'src', 'components', 'island', 'RoboTabView.jsx'),
    'utf8'
  );
  const stageSrc = fs.readFileSync(path.join(ROOT, 'src', 'components', 'BedoStage.jsx'), 'utf8');

  assert.ok(
    frameCss.includes('.morph-layer:not(.is-visible) *::before') &&
      frameCss.includes('.morph-layer:not(.is-visible) *::after'),
    'Hidden morph layers must detach ::before and ::after pseudo-element animations'
  );
  assert.ok(
    frameCss.includes('body.is-resting-idle .layer-idle'),
    'Resting idle pill must enforce 0-FPS rule across all robo-eyes children'
  );
  assert.ok(
    (appSrc + '\n' + roboTabSrc).includes("documentVisible={documentVisible && islandMode === 'expanded'}"),
    'BedoStage must only receive documentVisible=true when islandMode is expanded'
  );
  assert.ok(
    !/repeat:\s*Infinity/.test(stageSrc) && /<BedoVoiceFace\b[^>]*active=\{documentVisible\}/.test(stageSrc),
    'BedoStage must gate the voice face on visibility and avoid perpetual orb movement'
  );
});
