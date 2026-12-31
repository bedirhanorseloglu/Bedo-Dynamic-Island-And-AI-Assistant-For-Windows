import { useLayoutEffect, useRef } from 'react';
import { modeLean } from '../../modes/modePresentation.mjs';

export function useModeGesture(mode) {
  const center = useRef(null);
  const previous = useRef(null);

  useLayoutEffect(() => {
    const lean = modeLean(previous.current, mode);
    previous.current = mode;
    const node = center.current;
    if (!lean || !node?.animate || document.hidden) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduced.matches) return;

    // Leave the centering transform and the avatar's own expression intact.
    const rest = { translate: '0px 0px', rotate: '0deg' };
    const gesture = node.animate([
      rest,
      { translate: `${lean * 1.5}px 2px`, rotate: `${lean * 1.6}deg`, offset: .36 },
      { translate: '0px -0.6px', rotate: '0deg', offset: .78 },
      rest,
    ], { duration: 390, easing: 'ease-in-out' });
    const cancel = () => gesture.cancel();
    reduced.addEventListener('change', cancel);
    return () => {
      reduced.removeEventListener('change', cancel);
      cancel();
    };
  }, [mode]);

  return center;
}
