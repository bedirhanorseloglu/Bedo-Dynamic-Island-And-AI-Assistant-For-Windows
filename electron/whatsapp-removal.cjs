'use strict';
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {verifyCache,cachePath}=require('./whatsapp-cache.cjs');

async function whatsappClosed(){
  if(process.platform!=='win32'||!process.env.SystemRoot)return null;
  const exe=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const script=[
    "$ErrorActionPreference='Stop'",
    "$wa=Get-Process -Name 'WhatsApp','WhatsApp.Root','WhatsAppBeta' -ErrorAction SilentlyContinue",
    "if ($wa | Where-Object { $_.MainWindowHandle -ne 0 }) {Write-Output 'open'; exit 0}",
    "if ($wa) {Write-Output 'background'; exit 0}",
    "$web=Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\"",
    "if ($web | Where-Object { $_.CommandLine -match '5319275A[.]WhatsAppDesktop_cv1g1gvanyjgm|--webview-exe-name=WhatsApp[.]' }) {Write-Output 'background'; exit 0}",
    "Write-Output 'closed'"
  ].join('\n');
  try{
    const {stdout}=await promisify(execFile)(exe,['-NoProfile','-NonInteractive','-Command',script],
      {windowsHide:true,timeout:7000});
    const state=stdout.trim();
    if(state==='closed')return true;
    if(state==='open')return false;
    return state==='background'?'background':null;
  }catch{return null;}
}

function createRemoval({root,cacheRoot,entries,io,closed=whatsappClosed,now=Date.now}){
  let pending;
  async function blocker(){
    const state=await closed();
    if(state===true)return null;
    return {blocked:state===false?'open':state==='background'?'background':'unknown'};
  }
  async function validate(row){
    const base=row.cached?cacheRoot:root;
    const relative=path.relative(base,row.file);
    if(row.cached?!cachePath(relative):!/^[^\\/]+[\\/]transfers[\\/]\d{4}-\d{1,2}[\\/][^\\/]+$/i.test(relative))
      throw Error('Unexpected attachment path');
    if(path.isAbsolute(relative)||relative.startsWith('..')||
       path.relative(await io.realpath(base),await io.realpath(row.file))!==relative)
      throw Error('Unexpected attachment location');
    const st=await io.lstat(row.file);
    if(!st.isFile()||st.nlink!==1||st.ino!==row.ino||
       st.size!==(row.cached?row.total:row.size)||st.mtimeMs!==(row.cached?row.modified:row.time)||
       st.ctimeMs!==row.changed)throw Error('Attachment changed');
  }
  // Only the opaque handle for the current stage is accepted. Consume before any await.
  return async function removal(action,key){
    if(action==='remove-start'){
      const row=entries.get(key);
      pending=null;
      if(!row)return null;
      if(row.cached){
        const reason=await blocker();
        if(reason)return reason;
        await validate(row);
      }
      pending={id:key,row,step:1,token:randomUUID(),expires:now()+120000};
      return {token:pending.token};
    }
    const request=pending;
    if(!request||key!==request.token)return null;
    pending=null;
    if(action==='remove-cancel')return true;
    if(request.expires<=now())return null;
    if(action==='remove-next'&&request.step===1){
      pending={...request,step:2,token:randomUUID()};
      return {token:pending.token};
    }
    if(action!=='remove-final'||request.step!==2)return null;
    const {row,id}=request;
    if(row.cached){
      const reason=await blocker();
      if(reason)return reason;
      await validate(row);
      await verifyCache(cacheRoot,row);
    }
    await validate(row);
    await io.unlink(row.file);
    entries.delete(id);
    return {removed:true};
  };
}
module.exports={createRemoval,whatsappClosed};
