// The header is centered 18px above the deck. Reveal a small capsule
// there without ever changing the text layout or scaling the glyphs.
const origin = 'inset(0px 48% calc(100% - 14px) 48% round 16px)';
const open = 'inset(-16px -10% calc(0% - 48px) -10% round 16px)';

export function curtainMotion(height, reduced) {
  if (reduced) {
    return {
      initial: { opacity: 0, height },
      animate: { opacity: 1, height },
      exit: { opacity: 0 },
      transition: { duration: 0.1, height: { duration: 0 } },
    };
  }
  return {
    initial: { opacity: 0, y: -25, clipPath: origin, height },
    animate: { opacity: 1, y: 0, clipPath: open, height },
    transition: {
      opacity: { duration: .09, delay: .04 },
      y: { duration: .36, ease: [.26, .75, .28, 1] },
      clipPath: { duration: .38, delay: .07, ease: [.34, .04, .18, 1] },
      height: { duration: .24, ease: [.22, 1, .36, 1] },
    },
    exit: {
      opacity: 0, y: -25, clipPath: origin,
      transition: {
        clipPath: { duration: .32, ease: [.42, 0, .42, 1] },
        y: { duration: .28, delay: .09, ease: [.5, 0, .5, 1] },
        opacity: { delay: .29, duration: .08 },
      },
    },
  };
}

export function startsNotificationStack(mode, toastCount, expandedCount) {
  return (mode === 'expanded' ? expandedCount : toastCount) === 0;
}
