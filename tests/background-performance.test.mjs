import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {createAiHistoryLoader} from '../electron/ai-history-loader.cjs';
import {clipboardPreview, resizeWithin, imageKey} from '../electron/clipboard-preview.cjs';

function fixture() {
  let history = {jobsToday:0}, updates = 0, reads = 0, closed = 0;
  const data = new Map();
  const io = {
    async stat(file) {
      const entry = data.get(path.basename(file));
      if (!entry) throw Error('missing');
      return {size:entry.length,mtimeMs:1};
    },
    async readFile(file) { reads++; return data.get(path.basename(file)); },
    async open(file) {
      reads++;
      const buf = Buffer.from(data.get(path.basename(file)));
      return {
        async stat() { return {size:buf.length}; },
        async read(out,offset,length,start) {
          return {bytesRead:buf.copy(out,offset,start,start+length)};
        },
        async close() { closed++; },
      };
    }
  };
  const loader = createAiHistoryLoader({home:'fixture', io,
    getLocalAgentHistory:()=>history, setLocalAgentHistory:next=>{history=next;},
    onHistoryUpdate:()=>updates++});
  return {load:loader.loadLocalAiHistory, data, io, stats:()=>({updates,reads,closed}), increment:()=>history.jobsToday++};
}

test('simultaneous requests share a refresh and empty history stays cached',async()=>{
  const f=fixture();
  f.data.set('.codex-global-state.json','{}');
  const a=f.load();
  assert.equal(a,f.load());
  await a;
  await f.load();
  assert.equal(f.stats().reads,1);
  await f.load({force:true});
  assert.equal(f.stats().updates,1);
});
test('tail reads handle malformed lines, close files and preserve concurrent events',async()=>{
  const f=fixture();
  f.data.set('history.jsonl','bad\n'+JSON.stringify({display:'örnek',timestamp:Date.now()}));
  const pending=f.load();
  await Promise.resolve();
  await Promise.resolve();
  await pending;
  const original=f.io.open;
  f.io.open=async file=>{f.increment();return original(file);};
  const result=await f.load({force:true});
  assert.equal(result.claudeJobs[0].title,'örnek');
  assert.equal(result.jobsToday,2);
  assert.equal(f.stats().closed,2);
});
test('read failure closes the handle and retries without a signature change',async()=>{
  const f=fixture();
  f.data.set('session_index.jsonl',JSON.stringify({thread_name:'test'}));
  const original=f.io.open;
  f.io.open=async file=>({...await original(file),read:async()=>{throw Error('busy');}});
  await f.load();
  f.io.open=original;
  assert.equal((await f.load()).codexJobs[0].title,'test');
  assert.equal(f.stats().closed,2);
});
test('large text previews retain only the first 400 UTF-16 units',()=>{
  assert.equal(clipboardPreview('ş'.repeat(1000000)),'ş'.repeat(400));
  assert.equal(clipboardPreview(''), '');
});
test('tall and wide images use the longest edge, small images stay native',()=>{
  const calls=[];
  const img={resize(opts){calls.push(opts);return this;},toBitmap(){return Buffer.from('a');}};
  imageKey(img,{width:10,height:10000});
  resizeWithin(img,{width:5000,height:500},320);
  resizeWithin(img,{width:12,height:8},320);
  assert.deepEqual(calls,[{height:24,quality:'good'},{width:320,quality:'good'}]);
});
test('Codex job list is bounded while the fallback count remains complete',async()=>{
  const f=fixture();
  const prompts=Array.from({length:250},(_,i)=>({markdown:'test'+i}));
  f.data.set('.codex-global-state.json',JSON.stringify({'electron-persisted-atom-state':{'prompt-history':{a:prompts}}}));
  const result=await f.load();
  assert.equal(result.jobsToday,250);
  assert.equal(result.codexJobs.length,10);
  assert.equal(result.codexJobs[0].title,'test249');
});
