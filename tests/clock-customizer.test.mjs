import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLOCK_COLOR_PRESETS,
  CLOCK_CUSTOMIZER_TABS,
  CLOCK_DEFAULT_PREFERENCES,
  formatActiveTabSummary,
  getNextClockFontIndex,
  isClockCustomized,
  normalizeCustomizerTab,
  resolveClockColorSelection,
} from '../src/components/clock/clockCustomizerState.mjs';
import { createTranslator } from '../src/i18n/index.js';

test('normalizeCustomizerTab keeps valid tabs and falls back to numeral', () => {
  assert.deepEqual(CLOCK_CUSTOMIZER_TABS, ['numeral', 'text', 'color', 'format']);
  for (const tab of CLOCK_CUSTOMIZER_TABS) {
    assert.equal(normalizeCustomizerTab(tab), tab);
  }
  assert.equal(normalizeCustomizerTab('invalid'), 'numeral');
  assert.equal(normalizeCustomizerTab(null), 'numeral');
  assert.equal(normalizeCustomizerTab(undefined), 'numeral');
});

test('resolveClockColorSelection distinguishes adaptive, preset (case-insensitive), and custom colors', () => {
  assert.deepEqual(
    resolveClockColorSelection({ clockColor: '#ffffff', userPickedClockColor: false }),
    { mode: 'adaptive', presetId: null, hex: null }
  );

  assert.deepEqual(
    resolveClockColorSelection({ clockColor: '#FFFFFF', userPickedClockColor: true }),
    { mode: 'preset', presetId: 'white', hex: '#ffffff' }
  );

  assert.deepEqual(
    resolveClockColorSelection({ clockColor: '#c2a5f9', userPickedClockColor: true }),
    { mode: 'preset', presetId: 'lavender', hex: '#c2a5f9' }
  );

  assert.deepEqual(
    resolveClockColorSelection({ clockColor: ' #12AB34 ', userPickedClockColor: true }),
    { mode: 'custom', presetId: null, hex: '#12ab34' }
  );

  assert.equal(CLOCK_COLOR_PRESETS.length, 9);
});

test('isClockCustomized returns false on defaults and true when any single field changes', () => {
  const base = {
    clockFontIndex: CLOCK_DEFAULT_PREFERENCES.fontIndex,
    textFontIndex: CLOCK_DEFAULT_PREFERENCES.textFontIndex,
    clockSizePercent: CLOCK_DEFAULT_PREFERENCES.sizePercent,
    userPickedClockColor: CLOCK_DEFAULT_PREFERENCES.userPickedClockColor,
    clock24Hour: CLOCK_DEFAULT_PREFERENCES.clock24Hour,
    clockShowSeconds: CLOCK_DEFAULT_PREFERENCES.clockShowSeconds,
  };

  assert.equal(isClockCustomized(base), false);
  assert.equal(isClockCustomized({ ...base, clockFontIndex: base.clockFontIndex + 1 }), true);
  assert.equal(isClockCustomized({ ...base, textFontIndex: base.textFontIndex + 1 }), true);
  assert.equal(isClockCustomized({ ...base, clockSizePercent: 80 }), true);
  assert.equal(isClockCustomized({ ...base, userPickedClockColor: true }), true);
  assert.equal(isClockCustomized({ ...base, clock24Hour: false }), true);
  assert.equal(isClockCustomized({ ...base, clockShowSeconds: true }), true);
});

test('getNextClockFontIndex wraps cleanly in both directions', () => {
  assert.equal(getNextClockFontIndex(0, -1, 6), 5);
  assert.equal(getNextClockFontIndex(5, 1, 6), 0);
  assert.equal(getNextClockFontIndex(2, 1, 6), 3);
  assert.equal(getNextClockFontIndex(0, 1, 0), 0);
});

test('formatActiveTabSummary formats localized summaries in Turkish and English', () => {
  const tTr = createTranslator('Türkçe');
  const tEn = createTranslator('English');

  assert.equal(
    formatActiveTabSummary({
      activeTab: 'numeral',
      fontName: 'SF Pro',
      textFontName: 'Inter',
      sizePercent: 85,
      colorSelection: { mode: 'adaptive', presetId: null, hex: null },
      clock24Hour: true,
      clockShowSeconds: false,
      t: tTr,
    }),
    'SF Pro · 85%'
  );

  assert.equal(
    formatActiveTabSummary({
      activeTab: 'text',
      fontName: 'SF Pro',
      textFontName: 'Plus Jakarta Sans',
      sizePercent: 100,
      colorSelection: { mode: 'adaptive', presetId: null, hex: null },
      clock24Hour: true,
      clockShowSeconds: false,
      t: tTr,
    }),
    'Plus Jakarta Sans'
  );

  assert.equal(
    formatActiveTabSummary({
      activeTab: 'color',
      fontName: 'SF Pro',
      sizePercent: 100,
      colorSelection: { mode: 'adaptive', presetId: null, hex: null },
      clock24Hour: true,
      clockShowSeconds: false,
      t: tTr,
    }),
    'Dinamik'
  );

  assert.equal(
    formatActiveTabSummary({
      activeTab: 'color',
      fontName: 'SF Pro',
      sizePercent: 100,
      colorSelection: { mode: 'adaptive', presetId: null, hex: null },
      clock24Hour: true,
      clockShowSeconds: false,
      t: tEn,
    }),
    'Auto'
  );

  assert.equal(
    formatActiveTabSummary({
      activeTab: 'color',
      fontName: 'SF Pro',
      sizePercent: 100,
      colorSelection: { mode: 'preset', presetId: 'lavender', hex: '#c2a5f9' },
      clock24Hour: true,
      clockShowSeconds: false,
      t: tTr,
    }),
    'Lavanta'
  );

  assert.equal(
    formatActiveTabSummary({
      activeTab: 'color',
      fontName: 'SF Pro',
      sizePercent: 100,
      colorSelection: { mode: 'custom', presetId: null, hex: '#12ab34' },
      clock24Hour: true,
      clockShowSeconds: false,
      t: tEn,
    }),
    'Custom · #12AB34'
  );

  assert.equal(
    formatActiveTabSummary({
      activeTab: 'format',
      fontName: 'SF Pro',
      sizePercent: 100,
      colorSelection: { mode: 'adaptive', presetId: null, hex: null },
      clock24Hour: true,
      clockShowSeconds: false,
      t: tTr,
    }),
    '24 saat'
  );

  assert.equal(
    formatActiveTabSummary({
      activeTab: 'format',
      fontName: 'SF Pro',
      sizePercent: 100,
      colorSelection: { mode: 'adaptive', presetId: null, hex: null },
      clock24Hour: false,
      clockShowSeconds: true,
      t: tTr,
    }),
    '12 saat · Saniye'
  );

  assert.equal(
    formatActiveTabSummary({
      activeTab: 'format',
      fontName: 'SF Pro',
      sizePercent: 100,
      colorSelection: { mode: 'adaptive', presetId: null, hex: null },
      clock24Hour: false,
      clockShowSeconds: true,
      t: tEn,
    }),
    '12-hour · Seconds'
  );
});
