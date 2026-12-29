export const EXPANDED_IDLE_HIBERNATE_MS = 15000;

export const HIBERNATABLE_COLLAPSED_MODES = Object.freeze(
  new Set(['idle', 'idle-live', 'music-bar', 'mini-progress', 'focus-bar', 'focus-bar-media'])
);

/**
 * Returns true when the expanded island DOM subtree can safely unmount during
 * prolonged resting collapsed states to release GPU backing layers and React fiber memory.
 */
export function shouldHibernateExpandedLayer({
  islandMode = 'idle',
  hasActiveOverlay = false,
  hasActiveTimer = false,
  isHovered = false,
  notificationHistoryOpen = false,
  tourActive = false,
  showIslandWelcome = false,
} = {}) {
  if (!HIBERNATABLE_COLLAPSED_MODES.has(String(islandMode || ''))) return false;
  if (isHovered || hasActiveOverlay || hasActiveTimer) return false;
  if (notificationHistoryOpen || tourActive || showIslandWelcome) return false;
  return true;
}

/**
 * Guard for mounting collapsed island layers only when actively displayed.
 */
export function shouldMountCollapsedLayer(layerMode, currentIslandMode, extraCondition = false) {
  return currentIslandMode === layerMode || Boolean(extraCondition);
}
