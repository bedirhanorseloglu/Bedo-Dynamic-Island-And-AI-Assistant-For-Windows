import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClockRenderTokens,
  shouldUseProportionalClockGroups,
} from '../src/components/clock/heroClockLayout.mjs';

test('shouldUseProportionalClockGroups enables grouping only for static HH:MM hero clocks', () => {
  assert.equal(shouldUseProportionalClockGroups({ timeStr: '22:42' }), true);
  assert.equal(shouldUseProportionalClockGroups({ timeStr: '9:05' }), true);
  assert.equal(shouldUseProportionalClockGroups({ size: 'focus', timeStr: '25:00' }), false);
  assert.equal(shouldUseProportionalClockGroups({ animateDigits: true, timeStr: '22:42' }), false);
  assert.equal(shouldUseProportionalClockGroups({ dimPrefixCount: 1, timeStr: '05:00' }), false);
  assert.equal(shouldUseProportionalClockGroups({ timeStr: '22:42:15' }), false);
});

test('buildClockRenderTokens groups hour/minute runs when proportional mode is enabled', () => {
  assert.deepEqual(
    buildClockRenderTokens('22:42', { useProportionalGroups: true }),
    [
      { type: 'group', value: '22', startIndex: 0 },
      { type: 'colon', value: ':', index: 2 },
      { type: 'group', value: '42', startIndex: 3 },
    ]
  );

  assert.deepEqual(
    buildClockRenderTokens('22:42', { useProportionalGroups: false }),
    [
      { type: 'digit', value: '2', index: 0 },
      { type: 'digit', value: '2', index: 1 },
      { type: 'colon', value: ':', index: 2 },
      { type: 'digit', value: '4', index: 3 },
      { type: 'digit', value: '2', index: 4 },
    ]
  );
});
