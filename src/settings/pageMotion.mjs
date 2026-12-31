// Keep long jumps between groups short enough to avoid sweeping over unrelated rows.
export function pageMotion(previousTop, nextTop) {
  if (!Number.isFinite(previousTop) || !Number.isFinite(nextTop)) return null;
  const delta = nextTop - previousTop;
  if (!delta) return null;
  return {
    highlight: Math.max(-74, Math.min(74, -delta)),
    content: Math.sign(delta) * 5,
  };
}
