import { getLeadingDimCount } from './focusRuler.mjs';

// --- Geometry -------------------------------------------------------------
export const FOCUS_RING_RADIUS = 6.8;
export const FOCUS_RING_CIRCUMFERENCE = Number((2 * Math.PI * FOCUS_RING_RADIUS).toFixed(3));
export const FOCUS_SHELL_EAR_RADIUS = 8;
export const FOCUS_PILL_WIDTH_SOLO = 92;

// --- Unified Dual-Zone (Focus + Music share ONE calm island) --------------
export const DUAL_RESTING_WIDTH = 118;
export const DUAL_PEEK_MIN_WIDTH = 176;
export const DUAL_PEEK_MAX_WIDTH = 236;
export const MEDIA_PEEK_DURATION_MS = 3200;
export const FINAL_MINUTE_SECONDS = 60;

export const DEFAULT_MEDIA_ACCENT = Object.freeze({ rgb: '110, 142, 185', hex: '#6e8eb9' });

/**
 * Computes normalized ring geometry and urgency phase for the collapsed Focus pill.
 */
export function computeFocusRingProgress({
  timerSeconds,
  focusMinutes,
  radius = FOCUS_RING_RADIUS,
} = {}) {
  const safeRadius = Number.isFinite(Number(radius)) && Number(radius) > 0 ? Number(radius) : FOCUS_RING_RADIUS;
  const totalSeconds = Math.max(1, (Number(focusMinutes) || 25) * 60);
  const safeRemaining = Math.max(0, Number(timerSeconds) || 0);
  const remainingRatio = Math.max(0, Math.min(1, safeRemaining / totalSeconds));
  const circumference = Number((2 * Math.PI * safeRadius).toFixed(3));
  const strokeDashoffset = Number((circumference * (1 - remainingRatio)).toFixed(3));

  let phase = 'active';
  if (safeRemaining === 0) {
    phase = 'completed';
  } else if (safeRemaining < FINAL_MINUTE_SECONDS) {
    phase = 'final-minute';
  } else if (remainingRatio <= 0.25) {
    phase = 'final-quarter';
  }

  return {
    remainingRatio,
    circumference,
    strokeDashoffset,
    phase,
    isFinalMinute: phase === 'final-minute',
  };
}

/**
 * Splits a formatted "MM:SS" countdown string into styled optical segments.
 */
export function splitCountdownSegments(formattedTime = '00:00') {
  const str = typeof formattedTime === 'string' && formattedTime.length > 0 ? formattedTime : '00:00';
  const dimCount = getLeadingDimCount(str);
  return Array.from(str, (char, idx) => ({
    char,
    isColon: char === ':',
    isDim: idx < dimCount,
  }));
}

/**
 * Resolves the album accent used for the dual bar's subtle left-edge mist.
 */
export function resolveMediaAccent({ musicAccent, islandMusicColour = true } = {}) {
  if (islandMusicColour === false || !musicAccent?.rgb) {
    return DEFAULT_MEDIA_ACCENT;
  }
  return {
    rgb: musicAccent.rgb,
    hex: musicAccent.hex || DEFAULT_MEDIA_ACCENT.hex,
  };
}

/**
 * Suppresses track-change peeks during the final minute and on completion,
 * so the countdown stays completely undisturbed when it matters most.
 */
export function shouldSuppressMediaPeek(timerSeconds) {
  const safe = Number(timerSeconds);
  if (!Number.isFinite(safe)) return true;
  return safe < FINAL_MINUTE_SECONDS;
}

/**
 * Island width while briefly peeking a newly started track title next to the cover,
 * clamped so it stays balanced and never crowds neighbouring browser tabs.
 */
export function computeDualPeekWidth(title = '') {
  const trimmed = String(title ?? '').trim();
  const clampedLen = Math.max(4, Math.min(20, trimmed.length));
  const raw = Math.round(122 + clampedLen * 5.7);
  return Math.max(DUAL_PEEK_MIN_WIDTH, Math.min(DUAL_PEEK_MAX_WIDTH, raw));
}

/**
 * Resolves the full (CSS) island width for the Unified Dual-Zone bar.
 */
export function resolveDualBarWidth({ peeking = false, title = '' } = {}) {
  return peeking ? computeDualPeekWidth(title) : DUAL_RESTING_WIDTH;
}

/**
 * Converts a full CSS island width into the Electron hit-test body width (minus both ears).
 */
export function toShellBodyWidth(cssWidth, earRadius = FOCUS_SHELL_EAR_RADIUS) {
  const w = Number(cssWidth) || DUAL_RESTING_WIDTH;
  return Math.max(0, Math.round(w - earRadius * 2));
}
