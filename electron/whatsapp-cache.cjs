'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const {crc32} = require('node:zlib');

// Only accept the observed WebView2 Simple Cache layout and WhatsApp media origin.
// Ignore databases, browser credentials, code caches and unknown formats.
const maxSize=64*1024*1024;
const origin=/^https:\/\/_media_cache_v2_\.whatsapp\.com\/[^\s?#]+$/;
const eof=Buffer.from('d8410d97456ffaf4','hex');
const prefix=Buffer.from('305c72a71b6dfbfc05000000','hex');
const image=/\.(jpe?g|png|webp|gif)$/i;
const pathParts=[/^[a-f0-9]{40}$/i,/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i,/^[a-f0-9]{16}_0$/i];
const cachePath=name=>String(name).split(/[\\/]/).length===3 &&
  String(name).split(/[\\/]/).every((part,i)=>pathParts[i].test(part));

async function read(fd,at,length){
  const bytes=Buffer.alloc(length);
  const result=await fd.read(bytes,0,length,at);
  if(result.bytesRead!==length) throw Error('Incomplete entry');
  return bytes;
}

function format(head,tail){
  const starts=s=>head.subarray(0,s.length).equals(s);
  if(starts(Buffer.from('ffd8ff','hex')) && tail.readUInt16BE(tail.length-2)===0xffd9)return 'jpeg';
  if(starts(Buffer.from('89504e470d0a1a0a','hex')) && tail.includes('IEND'))return 'png';
  if(head.toString('ascii',0,4)==='RIFF' && head.toString('ascii',8,12)==='WEBP' &&
     !head.includes('ANIM'))return 'webp';
  if(starts(Buffer.from('%PDF-')) && tail.includes('%%EOF'))return 'pdf';
  if(starts(Buffer.from('OggS')))return 'ogg';
  if(head.toString('ascii',4,8)==='ftyp' && /^(isom|mp4[12]|avc1|iso[26])$/.test(head.toString('ascii',8,12)))return 'mp4';
  if(starts(Buffer.from('504b0304','hex')) && tail.includes(Buffer.from('504b0506','hex'))){
    // Identify Office packages from directory entries without inflating the archive.
    if(tail.includes('word/document.xml'))return 'docx';
    if(tail.includes('xl/workbook.xml'))return 'xlsx';
    if(tail.includes('ppt/presentation.xml'))return 'pptx';
    return 'zip';
  }
}

function filename(time,ext){
  const d=new Date(time);
  const two=n=>String(n).padStart(2,'0');
  const date=[d.getFullYear(),two(d.getMonth()+1),two(d.getDate())].join('-');
  const clock=[d.getHours(),d.getMinutes(),d.getSeconds()].map(two).join('.');
  return 'WhatsApp '+(ext==='jpeg'?'Image ':'')+date+' at '+clock+'.'+ext;
}

async function parse(fd,stat){
  const total=stat.size;
  if(!stat.isFile() || stat.nlink!==1 || total<260 || total>maxSize+4096)return;
  const header=await read(fd,0,Math.min(512,total));
  const start=24+header.readUInt32LE(12);
  if(!header.subarray(0,12).equals(prefix) || start<60 || start+16>header.length ||
     !origin.test(header.toString('utf8',24,start)))return;
  // Two 24-byte trailers, 32-byte key digest and a variable metadata stream.
  const endMark=await read(fd,total-24,24);
  if(!endMark.subarray(0,8).equals(eof)||endMark.readUInt32LE(8)!==3)return;
  const end=total-80-endMark.readUInt32LE(16);
  const size=end-start;
  if(size<16||size>maxSize)return;
  const head=header.subarray(start,start+16);
  const n=Math.min(size,head.readUInt32BE()===0x504b0304?32768:256);
  const tail=await read(fd,end-n,n+24);
  if(!tail.subarray(n,n+8).equals(eof)||tail.readUInt32LE(n+8)!==1)return;
  const ext=format(head,tail.subarray(0,n));
  if(!ext)return;
  const time=stat.birthtimeMs || stat.mtimeMs;
  return {cached:true,total,modified:stat.mtimeMs,changed:stat.ctimeMs,start,size,time,crc:tail.readUInt32LE(n+12),ino:stat.ino,name:filename(time,ext)};
}

async function originalLocation(root,file){
  const relative=path.relative(root,file);
  if(relative.startsWith('..')||path.isAbsolute(relative))return false;
  return path.relative(await fs.realpath(root),await fs.realpath(file))===relative;
}

async function withEntry(root,file,fn){
  if(!cachePath(path.relative(root,file)) || !await originalLocation(root,file))throw Error('Invalid cache location');
  const fd=await fs.open(file,'r');
  try {
    const row=await parse(fd,await fd.stat());
    if(!row)throw Error('Unsupported cache entry');
    return await fn(row,fd);
  } finally {await fd.close();}
}

async function candidates(root){
  let dirs=[root];
  for(const rule of pathParts.slice(0,2)){
    const next=[];
    for(const dir of dirs){
      const items=await fs.readdir(dir,{withFileTypes:true}).catch(()=>[]);
      for(const item of items)if(item.isDirectory() && rule.test(item.name))next.push(path.join(dir,item.name));
    }
    dirs=next;
  }
  const files=[];
  for(const dir of dirs){
    const items=await fs.readdir(dir,{withFileTypes:true}).catch(()=>[]);
    for(const item of items)if(item.isFile() && pathParts[2].test(item.name))files.push(path.join(dir,item.name));
  }
  const found=[];
  for(let i=0;i<files.length;i+=12){
    await Promise.all(files.slice(i,i+12).map(async file=>{
      const stat=await fs.lstat(file).catch(()=>null);
      if(stat?.isFile() && stat.nlink===1 && stat.size<=maxSize+4096)
        found.push({file,time:stat.birthtimeMs || stat.mtimeMs});
    }));
  }
  return found.sort((a,b)=>b.time-a.time);
}

async function checksum(fd,row,output){
  let sum=0;
  for(let pos=0;pos<row.size;pos+=262144){
    const part=await read(fd,(row.start||0)+pos,Math.min(262144,row.size-pos));
    sum=crc32(part,sum);
    if(output)await output.writeFile(part);
  }
  return sum;
}

async function sameLocal(root,local,row){
  if(local.size!==row.size || !await originalLocation(root,local.file))return false;
  const fd=await fs.open(local.file,'r');
  try {
    const st=await fd.stat();
    return st.ino===local.ino && st.nlink===1 && st.size===local.size &&
      await checksum(fd,local)===row.crc;
  } finally {await fd.close();}
}

async function listCache(root,localRoot,locals){
  const files=await candidates(root);
  const rows=[],seen=new Set();
  for(let i=0;i<files.length && rows.length<60;i+=8){
    const batch=await Promise.all(files.slice(i,i+8).map(({file})=>
      withEntry(root,file,row=>({...row,file})).catch(()=>null)));
    for(const row of batch){
      if(!row)continue;
      const key=row.size+'-'+row.crc;
      if(seen.has(key))continue;
      seen.add(key);
      let downloaded=false;
      for(const local of locals){
        if(local.size===row.size && await sameLocal(localRoot,local,row).catch(()=>false)){
          downloaded=true;
          break;
        }
      }
      if(downloaded)continue;
      rows.push(row);
    }
  }
  return rows.slice(0,60);
}

async function verifyCache(root,row){
  return withEntry(root,row.file,async(current,fd)=>{
    if(current.ino!==row.ino || current.size!==row.size || current.start!==row.start ||
       current.crc!==row.crc || await checksum(fd,current)!==row.crc)throw Error('Cache changed');
  });
}

async function useCache(root,row,output){
  return withEntry(root,row.file,async(current,fd)=>{
    for(const key of ['ino','time','size','start','crc','name'])
      if(current[key]!==row[key])throw Error('Cache entry replaced');
    if(!output){
      if(!image.test(row.name)||row.size>10*1024*1024)return null;
      const data=await read(fd,row.start,row.size);
      if(crc32(data)!==row.crc)throw Error('Invalid image');
      return data;
    }
    const dest=await fs.open(output,'wx',0o600);
    try {
      if(await checksum(fd,row,dest)!==row.crc)throw Error('Incomplete attachment');
    } catch(err){
      await dest.close();
      await fs.unlink(output).catch(()=>{});
      throw err;
    }
    await dest.close();
    return output;
  });
}

module.exports={listCache,useCache,cachePath,verifyCache};

