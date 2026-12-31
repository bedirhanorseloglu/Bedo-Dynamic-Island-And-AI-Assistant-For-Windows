import { useLayoutEffect, useRef } from 'react';
import { selectionOffset } from '../../island/selectionMotion.mjs';
import './selection-motion.css';

export function useSelectionMotion(id, position = id) {
  const surface = useRef(null);
  const previous = useRef(null);
  useLayoutEffect(() => {
    const current = id == null ? null : { id, position };
    const offset = selectionOffset(previous.current, current);
    previous.current = current;
    const element = surface.current;
    if (offset === null || !element || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const motion = element.animate?.([
      { translate: offset ? `${offset}px 0` : '0 3px', opacity: .45 },
      { translate: '0 0', opacity: 1 },
    ], { duration: 240, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    return () => motion?.cancel();
  }, [id, position]);
  return surface;
}
