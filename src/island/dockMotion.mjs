// Coordinates are local CSS pixels, independent of the island's display scale.
export function dockTransit(from, to, reduced = false) {
  if (!from || !to || reduced || from.width <= 0 || to.width <= 0) return null;
  const start = from.left + from.width / 2;
  const end = to.left + to.width / 2;
  const distance = Math.abs(end - start);
  if (distance < 1 && Math.abs(from.width - to.width) < 1) return null;
  const stretch = Math.min(14, distance * .12);
  const width = (from.width + to.width) / 2 + stretch;
  return {
    duration: Math.round(230 + Math.min(distance * .32, 80)),
    middle: { left: (start + end - width) / 2, width },
  };
}
