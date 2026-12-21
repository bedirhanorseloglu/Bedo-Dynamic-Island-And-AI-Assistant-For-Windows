function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function parseAlpha(raw) {
  if (raw === undefined || raw === null || raw === '') return 1;
  const s = String(raw).trim();
  if (s.endsWith('%')) {
    const pct = Number(s.slice(0, -1));
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return null;
    return pct / 100;
  }
  const num = Number(s);
  if (!Number.isFinite(num) || num < 0 || num > 1) return null;
  return num;
}

function parseRgbChannel(raw) {
  const s = String(raw).trim();
  if (s.endsWith('%')) {
    const pct = Number(s.slice(0, -1));
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return null;
    return Math.round((pct / 100) * 255);
  }
  const num = Number(s);
  if (!Number.isFinite(num) || num < 0 || num > 255) return null;
  return Math.round(num);
}

function parseHexColor(trimmed) {
  const match = trimmed.match(/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (!match) return null;
  const hex = match[1];
  let r;
  let g;
  let b;
  let a = 1;

  if (hex.length === 3 || hex.length === 4) {
    r = parseInt(hex[0] + hex[0], 16);
    g = parseInt(hex[1] + hex[1], 16);
    b = parseInt(hex[2] + hex[2], 16);
    if (hex.length === 4) {
      a = parseInt(hex[3] + hex[3], 16) / 255;
    }
  } else {
    r = parseInt(hex.slice(0, 2), 16);
    g = parseInt(hex.slice(2, 4), 16);
    b = parseInt(hex.slice(4, 6), 16);
    if (hex.length === 8) {
      a = parseInt(hex.slice(6, 8), 16) / 255;
    }
  }
  return { r, g, b, a };
}

function parseRgbColor(trimmed) {
  const match = trimmed.match(/^rgba?\(\s*([^)]+)\s*\)$/i);
  if (!match) return null;
  const inner = match[1].trim();
  const isRgba = /^rgba\(/i.test(trimmed);

  let parts;
  let alphaToken;

  if (inner.includes(',')) {
    parts = inner.split(',').map((p) => p.trim());
    if (parts.length !== 3 && parts.length !== 4) return null;
    if (parts.length === 4) alphaToken = parts[3];
  } else {
    const slashSplit = inner.split('/');
    if (slashSplit.length > 2) return null;
    parts = slashSplit[0].trim().split(/\s+/);
    if (parts.length !== 3) return null;
    if (slashSplit.length === 2) alphaToken = slashSplit[1].trim();
  }

  if (isRgba && alphaToken === undefined && parts.length !== 4) {
    // Allow CSS Color 4 rgba(r g b) or standard 4-arg
    if (parts.length !== 3) return null;
  }

  const r = parseRgbChannel(parts[0]);
  const g = parseRgbChannel(parts[1]);
  const b = parseRgbChannel(parts[2]);
  const a = parseAlpha(alphaToken);
  if (r === null || g === null || b === null || a === null) return null;

  return { r, g, b, a };
}

function parseHue(raw) {
  const s = String(raw).trim().toLowerCase();
  let deg;
  if (s.endsWith('deg')) {
    deg = Number(s.slice(0, -3));
  } else if (s.endsWith('turn')) {
    deg = Number(s.slice(0, -4)) * 360;
  } else if (s.endsWith('rad')) {
    deg = (Number(s.slice(0, -3)) * 180) / Math.PI;
  } else {
    deg = Number(s);
  }
  if (!Number.isFinite(deg)) return null;
  return ((deg % 360) + 360) % 360;
}

function parsePercent(raw) {
  const s = String(raw).trim();
  if (!s.endsWith('%')) return null;
  const val = Number(s.slice(0, -1));
  if (!Number.isFinite(val) || val < 0 || val > 100) return null;
  return val;
}

function hslToRgb(h, s, l) {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (h < 60) {
    r1 = c; g1 = x; b1 = 0;
  } else if (h < 120) {
    r1 = x; g1 = c; b1 = 0;
  } else if (h < 180) {
    r1 = 0; g1 = c; b1 = x;
  } else if (h < 240) {
    r1 = 0; g1 = x; b1 = c;
  } else if (h < 300) {
    r1 = x; g1 = 0; b1 = c;
  } else {
    r1 = c; g1 = 0; b1 = x;
  }

  return {
    r: clamp(Math.round((r1 + m) * 255), 0, 255),
    g: clamp(Math.round((g1 + m) * 255), 0, 255),
    b: clamp(Math.round((b1 + m) * 255), 0, 255),
  };
}

function parseHslColor(trimmed) {
  const match = trimmed.match(/^hsla?\(\s*([^)]+)\s*\)$/i);
  if (!match) return null;
  const inner = match[1].trim();

  let parts;
  let alphaToken;

  if (inner.includes(',')) {
    parts = inner.split(',').map((p) => p.trim());
    if (parts.length !== 3 && parts.length !== 4) return null;
    if (parts.length === 4) alphaToken = parts[3];
  } else {
    const slashSplit = inner.split('/');
    if (slashSplit.length > 2) return null;
    parts = slashSplit[0].trim().split(/\s+/);
    if (parts.length !== 3) return null;
    if (slashSplit.length === 2) alphaToken = slashSplit[1].trim();
  }

  const h = parseHue(parts[0]);
  const s = parsePercent(parts[1]);
  const l = parsePercent(parts[2]);
  const a = parseAlpha(alphaToken);
  if (h === null || s === null || l === null || a === null) return null;

  const { r, g, b } = hslToRgb(h, s, l);
  return { r, g, b, a };
}

function rgbToHex(r, g, b) {
  const toHex = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;

  let h = 0;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));

  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }

  return {
    h: Math.round(h) % 360,
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

function linearizeChannel(c255) {
  const srgb = c255 / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(r, g, b) {
  return (
    0.2126 * linearizeChannel(r) +
    0.7152 * linearizeChannel(g) +
    0.0722 * linearizeChannel(b)
  );
}

function contrastRatio(l1, l2) {
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function compositeOver(fg, bg) {
  const a = fg.a;
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
  };
}

function formatAlpha(a) {
  return Number(a.toFixed(2)).toString();
}

export function parseColorPeek(text, options = {}) {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed) return null;

  let parsed = null;
  if (trimmed.startsWith('#')) {
    parsed = parseHexColor(trimmed);
  } else if (/^rgba?\(/i.test(trimmed)) {
    parsed = parseRgbColor(trimmed);
  } else if (/^hsla?\(/i.test(trimmed)) {
    parsed = parseHslColor(trimmed);
  }

  if (!parsed) return null;

  const { r, g, b, a } = parsed;
  const hasAlpha = a < 0.999;
  const hexBase = rgbToHex(r, g, b);
  const alphaByte = clamp(Math.round(a * 255), 0, 255).toString(16).padStart(2, '0').toUpperCase();
  const hexString = hasAlpha ? `${hexBase}${alphaByte}` : hexBase;

  const rgbString = hasAlpha
    ? `rgba(${r}, ${g}, ${b}, ${formatAlpha(a)})`
    : `rgb(${r}, ${g}, ${b})`;

  const hsl = rgbToHsl(r, g, b);
  const hslString = hasAlpha
    ? `hsla(${hsl.h}, ${hsl.s}%, ${hsl.l}%, ${formatAlpha(a)})`
    : `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`;

  const darkFg = { r: 15, g: 23, b: 42 }; // #0F172A
  const whiteFg = { r: 255, g: 255, b: 255 }; // #FFFFFF

  const lumWhite = relativeLuminance(whiteFg.r, whiteFg.g, whiteFg.b);
  const lumDark = relativeLuminance(darkFg.r, darkFg.g, darkFg.b);

  const bgOverWhite = hasAlpha ? compositeOver(parsed, whiteFg) : parsed;
  const bgOverDark = hasAlpha ? compositeOver(parsed, { r: 11, g: 15, b: 23 }) : parsed;

  const lumForWhite = relativeLuminance(bgOverWhite.r, bgOverWhite.g, bgOverWhite.b);
  const lumForDark = relativeLuminance(bgOverDark.r, bgOverDark.g, bgOverDark.b);
  const rawLuminance = relativeLuminance(r, g, b);

  const contrastOnWhite = contrastRatio(lumForWhite, lumWhite);
  const contrastOnDark = contrastRatio(lumForDark, lumDark);

  const useWhiteText = contrastOnWhite >= contrastOnDark;
  const recommendedFg = useWhiteText ? '#FFFFFF' : '#0F172A';
  const bestContrastRatio = Math.max(contrastOnWhite, contrastOnDark);

  let wcagLevel = 'Low';
  if (bestContrastRatio >= 7) wcagLevel = 'AAA';
  else if (bestContrastRatio >= 4.5) wcagLevel = 'AA';
  else if (bestContrastRatio >= 3) wcagLevel = 'AA Large';

  const ratioFormatted = bestContrastRatio.toFixed(1);
  const lang = options.lang === 'en' ? 'en' : 'tr';

  return {
    id: `peek_color_${hexString}`,
    kind: 'color',
    sourceText: trimmed,
    title: hexString,
    subtitle: `${rgbString} · ${hslString}`,
    badge: `${wcagLevel} · ${ratioFormatted}:1`,
    accentHex: hexBase,
    accentRgb: `${r}, ${g}, ${b}`,
    contrastTextHex: recommendedFg,
    actions: [
      {
        id: 'copy-hex',
        labelTr: 'HEX',
        labelEn: 'HEX',
        value: hexString,
      },
      {
        id: 'copy-rgb',
        labelTr: 'RGB',
        labelEn: 'RGB',
        value: rgbString,
      },
      {
        id: 'copy-hsl',
        labelTr: 'HSL',
        labelEn: 'HSL',
        value: hslString,
      },
    ],
    meta: {
      r,
      g,
      b,
      alpha: Number(a.toFixed(3)),
      hex: hexString,
      hexBase,
      rgb: rgbString,
      hsl: hslString,
      hslValues: hsl,
      luminance: Number(rawLuminance.toFixed(4)),
      contrastOnWhite: Number(contrastOnWhite.toFixed(2)),
      contrastOnDark: Number(contrastOnDark.toFixed(2)),
      recommendedFg,
      bestContrastRatio: Number(bestContrastRatio.toFixed(2)),
      wcagLevel,
      lang,
    },
  };
}
