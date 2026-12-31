import test from 'node:test';
import assert from 'node:assert/strict';
import {menuPosition} from '../src/calendar/menuPosition.mjs';

test('every reminder selection stays inside normal and compact islands',()=>{
  for (const height of [124,180,210]) for(let selected=0;selected<7;selected++){
    const box=menuPosition({width:520,height,right:520,center:110,selected,count:7});
    assert.ok(box.top>=4 && box.top+box.maxHeight<=height-4);
    assert.equal(box.right,4);
  }
});
test('short menus align the selected row with the control',()=>{
  const box=menuPosition({width:520,height:180,right:350,center:100,selected:1,count:3});
  assert.equal(box.top+5+23*1.5,100);
  assert.equal(box.right,170);
});
