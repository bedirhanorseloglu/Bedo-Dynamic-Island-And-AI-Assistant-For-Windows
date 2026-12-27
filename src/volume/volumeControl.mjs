export const DEFAULT_FALLBACK_VOLUME = 30;
export const VOLUME_KEY_STEP = 5;
export const VOLUME_KEY_FINE_STEP = 2;

/**
 * Clamps a numeric volume value to an integer in [0, 100].
 * Non-finite inputs normalize to 0.
 */
export function clampVolumePercent(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

/**
 * Maps a pointer X coordinate relative to a slider track rect to an integer percentage [0, 100].
 */
export function resolveVolumePercentFromPointer({ clientX, rectLeft, rectWidth } = {}) {
  const width = Number(rectWidth);
  if (!Number.isFinite(width) || width <= 0) return 0;
  const ratio = (Number(clientX) - Number(rectLeft)) / width;
  if (!Number.isFinite(ratio)) return 0;
  return clampVolumePercent(ratio * 100);
}

/**
 * Chooses the speaker glyph level for the current volume and mute state.
 */
export function resolveVolumeIconLevel({ volumePercent = 0, isMuted = false } = {}) {
  const pct = clampVolumePercent(volumePercent);
  if (Boolean(isMuted) || pct <= 0) return 'muted';
  if (pct < 50) return 'low';
  return 'high';
}

/**
 * Computes the next mute/volume state when clicking the speaker icon or pressing mute.
 */
export function resolveMuteToggle({
  volumePercent = 0,
  isMuted = false,
  lastNonZeroVolume = 0,
  fallbackVolume = DEFAULT_FALLBACK_VOLUME,
} = {}) {
  const pct = clampVolumePercent(volumePercent);
  const remembered = clampVolumePercent(lastNonZeroVolume);
  const fallback = clampVolumePercent(fallbackVolume) || DEFAULT_FALLBACK_VOLUME;

  if (pct <= 0) {
    const restored = remembered > 0 ? remembered : fallback;
    return {
      nextMuted: false,
      nextVolume: restored,
      nextLastNonZeroVolume: restored,
      action: 'set-volume',
    };
  }

  if (Boolean(isMuted)) {
    return {
      nextMuted: false,
      nextVolume: pct,
      nextLastNonZeroVolume: pct,
      action: 'unmute',
    };
  }

  return {
    nextMuted: true,
    nextVolume: pct,
    nextLastNonZeroVolume: pct,
    action: 'mute',
  };
}

/**
 * Resolves accessible keyboard interactions for the volume slider.
 */
export function resolveVolumeKeyboardStep({
  key,
  volumePercent = 0,
  isMuted = false,
  lastNonZeroVolume = 0,
  shiftKey = false,
} = {}) {
  const pct = clampVolumePercent(volumePercent);
  const muted = Boolean(isMuted);
  const step = shiftKey ? VOLUME_KEY_FINE_STEP : VOLUME_KEY_STEP;

  if (key === 'ArrowRight' || key === 'ArrowUp') {
    const base = pct <= 0 ? 0 : pct;
    const nextVolume = clampVolumePercent(base + step);
    return {
      handled: true,
      mode: 'volume',
      nextVolume,
      nextMuted: nextVolume <= 0,
    };
  }

  if (key === 'ArrowLeft' || key === 'ArrowDown') {
    const nextVolume = clampVolumePercent(pct - step);
    return {
      handled: true,
      mode: 'volume',
      nextVolume,
      nextMuted: nextVolume <= 0,
    };
  }

  if (key === 'Home') {
    return {
      handled: true,
      mode: 'volume',
      nextVolume: 0,
      nextMuted: true,
    };
  }

  if (key === 'End') {
    return {
      handled: true,
      mode: 'volume',
      nextVolume: 100,
      nextMuted: false,
    };
  }

  if (key === 'm' || key === 'M' || key === ' ' || key === 'Enter') {
    return {
      handled: true,
      mode: 'toggle-mute',
      ...resolveMuteToggle({
        volumePercent: pct,
        isMuted: muted,
        lastNonZeroVolume,
      }),
    };
  }

  return { handled: false };
}

/**
 * Leading + trailing edge coalesced commit scheduler for high-frequency pointer scrubbing.
 * Keeps UI at 0ms while rate-limiting IPC writes and deduplicating consecutive identical values.
 */
export function createVolumeCommitScheduler({
  commit,
  intervalMs = 28,
  now = () => Date.now(),
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) {
  const safeInterval = Math.max(0, Number(intervalMs) || 0);
  let lastCommitAt = -Infinity;
  let lastCommittedValue = null;
  let pendingValue = null;
  let timerId = null;

  const stopTimer = () => {
    if (timerId !== null) {
      clearTimer(timerId);
      timerId = null;
    }
  };

  const emit = (value) => {
    const clamped = clampVolumePercent(value);
    pendingValue = null;
    if (clamped === lastCommittedValue) return;
    lastCommittedValue = clamped;
    lastCommitAt = now();
    commit?.(clamped);
  };

  const schedule = (value) => {
    const clamped = clampVolumePercent(value);
    const elapsed = now() - lastCommitAt;

    if (elapsed >= safeInterval && timerId === null) {
      emit(clamped);
      return;
    }

    if (clamped === lastCommittedValue && timerId === null) {
      return;
    }

    pendingValue = clamped;
    if (timerId !== null) return;

    const waitMs = Math.max(0, safeInterval - elapsed);
    timerId = setTimer(() => {
      timerId = null;
      if (pendingValue !== null) {
        emit(pendingValue);
      }
    }, waitMs);
  };

  const flush = () => {
    stopTimer();
    if (pendingValue !== null) {
      emit(pendingValue);
    }
  };

  const cancel = () => {
    stopTimer();
    pendingValue = null;
  };

  return {
    schedule,
    flush,
    cancel,
  };
}
