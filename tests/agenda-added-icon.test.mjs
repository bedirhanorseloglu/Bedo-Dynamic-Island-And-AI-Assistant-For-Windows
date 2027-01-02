import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAgendaAddedNotification, isAgendaAddedNotification } from '../src/calendar/calendarDateFormat.mjs';

test('agenda confirmations keep their checkmark across languages and hidden text', () => {
  for (const lang of ['tr', 'en']) {
    const banner = buildAgendaAddedNotification({ id: '42', date: '2027-01-12' }, { lang });
    assert.equal(isAgendaAddedNotification(banner), true);
    assert.equal(isAgendaAddedNotification({ ...banner, title: '', body: '' }), true);
  }
});

test('reminders and unrelated notifications never get the confirmation mark', () => {
  assert.equal(isAgendaAddedNotification({ appId: 'twocode.calendar', id: 'notif_cal_due_42' }), false);
  assert.equal(isAgendaAddedNotification({ appId: 'other', id: 'notif_agenda_42' }), false);
  assert.equal(isAgendaAddedNotification(null), false);
});
