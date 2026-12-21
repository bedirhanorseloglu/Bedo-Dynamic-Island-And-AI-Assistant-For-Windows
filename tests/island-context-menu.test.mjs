import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolveRightClickIntent } from '../src/components/island-context-menu/contextMenuPolicy.mjs';

const require = createRequire(import.meta.url);
const { evaluateIslandPointerState } = require('../electron/island-pointer-policy.cjs');

test('resolveRightClickIntent dismisses temporary alert overlays directly', () => {
  assert.equal(resolveRightClickIntent({ islandMode: 'notif-toast' }), 'dismiss');
  assert.equal(resolveRightClickIntent({ islandMode: 'hud' }), 'dismiss');
  assert.equal(resolveRightClickIntent({ islandMode: 'battery' }), 'dismiss');
  assert.equal(resolveRightClickIntent({ islandMode: 'peek' }), 'dismiss');
});

test('resolveRightClickIntent toggles thin mini-progress when media or timer is active', () => {
  assert.equal(
    resolveRightClickIntent({ islandMode: 'expanded', hasActiveMediaOrLive: true }),
    'mini-progress'
  );
  assert.equal(
    resolveRightClickIntent({ islandMode: 'music-bar', hasActiveMediaOrLive: true }),
    'mini-progress'
  );
  assert.equal(
    resolveRightClickIntent({ islandMode: 'mini-progress', isMiniProgressBar: true, hasActiveMediaOrLive: true }),
    'restore-from-mini'
  );
});

test('resolveRightClickIntent tucks the island directly when no media or live session is active', () => {
  assert.equal(
    resolveRightClickIntent({ islandMode: 'expanded', hasActiveMediaOrLive: false }),
    'tuck'
  );
  assert.equal(
    resolveRightClickIntent({ islandMode: 'idle', hasActiveMediaOrLive: false }),
    'tuck'
  );
});

test('evaluateIslandPointerState while tucked stays 100% click-through and detects top-center wake dwell zone', () => {
  const atCeiling = evaluateIslandPointerState({
    relX: 390,
    relY: 0,
    canvasWidth: 780,
    shape: { bodyWidth: 136, height: 22, earRadius: 8, droplet: 0 },
    modeKey: 'idle',
    openMode: 'On hover',
    isTucked: true,
  });
  assert.equal(atCeiling.shouldIgnoreMouse, true);
  assert.equal(atCeiling.shouldExpand, false);
  assert.equal(atCeiling.shouldYield, false);
  assert.equal(atCeiling.inTuckWakeZone, true);

  const onTabStrip = evaluateIslandPointerState({
    relX: 390,
    relY: 16,
    canvasWidth: 780,
    shape: { bodyWidth: 136, height: 22, earRadius: 8, droplet: 0 },
    modeKey: 'idle',
    openMode: 'On hover',
    isTucked: true,
  });
  assert.equal(onTabStrip.shouldIgnoreMouse, true);
  assert.equal(onTabStrip.inTuckWakeZone, false);
});
