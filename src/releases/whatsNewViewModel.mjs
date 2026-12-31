export function pickLocalizedText(value, langCode = 'tr') {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return langCode === 'tr' ? value.tr || value.en || '' : value.en || value.tr || '';
}

export function pickLocalizedSteps(value, langCode = 'tr') {
  if (!value) return [];
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
    ? [value]
    : langCode === 'tr'
    ? value.tr || value.en || []
    : value.en || value.tr || [];
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((item) => String(item || '').trim()).filter(Boolean);
}

export function formatReleaseDate(isoDate, langCode = 'tr') {
  if (!isoDate || typeof isoDate !== 'string') return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month, day));
  if (Number.isNaN(date.getTime())) return isoDate;

  try {
    return new Intl.DateTimeFormat(langCode === 'tr' ? 'tr-TR' : 'en-US', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  } catch {
    return isoDate;
  }
}

export function resolveSelectedRelease(releases, selectedVersion) {
  if (!Array.isArray(releases) || releases.length === 0) return null;
  if (!selectedVersion) return releases[0];
  return releases.find((entry) => entry?.version === selectedVersion) || releases[0];
}

export function stepHighlightIndex(currentIndex, delta, totalCount) {
  if (!Number.isFinite(totalCount) || totalCount <= 0) return 0;
  const safeCurrent = Number.isFinite(currentIndex) ? currentIndex : 0;
  const next = safeCurrent + delta;
  if (next < 0) return 0;
  if (next >= totalCount) return totalCount - 1;
  return next;
}

export function formatStepNumber(index) {
  const n = Math.max(1, (Number.isFinite(index) ? index : 0) + 1);
  return String(n).padStart(2, '0');
}
