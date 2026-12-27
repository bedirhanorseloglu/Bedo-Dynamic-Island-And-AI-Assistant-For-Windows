export const DEFAULT_CLOCK_SIZE_PERCENT = 100;
export const MIN_HERO_CLOCK_PX = 76;
export const MAX_HERO_CLOCK_PX = 160;

const LEGACY_MIN_SCALE = 0.78;
const LEGACY_MAX_SCALE = 1;

export function normalizeClockSizePercent(value, fallback = DEFAULT_CLOCK_SIZE_PERCENT) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(100, Math.max(0, Math.round(num)));
}

export function legacyScaleToPercent(scale, fallback = DEFAULT_CLOCK_SIZE_PERCENT) {
  const num = Number(scale);
  if (!Number.isFinite(num)) return fallback;
  if (num > 1) return normalizeClockSizePercent(num, fallback);
  const clamped = Math.min(LEGACY_MAX_SCALE, Math.max(LEGACY_MIN_SCALE, num));
  return normalizeClockSizePercent(((clamped - LEGACY_MIN_SCALE) / (LEGACY_MAX_SCALE - LEGACY_MIN_SCALE)) * 100, fallback);
}

export function percentToLegacyScale(percent) {
  const pct = normalizeClockSizePercent(percent);
  return Number((LEGACY_MIN_SCALE + (pct / 100) * (LEGACY_MAX_SCALE - LEGACY_MIN_SCALE)).toFixed(3));
}

export function resolveStoredClockSizePercent(stored) {
  if (stored && typeof stored === 'object') {
    if (stored.sizePercent !== undefined && stored.sizePercent !== null && stored.sizePercent !== '') {
      const num = Number(stored.sizePercent);
      if (Number.isFinite(num)) return normalizeClockSizePercent(num);
    }
    if (stored.scale !== undefined && stored.scale !== null && stored.scale !== '') {
      const num = Number(stored.scale);
      if (Number.isFinite(num)) return legacyScaleToPercent(num);
    }
  }
  return DEFAULT_CLOCK_SIZE_PERCENT;
}

export function computeHeroClockFontSizePx({
  sizePercent = DEFAULT_CLOCK_SIZE_PERCENT,
  fontScaleAdjust = 1,
  charCount = 5,
  hasSuffix = false,
} = {}) {
  const pct = normalizeClockSizePercent(sizePercent);
  const base = MIN_HERO_CLOCK_PX + (pct / 100) * (MAX_HERO_CLOCK_PX - MIN_HERO_CLOCK_PX);
  const lengthFactor = Number(charCount) >= 7 ? 0.72 : 1;
  const suffixFactor = hasSuffix ? 0.88 : 1;
  const adjust = Number(fontScaleAdjust);
  const safeAdjust = Number.isFinite(adjust) && adjust > 0 ? adjust : 1;
  return Math.round(base * safeAdjust * lengthFactor * suffixFactor);
}
