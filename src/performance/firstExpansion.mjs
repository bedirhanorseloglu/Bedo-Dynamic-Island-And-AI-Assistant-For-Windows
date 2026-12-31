// Give the resting island a paint before preparing the hidden home subtree.
// No forced timeout: on a busy device opening always takes priority.
export function scheduleFirstExpansion(host, prepare) {
  let idle;
  let frame = host.requestAnimationFrame(() => {
    frame = host.requestAnimationFrame(() => {
      idle = host.requestIdleCallback(prepare);
    });
  });
  return () => {
    host.cancelAnimationFrame(frame);
    if (idle !== undefined) host.cancelIdleCallback(idle);
  };
}
