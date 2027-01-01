import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {crc32} from 'node:zlib';
import {createTransfers} from '../electron/whatsapp-transfers.cjs';
import {watchTransfers} from '../electron/whatsapp-transfer-watch.cjs';
import {transferTitle} from '../src/drop/transferRows.mjs';

function entry(data,origin='_media_cache_v2_.whatsapp.com'){
  const key=Buffer.from('https://'+origin+'/'+'a'.repeat(80));
  const header=Buffer.alloc(24);
  Buffer.from('305c72a71b6dfbfc05000000','hex').copy(header);
  header.writeUInt32LE(key.length,12);
  const trailer=Buffer.alloc(24);
  Buffer.from('d8410d97456ffaf4','hex').copy(trailer);
  trailer.writeUInt32LE(1,8);
  trailer.writeUInt32LE(crc32(data),12);
  const end=Buffer.from(trailer);
  end.writeUInt32LE(3,8);
  end.writeUInt32LE(65,16);
  return Buffer.concat([header,key,data,trailer,Buffer.alloc(97),end]);
}
const jpeg=Buffer.concat([Buffer.from('ffd8ffe0','hex'),Buffer.alloc(200,1),Buffer.from('ffd9','hex')]);
async function fixture(t,closed){
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'bedo-cache-test-'));
  const cacheRoot=path.join(temp,'CacheStorage');
  const dir=path.join(cacheRoot,'a'.repeat(40),'12345678-1234-1234-1234-123456789abc');
  const root=path.join(temp,'sessions');
  const local=path.join(root,'one','transfers','2026-53');
  await fs.mkdir(local,{recursive:true});
  await fs.mkdir(dir,{recursive:true});
  const calls=[];
  const service=createTransfers({root,cacheRoot,temp,closed,desktop:()=>temp,
    open:async file=>{calls.push(file);return '';},share:file=>calls.push(file),drag:file=>calls.push(file)});
  t.after(async()=>{service.cleanup();await fs.rm(temp,{recursive:true,force:true});});
  async function add(bytes,n=1){
    const file=path.join(dir,String(n).padStart(16,'0')+'_0');
    await fs.writeFile(file,bytes);
    return file;
  }
  return {temp,service,cacheRoot,local,add,calls};
}
test('cache-only photo stays local, actions use the exact payload and never overwrite',async t=>{
  const {service,temp,calls,add}=await fixture(t);
  await add(entry(jpeg));
  const [row]=await service.list();
  assert.equal(row.cached,true);
  assert.equal(row.size,jpeg.length);
  assert.ok(!row.file&&!row.start);
  assert.equal((await service.list())[0].id,row.id);
  assert.deepEqual(await service.act(row.id,'thumbnail'),jpeg);
  assert.equal(calls.length,0);
  assert.equal(await service.act(row.id,'save'),row.name);
  assert.notEqual(await service.act(row.id,'save'),row.name);
  assert.deepEqual(await fs.readFile(path.join(temp,row.name)),jpeg);
  for(const action of ['open','drag','share']){
    await service.act(row.id,action);
    assert.deepEqual(await fs.readFile(calls.at(-1)),jpeg);
  }
  service.cleanup();
  await assert.rejects(fs.stat(calls[0]));
  assert.deepEqual(await fs.readFile(path.join(temp,row.name)),jpeg);
});
test('only matching downloads replace cache rows, including when names differ',async t=>{
  const {service,local,add}=await fixture(t);
  await add(entry(jpeg));
  await add(entry(jpeg),2);
  const copy=path.join(local,'download.jpeg');
  await fs.writeFile(copy,Buffer.alloc(jpeg.length));
  assert.equal((await service.list()).length,2);
  await fs.writeFile(copy,jpeg);
  const rows=await service.list();
  assert.equal(rows.length,1);
  assert.equal(rows[0].name,'download.jpeg');
});
test('reject foreign origin, unsupported data, partial writes and changed payloads',async t=>{
  const {service,add,calls}=await fixture(t);
  await add(entry(jpeg,'example.org'));
  await add(entry(Buffer.alloc(100)),2);
  await add(entry(jpeg).subarray(0,-18),3);
  assert.deepEqual(await service.list(),[]);
  const file=await add(entry(jpeg),4);
  const [row]=await service.list();
  const damaged=entry(jpeg);
  damaged[180]^=1;
  await fs.writeFile(file,damaged);
  await assert.rejects(service.act(row.id,'save'));
  await assert.rejects(service.act(row.id,'thumbnail'));
  await fs.unlink(file);
  await assert.rejects(service.act(row.id,'share'));
  assert.equal(calls.length,0);
});
test('recognize PDF and office signatures and localize generated titles',async t=>{
  const {service,add}=await fixture(t);
  await add(entry(Buffer.from('%PDF-1.7\nexample\n%%EOF')));
  await add(entry(Buffer.from('PK\x03\x04word/document.xmlPK\x05\x06')),2);
  const rows=await service.list();
  assert.deepEqual(rows.map(x=>path.extname(x.name)).sort(),['.docx','.pdf']);
  assert.equal(transferTitle('WhatsApp 2027-01-01 at 04.21.00.pdf',true),'PDF 04:21:00');
  await assert.rejects(service.act(rows.find(x=>!x.preview).id,'open'));
});
test('a new cache photo triggers visible inbox refresh',async t=>{
  const {service,cacheRoot,add}=await fixture(t);
  let close,timer;
  const changed=new Promise((resolve,reject)=>{
    timer=setTimeout(()=>reject(Error('No cache notification')),3500);
    close=watchTransfers(cacheRoot,resolve,{delay:60,cache:true});
  });
  t.after(()=>{close();clearTimeout(timer);});
  await add(entry(jpeg));
  await changed;
  assert.equal((await service.list())[0].size,jpeg.length);
});

test('cache removal stops when WhatsApp is open and checks data again after confirmation',async t=>{
  let closed=false;
  const {service,add}=await fixture(t,async()=>closed);
  const file=await add(entry(jpeg));
  const [{id}]=await service.list();
  async function approve(){
    const first=await service.act(id,'remove-start');
    const second=await service.act(first.token,'remove-next');
    return service.act(second.token,'remove-final');
  }
  for(const [state,reason] of [[false,'open'],['background','background'],[null,'unknown']]){
    closed=state;
    assert.deepEqual(await service.act(id,'remove-start'),{blocked:reason});
  }
  closed=true;
  const first=await service.act(id,'remove-start');
  const second=await service.act(first.token,'remove-next');
  closed=false;
  assert.deepEqual(await service.act(second.token,'remove-final'),{blocked:'open'});
  assert.equal(await service.act(second.token,'remove-final'),null);
  assert.deepEqual(await fs.readFile(file),entry(jpeg));
  closed=true;
  assert.deepEqual(await approve(),{removed:true});
  await assert.rejects(fs.stat(file),{code:'ENOENT'});
});
