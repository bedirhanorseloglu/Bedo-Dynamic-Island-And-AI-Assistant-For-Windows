import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePeek } from '../src/peek/index.mjs';
import { parseCurrencyOrGoldPeek } from '../src/peek/fxParser.mjs';
import { parseUnitPeek } from '../src/peek/unitParser.mjs';
import { parseMathPeek } from '../src/peek/mathParser.mjs';
import { parseTimeOrDurationPeek } from '../src/peek/timeParser.mjs';
import { parseColorPeek } from '../src/peek/colorParser.mjs';
import { parseUrlPeek } from '../src/peek/urlParser.mjs';

const SAMPLE_FX = {
  fetchedAt: 1734703200000,
  updatedAtLabel: '14:00',
  source: 'exchangerate.fun+truncgil',
  base: 'TRY',
  ratesToTry: {
    TRY: 1,
    USD: 35.12,
    EUR: 36.85,
    GBP: 44.10,
    CHF: 39.20,
    JPY: 0.228,
    CAD: 24.50,
    AUD: 22.15,
    SAR: 9.36,
    AED: 9.56,
  },
  goldToTry: {
    GRAM_ALTIN: 3045.50,
    CEYREK_ALTIN: 4980.00,
    YARIM_ALTIN: 9960.00,
    TAM_ALTIN: 19920.00,
    ONS_USD: 2650.00,
  },
};

function parseDisplayNumber(str) {
  const match = String(str || '').match(/-?[\d.,]+/);
  assert.ok(match, `expected numeric output in "${str}"`);
  const token = match[0];
  if (token.includes(',') && token.includes('.')) {
    if (token.lastIndexOf(',') > token.lastIndexOf('.')) {
      return Number(token.replace(/\./g, '').replace(',', '.'));
    }
    return Number(token.replace(/,/g, ''));
  }
  if (token.includes(',')) {
    return Number(token.replace(',', '.'));
  }
  return Number(token);
}

// ============================================================================
// Category 1a: Currency & Gold
// ============================================================================

test('Currency & Gold: converts USD, EUR, GBP, TRY and pairs with updatedAtLabel badge', () => {
  const usd = evaluatePeek('100 USD', { fxData: SAMPLE_FX });
  assert.ok(usd);
  assert.equal(usd.kind, 'currency');
  assert.equal(usd.sourceText, '100 USD');
  assert.ok(usd.badge?.includes('14:00'), `expected 14:00 in badge: ${usd.badge}`);
  assert.ok(Math.abs(parseDisplayNumber(usd.title) - 3512) < 0.5);
  assert.ok(usd.actions.some((a) => a.id === 'copy' && a.value));

  const eur = evaluatePeek('€50', { fxData: SAMPLE_FX });
  assert.ok(eur);
  assert.equal(eur.kind, 'currency');
  assert.ok(Math.abs(parseDisplayNumber(eur.title) - 50 * 36.85) < 0.5);

  const gbp = evaluatePeek('200 GBP', { fxData: SAMPLE_FX });
  assert.ok(gbp);
  assert.equal(gbp.kind, 'currency');
  assert.ok(Math.abs(parseDisplayNumber(gbp.title) - 200 * 44.10) < 0.5);

  const tryToUsd = evaluatePeek('3512 TL to USD', { fxData: SAMPLE_FX });
  assert.ok(tryToUsd);
  assert.equal(tryToUsd.kind, 'currency');
  assert.ok(Math.abs(parseDisplayNumber(tryToUsd.title) - 100) < 0.1);

  const pair = evaluatePeek('100 USD to EUR', { fxData: SAMPLE_FX });
  assert.ok(pair);
  assert.equal(pair.kind, 'currency');
  const expectedEur = (100 * 35.12) / 36.85;
  assert.ok(Math.abs(parseDisplayNumber(pair.title) - expectedEur) < 0.2);

  const trPair = evaluatePeek('250 EUR kaç TL', { fxData: SAMPLE_FX });
  assert.ok(trPair);
  assert.equal(trPair.kind, 'currency');
  assert.ok(Math.abs(parseDisplayNumber(trPair.title) - 250 * 36.85) < 0.5);

  const trySummary = evaluatePeek('8.269,43 TL', { fxData: SAMPLE_FX, lang: 'tr' });
  assert.ok(trySummary);
  assert.equal(trySummary.kind, 'currency');
  assert.ok(trySummary.title.includes('$'), `expected $ in "${trySummary.title}"`);
  assert.ok(trySummary.title.includes('€'), `expected € in "${trySummary.title}"`);
  assert.equal(trySummary.actions.length, 2);
  assert.equal(trySummary.actions[0].labelTr, 'USD');
  assert.equal(trySummary.actions[0].labelEn, 'USD');
  assert.equal(trySummary.actions[0].tooltipTr, 'USD Kopyala');
  assert.equal(trySummary.actions[0].tooltipEn, 'Copy USD');
  assert.equal(trySummary.actions[1].labelTr, 'EUR');
  assert.equal(trySummary.actions[1].labelEn, 'EUR');
  assert.equal(trySummary.actions[1].tooltipTr, 'EUR Kopyala');
  assert.equal(trySummary.actions[1].tooltipEn, 'Copy EUR');
});

test('Currency & Gold: supports Turkish and US decimal formats', () => {
  const trFmt = evaluatePeek('1.250,50 USD', { fxData: SAMPLE_FX });
  assert.ok(trFmt);
  assert.equal(trFmt.kind, 'currency');
  assert.ok(Math.abs(parseDisplayNumber(trFmt.title) - 1250.5 * 35.12) < 1);

  const usFmt = evaluatePeek('$1,250.50', { fxData: SAMPLE_FX });
  assert.ok(usFmt);
  assert.equal(usFmt.kind, 'currency');
  assert.ok(Math.abs(parseDisplayNumber(usFmt.title) - 1250.5 * 35.12) < 1);
});

test('Currency & Gold: converts gram, çeyrek, yarım, tam, and ons gold', () => {
  const cases = [
    ['5 gr altın', 5 * 3045.50],
    ['2 çeyrek altın', 2 * 4980.00],
    ['1 yarım altın', 9960.00],
    ['1 tam altın', 19920.00],
    ['1 ons altın', 2650.00 * 35.12],
  ];

  for (const [input, expectedTry] of cases) {
    const res = evaluatePeek(input, { fxData: SAMPLE_FX });
    assert.ok(res, `expected gold result for "${input}"`);
    assert.equal(res.kind, 'gold');
    assert.ok(res.badge?.includes('14:00'), `expected badge for "${input}"`);
    assert.ok(
      Math.abs(parseDisplayNumber(res.title) - expectedTry) < 2,
      `expected ~${expectedTry} for "${input}", got "${res.title}"`
    );
  }
});

test('Currency & Gold: needsFx behavior with and without fxData', () => {
  const pending = evaluatePeek('100 USD', { allowPendingFx: true });
  assert.ok(pending);
  assert.equal(pending.needsFx, true);
  assert.equal(pending.kind, 'currency');

  assert.equal(evaluatePeek('100 USD', { fxData: null }), null);
  assert.equal(evaluatePeek('100 USD'), null);
  assert.equal(parseCurrencyOrGoldPeek('5 gr altın', { fxData: null }), null);
});

test('Currency & Gold: rejects shell variables, double dollar, bare numbers, and long sentences', () => {
  for (const bad of [
    '$PATH',
    '$HOME',
    '${var}',
    '$$',
    '100',
    '250.50',
    'Bu ürünün fiyatı geçen hafta $100 civarındaydı ama şimdi bu çok uzun bir cümle olduğu için ve yüz altmış karakteri rahatlıkla geçtiği için kesinlikle tetiklenmemelidir.',
  ]) {
    assert.equal(parseCurrencyOrGoldPeek(bad, { fxData: SAMPLE_FX }), null, `expected null for "${bad}"`);
    assert.equal(evaluatePeek(bad, { fxData: SAMPLE_FX }), null, `expected evaluatePeek null for "${bad}"`);
  }
});

// ============================================================================
// Category 1b: Units
// ============================================================================

test('Units: converts temperature (°F <-> °C, Kelvin), length, and weight', () => {
  const fToC = evaluatePeek('212 °F');
  assert.ok(fToC);
  assert.equal(fToC.kind, 'unit');
  assert.ok(Math.abs(parseDisplayNumber(fToC.title) - 100) < 0.05);

  const cToF = evaluatePeek('0 °C');
  assert.ok(cToF);
  assert.equal(cToF.kind, 'unit');
  assert.ok(Math.abs(parseDisplayNumber(cToF.title) - 32) < 0.05);

  const kelvin = evaluatePeek('300 kelvin');
  assert.ok(kelvin);
  assert.equal(kelvin.kind, 'unit');
  assert.ok(Math.abs(parseDisplayNumber(kelvin.title) - 26.85) < 0.1);

  const ft = evaluatePeek('6 ft');
  assert.ok(ft);
  assert.equal(ft.kind, 'unit');
  assert.ok(Math.abs(parseDisplayNumber(ft.title) - 182.88) < 0.5 || Math.abs(parseDisplayNumber(ft.title) - 1.83) < 0.05);

  const inch = evaluatePeek('10 in');
  assert.ok(inch);
  assert.equal(inch.kind, 'unit');
  assert.ok(Math.abs(parseDisplayNumber(inch.title) - 25.4) < 0.1);

  const mi = evaluatePeek('5 miles');
  assert.ok(mi);
  assert.equal(mi.kind, 'unit');
  assert.ok(Math.abs(parseDisplayNumber(mi.title) - 8.05) < 0.1);

  const yd = evaluatePeek('10 yd');
  assert.ok(yd);
  assert.equal(yd.kind, 'unit');
  assert.ok(Math.abs(parseDisplayNumber(yd.title) - 9.14) < 0.1);

  const cm = evaluatePeek('180 cm');
  assert.ok(cm);
  assert.equal(cm.kind, 'unit');

  const km = evaluatePeek('10 km');
  assert.ok(km);
  assert.equal(km.kind, 'unit');
  assert.ok(Math.abs(parseDisplayNumber(km.title) - 6.21) < 0.1);

  const lbs = evaluatePeek('150 lbs');
  assert.ok(lbs);
  assert.equal(lbs.kind, 'unit');
  assert.ok(Math.abs(parseDisplayNumber(lbs.title) - 68.04) < 0.1);

  const oz = evaluatePeek('16 oz');
  assert.ok(oz);
  assert.equal(oz.kind, 'unit');
  assert.ok(Math.abs(parseDisplayNumber(oz.title) - 453.59) < 0.5);

  const kg = evaluatePeek('70 kg');
  assert.ok(kg);
  assert.equal(kg.kind, 'unit');
  assert.ok(Math.abs(parseDisplayNumber(kg.title) - 154.32) < 0.2);

  const g = evaluatePeek('500 g');
  assert.ok(g);
  assert.equal(g.kind, 'unit');
});

test('Units: rejects false positives like "10 in stock" and bare "K"', () => {
  assert.equal(parseUnitPeek('10 in stock'), null);
  assert.equal(evaluatePeek('10 in stock'), null);
  assert.equal(parseUnitPeek('300 K'), null);
  assert.equal(parseUnitPeek('K'), null);
  assert.equal(evaluatePeek('K'), null);
});

// ============================================================================
// Category 2: Calculator
// ============================================================================

test('Math: evaluates arithmetic, modulo, percentage shorthand, parentheses, and dot-vs-comma', () => {
  const cases = [
    ['12 + 30', 42],
    ['100 - 37', 63],
    ['(10 + 5) * 2', 30],
    ['150 ÷ 3', 50],
    ['100 % 7', 2],
    ['200 + 18%', 236],
    ['200 - 18%', 164],
    ['200 * 15%', 30],
    ['200 / 50%', 400],
    ['0.125 * 8', 1],
    ['1.250,50 + 100', 1350.5],
  ];

  for (const [expr, expected] of cases) {
    const res = evaluatePeek(expr);
    assert.ok(res, `expected math result for "${expr}"`);
    assert.equal(res.kind, 'math');
    assert.ok(
      Math.abs(parseDisplayNumber(res.title) - expected) < 0.001,
      `expected ${expected} for "${expr}", got "${res.title}"`
    );
    assert.ok(res.actions.some((a) => a.id === 'copy'));
  }
});

test('Math: shows clean expression subtitle with no KDV/VAT and single copy action', () => {
  const res = evaluatePeek('15*15');
  assert.ok(res);
  assert.equal(res.kind, 'math');
  assert.equal(res.title, '225');
  assert.equal(res.subtitle, '15 × 15');
  assert.equal(res.badge, undefined);
  assert.equal(res.actions.length, 1);
  assert.equal(res.actions[0].id, 'copy');
  assert.deepEqual(res.meta, { expression: '15*15', result: 225 });

  const serialized = JSON.stringify(res);
  assert.equal(/KDV|VAT/i.test(serialized), false, `unexpected KDV/VAT in ${serialized}`);

  assert.equal(evaluatePeek('(10+5)*2')?.subtitle, '(10 + 5) × 2');
  assert.equal(evaluatePeek('150/3')?.subtitle, '150 ÷ 3');
  assert.equal(evaluatePeek('100%7')?.subtitle, '100 % 7');
  assert.equal(evaluatePeek('200+18%')?.subtitle, '200 + 18%');
  assert.equal(evaluatePeek('-5 * 4')?.subtitle, '-5 × 4');
});

test('Math: rejects bare percentage, single numbers, dates, times, versions, IPs, and div-by-zero', () => {
  for (const bad of [
    '18%',
    '42',
    '2026-12-20',
    '20/12/2026',
    '20.12.2026',
    '14:30',
    '1.0.13',
    '192.168.1.1',
    '10 / 0',
    '100 % 0',
  ]) {
    assert.equal(parseMathPeek(bad), null, `expected parseMathPeek null for "${bad}"`);
    assert.equal(evaluatePeek(bad), null, `expected evaluatePeek null for "${bad}"`);
  }
});

// ============================================================================
// Category 3: Timezone & Duration
// ============================================================================

test('Timezone: distinguishes fixed EST from DST-aware ET and handles UTC+3 / JST', () => {
  const summerNow = new Date('2026-07-15T12:00:00Z');
  const winterNow = new Date('2026-01-15T12:00:00Z');

  // In July, EST stays UTC-5 (15:00 EST = 20:00 UTC = 23:00 Istanbul),
  // whereas ET uses America/New_York EDT=UTC-4 (15:00 EDT = 19:00 UTC = 22:00 Istanbul).
  const estSummer = evaluatePeek('3:00 PM EST', { now: summerNow, localTimeZone: 'Europe/Istanbul' });
  const etSummer = evaluatePeek('3:00 PM ET', { now: summerNow, localTimeZone: 'Europe/Istanbul' });
  assert.ok(estSummer);
  assert.ok(etSummer);
  assert.equal(estSummer.kind, 'time');
  assert.equal(etSummer.kind, 'time');
  assert.ok(estSummer.title.includes('23:00'), `expected 23:00 for summer EST, got ${estSummer.title}`);
  assert.ok(etSummer.title.includes('22:00'), `expected 22:00 for summer ET, got ${etSummer.title}`);

  // In January, both EST and ET are UTC-5 (23:00 Istanbul).
  const estWinter = evaluatePeek('3:00 PM EST', { now: winterNow, localTimeZone: 'Europe/Istanbul' });
  const etWinter = evaluatePeek('3:00 PM ET', { now: winterNow, localTimeZone: 'Europe/Istanbul' });
  assert.ok(estWinter?.title.includes('23:00'));
  assert.ok(etWinter?.title.includes('23:00'));

  // UTC+3 -> Europe/Istanbul (UTC+3) stays 14:00
  const utcPlus3 = evaluatePeek('14:00 UTC+3', { now: summerNow, localTimeZone: 'Europe/Istanbul' });
  assert.ok(utcPlus3);
  assert.equal(utcPlus3.kind, 'time');
  assert.ok(utcPlus3.title.includes('14:00'));

  // 14:00 JST (UTC+9) -> 05:00 UTC -> 08:00 Europe/Istanbul
  const jst = evaluatePeek('14:00 JST', { now: summerNow, localTimeZone: 'Europe/Istanbul' });
  assert.ok(jst);
  assert.equal(jst.kind, 'time');
  assert.ok(jst.title.includes('08:00'));
});

test('Timezone: computes accurate dayDelta (+1 / -1) across midnight rollovers', () => {
  // 2026-07-15 22:00 UTC: in EST it is 2026-07-15 17:00; 11:00 PM EST is 2026-07-16 04:00 UTC (+1 day in UTC)
  const nearUtcMidnight = new Date('2026-07-15T22:00:00Z');
  const plusOne = evaluatePeek('11:00 PM EST', { now: nearUtcMidnight, localTimeZone: 'UTC' });
  assert.ok(plusOne);
  assert.equal(plusOne.kind, 'time');
  assert.equal(plusOne.meta?.dayDelta, 1);

  // 2026-07-16 01:00 UTC: in Istanbul it is 2026-07-16 04:00, while in EST it is still 2026-07-15 20:00.
  // 10:00 AM EST resolves to 2026-07-15 15:00 UTC = 2026-07-15 18:00 Istanbul (-1 day relative to local 2026-07-16).
  const nearTrMidnight = new Date('2026-07-16T01:00:00Z');
  const minusOne = evaluatePeek('10:00 AM EST', { now: nearTrMidnight, localTimeZone: 'Europe/Istanbul' });
  assert.ok(minusOne);
  assert.equal(minusOne.kind, 'time');
  assert.equal(minusOne.meta?.dayDelta, -1);
});

test('Timezone: rejects bare times without timezone', () => {
  assert.equal(parseTimeOrDurationPeek('3:00 PM'), null);
  assert.equal(parseTimeOrDurationPeek('14:30'), null);
  assert.equal(evaluatePeek('3:00 PM'), null);
  assert.equal(evaluatePeek('14:30'), null);
});

test('Duration: parses Turkish and English durations into start-focus actions and rejects invalid units', () => {
  const validCases = [
    ['10 dk', 600],
    ['25m', 1500],
    ['1.5 saat', 5400],
    ['1,5 saat', 5400],
    ['1h 30m', 5400],
    ['1 sa 15 dk', 4500],
    ['45 sn', 45],
  ];

  for (const [input, expectedSeconds] of validCases) {
    const res = evaluatePeek(input);
    assert.ok(res, `expected duration result for "${input}"`);
    assert.equal(res.kind, 'duration');
    const focusAction = res.actions.find((a) => a.id === 'start-focus');
    assert.ok(focusAction, `expected start-focus action for "${input}"`);
    assert.equal(focusAction.durationSeconds, expectedSeconds);
  }

  for (const bad of ['25mb', '10ms', '100mhz', '0 dk']) {
    assert.equal(parseTimeOrDurationPeek(bad), null, `expected null for "${bad}"`);
    assert.equal(evaluatePeek(bad), null, `expected evaluatePeek null for "${bad}"`);
  }
});

// ============================================================================
// Category 4: Color
// ============================================================================

test('Color: parses HEX, RGB, HSL, emits accent fields, 3 copy actions, and WCAG contrast', () => {
  const hex = evaluatePeek('#0A84FF');
  assert.ok(hex);
  assert.equal(hex.kind, 'color');
  assert.equal(hex.accentHex?.toUpperCase(), '#0A84FF');
  assert.equal(hex.accentRgb?.replace(/\s+/g, ''), '10,132,255');
  assert.ok(hex.contrastTextHex === '#FFFFFF' || hex.contrastTextHex === '#0F172A');
  assert.ok(hex.badge?.match(/AA|AAA/));
  assert.ok(hex.actions.some((a) => a.id === 'copy-hex' && a.value?.toUpperCase() === '#0A84FF'));
  assert.ok(hex.actions.some((a) => a.id === 'copy-rgb' && a.value?.includes('10')));
  assert.ok(hex.actions.some((a) => a.id === 'copy-hsl' && a.value?.startsWith('hsl')));

  const shortHex = evaluatePeek('#fff');
  assert.ok(shortHex);
  assert.equal(shortHex.kind, 'color');
  assert.equal(shortHex.accentHex?.toUpperCase(), '#FFFFFF');
  assert.equal(shortHex.contrastTextHex, '#0F172A');

  const rgb = evaluatePeek('rgb(10, 132, 255)');
  assert.ok(rgb);
  assert.equal(rgb.kind, 'color');
  assert.equal(rgb.accentHex?.toUpperCase(), '#0A84FF');

  const hsl = evaluatePeek('hsl(210, 100%, 52%)');
  assert.ok(hsl);
  assert.equal(hsl.kind, 'color');
  assert.ok(hsl.accentHex?.startsWith('#'));

  assert.equal(parseColorPeek('0A84FF'), null);
  assert.equal(parseColorPeek('ffffff'), null);
  assert.equal(evaluatePeek('0A84FF'), null);
});

// ============================================================================
// Category 5: URL Cleaner
// ============================================================================

test('URL cleaner: strips tracking params while preserving functional params, returns null when clean', () => {
  const messy = evaluatePeek(
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s&si=abc123&utm_source=twitter&utm_medium=social&fbclid=xyz987'
  );
  assert.ok(messy);
  assert.equal(messy.kind, 'url');
  const copyAction = messy.actions.find((a) => a.id === 'copy-url' || a.id === 'copy');
  assert.ok(copyAction);
  const cleanedUrl = new URL(copyAction.value);
  assert.equal(cleanedUrl.searchParams.get('v'), 'dQw4w9WgXcQ');
  assert.equal(cleanedUrl.searchParams.get('t'), '42s');
  assert.equal(cleanedUrl.searchParams.has('si'), false);
  assert.equal(cleanedUrl.searchParams.has('utm_source'), false);
  assert.equal(cleanedUrl.searchParams.has('utm_medium'), false);
  assert.equal(cleanedUrl.searchParams.has('fbclid'), false);

  const insta = evaluatePeek('https://www.instagram.com/p/C12345/?igsh=MzRlODBiNWFlZA==&gclid=12345');
  assert.ok(insta);
  assert.equal(insta.kind, 'url');
  const instaCopy = insta.actions.find((a) => a.id === 'copy-url' || a.id === 'copy');
  assert.equal(instaCopy?.value, 'https://www.instagram.com/p/C12345/');

  const searchUrl = evaluatePeek('https://example.com/search?q=bedo&ref=nav&id=42&utm_campaign=launch');
  assert.ok(searchUrl);
  const searchCopy = searchUrl.actions.find((a) => a.id === 'copy-url' || a.id === 'copy');
  const parsedSearch = new URL(searchCopy.value);
  assert.equal(parsedSearch.searchParams.get('q'), 'bedo');
  assert.equal(parsedSearch.searchParams.get('ref'), 'nav');
  assert.equal(parsedSearch.searchParams.get('id'), '42');
  assert.equal(parsedSearch.searchParams.has('utm_campaign'), false);

  // Clean URLs must return null so the island never wakes unnecessarily
  assert.equal(parseUrlPeek('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s'), null);
  assert.equal(evaluatePeek('https://example.com/docs?id=9&page=2'), null);
});

// ============================================================================
// Non-matching prose & structural limits
// ============================================================================

test('evaluatePeek returns null on plain prose, empty input, >3 lines, and >300 chars non-URL', () => {
  assert.equal(evaluatePeek(''), null);
  assert.equal(evaluatePeek('   \n  '), null);
  assert.equal(evaluatePeek('Merhaba dünya, bugün hava çok güzel.'), null);
  assert.equal(evaluatePeek('Meeting notes for tomorrow morning'), null);
  assert.equal(evaluatePeek('100\n200\n300\n400'), null);
  assert.equal(evaluatePeek('10 + 20 ' + 'a'.repeat(305)), null);
});

test('selection artifacts, spaced thousands and distinct gold coins', () => {
  const options = { fxData: SAMPLE_FX };
  assert.equal(evaluatePeek('\u200e1\u202f250 USD.', options).meta.amount, 1250);
  assert.equal(evaluatePeek('1 cumhuriyet altını', options), null);
  const fxData = { ...SAMPLE_FX, goldToTry: { ...SAMPLE_FX.goldToTry, CUMHURIYET_ALTINI: 21500 } };
  assert.equal(evaluatePeek('1 cumhuriyet altını', { fxData }).meta.convertedValue, 21500);
});

test('Turkish lira selections use the same conversion as TL, including browser whitespace', () => {
  const options = { fxData: SAMPLE_FX };
  const reference = evaluatePeek('16000 TL', options);
  for (const input of ['16000 Türk Lirası', '16.000 TÜRK LİRASI', '16 000 Türk\u00a0Lirası', '16000 lira', 'Turkish Lira 16000', '16000 Turk Lirasi']) {
    assert.equal(evaluatePeek(input, { allowPendingFx: true })?.needsFx, true, input);
    assert.equal(evaluatePeek(input, options)?.title, reference.title, input);
  }
  assert.equal(evaluatePeek('100 USD kaç Türk Lirası?', options).title, evaluatePeek('100 USD', options).title);
  assert.equal(evaluatePeek('16000 Türk Lirası ödendi', options), null);
});
