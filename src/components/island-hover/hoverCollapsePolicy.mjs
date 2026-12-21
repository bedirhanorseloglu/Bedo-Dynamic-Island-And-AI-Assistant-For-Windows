export const POST_REPLY_AUTO_PAUSE_DELAY_MS = 2500;
export const TURN_ACTIVITY_GRACE_MS = 4500;

/**
 * Returns true while Bedo (Live voice/text or Ask Robo text provider) is actively
 * processing, thinking, streaming, or speaking a response.
 *
 * @param {object} params
 * @param {boolean} [params.roboLoading=false]
 * @param {boolean} [params.roboStreaming=false]
 * @param {string} [params.jarvisState='INITIALISING']
 * @param {boolean} [params.paused=true]
 * @returns {boolean}
 */
export function isBedoTurnBusy({
  roboLoading = false,
  roboStreaming = false,
  jarvisState = 'INITIALISING',
  paused = true,
} = {}) {
  if (roboLoading || roboStreaming) {
    return true;
  }
  if (!paused && (jarvisState === 'THINKING' || jarvisState === 'SPEAKING')) {
    return true;
  }
  return false;
}

/**
 * Determines whether the Siri-style auto-sleep effect may pause Bedo Live when
 * the Island is collapsed/outside Bedo view. Never interrupts an active query,
 * tool gap, stream, or spoken reply.
 *
 * @param {object} params
 * @param {string} params.islandMode
 * @param {string} params.activeTab
 * @param {boolean} params.bedoRunning
 * @param {boolean} params.bedoPaused
 * @param {boolean} params.busy
 * @param {number} [params.lastWakeAtMs=0]
 * @param {number} [params.lastTurnActivityMs=0]
 * @param {number} [params.nowMs]
 * @returns {boolean}
 */
export function shouldAutoPauseBedo({
  islandMode,
  activeTab,
  bedoRunning = false,
  bedoPaused = true,
  busy = false,
  lastWakeAtMs = 0,
  lastTurnActivityMs = 0,
  nowMs = Date.now(),
} = {}) {
  if (!bedoRunning || bedoPaused || busy) {
    return false;
  }
  if (nowMs - lastWakeAtMs < 1500) {
    return false;
  }
  if (lastTurnActivityMs > 0 && nowMs - lastTurnActivityMs < TURN_ACTIVITY_GRACE_MS) {
    return false;
  }
  const inBedoView =
    islandMode === 'bedo-live' || (islandMode === 'expanded' && activeTab === 'robo');
  const isTransientToast =
    islandMode === 'notif-toast' ||
    islandMode === 'hud' ||
    islandMode === 'battery' ||
    islandMode === 'peek';
  return !inBedoView && !isTransientToast;
}

/**
 * Decides what should happen when the cursor leaves the Dynamic Island.
 * Collapses the Island normally on mouse-leave (respecting explicit suppression timers
 * and pending approvals) while Bedo finishes answering seamlessly in the background.
 *
 * @param {object} params
 * @param {boolean} [params.isHovered=false]
 * @param {boolean} [params.pendingApproval=false]
 * @param {number} [params.suppressUntilMs=0]
 * @param {number} [params.nowMs]
 * @returns {{ action: 'keep-open' | 'defer' | 'collapse', deferMs: number }}
 */
export function evaluateHoverCollapse({
  isHovered = false,
  pendingApproval = false,
  suppressUntilMs = 0,
  nowMs = Date.now(),
} = {}) {
  if (isHovered || pendingApproval) {
    return { action: 'keep-open', deferMs: 0 };
  }
  const remainingMs = (Number(suppressUntilMs) || 0) - nowMs;
  if (remainingMs > 0) {
    return { action: 'defer', deferMs: remainingMs + 30 };
  }
  return { action: 'collapse', deferMs: 0 };
}
