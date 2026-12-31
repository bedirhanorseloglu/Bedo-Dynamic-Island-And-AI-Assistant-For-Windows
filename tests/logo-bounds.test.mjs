import test from 'node:test';
import assert from 'node:assert/strict';
import { logoBounds } from '../src/notifications/logoBounds.mjs';

test('trims asymmetric padding and faint shadows around a rectangular logo', () => {
  const pixels = new Uint8Array(6 * 4 * 4);
  pixels[3] = 8;
  for (const i of [7, 16]) pixels[i * 4 + 3] = 255;
  assert.deepEqual(logoBounds(pixels, 6, 4), [1, 1, 4, 2]);
});

test('handles blank and full icons', () => {
  const pixels = new Uint8Array(16);
  assert.equal(logoBounds(pixels, 2, 2), null);
  assert.deepEqual(logoBounds(pixels.fill(255), 2, 2), [0, 0, 2, 2]);
});
