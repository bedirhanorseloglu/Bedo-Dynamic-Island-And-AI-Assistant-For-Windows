import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLOCK_FONT_OPTIONS,
  TEXT_FONT_OPTIONS,
  DEFAULT_CLOCK_FONT_INDEX,
  DEFAULT_TEXT_FONT_INDEX,
  getClockFontOption,
  getTextFontOption,
  getGoogleFontFamilies,
  normalizeFontIndex,
  resolveStoredFontIndex,
} from '../src/typography.js';

test('curated clock and text font lists exclude removed fonts', () => {
  const clockIds = CLOCK_FONT_OPTIONS.map((f) => f.id);
  const textIds = TEXT_FONT_OPTIONS.map((f) => f.id);

  assert.equal(CLOCK_FONT_OPTIONS.length, 6);
  assert.equal(TEXT_FONT_OPTIONS.length, 6);

  for (const removed of ['caveat', 'cormorant', 'playfair']) {
    assert.ok(!clockIds.includes(removed), `clock fonts should not include ${removed}`);
    assert.ok(!textIds.includes(removed), `text fonts should not include ${removed}`);
  }
  assert.ok(!textIds.includes('oswald'), 'text fonts should not include display-only oswald');
  assert.equal(CLOCK_FONT_OPTIONS[DEFAULT_CLOCK_FONT_INDEX].id, 'sf-pro');
  assert.equal(TEXT_FONT_OPTIONS[DEFAULT_TEXT_FONT_INDEX].id, 'inter');
});

test('clock separators scale with the numeral height and keep clear space', () => {
  for (const { id, colonDots, capRatio } of CLOCK_FONT_OPTIONS) {
    const { width, height, gap, radius } = colonDots;
    for (const size of [width, height, gap]) assert.match(size, /^0\.\d+em$/, id);
    const span = (2 * parseFloat(height) + parseFloat(gap)) / capRatio;
    assert.ok(span >= 0.49 && span <= 0.53, id);
    assert.ok(parseFloat(width) <= parseFloat(height), id);
    assert.ok(parseFloat(radius) >= 30 && parseFloat(radius) <= 50, id);
  }
});

test('every clock font defines complete optical alignment metrics', () => {
  for (const font of CLOCK_FONT_OPTIONS) {
    assert.equal(typeof font.weight, 'number');
    assert.ok(font.weight >= 400 && font.weight <= 800, `valid weight for ${font.id}`);
    assert.equal(typeof font.scaleAdjust, 'number');
    assert.ok(font.scaleAdjust > 0.7 && font.scaleAdjust <= 1.1, `valid scaleAdjust for ${font.id}`);
    assert.match(font.digitGap, /^-?[\d.]+em$/);
    assert.ok(parseFloat(font.digitGap) <= 0, `digitGap should be tightened (<= 0em) for ${font.id}, got ${font.digitGap}`);
    assert.match(font.colonGap, /^[\d.]+em$/);
    assert.ok(
      parseFloat(font.colonGap) > 0 && parseFloat(font.colonGap) <= 0.08,
      `colonGap should stay compact (0 < gap <= 0.08em) for ${font.id}, got ${font.colonGap}`
    );
    assert.match(font.colonOffsetY, /^-?[\d.]+em$/);
    assert.match(font.pillFontSize, /^\d+px$/);
  }

  const monoFonts = CLOCK_FONT_OPTIONS.filter((f) => f.isMono).map((f) => f.id);
  assert.deepEqual(monoFonts, ['jetbrains']);

  const effectiveCaps = CLOCK_FONT_OPTIONS.map((f) => {
    assert.equal(typeof f.capRatio, 'number', `capRatio required for ${f.id}`);
    assert.ok(f.capRatio > 0.5 && f.capRatio < 1, `valid capRatio for ${f.id}`);
    return f.scaleAdjust * f.capRatio;
  });
  const spread = Math.max(...effectiveCaps) - Math.min(...effectiveCaps);
  assert.ok(spread <= 0.015, `effective cap heights should match within 0.015, got ${spread.toFixed(4)}`);
});

test('getGoogleFontFamilies deduplicates base font families', () => {
  const families = getGoogleFontFamilies();
  const baseNames = families.map((entry) => entry.split(':')[0]);
  assert.equal(baseNames.length, new Set(baseNames).size);
  assert.ok(baseNames.includes('Inter'));
  assert.ok(baseNames.includes('Oswald'));
  assert.ok(baseNames.includes('Space+Grotesk'));
  assert.ok(baseNames.includes('Rubik'));
  assert.ok(baseNames.includes('Lora'));
  assert.ok(baseNames.includes('Plus+Jakarta+Sans'));
  assert.ok(baseNames.includes('DM+Sans'));
  assert.ok(baseNames.includes('JetBrains+Mono'));
});

test('font helpers normalize and resolve stored preferences safely', () => {
  assert.equal(normalizeFontIndex(99, 6, 1), 1);
  assert.equal(normalizeFontIndex(-1, 6, 1), 1);
  assert.equal(normalizeFontIndex('3', 6, 1), 3);

  assert.equal(getClockFontOption(99).id, 'sf-pro');
  assert.equal(getClockFontOption(0).id, 'sf-pro');
  assert.equal(getTextFontOption(99).id, 'inter');
  assert.equal(getTextFontOption(2).id, 'plus-jakarta');

  // fontId takes precedence over stale fontIndex
  assert.equal(
    resolveStoredFontIndex({ fontId: 'rubik', fontIndex: 0 }, CLOCK_FONT_OPTIONS, DEFAULT_CLOCK_FONT_INDEX, 'fontId', 'fontIndex'),
    4
  );
  // unknown fontId falls back to valid index
  assert.equal(
    resolveStoredFontIndex({ fontId: 'caveat', fontIndex: 2 }, CLOCK_FONT_OPTIONS, DEFAULT_CLOCK_FONT_INDEX, 'fontId', 'fontIndex'),
    2
  );
  // invalid stored payload falls back to default
  assert.equal(
    resolveStoredFontIndex({ fontId: 'caveat', fontIndex: 99 }, CLOCK_FONT_OPTIONS, DEFAULT_CLOCK_FONT_INDEX, 'fontId', 'fontIndex'),
    DEFAULT_CLOCK_FONT_INDEX
  );
});
