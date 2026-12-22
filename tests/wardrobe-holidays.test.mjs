import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectUserCountry,
  getActiveHoliday,
  getUpcomingHolidays,
  isDateInHolidayRange,
  resolveEffectiveOutfit,
} from '../src/wardrobe/holidayCatalog.mjs';
import {
  getOutfitDefinition,
  getOutfitsByCategory,
} from '../src/wardrobe/outfitCatalog.mjs';

test('detectUserCountry respects explicit countryCode first', () => {
  assert.equal(detectUserCountry({ countryCode: 'JP', timeZone: 'Europe/Istanbul' }), 'JP');
  assert.equal(detectUserCountry({ countryCode: 'us', timeZone: 'Europe/Istanbul' }), 'US');
});

test('detectUserCountry maps timezones and locales accurately', () => {
  assert.equal(detectUserCountry({ countryCode: 'AUTO', timeZone: 'Europe/Istanbul' }), 'TR');
  assert.equal(detectUserCountry({ countryCode: 'AUTO', timeZone: 'America/New_York' }), 'US');
  assert.equal(detectUserCountry({ countryCode: 'AUTO', timeZone: 'Asia/Tokyo' }), 'JP');
  assert.equal(detectUserCountry({ countryCode: 'AUTO', timeZone: 'UTC', locale: 'de-DE' }), 'DE');
  assert.equal(detectUserCountry({ countryCode: 'AUTO', timeZone: 'UTC', locale: 'en-US' }), 'US');
});

test('isDateInHolidayRange handles normal and year-wrapping ranges', () => {
  assert.equal(isDateInHolidayRange(10, 29, [10, 28], [10, 30]), true);
  assert.equal(isDateInHolidayRange(10, 27, [10, 28], [10, 30]), false);
  assert.equal(isDateInHolidayRange(12, 22, [12, 20], [1, 2]), true);
  assert.equal(isDateInHolidayRange(1, 2, [12, 20], [1, 2]), true);
  assert.equal(isDateInHolidayRange(1, 3, [12, 20], [1, 2]), false);
});

test('country-specific holiday takes precedence over global Halloween on Oct 29 in TR', () => {
  const oct29 = new Date(2026, 9, 29);
  const trHoliday = getActiveHoliday('TR', oct29);
  assert.equal(trHoliday?.id, 'tr_29_ekim');
  assert.equal(trHoliday?.outfit, 'TrFlag');

  const usHoliday = getActiveHoliday('US', oct29);
  assert.equal(usHoliday?.id, 'global_halloween');
  assert.equal(usHoliday?.outfit, 'Witch');
});

test('Nov 10 memorial ribbon activates for TR and not US', () => {
  const nov10 = new Date(2026, 10, 10);
  assert.equal(getActiveHoliday('TR', nov10)?.outfit, 'TrRibbon');
  assert.equal(getActiveHoliday('US', nov10), null);
});

test('resolveEffectiveOutfit respects seasonal toggle and falls back cleanly', () => {
  const dec22 = new Date(2026, 11, 22);
  assert.equal(resolveEffectiveOutfit('Crown', true, 'TR', dec22), 'Santa');
  assert.equal(resolveEffectiveOutfit('Crown', false, 'TR', dec22), 'Crown');
  assert.equal(resolveEffectiveOutfit('Best', false, 'TR', dec22), 'None');
});

test('getUpcomingHolidays returns sorted upcoming holidays starting with active today', () => {
  const dec22 = new Date(2026, 11, 22);
  const list = getUpcomingHolidays('TR', dec22, 4);
  assert.equal(list.length, 4);
  assert.equal(list[0].id, 'global_winter');
  assert.equal(list[0].daysUntil, 0);
  assert.ok(list[1].daysUntil >= list[0].daysUntil);
});

test('outfit catalog splits cleanly into classic and seasonal categories', () => {
  assert.ok(getOutfitsByCategory('classic').length >= 10);
  assert.ok(getOutfitsByCategory('seasonal').length >= 8);
  assert.equal(getOutfitDefinition('Best').id, 'None');
  assert.equal(getOutfitDefinition('Sakura').region, 'JP');
});
