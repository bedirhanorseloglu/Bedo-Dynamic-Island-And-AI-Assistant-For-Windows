const CURRENCY_ALIASES = new Map([
  ['$', 'USD'],
  ['usd', 'USD'],
  ['dolar', 'USD'],
  ['dollar', 'USD'],
  ['dollars', 'USD'],
  ['€', 'EUR'],
  ['eur', 'EUR'],
  ['euro', 'EUR'],
  ['euros', 'EUR'],
  ['avro', 'EUR'],
  ['£', 'GBP'],
  ['gbp', 'GBP'],
  ['sterlin', 'GBP'],
  ['sterling', 'GBP'],
  ['₺', 'TRY'],
  ['try', 'TRY'],
  ['tl', 'TRY'],
  ['lira', 'TRY'],
  ['türk lirası', 'TRY'],
  ['turk lirasi', 'TRY'],
  ['turkish lira', 'TRY'],
  ['chf', 'CHF'],
  ['¥', 'JPY'],
  ['jpy', 'JPY'],
  ['cad', 'CAD'],
  ['aud', 'AUD'],
  ['rub', 'RUB'],
  ['sar', 'SAR'],
  ['aed', 'AED'],
  ['cny', 'CNY'],
  ['nok', 'NOK'],
  ['sek', 'SEK'],
  ['dkk', 'DKK'],
]);

const CURRENCY_SYMBOLS = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  TRY: 'TL',
  CHF: 'CHF',
  JPY: '¥',
  CAD: 'CAD',
  AUD: 'AUD',
  RUB: 'RUB',
  SAR: 'SAR',
  AED: 'AED',
  CNY: 'CNY',
  NOK: 'NOK',
  SEK: 'SEK',
  DKK: 'DKK',
};

const GOLD_PATTERNS = [
  { key: 'GRAM_ALTIN', regex: /^(?:gram|gr|g)\s+(?:alt[ıi]n|gold)$/i, labelTr: 'Gram Altın', labelEn: 'Gram Gold' },
  { key: 'CEYREK_ALTIN', regex: /^[çc]eyrek\s+alt[ıi]n$/i, labelTr: 'Çeyrek Altın', labelEn: 'Quarter Gold' },
  { key: 'YARIM_ALTIN', regex: /^yar[ıi]m\s+alt[ıi]n$/i, labelTr: 'Yarım Altın', labelEn: 'Half Gold' },
  { key: 'TAM_ALTIN', regex: /^tam\s+alt[ıi]n$/i, labelTr: 'Tam Altın', labelEn: 'Full Gold' },
  { key: 'CUMHURIYET_ALTINI', regex: /^cumhuriyet\s+alt[ıi]n[ıi]$/i, labelTr: 'Cumhuriyet Altını', labelEn: 'Republic Gold' },
  { key: 'ONS_ALTIN', regex: /^(?:ons\s+alt[ıi]n|(?:ons|oz)\s+gold|xau)$/i, labelTr: 'Ons Altın', labelEn: 'Gold Oz (XAU)' },
];

export function parseFlexibleNumber(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s || !/^\d[\d.,]*$/.test(s)) return null;
  if (s.endsWith('.') || s.endsWith(',')) return null;

  const hasDot = s.includes('.');
  const hasComma = s.includes(',');
  let normalized;

  if (hasDot && hasComma) {
    const lastDot = s.lastIndexOf('.');
    const lastComma = s.lastIndexOf(',');
    if (lastComma > lastDot) {
      if (!/^\d{1,3}(\.\d{3})+,\d+$/.test(s)) return null;
      normalized = s.replace(/\./g, '').replace(',', '.');
    } else {
      if (!/^\d{1,3}(,\d{3})+\.\d+$/.test(s)) return null;
      normalized = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    if (/^[1-9]\d{0,2}(,\d{3})+$/.test(s)) {
      normalized = s.replace(/,/g, '');
    } else if ((s.match(/,/g) || []).length === 1) {
      normalized = s.replace(',', '.');
    } else {
      return null;
    }
  } else if (hasDot) {
    if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) {
      normalized = s.replace(/\./g, '');
    } else if ((s.match(/\./g) || []).length === 1) {
      normalized = s;
    } else {
      return null;
    }
  } else {
    normalized = s;
  }

  const val = Number(normalized);
  return Number.isFinite(val) ? val : null;
}

function resolveCurrencyToken(token) {
  if (!token) return null;
  const key = token.trim().replace(/\s+/g, ' ');
  return CURRENCY_ALIASES.get(key.toLowerCase()) || CURRENCY_ALIASES.get(key.toLocaleLowerCase('tr-TR')) || null;
}

function resolveGoldToken(token) {
  if (!token) return null;
  const normalized = token.trim().replace(/\s+/g, ' ');
  for (const item of GOLD_PATTERNS) {
    if (item.regex.test(normalized)) {
      return item;
    }
  }
  return null;
}

function parseSourcePart(rawSource) {
  const s = rawSource.trim();
  if (!s) return null;

  // Reject shell variables / template placeholders / double dollar signs
  if (/^\$[a-zA-Z_{$]/.test(s) || s.includes('${') || s.includes('$$')) {
    return null;
  }

  // 1. Gold expression: optional leading number + gold unit
  const goldMatch = s.match(
    /^(?:(\d[\d.,]*)\s+)?((?:gram|gr|g|[çc]eyrek|yar[ıi]m|tam|cumhuriyet|ons)\s+alt[ıi]n[ıi]?|(?:gram|gr|g|oz|ons)\s+gold|xau)$/i,
  );
  if (goldMatch) {
    const amount = goldMatch[1] ? parseFlexibleNumber(goldMatch[1]) : 1;
    if (amount === null || amount <= 0) return null;
    const goldInfo = resolveGoldToken(goldMatch[2]);
    if (!goldInfo) return null;
    return {
      kind: 'gold',
      amount,
      sourceCode: goldInfo.key,
      goldInfo,
    };
  }

  // 2. Prefix symbol or code: $49.99, € 100, USD 100, ₺1.250,50
  const prefixMatch = s.match(/^([\$€£₺¥]|\p{L}+(?:\s+\p{L}+)?)\s*(\d[\d.,]*)$/u);
  if (prefixMatch) {
    const code = resolveCurrencyToken(prefixMatch[1]);
    const amount = parseFlexibleNumber(prefixMatch[2]);
    if (code && amount !== null && amount >= 0) {
      return {
        kind: 'currency',
        amount,
        sourceCode: code,
      };
    }
  }

  // 3. Suffix symbol, code, or name: 100 USD, 1.250,50 TL, 49.99$, 250 euro, 100 dolar
  const suffixMatch = s.match(/^(\d[\d.,]*)\s*([\$€£₺¥]|\p{L}+(?:\s+\p{L}+)?)$/u);
  if (suffixMatch) {
    const amount = parseFlexibleNumber(suffixMatch[1]);
    const code = resolveCurrencyToken(suffixMatch[2]);
    if (code && amount !== null && amount >= 0) {
      return {
        kind: 'currency',
        amount,
        sourceCode: code,
      };
    }
  }

  return null;
}

function parseFxExpression(text) {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 160) return null;
  if (trimmed.includes('${') || trimmed.includes('$$')) return null;

  const cleaned = trimmed.replace(/(\d)[ \u00a0\u202f](?=\d{3}(?:\D|$))/g, '$1').replace(/\?+$/, '').trim();
  if (!cleaned) return null;

  // Check pair separator: "100 USD to EUR", "250 EUR kaç TL", "5 gram altın in USD"
  const pairMatch = cleaned.match(
    /^(.+?)\s+(?:to|in|->|=>|kaç|kac|=)\s+([\$€£₺¥]|\p{L}+(?:\s+\p{L}+)?)$/iu,
  );

  if (pairMatch) {
    const source = parseSourcePart(pairMatch[1]);
    const targetCode = resolveCurrencyToken(pairMatch[2]);
    if (!source || !targetCode) return null;
    if (source.kind === 'currency' && source.sourceCode === targetCode) return null;

    return {
      ...source,
      targetCode,
      explicitTarget: true,
      sourceText: trimmed,
    };
  }

  const source = parseSourcePart(cleaned);
  if (!source) return null;

  const targetCode =
    source.kind === 'currency' && source.sourceCode === 'TRY'
      ? 'SUMMARY_USD_EUR'
      : 'TRY';

  return {
    ...source,
    targetCode,
    explicitTarget: false,
    sourceText: trimmed,
  };
}

function formatMoney(value, code, lang) {
  const locale = lang === 'en' ? 'en-US' : 'tr-TR';
  const maxFrac = value >= 100 ? 2 : value >= 1 ? 2 : 4;
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: maxFrac,
  }).format(value);

  if (code === 'USD') return `$${formatted}`;
  if (code === 'EUR') return `€${formatted}`;
  if (code === 'GBP') return `£${formatted}`;
  if (code === 'JPY') return `¥${formatted}`;
  if (code === 'TRY') return `${formatted} TL`;
  return `${formatted} ${code}`;
}

function formatQuantity(value, lang) {
  const locale = lang === 'en' ? 'en-US' : 'tr-TR';
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: 4,
  }).format(value);
}

function resolveGoldRateToTry(goldKey, fxData) {
  const gold = fxData?.goldToTry;
  const rates = fxData?.ratesToTry;
  if (!gold || typeof gold !== 'object') return null;

  if (goldKey === 'GRAM_ALTIN') {
    if (Number.isFinite(gold.GRAM_ALTIN) && gold.GRAM_ALTIN > 0) return gold.GRAM_ALTIN;
    if (Number.isFinite(gold.ONS_USD) && gold.ONS_USD > 0 && Number.isFinite(rates?.USD) && rates.USD > 0) {
      return (gold.ONS_USD * rates.USD) / 31.1034768;
    }
    return null;
  }

  if (goldKey === 'ONS_ALTIN') {
    if (Number.isFinite(gold.ONS_TRY) && gold.ONS_TRY > 0) return gold.ONS_TRY;
    if (Number.isFinite(gold.ONS_USD) && gold.ONS_USD > 0 && Number.isFinite(rates?.USD) && rates.USD > 0) {
      return gold.ONS_USD * rates.USD;
    }
    return null;
  }

  const direct = gold[goldKey];
  return Number.isFinite(direct) && direct > 0 ? direct : null;
}

export function convertCurrencyOrGold(parsedInput, fxData, options = {}) {
  const parsed = parsedInput?.parsed || parsedInput;
  if (!parsed || typeof parsed !== 'object') return null;
  if (!fxData || typeof fxData !== 'object' || !fxData.ratesToTry) return null;

  const lang = options.lang === 'en' ? 'en' : 'tr';
  const rates = fxData.ratesToTry;

  let sourceRateToTry = null;
  if (parsed.kind === 'gold') {
    sourceRateToTry = resolveGoldRateToTry(parsed.sourceCode, fxData);
  } else if (parsed.sourceCode === 'TRY') {
    sourceRateToTry = 1;
  } else {
    const r = rates[parsed.sourceCode];
    sourceRateToTry = Number.isFinite(r) && r > 0 ? r : null;
  }

  if (!Number.isFinite(sourceRateToTry) || sourceRateToTry <= 0) {
    return null;
  }

  const tryAmount = parsed.amount * sourceRateToTry;
  const estimatedGram = parsed.sourceCode === 'GRAM_ALTIN' && !fxData.goldToTry?.GRAM_ALTIN;
  const quoteLabel = estimatedGram ? (lang === 'en' ? 'Estimate' : 'Tahmini') : null;
  const badge = fxData.updatedAtLabel ? `· ${fxData.updatedAtLabel}` : undefined;

  if (parsed.targetCode === 'SUMMARY_USD_EUR') {
    const usdRate = rates.USD;
    const eurRate = rates.EUR;
    const hasUsd = Number.isFinite(usdRate) && usdRate > 0;
    const hasEur = Number.isFinite(eurRate) && eurRate > 0;
    if (!hasUsd && !hasEur) return null;

    const parts = [];
    const actions = [];
    let usdVal = null;
    let eurVal = null;

    if (hasUsd) {
      usdVal = tryAmount / usdRate;
      const usdStr = formatMoney(usdVal, 'USD', lang);
      parts.push(usdStr);
      actions.push({
        id: 'copy',
        labelTr: 'USD',
        labelEn: 'USD',
        tooltipTr: 'USD Kopyala',
        tooltipEn: 'Copy USD',
        value: usdVal.toFixed(2),
      });
    }
    if (hasEur) {
      eurVal = tryAmount / eurRate;
      const eurStr = formatMoney(eurVal, 'EUR', lang);
      parts.push(eurStr);
      actions.push({
        id: hasUsd ? 'copy-eur' : 'copy',
        labelTr: 'EUR',
        labelEn: 'EUR',
        tooltipTr: 'EUR Kopyala',
        tooltipEn: 'Copy EUR',
        value: eurVal.toFixed(2),
      });
    }

    const srcStr = `${formatQuantity(parsed.amount, lang)} TL`;
    return {
      id: `peek_currency_TRY_${parsed.amount}`,
      kind: 'currency',
      needsFx: false,
      sourceText: parsed.sourceText,
      title: parts.join(' · '),
      subtitle: `${srcStr} · 1 USD = ${formatQuantity(Number(usdRate?.toFixed(2) || 0), lang)} TL`,
      badge,
      actions,
      meta: {
        sourceCode: 'TRY',
        amount: parsed.amount,
        targetCode: 'SUMMARY_USD_EUR',
        usdValue: usdVal !== null ? Number(usdVal.toFixed(4)) : null,
        eurValue: eurVal !== null ? Number(eurVal.toFixed(4)) : null,
        quoteLabel, fxSource: fxData.source || null,
        updatedAtLabel: fxData.updatedAtLabel || null,
        stale: Boolean(fxData.stale),
      },
    };
  }

  let targetRateToTry = null;
  if (parsed.targetCode === 'TRY') {
    targetRateToTry = 1;
  } else {
    const r = rates[parsed.targetCode];
    targetRateToTry = Number.isFinite(r) && r > 0 ? r : null;
  }

  if (!Number.isFinite(targetRateToTry) || targetRateToTry <= 0) {
    return null;
  }

  const converted = tryAmount / targetRateToTry;
  const title = formatMoney(converted, parsed.targetCode, lang);
  const qtyStr = formatQuantity(parsed.amount, lang);

  let sourceLabel;
  if (parsed.kind === 'gold') {
    const goldName = lang === 'en' ? parsed.goldInfo.labelEn : parsed.goldInfo.labelTr;
    sourceLabel = `${qtyStr} ${goldName}`;
  } else {
    const sym = CURRENCY_SYMBOLS[parsed.sourceCode] || parsed.sourceCode;
    sourceLabel = `${qtyStr} ${sym === 'TL' ? 'TL' : parsed.sourceCode}`;
  }

  const unitRate = sourceRateToTry / targetRateToTry;
  const unitRateLabel = formatMoney(unitRate, parsed.targetCode, lang);
  const unitSourceCode = parsed.kind === 'gold'
    ? (lang === 'en' ? parsed.goldInfo.labelEn : parsed.goldInfo.labelTr)
    : parsed.sourceCode;

  return {
    id: `peek_${parsed.kind}_${parsed.sourceCode}_${parsed.targetCode}_${parsed.amount}`,
    kind: parsed.kind,
    needsFx: false,
    sourceText: parsed.sourceText,
    title,
    subtitle: `${sourceLabel} · 1 ${unitSourceCode} = ${unitRateLabel}`,
    badge,
    actions: [
      {
        id: 'copy',
        labelTr: 'Kopyala',
        labelEn: 'Copy',
        value: title,
      },
    ],
    meta: {
      sourceCode: parsed.sourceCode,
      targetCode: parsed.targetCode,
      amount: parsed.amount,
      convertedValue: Number(converted.toFixed(4)),
      unitRate: Number(unitRate.toFixed(6)),
      quoteLabel, fxSource: fxData.source || null,
      updatedAtLabel: fxData.updatedAtLabel || null,
      stale: Boolean(fxData.stale),
    },
  };
}

export function parseCurrencyOrGoldPeek(text, options = {}) {
  const parsed = parseFxExpression(text);
  if (!parsed) return null;

  if (options.fxData) {
    return convertCurrencyOrGold(parsed, options.fxData, options);
  }

  if (options.allowPendingFx === true) {
    const lang = options.lang === 'en' ? 'en' : 'tr';
    return {
      id: `peek_pending_${parsed.kind}_${parsed.sourceCode}_${parsed.amount}`,
      kind: parsed.kind,
      needsFx: true,
      sourceText: parsed.sourceText,
      title: lang === 'en' ? 'Fetching rate…' : 'Kur alınıyor…',
      subtitle: parsed.sourceText,
      actions: [],
      parsed,
      meta: {
        sourceCode: parsed.sourceCode,
        targetCode: parsed.targetCode,
        amount: parsed.amount,
      },
    };
  }

  return null;
}
