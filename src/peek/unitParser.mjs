import { parseFlexibleNumber } from './fxParser.mjs';

const TEMP_UNITS = {
  C: { canonical: 'C', label: '°C', nameTr: 'Santigrat', nameEn: 'Celsius' },
  F: { canonical: 'F', label: '°F', nameTr: 'Fahrenhayt', nameEn: 'Fahrenheit' },
  K: { canonical: 'K', label: 'K', nameTr: 'Kelvin', nameEn: 'Kelvin' },
};

const LENGTH_TO_METERS = {
  mm: 0.001,
  cm: 0.01,
  m: 1,
  km: 1000,
  in: 0.0254,
  ft: 0.3048,
  yd: 0.9144,
  mi: 1609.344,
};

const LENGTH_LABELS = {
  mm: 'mm',
  cm: 'cm',
  m: 'm',
  km: 'km',
  in: 'in',
  ft: 'ft',
  yd: 'yd',
  mi: 'mi',
};

const WEIGHT_TO_GRAMS = {
  g: 1,
  kg: 1000,
  lb: 453.59237,
  oz: 28.349523125,
};

const WEIGHT_LABELS = {
  g: 'g',
  kg: 'kg',
  lb: 'lbs',
  oz: 'oz',
};

function parseSignedNumber(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;
  let sign = 1;
  let unsigned = s;
  if (s.startsWith('-')) {
    sign = -1;
    unsigned = s.slice(1).trim();
  } else if (s.startsWith('+')) {
    unsigned = s.slice(1).trim();
  }
  const num = parseFlexibleNumber(unsigned);
  if (num === null) return null;
  return sign * num;
}

function resolveTempUnit(rawUnit) {
  if (!rawUnit) return null;
  const trimmed = rawUnit.trim();
  const lower = trimmed.toLowerCase();
  if (lower === '°f' || lower === 'f' || lower === 'fahrenheit') return 'F';
  if (lower === '°c' || lower === 'c' || lower === 'celsius' || lower === 'santigrat') return 'C';
  // Require °K or kelvin; reject bare "K"
  if (lower === '°k' || lower === 'kelvin') return 'K';
  return null;
}

function resolveLengthUnit(rawUnit, { allowBareM = false } = {}) {
  if (!rawUnit) return null;
  const trimmed = rawUnit.trim();
  if (trimmed === '"') return 'in';
  const lower = trimmed.toLowerCase();

  if (lower === 'ft' || lower === 'feet' || lower === 'foot') return 'ft';
  if (lower === 'in' || lower === 'inch' || lower === 'inches') return 'in';
  if (lower === 'mi' || lower === 'mile' || lower === 'miles') return 'mi';
  if (lower === 'yd' || lower === 'yard' || lower === 'yards') return 'yd';
  if (lower === 'cm' || lower === 'santimetre') return 'cm';
  if (lower === 'mm' || lower === 'milimetre') return 'mm';
  if (lower === 'km' || lower === 'kilometre' || lower === 'kilometer' || lower === 'kilometers') {
    return 'km';
  }
  if (lower === 'metre' || lower === 'metres' || lower === 'meter' || lower === 'meters') {
    return 'm';
  }
  if (lower === 'm' && allowBareM) {
    return 'm';
  }
  return null;
}

function resolveWeightUnit(rawUnit, { hadSpace = true } = {}) {
  if (!rawUnit) return null;
  const trimmed = rawUnit.trim();
  const lower = trimmed.toLowerCase();

  if (lower === 'lbs' || lower === 'lb' || lower === 'pound' || lower === 'pounds') return 'lb';
  if (lower === 'oz' || lower === 'ounce' || lower === 'ounces') return 'oz';
  if (lower === 'kg' || lower === 'kilogram' || lower === 'kilograms' || lower === 'kilo') return 'kg';
  if (lower === 'gr' || lower === 'gram' || lower === 'grams') return 'g';
  if (lower === 'g') {
    // Reject attached uppercase "5G" (mobile network) while allowing "100g" or "100 g"
    if (!hadSpace && trimmed === 'G') return null;
    return 'g';
  }
  return null;
}

function convertTemperature(value, from, to) {
  let celsius;
  if (from === 'C') celsius = value;
  else if (from === 'F') celsius = (value - 32) * (5 / 9);
  else celsius = value - 273.15;

  if (to === 'C') return celsius;
  if (to === 'F') return celsius * (9 / 5) + 32;
  return celsius + 273.15;
}

function formatUnitValue(num, lang, maxDecimals = 2) {
  const cleaned = Math.abs(num) < 1e-12 ? 0 : Number(num.toPrecision(12));
  const locale = lang === 'en' ? 'en-US' : 'tr-TR';
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: maxDecimals,
  }).format(cleaned);
}

function buildUnitResult({ sourceText, category, fromValue, fromLabel, toValue, toLabel, extraDetail, lang }) {
  const toFormatted = formatUnitValue(toValue, lang, 2);
  const fromFormatted = formatUnitValue(fromValue, lang, 4);
  const title = `${toFormatted} ${toLabel}`.replace(/\s+°/, '°');
  const sourceDisplay = `${fromFormatted} ${fromLabel}`.replace(/\s+°/, '°');
  const subtitle = extraDetail
    ? `${sourceDisplay} · ${extraDetail}`
    : `${sourceDisplay} = ${title}`;

  return {
    id: `peek_unit_${category}_${fromValue}_${fromLabel}_${toLabel}`,
    kind: 'unit',
    sourceText,
    title,
    subtitle,
    actions: [
      {
        id: 'copy',
        labelTr: 'Sonucu Kopyala',
        labelEn: 'Copy Result',
        value: title,
      },
    ],
    meta: {
      category,
      fromValue,
      fromUnit: fromLabel,
      toValue: Number(toValue.toFixed(6)),
      toUnit: toLabel,
    },
  };
}

export function parseUnitPeek(text, options = {}) {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 100) return null;

  const cleaned = trimmed.replace(/\?+$/, '').trim();
  const lang = options.lang === 'en' ? 'en' : 'tr';

  // Match "<number><optional space><unit>" with optional "to/in/->/kaç <targetUnit>"
  const match = cleaned.match(
    /^([+-]?\d[\d.,]*)(\s*)([°]?[a-zA-ZçğıöşüÇĞİÖŞÜ]+|")(?:\s+(?:to|in|->|=>|kaç|kac|=)\s+([°]?[a-zA-ZçğıöşüÇĞİÖŞÜ]+|"))?$/i,
  );
  if (!match) return null;

  const value = parseSignedNumber(match[1]);
  if (value === null || !Number.isFinite(value)) return null;

  const hadSpace = match[2].length > 0;
  const rawFromUnit = match[3];
  const rawToUnit = match[4] || null;
  const hasExplicitTarget = Boolean(rawToUnit);

  // 1. Temperature
  const fromTemp = resolveTempUnit(rawFromUnit);
  if (fromTemp) {
    let toTemp;
    if (hasExplicitTarget) {
      toTemp = resolveTempUnit(rawToUnit);
      if (!toTemp || toTemp === fromTemp) return null;
    } else {
      toTemp = fromTemp === 'F' ? 'C' : fromTemp === 'C' ? 'F' : 'C';
    }

    const converted = convertTemperature(value, fromTemp, toTemp);
    if (!Number.isFinite(converted)) return null;

    // Include Kelvin or secondary unit hint for clarity
    let extraDetail = null;
    if (fromTemp !== 'K' && toTemp !== 'K') {
      const kVal = convertTemperature(value, fromTemp, 'K');
      extraDetail = `${formatUnitValue(kVal, lang, 2)} K`;
    }

    return buildUnitResult({
      sourceText: trimmed,
      category: 'temperature',
      fromValue: value,
      fromLabel: TEMP_UNITS[fromTemp].label,
      toValue: converted,
      toLabel: TEMP_UNITS[toTemp].label,
      extraDetail,
      lang,
    });
  }

  // Reject negative values for length & weight
  if (value < 0) return null;

  // 2. Length
  const fromLength = resolveLengthUnit(rawFromUnit, { allowBareM: hasExplicitTarget });
  if (fromLength) {
    let toLength;
    if (hasExplicitTarget) {
      toLength = resolveLengthUnit(rawToUnit, { allowBareM: true });
      if (!toLength || toLength === fromLength) return null;
    } else {
      const defaultTargets = {
        ft: 'm',
        in: 'cm',
        yd: 'm',
        mi: 'km',
        mm: 'in',
        cm: 'in',
        m: 'ft',
        km: 'mi',
      };
      toLength = defaultTargets[fromLength];
    }

    const meters = value * LENGTH_TO_METERS[fromLength];
    const converted = meters / LENGTH_TO_METERS[toLength];

    let extraDetail = null;
    if (fromLength === 'ft' && toLength === 'm') {
      const cmVal = meters / LENGTH_TO_METERS.cm;
      extraDetail = `${formatUnitValue(cmVal, lang, 1)} cm`;
    } else if (fromLength === 'in' && toLength === 'cm') {
      const mmVal = meters / LENGTH_TO_METERS.mm;
      extraDetail = `${formatUnitValue(mmVal, lang, 1)} mm`;
    }

    return buildUnitResult({
      sourceText: trimmed,
      category: 'length',
      fromValue: value,
      fromLabel: LENGTH_LABELS[fromLength],
      toValue: converted,
      toLabel: LENGTH_LABELS[toLength],
      extraDetail,
      lang,
    });
  }

  // 3. Weight
  const fromWeight = resolveWeightUnit(rawFromUnit, { hadSpace });
  if (fromWeight) {
    let toWeight;
    if (hasExplicitTarget) {
      toWeight = resolveWeightUnit(rawToUnit, { hadSpace: true });
      if (!toWeight || toWeight === fromWeight) return null;
    } else {
      const defaultTargets = {
        lb: 'kg',
        oz: 'g',
        kg: 'lb',
        g: 'oz',
      };
      toWeight = defaultTargets[fromWeight];
    }

    const grams = value * WEIGHT_TO_GRAMS[fromWeight];
    const converted = grams / WEIGHT_TO_GRAMS[toWeight];

    return buildUnitResult({
      sourceText: trimmed,
      category: 'weight',
      fromValue: value,
      fromLabel: WEIGHT_LABELS[fromWeight],
      toValue: converted,
      toLabel: WEIGHT_LABELS[toWeight],
      extraDetail: null,
      lang,
    });
  }

  return null;
}
