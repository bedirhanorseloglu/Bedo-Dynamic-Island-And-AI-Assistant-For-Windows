import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  createFxService,
  parseLocalizedNumber,
} = require('../electron/peek-fx-service.cjs');

function makeTempCachePath(prefix = 'bedo-fx-test-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  return {
    dir,
    cacheFilePath: path.join(dir, 'peek-fx-cache.json'),
  };
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    },
  };
}

test('parseLocalizedNumber handles Turkish, US, integer grouping, and invalid inputs', () => {
  assert.equal(parseLocalizedNumber('3.045,50'), 3045.5);
  assert.equal(parseLocalizedNumber('3045.50'), 3045.5);
  assert.equal(parseLocalizedNumber(3045.5), 3045.5);
  assert.equal(parseLocalizedNumber('3.045'), 3045);
  assert.equal(parseLocalizedNumber('₺ 4.980,25'), 4980.25);
  assert.equal(parseLocalizedNumber(''), null);
  assert.equal(parseLocalizedNumber(null), null);
  assert.equal(parseLocalizedNumber(NaN), null);
});

test('createFxService fetches primary sources (exchangerate.fun + truncgil v4) on cold cache and caches for 1 hour', async () => {
  const { dir, cacheFilePath } = makeTempCachePath();
  let now = new Date('2026-12-20T14:00:00').getTime();
  let fetchCalls = 0;

  const fetchImpl = async (url) => {
    fetchCalls += 1;
    if (url.includes('exchangerate.fun')) {
      return jsonResponse({
        base: 'TRY',
        rates: {
          TRY: 1,
          USD: 1 / 35.12,
          EUR: 1 / 36.85,
          GBP: 1 / 44.10,
        },
      });
    }
    if (url.includes('truncgil.com/v4/today.json')) {
      return jsonResponse({
        GRA: { Selling: '3045.50', Buying: '3030.00' },
        CEYREKALTIN: { Selling: 4980, Buying: 4900 },
        YARIMALTIN: { Selling: 9960, Buying: 9800 },
        TAMALTIN: { Selling: 19920, Buying: 19600 },
        ONS: { Selling: 2650, Buying: 2648 },
      });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  try {
    const svc = createFxService({
      cacheFilePath,
      fetchImpl,
      nowFn: () => now,
    });

    const first = await svc.getFxRates();
    assert.ok(first);
    assert.equal(first.base, 'TRY');
    assert.notEqual(first.stale, true);
    assert.match(first.updatedAtLabel, /^\d{2}:\d{2}$/);
    assert.ok(Math.abs(first.ratesToTry.USD - 35.12) < 0.01);
    assert.ok(Math.abs(first.ratesToTry.EUR - 36.85) < 0.01);
    assert.equal(first.goldToTry.GRAM_ALTIN, 3045.5);
    assert.equal(first.goldToTry.CEYREK_ALTIN, 4980);
    assert.equal(first.goldToTry.ONS_USD, 2650);
    assert.equal(fs.existsSync(cacheFilePath), true);

    const callsAfterFirst = fetchCalls;
    assert.ok(callsAfterFirst >= 2);

    // Repeated calls within 1-hour TTL must make ZERO network requests
    now += 30 * 60 * 1000;
    const second = await svc.getFxRates();
    assert.ok(second);
    assert.equal(fetchCalls, callsAfterFirst);

    now += 29 * 60 * 1000;
    const third = await svc.getFxRates();
    assert.ok(third);
    assert.equal(fetchCalls, callsAfterFirst);

    // Once TTL (60m) expires, next getFxRates() refreshes automatically
    now += 2 * 60 * 1000;
    const fourth = await svc.getFxRates();
    assert.ok(fourth);
    assert.ok(fetchCalls > callsAfterFirst);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('createFxService supports truncgil v3 Turkish schema and deduplicates concurrent getRates calls', async () => {
  const { dir, cacheFilePath } = makeTempCachePath();
  let now = new Date('2026-12-20T15:30:00').getTime();
  let exchangeCalls = 0;
  let truncgilCalls = 0;

  const fetchImpl = async (url) => {
    await new Promise((r) => setTimeout(r, 15));
    if (url.includes('exchangerate.fun')) {
      exchangeCalls += 1;
      return jsonResponse({
        base: 'TRY',
        rates: { TRY: 1, USD: 1 / 35.0, EUR: 1 / 37.0 },
      });
    }
    if (url.includes('truncgil.com/v4/today.json')) {
      return jsonResponse({}, 503);
    }
    if (url.includes('truncgil.com/today.json')) {
      truncgilCalls += 1;
      return jsonResponse({
        'gram-altin': { Satış: '3.045,50', Alış: '3.020,00' },
        'ceyrek-altin': { Satış: '4.980,00', Alış: '4.910,00' },
        'yarim-altin': { Satış: '9.960,00', Alış: '9.820,00' },
        'tam-altin': { Satış: '19.920,00', Alış: '19.640,00' },
        ons: { Satış: '2.650,25', Alış: '2.648,00' },
      });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  try {
    const svc = createFxService({
      cacheFilePath,
      fetchImpl,
      nowFn: () => now,
    });

    const [a, b, c] = await Promise.all([svc.getFxRates(), svc.getFxRates(), svc.getFxRates()]);
    assert.equal(exchangeCalls, 1);
    assert.equal(truncgilCalls, 1);
    assert.equal(a.goldToTry.GRAM_ALTIN, 3045.5);
    assert.equal(b.goldToTry.CEYREK_ALTIN, 4980);
    assert.equal(c.goldToTry.ONS_USD, 2650.25);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('createFxService falls back to frankfurter.dev when exchangerate.fun fails or returns invalid base, and open.er-api.com when frankfurter fails', async () => {
  const { dir, cacheFilePath } = makeTempCachePath();
  let now = new Date('2026-12-20T16:00:00').getTime();
  let scenario = 'invalid-base-use-frankfurter';

  const fetchImpl = async (url) => {
    if (url.includes('exchangerate.fun')) {
      if (scenario === 'invalid-base-use-frankfurter') {
        // Invalid base must be rejected rather than inverted
        return jsonResponse({ base: 'EUR', rates: { TRY: 36.85, USD: 1.05 } });
      }
      throw new Error('exchangerate.fun down');
    }
    if (url.includes('api.frankfurter.dev')) {
      if (scenario === 'invalid-base-use-frankfurter') {
        return jsonResponse({
          base: 'TRY',
          rates: { USD: 1 / 35.25, EUR: 1 / 36.90 },
        });
      }
      return jsonResponse({}, 502);
    }
    if (url.includes('open.er-api.com/v6/latest/USD')) {
      return jsonResponse({
        result: 'success',
        base_code: 'USD',
        rates: { USD: 1, TRY: 35.5, EUR: 0.95 },
      });
    }
    if (url.includes('truncgil.com')) {
      return jsonResponse({
        GRA: { Selling: '3050.00' },
      });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  try {
    const svc = createFxService({
      cacheFilePath,
      fetchImpl,
      nowFn: () => now,
    });

    const frankfurterRes = await svc.getFxRates();
    assert.ok(frankfurterRes);
    assert.ok(Math.abs(frankfurterRes.ratesToTry.USD - 35.25) < 0.01);
    assert.ok(frankfurterRes.source.includes('frankfurter'));

    scenario = 'use-er-api';
    now += 61 * 60 * 1000;
    const erApiRes = await svc.getFxRates();
    assert.ok(erApiRes);
    assert.ok(Math.abs(erApiRes.ratesToTry.USD - 35.5) < 0.01);
    assert.ok(Math.abs(erApiRes.ratesToTry.EUR - 35.5 / 0.95) < 0.01);
    assert.ok(erApiRes.source.includes('er-api'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('createFxService returns stale disk cache with stale: true on total failure, or null when offline with no cache', async () => {
  const { dir: emptyDir, cacheFilePath: emptyCache } = makeTempCachePath('bedo-fx-empty-');
  const { dir: staleDir, cacheFilePath: staleCache } = makeTempCachePath('bedo-fx-stale-');
  const now = new Date('2026-12-20T18:00:00').getTime();

  const failingFetch = async () => {
    throw new Error('network offline');
  };

  try {
    const emptySvc = createFxService({
      cacheFilePath: emptyCache,
      fetchImpl: failingFetch,
      nowFn: () => now,
    });
    assert.equal(await emptySvc.getFxRates(), null);

    // Pre-populate expired disk cache
    fs.writeFileSync(
      staleCache,
      JSON.stringify({
        fetchedAt: now - 3 * 60 * 60 * 1000,
        updatedAtLabel: '15:00',
        source: 'exchangerate.fun+truncgil',
        base: 'TRY',
        ratesToTry: { TRY: 1, USD: 35.12 },
        goldToTry: { GRAM_ALTIN: 3045.5 },
      }),
      'utf8'
    );

    const staleSvc = createFxService({
      cacheFilePath: staleCache,
      fetchImpl: failingFetch,
      nowFn: () => now,
    });
    const staleRes = await staleSvc.getFxRates();
    assert.ok(staleRes);
    assert.equal(staleRes.stale, true);
    assert.equal(staleRes.updatedAtLabel, '15:00');
    assert.equal(staleRes.ratesToTry.USD, 35.12);
  } finally {
    fs.rmSync(emptyDir, { recursive: true, force: true });
    fs.rmSync(staleDir, { recursive: true, force: true });
  }
});
