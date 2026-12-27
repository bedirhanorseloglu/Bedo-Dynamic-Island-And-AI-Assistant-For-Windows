'use strict';

/**
 * Keeps a frameless overlay BrowserWindow reliably above browsers and apps on Windows.
 *
 * Why this is needed:
 * On Windows, Electron's `win.isAlwaysOnTop()` can stay `true` even after a browser,
 * popup, fullscreen exit, Show Desktop (Win+D), display change, or wake-from-sleep
 * pushes the overlay behind other windows in the TOPMOST z-order band. Calling
 * `moveTop()` alone is not always sufficient. Re-issuing `setAlwaysOnTop(true, level)`
 * forces Win32 `SetWindowPos(..., HWND_TOPMOST, ..., SWP_NOACTIVATE)` without stealing
 * focus or flickering.
 */

const DEFAULT_TOPMOST_LEVEL = 'screen-saver';
const DEFAULT_GUARD_INTERVAL_MS = 2000;
const DEFAULT_BURST_DELAYS_MS = Object.freeze([60, 220]);

function createIslandTopmostGuard({
  getWindow,
  shouldKeepOnTop = () => true,
  level = DEFAULT_TOPMOST_LEVEL,
  intervalMs = DEFAULT_GUARD_INTERVAL_MS,
  setIntervalFn = setInterval,
  clearIntervalFn = clearInterval,
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
} = {}) {
  let intervalTimer = null;
  let burstTimers = [];

  const clearBurstTimers = () => {
    for (const timer of burstTimers) {
      try {
        clearTimeoutFn(timer);
      } catch {}
    }
    burstTimers = [];
  };

  const getLiveWindow = () => {
    const win = typeof getWindow === 'function' ? getWindow() : null;
    if (!win) return null;
    if (typeof win.isDestroyed === 'function' && win.isDestroyed()) return null;
    return win;
  };

  const assertOnTop = ({ forceReassert = true, revealIfHidden = false } = {}) => {
    const win = getLiveWindow();
    if (!win) return false;
    if (typeof shouldKeepOnTop === 'function' && !shouldKeepOnTop()) return false;

    try {
      if (revealIfHidden) {
        if (typeof win.isMinimized === 'function' && win.isMinimized()) {
          win.restore?.();
        }
        if (typeof win.isVisible === 'function' && !win.isVisible()) {
          win.showInactive?.();
        }
      } else if (typeof win.isVisible === 'function' && !win.isVisible()) {
        return false;
      }

      const alreadyTop = typeof win.isAlwaysOnTop === 'function' ? Boolean(win.isAlwaysOnTop()) : false;
      if (forceReassert || !alreadyTop) {
        win.setAlwaysOnTop?.(true, level);
      }
      win.moveTop?.();
      return true;
    } catch {
      return false;
    }
  };

  const scheduleReassert = (
    delaysMs = DEFAULT_BURST_DELAYS_MS,
    { revealIfHidden = false } = {}
  ) => {
    clearBurstTimers();
    const list = Array.isArray(delaysMs) ? delaysMs : [delaysMs];
    for (const rawDelay of list) {
      const delay = Number(rawDelay);
      if (!Number.isFinite(delay) || delay < 0) continue;
      if (delay === 0) {
        assertOnTop({ forceReassert: true, revealIfHidden });
        continue;
      }
      const timer = setTimeoutFn(() => {
        burstTimers = burstTimers.filter((item) => item !== timer);
        assertOnTop({ forceReassert: true, revealIfHidden });
      }, delay);
      if (timer && typeof timer.unref === 'function') {
        timer.unref();
      }
      burstTimers.push(timer);
    }
  };

  const start = () => {
    if (intervalTimer !== null) return false;
    if (!Number.isFinite(intervalMs) || intervalMs <= 0) return false;
    intervalTimer = setIntervalFn(() => {
      assertOnTop({ forceReassert: true });
    }, intervalMs);
    if (intervalTimer && typeof intervalTimer.unref === 'function') {
      intervalTimer.unref();
    }
    return true;
  };

  const stop = () => {
    clearBurstTimers();
    if (intervalTimer !== null) {
      try {
        clearIntervalFn(intervalTimer);
      } catch {}
      intervalTimer = null;
      return true;
    }
    return false;
  };

  const isRunning = () => intervalTimer !== null;

  const dispose = () => {
    stop();
  };

  return {
    assertOnTop,
    scheduleReassert,
    start,
    stop,
    isRunning,
    dispose,
  };
}

module.exports = {
  DEFAULT_TOPMOST_LEVEL,
  DEFAULT_GUARD_INTERVAL_MS,
  DEFAULT_BURST_DELAYS_MS,
  createIslandTopmostGuard,
};
