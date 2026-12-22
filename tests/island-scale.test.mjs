import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOptimalIslandScale,
  computeOptimalIdleWidth,
} from '../src/islandScale.mjs';

test('computeOptimalIslandScale scales harmoniously across common screen widths', () => {
  assert.equal(computeOptimalIslandScale({ islandSize: 'Normal', screenWidth: 1280 }), 0.9);
  assert.equal(computeOptimalIslandScale({ islandSize: 'Normal', screenWidth: 1440 }), 0.95);
  assert.equal(computeOptimalIslandScale({ islandSize: 'Normal', screenWidth: 1920 }), 1);
  assert.equal(computeOptimalIslandScale({ islandSize: 'Normal', screenWidth: 2560 }), 1.05);
  assert.equal(computeOptimalIslandScale({ islandSize: 'Normal', screenWidth: 3840 }), 1.1);
});

test('computeOptimalIslandScale combines user preference and clamps safely', () => {
  assert.equal(computeOptimalIslandScale({ islandSize: 'Compact', screenWidth: 1280 }), 0.84);
  assert.equal(computeOptimalIslandScale({ islandSize: 'Large', screenWidth: 3840 }), 1.14);
  assert.equal(computeOptimalIslandScale({ islandSize: 'Compact', screenWidth: 1920 }), 0.92);
  assert.equal(computeOptimalIslandScale({ islandSize: 'Large', screenWidth: 1920 }), 1.06);
});

test('computeOptimalIslandScale falls back safely on invalid screenWidth', () => {
  assert.equal(computeOptimalIslandScale({ islandSize: 'Normal', screenWidth: 0 }), 1);
  assert.equal(computeOptimalIslandScale({ islandSize: 'Normal', screenWidth: NaN }), 1);
});

test('computeOptimalIdleWidth keeps sleek margins around Bedo across resolutions', () => {
  assert.equal(computeOptimalIdleWidth({ screenWidth: 1280 }), 102);
  assert.equal(computeOptimalIdleWidth({ screenWidth: 1920 }), 108);
  assert.equal(computeOptimalIdleWidth({ screenWidth: 2560 }), 116);
  assert.equal(computeOptimalIdleWidth({ screenWidth: 3840 }), 122);
});

test('computeOptimalIdleWidth handles hidden eyes and resting slots accurately', () => {
  assert.equal(computeOptimalIdleWidth({ screenWidth: 1920, roboEyesVisible: false }), 84);
  assert.equal(computeOptimalIdleWidth({ screenWidth: 1280, roboEyesVisible: false }), 81);
  assert.equal(computeOptimalIdleWidth({ screenWidth: 1920, hasLeftRestingSlot: true }), 148);
  assert.equal(
    computeOptimalIdleWidth({ screenWidth: 1920, hasLeftRestingSlot: true, hasRightRestingSlot: true }),
    192
  );
  assert.equal(
    computeOptimalIdleWidth({ screenWidth: 2560, hasLeftRestingSlot: true, hasRightRestingSlot: true }),
    200
  );
});
