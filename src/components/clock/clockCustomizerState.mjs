import { DEFAULT_CLOCK_FONT_INDEX, DEFAULT_TEXT_FONT_INDEX } from '../../typography.js';
import { DEFAULT_CLOCK_SIZE_PERCENT } from './clockScale.mjs';

export const CLOCK_CUSTOMIZER_TABS = ['numeral', 'text', 'color', 'format'];

export const CLOCK_COLOR_PRESETS = [
  { id: 'white', hex: '#ffffff' },
  { id: 'blush', hex: '#f4bfd4' },
  { id: 'coral', hex: '#f0687e' },
  { id: 'amber', hex: '#f2a359' },
  { id: 'gold', hex: '#f7dc6f' },
  { id: 'mint', hex: '#76e094' },
  { id: 'sky', hex: '#6dd5fa' },
  { id: 'cobalt', hex: '#8ab4f8' },
  { id: 'lavender', hex: '#c2a5f9' },
];

export const CLOCK_DEFAULT_PREFERENCES = Object.freeze({
  fontIndex: DEFAULT_CLOCK_FONT_INDEX,
  textFontIndex: DEFAULT_TEXT_FONT_INDEX,
  sizePercent: DEFAULT_CLOCK_SIZE_PERCENT,
  color: '#ffffff',
  userPickedClockColor: false,
  clock24Hour: true,
});

export function normalizeCustomizerTab(tab) {
  return CLOCK_CUSTOMIZER_TABS.includes(tab) ? tab : 'numeral';
}

export function resolveClockColorSelection({ clockColor, userPickedClockColor } = {}) {
  if (!userPickedClockColor) {
    return { mode: 'adaptive', presetId: null, hex: null };
  }
  const normalizedHex = String(clockColor || '#ffffff').trim().toLowerCase();
  const match = CLOCK_COLOR_PRESETS.find((preset) => preset.hex.toLowerCase() === normalizedHex);
  if (match) {
    return { mode: 'preset', presetId: match.id, hex: match.hex };
  }
  return { mode: 'custom', presetId: null, hex: normalizedHex };
}

export function isClockCustomized({
  clockFontIndex,
  textFontIndex = CLOCK_DEFAULT_PREFERENCES.textFontIndex,
  clockSizePercent,
  userPickedClockColor,
  clock24Hour,
} = {}) {
  return (
    Number(clockFontIndex) !== CLOCK_DEFAULT_PREFERENCES.fontIndex ||
    Number(textFontIndex) !== CLOCK_DEFAULT_PREFERENCES.textFontIndex ||
    Number(clockSizePercent) !== CLOCK_DEFAULT_PREFERENCES.sizePercent ||
    Boolean(userPickedClockColor) !== CLOCK_DEFAULT_PREFERENCES.userPickedClockColor ||
    Boolean(clock24Hour) !== CLOCK_DEFAULT_PREFERENCES.clock24Hour
  );
}

export function getNextClockFontIndex(currentIndex, delta, count) {
  const safeCount = Number(count);
  if (!Number.isFinite(safeCount) || safeCount <= 0) return 0;
  const safeCurrent = Number.isFinite(Number(currentIndex)) ? Math.trunc(Number(currentIndex)) : 0;
  const safeDelta = Number.isFinite(Number(delta)) ? Math.trunc(Number(delta)) : 0;
  return (((safeCurrent + safeDelta) % safeCount) + safeCount) % safeCount;
}

export function getPickerIndex(key, index, count) {
  if (count <= 0) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key !== 'ArrowLeft' && key !== 'ArrowRight') return null;
  return getNextClockFontIndex(index, key === 'ArrowRight' ? 1 : -1, count);
}

export function formatActiveTabSummary({
  activeTab,
  fontName,
  textFontName,
  sizePercent,
  colorSelection,
  clock24Hour,
  t,
}) {
  const tab = normalizeCustomizerTab(activeTab);
  if (tab === 'numeral') {
    return `${fontName || ''} · ${sizePercent}%`;
  }
  if (tab === 'text') {
    return `${textFontName || ''}`;
  }
  if (tab === 'color') {
    if (!colorSelection || colorSelection.mode === 'adaptive') {
      return t('customizer.adaptiveShort');
    }
    if (colorSelection.mode === 'preset' && colorSelection.presetId) {
      return t(`customizer.color.${colorSelection.presetId}`);
    }
    return `${t('customizer.customShort')} · ${(colorSelection.hex || '').toUpperCase()}`;
  }
  return clock24Hour ? t('customizer.24h') : t('customizer.12h');
}
