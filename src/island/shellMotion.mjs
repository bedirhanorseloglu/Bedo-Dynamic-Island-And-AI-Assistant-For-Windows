const compactModes = new Set(['music-bar', 'focus-bar', 'focus-bar-media', 'idle-live']);

export function shellMotion(from, to, reduced = false) {
  if (!from || from === to || reduced) return null;
  if (to === 'notif-toast') return 'toast-in';
  if (from === 'notif-toast' && to !== 'expanded') return 'toast-out';
  if (to === 'expanded') return from === 'idle' ? 'unfold' : 'open';
  if (from === 'expanded' && to === 'idle') return 'fold';
  if (compactModes.has(to)) return 'compact';
  if (compactModes.has(from) && to === 'idle') return 'return';
  return null;
}

export const SHELL_SETTLE_MS = 260;
