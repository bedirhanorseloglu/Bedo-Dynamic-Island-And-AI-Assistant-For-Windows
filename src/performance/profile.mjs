import {EXPANDED_IDLE_HIBERNATE_MS} from './memoryHygiene.mjs';
export function recommendProfile(info){
  if(!info || !(info.totalMiB>0) || !(info.threads>0))return null;
  const smallMemory=info.totalMiB<=8192;
  const fewThreads=info.threads<=4;
  return {
    id:smallMemory||fewThreads?'saver':'balanced',
    reason:smallMemory?'memory':fewThreads?'processor':'balanced'
  };
}

export function performanceOptions(profile){
  const saver=profile==='saver';
  return {
    hibernateMs:saver?3000:EXPANDED_IDLE_HIBERNATE_MS,
    equalizerFps:saver?20:30,
    ambient:true,
  };
}
