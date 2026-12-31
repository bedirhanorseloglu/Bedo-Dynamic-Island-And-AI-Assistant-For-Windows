import test from 'node:test';
import assert from 'node:assert/strict';
import { batteryReturnPose, levelPresentation, normalizeLevel } from '../src/hud/levelPresentation.mjs';

test('levels clamp hardware values before rendering the icon and percentage', () => {
  assert.deepEqual([-3, 0, 45.6, 135, NaN, undefined].map(normalizeLevel), [0, 0, 46, 100, 0, 0]);
});

test('three speaker waves follow volume and muting leaves the stored value untouched', () => {
  const waves = [0, 1, 33, 34, 66, 67, 100].map(value => levelPresentation({ type: 'volume', value }).waves);
  assert.deepEqual(waves, [0, 1, 1, 2, 2, 3, 3]);
  const overlay = { type: 'volume', value: 88, muted: true };
  const view = levelPresentation(overlay);
  assert.equal(view.waves, 0);
  assert.equal(view.percent, 0);
  assert.equal(view.silent, true);
  assert.equal(overlay.value, 88);
});

test('brightness stays independent from mute state and follows the slider', () => {
  const level = levelPresentation({ type: 'brightness', value: 50, muted: true });
  assert.equal(level.angle, 36);
  assert.equal(level.percent, 50);
  assert.equal(level.silent, false);
  assert.equal(level.waves, 0);
});

test('Bedo only acknowledges a battery alert on direct return to idle', () => {
  const pose = kind => batteryReturnPose('battery', 'idle', kind, true);
  assert.ok(pose('low') && pose('charging'));
  assert.notEqual(pose('low'), pose('charging'));
  assert.equal(pose('unknown'), null);
  assert.equal(batteryReturnPose('hud', 'idle', 'charging', true), null);
  assert.equal(batteryReturnPose('battery', 'idle', 'low', false), null);
  assert.equal(batteryReturnPose('battery', 'expanded', 'low', true), null);
});
