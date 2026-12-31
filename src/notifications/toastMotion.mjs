// Only the direct return to Bedo should react, never a stack update or a
// later return from another activity. An explicit read has its own wink.
export function canGlanceAfterToast({
  visible, reducedMotion, mood, reaction, preview,
}) {
  return Boolean(visible) && !reducedMotion && !preview &&
    (mood === 'normal' || mood === 'surprised') &&
    (!reaction || reaction === 'notification');
}

export function shouldGlanceAfterToast(previousMode, mode, eligible) {
  return previousMode === 'notif-toast' && mode === 'idle' && eligible;
}

export function toastExitMotion(dismissed, reducedMotion) {
  if (reducedMotion || !dismissed) return { opacity: 0, transition: { duration: 0.1 } };
  return { opacity: 0, x: 46, scale: 0.97, transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] } };
}

export function toastSlotMotion(kind, reducedMotion) {
  if (reducedMotion || kind === 'arrive' || kind === 'dismiss-front') {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      transition: { duration: 0.1 },
    };
  }

  const fromBelow = kind === 'promote-up' || kind === 'cycle-next';
  return {
    initial: { opacity: 0, y: fromBelow ? 9 : -9 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
  };
}
