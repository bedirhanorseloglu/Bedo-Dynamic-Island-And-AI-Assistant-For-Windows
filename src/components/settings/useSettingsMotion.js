import { useLayoutEffect, useRef } from 'react';
import { pageMotion } from '../../settings/pageMotion.mjs';
import './settings-motion.css';

export function useSettingsMotion(page) {
  const nav = useRef(null);
  const previous = useRef(null);
  const content = useRef(null);

  useLayoutEffect(() => {
    const current = nav.current.querySelector('[aria-current="page"]');
    const movement = pageMotion(previous.current?.offsetTop, current?.offsetTop);
    previous.current = current;
    if (!movement || document.hidden) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduced.matches) return;

    const easing = 'cubic-bezier(.22, 1, .36, 1)';
    const highlight = current.animate([
      { transform: `translateY(${movement.highlight}px)`, opacity: .45 },
      { transform: 'translateY(0)', opacity: 1 },
    ], { pseudoElement: '::before', duration: 245, easing });
    const panel = content.current.animate([
      { opacity: .72, transform: `translateY(${movement.content}px)` },
      { opacity: 1, transform: 'translateY(0)' },
    ], { duration: 185, easing });
    const stop = () => {
      highlight.cancel();
      panel.cancel();
    };
    reduced.addEventListener('change', stop);
    document.addEventListener('visibilitychange', stop);
    return () => {
      stop();
      reduced.removeEventListener('change', stop);
      document.removeEventListener('visibilitychange', stop);
    };
  }, [page]);
  return { nav, content };
}
