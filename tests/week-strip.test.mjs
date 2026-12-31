import test from 'node:test';
import assert from 'node:assert/strict';
import { getWeekStrip } from '../src/home-layouts/weekStrip.mjs';

test('Turkish week rolls into January without mutating the clock', () => {
  const now = new Date(2026, 11, 31, 23);
  const days = getWeekStrip(now, 'tr');
  assert.deepEqual(days.map(d => d.day), [28, 29, 30, 31, 1, 2, 3]);
  assert.deepEqual(days.filter(d => d.today), [{ day: 31, today: true }]);
  assert.equal(now.getHours(), 23);
  assert.equal(now.getDate(), 31);
});

test('Sunday starts the US week and ends the Turkish week across leap day', () => {
  const sunday = new Date(2024, 2, 3);
  assert.equal(getWeekStrip(sunday, 'en')[0].today, true);
  const days = getWeekStrip(sunday, 'tr');
  assert.equal(days[6].today, true);
  assert.equal(days[3].day, 29);
});
