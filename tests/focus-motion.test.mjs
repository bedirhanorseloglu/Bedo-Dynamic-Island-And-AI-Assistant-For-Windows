import test from 'node:test';
import assert from 'node:assert/strict';
import { changedClockParts } from '../src/components/clock/clockTick.mjs';
import { getLeadingDimCount } from '../src/focus/focusRuler.mjs';

test('countdown keeps unchanged digits steady across minute boundaries', () => {
  assert.deepEqual(changedClockParts('25:00', '24:59', false), [1, 2, 3]);
  assert.deepEqual(changedClockParts('01:00', '00:59', false), [1, 2, 3]);
  assert.equal(getLeadingDimCount('00:59'), 3);
  assert.deepEqual(changedClockParts('00:59', '00:58', false), [3]);
});

test('resuming after a ruler adjustment starts without a digit roll', () => {
  assert.deepEqual(changedClockParts(null, '15:00', false), []);
  assert.deepEqual(changedClockParts('15:00', '15:00', false), []);
});
