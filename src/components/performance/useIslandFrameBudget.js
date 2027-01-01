import { useEffect } from 'react';
import {
  DEFAULT_EQUALIZER_FPS,
  computeSoundwaveScales,
  resolveFrameBudgetState,
  startFramePacedLoop,
} from '../../performance/frameBudget.mjs';
import './frame-budget.css';

/**
 * Thin controller hook that enforces the Dynamic Island's rendering budget:
 * - Drops resting `idle` to 0 FPS (`body.is-resting-idle`) when no reaction/morph is active.
 * - Drives music equalizer bars at a VSync-aligned 30 FPS via CSS variables on `shellRef`
 *   with zero React re-renders and zero off-mode wakeups.
 */
export function useIslandFrameBudget({
  shellRef,
  islandMode,
  activeTab,
  documentVisible,
  isShellMorphing,
  hasActiveReaction,
  isMediaPlaying,
  equalizerFps=DEFAULT_EQUALIZER_FPS,
}) {
  const { isRestingIdle, isExpandedVisible, shouldAnimateEqualizer } = resolveFrameBudgetState({
    islandMode,
    activeTab,
    documentVisible,
    isShellMorphing,
    hasActiveReaction,
    isMediaPlaying,
  });

  useEffect(() => {
    document.body.classList.toggle('is-resting-idle', isRestingIdle);
    return () => {
      document.body.classList.remove('is-resting-idle');
    };
  }, [isRestingIdle]);

  useEffect(() => {
    if (!shouldAnimateEqualizer) return undefined;
    const el = shellRef?.current;
    if (!el) return undefined;

    return startFramePacedLoop({
      fps: equalizerFps,
      onFrame: ({ now }) => {
        const target = shellRef?.current;
        if (!target) return;
        const [b1, b2, b3, b4] = computeSoundwaveScales(now);
        target.style.setProperty('--eq-bar-1', String(b1));
        target.style.setProperty('--eq-bar-2', String(b2));
        target.style.setProperty('--eq-bar-3', String(b3));
        target.style.setProperty('--eq-bar-4', String(b4));
      },
    });
  }, [shouldAnimateEqualizer, shellRef, equalizerFps]);

  return { isRestingIdle, isExpandedVisible };
}
