import test from 'node:test';
import assert from 'node:assert/strict';
import { previewFonts } from '../src/settings/typographyPreview.mjs';
import { CLOCK_FONT_OPTIONS, TEXT_FONT_OPTIONS, DEFAULT_CLOCK_FONT_INDEX, DEFAULT_TEXT_FONT_INDEX } from '../src/typography.js';

test('trying another typeface changes only the requested sample', () => {
  const saved = previewFonts(1, 3);
  for (const [index, text] of TEXT_FONT_OPTIONS.entries()) {
    assert.deepEqual(previewFonts(1, 3, { kind: 'text', index }), { text, clock: saved.clock });
  }
  for (const [index, clock] of CLOCK_FONT_OPTIONS.entries()) {
    assert.deepEqual(previewFonts(1, 3, { kind: 'clock', index }), { text: saved.text, clock });
  }
  assert.deepEqual(previewFonts(1, 3, null), saved);
});

test('invalid preferences fall back and invalid previews keep the saved pair', () => {
  assert.deepEqual(previewFonts(-1, 999), {
    text: TEXT_FONT_OPTIONS[DEFAULT_TEXT_FONT_INDEX],
    clock: CLOCK_FONT_OPTIONS[DEFAULT_CLOCK_FONT_INDEX],
  });
  assert.deepEqual(previewFonts(3, 1, { kind: 'clock', index: 99 }), previewFonts(3, 1));
});
