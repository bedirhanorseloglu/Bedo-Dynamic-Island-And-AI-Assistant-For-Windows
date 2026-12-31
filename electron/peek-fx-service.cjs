'use strict';

const fs = require('fs');
const path = require('path');

const { fetchRetailJson, parseTcmb, parseSpotGold, recent } = require('./peek-market.cjs');
const FX_CACHE_TTL_MS = 5 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 2500;

const URL_PRIMARY_FX = 'https://www.tcmb.gov.tr/kurlar/today.xml';
const URL_TRUNCGIL_V4 = 'https://finans.truncgil.com/v4/today.json';
const URL_TRUNCGIL_V3 = 'https://finans.truncgil.com/today.json';
const URL_FALLBACK_FRANKFURTER = 'https://api.frankfurter.dev/v1/latest?base=TRY';
const URL_FALLBACK_OPEN_ER = 'https://open.er-api.com/v6/latest/USD';

const SUPPLEMENT_CURRENCIES = [
  'USD', 'EUR', 'GBP', 'CHF', 'JPY', 'CAD', 'AUD', 'SAR', 'AED', 'RUB', 'CNY', 'NOK', 'SEK', 'DKK',
];

function parseLocalizedNumber(val) {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val !== 'string') return null;

  let cleaned = val
    .trim()
    .replace(/[₺$€£¥\s]/g, '')
    .replace(/^(?:TL|TRY|USD|EUR|GBP)/i, '')
    .replace(/(?:TL|TRY|USD|EUR|GBP)$/i, '');

  if (!cleaned || !/\d/.test(cleaned) || !/^-?[\d.,]+$/.test(cleaned)) {
    return null;
  }

  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  if (hasComma && hasDot) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    const commaMatches = cleaned.match(/,/g);
    if (commaMatches && commaMatches.length > 1 && /^-?\d{1,3}(,\d{3})+$/.test(cleaned)) {
      cleaned = cleaned.replace(/,/g, '');
    } else {
      cleaned = cleaned.replace(',', '.');
    }
  } else if (hasDot) {
    if (/^-?\d{1,3}(\.\d{3})+$/.test(cleaned)) {
      cleaned = cleaned.replace(/\./g, '');
    }
  }

  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function formatUpdatedAtLabel(ts) {
  const d = new Date(Number(ts));
  if (Number.isNaN(d.getTime())) return '--:--';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function extractTruncgilPrice(entry) {
  if (entry == null) return null;
  if (typeof entry === 'number' || typeof entry === 'string') {
    const n = parseLocalizedNumber(entry);
    return n !== null && n > 0 ? n : null;
  }
  if (typeof entry !== 'object') return null;
  const candidates = [entry.Selling, entry.Satış, entry.Satis];
  for (let i = 0; i < candidates.length; i++) {
    const raw = candidates[i];
    const parsed = entry.Selling != null && typeof raw === 'string' && /^\d+\.\d+$/.test(raw)
      ? Number(raw) : parseLocalizedNumber(raw);
    if (parsed !== null && parsed > 0) return parsed;
  }
  return null;
}

function parseTruncgilPayload(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return null;
  }
  const goldToTry = {};
  const gram = extractTruncgilPrice(data.GRA ?? data['gram-altin']);
  const ceyrek = extractTruncgilPrice(data.CEYREKALTIN ?? data['ceyrek-altin']);
  const yarim = extractTruncgilPrice(data.YARIMALTIN ?? data['yarim-altin']);
  const tam = extractTruncgilPrice(data.TAMALTIN ?? data['tam-altin']);
  const republic = extractTruncgilPrice(data.CUMHURIYETALTINI ?? data['cumhuriyet-altini']);
  if (republic !== null) goldToTry.CUMHURIYET_ALTINI = republic;
  const ons = extractTruncgilPrice(data.ONS ?? data['ons']);

  if (gram !== null) goldToTry.GRAM_ALTIN = gram;
  if (ceyrek !== null) goldToTry.CEYREK_ALTIN = ceyrek;
  if (yarim !== null) goldToTry.YARIM_ALTIN = yarim;
  if (tam !== null) goldToTry.TAM_ALTIN = tam;
  if (ons !== null) goldToTry.ONS_USD = ons;

  const fxRatesToTry = {};
  for (let i = 0; i < SUPPLEMENT_CURRENCIES.length; i++) {
    const code = SUPPLEMENT_CURRENCIES[i];
    const price = extractTruncgilPrice(data[code] ?? data[code.toLowerCase()]);
    if (price !== null && price > 0) {
      fxRatesToTry[code] = price;
    }
  }

  if (Object.keys(goldToTry).length === 0 && Object.keys(fxRatesToTry).length === 0) {
    return null;
  }

  return { goldToTry, fxRatesToTry };
}

function writeJsonAtomicSync(filePath, data) {
  if (!filePath) return;
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  const json = JSON.stringify(data, null, 2);
  try {
    fs.writeFileSync(tmpPath, json, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    fs.writeFileSync(filePath, json, 'utf8');
  }
}

function readDiskCacheSync(filePath) {
  if (!filePath) return null;
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    if (parsed.schema !== 2 || parsed.base !== 'TRY' || !Number.isFinite(Number(parsed.fetchedAt))) return null;
    const ratesToTry = parsed.ratesToTry && typeof parsed.ratesToTry === 'object' ? parsed.ratesToTry : {};
    const goldToTry = parsed.goldToTry && typeof parsed.goldToTry === 'object' ? parsed.goldToTry : {};
    if (Object.keys(ratesToTry).length <= 1 && Object.keys(goldToTry).length === 0) return null;
    return {
      schema: 2, fxDate: parsed.fxDate, goldDate: parsed.goldDate,
      fetchedAt: Number(parsed.fetchedAt),
      updatedAtLabel: String(parsed.updatedAtLabel || formatUpdatedAtLabel(parsed.fetchedAt)),
      source: String(parsed.source || 'cache'),
      base: String(parsed.base || 'TRY'),
      ratesToTry,
      goldToTry,
    };
  } catch {
    return null;
  }
}

function createFxService(options = {}) {
  const {
    cacheFilePath = '',
    fetchImpl = null,
    nowFn = () => Date.now(),
    timeoutMs = DEFAULT_TIMEOUT_MS,
    ttlMs = FX_CACHE_TTL_MS,
  } = options;

  const doFetch = typeof fetchImpl === 'function'
    ? fetchImpl
    : (...args) => globalThis.fetch(...args);

  let memCache = null;
  let inFlightPromise = null;

  async function fetchWithTimeout(url) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => {
        try { controller.abort(); } catch {}
      }, timeoutMs)
      : null;

    try {
      const fetchOpts = {
        headers: {
          Accept: url === URL_PRIMARY_FX ? 'application/xml' : 'application/json',
          'User-Agent': 'Bedo-Desktop/1.0',
        },
      };
      if (controller) {
        fetchOpts.signal = controller.signal;
      }
      if (!fetchImpl && (url === URL_TRUNCGIL_V3 || url === URL_TRUNCGIL_V4)) {
        return await fetchRetailJson(url, fetchOpts);
      }
      const res = await doFetch(url, fetchOpts);
      if (!res || !res.ok) return null;
      if (url === URL_PRIMARY_FX) return await res.text();
      const data = await res.json();
      return data && typeof data === 'object' ? data : null;
    } catch {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function convertBaseTryRates(ratesObj) {
    if (!ratesObj || typeof ratesObj !== 'object' || Array.isArray(ratesObj)) return null;
    const ratesToTry = { TRY: 1 };
    let count = 0;
    for (const [code, rawRate] of Object.entries(ratesObj)) {
      const upper = String(code || '').trim().toUpperCase();
      if (!upper) continue;
      if (upper === 'TRY') {
        ratesToTry.TRY = 1;
        continue;
      }
      const r = Number(rawRate);
      if (Number.isFinite(r) && r > 0) {
        ratesToTry[upper] = 1 / r;
        count++;
      }
    }
    return count > 0 ? ratesToTry : null;
  }

  async function fetchFxCascade() {
    const tcmb = parseTcmb(await fetchWithTimeout(URL_PRIMARY_FX), nowFn());
    if (tcmb) return tcmb;

    // 2. Fallback FX #1: frankfurter.dev (base=TRY)
    const frankData = await fetchWithTimeout(URL_FALLBACK_FRANKFURTER);
    if (frankData && frankData.base === 'TRY' && recent(Date.parse(frankData.date), nowFn())) {
      const ratesToTry = convertBaseTryRates(frankData.rates);
      if (ratesToTry?.USD && ratesToTry.EUR) {
        return { source: 'frankfurter.dev', asOf: frankData.date, ratesToTry };
      }
    }

    // 3. Fallback FX #2: open.er-api.com (base=USD -> cross rates to TRY)
    const openErData = await fetchWithTimeout(URL_FALLBACK_OPEN_ER);
    if (openErData?.base_code === 'USD' && openErData.result === 'success' && recent(openErData.time_last_update_unix * 1000, nowFn()) && openErData.rates && typeof openErData.rates === 'object') {
      const tryPerUsd = Number(openErData.rates.TRY);
      if (Number.isFinite(tryPerUsd) && tryPerUsd > 0) {
        const ratesToTry = { TRY: 1, USD: tryPerUsd };
        for (const [code, rawRate] of Object.entries(openErData.rates)) {
          const upper = String(code || '').trim().toUpperCase();
          if (!upper || upper === 'TRY' || upper === 'USD') continue;
          const r = Number(rawRate);
          if (Number.isFinite(r) && r > 0) {
            ratesToTry[upper] = tryPerUsd / r;
          }
        }
        return { source: 'open.er-api.com', asOf: openErData.time_last_update_utc, ratesToTry };
      }
    }

    return null;
  }

  async function fetchGoldCascade() {
    // The Turkish feed lists separate retail selling prices for each coin.
    for (const url of [URL_TRUNCGIL_V3, URL_TRUNCGIL_V4, URL_TRUNCGIL_V3]) {
      const data = await fetchWithTimeout(url);
      if (typeof data?.Update_Date !== 'string') continue;
      const asOf = data.Update_Date.replace(' ', 'T') + '+03:00';
      if (!recent(Date.parse(asOf), nowFn(), 4 * 86400000)) continue;
      const parsed = parseTruncgilPayload(data);
      if (parsed && Object.keys(parsed.goldToTry).length) {
        return { source: 'truncgil', asOf, ...parsed };
      }
    }
    return parseSpotGold(await fetchWithTimeout('https://api.gold-api.com/price/XAU'), nowFn());
  }

  async function refreshFromProviders(staleCandidate) {
    const [fxRes, goldRes] = await Promise.all([
      fetchFxCascade(),
      fetchGoldCascade(),
    ]);

    const ratesToTry = fxRes ? { ...fxRes.ratesToTry } : { TRY: 1 };
    const goldToTry = goldRes ? { ...goldRes.goldToTry } : {};

    if (goldRes && goldRes.fxRatesToTry) {
      for (const [code, rate] of Object.entries(goldRes.fxRatesToTry)) {
        if (!ratesToTry[code]) {
          ratesToTry[code] = rate;
        }
      }
    }

    const hasFx = Object.keys(ratesToTry).length > 1;
    const hasGold = Object.keys(goldToTry).length > 0;

    if (!hasFx && !hasGold) {
      if (staleCandidate && recent(staleCandidate.fetchedAt, nowFn(), 24 * 3600000)) {
        return { ...staleCandidate, stale: true };
      }
      return null;
    }

    let fxSourceTag = fxRes ? fxRes.source : '';
    if (!fxSourceTag && hasFx && goldRes) {
      fxSourceTag = goldRes.source;
    }
    const sourceParts = [];
    if (fxSourceTag) sourceParts.push(fxSourceTag);
    if (goldRes && !sourceParts.includes(goldRes.source)) {
      sourceParts.push(goldRes.source);
    }

    const fetchedAt = nowFn();
    const snapshot = {
      schema: 2, fxDate: fxRes?.asOf || goldRes?.asOf, goldDate: goldRes?.asOf,
      fetchedAt,
      updatedAtLabel: formatUpdatedAtLabel(fetchedAt),
      source: sourceParts.join('+') || 'unknown',
      base: 'TRY',
      ratesToTry,
      goldToTry,
    };

    memCache = snapshot;
    try {
      writeJsonAtomicSync(cacheFilePath, snapshot);
    } catch {}

    return snapshot;
  }

  function getCachedSnapshot() {
    if (memCache) return memCache;
    const disk = readDiskCacheSync(cacheFilePath);
    if (disk) {
      memCache = disk;
    }
    return disk;
  }

  async function getFxRates({ force = false } = {}) {
    const cached = getCachedSnapshot();
    const now = nowFn();
    // A successful spot quote cannot fill a missing retail coin price.
    const complete = cached?.ratesToTry.USD && cached.ratesToTry.EUR &&
      ['GRAM_ALTIN', 'CEYREK_ALTIN', 'YARIM_ALTIN', 'TAM_ALTIN', 'CUMHURIYET_ALTINI', 'ONS_USD']
        .every(key => cached.goldToTry[key] > 0);
    const lifetime = complete ? ttlMs : Math.min(ttlMs, 30000);
    if (!force && cached && now >= cached.fetchedAt && now - cached.fetchedAt < lifetime) {
      return cached;
    }

    if (inFlightPromise) {
      return inFlightPromise;
    }

    inFlightPromise = refreshFromProviders(cached).finally(() => {
      inFlightPromise = null;
    });

    return inFlightPromise;
  }

  return {
    getFxRates,
    getCachedSnapshot,
  };
}

module.exports = {
  FX_CACHE_TTL_MS,
  parseLocalizedNumber,
  formatUpdatedAtLabel,
  createFxService,
};
