import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CLOCK_SIZE_PERCENT,
  MAX_HERO_CLOCK_PX,
  MIN_HERO_CLOCK_PX,
  computeHeroClockFontSizePx,
  legacyScaleToPercent,
  normalizeClockSizePercent,
  percentToLegacyScale,
  resolveStoredClockSizePercent,
} from '../src/components/clock/clockScale.mjs';

test('normalizeClockSizePercent clamps to [0, 100], rounds, and handles invalid inputs', () => {
  assert.equal(normalizeClockSizePercent(0), 0);
  assert.equal(normalizeClockSizePercent(100), 100);
  assert.equal(normalizeClockSizePercent(-15), 0);
  assert.equal(normalizeClockSizePercent(145), 100);
  assert.equal(normalizeClockSizePercent(42.6), 43);
  assert.equal(normalizeClockSizePercent('NaN', 80), 80);
  assert.equal(normalizeClockSizePercent(undefined), DEFAULT_CLOCK_SIZE_PERCENT);
});

test('resolveStoredClockSizePercent prefers sizePercent and migrates legacy scale values', () => {
  assert.equal(resolveStoredClockSizePercent({ sizePercent: 0, scale: 1 }), 0);
  assert.equal(resolveStoredClockSizePercent({ sizePercent: 64 }), 64);
  assert.equal(resolveStoredClockSizePercent({ scale: 1 }), 100);
  assert.equal(resolveStoredClockSizePercent({ scale: 0.78 }), 0);
  assert.equal(resolveStoredClockSizePercent({ scale: 0.89 }), 50);
  assert.equal(resolveStoredClockSizePercent({ scale: 55 }), 55);
  assert.equal(resolveStoredClockSizePercent({}), DEFAULT_CLOCK_SIZE_PERCENT);
  assert.equal(resolveStoredClockSizePercent(null), DEFAULT_CLOCK_SIZE_PERCENT);

  assert.equal(legacyScaleToPercent(percentToLegacyScale(0)), 0);
  assert.equal(legacyScaleToPercent(percentToLegacyScale(50)), 50);
  assert.equal(legacyScaleToPercent(percentToLegacyScale(100)), 100);
});

test('computeHeroClockFontSizePx scales monotonically and guards seconds and AM/PM suffix', () => {
  const minPx = computeHeroClockFontSizePx({ sizePercent: 0 });
  const midPx = computeHeroClockFontSizePx({ sizePercent: 50 });
  const maxPx = computeHeroClockFontSizePx({ sizePercent: 100 });

  assert.equal(MIN_HERO_CLOCK_PX, 76);
  assert.equal(MAX_HERO_CLOCK_PX, 160);
  assert.equal(minPx, MIN_HERO_CLOCK_PX);
  assert.equal(maxPx, MAX_HERO_CLOCK_PX);
  assert.ok(minPx < midPx && midPx < maxPx);

  // Font scaleAdjust
  assert.equal(
    computeHeroClockFontSizePx({ sizePercent: 100, fontScaleAdjust: 0.9 }),
    Math.round(MAX_HERO_CLOCK_PX * 0.9)
  );

  // HH:MM:SS guard (charCount >= 7)
  const secondsPx = computeHeroClockFontSizePx({ sizePercent: 100, charCount: 8 });
  assert.equal(secondsPx, Math.round(MAX_HERO_CLOCK_PX * 0.72));
  assert.ok(secondsPx < maxPx);

  // AM/PM suffix guard
  const suffixPx = computeHeroClockFontSizePx({ sizePercent: 100, hasSuffix: true });
  assert.equal(suffixPx, Math.round(MAX_HERO_CLOCK_PX * 0.88));
  assert.ok(suffixPx < maxPx);
});
