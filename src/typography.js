export const CLOCK_FONT_OPTIONS = [
  {
    id: 'sf-pro',
    name: 'SF Pro',
    family: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', 'Inter', 'Segoe UI', system-ui, sans-serif",
    google: 'Inter:wght@400;500;600;700',
    weight: 700,
    capRatio: 0.728,
    scaleAdjust: 0.98,
    digitGap: '-0.04em',
    colonGap: '0.0376em',
    colonDots: { width: '0.108em', height: '0.108em', gap: '0.1512em', radius: '50%' },
    colonOffsetY: '0em',
    pillFontSize: '17px',
  },
  {
    id: 'oswald',
    name: 'Oswald',
    family: "'Oswald', sans-serif",
    google: 'Oswald:wght@500;600;700',
    weight: 600,
    capRatio: 0.81,
    scaleAdjust: 0.88,
    digitGap: '-0.015em',
    colonGap: '0.0328em',
    colonDots: { width: '0.088em', height: '0.115em', gap: '0.1764em', radius: '48%' },
    colonOffsetY: '0em',
    pillFontSize: '19px',
  },
  {
    id: 'space-grotesk',
    name: 'Space Grotesk',
    family: "'Space Grotesk', sans-serif",
    google: 'Space+Grotesk:wght@500;600;700',
    weight: 700,
    capRatio: 0.7,
    scaleAdjust: 1.02,
    digitGap: '-0.045em',
    colonGap: '0.0352em',
    colonDots: { width: '0.101em', height: '0.101em', gap: '0.1476em', radius: '40%' },
    colonOffsetY: '0em',
    pillFontSize: '17px',
  },
  {
    id: 'jetbrains',
    name: 'JetBrains Mono',
    family: "'JetBrains Mono', monospace",
    google: 'JetBrains+Mono:wght@400;500;600;700',
    isMono: true,
    weight: 700,
    capRatio: 0.73,
    scaleAdjust: 0.97,
    digitGap: '-0.045em',
    colonGap: '0.0232em',
    colonDots: { width: '0.099em', height: '0.099em', gap: '0.1602em', radius: '34%' },
    colonOffsetY: '0em',
    pillFontSize: '16px',
  },
  {
    id: 'rubik',
    name: 'Rubik',
    family: "'Rubik', sans-serif",
    google: 'Rubik:wght@400;500;600;700',
    weight: 600,
    capRatio: 0.7,
    scaleAdjust: 1.02,
    digitGap: '-0.035em',
    colonGap: '0.036em',
    colonDots: { width: '0.111em', height: '0.111em', gap: '0.1422em', radius: '47%' },
    colonOffsetY: '0em',
    pillFontSize: '17px',
  },
  {
    id: 'lora',
    name: 'Lora',
    family: "'Lora', Georgia, serif",
    google: 'Lora:wght@600;700',
    weight: 700,
    capRatio: 0.7,
    scaleAdjust: 1.02,
    digitGap: '-0.025em',
    colonGap: '0.0416em',
    colonDots: { width: '0.087em', height: '0.094em', gap: '0.1566em', radius: '50%' },
    colonOffsetY: '0em',
    pillFontSize: '18px',
  },
];

export const TEXT_FONT_OPTIONS = [
  {
    id: 'inter',
    name: 'Inter',
    family: "'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, system-ui, sans-serif",
    google: 'Inter:wght@400;500;600;700',
  },
  {
    id: 'sf-pro',
    name: 'SF Pro',
    family: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'SF Pro Display', 'Segoe UI', system-ui, sans-serif",
    google: null,
  },
  {
    id: 'plus-jakarta',
    name: 'Plus Jakarta Sans',
    family: "'Plus Jakarta Sans', 'Inter', 'Segoe UI', sans-serif",
    google: 'Plus+Jakarta+Sans:wght@400;500;600;700',
  },
  {
    id: 'dm-sans',
    name: 'DM Sans',
    family: "'DM Sans', 'Inter', 'Segoe UI', sans-serif",
    google: 'DM+Sans:wght@400;500;600;700',
  },
  {
    id: 'rubik',
    name: 'Rubik',
    family: "'Rubik', 'Inter', 'Segoe UI', sans-serif",
    google: 'Rubik:wght@400;500;600;700',
  },
  {
    id: 'jetbrains',
    name: 'JetBrains Mono',
    family: "'JetBrains Mono', monospace",
    google: 'JetBrains+Mono:wght@400;500;600;700',
  },
];

export const CLOCK_FONT_FAMILIES = CLOCK_FONT_OPTIONS.map((option) => option.family);
export const DEFAULT_TEXT_FONT_INDEX = 0; // Inter
export const DEFAULT_CLOCK_FONT_INDEX = 0; // SF Pro
export const TYPOGRAPHY_STORAGE_KEY = 'twocode-typography-preferences';
export const CLOCK_STORAGE_KEY = 'twocode-clock-preferences';
export const CODE_FONT_FAMILY = "'JetBrains Mono', monospace";

export function normalizeFontIndex(value, count, fallback = 0) {
  const index = Number(value);
  return Number.isInteger(index) && index >= 0 && index < count ? index : fallback;
}

export function getClockFontOption(fontIndex) {
  return CLOCK_FONT_OPTIONS[normalizeFontIndex(fontIndex, CLOCK_FONT_OPTIONS.length, DEFAULT_CLOCK_FONT_INDEX)];
}

export function getTextFontOption(fontIndex) {
  return TEXT_FONT_OPTIONS[normalizeFontIndex(fontIndex, TEXT_FONT_OPTIONS.length, DEFAULT_TEXT_FONT_INDEX)];
}

export function resolveStoredFontIndex(stored, options, fallback, idKey, indexKey) {
  if (stored && typeof stored === 'object' && idKey && typeof stored[idKey] === 'string') {
    const byId = options.findIndex((option) => option.id === stored[idKey]);
    if (byId >= 0) return byId;
  }
  const rawIndex = stored && typeof stored === 'object' && indexKey ? stored[indexKey] : undefined;
  return normalizeFontIndex(rawIndex, options.length, fallback);
}

export function getGoogleFontFamilies() {
  const byBaseFamily = new Map();
  for (const option of [...TEXT_FONT_OPTIONS, ...CLOCK_FONT_OPTIONS]) {
    if (!option.google) continue;
    const baseName = option.google.split(':')[0];
    const existing = byBaseFamily.get(baseName);
    if (!existing || option.google.length > existing.length) {
      byBaseFamily.set(baseName, option.google);
    }
  }
  return [...byBaseFamily.values()];
}

export function readTypographyPreferences() {
  try {
    const stored = JSON.parse(localStorage.getItem(TYPOGRAPHY_STORAGE_KEY) || '{}');
    return {
      textFontIndex: resolveStoredFontIndex(
        stored,
        TEXT_FONT_OPTIONS,
        DEFAULT_TEXT_FONT_INDEX,
        'textFontId',
        'textFontIndex'
      ),
    };
  } catch {
    return { textFontIndex: DEFAULT_TEXT_FONT_INDEX };
  }
}

export function applyTypographyTokens({
  textFontIndex = DEFAULT_TEXT_FONT_INDEX,
  numberFontIndex = DEFAULT_CLOCK_FONT_INDEX,
} = {}) {
  if (typeof document === 'undefined') return;
  const text = getTextFontOption(textFontIndex);
  const number = getClockFontOption(numberFontIndex);
  const root = document.documentElement;
  root.style.setProperty('--font-family-ui', text.family);
  root.style.setProperty('--font-family-display', text.family);
  root.style.setProperty('--font-family-body', text.family);
  root.style.setProperty('--font-family-support', text.family);
  root.style.setProperty('--font-family-label', text.family);
  root.style.setProperty('--font-family-code', CODE_FONT_FAMILY);
  root.style.setProperty('--font-family-number', number.family);
  root.style.setProperty('--clock-number-font', number.family);
  root.dataset.textFont = text.id;
  root.dataset.numberFont = number.id;
}

export function loadTypographyFonts() {
  if (typeof document === 'undefined') return;
  const families = getGoogleFontFamilies();
  if (!document.querySelector('link[data-twocode-font-preconnect]')) {
    const preconnect = document.createElement('link');
    preconnect.rel = 'preconnect';
    preconnect.href = 'https://fonts.googleapis.com';
    preconnect.dataset.twocodeFontPreconnect = 'true';
    document.head.appendChild(preconnect);
    const fontsPreconnect = document.createElement('link');
    fontsPreconnect.rel = 'preconnect';
    fontsPreconnect.href = 'https://fonts.gstatic.com';
    fontsPreconnect.crossOrigin = 'anonymous';
    fontsPreconnect.dataset.twocodeFontPreconnect = 'true';
    document.head.appendChild(fontsPreconnect);
  }
  if (document.querySelector('link[data-twocode-fonts]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?${families.map((family) => `family=${family}`).join('&')}&display=swap`;
  link.dataset.twocodeFonts = 'true';
  document.head.appendChild(link);
}

export function initializeTypography() {
  loadTypographyFonts();
  let clockFontIndex = DEFAULT_CLOCK_FONT_INDEX;
  try {
    const storedClock = JSON.parse(localStorage.getItem(CLOCK_STORAGE_KEY) || '{}');
    clockFontIndex = resolveStoredFontIndex(
      storedClock,
      CLOCK_FONT_OPTIONS,
      DEFAULT_CLOCK_FONT_INDEX,
      'fontId',
      'fontIndex'
    );
  } catch { /* Keep the default numeric font. */ }
  applyTypographyTokens({ ...readTypographyPreferences(), numberFontIndex: clockFontIndex });
}
