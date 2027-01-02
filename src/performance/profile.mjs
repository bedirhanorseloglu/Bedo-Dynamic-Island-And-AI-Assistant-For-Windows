import {EXPANDED_IDLE_HIBERNATE_MS} from './memoryHygiene.mjs';
export { recommendProfile } from '../../electron/performance-recommendation.mjs';

export function performanceOptions(profile){
  const saver=profile==='saver';
  return {
    hibernateMs:saver?3000:EXPANDED_IDLE_HIBERNATE_MS,
    equalizerFps:saver?20:30,
    ambient:true,
  };
}
