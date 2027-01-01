import { test } from 'node:test';
import assert from 'node:assert/strict';
import agenda from '../electron/assistant-agenda.cjs';
import { pendingTasks, addTask, focusDuration, isDailyCommand } from '../src/bedo/dailyCommands.mjs';

test('Turkish commands use the tool-enabled route when Bedo is paused', () => {
  for (const text of ['Müziği durdur', 'Ekran parlaklığını yüzde 40 yap', '20 dakika sonra hatırlat',
    'Takvimime ekle', 'Beş dakikalık sayaç kur', 'Odak başlat', 'Not al']) assert.ok(isDailyCommand(text));
  assert.equal(isDailyCommand('Bugün hava nasıl?'), false);
});

const { plan, createAssistantAgenda } = agenda;
const now = new Date(2026, 11, 31, 23, 50, 13);
const request = (items, args) => plan(items, 'manage_schedule', args, now);

test('a reminder twenty minutes from now crosses the year and retains seconds', () => {
  const { items } = plan([], 'add_reminder', { delay_seconds: 1200 }, now);
  assert.equal(items[0].date, '2027-01-01');
  assert.equal(items[0].time, '00:10');
  assert.equal(items[0].second, 13);
  assert.match(plan(items, 'get_reminders', {query:'tomorrow'}, now).result, /00:10:13/);
  assert.equal(plan(items, 'add_reminder', {delay_seconds:1200}, now).items, undefined);
});

test('next clock time, repeated alarms, past and invalid dates', () => {
  const { items } = request([], { kind:'alarm', action:'add', due_iso:'07:00', repeat:'daily' });
  assert.equal(items[0].date, '2027-01-01');
  assert.match(request(items, {kind:'alarm', action:'list', query:'2027-01-03'}).result, /07:00/);
  const cancel = {kind:'alarm', action:'cancel', title:'Alarm'};
  assert.equal(request(items, cancel).items, undefined);
  assert.deepEqual(request(items, {...cancel, entire_series:true}).items, []);
  for (const due_iso of ['2027-02-29T10:00', '2025-01-01T10:00', '26:00', '']) {
    assert.equal(request([], {kind:'alarm', action:'add', due_iso}).items, undefined);
  }
});

test('timers can be inspected, disambiguated, snoozed and cancelled', () => {
  const a = request([], {kind:'timer', action:'add', title:'Çay', delay_seconds:180});
  const b = request(a.items, {kind:'timer', action:'add', title:'Kek', delay_seconds:600});
  assert.match(request(b.items, {kind:'timer', action:'list'}).result, /180/);
  assert.equal(request(b.items, {kind:'timer', action:'cancel'}).items, undefined);
  const c = request(b.items, {kind:'timer', action:'snooze', title:'çay', delay_seconds:240});
  assert.equal(c.items[0].time, '23:57');
  const d = request(c.items, {kind:'timer', action:'cancel', title:'Kek'});
  assert.deepEqual(d.items, [c.items[0]]);
});

test('calendar events persist, query and delete without opening an external service', () => {
  const {items} = plan([], 'add_calendar_event', {title:'Dişçi', start_iso:'2027-01-01T13:00'}, now);
  assert.match(plan(items, 'get_calendar_events', {query:'tomorrow'}, now).result, /Dişçi/);
  assert.deepEqual(plan(items, 'delete_calendar_event', {title:'Dişçi'}, now).items, []);
});

test('one-shot delivery survives restart and never repeats after acknowledgement', () => {
  let data = [], time = now, delivered = 0, next;
  const options = {read:()=>data, save:items=>{data = structuredClone(items)}, now:()=>time,
    notify:()=>{ delivered++; return true; }, schedule:(fn, ms)=>{next = {fn, ms}}};
  createAssistantAgenda(options).handle({tool:'add_reminder', token:'x', args:{delay_seconds:5}},
    reply=>{assert.equal(reply.token,'x'); assert.equal(data.length,1)});
  assert.equal(next.ms, 5000);
  time = new Date(+now + 4999);
  next.fn();
  assert.equal(delivered, 0);
  time = new Date(+now + 5100);
  createAssistantAgenda(options).arm();
  createAssistantAgenda(options).arm();
  assert.equal(delivered, 1);
  assert.equal(data[0].notified, true);
});

test('failed storage never reports success', () => {
  const service = createAssistantAgenda({read:()=>[], save:()=>{throw Error('disk')}, now:()=>now});
  service.handle({tool:'add_reminder', args:{delay_seconds:120}}, reply=>assert.match(reply.result,/doğrulanamadı/));
});

test('tasks are isolated from ordinary notes and focus respects supplied duration', () => {
  const notes = addTask(addTask([{id:'private', text:'[ ] other'}], 'Süt al'), 'Kitabı oku');
  assert.deepEqual(pendingTasks(notes).map(t=>t.text), ['Süt al', 'Kitabı oku']);
  assert.equal(focusDuration('20'), 20);
  assert.equal(focusDuration('90'), null);
  assert.equal(focusDuration(''), null);
});
