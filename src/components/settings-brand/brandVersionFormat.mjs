export function formatBrandVersion(appVersion, fallbackVersion = '1.0') {
  const raw = String(appVersion || fallbackVersion || '1.0').trim();
  if (!raw) return 'v1.0';
  const cleaned = raw.replace(/^v+/i, '');
  return cleaned ? `v${cleaned}` : 'v1.0';
}
