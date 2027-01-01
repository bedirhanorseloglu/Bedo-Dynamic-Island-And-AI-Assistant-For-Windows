import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {watchTransfers} from '../electron/whatsapp-transfer-watch.cjs';
import {createTransfers} from '../electron/whatsapp-transfers.cjs';

test('ignore unrelated changes, combine bursts and cancel delayed notifications',async()=>{
  let change,closed=0,calls=0;
  const observer=new EventEmitter();
  observer.close=()=>closed++;
  const stop=watchTransfers('sessions',()=>calls++,{delay:5,observe:(root,options,cb)=>{
    change=cb;
    return observer;
  }});
  change('change','one/metadata.db');
  await wait(20);
  assert.equal(calls,0);
  change('rename','one/transfers/2026-53');
  change('change',String.raw`one\transfers\2026-53\image.jpeg`);
  await wait(20);
  assert.equal(calls,1);
  change('change',null);
  stop();
  stop();
  await wait(20);
  assert.equal(calls,1);
  assert.equal(closed,1);
});

test('watch a real transfer and pick up a new photo without manual refresh',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'bedo-watch-'));
  const dir=path.join(root,'one','transfers','2026-53');
  await fs.mkdir(dir,{recursive:true});
  const service=createTransfers({root});
  assert.deepEqual(await service.list(),[]);
  let stop,timer;
  t.after(async()=>{stop();clearTimeout(timer);await fs.rm(root,{recursive:true,force:true});});
  const changed=new Promise((resolve,reject)=>{
    timer=setTimeout(()=>reject(Error('No change event')),3500);
    stop=watchTransfers(root,resolve,{delay:50});
  });
  await fs.writeFile(path.join(dir,'test.jpeg'),'sample');
  await changed;
  assert.equal((await service.list())[0].name,'test.jpeg');
});
