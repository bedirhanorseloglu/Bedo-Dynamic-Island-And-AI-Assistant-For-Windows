import {test} from 'node:test';
import assert from 'node:assert/strict';
import {at, nextOccurrence, nextAgenda, dueReminders, eventFields, occurrence, updateAgenda} from '../electron/agenda-schedule.mjs';
import {parsePlan,timing} from '../src/calendar/planner.mjs';
const today='2026-12-31', date='2027-01-01';
const event={id:'a',date,time:'00:03',title:'Test',repeat:'weekly',reminder:5};
test('local quick entry preserves unknown dates and validates time',()=>{
  assert.deepEqual(parsePlan('Yarın 14.30’da dişçi randevusu',today),{title:'dişçi randevusu',date,time:'14:30'});
  assert.equal(parsePlan('Tomorrow at 9:05 lunch',today).time,'09:05');
  assert.equal(parsePlan('Fiyat 29.99').title,'Fiyat 29.99');
  assert.equal(eventFields({...event,date:'2027-02-29'}),null);
  assert.equal(eventFields({...event,time:'24:00'}),null);
});
test('reminder and compact island handle midnight and opt out',()=>{
  const now=at(today,'23:58');
  assert.equal(nextAgenda([event],now).minutes,5);
  assert.equal(dueReminders([event],now).length,1);
  assert.equal(dueReminders([event],at(today,'23:57')).length,0);
  for(const patch of [{reminder:-1},{doneDates:[date]}]){
    assert.equal(dueReminders([{...event,...patch}],now).length,0);
    assert.equal(nextAgenda([{...event,...patch}],now),undefined);
  }
});
test('moving one repeat leaves later occurrences intact',()=>{
  const next='2027-01-08';
  const [series,moved]=updateAgenda([event],'a',{...event,date:'2027-01-02'},date,'b');
  assert.equal(occurrence(series,date,today),null);
  assert.equal(nextOccurrence(series,date).date,next);
  assert.equal(occurrence(series,next,today).title,'Test');
  assert.equal(moved.id,'b');
  assert.equal(moved.repeat,'none');
  assert.equal(occurrence(moved,next,today),null);
  assert.equal(updateAgenda([series],'a',{action:'remove'},date)[0],series);
});
test('completing a daily event affects only that date',()=>{
  const [item]=updateAgenda([{...event,repeat:'daily'}],'a',{action:'toggle'},date);
  assert.equal(occurrence(item,date,today).completed,true);
  assert.equal(occurrence(item,'2027-01-02',today).completed,false);
  assert.equal(occurrence(item,today,today),null);
});
test('live status moves from upcoming to in progress to past',()=>{
  assert.equal(timing(event,at(today,'23:58'),true).label,'5 dk sonra');
  assert.equal(timing(event,at(date,'00:18'),true).progress,.5);
  assert.ok(timing(event,at(date,'00:33'),true).past);
});
