export function menuPosition({width, height, right, center, selected, count}) {
  const row = 23;
  const inset = 5;
  const menuHeight = Math.min(height - 8, count * row + 2 * inset);
  const top = Math.min(height - menuHeight - 4, Math.max(4, center - inset - (selected + .5) * row));
  return {top, right: Math.max(4, width - right), maxHeight: menuHeight};
}
