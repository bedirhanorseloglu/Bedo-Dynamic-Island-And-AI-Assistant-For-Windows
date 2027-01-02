import { useCallback, useEffect, useLayoutEffect, useReducer } from 'react';
import {
  ANTICIPATION_SETTLE_MS,
  BUTTON_KICK_DURATION_MS,
  TRANSITION_DURATION_MS,
  createTrackTransitionState,
  reduceTrackTransition,
} from './trackTransitionState.mjs';

/**
 * Coordinates two-stage directional track transitions (0ms button kick + anticipation
 * impulse followed by cover cross-glide and editorial typography shift).
 * Uses useLayoutEffect so outgoing/incoming track layers commit synchronously before paint.
 */
export function useTrackTransition(currentMedia, displaySnapshot = null) {
  const [state, dispatch] = useReducer(
    reduceTrackTransition,
    { currentMedia, displaySnapshot },
    ({ currentMedia: m, displaySnapshot: d }) => createTrackTransitionState(m, d)
  );

  useLayoutEffect(() => {
    dispatch({
      type: 'MEDIA_UPDATED',
      media: currentMedia,
      display: displaySnapshot,
      nowMs: Date.now(),
    });
  }, [
    currentMedia?.hasSession,
    currentMedia?.sourceApp,
    currentMedia?.title,
    currentMedia?.artist,
    currentMedia?.album,
    currentMedia?.thumbnail,
    displaySnapshot?.primaryLine,
    displaySnapshot?.secondaryLine,
    displaySnapshot?.isLyricsMode,
  ]);

  useEffect(() => {
    if (state.phase !== 'anticipating') return undefined;
    const timer = setTimeout(() => {
      dispatch({ type: 'ANTICIPATION_TIMEOUT' });
    }, ANTICIPATION_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [state.phase, state.buttonKickId]);

  useEffect(() => {
    if (state.phase !== 'transitioning') return undefined;
    const activeId = state.transitionId;
    const timer = setTimeout(() => {
      dispatch({ type: 'TRANSITION_COMPLETE', transitionId: activeId });
    }, TRANSITION_DURATION_MS);
    return () => clearTimeout(timer);
  }, [state.phase, state.transitionId]);

  useEffect(() => {
    if (!state.buttonKickDir) return undefined;
    const activeKickId = state.buttonKickId;
    const timer = setTimeout(() => {
      dispatch({ type: 'BUTTON_KICK_COMPLETE', buttonKickId: activeKickId });
    }, BUTTON_KICK_DURATION_MS);
    return () => clearTimeout(timer);
  }, [state.buttonKickDir, state.buttonKickId]);

  const triggerSkip = useCallback((direction) => {
    dispatch({
      type: 'SKIP_CLICK',
      direction: direction === 'prev' ? 'prev' : 'next',
      nowMs: Date.now(),
    });
  }, []);

  return {
    phase: state.phase,
    direction: state.direction,
    transitionId: state.transitionId,
    buttonKickDir: state.buttonKickDir,
    buttonKickId: state.buttonKickId,
    prevKickId: state.prevKickId,
    nextKickId: state.nextKickId,
    currentTrack: state.currentTrack,
    outgoingTrack: state.outgoingTrack,
    triggerSkip,
  };
}
