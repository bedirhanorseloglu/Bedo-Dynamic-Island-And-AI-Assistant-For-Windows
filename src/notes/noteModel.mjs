export const DEFAULT_NOTE_ACCENT = '#fb7185';

/**
 * Splits a single stored note string into title (first line) and body (remaining lines).
 * Fully backward-compatible with legacy `note.text` strings.
 */
export function splitNoteContent(rawText = '') {
  const text = String(rawText ?? '');
  if (!text) return { title: '', body: '' };
  const newlineIndex = text.indexOf('\n');
  if (newlineIndex === -1) {
    return { title: text, body: '' };
  }
  return {
    title: text.slice(0, newlineIndex),
    body: text.slice(newlineIndex + 1),
  };
}

/**
 * Joins title and body back into a single `note.text` string.
 */
export function joinNoteContent(title = '', body = '') {
  const cleanTitle = String(title ?? '').replace(/\r?\n/g, ' ');
  const cleanBody = String(body ?? '');
  if (!cleanTitle && !cleanBody) return '';
  if (!cleanBody) return cleanTitle;
  return `${cleanTitle}\n${cleanBody}`;
}

/**
 * Returns a short display label for the active note pill.
 */
export function extractNotePreviewLabel(rawText = '', fallback = 'Note', maxLen = 16) {
  const { title, body } = splitNoteContent(rawText);
  const candidate = (title || body || '').trim().replace(/\s+/g, ' ');
  if (!candidate) return String(fallback || 'Note');
  if (candidate.length <= maxLen) return candidate;
  return `${candidate.slice(0, maxLen - 1).trimEnd()}…`;
}

/**
 * Counts words across the note text.
 */
export function countNoteWords(rawText = '') {
  const trimmed = String(rawText ?? '').trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

/**
 * Progressive disclosure check: show the Summarize capsule when there is enough
 * text to meaningfully condense.
 */
export function canShowSummarize(rawText = '') {
  const trimmed = String(rawText ?? '').trim();
  if (!trimmed) return false;
  const words = countNoteWords(trimmed);
  const lines = trimmed.split(/\n+/).map((l) => l.trim()).filter(Boolean).length;
  return words >= 8 || lines >= 3 || trimmed.length >= 48;
}

/**
 * Extracts up to `limit` clean bullet lines for the summary view.
 */
export function extractNoteSummaryLines(rawText = '', limit = 5) {
  const trimmed = String(rawText ?? '').trim();
  if (!trimmed) return [];
  return trimmed
    .split(/\n+/)
    .map((line) => line.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean)
    .slice(0, limit);
}

/**
 * Converts a 3- or 6-digit hex color to an rgba() CSS string.
 */
export function hexToRgba(hex, alpha = 1) {
  const raw = String(hex || DEFAULT_NOTE_ACCENT).trim().replace(/^#/, '');
  let normalized = raw;
  if (normalized.length === 3) {
    normalized = normalized
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return hexToRgba(DEFAULT_NOTE_ACCENT, alpha);
  }
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
