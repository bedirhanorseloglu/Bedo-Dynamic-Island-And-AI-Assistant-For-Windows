/**
 * Pure optimistic media-control state transitions and stale-poll reconciliation.
 *
 * Ensures transport buttons (play/pause, next, prev) and scrubber seeks respond
 * instantaneously on frame 0 without snapping back when an older in-flight
 * background status poll arrives.
 */

export const OPTIMISTIC_HOLD_MS = {
  playpause: 1200,
  seek: 1500,
  next: 1700,
  prev: 1700,
};

function resolveApproxPosition(media, nowMs) {
  const basePos = Number.isFinite(Number(media?.position))
    ? Math.max(0, Number(media.position))
    : 0;
  const duration = Number(media?.duration) || 0;
  const anchorMs = Number(media?.positionUpdatedAt);
  const elapsed =
    media?.isPlaying && Number.isFinite(anchorMs) && anchorMs > 0
      ? Math.max(0, Math.min(3600, (nowMs - anchorMs) / 1000))
      : 0;
  const est = basePos + elapsed;
  return duration > 0 ? Math.min(duration, est) : est;
}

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
    const frozenPos = resolveApproxPosition(currentMedia, nowMs);
    return {
      nextMedia: {
        ...currentMedia,
        isPendingSkip: false,
        isPlaying: expectedPlaying,
        position: Math.round(frozenPos * 1000) / 1000,
        positionUpdatedAt: nowMs,
      },
      pending: {
        action: 'playpause',
        startedAt: nowMs,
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
        isPendingSkip: false,
        position: rounded,
        positionUpdatedAt: nowMs,
      },
      pending: {
        action: 'seek',
        startedAt: nowMs,
        targetPosition: rounded,
        prevTitle: currentMedia.title || '',
        expiresAt: nowMs + OPTIMISTIC_HOLD_MS.seek,
      },
    };
  }

  if (action === 'next' || action === 'prev') {
    const prevPosition = resolveApproxPosition(currentMedia, nowMs);
    return {
      nextMedia: {
        ...currentMedia,
        isPendingSkip: true,
        position: 0,
        positionUpdatedAt: nowMs,
      },
      pending: {
        action,
        startedAt: nowMs,
        wasPlaying: Boolean(currentMedia.isPlaying),
        prevTitle: currentMedia.title || '',
        prevArtist: currentMedia.artist || '',
        prevPosition,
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
    if (incomingMedia.isPendingSkip) {
      return { mergedMedia: { ...incomingMedia, isPendingSkip: false }, nextPending: null };
    }
    return { mergedMedia: incomingMedia, nextPending: null };
  }

  const isOptimisticEcho = Boolean(incomingMedia.optimistic);
  const trackChanged =
    Boolean(pending.prevTitle) &&
    (incomingMedia.title !== pending.prevTitle ||
      (pending.prevArtist !== undefined && incomingMedia.artist !== pending.prevArtist));

  if (pending.action === 'playpause') {
    if (!isOptimisticEcho && (Boolean(incomingMedia.isPlaying) === pending.expectedPlaying || trackChanged)) {
      return { mergedMedia: incomingMedia, nextPending: null };
    }
    // Optimistic main-process echo or stale pre-click poll: preserve optimistic toggle until authoritative confirmation.
    return {
      mergedMedia: {
        ...incomingMedia,
        isPlaying: pending.expectedPlaying,
      },
      nextPending: pending,
    };
  }

  if (pending.action === 'seek') {
    if (!isOptimisticEcho && trackChanged) {
      return { mergedMedia: incomingMedia, nextPending: null };
    }
    const incomingPos = Number(incomingMedia.position);
    const isUncommittedSeekEcho = Boolean(incomingMedia.positionPending);
    if (
      !isOptimisticEcho &&
      !isUncommittedSeekEcho &&
      Number.isFinite(incomingPos) &&
      Math.abs(incomingPos - pending.targetPosition) <= 3.5
    ) {
      return { mergedMedia: incomingMedia, nextPending: null };
    }
    // Optimistic echo, uncommitted fast-watcher seek echo, or stale pre-seek poll:
    // preserve sought position until SMTC actually commits the seek target.
    return {
      mergedMedia: {
        ...incomingMedia,
        position: pending.targetPosition,
        positionUpdatedAt: currentMedia?.positionUpdatedAt || nowMs,
      },
      nextPending: pending,
    };
  }

  if (pending.action === 'next' || pending.action === 'prev') {
    const incomingPos = Number(incomingMedia.position);
    const keepPlaying = Boolean(pending.wasPlaying) && !incomingMedia.isPlaying && !trackChanged;
    const elapsedSinceAction =
      typeof pending.startedAt === 'number' ? Math.max(0, nowMs - pending.startedAt) : 999;
    const hadMeaningfulProgress =
      typeof pending.prevPosition === 'number' ? pending.prevPosition > 3.5 : true;
    const sameTrackAuthoritativeRestart =
      !isOptimisticEcho &&
      !trackChanged &&
      !keepPlaying &&
      Number.isFinite(incomingPos) &&
      incomingPos <= 2.5 &&
      hadMeaningfulProgress &&
      elapsedSinceAction >= 90 &&
      (pending.action === 'prev' || elapsedSinceAction >= 320);

    if ((!isOptimisticEcho && trackChanged) || sameTrackAuthoritativeRestart) {
      return {
        mergedMedia: incomingMedia.isPendingSkip
          ? { ...incomingMedia, isPendingSkip: false }
          : incomingMedia,
        nextPending: null,
      };
    }
    // Keep position anchored at 0 (and isPlaying preserved if skip started while playing)
    // while player finishes track transition so cover art, scrubber, and lyrics never snap back.
    const acceptRestartPos =
      !isOptimisticEcho &&
      Number.isFinite(incomingPos) &&
      incomingPos <= 2.5 &&
      hadMeaningfulProgress &&
      elapsedSinceAction >= 90;
    return {
      mergedMedia: {
        ...incomingMedia,
        isPendingSkip: true,
        ...(keepPlaying ? { isPlaying: true } : {}),
        ...(acceptRestartPos
          ? {}
          : {
              position: 0,
              positionUpdatedAt: currentMedia?.positionUpdatedAt || nowMs,
            }),
      },
      nextPending: pending,
    };
  }

  return { mergedMedia: incomingMedia, nextPending: null };
}
