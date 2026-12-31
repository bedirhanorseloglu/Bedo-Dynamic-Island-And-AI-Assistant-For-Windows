import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_APPS_PER_PAGE,
  ALL_APPS_FILTERS,
  BUILT_IN_APP_SPECS,
  normalizeAppsFilter,
  filterForKey,
  filterAppItems,
  paginateAppItems,
  formatCalendarBadge,
} from '../src/all-apps/allAppsState.mjs';

test('filter keys wrap, jump to either end and leave other keys alone', () => {
  assert.equal(filterForKey('all', 'ArrowLeft'), 'pinned');
  assert.equal(filterForKey('pinned', 'ArrowRight'), 'all');
  assert.equal(filterForKey('all', 'ArrowRight'), 'bedo');
  assert.equal(filterForKey('bedo', 'Home'), 'all');
  assert.equal(filterForKey('bedo', 'End'), 'pinned');
  assert.equal(filterForKey('all', 'Escape'), null);
});

test('BUILT_IN_APP_SPECS defines the 8 canonical modules in order with valid accents', () => {
  assert.equal(ALL_APPS_PER_PAGE, 12);
  assert.deepEqual(ALL_APPS_FILTERS, ['all', 'bedo', 'pinned']);
  assert.deepEqual(
    BUILT_IN_APP_SPECS.map((item) => item.id),
    ['music', 'drop', 'robo', 'timer', 'notes', 'cal', 'mirror', 'settings']
  );

  for (const spec of BUILT_IN_APP_SPECS) {
    assert.match(spec.accentHex, /^#[0-9a-f]{6}$/i);
    assert.match(spec.accentRgb, /^\d{1,3},\s*\d{1,3},\s*\d{1,3}$/);
    assert.ok(spec.labelKey || spec.fixedLabel);
  }
});

test('normalizeAppsFilter returns valid filters and falls back to all', () => {
  assert.equal(normalizeAppsFilter('all'), 'all');
  assert.equal(normalizeAppsFilter('bedo'), 'bedo');
  assert.equal(normalizeAppsFilter('pinned'), 'pinned');
  assert.equal(normalizeAppsFilter('unknown'), 'all');
  assert.equal(normalizeAppsFilter(null), 'all');
  assert.equal(normalizeAppsFilter(undefined), 'all');
});

test('filterAppItems separates built-in, pinned, and combined collections', () => {
  const builtInItems = [{ id: 'music' }, { id: 'drop' }];
  const shortcutItems = [{ id: 'sc-1' }, { id: 'sc-2' }, { id: 'sc-3' }];

  assert.deepEqual(
    filterAppItems({ builtInItems, shortcutItems, filter: 'all' }).map((i) => i.id),
    ['music', 'drop', 'sc-1', 'sc-2', 'sc-3']
  );
  assert.deepEqual(
    filterAppItems({ builtInItems, shortcutItems, filter: 'bedo' }).map((i) => i.id),
    ['music', 'drop']
  );
  assert.deepEqual(
    filterAppItems({ builtInItems, shortcutItems, filter: 'pinned' }).map((i) => i.id),
    ['sc-1', 'sc-2', 'sc-3']
  );
  assert.deepEqual(
    filterAppItems({ builtInItems, shortcutItems, filter: 'invalid' }).map((i) => i.id),
    ['music', 'drop', 'sc-1', 'sc-2', 'sc-3']
  );
});

test('paginateAppItems slices 12 per page and clamps out-of-range indices', () => {
  const empty = paginateAppItems([], 2);
  assert.deepEqual(empty, {
    pageItems: [],
    safePage: 0,
    totalPages: 1,
    hasPrev: false,
    hasNext: false,
  });

  const items = Array.from({ length: 26 }, (_, idx) => ({ id: `app-${idx}` }));

  const first = paginateAppItems(items, -5);
  assert.equal(first.safePage, 0);
  assert.equal(first.totalPages, 3);
  assert.equal(first.pageItems.length, 12);
  assert.equal(first.hasPrev, false);
  assert.equal(first.hasNext, true);
  assert.equal(first.pageItems[0].id, 'app-0');

  const middle = paginateAppItems(items, 1);
  assert.equal(middle.safePage, 1);
  assert.equal(middle.pageItems.length, 12);
  assert.equal(middle.hasPrev, true);
  assert.equal(middle.hasNext, true);
  assert.equal(middle.pageItems[0].id, 'app-12');

  const last = paginateAppItems(items, 99);
  assert.equal(last.safePage, 2);
  assert.equal(last.pageItems.length, 2);
  assert.equal(last.hasPrev, true);
  assert.equal(last.hasNext, false);
  assert.equal(last.pageItems[0].id, 'app-24');
});

test('formatCalendarBadge formats Turkish and English weekdays cleanly without trailing dots', () => {
  const sampleDate = new Date(2026, 11, 26, 12, 0, 0); // Saturday, Dec 26, 2026
  const en = formatCalendarBadge(sampleDate, 'en');
  assert.equal(en.weekday, 'SAT');
  assert.equal(en.day, '26');

  const tr = formatCalendarBadge(sampleDate, 'tr');
  assert.equal(tr.day, '26');
  assert.equal(tr.weekday.includes('.'), false);
  assert.ok(tr.weekday.length >= 2);

  const fallback = formatCalendarBadge(new Date('invalid-date'), 'en');
  assert.ok(fallback.weekday.length >= 2);
  assert.match(fallback.day, /^\d{1,2}$/);
});
