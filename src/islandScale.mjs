// Pure screen-aware Dynamic Island scale and idle width calculators.
// Uses logical display width (accounting for OS DPI scaling) combined with
// the user's Compact / Normal / Large preference and active resting slots.

const SIZE_MULTIPLIERS = {
  Compact: 0.92,
  Normal: 1.0,
  Large: 1.06,
};

function normalizeScreenWidth(screenWidth) {
  const num = Number(screenWidth);
  return Number.isFinite(num) && num > 0 ? num : 1920;
}

export function computeOptimalIslandScale({
  islandSize = 'Normal',
  screenWidth = 1920,
} = {}) {
  const sizeMul = SIZE_MULTIPLIERS[islandSize] ?? 1.0;
  const w = normalizeScreenWidth(screenWidth);

  let screenMul = 1.0;
  if (w <= 1280) {
    screenMul = 0.9;
  } else if (w <= 1440) {
    screenMul = 0.95;
  } else if (w <= 1920) {
    screenMul = 1.0;
  } else if (w <= 2560) {
    screenMul = 1.05;
  } else {
    screenMul = 1.1;
  }

  return Number(Math.max(0.84, Math.min(1.14, sizeMul * screenMul)).toFixed(3));
}

export function computeOptimalIdleWidth({
  screenWidth = 1920,
  roboEyesVisible = true,
  hasLeftRestingSlot = false,
  hasRightRestingSlot = false,
} = {}) {
  const w = normalizeScreenWidth(screenWidth);

  let screenOffset = 0;
  if (w <= 1366) {
    screenOffset = -6;
  } else if (w <= 1920) {
    screenOffset = 0;
  } else if (w <= 2560) {
    screenOffset = 8;
  } else {
    screenOffset = 14;
  }

  let width;
  if (hasLeftRestingSlot || hasRightRestingSlot) {
    width =
      104 +
      (hasLeftRestingSlot ? 44 : 0) +
      (hasRightRestingSlot ? 44 : 0) +
      screenOffset;
  } else if (!roboEyesVisible) {
    width = 84 + Math.round(screenOffset * 0.5);
  } else {
    width = 108 + screenOffset;
  }

  return Math.max(76, Math.round(width));
}
