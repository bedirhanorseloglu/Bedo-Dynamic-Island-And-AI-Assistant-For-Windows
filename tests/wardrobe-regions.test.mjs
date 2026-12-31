import test from 'node:test';
import assert from 'node:assert/strict';
import { COUNTRIES, HOLIDAY_RULES, detectUserCountry, getActiveHoliday, getUpcomingHolidays, resolveEffectiveOutfit } from '../src/wardrobe/holidayCatalog.mjs';
import { getOutfitDefinition } from '../src/wardrobe/outfitCatalog.mjs';

test('each country has distinct localized designs and shares the worldwide calendar', () => {
  const regional = HOLIDAY_RULES.filter(h => h.country !== 'GLOBAL');
  assert.equal(new Set(regional.map(h => h.outfit)).size, regional.length);
  for (const { code } of COUNTRIES.filter(c => !['AUTO','GLOBAL'].includes(c.code))) {
    const list = getUpcomingHolidays(code, new Date(2027, 0, 3), Infinity);
    assert.ok(list.some(h => h.country === code));
    assert.ok(list.every(h => h.country === code || h.country === 'GLOBAL'));
    for (const h of list.filter(h => h.country === code)) {
      const outfit = getOutfitDefinition(h.outfit);
      assert.equal(outfit.region, code);
      assert.ok(h.label.tr && h.label.en && outfit.label.tr && outfit.label.en);
      const date = new Date(2027, h.start[0] - 1, h.start[1]);
      assert.equal(resolveEffectiveOutfit('Cat', true, code, date), h.outfit);
      assert.equal(resolveEffectiveOutfit('Cat', false, code, date), 'Cat');
    }
  }
});

test('Turkey keeps Earth Day separate from Children’s Day and restores manual selection', () => {
  assert.equal(getActiveHoliday('TR', new Date(2027, 3, 22)).outfit, 'Sprout');
  assert.equal(getActiveHoliday('TR', new Date(2027, 3, 23)).outfit, 'TrBalloons');
  assert.equal(getActiveHoliday('TR', new Date(2027, 3, 24)), null);
  assert.equal(getActiveHoliday('TR', new Date(2027, 9, 29)).outfit, 'TrFlag');
});

test('Thanksgiving rolls forward to the fourth Thursday of the next year', () => {
  assert.equal(getActiveHoliday('US', new Date(2026, 10, 26)).outfit, 'UsHarvest');
  assert.equal(getActiveHoliday('US', new Date(2027, 10, 26)), null);
  const next = getUpcomingHolidays('US', new Date(2026, 10, 27), Infinity).find(h => h.id === 'us_thanksgiving');
  assert.deepEqual(next.start, [11, 25]);
  assert.equal(next.daysUntil, 363);
});

test('additional regions are selectable and detected using local time zones', () => {
  for (const [timeZone, code] of Object.entries({
    'America/Toronto': 'CA', 'Europe/Rome': 'IT', 'America/Mexico_City': 'MX',
    'Asia/Calcutta': 'IN', 'Asia/Kolkata': 'IN',
  })) {
    assert.equal(detectUserCountry({ timeZone }), code);
    assert.equal(detectUserCountry({ timeZone, countryCode: 'JP' }), 'JP');
  }
});
