import test from 'node:test';
import assert from 'node:assert/strict';
import { dockTransit } from '../src/island/dockMotion.mjs';

test('selection stretches symmetrically without drifting past the midpoint', () => {
  const a = { left: 0, width: 68 };
  const b = { left: 248, width: 94 };
  const { middle, duration } = dockTransit(a, b);
  assert.deepEqual(dockTransit(b, a), { middle, duration });
  assert.equal(middle.left + middle.width / 2, (34 + 295) / 2);
  assert.equal(middle.width, 95);
  assert.equal(duration, 310);
});

test('mid-flight changes start at fractional positions and adapt to label width', () => {
  const from = { left: 28.5, width: 79.5 };
  const to = { left: 0, width: 62 };
  const { middle, duration } = dockTransit(from, to);
  assert.equal(middle.left + middle.width / 2, (68.25 + 31) / 2);
  assert.ok(duration < 270);
});

test('first render, hidden content, repeated selection and reduced motion stay still', () => {
  const tab = { left: 0, width: 62 };
  assert.equal(dockTransit(null, tab), null);
  assert.equal(dockTransit(tab, null), null);
  assert.equal(dockTransit(tab, tab), null);
  assert.equal(dockTransit(tab, { left: 42, width: 0 }), null);
  assert.equal(dockTransit(tab, { left: 32, width: 82 }, true), null);
});
