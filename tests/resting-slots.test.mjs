import test from 'node:test';
import assert from 'node:assert/strict';
import { restingSlot, shortSlotDate, unreadSlotCount } from '../src/island/restingSlots.mjs';

test('removed and missing indicators occupy no space', () => {
  for (const key of ['Wi-Fi', 'Bluetooth', 'Nothing', undefined, null, 'invalid']) {
    assert.equal(restingSlot(key), 'Nothing');
  }
  for (const key of ['Date', 'Unread', 'Time', 'Battery']) assert.equal(restingSlot(key), key);
});

test('date follows the locale and omits the year', () => {
  const date = new Date(2026, 0, 1);
  assert.equal(shortSlotDate(date, 'tr-TR'), '1 Oca');
  assert.equal(shortSlotDate(date, 'en-US'), 'Jan 1');
});

test('unread count stays compact', () => {
  assert.deepEqual([0, 1, 99, 100, 145].map(unreadSlotCount), ['0', '1', '99', '99+', '99+']);
});
