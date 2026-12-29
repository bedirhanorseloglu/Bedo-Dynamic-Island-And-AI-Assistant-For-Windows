import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { addSingleNotchRects, buildNotchShapeRects } = require('../electron/notch-shape.cjs');

test('buildNotchShapeRects centers the notch within canvasWidth and produces valid rects', () => {
  const { rects, totalWidth, height, offsetX } = buildNotchShapeRects(200, 36, 12, 16, 0, 1040);
  assert.equal(totalWidth, 224);
  assert.equal(height, 36);
  assert.equal(offsetX, Math.round((1040 - 224) / 2));
  assert.ok(rects.length > 0);
  for (const r of rects) {
    assert.ok(r.width > 0 && r.height > 0);
  }
});

test('buildNotchShapeRects adds detached droplet rects when droplet > 0.05', () => {
  const withoutDroplet = buildNotchShapeRects(200, 36, 12, 16, 0, 1040);
  const withDroplet = buildNotchShapeRects(200, 36, 12, 16, 1, 1040);
  assert.ok(withDroplet.rects.length > withoutDroplet.rects.length);
});

test('addSingleNotchRects handles compact pill dimensions without negative rows', () => {
  const rects = [];
  addSingleNotchRects(rects, 10, 40, 20, 6, 10);
  assert.ok(rects.length > 0);
  assert.ok(rects.every((r) => r.width > 0 && r.height > 0));
});
