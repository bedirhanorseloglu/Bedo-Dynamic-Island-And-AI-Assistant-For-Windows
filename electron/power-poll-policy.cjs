'use strict';

// Pure main-process power-friendly polling & cursor watcher cadence policy.
// Keeps AC (plugged-in) idle CPU wakeup rates calm so Turbo Boost cores can enter C-states.

const POLL_INTERVALS_MS = Object.freeze({
  mediaPlaying: 12000,
  mediaPausedSession: 30000,
  mediaIdle: 60000,
  agentHistory: 35000,
  clipboard: 6000,
});

/**
 * Returns calm, power-friendly background poll intervals regardless of AC/battery state
 * so plugging in the charger never ramps up background disk/PowerShell/clipboard wakeups.
 */
function resolveBackgroundPollIntervals({ hasMediaSession = false, isMediaPlaying = false } = {}) {
  const mediaDelayMs =
    hasMediaSession && isMediaPlaying
      ? POLL_INTERVALS_MS.mediaPlaying
      : hasMediaSession
      ? POLL_INTERVALS_MS.mediaPausedSession
      : POLL_INTERVALS_MS.mediaIdle;

  return {
    mediaDelayMs,
    agentHistoryDelayMs: POLL_INTERVALS_MS.agentHistory,
    clipboardDelayMs: POLL_INTERVALS_MS.clipboard,
  };
}

/**
 * Computes the next cursor hover poll interval (ms).
 * Tracks immediately at 16ms (~60Hz) when moving near the notch, and gently relaxes
 * when the cursor sits completely stationary so parked cursors don't spin at 62Hz all day.
 */
function computeCursorPollDelay({
  isHiddenOrLocked = false,
  gameModeActive = false,
  nearNotch = false,
  isHoveringNotch = false,
  isExpanded = false,
  inTopBand = false,
  stationaryTicks = 0,
} = {}) {
  if (isHiddenOrLocked || gameModeActive) {
    return 300;
  }

  const baseDelay =
    nearNotch || isHoveringNotch
      ? 16
      : isExpanded || inTopBand
      ? 28
      : 80;

  if (stationaryTicks >= 24) {
    // Cursor has not moved a single pixel for ~400ms+: relax gently while staying <64ms responsive
    return isHoveringNotch ? 48 : Math.max(baseDelay, 64);
  }

  return baseDelay;
}

/**
 * Fast pre-check key for clipboard PNG/image data without full RGBA bitmap resize when unchanged.
 */
function computeFastPngSignature(pngBuffer) {
  if (!Buffer.isBuffer(pngBuffer) || pngBuffer.length === 0) return '';
  const len = pngBuffer.length;
  const head = pngBuffer.subarray(0, Math.min(32, len)).toString('hex');
  const midOffset = Math.max(0, Math.floor(len / 2) - 16);
  const mid = pngBuffer.subarray(midOffset, Math.min(len, midOffset + 32)).toString('hex');
  const tail = pngBuffer.subarray(Math.max(0, len - 32), len).toString('hex');
  return `${len}:${head}:${mid}:${tail}`;
}

module.exports = {
  POLL_INTERVALS_MS,
  resolveBackgroundPollIntervals,
  computeCursorPollDelay,
  computeFastPngSignature,
};
