import {test} from 'node:test';
import assert from 'node:assert/strict';
import {monthCells,moveMonth} from '../src/calendar/datePicker.mjs';
import {dayKey} from '../electron/agenda-schedule.mjs';

test('month navigation clamps at leap days and crosses years',()=>{
  assert.equal(moveMonth('2028-01-31',1),'2028-02-29');
  assert.equal(moveMonth('2028-02-29',12),'2029-02-28');
  assert.equal(moveMonth('2026-12-31',1),'2027-01-31');
});
test('complete Monday-first weeks fit four to six rows',()=>{
  for(const [key,n] of [['2021-02-01',28],['2026-12-31',35],['2026-03-01',42]]){
    const days=monthCells(key);
    assert.equal(days.length,n);
    assert.equal(days[0].getDay(),1);
    assert.equal(days.at(-1).getDay(),0);
    assert.ok(days.map(dayKey).includes(key));
  }
});
