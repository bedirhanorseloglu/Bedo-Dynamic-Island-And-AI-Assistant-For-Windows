// Pure frame-budget & VSync-paced scheduling utilities for Bedo Dynamic Island.
// Designed to run without DOM/Electron dependencies so all edge cases are unit-testable.

export const DEFAULT_INTERACTIVE_FPS = 60;
export const DEFAULT_EQUALIZER_FPS = 30;
const VSYNC_LEAD_MS = 2.5;

/**
 * Computes the timer sleep duration before requesting the next VSync frame.
 * On high-refresh displays (e.g. 240Hz = 4.16ms VSync), scheduling via setTimeout
 * first avoids waking Chromium's gpu-process -> renderer BeginMainFrame IPC on
 * intermediate VSyncs while still painting cleanly on a VSync boundary.
 */
export function computeNextPacedDelayMs(targetFps = DEFAULT_INTERACTIVE_FPS, driftMs = 0) {
  const safeFps = Math.max(1, Math.min(120, Number(targetFps) || DEFAULT_INTERACTIVE_FPS));
  const intervalMs = 1000 / safeFps;
  const clampedDrift = Math.max(0, Math.min(intervalMs * 0.5, Number(driftMs) || 0));
  return Math.max(0, Math.floor(intervalMs - VSYNC_LEAD_MS - clampedDrift));
}

/**
 * Starts a VSync-aligned frame loop capped at `fps` without waking intermediate 240Hz VSyncs.
 * Returns a cleanup function that cancels both pending timers and animation frames.
 */
export function startFramePacedLoop({
  fps = DEFAULT_INTERACTIVE_FPS,
  onFrame,
  requestFrame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null,
  cancelFrame = typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : null,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  nowFn = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
} = {}) {
  if (typeof onFrame !== 'function' || typeof requestFrame !== 'function') {
    return () => {};
  }

  const safeFps = Math.max(1, Math.min(120, Number(fps) || DEFAULT_INTERACTIVE_FPS));
  const intervalMs = 1000 / safeFps;
  let disposed = false;
  let rafId = 0;
  let timerId = null;
  let lastPaintTime = 0;

  const scheduleNext = (now) => {
    if (disposed) return;
    const expectedNext = lastPaintTime ? lastPaintTime + intervalMs : now;
    const remainingMs = expectedNext - now;
    const sleepMs = Math.max(0, Math.floor(remainingMs - VSYNC_LEAD_MS));
    if (sleepMs <= 1) {
      rafId = requestFrame(handleFrame);
    } else {
      timerId = setTimer(() => {
        timerId = null;
        if (!disposed) {
          rafId = requestFrame(handleFrame);
        }
      }, sleepMs);
    }
  };

  const handleFrame = (rafTimestamp) => {
    rafId = 0;
    if (disposed) return;
    const now = Number.isFinite(rafTimestamp) ? rafTimestamp : nowFn();
    const elapsed = lastPaintTime ? now - lastPaintTime : intervalMs;
    if (lastPaintTime && elapsed < intervalMs * 0.82) {
      scheduleNext(now);
      return;
    }
    const dtScale = Math.min(2.5, Math.max(0.5, elapsed / intervalMs));
    lastPaintTime = now;
    onFrame({ now, elapsed, dtScale, intervalMs });
    scheduleNext(nowFn());
  };

  rafId = requestFrame(handleFrame);

  return () => {
    disposed = true;
    if (timerId !== null && typeof clearTimer === 'function') {
      clearTimer(timerId);
      timerId = null;
    }
    if (rafId && typeof cancelFrame === 'function') {
      cancelFrame(rafId);
      rafId = 0;
    }
  };
}

const EQ_BAR_SPECS = [
  { periodSec: 0.9, offsetSec: 0 },
  { periodSec: 0.75, offsetSec: 0.22 },
  { periodSec: 0.85, offsetSec: 0.1 },
  { periodSec: 0.8, offsetSec: 0.3 },
];

/**
 * Computes smooth organic [0.31 .. 1.0] scaleY values for the 4 music equalizer bars,
 * matching the exact periods and phase offsets of the original CSS `eqBar` keyframes.
 */
export function computeSoundwaveScales(timeMs = 0) {
  const sec = Math.max(0, Number(timeMs) || 0) / 1000;
  return EQ_BAR_SPECS.map(({ periodSec, offsetSec }) => {
    const t = (sec + offsetSec) / periodSec;
    const wave = 0.5 - 0.5 * Math.cos(t * Math.PI * 2); // 0 -> 1 -> 0 ease-in-out cosine
    const scale = 0.31 + wave * 0.69;
    return Number(scale.toFixed(3));
  });
}

/**
 * Resolves the active rendering budget state for the Dynamic Island shell.
 */
export function resolveFrameBudgetState({
  islandMode = 'idle',
  activeTab = 'home',
  documentVisible = true,
  isShellMorphing = false,
  hasActiveReaction = false,
  isMediaPlaying = false,
} = {}) {
  const visible = Boolean(documentVisible);
  const isRestingIdle = Boolean(
    visible &&
      islandMode === 'idle' &&
      !isShellMorphing &&
      !hasActiveReaction
  );

  const isExpandedVisible = Boolean(visible && islandMode === 'expanded');

  const shouldAnimateEqualizer = Boolean(
    visible &&
      isMediaPlaying &&
      islandMode === 'expanded' &&
      activeTab === 'music'
  );

  return {
    isRestingIdle,
    isExpandedVisible,
    shouldAnimateEqualizer,
  };
}
