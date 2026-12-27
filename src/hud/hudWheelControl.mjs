export const HUD_WHEEL_CONFIG = {
  volume: { step: 4, fineStep: 2 },
  brightness: { step: 5, fineStep: 2 },
  notchThresholdPx: 36,
};

/**
 * Returns true if the given HUD overlay type supports mouse-wheel adjustment.
 */
export function isWheelAdjustableHudType(type) {
  return type === 'volume' || type === 'brightness';
}

/**
 * Resolves the next HUD value/mute state and remaining trackpad accumulator for a wheel event.
 */
export function resolveHudWheelStep({
  type,
  currentValue = 0,
  muted = false,
  deltaY = 0,
  deltaX = 0,
  shiftKey = false,
  accumulator = 0,
} = {}) {
  const numericCurrent = Math.round(Number(currentValue) || 0);
  if (!isWheelAdjustableHudType(type)) {
    return {
      changed: false,
      nextValue: numericCurrent,
      nextMuted: Boolean(muted),
      steps: 0,
      nextAccumulator: 0,
    };
  }

  const rawDelta = deltaY !== 0 ? deltaY : -deltaX;
  if (!rawDelta) {
    return {
      changed: false,
      nextValue: numericCurrent,
      nextMuted: Boolean(muted),
      steps: 0,
      nextAccumulator: Number(accumulator) || 0,
    };
  }

  const threshold = HUD_WHEEL_CONFIG.notchThresholdPx;
  let steps = 0;
  let nextAccumulator = 0;

  if (Math.abs(rawDelta) >= threshold) {
    steps = rawDelta < 0 ? 1 : -1;
    nextAccumulator = 0;
  } else {
    let prevAcc = Number(accumulator) || 0;
    if (prevAcc !== 0 && Math.sign(prevAcc) !== Math.sign(rawDelta)) {
      prevAcc = 0;
    }
    const sum = prevAcc + rawDelta;
    const rawNotches = Math.trunc(sum / threshold);
    steps = -rawNotches;
    nextAccumulator = sum - rawNotches * threshold;
  }

  const cfg = HUD_WHEEL_CONFIG[type];
  const stepSize = shiftKey ? cfg.fineStep : cfg.step;
  const startValue = type === 'volume' && muted && steps > 0 && numericCurrent <= 0 ? 0 : numericCurrent;
  const nextValue = Math.max(0, Math.min(100, startValue + steps * stepSize));
  const nextMuted = type === 'volume' ? nextValue <= 0 : false;
  const changed = steps !== 0 && (nextValue !== numericCurrent || nextMuted !== Boolean(muted));

  return {
    changed,
    nextValue,
    nextMuted,
    steps,
    nextAccumulator,
  };
}
