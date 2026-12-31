// Pure domain logic for country-aware special day / holiday wardrobe resolution.
// Importable in Node unit tests without Electron or DOM dependencies.

export const COUNTRIES = [
  { code: 'AUTO', label: { tr: 'Otomatik algıla', en: 'Auto detect' } },
  { code: 'TR', label: { tr: 'Türkiye', en: 'Türkiye' } },
  { code: 'US', label: { tr: 'ABD', en: 'United States' } },
  { code: 'GB', label: { tr: 'Birleşik Krallık', en: 'United Kingdom' } },
  { code: 'DE', label: { tr: 'Almanya', en: 'Germany' } },
  { code: 'FR', label: { tr: 'Fransa', en: 'France' } },
  { code: 'JP', label: { tr: 'Japonya', en: 'Japan' } },
  { code: 'BR', label: { tr: 'Brezilya', en: 'Brazil' } },
  { code: 'CA', label: { tr: 'Kanada', en: 'Canada' } },
  { code: 'IT', label: { tr: 'İtalya', en: 'Italy' } },
  { code: 'MX', label: { tr: 'Meksika', en: 'Mexico' } },
  { code: 'IN', label: { tr: 'Hindistan', en: 'India' } },
  { code: 'GLOBAL', label: { tr: 'Evrensel', en: 'Global' } },
];

const TIMEZONE_TO_COUNTRY = {
  'europe/istanbul': 'TR',
  'asia/istanbul': 'TR',
  'america/new_york': 'US',
  'america/chicago': 'US',
  'america/denver': 'US',
  'america/los_angeles': 'US',
  'america/phoenix': 'US',
  'america/anchorage': 'US',
  'pacific/honolulu': 'US',
  'europe/london': 'GB',
  'europe/berlin': 'DE',
  'europe/munich': 'DE',
  'europe/paris': 'FR',
  'asia/tokyo': 'JP',
  'america/sao_paulo': 'BR',
  'america/fortaleza': 'BR',
  'america/manaus': 'BR',
  'america/toronto': 'CA',
  'america/vancouver': 'CA',
  'america/edmonton': 'CA',
  'america/winnipeg': 'CA',
  'america/halifax': 'CA',
  'america/st_johns': 'CA',
  'america/regina': 'CA',
  'europe/rome': 'IT',
  'america/mexico_city': 'MX',
  'america/monterrey': 'MX',
  'america/tijuana': 'MX',
  'america/cancun': 'MX',
  'asia/kolkata': 'IN',
  'asia/calcutta': 'IN',
};

const SUPPORTED_SET = new Set(COUNTRIES.map((c) => c.code).filter((c) => c !== 'AUTO'));

// Dates refer to local calendar days, not substitute days off.
function event(id, country, outfit, start, tr, en, end = start) {
  const label = { tr, en };
  return { id, country, outfit, start, end, label, shortLabel: label };
}

// Fourth Thursday in November. Recompute for the target year after rollover.
function thanksgiving(year) {
  const first = new Date(year, 10, 1).getDay();
  return [11, 22 + (4 - first + 7) % 7];
}

export const HOLIDAY_RULES = [
  event('tr_18_mart', 'TR', 'TrCarnation', [3, 18], 'Çanakkale Zaferi ve Şehitleri Anma', 'Çanakkale Remembrance'),
  event('tr_23_nisan', 'TR', 'TrBalloons', [4, 23], 'Ulusal Egemenlik ve Çocuk Bayramı', 'Sovereignty & Children’s Day'),
  event('tr_19_mayis', 'TR', 'TrSport', [5, 19], 'Atatürk’ü Anma, Gençlik ve Spor Bayramı', 'Atatürk, Youth & Sports Day'),
  event('tr_30_agustos', 'TR', 'TrLaurel', [8, 30], 'Zafer Bayramı', 'Victory Day'),
  event('tr_29_ekim', 'TR', 'TrFlag', [10, 29], 'Cumhuriyet Bayramı', 'Republic Day'),
  event('tr_10_kasim', 'TR', 'TrRibbon', [11, 10], 'Atatürk’ü Anma Günü', 'Atatürk Memorial Day'),
  event('us_july_4', 'US', 'StarCap', [7, 4], 'Bağımsızlık Günü', 'Independence Day'),
  { ...event('us_thanksgiving', 'US', 'UsHarvest', thanksgiving(new Date().getFullYear()), 'Şükran Günü', 'Thanksgiving'), dateForYear: thanksgiving },
  event('fr_music', 'FR', 'FrMusic', [6, 21], 'Müzik Bayramı', 'Fête de la Musique'),
  event('fr_bastille', 'FR', 'FrBeret', [7, 14], 'Fransa Ulusal Bayramı', 'Bastille Day'),
  event('de_labor', 'DE', 'DeWorker', [5, 1], 'Emek Bayramı', 'Labour Day'),
  event('de_unity', 'DE', 'DeRibbon', [10, 3], 'Alman Birliği Günü', 'German Unity Day'),
  event('jp_sakura', 'JP', 'Sakura', [3, 25], 'Sakura Mevsimi', 'Sakura Season', [4, 15]),
  event('jp_children', 'JP', 'JpKabuto', [5, 5], 'Çocuklar Günü', 'Children’s Day'),
  event('br_sao_joao', 'BR', 'BrStraw', [6, 24], 'São João Şenliği', 'São João Festival'),
  event('br_independence', 'BR', 'BrVisor', [9, 7], 'Bağımsızlık Günü', 'Independence Day'),
  event('gb_guy_fawkes', 'GB', 'GbFire', [11, 5], 'Şenlik Ateşi Gecesi', 'Bonfire Night'),
  event('gb_armistice', 'GB', 'GbPoppy', [11, 11], 'Ateşkes Günü', 'Armistice Day'),
  event('ca_day', 'CA', 'CaMaple', [7, 1], 'Kanada Günü', 'Canada Day'),
  event('it_republic', 'IT', 'ItCockade', [6, 2], 'Cumhuriyet Bayramı', 'Republic Day'),
  event('mx_independence', 'MX', 'MxBell', [9, 16], 'Bağımsızlık Günü', 'Independence Day'),
  event('in_republic', 'IN', 'InWheel', [1, 26], 'Cumhuriyet Bayramı', 'Republic Day'),

  // ---- Global ----
  {
    id: 'global_valentine',
    country: 'GLOBAL',
    outfit: 'HeartBand',
    start: [2, 14],
    end: [2, 14],
    label: { tr: 'Sevgililer Günü', en: 'Valentine’s Day' },
    shortLabel: { tr: '14 Şubat', en: 'Feb 14' },
  },
  {
    id: 'global_earth_day',
    country: 'GLOBAL',
    outfit: 'Sprout',
    start: [4, 22],
    end: [4, 22],
    label: { tr: 'Dünya Günü', en: 'Earth Day' },
    shortLabel: { tr: '22 Nisan', en: 'Apr 22' },
  },
  {
    id: 'global_halloween',
    country: 'GLOBAL',
    outfit: 'Witch',
    start: [10, 25],
    end: [11, 1],
    label: { tr: 'Cadılar Bayramı', en: 'Halloween' },
    shortLabel: { tr: 'Halloween', en: 'Halloween' },
  },
  {
    id: 'global_winter',
    country: 'GLOBAL',
    outfit: 'Santa',
    start: [12, 20],
    end: [1, 2],
    label: { tr: 'Yılbaşı & Kış Sezonu', en: 'New Year & Winter' },
    shortLabel: { tr: 'Yılbaşı', en: 'New Year' },
  },
];

function mdNumber(month, day) {
  return month * 100 + day;
}

export function isDateInHolidayRange(month, day, start, end) {
  const cur = mdNumber(month, day);
  const s = mdNumber(start[0], start[1]);
  const e = mdNumber(end[0], end[1]);
  if (s <= e) return cur >= s && cur <= e;
  // Wraps across Dec 31 -> Jan 1
  return cur >= s || cur <= e;
}

export function detectUserCountry({
  countryCode = 'AUTO',
  timeZone,
  locale,
  language,
} = {}) {
  const explicit = String(countryCode || 'AUTO').toUpperCase();
  if (explicit !== 'AUTO' && SUPPORTED_SET.has(explicit)) {
    return explicit;
  }

  let tz = timeZone;
  if (!tz) {
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {}
  }
  if (tz) {
    const mapped = TIMEZONE_TO_COUNTRY[String(tz).toLowerCase()];
    if (mapped) return mapped;
  }

  let loc = locale;
  if (!loc && typeof navigator !== 'undefined') {
    loc = navigator.language;
  }
  if (loc) {
    const parts = String(loc).split(/[-_]/);
    if (parts.length >= 2) {
      const region = parts[1].toUpperCase();
      if (SUPPORTED_SET.has(region)) return region;
    }
    if (String(parts[0]).toLowerCase() === 'tr') return 'TR';
  }

  if (String(language || '').toLowerCase() === 'tr') return 'TR';
  return 'GLOBAL';
}

export function getCountryLabel(code, lang = 'tr') {
  const found = COUNTRIES.find((c) => c.code === String(code || 'GLOBAL').toUpperCase());
  const l = lang === 'tr' ? 'tr' : 'en';
  return found ? found.label[l] : code;
}

/**
 * Returns the highest-priority active holiday for a given country and date.
 * Country-specific holidays take precedence over GLOBAL ones (e.g. Oct 29
 * Republic Day in TR takes priority over Halloween window).
 */
export function getActiveHoliday(countryCode = 'GLOBAL', date = new Date()) {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const normalized = String(countryCode || 'GLOBAL').toUpperCase();

  for (const rule of HOLIDAY_RULES) {
    if (rule.country !== normalized) continue;
    const h = inYear(rule, date.getFullYear());
    if (isDateInHolidayRange(m, d, h.start, h.end)) return h;
  }

  return (
    HOLIDAY_RULES.find(
      (h) => h.country === 'GLOBAL' && isDateInHolidayRange(m, d, h.start, h.end)
    ) || null
  );
}

function inYear(rule, year) {
  if (!rule.dateForYear) return rule;
  const start = rule.dateForYear(year);
  return { ...rule, start, end: start };
}

function occurrence(rule, date) {
  let year = date.getFullYear();
  let h = inYear(rule, year);
  const month = date.getMonth() + 1;
  const day = date.getDate();
  if (isDateInHolidayRange(month, day, h.start, h.end)) return { ...h, daysUntil: 0 };
  if (mdNumber(month, day) > mdNumber(...h.start)) h = inYear(rule, ++year);
  const from = Date.UTC(date.getFullYear(), month - 1, day);
  const to = Date.UTC(year, h.start[0] - 1, h.start[1]);
  return { ...h, daysUntil: (to - from) / 86400000 };
}

export function getDaysUntilHoliday(holiday, date = new Date()) {
  return occurrence(holiday, date).daysUntil;
}

export function getUpcomingHolidays(countryCode = 'GLOBAL', date = new Date(), limit = 4) {
  const country = String(countryCode || 'GLOBAL').toUpperCase();
  return HOLIDAY_RULES.filter(h => h.country === country || h.country === 'GLOBAL')
    .map(rule => occurrence(rule, date))
    .sort((a, b) => a.daysUntil - b.daysUntil || Number(a.country === 'GLOBAL') - Number(b.country === 'GLOBAL'))
    .slice(0, limit);
}

/**
 * Single source of truth for Bedo's active outfit across Island, Logo, and Wardrobe.
 */
export function resolveEffectiveOutfit(
  outfit = 'None',
  seasonalOutfits = false,
  countryCode = 'AUTO',
  date = new Date()
) {
  if (seasonalOutfits) {
    const resolvedCountry = detectUserCountry({ countryCode });
    const active = getActiveHoliday(resolvedCountry, date);
    if (active) return active.outfit;
  }
  return !outfit || outfit === 'Best' ? 'None' : outfit;
}
