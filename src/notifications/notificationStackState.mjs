export const MAX_STACK_ITEMS = 5;
export const MAX_VISIBLE_STACK_CARDS = 3;
export const STACK_CARD_HEIGHT = 56;
export const STACK_CARD_GAP = 6;
export const STACK_FOOTER_HEIGHT = 26;
export const CASCADE_PACING_RATIO = 0.6;
export const MIN_CASCADE_STAY_MS = 2500;

/**
 * Advances the active stack when the front notification's timer expires.
 * Keeps trailing notifications alive with a brisker smart-paced stay duration.
 */
export function advanceNotificationStackOnTimeout(items, baseStayMs = 5000) {
  const list = Array.isArray(items) ? items : [];
  if (list.length <= 1) {
    return { nextItems: [], nextStayMs: 0, shouldClose: true };
  }

  const nextItems = list.slice(1);
  const safeBase = Math.max(3000, Number(baseStayMs) || 5000);
  const nextStayMs = Math.max(
    MIN_CASCADE_STAY_MS,
    Math.round(safeBase * CASCADE_PACING_RATIO)
  );

  return { nextItems, nextStayMs, shouldClose: false };
}

/**
 * Returns true when an open in-island popover or panel should prevent the
 * expanded notification curtain from covering or closing it.
 */
export function shouldSuppressExpandedNotifCurtain({
  notificationHistoryOpen = false,
  showMenu = false,
  showControlCenter = false,
  showMusicServicePicker = false,
} = {}) {
  return Boolean(
    notificationHistoryOpen ||
      showMenu ||
      showControlCenter ||
      showMusicServicePicker
  );
}

/**
 * Appends a notification to the active FIFO queue so the first notification to arrive stays in front.
 * Deduplicates by `id` in place while merging updated fields, and caps total stack length to `maxItems`.
 */
export function pushNotificationToStack(items, notification, maxItems = MAX_STACK_ITEMS) {
  const list = Array.isArray(items) ? items : [];
  if (!notification || typeof notification !== 'object') {
    return list.slice(0, maxItems);
  }

  const targetId = notification.id;
  if (targetId === undefined || targetId === null || targetId === '') {
    if (list.length >= maxItems) return list.slice(0, maxItems);
    return [...list, notification];
  }

  const existingIndex = list.findIndex((item) => item && item.id === targetId);
  if (existingIndex !== -1) {
    return list.map((item, idx) =>
      idx === existingIndex ? { ...item, ...notification } : item
    );
  }

  if (list.length >= maxItems) {
    return list.slice(0, maxItems);
  }
  return [...list, notification];
}

/**
 * Removes the notification matching `notifId` from the active stack.
 */
export function dismissNotificationFromStack(items, notifId) {
  const list = Array.isArray(items) ? items : [];
  if (notifId === undefined || notifId === null || notifId === '') {
    return list;
  }
  return list.filter((item) => item && item.id !== notifId);
}

/**
 * Rotates the stack forward (`direction >= 0`) or backward (`direction < 0`).
 */
export function cycleNotificationStack(items, direction = 1) {
  const list = Array.isArray(items) ? items : [];
  if (list.length <= 1) return list;

  if (direction >= 0) {
    const [first, ...rest] = list;
    return [...rest, first];
  }

  const last = list[list.length - 1];
  return [last, ...list.slice(0, -1)];
}

/**
 * Patches an asynchronously resolved app logo into matching stack items that lack a logo.
 * Returns the original array reference if nothing changed.
 */
export function patchNotificationStackLogo(items, notifId, dataUri) {
  const list = Array.isArray(items) ? items : [];
  if (!notifId || !dataUri) return list;

  let changed = false;
  const next = list.map((item) => {
    if (item && item.id === notifId && !item.logo) {
      changed = true;
      return { ...item, logo: dataUri };
    }
    return item;
  });

  return changed ? next : list;
}

/**
 * Computes geometry and dynamic Electron hit-test height for the collapsed notification depth stack.
 */
export function computeNotifStackLayout({
  count = 0,
  primaryWidth = 396,
  primaryHeight = 60,
  isExpandedStack = false,
  islandStyle = 'Attached',
} = {}) {
  const safeCount = Math.max(0, Number(count) || 0);
  const safePrimaryWidth = Math.max(0, Number(primaryWidth) || 0);
  const safePrimaryHeight = Math.max(0, Number(primaryHeight) || 0);
  const isFloating = islandStyle === 'Floating';
  const topOffset = isFloating ? 8 : 0;

  const visibleCount = Math.min(safeCount, MAX_VISIBLE_STACK_CARDS);
  const visibleTrailingCount = Math.max(0, visibleCount - 1);
  const overflowCount = Math.max(0, safeCount - MAX_VISIBLE_STACK_CARDS);

  let stackHeight = 0;
  let totalHitHeight = safePrimaryHeight + topOffset + 4;

  if (safeCount >= 2 && !isExpandedStack) {
    const peekHeight = visibleTrailingCount >= 2 ? 21 : 12;
    stackHeight = peekHeight;
    totalHitHeight = safePrimaryHeight + peekHeight + topOffset + 6;
  } else if (safeCount >= 2 && isExpandedStack) {
    const cardsHeight = 8 + visibleTrailingCount * (STACK_CARD_HEIGHT + STACK_CARD_GAP) - STACK_CARD_GAP;
    const footerHeight = overflowCount > 0 ? STACK_FOOTER_HEIGHT + 8 : 0;
    stackHeight = cardsHeight + footerHeight;
    totalHitHeight = Math.min(350, safePrimaryHeight + stackHeight + topOffset + 8);
  }

  return {
    count: safeCount,
    visibleCount,
    visibleTrailingCount,
    overflowCount,
    cardHeight: STACK_CARD_HEIGHT,
    cardGap: STACK_CARD_GAP,
    stackHeight,
    totalHitWidth: safePrimaryWidth,
    totalHitHeight,
  };
}
