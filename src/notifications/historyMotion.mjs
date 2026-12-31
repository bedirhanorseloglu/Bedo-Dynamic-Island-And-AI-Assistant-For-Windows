const ease = [0.22, 1, 0.36, 1];

// Cap the stagger so large histories don't delay the next interaction.
export function historyCardMotion(index, reduced) {
  if (reduced) return { initial: false, layout: false, transition: { duration: 0 } };
  const order = Math.min(3, index);
  return {
    layout: 'position',
    initial: { opacity: 0, y: -5, scale: .99 },
    animate: { opacity: 1, y: 0, scale: 1 },
    transition: {
      duration: .22, delay: order * .03, ease,
      layout: { duration: .24, ease },
    },
    exit: 'removed',
    variants: {
      removed: clearing => ({
        opacity: 0,
        x: clearing ? 0 : 16,
        y: clearing ? -5 : 0,
        scale: clearing ? .965 : .99,
        pointerEvents: 'none',
        transition: { duration: .16, delay: clearing ? order * .027 : 0, ease },
      }),
    },
  };
}
