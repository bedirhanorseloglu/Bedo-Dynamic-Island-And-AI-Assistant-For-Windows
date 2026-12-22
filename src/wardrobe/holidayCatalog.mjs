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
};

const SUPPORTED_SET = new Set(COUNTRIES.map((c) => c.code).filter((c) => c !== 'AUTO'));

// Dates are inclusive [startMonth, startDay] .. [endMonth, endDay] (1-based).
// Ranges may wrap across year end (e.g., Dec 20 .. Jan 2).
export const HOLIDAY_RULES = [
  // ---- Türkiye ----
  {
    id: 'tr_23_nisan',
    country: 'TR',
    outfit: 'TrFlag',
    start: [4, 22],
    end: [4, 24],
    label: { tr: '23 Nisan Ulusal Egemenlik ve Çocuk Bayramı', en: 'National Sovereignty & Children’s Day' },
    shortLabel: { tr: '23 Nisan', en: 'Apr 23' },
  },
  {
    id: 'tr_19_mayis',
    country: 'TR',
    outfit: 'TrFlag',
    start: [5, 18],
    end: [5, 20],
    label: { tr: '19 Mayıs Gençlik ve Spor Bayramı', en: 'Youth & Sports Day' },
    shortLabel: { tr: '19 Mayıs', en: 'May 19' },
  },
  {
    id: 'tr_30_agustos',
    country: 'TR',
    outfit: 'TrFlag',
    start: [8, 29],
    end: [8, 31],
    label: { tr: '30 Ağustos Zafer Bayramı', en: 'Victory Day' },
    shortLabel: { tr: '30 Ağustos', en: 'Aug 30' },
  },
  {
    id: 'tr_29_ekim',
    country: 'TR',
    outfit: 'TrFlag',
    start: [10, 28],
    end: [10, 30],
    label: { tr: '29 Ekim Cumhuriyet Bayramı', en: 'Republic Day' },
    shortLabel: { tr: '29 Ekim', en: 'Oct 29' },
  },
  {
    id: 'tr_10_kasim',
    country: 'TR',
    outfit: 'TrRibbon',
    start: [11, 10],
    end: [11, 10],
    label: { tr: '10 Kasım Atatürk’ü Anma Günü', en: 'Atatürk Memorial Day' },
    shortLabel: { tr: '10 Kasım', en: 'Nov 10' },
  },

  // ---- United States ----
  {
    id: 'us_july_4',
    country: 'US',
    outfit: 'StarCap',
    start: [7, 3],
    end: [7, 5],
    label: { tr: '4 Temmuz Bağımsızlık Günü', en: 'Independence Day' },
    shortLabel: { tr: '4 Temmuz', en: 'July 4' },
  },

  // ---- France ----
  {
    id: 'fr_bastille',
    country: 'FR',
    outfit: 'FrBeret',
    start: [7, 13],
    end: [7, 15],
    label: { tr: '14 Temmuz Bastille Günü', en: 'Bastille Day' },
    shortLabel: { tr: '14 Temmuz', en: 'July 14' },
  },

  // ---- Germany ----
  {
    id: 'de_unity',
    country: 'DE',
    outfit: 'DeRibbon',
    start: [10, 2],
    end: [10, 4],
    label: { tr: 'Alman Birliği Günü', en: 'German Unity Day' },
    shortLabel: { tr: '3 Ekim', en: 'Oct 3' },
  },

  // ---- Japan ----
  {
    id: 'jp_sakura',
    country: 'JP',
    outfit: 'Sakura',
    start: [3, 25],
    end: [4, 15],
    label: { tr: 'Sakura Mevsimi', en: 'Sakura Season' },
    shortLabel: { tr: 'Sakura', en: 'Sakura' },
  },

  // ---- Brazil ----
  {
    id: 'br_independence',
    country: 'BR',
    outfit: 'StarCap',
    start: [9, 6],
    end: [9, 8],
    label: { tr: 'Brezilya Bağımsızlık Günü', en: 'Independence Day' },
    shortLabel: { tr: '7 Eylül', en: 'Sep 7' },
  },

  // ---- United Kingdom ----
  {
    id: 'gb_guy_fawkes',
    country: 'GB',
    outfit: 'Crown',
    start: [11, 4],
    end: [11, 6],
    label: { tr: 'Bonfire Night', en: 'Bonfire Night' },
    shortLabel: { tr: '5 Kasım', en: 'Nov 5' },
  },

  // ---- Global ----
  {
    id: 'global_valentine',
    country: 'GLOBAL',
    outfit: 'HeartBand',
    start: [2, 13],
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

  const countryMatch = HOLIDAY_RULES.find(
    (h) => h.country === normalized && isDateInHolidayRange(m, d, h.start, h.end)
  );
  if (countryMatch) return countryMatch;

  return (
    HOLIDAY_RULES.find(
      (h) => h.country === 'GLOBAL' && isDateInHolidayRange(m, d, h.start, h.end)
    ) || null
  );
}

/**
 * Computes days until the next occurrence of a holiday's start date (0 if active today).
 */
export function getDaysUntilHoliday(holiday, date = new Date()) {
  const startOfToday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const m = startOfToday.getMonth() + 1;
  const d = startOfToday.getDate();
  if (isDateInHolidayRange(m, d, holiday.start, holiday.end)) return 0;

  const [sm, sd] = holiday.start;
  let target = new Date(startOfToday.getFullYear(), sm - 1, sd);
  if (target < startOfToday) {
    target = new Date(startOfToday.getFullYear() + 1, sm - 1, sd);
  }
  const diffMs = target.getTime() - startOfToday.getTime();
  return Math.round(diffMs / 86400000);
}

export function getUpcomingHolidays(countryCode = 'GLOBAL', date = new Date(), limit = 4) {
  const normalized = String(countryCode || 'GLOBAL').toUpperCase();
  const eligible = HOLIDAY_RULES.filter(
    (h) => h.country === normalized || h.country === 'GLOBAL'
  );
  return eligible
    .map((holiday) => ({
      ...holiday,
      daysUntil: getDaysUntilHoliday(holiday, date),
    }))
    .sort((a, b) => {
      if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
      // Country-specific holidays precede global on tie
      if (a.country !== b.country) return a.country === 'GLOBAL' ? 1 : -1;
      return 0;
    })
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
