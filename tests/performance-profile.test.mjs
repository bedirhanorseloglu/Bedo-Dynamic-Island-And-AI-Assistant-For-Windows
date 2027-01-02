import test from 'node:test';
import assert from 'node:assert/strict';
import {recommendProfile,performanceOptions} from '../src/performance/profile.mjs';
import { initialRhythmLight } from '../electron/performance-recommendation.mjs';

test('rhythm lighting defaults to the hardware recommendation only without a saved choice', () => {
  const balanced = { totalMiB: 15578, threads: 32 };
  assert.equal(initialRhythmLight(undefined, () => balanced), true);
  assert.equal(initialRhythmLight(undefined, () => ({ ...balanced, totalMiB: 8192 })), false);
  assert.equal(initialRhythmLight(undefined, () => ({ ...balanced, threads: 4 })), false);
  assert.equal(initialRhythmLight(undefined, () => null), false);
  assert.equal(initialRhythmLight(undefined, () => { throw Error('unavailable'); }), false);
  let reads = 0;
  for (const saved of [true, false]) {
    assert.equal(initialRhythmLight(saved, () => { reads++; return balanced; }), saved);
  }
  assert.equal(reads, 0);
});
import {hardwareSnapshot,idleLimits,historyDelay,trimCovers} from '../electron/performance-profile.cjs';

test('hardware stays local, exposes only display fields and tolerates missing CPU info',()=>{
 const snapshot=hardwareSnapshot({cpus:()=>[{model:' Test ',speed:1}],totalmem:()=>4096*1048576,freemem:()=>512*1048576});
 assert.deepEqual(snapshot,{processor:'Test',totalMiB:4096,availableMiB:512,threads:1});
 assert.equal(recommendProfile(null),null);
 assert.equal(recommendProfile({...snapshot,threads:0}),null);
});
test('stable recommendations for memory and processor boundaries',()=>{
 const system={totalMiB:15565,threads:32};
 assert.equal(recommendProfile({...system,availableMiB:200}).id,'balanced');
 assert.equal(recommendProfile({...system,totalMiB:8192}).reason,'memory');
 assert.equal(recommendProfile({...system,threads:4}).reason,'processor');
 assert.equal(recommendProfile({...system,threads:5,totalMiB:8193}).id,'balanced');
});
test('balanced default and live saver options preserve interactive polling',()=>{
 assert.deepEqual(performanceOptions('bad'),performanceOptions('balanced'));
 assert.equal(performanceOptions().equalizerFps,30);
 assert.equal(performanceOptions('balanced').ambient,true);
 assert.equal(performanceOptions('saver').ambient,true);
 assert.equal(performanceOptions('saver').hibernateMs,3000);
 assert.equal(historyDelay(35000,'saver','expanded'),35000);
 assert.equal(historyDelay(35000,'saver','idle'),70000);
 assert.ok(idleLimits('saver','idle').icons<idleLimits('balanced','idle').icons);
 assert.equal(idleLimits('balanced','settings-closed').clearApps,true);
});
test('trim artwork by byte and item budgets, keeping recent covers',()=>{
 const map=new Map([['old','a'],['huge','a'.repeat(600000)],['new','abc'],['last','xyz']]);
 trimCovers(map,2);
 assert.deepEqual([...map.keys()],['new','last']);
});
