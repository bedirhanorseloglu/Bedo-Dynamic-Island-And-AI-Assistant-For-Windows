import { useEffect, useRef, useState } from 'react';
import { MEDIA_PEEK_DURATION_MS } from '../../focus/focusCompactBar.mjs';

/**
 * One-shot track-change peek controller for the Unified Dual-Zone bar.
 * - Calm resting state: cover + divider + ring + countdown are always visible (0 FPS).
 * - Briefly slides out the track title when entering dual mode or when the track changes.
 * - Suppressed during the final minute and on completion.
 */
export function useFocusMediaPeek({
  enabled = false,
  suppressed = false,
  trackKey = '',
  durationMs = MEDIA_PEEK_DURATION_MS,
}) {
  const [peeking, setPeeking] = useState(false);
  const lastTrackRef = useRef(trackKey);
  const wasEnabledRef = useRef(false);
  const timerRef = useRef(null);

  useEffect(() => {
    const clearPending = () => {
      if (timerRef.current != null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const enteredDual = enabled && !wasEnabledRef.current;
    const trackChanged = Boolean(trackKey) && trackKey !== lastTrackRef.current;
    wasEnabledRef.current = enabled;
    lastTrackRef.current = trackKey;

    if (!enabled || suppressed) {
      clearPending();
      setPeeking(false);
      return undefined;
    }

    if (enteredDual ? Boolean(trackKey) : trackChanged) {
      clearPending();
      setPeeking(true);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setPeeking(false);
      }, durationMs);
    }

    return clearPending;
  }, [enabled, suppressed, trackKey, durationMs]);

  return Boolean(enabled && !suppressed && peeking);
}
