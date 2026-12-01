'use strict';

// Pure main-process pointer hit-testing & "Yield & Ceiling" intent policy for Bedo Dynamic Island.
// Prevents the collapsed island from blocking browser tabs on Windows while keeping top-edge
// (Fitts's Law) expansion instant and expanded/overlay interactions rock-solid.

const COLLAPSED_YIELD_MODES = new Set([
  'idle',
  'idle-live',
  'mini-progress',
  'music-bar',
  'focus-bar',
  'focus-bar-media',
]);

// Physical top-edge ceiling band (px from top of screen) that intentionally triggers expansion.
const CEILING_TRIGGER_MIN_Y = -4;
const CEILING_TRIGGER_MAX_Y = 3;

// Browser tab-strip band where a collapsed island yields (ghosts + click-through) instead of stealing clicks.
const TAB_STRIP_YIELD_MAX_Y = 38;

/**
 * Evaluates mouse pass-through, hover-expand intent, and ghost-yield state for the island window.
 *
 * @param {object} params
 * @param {number} params.relX Cursor X relative to island window left
 * @param {number} params.relY Cursor Y relative to island window top
 * @param {number} params.canvasWidth Full transparent window width
 * @param {object} params.shape Current logical shape ({ bodyWidth, height, earRadius, droplet })
 * @param {string} params.modeKey Current island mode key
 * @param {string} params.openMode User setting: 'On hover' | 'On click'
 * @param {boolean} params.isHoveringNotch Whether main process currently considers the notch engaged/hovered
 * @returns {{
 *   shouldIgnoreMouse: boolean,
 *   shouldExpand: boolean,
 *   shouldYield: boolean,
 *   nearNotch: boolean,
 *   inTopBand: boolean,
 * }}
 */
function evaluateIslandPointerState({
  relX,
  relY,
  canvasWidth,
  shape,
  modeKey,
  openMode = 'On hover',
  isHoveringNotch = false,
}) {
  const bodyWidth = Number(shape?.bodyWidth) || 136;
  const height = Number(shape?.height) || 22;
  const earRadius = Number(shape?.earRadius) || 0;
  const dropletExtra = (Number(shape?.droplet) || 0) > 0.05 ? 56 : 0;

  const activeTotalWidth = bodyWidth + earRadius * 2;
  const leftEdge = (canvasWidth - activeTotalWidth) / 2;
  const rightEdge = leftEdge + activeTotalWidth;

  const nearNotch =
    relY >= -20 &&
    relY <= height + 200 &&
    relX >= leftEdge - 200 &&
    relX <= rightEdge + dropletExtra + 200;
  const inTopBand = relY >= -20 && relY <= 220;

  const isCollapsedResting = COLLAPSED_YIELD_MODES.has(modeKey);

  // 1. Expanded or active interactive overlays (notif-toast, hud, battery, bedo-live):
  // Keep direct mouse capture with a comfortable margin so pointer interaction never flickers.
  if (!isCollapsedResting) {
    const padX = modeKey === 'expanded' ? 14 : 6;
    const padY = modeKey === 'expanded' ? 14 : 6;
    const insideActive =
      relY >= CEILING_TRIGGER_MIN_Y &&
      relY <= height + padY &&
      relX >= leftEdge - padX &&
      relX <= rightEdge + dropletExtra + padX;

    return {
      shouldIgnoreMouse: !insideActive,
      shouldExpand: insideActive,
      shouldYield: false,
      nearNotch,
      inTopBand,
    };
  }

  // 2. Collapsed resting modes in "On click" mode:
  // Preserve explicit click-to-open behavior, but strip the oversized invisible padding below the island
  // so tabs sticking out underneath remain directly clickable.
  if (openMode === 'On click') {
    const insideTight =
      relY >= CEILING_TRIGGER_MIN_Y &&
      relY <= height &&
      relX >= leftEdge - 2 &&
      relX <= rightEdge + dropletExtra + 2;

    return {
      shouldIgnoreMouse: !insideTight,
      shouldExpand: false,
      shouldYield: false,
      nearNotch,
      inTopBand,
    };
  }

  // 3. Collapsed resting modes in "On hover" mode -> "Yield & Ceiling" intent policy:
  const insideX = relX >= leftEdge - 4 && relX <= rightEdge + dropletExtra + 4;
  const inCeilingBand = insideX && relY >= CEILING_TRIGGER_MIN_Y && relY <= CEILING_TRIGGER_MAX_Y;

  // Handoff guard: if the user just triggered the ceiling and is moving downward into the opening
  // island before React's set-island-mode('expanded') round-trip completes, stay engaged without yielding.
  if (isHoveringNotch && insideX && relY >= CEILING_TRIGGER_MIN_Y && relY <= height + 14) {
    return {
      shouldIgnoreMouse: false,
      shouldExpand: true,
      shouldYield: false,
      nearNotch,
      inTopBand,
    };
  }

  if (inCeilingBand) {
    return {
      shouldIgnoreMouse: false,
      shouldExpand: true,
      shouldYield: false,
      nearNotch,
      inTopBand,
    };
  }

  const yieldBottom = Math.max(height + 8, TAB_STRIP_YIELD_MAX_Y);
  const inYieldZone = insideX && relY > CEILING_TRIGGER_MAX_Y && relY <= yieldBottom;

  if (inYieldZone) {
    return {
      shouldIgnoreMouse: true,
      shouldExpand: false,
      shouldYield: true,
      nearNotch,
      inTopBand,
    };
  }

  return {
    shouldIgnoreMouse: true,
    shouldExpand: false,
    shouldYield: false,
    nearNotch,
    inTopBand,
  };
}

module.exports = {
  COLLAPSED_YIELD_MODES,
  CEILING_TRIGGER_MIN_Y,
  CEILING_TRIGGER_MAX_Y,
  TAB_STRIP_YIELD_MAX_Y,
  evaluateIslandPointerState,
};
