import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getRulerTickKind,
  resolveRulerMinutesFromRatio,
  getLeadingDimCount,
  computeFocusRulerMetrics,
} from '../src/focus/focusRuler.mjs';

test('getRulerTickKind classifies major, mid, and minor ticks accurately', () => {
  assert.equal(getRulerTickKind(0), 'major');
  assert.equal(getRulerTickKind(10), 'major');
  assert.equal(getRulerTickKind(60), 'major');
  assert.equal(getRulerTickKind(5), 'mid');
  assert.equal(getRulerTickKind(25), 'mid');
  assert.equal(getRulerTickKind(45), 'mid');
  assert.equal(getRulerTickKind(1), 'minor');
  assert.equal(getRulerTickKind(37), 'minor');
});

test('resolveRulerMinutesFromRatio clamps bounds and snaps near focus presets', () => {
  assert.equal(resolveRulerMinutesFromRatio(-0.5), 1);
  assert.equal(resolveRulerMinutesFromRatio(0), 1);
  assert.equal(resolveRulerMinutesFromRatio(1.4), 60);
  // Close to 25 -> snaps magnetically to 25
  assert.equal(resolveRulerMinutesFromRatio(24.3 / 60), 25);
  assert.equal(resolveRulerMinutesFromRatio(25.7 / 60), 25);
  // With snap disabled -> raw round
  assert.equal(resolveRulerMinutesFromRatio(24.3 / 60, { enableSnap: false }), 24);
  // Far from presets -> exact minute
  assert.equal(resolveRulerMinutesFromRatio(17 / 60), 17);
});

test('getLeadingDimCount dims dead leading zeroes cleanly', () => {
  assert.equal(getLeadingDimCount('00:46'), 3);
  assert.equal(getLeadingDimCount('00:05'), 3);
  assert.equal(getLeadingDimCount('05:12'), 1);
  assert.equal(getLeadingDimCount('25:00'), 0);
  assert.equal(getLeadingDimCount('60:00'), 0);
});

test('computeFocusRulerMetrics reports final minute, paused progress, and thumb position', () => {
  const finalMin = computeFocusRulerMetrics(46, 25);
  assert.equal(finalMin.isFinalMinute, true);
  assert.equal(finalMin.isPausedWithProgress, true);
  assert.equal(finalMin.isCompleted, false);
  assert.ok(finalMin.thumbPercent > 1.2 && finalMin.thumbPercent < 1.35);

  const fresh = computeFocusRulerMetrics(25 * 60, 25);
  assert.equal(fresh.isFinalMinute, false);
  assert.equal(fresh.isPausedWithProgress, false);
  assert.equal(fresh.selectedTick, 25);
  assert.equal(fresh.isPresetTick, true);
  assert.equal(fresh.thumbPercent, (25 / 60) * 100);
});
