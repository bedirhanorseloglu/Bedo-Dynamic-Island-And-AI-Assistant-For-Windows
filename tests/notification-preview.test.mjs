import test from 'node:test';
import assert from 'node:assert/strict';
import { previewBounds } from '../src/notifications/previewBounds.mjs';

const card = { left: 120, width: 340, top: 330, bottom: 390 };

test('long previews use the larger space above a low row', () => {
  assert.deepEqual(previewBounds(card, 500, 550), {
    x: 120, y: 324, width: 340, placement: 'top', maxHeight: 300,
  });
});

test('prefer below when it fits and keep narrow windows inset', () => {
  assert.deepEqual(previewBounds(card, 230, 750), {
    x: 10, y: 396, width: 210, placement: 'bottom', maxHeight: 300,
  });
});

test('small windows never force a minimum height outside the viewport', () => {
  assert.equal(previewBounds({ ...card, top: 50, bottom: 110 }, 400, 190).maxHeight, 64);
});
