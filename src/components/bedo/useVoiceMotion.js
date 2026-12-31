import { useLayoutEffect, useRef } from 'react';

const poses = {
  listening: {rotate:'-4deg', translate:'0 -1px'},
  thinking: {rotate:'1deg', translate:'1px -1px'},
  speaking: {scale:'1.04 .96', translate:'0 1px'},
};

export function useVoiceMotion(ref, mood, active) {
  const previous = useRef(null);
  useLayoutEffect(()=>{
    const before = previous.current;
    previous.current = active ? mood : null;
    const pose = poses[mood];
    if (!active || !poses[before] || before === mood || !pose ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const motion = ref.current?.animate?.([{}, {...pose,offset:.38}, {}],
      {duration: mood === 'speaking' ? 310 : 450, easing:'ease-in-out'});
    return ()=>motion?.cancel();
  },[ref, mood, active]);
}
