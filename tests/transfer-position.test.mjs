import test from 'node:test';
import assert from 'node:assert/strict';
import {capturePosition,restorePosition} from '../src/drop/transferPosition.mjs';

const rows=Array.from({length:20},(_,id)=>({id:String(id),name:id+'.pdf',size:50,time:id}));
test('preview returns to the same slot after new arrivals and ID renewal',()=>{
  const p=capturePosition(rows,8,'9');
  const updated=[{id:'new'},...rows];
  assert.equal(restorePosition(updated,p),9);
  assert.equal(restorePosition(updated.map(r=>({...r,id:'updated-'+r.id})),p),9);
});
test('fall back to the previous scroll position when the preview is gone',()=>{
  const p=capturePosition(rows,7,'8');
  assert.equal(restorePosition(rows.filter(r=>r.id!=='8'),p),7);
  assert.equal(restorePosition([],p),0);
  assert.equal(restorePosition(rows.slice(0,4),p),3);
});
test('a scroll anchor can preserve fractional offsets without a preview',()=>{
  const p=capturePosition(rows,3.25);
  assert.equal(restorePosition(rows.slice(1),p),2.25);
  assert.equal(restorePosition(rows,null),0);
});
