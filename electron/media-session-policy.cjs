'use strict';

const SKIP_GUARD_WINDOW_MS = 1800;
const SKIP_DROPOUT_WINDOW_MS = 1400;
const SKIP_REPOLL_DELAY_MS = 180;
const SKIP_BOUNCEBACK_WINDOW_MS = 1600;

function normalizePolicyPart(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * Prevents transient paused/empty SMTC swaps (e.g. Chromium exposing a paused
 * second media tab while the active tab loads the next video, or briefly
 * reporting another paused app while the active app is in Changing state).
 */
function shouldSuppressTransientMediaSwap({
  currentState,
  incoming,
  action = 'status',
  nowMs = Date.now(),
  lastSkipAt = 0,
  lastSkipFromPlaying = false,
  lastSkipSourceApp = '',
  lastSkipPrevTitle = '',
  lastSkipPrevArtist = '',
  lastSkipTransitionedAt = 0,
  isBrowserSource = false,
} = {}) {
  const hasCurrent = Boolean(currentState && currentState.hasSession && currentState.title);
  const incomingHasSession = Boolean(incoming && incoming.hasSession);
  const incomingTitle = String(incoming?.title || '').trim();
  const incomingArtist = String(incoming?.artist || '').trim();
  const incomingPlaying = Boolean(incoming?.isPlaying);
  const incomingPlaybackStatus = String(incoming?.playbackStatus || '');
  const incomingSource = String(incoming?.sourceApp || '');

  const normalizedAction = String(action || 'status').trim().toLowerCase();
  const isSkipAction = normalizedAction === 'next' || normalizedAction === 'prev';
  const sinceSkip = lastSkipAt > 0 ? Math.max(0, nowMs - lastSkipAt) : Number.POSITIVE_INFINITY;
  const inSkipWindow = isSkipAction || sinceSkip <= SKIP_GUARD_WINDOW_MS;
  const inDropoutWindow = isSkipAction || sinceSkip <= SKIP_DROPOUT_WINDOW_MS;

  // Rule 1: Ignore brief empty/closed SMTC dropout mid-skip while player transitions.
  if (hasCurrent && (!incomingHasSession || !incomingTitle) && inDropoutWindow) {
    return {
      suppress: true,
      reason: 'skip-dropout',
      repollDelayMs: SKIP_REPOLL_DELAY_MS,
    };
  }

  if (!hasCurrent || !incomingHasSession) {
    return { suppress: false, reason: 'no-guard', repollDelayMs: 0 };
  }

  const titleChanged =
    incomingTitle !== String(currentState.title || '').trim() ||
    incomingArtist !== String(currentState.artist || '').trim();
  const currentPlaying = Boolean(currentState.isPlaying);
  const currentSource = String(currentState.sourceApp || '');
  const sameSource =
    !currentSource || !incomingSource || incomingSource === currentSource;

  // Rule 2: Ignore paused hijack from a different sourceApp during the skip window.
  if (
    inSkipWindow &&
    lastSkipSourceApp &&
    incomingSource &&
    incomingSource !== lastSkipSourceApp &&
    !incomingPlaying
  ) {
    return {
      suppress: true,
      reason: 'foreign-paused-source',
      repollDelayMs: SKIP_REPOLL_DELAY_MS,
    };
  }

  // Rule 2.5: Ignore transient SMTC Changing state unconditionally (internal & external skips)
  // so it always triggers a quick follow-up repoll instead of being treated as a passive pause.
  if (hasCurrent && incomingHasSession && !incomingPlaying && incomingPlaybackStatus === 'Changing') {
    return {
      suppress: true,
      reason: 'smtc-changing',
      repollDelayMs: SKIP_REPOLL_DELAY_MS,
    };
  }

  // Rule 3: Ignore paused different-track flash (e.g. background paused browser tab)
  // while still allowing legitimate Next/Prev skips initiated from an already-paused session.
  if (titleChanged && !incomingPlaying) {
    const isPausedSessionSkip =
      !currentPlaying &&
      !lastSkipFromPlaying &&
      sameSource &&
      (!isBrowserSource || inSkipWindow);

    if (!isPausedSessionSkip) {
      if (normalizedAction === 'status') {
        return {
          suppress: true,
          reason: 'paused-background-swap',
          repollDelayMs: inSkipWindow ? SKIP_REPOLL_DELAY_MS : 0,
        };
      }
      if (isSkipAction && (lastSkipFromPlaying || isBrowserSource)) {
        return {
          suppress: true,
          reason: 'skip-paused-swap',
          repollDelayMs: SKIP_REPOLL_DELAY_MS,
        };
      }
    }
  }

  // Rule 4: Ignore early pause flicker on the same track mid-skip from playing.
  if (
    hasCurrent &&
    incomingHasSession &&
    !titleChanged &&
    !incomingPlaying &&
    lastSkipFromPlaying &&
    inSkipWindow &&
    sinceSkip <= 900
  ) {
    return {
      suppress: true,
      reason: 'skip-transient-pause',
      repollDelayMs: SKIP_REPOLL_DELAY_MS,
    };
  }

  // Rule 5: Prevent stale status polls from bouncing back to the track we just skipped away from.
  if (
    normalizedAction === 'status' &&
    hasCurrent &&
    incomingHasSession &&
    lastSkipTransitionedAt > 0 &&
    Math.max(0, nowMs - lastSkipTransitionedAt) <= SKIP_BOUNCEBACK_WINDOW_MS &&
    lastSkipPrevTitle
  ) {
    const normIncomingTitle = normalizePolicyPart(incomingTitle);
    const normCurrentTitle = normalizePolicyPart(currentState.title);
    const normPrevTitle = normalizePolicyPart(lastSkipPrevTitle);
    const normIncomingArtist = normalizePolicyPart(incomingArtist);
    const normPrevArtist = normalizePolicyPart(lastSkipPrevArtist);
    const matchesPrevTrack =
      normIncomingTitle &&
      normIncomingTitle === normPrevTitle &&
      normIncomingTitle !== normCurrentTitle &&
      (!normPrevArtist || !normIncomingArtist || normIncomingArtist === normPrevArtist);
    if (matchesPrevTrack) {
      return {
        suppress: true,
        reason: 'skip-bounceback',
        repollDelayMs: SKIP_REPOLL_DELAY_MS,
      };
    }
  }

  return { suppress: false, reason: 'accept', repollDelayMs: 0 };
}

module.exports = {
  SKIP_GUARD_WINDOW_MS,
  SKIP_DROPOUT_WINDOW_MS,
  SKIP_REPOLL_DELAY_MS,
  SKIP_BOUNCEBACK_WINDOW_MS,
  shouldSuppressTransientMediaSwap,
};
