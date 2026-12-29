'use strict';

/**
 * Keeps a frameless overlay BrowserWindow reliably above browsers and apps on Windows
 * without causing DWM flicker on transparent/layered Chromium windows.
 *
 * Important Windows/Electron detail:
 * Repeatedly calling `setAlwaysOnTop(true, 'screen-saver')` when the window is
 * already topmost forces a Win32 style/DWM recomposition that can make a transparent
 * overlay briefly disappear and reappear when clicking other apps.
 *
 * Therefore:
 * - Normal events (`blur`, `app-context`, `show`, `restore`) default to
 *   `forceReassert: false` so they only call `setAlwaysOnTop` if `isAlwaysOnTop()`
 *   actually became `false`, and otherwise only call `moveTop()`.
 * - Rare DWM reset events (wake from sleep, unlock, display changes, exiting game
 *   mode) opt in to `forceReassert: true`.
 * - The lightweight periodic safety check only repairs the window if
 *   `isAlwaysOnTop()` was actually dropped.
 */

const DEFAULT_TOPMOST_LEVEL = 'screen-saver';
const DEFAULT_GUARD_INTERVAL_MS = 5000;
const DEFAULT_BURST_DELAYS_MS = Object.freeze([60]);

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

  const assertOnTop = ({
    forceReassert = false,
    revealIfHidden = false,
    moveTopWhenAlreadyTop = true,
  } = {}) => {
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
        win.moveTop?.();
        return true;
      }

      if (moveTopWhenAlreadyTop) {
        win.moveTop?.();
        return true;
      }

      return false;
    } catch {
      return false;
    }
  };

  const scheduleReassert = (
    delaysMs = DEFAULT_BURST_DELAYS_MS,
    {
      forceReassert = false,
      revealIfHidden = false,
      moveTopWhenAlreadyTop = true,
    } = {}
  ) => {
    clearBurstTimers();
    const list = Array.isArray(delaysMs) ? delaysMs : [delaysMs];
    for (const rawDelay of list) {
      const delay = Number(rawDelay);
      if (!Number.isFinite(delay) || delay < 0) continue;
      if (delay === 0) {
        assertOnTop({ forceReassert, revealIfHidden, moveTopWhenAlreadyTop });
        continue;
      }
      const timer = setTimeoutFn(() => {
        burstTimers = burstTimers.filter((item) => item !== timer);
        assertOnTop({ forceReassert, revealIfHidden, moveTopWhenAlreadyTop });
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
      assertOnTop({ forceReassert: false, moveTopWhenAlreadyTop: false });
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
