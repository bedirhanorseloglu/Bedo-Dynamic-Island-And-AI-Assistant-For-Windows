import { parseUrlPeek } from './urlParser.mjs';
import { parseColorPeek } from './colorParser.mjs';
import { parseTimeOrDurationPeek } from './timeParser.mjs';
import { parseCurrencyOrGoldPeek, convertCurrencyOrGold } from './fxParser.mjs';
import { parseUnitPeek } from './unitParser.mjs';
import { parseMathPeek } from './mathParser.mjs';

export const PEEK_MAX_TEXT_LENGTH = 300;
export const PEEK_MAX_URL_LENGTH = 1024;

export function evaluatePeek(rawText, options = {}) {
  if (typeof rawText !== 'string') return null;

  const normalized = rawText.replace(/[\u200b\u200e\u200f\ufeff]/g, '').replace(/\r\n/g, '\n');
  const trimmed = normalized.trim();
  if (!trimmed) return null;

  const nonEmptyLines = trimmed
    .split('\n')
    .filter((line) => line.trim().length > 0);
  if (nonEmptyLines.length > 3) return null;

  const isUrlCandidate = /^https?:\/\//i.test(trimmed);
  const maxLen = isUrlCandidate ? PEEK_MAX_URL_LENGTH : PEEK_MAX_TEXT_LENGTH;
  if (trimmed.length > maxLen) return null;

  const singleLine = nonEmptyLines.length === 1
    ? trimmed
    : nonEmptyLines.map((l) => l.trim()).join(' ');

  return (
    parseUrlPeek(singleLine, options) ||
    parseColorPeek(singleLine, options) ||
    parseTimeOrDurationPeek(singleLine, options) ||
    parseCurrencyOrGoldPeek(singleLine.replace(/([a-zçğıöşü₺$€£¥])[.,;!]$/i, '$1'), options) ||
    parseUnitPeek(singleLine, options) ||
    parseMathPeek(singleLine, options) ||
    null
  );
}

export {
  parseUrlPeek,
  parseColorPeek,
  parseTimeOrDurationPeek,
  parseCurrencyOrGoldPeek,
  convertCurrencyOrGold,
  parseUnitPeek,
  parseMathPeek,
};
