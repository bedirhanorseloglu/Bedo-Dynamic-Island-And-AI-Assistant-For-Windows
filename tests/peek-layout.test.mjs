import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePeek } from '../src/peek/index.mjs';
import {
  PEEK_MAX_WIDTH,
  PEEK_MIN_WIDTH,
  buildMinimalSubtitle,
  computePeekDimensions,
  estimateTitleWidth,
  isIconOnlyAction,
  parseTitleSegments,
} from '../src/peek/peekLayout.mjs';

const SAMPLE_FX = {
  fetchedAt: 1734703200000,
  updatedAtLabel: '14:00',
  source: 'exchangerate.fun+truncgil',
  base: 'TRY',
  ratesToTry: {
    TRY: 1,
    USD: 51.4812,
    EUR: 55.1001,
  },
  goldToTry: {},
};

function computeActionsWidth(peekData, isTr = true) {
  const actions = Array.isArray(peekData?.actions) ? peekData.actions.slice(0, 3) : [];
  if (actions.length === 1 && isIconOnlyAction(actions[0], 1)) {
    return 32;
  }
  if (actions.length > 1) {
    let sum = 6 + (actions.length - 1) * 2 + 4;
    for (const action of actions) {
      const label = String(
        isTr ? action?.labelTr || action?.labelEn || 'Copy' : action?.labelEn || action?.labelTr || 'Copy'
      );
      sum += Math.max(3, label.length) * 6.8 + 18;
    }
    return sum;
  }
  if (actions.length === 1) {
    const label = String(
      isTr ? actions[0]?.labelTr || actions[0]?.labelEn || 'Copy' : actions[0]?.labelEn || actions[0]?.labelTr || 'Copy'
    );
    return Math.max(4, label.length) * 6.6 + 34;
  }
  return 0;
}

test('parseTitleSegments parses dual currency, single currency, math, units, and non-numeric kinds', () => {
  assert.deepEqual(parseTitleSegments('$160,63 · €150,08', 'currency', true), [
    { prefix: '$', head: '160', decimal: ',63', tail: '' },
    { prefix: '€', head: '150', decimal: ',08', tail: '' },
  ]);

  assert.deepEqual(parseTitleSegments('$1,250.50 · €1,191.04', 'currency', false), [
    { prefix: '$', head: '1,250', decimal: '.50', tail: '' },
    { prefix: '€', head: '1,191', decimal: '.04', tail: '' },
  ]);

  assert.deepEqual(parseTitleSegments('$100,00', 'currency', true), [
    { prefix: '$', head: '100', decimal: ',00', tail: '' },
  ]);

  assert.deepEqual(parseTitleSegments('3.512,00 TL', 'currency', true), [
    { prefix: '', head: '3.512', decimal: ',00', tail: 'TL' },
  ]);

  assert.deepEqual(parseTitleSegments('225', 'math', true), [
    { prefix: '', head: '225', decimal: '', tail: '' },
  ]);

  assert.deepEqual(parseTitleSegments('1.350,5', 'math', true), [
    { prefix: '', head: '1.350', decimal: ',5', tail: '' },
  ]);

  assert.deepEqual(parseTitleSegments('1.000', 'math', true), [
    { prefix: '', head: '1.000', decimal: '', tail: '' },
  ]);

  assert.deepEqual(parseTitleSegments('1,350.5', 'math', false), [
    { prefix: '', head: '1,350', decimal: '.5', tail: '' },
  ]);

  assert.deepEqual(parseTitleSegments('1,000', 'math', false), [
    { prefix: '', head: '1,000', decimal: '', tail: '' },
  ]);

  assert.deepEqual(parseTitleSegments('100 °C', 'unit', true), [
    { prefix: '', head: '100', decimal: '', tail: '°C' },
  ]);

  assert.deepEqual(parseTitleSegments('#0A84FF', 'color', true), [
    { prefix: '', head: '#0A84FF', decimal: '', tail: '' },
  ]);

  assert.deepEqual(parseTitleSegments('22:00', 'time', true), [
    { prefix: '', head: '22:00', decimal: '', tail: '' },
  ]);
});

test('conversion cards keep a stable minimum width and recognize the lira prefix', () => {
  for (const input of ['10 km', '100 USD', '2 gram altın']) {
    const data = evaluatePeek(input, { fxData: { ...SAMPLE_FX, goldToTry: { GRAM_ALTIN: 5650 } } });
    assert.deepEqual(computePeekDimensions(data), { width: 232, height: 56 });
  }
  assert.deepEqual(parseTitleSegments('₺4.280,50', 'currency'), [
    { prefix: '₺', head: '4.280', decimal: ',50', tail: '' },
  ]);
});

test('computePeekDimensions keeps simple math compact with an icon-only copy button', () => {
  for (const expr of ['15*15', '16*15']) {
    const mathPeek = evaluatePeek(expr, { lang: 'tr' });
    assert.ok(mathPeek);
    assert.equal(isIconOnlyAction(mathPeek.actions[0], mathPeek.actions.length), true);

    const dims = computePeekDimensions(mathPeek, 'tr');
    assert.equal(dims.width, PEEK_MIN_WIDTH);
    assert.equal(dims.height, 56);
  }
});

test('computePeekDimensions fits single and dual currency cards cleanly without clipping', () => {
  for (const input of ['100 USD', '8.269,43 TL', '100.000 TL', '10.000.000 TL']) {
    const peek = evaluatePeek(input, { fxData: SAMPLE_FX, lang: 'tr' });
    assert.ok(peek, `expected FX peek for "${input}"`);
    const dims = computePeekDimensions(peek, 'tr');
    assert.ok(dims.width <= PEEK_MAX_WIDTH, `width ${dims.width} exceeded max ${PEEK_MAX_WIDTH} for "${input}"`);

    const segments = parseTitleSegments(peek.title, peek.kind, true);
    const neededTitleWidth = estimateTitleWidth(segments);
    const actionsWidth = computeActionsWidth(peek, true);
    const interiorTextBudget = dims.width - 80 - actionsWidth;

    assert.ok(
      interiorTextBudget >= neededTitleWidth - 1,
      `clipped "${peek.title}" for "${input}": budget=${interiorTextBudget}, needed=${neededTitleWidth}, width=${dims.width}, actions=${actionsWidth}`
    );
  }
});

test('currency and gold subtitles omit provider dates', () => {
  const fxData = { ...SAMPLE_FX, fxDate: '2026-12-30', goldDate: '2026-12-31', goldToTry: { GRAM_ALTIN: 5600 } };
  assert.equal(buildMinimalSubtitle(evaluatePeek('100 USD', { fxData })), '100 USD');
  assert.equal(buildMinimalSubtitle(evaluatePeek('1 gram altın', { fxData })), '1 Gram Altın');
});
