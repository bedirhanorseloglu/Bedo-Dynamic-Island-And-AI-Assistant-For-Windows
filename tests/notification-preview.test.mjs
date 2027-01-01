import test from 'node:test';
import assert from 'node:assert/strict';
import { readerHeight, revealOffset } from '../src/notifications/previewBounds.mjs';

test('message fits five complete lines in the standard island and up to six in taller ones', () => {
  assert.equal(readerHeight(256, 49, 42), 90);
  assert.equal(readerHeight(400, 49, 42), 108);
  assert.equal(readerHeight(140, 49, 42), 18);
});

test('only scroll as far as needed to reveal the expanded row', () => {
  assert.equal(revealOffset(0, 132, 0, 147), 0);
  assert.equal(revealOffset(65, 132, 0, 147), 50);
  assert.equal(revealOffset(65, 132, 75, 147), -10);
  assert.equal(revealOffset(65, 132, 0, 100), 65);
});
