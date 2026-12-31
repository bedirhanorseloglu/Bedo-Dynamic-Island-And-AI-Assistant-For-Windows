import test from 'node:test';
import assert from 'node:assert/strict';
import { pageMotion } from '../src/settings/pageMotion.mjs';

test('no movement on first paint, repeated selection or pages outside the sidebar', () => {
  assert.equal(pageMotion(undefined, 40), null);
  assert.equal(pageMotion(40, 40), null);
  assert.equal(pageMotion(40, undefined), null);
});

test('adjacent highlights start at the previous row, content follows navigation direction', () => {
  assert.deepEqual(pageMotion(37, 74), { highlight: -37, content: 5 });
  assert.deepEqual(pageMotion(74, 37), { highlight: 37, content: -5 });
});

test('distant selections travel at most two rows in either direction', () => {
  assert.equal(pageMotion(0, 550).highlight, -74);
  assert.equal(pageMotion(550, 0).highlight, 74);
});
