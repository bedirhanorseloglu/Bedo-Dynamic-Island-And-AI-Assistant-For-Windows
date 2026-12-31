import { useLayoutEffect, useRef } from 'react';
import { changedClockParts } from './clockTick.mjs';

export function useClockTick(time, grouped) {
  const clock = useRef(null);
  const previous = useRef(null);
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = time;
    if (!time || !before || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const changed = changedClockParts(before, time, grouped);
    if (!changed.length) return;
    const digits = clock.current.querySelectorAll('.hero-clock-digit');
    const animations = changed.map(index => digits[index]?.animate?.([
      { translate: '0 .065em', opacity: 0.64 },
      // Let the clock's dimmed prefix retain its own opacity at rest.
      { translate: '0 0' },
    ], { duration: 280, easing: 'cubic-bezier(.2,.8,.25,1)' }));
    return () => animations.forEach(animation => animation?.cancel());
  }, [time, grouped]);
  return clock;
}
