export function previewBounds(rect, viewportWidth, viewportHeight) {
  const width = Math.min(Math.max(rect.width, 260), Math.max(0, viewportWidth - 20));
  const above = rect.top - 16;
  const below = viewportHeight - rect.bottom - 16;
  const bottom = below >= 300 || below >= above;
  return {
    x: Math.max(10, Math.min(viewportWidth - width - 10, rect.left)),
    y: bottom ? rect.bottom + 6 : rect.top - 6,
    width,
    placement: bottom ? 'bottom' : 'top',
    maxHeight: Math.max(0, Math.min(300, bottom ? below : above)),
  };
}
