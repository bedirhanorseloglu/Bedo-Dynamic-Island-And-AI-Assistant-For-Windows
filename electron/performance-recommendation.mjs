export function recommendProfile(info) {
  if (!(info?.totalMiB > 0) || !(info?.threads > 0)) return null;
  if (info.totalMiB <= 8192) return { id: 'saver', reason: 'memory' };
  if (info.threads <= 4) return { id: 'saver', reason: 'processor' };
  return { id: 'balanced', reason: 'balanced' };
}

export function initialRhythmLight(saved, readHardware) {
  if (typeof saved === 'boolean') return saved;
  try {
    return recommendProfile(readHardware())?.id === 'balanced';
  } catch {
    return false;
  }
}
