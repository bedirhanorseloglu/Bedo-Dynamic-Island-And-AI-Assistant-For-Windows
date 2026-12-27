/**
 * Pure vertical line-to-line synced lyrics transition state machine.
 * Keeps outgoing lyric lines alive during smooth Apple Music vertical glide,
 * and suppresses vertical transitions while a horizontal track change is running.
 * Importable in Node unit tests without React/DOM.
 */

export const LYRIC_LINE_TRANSITION_MS = 380;

export function createLyricsLineState(initial = null) {
  const primary = String(initial?.primaryLine || '');
  const secondary = String(initial?.secondaryLine || '');
  const lineKey = String(initial?.lineKey || '');
  const trackKey = String(initial?.trackKey || '');

  return {
    lineSeq: 0,
    isTransitioning: false,
    trackKey,
    activeKey: lineKey,
    currentPrimary: primary,
    currentSecondary: secondary,
    outgoingPrimary: '',
    outgoingSecondary: '',
  };
}

export function reduceLyricsLineState(state, action) {
  if (!action || typeof action.type !== 'string') return state;

  switch (action.type) {
    case 'SYNC_LINE': {
      const nextTrackKey = String(action.trackKey || '');
      const nextLineKey = String(action.lineKey || '');
      const nextPrimary = String(action.primaryLine || '');
      const nextSecondary = String(action.secondaryLine || '');
      const suppressAnimation = Boolean(action.suppressAnimation);

      if (
        nextTrackKey === state.trackKey &&
        nextLineKey === state.activeKey &&
        nextPrimary === state.currentPrimary &&
        nextSecondary === state.currentSecondary
      ) {
        return state;
      }

      const trackChanged = Boolean(nextTrackKey !== state.trackKey);
      const hasPrevLine = Boolean(state.currentPrimary);

      // Update immediately without triggering a vertical lyric glide when:
      // - a horizontal track transition is active
      // - the track just changed
      // - entering from an empty state or clearing to empty
      if (suppressAnimation || trackChanged || !hasPrevLine || !nextPrimary) {
        return {
          ...state,
          isTransitioning: false,
          trackKey: nextTrackKey,
          activeKey: nextLineKey,
          currentPrimary: nextPrimary,
          currentSecondary: nextSecondary,
          outgoingPrimary: '',
          outgoingSecondary: '',
        };
      }

      return {
        ...state,
        lineSeq: state.lineSeq + 1,
        isTransitioning: true,
        trackKey: nextTrackKey,
        activeKey: nextLineKey,
        outgoingPrimary: state.currentPrimary,
        outgoingSecondary: state.currentSecondary,
        currentPrimary: nextPrimary,
        currentSecondary: nextSecondary,
      };
    }

    case 'LINE_TRANSITION_COMPLETE': {
      if (!state.isTransitioning || state.lineSeq !== action.lineSeq) {
        return state;
      }
      return {
        ...state,
        isTransitioning: false,
        outgoingPrimary: '',
        outgoingSecondary: '',
      };
    }

    default:
      return state;
  }
}
