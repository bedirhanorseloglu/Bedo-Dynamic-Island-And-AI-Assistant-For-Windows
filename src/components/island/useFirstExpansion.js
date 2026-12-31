import { startTransition, useEffect, useRef } from 'react';
import { scheduleFirstExpansion } from '../../performance/firstExpansion.mjs';

export function useFirstExpansion(mode, setWarm) {
  const done = useRef(false);
  useEffect(() => {
    if (mode === 'expanded') done.current = true;
    if (done.current || mode !== 'idle') return;
    return scheduleFirstExpansion(window, () => {
      done.current = true;
      startTransition(() => setWarm(true));
    });
  }, [mode, setWarm]);
}
