import {
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  normalizeTheme,
} from './themeState.mjs';
import './theme-transition.css';
import './light-shell-and-hud.css';
import './light-island-tabs.css';
import './light-settings.css';

const THEME_TRANSITION_MS = 240;
let transitionCleanupTimer = null;

export function readStoredTheme() {
  if (typeof window === 'undefined') return DEFAULT_THEME;
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return normalizeTheme(raw);
  } catch {
    return DEFAULT_THEME;
  }
}

export function persistStoredTheme(theme) {
  const normalized = normalizeTheme(theme);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, normalized);
    } catch {}
  }
  return normalized;
}

function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function applyThemeToDocument(theme, { persist = true, animate = false } = {}) {
  const normalized = normalizeTheme(theme);

  if (typeof document !== 'undefined' && document.documentElement) {
    const root = document.documentElement;
    const current = root.dataset.theme;

    if (current !== normalized) {
      const shouldAnimate = animate && Boolean(current) && !prefersReducedMotion();

      if (transitionCleanupTimer !== null) {
        clearTimeout(transitionCleanupTimer);
        transitionCleanupTimer = null;
      }

      if (shouldAnimate) {
        root.dataset.themeTransition = '1';
      } else {
        delete root.dataset.themeTransition;
      }

      root.dataset.theme = normalized;
      root.style.colorScheme = normalized;

      if (shouldAnimate) {
        transitionCleanupTimer = setTimeout(() => {
          transitionCleanupTimer = null;
          delete root.dataset.themeTransition;
        }, THEME_TRANSITION_MS);
      }
    }
  }

  if (persist) {
    persistStoredTheme(normalized);
  }
  return normalized;
}

export function initializeTheme() {
  const initial = readStoredTheme();
  applyThemeToDocument(initial, { persist: false, animate: false });
  return initial;
}
