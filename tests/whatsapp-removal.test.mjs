import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createTransfers} from '../electron/whatsapp-transfers.cjs';

async function fixture(t){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'bedo-remove-test-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const dir=path.join(root,'one','transfers','2027-1');
  await fs.mkdir(dir,{recursive:true});
  const file=path.join(dir,'example.pdf');
  await fs.writeFile(file,'data');
  const service=createTransfers({root});
  const [{id}]=await service.list();
  return {file,id,act:service.act};
}
test('deletion needs two successive approvals for exactly one item',async t=>{
  const {file,act,id}=await fixture(t);
  assert.equal(await act(file,'remove-start'),null);
  assert.equal(await act(id,'remove-final'),null);
  const first=await act(id,'remove-start');
  assert.equal(await act(first.token,'remove-final'),null);
  const retry=await act(id,'remove-start');
  const last=await act(retry.token,'remove-next');
  assert.equal(await act(retry.token,'remove-final'),null);
  assert.equal(await fs.readFile(file,'utf8'),'data');
  assert.deepEqual(await act(last.token,'remove-final'),{removed:true});
  assert.equal(await act(last.token,'remove-final'),null);
  await assert.rejects(fs.stat(file),{code:'ENOENT'});
});
test('cancel or replacement preserves the file',async t=>{
  const {file,act,id}=await fixture(t);
  const begin=async()=>act((await act(id,'remove-start')).token,'remove-next');
  const a=await begin();
  await act(a.token,'remove-cancel');
  assert.equal(await act(a.token,'remove-final'),null);
  const b=await begin();
  await fs.writeFile(file,'new content');
  await assert.rejects(act(b.token,'remove-final'));
  assert.equal(await fs.readFile(file,'utf8'),'new content');
});
