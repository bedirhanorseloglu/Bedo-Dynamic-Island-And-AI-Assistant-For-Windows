import { trackerSummary } from './urlParser.mjs';

export const PEEK_MIN_WIDTH = 172;
export const PEEK_MAX_WIDTH = 440;
export const PEEK_MIN_HEIGHT = 54;
export const PEEK_MAX_HEIGHT = 58;

const NUMERIC_KINDS = new Set(['currency', 'gold', 'unit', 'math']);

const PREFIX_SYMBOL_RE = /^([$€£¥₺])\s*(.+)$/;
const SUFFIX_UNIT_RE = /^(.+?)\s*(TL|TRY|USD|EUR|GBP|CHF|JPY|CAD|AUD|RUB|SAR|AED|CNY|NOK|SEK|DKK|°C|°F|K|mm|cm|m|km|in|ft|yd|mi|g|kg|lbs|oz|sa|dk|sn|h|s)$/i;

function clampNumber(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function isTurkishLang(lang) {
  const raw = String(lang || 'tr').trim().toLowerCase();
  return (
    !raw ||
    raw.startsWith('tr') ||
    raw.startsWith('tü') ||
    raw.startsWith('tu') ||
    raw.includes('türk') ||
    raw.includes('turk')
  );
}

export function isIconOnlyAction(action, totalActions) {
  if (totalActions !== 1) return false;
  return action?.id === 'copy' || action?.id === 'copy-url';
}

function splitNumberDecimal(numStr, isTr) {
  const text = String(numStr || '').trim();
  if (!text) return { head: '', decimal: '' };

  if (isTr) {
    const trDec = text.match(/^([+-]?[\d.]+)(,\d+)$/);
    if (trDec) return { head: trDec[1], decimal: trDec[2] };
  } else {
    const enDec = text.match(/^([+-]?[\d,]+)(\.\d+)$/);
    if (enDec) return { head: enDec[1], decimal: enDec[2] };
  }

  // Fallback only when both separators exist: split at whichever comes last.
  if (text.includes('.') && text.includes(',')) {
    const lastDot = text.lastIndexOf('.');
    const lastComma = text.lastIndexOf(',');
    const splitAt = Math.max(lastDot, lastComma);
    if (splitAt > 0 && splitAt < text.length - 1) {
      return {
        head: text.slice(0, splitAt),
        decimal: text.slice(splitAt),
      };
    }
  }

  return { head: text, decimal: '' };
}

function parseSingleTitleSegment(rawPart, isTr) {
  let rest = String(rawPart || '').trim();
  if (!rest) {
    return { prefix: '', head: '', decimal: '', tail: '' };
  }

  let prefix = '';
  const prefixMatch = rest.match(PREFIX_SYMBOL_RE);
  if (prefixMatch) {
    prefix = prefixMatch[1];
    rest = prefixMatch[2].trim();
  }

  let tail = '';
  const suffixMatch = rest.match(SUFFIX_UNIT_RE);
  if (suffixMatch) {
    const candidateNum = suffixMatch[1].trim();
    if (/^[+-]?[\d.,]+$/.test(candidateNum)) {
      rest = candidateNum;
      tail = suffixMatch[2];
    }
  }

  const { head, decimal } = splitNumberDecimal(rest, isTr);
  return { prefix, head, decimal, tail };
}

export function parseTitleSegments(rawTitle, kind, isTr = true) {
  const text = String(rawTitle || '').trim();
  if (!text || !NUMERIC_KINDS.has(String(kind || ''))) {
    return [{ prefix: '', head: text, decimal: '', tail: '' }];
  }

  const parts = text.split(/\s*·\s*/).filter(Boolean);
  if (parts.length === 0) {
    return [{ prefix: '', head: text, decimal: '', tail: '' }];
  }

  return parts.map((part) => parseSingleTitleSegment(part, isTr));
}

/**
 * Keeps only the single most useful detail per card — no clutter, no ellipsis.
 */
export function buildMinimalSubtitle(data, isTr = true) {
  const kind = String(data?.kind || '');
  const sub = String(data?.subtitle || '').trim();
  const badge = String(data?.badge || '').trim();

  if (kind === 'color') {
    const contrast = badge.split('·')[0]?.trim() || '';
    const rgb = String(data?.accentRgb || '').trim();
    if (rgb && contrast) return `${rgb} · ${contrast}`;
    if (rgb) return rgb;
    return contrast;
  }

  if (kind === 'currency' || kind === 'gold' || kind === 'unit') {
    const source = sub.split('·')[0]?.split('=')[0]?.trim() || sub;
    if (data.meta?.stale) return source + (isTr ? ' · Eski veri' : ' · Cached');
    return data.meta?.quoteLabel ? source + ' · ' + data.meta.quoteLabel : source;
  }

  if (kind === 'math') {
    return sub.split('·')[0]?.trim() || sub;
  }

  if (kind === 'time') {
    return sub.split('→')[0]?.trim() || sub;
  }

  if (kind === 'duration') {
    return isTr ? 'Odak sayacı' : 'Focus timer';
  }

  if (kind === 'url') {
    return trackerSummary(data.meta?.removedCount ?? 0, isTr);
  }

  return sub;
}

export function estimateTitleWidth(segments) {
  if (!Array.isArray(segments) || segments.length === 0) return 0;
  const isMulti = segments.length > 1;
  let total = 0;

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i] || {};
    const prefix = String(seg.prefix || '');
    const head = String(seg.head || '');
    const decimal = String(seg.decimal || '');
    const tail = String(seg.tail || '');

    if (i > 0) {
      total += 15; // 1px divider with 7px on each side
    }

    if (isMulti) {
      total += prefix ? 8.5 : 0;
      total += head.length * 9.2;
      total += decimal.length * 7.0;
      total += tail ? 4 + tail.length * 6.8 : 0;
    } else {
      total += prefix ? 9.5 : 0;
      total += head.length * 9.8;
      total += decimal.length * 7.2;
      total += tail ? 4 + tail.length * 7.2 : 0;
    }
  }

  return total + 10; // optical breathing margin
}

export function computePeekDimensions(peekData, lang = 'tr') {
  if (!peekData || typeof peekData !== 'object') {
    return { width: 268, height: 56 };
  }

  const isTr = isTurkishLang(lang);
  const title = String(peekData.title || '');
  if (peekData.kind === 'url') {
    // Reserve space for the ring, gaps and a fixed-width copy button.
    return { width: clampNumber(154 + title.length * 8, 308, 376), height: 56 };
  }
  const segments = parseTitleSegments(title, peekData.kind, isTr);
  const subtitle = buildMinimalSubtitle(peekData, isTr);
  const actions = Array.isArray(peekData.actions) ? peekData.actions : [];
  const visibleActions = actions.slice(0, 3);

  const titleWidth = estimateTitleWidth(segments);
  const subWidth = subtitle ? subtitle.length * 6.6 + 4 : 0;
  const textWidth = Math.min(284, Math.max(54, Math.max(titleWidth, subWidth)));

  let actionsWidth = 0;
  if (visibleActions.length === 1 && isIconOnlyAction(visibleActions[0], 1)) {
    actionsWidth = 32;
  } else if (visibleActions.length > 1) {
    let sum = 6 + (visibleActions.length - 1) * 2 + 4;
    for (const action of visibleActions) {
      const label = String(
        isTr ? action?.labelTr || action?.labelEn || 'Copy' : action?.labelEn || action?.labelTr || 'Copy'
      );
      sum += Math.max(3, label.length) * 6.8 + 18;
    }
    actionsWidth = sum;
  } else if (visibleActions.length === 1) {
    const label = String(
      isTr
        ? visibleActions[0]?.labelTr || visibleActions[0]?.labelEn || 'Copy'
        : visibleActions[0]?.labelEn || visibleActions[0]?.labelTr || 'Copy'
    );
    actionsWidth = Math.max(4, label.length) * 6.6 + 34;
  }

  // Two 12px insets, a 36px symbol and 10px between each column.
  const chromeWidth = visibleActions.length > 0 ? 80 : 70;
  const minimum = ['currency', 'gold', 'unit'].includes(peekData.kind) ? 232 : PEEK_MIN_WIDTH;
  const width = clampNumber(chromeWidth + textWidth + actionsWidth, minimum, PEEK_MAX_WIDTH);
  const height = clampNumber(subtitle ? 56 : 54, PEEK_MIN_HEIGHT, PEEK_MAX_HEIGHT);

  return { width, height };
}
