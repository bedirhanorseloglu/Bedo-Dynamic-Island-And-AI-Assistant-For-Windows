export const DISMISSIBLE_RIGHT_CLICK_MODES = new Set(['notif-toast', 'hud', 'battery', 'peek']);

/**
 * Determines the direct 1-click right-click gesture on the island (no popup menu):
 * - Temporary alerts/HUDs -> 'dismiss'
 * - Already in thin mini-progress bar -> 'restore-from-mini'
 * - Active media / focus timer -> 'mini-progress' (thin progress line)
 * - Idle / plain expanded -> 'tuck' (auto-hide off top bezel; wakes on y<=1px dwell, Ctrl+Alt+H, or tray)
 *
 * @param {object} params
 * @param {string} params.islandMode
 * @param {boolean} [params.isMiniProgressBar=false]
 * @param {boolean} [params.hasActiveMediaOrLive=false]
 * @returns {'dismiss' | 'restore-from-mini' | 'mini-progress' | 'tuck'}
 */
export function resolveRightClickIntent({
  islandMode,
  isMiniProgressBar = false,
  hasActiveMediaOrLive = false,
} = {}) {
  if (DISMISSIBLE_RIGHT_CLICK_MODES.has(islandMode)) {
    return 'dismiss';
  }
  if (islandMode === 'mini-progress' || isMiniProgressBar) {
    return 'restore-from-mini';
  }
  if (hasActiveMediaOrLive) {
    return 'mini-progress';
  }
  return 'tuck';
}
