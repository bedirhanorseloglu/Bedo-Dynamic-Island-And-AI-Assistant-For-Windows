// Match the panel max-height, its two borders and the list bottom inset.
export function readerHeight(shellHeight, headerHeight, rowChrome) {
  const available = Math.min(440, shellHeight - 58) - 2 - headerHeight - 9 - rowChrome;
  return Math.max(1, Math.min(6, Math.floor(available / 18))) * 18;
}

export function revealOffset(top, height, scrollTop, viewport) {
  if (top < scrollTop) return top - scrollTop;
  return Math.max(0, top + Math.min(height, viewport) - scrollTop - viewport);
}
