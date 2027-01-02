// Pure geometry-driven dock shortcut capacity policy.
// Importable in both renderer and Node unit tests without DOM or Electron.

export const DOCK_LAYOUT_METRICS = Object.freeze({
  dockInnerWidth: 584, // 620px expanded shell - (18px * 2) horizontal padding
  dockGap: 15, // 7px * 2 .island-dock flex gap + 1px .dock-divider
  navTabCount: 9, // home, music, drop, robo, timer, sleep, notes, cal, perf
  navTabInactiveWidth: 30, // 14px icon + 7px * 2 padding + 1px * 2 border
  navTabActiveMaxWidth: 104, // 14px icon + 6px gap + 60px worst-case label + 11px * 2 padding + 1px * 2 border
  navTabGap: 2, // .dock-tabs flex gap
  navTabsSafetyMargin: 4, // subpixel font rendering buffer
  pillChromeWidth: 14, // 6px inset and 1px border on each side
  iconSlotWidth: 22,
  iconGap: 0, // hit targets meet, spacing is inside each button
  plusBtnWidth: 22,
});

export function computeDockTabsWorstCaseWidth(metrics = DOCK_LAYOUT_METRICS) {
  const m = { ...DOCK_LAYOUT_METRICS, ...metrics };
  const tabCount = Math.max(0, Math.floor(Number(m.navTabCount) || 0));
  if (tabCount <= 0) return 0;
  const inactiveCount = Math.max(0, tabCount - 1);
  return (
    inactiveCount * m.navTabInactiveWidth +
    m.navTabActiveMaxWidth +
    inactiveCount * m.navTabGap +
    m.navTabsSafetyMargin
  );
}

export function computeDockPillAvailableWidth({
  dockWidth,
  reservedTabsWidth,
  dockGap,
  metrics = DOCK_LAYOUT_METRICS,
} = {}) {
  const m = { ...DOCK_LAYOUT_METRICS, ...metrics };
  const resolvedDockWidth = Number.isFinite(dockWidth) && dockWidth > 0 ? dockWidth : m.dockInnerWidth;
  const resolvedReserved =
    Number.isFinite(reservedTabsWidth) && reservedTabsWidth >= 0
      ? reservedTabsWidth
      : computeDockTabsWorstCaseWidth(m);
  const resolvedGap = Number.isFinite(dockGap) && dockGap >= 0 ? dockGap : m.dockGap;
  return Math.max(0, Math.floor(resolvedDockWidth - resolvedReserved - resolvedGap));
}

export function computeDockPillWidth(
  shortcutCount,
  { includePlus = false, metrics = DOCK_LAYOUT_METRICS } = {}
) {
  const m = { ...DOCK_LAYOUT_METRICS, ...metrics };
  const count = Math.max(0, Math.floor(Number(shortcutCount) || 0));
  const totalItems = count + (includePlus ? 1 : 0);
  const itemsWidth = count * m.iconSlotWidth + (includePlus ? m.plusBtnWidth : 0);
  const gapsWidth = Math.max(0, totalItems - 1) * m.iconGap;
  return m.pillChromeWidth + itemsWidth + gapsWidth;
}

export function computeMaxDockShortcuts({
  availableWidth,
  metrics = DOCK_LAYOUT_METRICS,
} = {}) {
  const m = { ...DOCK_LAYOUT_METRICS, ...metrics };
  const width = Number.isFinite(availableWidth)
    ? availableWidth
    : computeDockPillAvailableWidth({ metrics: m });
  const slotPitch = m.iconSlotWidth + m.iconGap;
  if (slotPitch <= 0) return 1;
  return Math.max(1, Math.floor((width - m.pillChromeWidth + m.iconGap) / slotPitch));
}

export const MAX_DOCK_SHORTCUTS = computeMaxDockShortcuts();

// Reserve capacity at the minimum pitch, then share spare space between
// visible buttons. Replacing the plus with the last app keeps the same pitch.
export function dockSlotWidth(availableWidth, buttonCount) {
  const { iconSlotWidth, pillChromeWidth } = DOCK_LAYOUT_METRICS;
  if (!Number.isFinite(availableWidth) || buttonCount < 1) return iconSlotWidth;
  const pitch = Math.floor((availableWidth - pillChromeWidth) / buttonCount);
  return Math.max(iconSlotWidth, Math.min(26, pitch));
}

export function resolveDockShortcutsLayout({
  shortcuts = [],
  availableWidth,
  metrics = DOCK_LAYOUT_METRICS,
} = {}) {
  const m = { ...DOCK_LAYOUT_METRICS, ...metrics };
  const resolvedAvailableWidth = Number.isFinite(availableWidth)
    ? availableWidth
    : computeDockPillAvailableWidth({ metrics: m });
  const maxCapacity = computeMaxDockShortcuts({
    availableWidth: resolvedAvailableWidth,
    metrics: m,
  });
  const list = Array.isArray(shortcuts) ? shortcuts : [];
  const visibleShortcuts = list.slice(0, maxCapacity);
  const hiddenCount = Math.max(0, list.length - visibleShortcuts.length);
  const isFull = list.length >= maxCapacity;
  const showAddButton =
    !isFull &&
    computeDockPillWidth(visibleShortcuts.length, { includePlus: true, metrics: m }) <=
      resolvedAvailableWidth;
  const remainingSlots = Math.max(0, maxCapacity - list.length);

  return {
    visibleShortcuts,
    hiddenCount,
    maxCapacity,
    isFull,
    showAddButton,
    remainingSlots,
  };
}

export function clampDockShortcuts(apps, maxCapacity = MAX_DOCK_SHORTCUTS) {
  if (!Array.isArray(apps)) return [];
  const cap = Math.max(0, Math.floor(Number(maxCapacity) || 0));
  return apps.slice(0, cap);
}
