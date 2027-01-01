import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createTransfers,matchRecent} from '../electron/whatsapp-transfers.cjs';

async function fixture(t) {
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'bedo-receive-'));
  t.after(()=>fs.rm(temp,{recursive:true,force:true}));
  const root=path.join(temp,'sessions');
  const directory=path.join(root,'sample','transfers','2026-53');
  await fs.mkdir(directory,{recursive:true});
  const seen=[];
  const service=createTransfers({root,desktop:()=>temp,
    open:async p=>{seen.push(p);return '';},share:p=>seen.push(p)});
  async function add(name,content='sample') {
    const p=path.join(directory,name);
    await fs.writeFile(p,content);
    const date=new Date(Date.now()-3000);
    await fs.utimes(p,date,date);
    return p;
  }
  return {service,add,seen,temp};
}
test('only complete supported local files are listed without exposing paths',async t=>{
  const {service,add,seen}=await fixture(t);
  await add('photo.png.exe');await add('partial.pdf','');await add('Ders.pdf');
  const [row,...rest]=await service.list();
  assert.equal(rest.length,0);
  assert.equal(row.name,'Ders.pdf');
  assert.ok(!row.file);
  assert.equal((await service.match('📄 Ders.pdf')).id,row.id);
  assert.deepEqual(seen,[]);
});
test('desktop copies do not overwrite and never share automatically',async t=>{
  const {service,add,temp,seen}=await fixture(t);
  const file=await add('Örnek.pdf');
  const [row]=await service.list();
  await fs.writeFile(path.join(temp,'Örnek.pdf'),'original');
  assert.equal(await service.act(row.id,'save'),'Örnek (1).pdf');
  assert.equal(await fs.readFile(path.join(temp,'Örnek.pdf'),'utf8'),'original');
  assert.equal(await fs.readFile(path.join(temp,'Örnek (1).pdf'),'utf8'),'sample');
  assert.deepEqual(seen,[]);
  await service.act(row.id,'open');
  await service.act(row.id,'share');
  assert.deepEqual(seen,[file,file]);
});
test('rejects arbitrary paths, unsupported preview and replaced files',async t=>{
  const {service,add}=await fixture(t);
  const file=await add('notes.docx');
  const [row]=await service.list();
  await assert.rejects(service.act(file,'save'));
  await assert.rejects(service.act(row.id,'open'));
  await fs.appendFile(file,'more');
  await assert.rejects(service.act(row.id,'save'));
});
test('toast requires a unique recent filename',()=>{
  const row={name:'Ders.pdf',time:200000};
  assert.equal(matchRecent([row,row],'Ders.pdf',201000),null);
  assert.equal(matchRecent([row],'Ders.pdf',400000),null);
  assert.equal(matchRecent([row],'eski Ders.pdf',201000),null);
  assert.equal(matchRecent([row],'ders.PDF',201000),row);
});

import {fileKind,transferRows,transferTitle} from '../src/drop/transferRows.mjs';
test('filters are case insensitive, newest first and preserve the source',()=>{
  const rows=['old.pdf','Yeni.XLSX','İZİN.docx','foto.JPEG','video.mp4'].map((name,time)=>({name,time}));
  assert.deepEqual(transferRows(rows,'docs','').map(x=>x.time),[2,1,0]);
  assert.equal(transferRows(rows,'all','izin')[0].time,2);
  assert.equal(transferRows(rows,'image','')[0].time,3);
  assert.equal(fileKind(rows[1].name),'sheet');
  assert.equal(rows[0].name,'old.pdf');
  assert.equal(transferTitle('WhatsApp Image 2026-12-30 at 16.32.09.jpeg',true),'Fotoğraf 16:32:09');
  assert.equal(transferTitle('plan.pdf',true),'plan.pdf');
});
test('drag and thumbnail are limited to selected local entries',async t=>{
  const {add,temp}=await fixture(t);
  const image=await add('photo.jpeg');
  await add('doc.pdf');
  const calls=[];
  const service=createTransfers({root:path.join(temp,'sessions'),drag:p=>calls.push(p),thumbnail:p=>'thumb:'+p});
  const rows=await service.list();
  const photo=rows.find(x=>x.name==='photo.jpeg');
  assert.equal(await service.act(photo.id,'thumbnail'),'thumb:'+image);
  assert.equal(await service.act(rows.find(x=>x.name==='doc.pdf').id,'thumbnail'),null);
  await service.act(photo.id,'drag');
  assert.deepEqual(calls,[image]);
  await assert.rejects(service.act(image,'drag'));
  await fs.appendFile(image,'changed');
  await assert.rejects(service.act(photo.id,'drag'));
});
