export const FOCUS_RULER_MAX_MINUTES = 60;
export const FOCUS_RULER_MIN_MINUTES = 1;
export const FOCUS_PRESET_SNAPS = Object.freeze([5, 10, 15, 25, 30, 45, 60]);

/**
 * Classifies a ruler minute tick for visual hierarchy.
 * - major: every 10 minutes (0, 10, 20, ...)
 * - mid: every 5 minutes between majors (5, 15, 25, ...)
 * - minor: all other 1-minute ticks
 */
export function getRulerTickKind(minute) {
  if (minute % 10 === 0) return 'major';
  if (minute % 5 === 0) return 'mid';
  return 'minor';
}

/**
 * Converts a normalized horizontal pointer ratio [0, 1] into minutes [1, 60].
 * Applies gentle magnetic snapping near common focus presets.
 */
export function resolveRulerMinutesFromRatio(ratio, options = {}) {
  const {
    maxMinutes = FOCUS_RULER_MAX_MINUTES,
    minMinutes = FOCUS_RULER_MIN_MINUTES,
    snapPresets = FOCUS_PRESET_SNAPS,
    snapThreshold = 0.85,
    enableSnap = true,
  } = options;

  const safeRatio = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0;
  const rawMinutes = safeRatio * maxMinutes;

  let snapped = Math.round(rawMinutes);
  if (enableSnap && snapThreshold > 0 && Array.isArray(snapPresets)) {
    for (const preset of snapPresets) {
      if (Math.abs(rawMinutes - preset) <= snapThreshold) {
        snapped = preset;
        break;
      }
    }
  }

  return Math.max(minMinutes, Math.min(maxMinutes, snapped));
}

/**
 * Returns the number of leading characters in a formatted "MM:SS" string
 * that should be visually dimmed to emphasize active remaining time.
 */
export function getLeadingDimCount(timeStr) {
  if (typeof timeStr !== 'string') return 0;
  // "00:46" -> dim "00:" (3 chars)
  if (timeStr.startsWith('00:')) return 3;
  // "05:12" -> dim leading "0" (1 char)
  if (timeStr.length === 5 && timeStr.startsWith('0') && timeStr[2] === ':') return 1;
  return 0;
}

/**
 * Computes optical layout and state metrics for the Focus ruler and clock.
 */
export function computeFocusRulerMetrics(timerSeconds, focusMinutes, options = {}) {
  const maxMinutes = options.maxMinutes || FOCUS_RULER_MAX_MINUTES;
  const safeSeconds = Math.max(0, Number(timerSeconds) || 0);
  const safeFocusMinutes = Math.max(1, Number(focusMinutes) || 25);
  const remainingMinutesFloat = Math.max(0, Math.min(maxMinutes, safeSeconds / 60));
  const thumbPercent = (remainingMinutesFloat / maxMinutes) * 100;
  const selectedTick = Math.max(0, Math.min(maxMinutes, Math.round(remainingMinutesFloat)));
  const isFinalMinute = safeSeconds > 0 && safeSeconds < 60;
  const isCompleted = safeSeconds === 0;
  const totalTargetSeconds = safeFocusMinutes * 60;
  const isPausedWithProgress = safeSeconds > 0 && safeSeconds < totalTargetSeconds;

  return {
    remainingMinutesFloat,
    thumbPercent,
    selectedTick,
    isFinalMinute,
    isCompleted,
    isPausedWithProgress,
    isPresetTick: FOCUS_PRESET_SNAPS.includes(selectedTick),
  };
}
