const retryKey = 'bedo:last-missing-chunk';

export function recoverMissingChunk(error, host) {
  if (host.location.protocol !== 'file:') return false;
  const match = /^Failed to fetch dynamically imported module: (file:\/\/[^\n]+)$/.exec(error?.message);
  if (!match) return false;

  try {
    const assets = new URL('./assets/', host.location.href);
    const chunk = new URL(match[1]);
    if (!chunk.href.startsWith(assets.href) || !chunk.pathname.endsWith('.js')) return false;
    if (host.sessionStorage.getItem(retryKey) === chunk.href) return false;
    host.sessionStorage.setItem(retryKey, chunk.href);
    host.location.reload();
    return true;
  } catch {
    return false;
  }
}
