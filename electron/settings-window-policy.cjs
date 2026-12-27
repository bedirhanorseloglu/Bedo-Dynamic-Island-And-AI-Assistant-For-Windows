'use strict';

/**
 * Pure policy helpers for the Bedo Settings BrowserWindow.
 * Keeps window creation flicker-free on Windows transparent/frameless surfaces.
 */

const DEFAULT_REVEAL_FALLBACK_MS = 450;

/**
 * Builds flicker-safe BrowserWindow options for the Settings window.
 * - `show: false` + `paintWhenInitiallyHidden: true` avoids initial blank/transparent flash.
 * - `hasShadow: false` avoids Windows DWM shadow-border flickering on transparent frameless windows.
 */
function buildSettingsWindowOptions({
  width,
  height,
  x,
  y,
  minWidth,
  minHeight,
  icon,
  preloadPath,
  devTools = false,
}) {
  return {
    width,
    height,
    x,
    y,
    minWidth,
    minHeight,
    show: false,
    paintWhenInitiallyHidden: true,
    frame: false,
    transparent: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    icon,
    title: 'Bedo',
    minimizable: true,
    skipTaskbar: false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: true,
      devTools: Boolean(devTools),
    },
  };
}

/**
 * Reveals the Settings window exactly once on `ready-to-show` (with a safe
 * fallback timeout so the window never remains hidden if the event is delayed).
 */
function attachSettingsWindowReveal(
  win,
  {
    fallbackDelayMs = DEFAULT_REVEAL_FALLBACK_MS,
    setTimeoutFn = setTimeout,
    clearTimeoutFn = clearTimeout,
  } = {}
) {
  if (!win) return { reveal: () => {}, dispose: () => {} };

  let revealed = false;
  let fallbackTimer = null;

  const clearTimer = () => {
    if (fallbackTimer !== null) {
      clearTimeoutFn(fallbackTimer);
      fallbackTimer = null;
    }
  };

  const reveal = () => {
    if (revealed) return false;
    revealed = true;
    clearTimer();
    if (typeof win.isDestroyed === 'function' && win.isDestroyed()) return false;
    try {
      if (typeof win.show === 'function') win.show();
      if (typeof win.focus === 'function') win.focus();
      return true;
    } catch {
      return false;
    }
  };

  if (typeof win.once === 'function') {
    win.once('ready-to-show', reveal);
    win.once('closed', clearTimer);
  }

  if (fallbackDelayMs > 0) {
    fallbackTimer = setTimeoutFn(reveal, fallbackDelayMs);
  }

  return {
    reveal,
    dispose: clearTimer,
  };
}

module.exports = {
  DEFAULT_REVEAL_FALLBACK_MS,
  buildSettingsWindowOptions,
  attachSettingsWindowReveal,
};
