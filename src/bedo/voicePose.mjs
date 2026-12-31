const voiceStates = new Set(['sleeping', 'initialising', 'listening', 'thinking', 'speaking', 'error']);

export function voicePose({ mode, active, micLive, micLevel, reducedMotion, reaction }) {
  const state = voiceStates.has(mode) ? mode : 'normal';
  const asleep = state === 'sleeping';
  const animated = Boolean(active && !reducedMotion && !reaction);
  const level = Number.isFinite(micLevel) ? Math.min(1, Math.max(0, micLevel)) : 0;
  const strength = animated && micLive && state === 'listening' && level > 0.06
    ? (level - 0.06) / 0.94 : 0;
  return { state, asleep, animated, strength };
}

export function shouldWakeFace(previous, next, animated) {
  return animated && next === 'listening' &&
    (previous === 'sleeping' || previous === 'initialising');
}
