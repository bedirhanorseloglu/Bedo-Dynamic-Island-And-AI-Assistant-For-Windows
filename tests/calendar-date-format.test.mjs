import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import {
  buildAgendaAddedNotification,
  formatCalendarDate,
  formatCalendarNotificationText,
  isCalendarNotification,
  isInternalVirtualAppId,
  parseCalendarDateParts,
} from '../src/calendar/calendarDateFormat.mjs';

const require = createRequire(import.meta.url);
const cjsCalendarFormat = require('../electron/calendar-date-format.cjs');

test('formatCalendarDate formats ISO dates as Gün Ay adı Yıl in Turkish and English', () => {
  assert.equal(formatCalendarDate('2026-12-24', { lang: 'tr' }), '24 Aralık 2026');
  assert.equal(formatCalendarDate('2026-01-05', { lang: 'tr-TR' }), '5 Ocak 2026');
  assert.equal(formatCalendarDate('2026-12-24', { lang: 'Turkish' }), '24 Aralık 2026');
  assert.equal(formatCalendarDate('2026-12-24', { lang: 'en' }), '24 December 2026');
  assert.equal(formatCalendarDate('2026-02-09', { lang: 'English' }), '9 February 2026');
});

test('formatCalendarDate resolves Bugün/Today/empty to reference date and rejects invalid dates safely', () => {
  const ref = new Date(2026, 11, 21, 21, 35, 0);
  assert.equal(formatCalendarDate('Bugün', { lang: 'tr', now: ref }), '21 Aralık 2026');
  assert.equal(formatCalendarDate('Today', { lang: 'en', now: ref }), '21 December 2026');
  assert.equal(formatCalendarDate('', { lang: 'tr', now: ref }), '21 Aralık 2026');

  assert.equal(parseCalendarDateParts('2026-02-30'), null);
  assert.equal(parseCalendarDateParts('2026-13-10'), null);
  assert.equal(formatCalendarDate('2026-02-30', { lang: 'tr' }), '2026-02-30');
});

test('buildAgendaAddedNotification produces localized Gün Ay adı Yıl notification in ESM and CJS', () => {
  const event = {
    id: 'evt_123',
    title: 'Emirhan Doğum Günü',
    date: '2026-12-24',
    time: '23:45',
  };

  const trNotif = buildAgendaAddedNotification(event, { lang: 'Turkish' });
  assert.equal(trNotif.id, 'notif_agenda_evt_123');
  assert.equal(trNotif.app, 'Takvim');
  assert.equal(trNotif.appId, 'twocode.calendar');
  assert.equal(trNotif.title, 'Takvime eklendi: Emirhan Doğum Günü');
  assert.equal(trNotif.body, 'Etkinlik planlandı (24 Aralık 2026 · 23:45)');

  const cjsTrNotif = cjsCalendarFormat.buildAgendaAddedNotification(event, { lang: 'Turkish' });
  assert.deepEqual(cjsTrNotif, trNotif);

  const enNotif = cjsCalendarFormat.buildAgendaAddedNotification(event, { lang: 'English' });
  assert.equal(enNotif.app, 'Calendar');
  assert.equal(enNotif.title, 'Added to calendar: Emirhan Doğum Günü');
  assert.equal(enNotif.body, 'Event scheduled (24 December 2026 · 23:45)');
});

test('formatCalendarNotificationText upgrades persisted raw ISO dates in notification history', () => {
  assert.equal(
    isCalendarNotification({ app: 'Takvim', appId: 'twocode.calendar' }),
    true
  );
  assert.equal(
    isCalendarNotification({ app: 'Discord', appId: 'com.squirrel.Discord.Discord' }),
    false
  );
  assert.equal(
    formatCalendarNotificationText('Etkinlik planlandı (2026-12-24 · 23:45)', { lang: 'tr' }),
    'Etkinlik planlandı (24 Aralık 2026 · 23:45)'
  );
  assert.equal(
    formatCalendarNotificationText('Etkinlik planlandı (2026-99-99 · 23:45)', { lang: 'tr' }),
    'Etkinlik planlandı (2026-99-99 · 23:45)'
  );
  assert.equal(isInternalVirtualAppId('twocode.calendar'), true);
  assert.equal(isInternalVirtualAppId('com.google.gmail'), true);
  assert.equal(isInternalVirtualAppId('com.bedo.focus'), true);
  assert.equal(isInternalVirtualAppId('com.squirrel.Discord.Discord'), false);
});
