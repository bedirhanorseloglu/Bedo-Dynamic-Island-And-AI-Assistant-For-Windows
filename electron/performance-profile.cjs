'use strict';
const os=require('node:os');

// Read on demand only. Never collect hardware identifiers or send hardware data to telemetry.
function hardwareSnapshot(host=os){
  const cpus=host.cpus() || [];
  const total=host.totalmem();
  return {
    totalMiB:Math.round(total/1048576),
    availableMiB:Math.round(Math.min(total,host.freemem())/1048576),
    threads:cpus.length,
    processor:cpus[0]?.model?.trim() || '',
  };
}

function idleLimits(profile,reason){
  const suspended=reason==='power-pause';
  const saver=profile==='saver'||suspended;
  return {
    covers:saver?3:6,
    logos:saver?10:20,
    icons:saver?6:12,
    clearApps:suspended||reason==='settings-closed'||saver,
  };
}

// Both caches hold data URLs. Bound retained text as well as entry count.
function trimCovers(map,limit){
  let remaining=limit*256*1024;
  for(const [key,value] of Array.from(map).reverse()){
    const bytes=typeof value==='string'?value.length:0;
    if(bytes>remaining)map.delete(key);
    else remaining-=bytes;
  }
  while(map.size>limit)map.delete(map.keys().next().value);
}

function historyDelay(normal,profile,mode){
  if(mode==='expanded')return normal;
  return profile==='saver'?normal*2:normal;
}
module.exports={hardwareSnapshot,idleLimits,trimCovers,historyDelay};
