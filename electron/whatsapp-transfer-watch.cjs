'use strict';

const {cachePath}=require('./whatsapp-cache.cjs');
const {watch} = require('node:fs');

// Watch only while the inbox is visible. Never send filenames over this channel.
function watchTransfers(root, notify, {observe=watch, delay=450,cache=false}={}) {
  let timer, watcher, closed=false;
  function close() {
    if (closed) return;
    closed=true;
    clearTimeout(timer);
    watcher?.close();
  }
  function change(event, name) {
    if (closed || (name && (cache ? !cachePath(name) : !/^[^\\/]+[\\/]transfers(?:[\\/]|$)/i.test(name)))) return;
    clearTimeout(timer);
    timer=setTimeout(()=>{if(!closed)notify();},delay);
  }
  try {
    watcher=observe(root,{recursive:true,persistent:false},change);
    watcher.on('error',close);
  } catch { close(); }
  return close;
}

function registerWatch(ipcMain, root, windowForDrop, cacheRoot) {
  let stop;
  ipcMain.on('wa:watch-transfers',({sender},enabled)=>{
    if (sender!==windowForDrop()?.webContents || !process.env.LOCALAPPDATA) return;
    stop?.();
    if (!enabled) return;
    const notify=()=>{
      if (!sender.isDestroyed()) sender.send('wa:transfers-changed');
    };
    const close=watchTransfers(root,notify);
    const closeCache=cacheRoot && watchTransfers(cacheRoot,notify,{cache:true});
    stop=()=>{
      closeCache?.();
      close();
      sender.removeListener('did-start-loading',stop);
      sender.removeListener('destroyed',stop);
      stop=null;
    };
    sender.once('did-start-loading',stop);
    sender.once('destroyed',stop);
  });
}

module.exports={watchTransfers,registerWatch};
