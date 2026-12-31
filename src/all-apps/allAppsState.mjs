export const ALL_APPS_PER_PAGE = 12;

export const ALL_APPS_FILTERS = ['all', 'bedo', 'pinned'];

export const BUILT_IN_APP_SPECS = [
  {
    id: 'music',
    tabId: 'music',
    labelKey: 'allApps.music',
    kind: 'icon',
    accentHex: '#fa2d48',
    accentRgb: '250, 45, 72',
  },
  {
    id: 'drop',
    tabId: 'drop',
    labelKey: 'allApps.drop',
    kind: 'icon',
    accentHex: '#38bdf8',
    accentRgb: '56, 189, 248',
  },
  {
    id: 'robo',
    tabId: 'robo',
    fixedLabel: 'Bedo',
    kind: 'bedo',
    accentHex: '#a9c8ff',
    accentRgb: '169, 200, 255',
  },
  {
    id: 'timer',
    tabId: 'timer',
    labelKey: 'allApps.focus',
    kind: 'icon',
    accentHex: '#f59e0b',
    accentRgb: '245, 158, 11',
  },
  {
    id: 'notes',
    tabId: 'notes',
    labelKey: 'allApps.note',
    kind: 'icon',
    accentHex: '#facc15',
    accentRgb: '250, 204, 21',
  },
  {
    id: 'cal',
    tabId: 'cal',
    labelKey: 'allApps.calendar',
    kind: 'calendar',
    accentHex: '#ff453a',
    accentRgb: '255, 69, 58',
  },
  {
    id: 'mirror',
    tabId: 'mirror',
    labelKey: 'allApps.mirror',
    kind: 'icon',
    accentHex: '#818cf8',
    accentRgb: '129, 140, 248',
  },
  {
    id: 'settings',
    tabId: 'settings',
    labelKey: 'allApps.settings',
    kind: 'icon',
    accentHex: '#94a3b8',
    accentRgb: '148, 163, 184',
  },
];

export function normalizeAppsFilter(filter) {
  return ALL_APPS_FILTERS.includes(filter) ? filter : 'all';
}

export function filterForKey(filter, key) {
  const index = ALL_APPS_FILTERS.indexOf(normalizeAppsFilter(filter));
  const count = ALL_APPS_FILTERS.length;
  if (key === 'Home') return ALL_APPS_FILTERS[0];
  if (key === 'End') return ALL_APPS_FILTERS[count - 1];
  if (key === 'ArrowLeft') return ALL_APPS_FILTERS[(index + count - 1) % count];
  if (key === 'ArrowRight') return ALL_APPS_FILTERS[(index + 1) % count];
  return null;
}

export function filterAppItems({ builtInItems = [], shortcutItems = [], filter = 'all' } = {}) {
  const normalized = normalizeAppsFilter(filter);
  const safeBuiltIn = Array.isArray(builtInItems) ? builtInItems : [];
  const safeShortcuts = Array.isArray(shortcutItems) ? shortcutItems : [];

  if (normalized === 'bedo') {
    return [...safeBuiltIn];
  }
  if (normalized === 'pinned') {
    return [...safeShortcuts];
  }
  return [...safeBuiltIn, ...safeShortcuts];
}

export function paginateAppItems(items = [], page = 0, perPage = ALL_APPS_PER_PAGE) {
  const safeItems = Array.isArray(items) ? items : [];
  const safePerPage = Math.max(1, Math.floor(Number(perPage) || ALL_APPS_PER_PAGE));
  const totalPages = Math.max(1, Math.ceil(safeItems.length / safePerPage));
  const rawPage = Number.isFinite(Number(page)) ? Math.floor(Number(page)) : 0;
  const safePage = Math.max(0, Math.min(totalPages - 1, rawPage));
  const start = safePage * safePerPage;
  const pageItems = safeItems.slice(start, start + safePerPage);

  return {
    pageItems,
    safePage,
    totalPages,
    hasPrev: safePage > 0,
    hasNext: safePage < totalPages - 1,
  };
}

export function formatCalendarBadge(date = new Date(), langCode = 'en') {
  const candidate = date instanceof Date ? date : new Date(date);
  const safeDate = Number.isNaN(candidate.getTime()) ? new Date() : candidate;
  const locale = langCode === 'tr' ? 'tr-TR' : 'en-US';
  const rawWeekday = new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(safeDate);
  const weekday = rawWeekday.replace(/\.+$/, '').trim().toLocaleUpperCase(locale);

  return {
    weekday,
    day: String(safeDate.getDate()),
  };
}
