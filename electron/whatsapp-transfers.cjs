'use strict';

const fs = require('node:fs/promises');
const { COPYFILE_EXCL } = require('node:fs').constants;
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { setTimeout: wait } = require('node:timers/promises');

const {listCache,useCache} = require('./whatsapp-cache.cjs');

const supported = /\.(pdf|docx?|xlsx?|pptx?|txt|jpeg|jpg|png|webp|gif|mp4|mov|mp3|ogg|m4a|zip)$/i;
const previewable = /\.(pdf|jpeg|jpg|png|webp|gif)$/i;
const validName = name => supported.test(name) && !/[<>:"/\\|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(name);
const fold = name => name.normalize('NFC').toLowerCase();

function matchRecent(rows, body, now = Date.now()) {
  const text = fold(String(body || '').trim().replace(/^📄\s*/u, ''));
  const matches = rows.filter(row => now - row.time >= -1000 && now - row.time < 120000 &&
    fold(row.name) === text);
  return matches.length === 1 ? matches[0] : null;
}

function createTransfers({ root, cacheRoot, temp, desktop, open, share, thumbnail, drag, closed, io = fs }) {
  const entries = new Map();
  const removal=require('./whatsapp-removal.cjs').createRemoval({root,cacheRoot,entries,io,closed});
  const temporary=new Set();
  let pending;

  async function dirs(folder) {
    const list = await io.readdir(folder, { withFileTypes: true });
    return list.filter(d => d.isDirectory() && !d.isSymbolicLink()).map(d => d.name);
  }

  async function inspect(file) {
    const stat = await io.lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || !stat.size) return null;
    return { size:stat.size, time:stat.mtimeMs, ino:stat.ino, changed:stat.ctimeMs };
  }

  async function scan(filter) {
    const rows = [];
    for (const session of await dirs(root).catch(()=>[])) {
      const folder = path.join(root, session, 'transfers');
      if (!(await io.lstat(folder).catch(()=>null))?.isDirectory()) continue;
      const weeks = await dirs(folder).catch(() => []);
      for (const week of weeks.filter(w => /^\d{4}-\d{1,2}$/.test(w)).sort((a,b)=>b.localeCompare(a,'en',{numeric:true})).slice(0,12)) {
        const dir = path.join(folder,week);
        const files = (await io.readdir(dir, {withFileTypes:true}).catch(()=>[]))
          .filter(f => f.isFile() && validName(f.name) && (!filter || fold(f.name)===filter));
        for (let i=0; i<files.length; i+=8) {
          await Promise.all(files.slice(i,i+8).map(async ({name}) => {
            const file = path.join(dir,name);
            const info = await inspect(file).catch(()=>null);
            if (info) rows.push({file,name,...info});
          }));
        }
        if (rows.length >= 100) break;
      }
    }
    rows.sort((a,b)=>b.time-a.time);
    rows.length=Math.min(60,rows.length);
    if(cacheRoot && !filter){
      const cached=await listCache(cacheRoot,root,rows).catch(()=>[]);
      rows.push(...cached);
    }
    const result = rows.sort((a,b)=>b.time-a.time).map(row=>{
      const {name,size,time}=row;
      const id=[...entries].find(([,old])=>old.file===row.file && old.size===size &&
        old.time===time && old.ino===row.ino && old.crc===row.crc && old.changed===row.changed)?.[0] || randomUUID();
      entries.delete(id);
      entries.set(id,row);
      return {id,name,size,time,preview:previewable.test(name),...(row.cached?{cached:true}:{})};
    });
    while(entries.size>300) entries.delete(entries.keys().next().value);
    return result;
  }

  function list() {
    if (!pending) pending=scan().finally(()=>{pending=null;});
    return pending;
  }

  async function act(id, action) {
    if(action?.startsWith('remove-'))return removal(action,id);
    const row=entries.get(id);
    if (!row || !['save','open','share','thumbnail','drag'].includes(action)) throw Error('Invalid selection');
    if(row.cached){
      if(action==='thumbnail')return useCache(cacheRoot,row);
      if(action==='save')return save(row,target=>useCache(cacheRoot,row,target));
      if(action==='open'&&!previewable.test(row.name))throw Error('Cannot open');
      const folder=await io.mkdtemp(path.join(temp,'bedo-wa-'));
      const file=path.join(folder,row.name);
      temporary.add(file);
      await useCache(cacheRoot,row,file);
      if(action==='drag')await drag(file);
      if(action==='share'&&!await share(file))throw Error('Cannot share');
      if(action==='open'&&await open(file))throw Error('Cannot open');
      return true;
    }
    const canonical = await io.realpath(row.file);
    if (path.relative(await io.realpath(root),canonical) !== path.relative(root,row.file)) throw Error('Unexpected location');
    const unchanged = async () => {
      const current=await inspect(row.file);
      if (!current || current.size!==row.size || current.time!==row.time || current.ino!==row.ino) throw Error('File changed');
    };
    if (action !== 'drag' && action !== 'thumbnail' && Date.now()-row.time < 1500) await wait(1500);
    await unchanged();
    if (action === 'thumbnail') {
      if (!/\.(jpe?g|png|webp|gif)$/i.test(row.name)) return null;
      return thumbnail(row.file);
    }
    if (action === 'drag') {
      await drag(row.file);
      return true;
    }
    if (action === 'open') {
      if (!previewable.test(row.name) || await open(row.file)) throw Error('Cannot open');
      return true;
    }
    if (action === 'share') {
      if (!share(row.file)) throw Error('Cannot share');
      return true;
    }
    return save(row,async target=>{
      await io.copyFile(row.file,target,COPYFILE_EXCL);
      await unchanged();
    });
  }
  async function save(row,copy) {
    const {name,ext}=path.parse(row.name);
    for (let n=0;n<100;n++) {
      const target=path.join(desktop(),n ? name+' ('+n+')'+ext : row.name);
      try {
        await copy(target);
      } catch (err) {
        if (err.code==='EEXIST') continue;
        throw err;
      }
      return path.basename(target);
    }
    throw Error('No free name');
  }
  async function match(body) {
    const name=String(body || '').trim().replace(/^📄\s*/u, '');
    if (!validName(name) || name.length>255) return null;
    return matchRecent(await scan(fold(name)),name);
  }
  function cleanup(){
    const sync=require('node:fs');
    for(const file of temporary){
      try { sync.unlinkSync(file); } catch {}
      try { sync.rmdirSync(path.dirname(file)); } catch {}
    }
    temporary.clear();
  }
  return {list,act,match,cleanup};
}

function registerTransfers({ipcMain,app,shell,windowForDrop,share}) {
  const {nativeImage} = require('electron');
  const root=path.join(process.env.LOCALAPPDATA || '', 'Packages','5319275A.WhatsAppDesktop_cv1g1gvanyjgm','LocalState','sessions');
  const cacheRoot=path.join(root,'..','..','LocalCache','EBWebView','Default','Service Worker','CacheStorage');
  require('./whatsapp-transfer-watch.cjs').registerWatch(ipcMain,root,windowForDrop,cacheRoot);
  const service=createTransfers({
    thumbnail:async file=>{
      const image=await nativeImage.createThumbnailFromPath(file,{width:88,height:88});
      return image.isEmpty() ? null : image.toDataURL();
    },
    drag:async file=>{
      const icon=await app.getFileIcon(file,{size:'normal'});
      windowForDrop().webContents.startDrag({file,icon});
    },
    root,cacheRoot,temp:app.getPath('temp'),
    desktop:()=>app.getPath('desktop'), open:file=>shell.openPath(file), share
  });
  app.on('will-quit',service.cleanup);
  ipcMain.handle('wa:transfers',async(event,action,id)=>{
    if (event.sender!==windowForDrop()?.webContents || !process.env.LOCALAPPDATA) return null;
    try {
      if(action?.startsWith('remove-') && event.senderFrame!==event.sender.mainFrame)return null;
      if (action==='list') return await service.list();
      if (action==='match') return await service.match(id);
      return await service.act(id,action);
    } catch { return null; }
  });
}

module.exports={createTransfers,matchRecent,registerTransfers};
