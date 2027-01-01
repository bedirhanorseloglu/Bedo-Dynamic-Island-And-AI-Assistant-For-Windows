'use strict';

function islandPosition({ bounds }, width) {
  return { x: bounds.x + Math.round((bounds.width - width) / 2), y: bounds.y };
}

function settingsLayout({ workArea: area }, previous) {
  const margin = Math.min(16, Math.floor(Math.min(area.width, area.height) / 20));
  const top = Math.min(48, Math.max(0, area.height - 540 - margin));
  const availableWidth = area.width - margin * 2;
  const availableHeight = area.height - top - margin;
  const minWidth = Math.min(940, availableWidth);
  const minHeight = Math.min(620, availableHeight);
  const width = Math.max(minWidth, Math.min(previous?.width ?? 1180, availableWidth));
  const height = Math.max(minHeight, Math.min(previous?.height ?? 780, availableHeight));
  const x = Math.max(area.x + margin, Math.min(previous?.x ?? area.x + Math.round((area.width - width) / 2),
    area.x + area.width - width - margin));
  const y = Math.max(area.y + top, Math.min(previous?.y ?? area.y + Math.round((area.height - height) / 2),
    area.y + area.height - height - margin));
  return { width, height, x, y, minWidth, minHeight };
}

function alignWindows(screen, island, settings, canvasWidth) {
  if (island && !island.isDestroyed()) {
    const { x, y } = islandPosition(screen.getPrimaryDisplay(), canvasWidth);
    const [oldX, oldY] = island.getPosition();
    if (oldX !== x || oldY !== y) island.setPosition(x, y, false);
  }
  if (!settings || settings.isDestroyed() || settings.isMinimized()) return;
  const old = settings.getBounds();
  const { minWidth, minHeight, ...next } = settingsLayout(screen.getDisplayMatching(old), old);
  settings.setMinimumSize(minWidth, minHeight);
  if (!settings.isMaximized() && Object.keys(next).some(key => old[key] !== next[key])) {
    settings.setBounds(next, false);
  }
}

module.exports = { islandPosition, settingsLayout, alignWindows };
