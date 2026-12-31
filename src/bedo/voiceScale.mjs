export function voiceScale(level, speaking, reduced) {
  if (reduced) return 0.75;
  if (speaking) return 1.2;
  const amplitude = Number.isFinite(level) ? Math.max(0, Math.min(level, 1)) : 0;
  return 0.55 + Math.sqrt(amplitude) * 0.95;
}

export function conversationLevel(level, moving) {
  if (!moving) return .35;
  if (!Number.isFinite(level) || level <= .06) return 0;
  return Math.sqrt((Math.min(level, 1) - .06) / .94);
}
