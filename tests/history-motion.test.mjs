import test from 'node:test';
import assert from 'node:assert/strict';
import { historyCardMotion } from '../src/notifications/historyMotion.mjs';

test('single dismissal starts immediately and shifts sideways', () => {
  const exit = historyCardMotion(8, false).variants.removed(false);
  assert.equal(exit.transition.delay, 0);
  assert.ok(exit.x > 0);
  assert.equal(exit.pointerEvents, 'none');
});

test('bulk dismissal is staggered but bounded for long histories', () => {
  const exit = index => historyCardMotion(index, false).variants.removed(true);
  assert.ok(exit(0).transition.delay < exit(1).transition.delay);
  assert.equal(exit(3).transition.delay, exit(250).transition.delay);
  assert.ok(exit(250).transition.delay + exit(250).transition.duration < .25);
  assert.equal(exit(1).x, 0);
});

test('reduced motion skips entry, exit and layout animation', () => {
  const card = historyCardMotion(1, true);
  assert.equal(card.initial, false);
  assert.equal(card.layout, false);
  assert.equal(card.exit, undefined);
});
