/**
 * Pure optimistic media-control state transitions and stale-poll reconciliation.
 *
 * Ensures transport buttons (play/pause, next, prev) and scrubber seeks respond
 * instantaneously on frame 0 without snapping back when an older in-flight
 * background status poll arrives.
 */

export const OPTIMISTIC_HOLD_MS = {
  playpause: 1100,
  seek: 1400,
  next: 1200,
  prev: 1200,
};

export function normalizeMediaAction(rawAction) {
  const clean = String(rawAction || '').trim().toLowerCase();
  if (clean === 'playpause' || clean === 'play' || clean === 'pause') return 'playpause';
  if (clean === 'next' || clean === 'prev' || clean === 'seek') return clean;
  return clean;
}

/**
 * Applies an optimistic update for a user-initiated media control action.
 *
 * @param {object} currentMedia Current media state object
 * @param {string} rawAction 'playpause' | 'next' | 'prev' | 'seek'
 * @param {number|null} value Optional seek target in seconds
 * @param {number} nowMs Current timestamp in ms
 * @returns {{ nextMedia: object, pending: object|null }}
 */
export function applyOptimisticMediaAction(currentMedia, rawAction, value = null, nowMs = Date.now()) {
  if (!currentMedia || !currentMedia.hasSession) {
    return { nextMedia: currentMedia, pending: null };
  }

  const action = normalizeMediaAction(rawAction);
  const duration = Number(currentMedia.duration) || 0;

  if (action === 'playpause') {
    const expectedPlaying = !Boolean(currentMedia.isPlaying);
    return {
      nextMedia: {
        ...currentMedia,
        isPlaying: expectedPlaying,
      },
      pending: {
        action: 'playpause',
        expectedPlaying,
        prevTitle: currentMedia.title || '',
        expiresAt: nowMs + OPTIMISTIC_HOLD_MS.playpause,
      },
    };
  }

  if (action === 'seek' && typeof value === 'number' && Number.isFinite(value)) {
    const clamped = duration > 0 ? Math.max(0, Math.min(duration, value)) : Math.max(0, value);
    const rounded = Math.round(clamped * 10) / 10;
    return {
      nextMedia: {
        ...currentMedia,
        position: rounded,
      },
      pending: {
        action: 'seek',
        targetPosition: rounded,
        prevTitle: currentMedia.title || '',
        expiresAt: nowMs + OPTIMISTIC_HOLD_MS.seek,
      },
    };
  }

  if (action === 'next' || action === 'prev') {
    return {
      nextMedia: {
        ...currentMedia,
        position: 0,
      },
      pending: {
        action,
        prevTitle: currentMedia.title || '',
        prevArtist: currentMedia.artist || '',
        expiresAt: nowMs + OPTIMISTIC_HOLD_MS[action],
      },
    };
  }

  return { nextMedia: currentMedia, pending: null };
}

/**
 * Reconciles an incoming authoritative media-update snapshot against any active
 * optimistic user action so stale background polls never cause icon flicker or
 * scrubber snap-back.
 *
 * @param {object} currentMedia Current renderer media state
 * @param {object} incomingMedia Incoming media state from main process
 * @param {object|null} pending Active pending optimistic action
 * @param {number} nowMs Current timestamp in ms
 * @returns {{ mergedMedia: object, nextPending: object|null }}
 */
export function reconcileIncomingMediaState(currentMedia, incomingMedia, pending, nowMs = Date.now()) {
  if (!incomingMedia || typeof incomingMedia !== 'object') {
    return { mergedMedia: currentMedia, nextPending: pending };
  }

  // If session disappeared or no optimistic guard is active, accept incoming state directly.
  if (!incomingMedia.hasSession || !pending || nowMs >= pending.expiresAt) {
    return { mergedMedia: incomingMedia, nextPending: null };
  }

  const trackChanged =
    Boolean(pending.prevTitle) &&
    (incomingMedia.title !== pending.prevTitle ||
      (pending.prevArtist !== undefined && incomingMedia.artist !== pending.prevArtist));

  if (pending.action === 'playpause') {
    if (Boolean(incomingMedia.isPlaying) === pending.expectedPlaying || trackChanged) {
      return { mergedMedia: incomingMedia, nextPending: null };
    }
    // Stale pre-click poll still reports old isPlaying; preserve optimistic toggle until confirmed.
    return {
      mergedMedia: {
        ...incomingMedia,
        isPlaying: pending.expectedPlaying,
      },
      nextPending: pending,
    };
  }

  if (pending.action === 'seek') {
    if (trackChanged) {
      return { mergedMedia: incomingMedia, nextPending: null };
    }
    const incomingPos = Number(incomingMedia.position);
    if (Number.isFinite(incomingPos) && Math.abs(incomingPos - pending.targetPosition) <= 3.5) {
      return { mergedMedia: incomingMedia, nextPending: null };
    }
    // Stale pre-seek poll still reports old position; preserve sought position to prevent snap-back.
    return {
      mergedMedia: {
        ...incomingMedia,
        position: pending.targetPosition,
      },
      nextPending: pending,
    };
  }

  if (pending.action === 'next' || pending.action === 'prev') {
    const incomingPos = Number(incomingMedia.position);
    if (trackChanged || (Number.isFinite(incomingPos) && incomingPos <= 2.5)) {
      return { mergedMedia: incomingMedia, nextPending: null };
    }
    // Keep position anchored at 0 while player finishes track transition.
    return {
      mergedMedia: {
        ...incomingMedia,
        position: 0,
      },
      nextPending: pending,
    };
  }

  return { mergedMedia: incomingMedia, nextPending: null };
}
