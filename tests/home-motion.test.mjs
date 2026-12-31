import test from 'node:test';
import assert from 'node:assert/strict';
import { changedClockParts } from '../src/components/clock/clockTick.mjs';

test('home clock preserves proportional groups and skips separators', () => {
  assert.deepEqual(changedClockParts('09:41', '09:42', true), [1]);
  assert.deepEqual(changedClockParts('23:59', '00:00', true), [0, 1]);
  assert.deepEqual(changedClockParts('09:41:59', '09:42:00', false), [3, 4, 5]);
});

test('opening, format changes and unchanged times stay still', () => {
  for (const before of [null, '09:41', '9:41', '09:41:00', '--:--']) {
    assert.deepEqual(changedClockParts(before, '09:41', true), []);
  }
});
