import { useLayoutEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { SHELL_SETTLE_MS, shellMotion } from '../../island/shellMotion.mjs';
import './shell-motion.css';

export function useShellMotion(mode) {
  const previous = useRef(mode);
  const reduced = useReducedMotion();
  const [motion, setMotion] = useState(null);

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = mode;
    if (reduced || from === mode) {
      setMotion(null);
      return;
    }
    // Other overlays have their own entrances but still need the frame budget.
    setMotion(shellMotion(from, mode) || 'overlay');
    const timeout = setTimeout(() => setMotion(null), SHELL_SETTLE_MS);
    return () => clearTimeout(timeout);
  }, [mode, reduced]);

  return motion;
}
