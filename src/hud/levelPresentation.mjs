export function normalizeLevel(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(100, Math.round(number))) : 0;
}

export function batteryReturnPose(from, mode, kind, ready) {
  if (from !== 'battery' || mode !== 'idle' || !ready) return null;
  if (kind === 'charging') return 'translateY(-1.5px) scale(1.05)';
  if (kind === 'low') return 'translateY(1px) rotate(-4deg)';
  return null;
}

export function levelPresentation({ type, value, muted }) {
  const brightness = type === 'brightness';
  const silent = !brightness && Boolean(muted);
  const percent = silent ? 0 : normalizeLevel(value);
  return {
    brightness,
    silent,
    percent,
    waves: brightness || !percent ? 0 : Math.ceil(percent * 3 / 100),
    angle: brightness ? percent * 0.72 : 0,
  };
}
