function isRejectedPattern(trimmed) {
  // ISO / slash / dot dates: 2026-12-20, 20/12/2026, 20.12.2026
  if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(trimmed)) return true;
  if (/^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(trimmed)) return true;

  // Bare times: 14:30, 14:30:00
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(trimmed)) return true;

  // Versions: 1.0.13, v1.0.13, 2.1.0-alpha
  if (/^v?\d+\.\d+\.\d+([.-][a-z0-9.]+)?$/i.test(trimmed)) return true;

  // IPv4 addresses: 192.168.1.1
  if (/^(\d{1,3}\.){3}\d{1,3}(:\d+)?$/.test(trimmed)) return true;

  // Phone numbers: +90 555 123 45 67, 555-123-4567, (555) 123-4567, 0555-123-45-67
  if (/^\+[\d\s()-]{6,}$/.test(trimmed)) return true;
  if (/^\(\d{2,4}\)\s*\d{3}[\s-]\d{2,4}(?:[\s-]\d{2,4})?$/.test(trimmed)) return true;
  if (/^0?\d{3,4}-\d{3}-\d{2,4}(?:-\d{2})?$/.test(trimmed)) return true;

  return false;
}

function parseMathNumberToken(raw) {
  if (!raw || !/\d/.test(raw)) return null;
  if (raw.startsWith('.') || raw.endsWith('.') || raw.startsWith(',') || raw.endsWith(',')) {
    return null;
  }

  let normalized;
  const hasDot = raw.includes('.');
  const hasComma = raw.includes(',');

  if (hasDot && hasComma) {
    const lastDot = raw.lastIndexOf('.');
    const lastComma = raw.lastIndexOf(',');
    if (lastComma > lastDot) {
      // TR/EU format: 1.250,50 -> strip 3-digit dot groups, comma -> dot
      if (!/^\d{1,3}(\.\d{3})+,\d+$/.test(raw)) return null;
      normalized = raw.replace(/\./g, '').replace(',', '.');
    } else {
      // US format: 1,250.50 -> strip 3-digit comma groups
      if (!/^\d{1,3}(,\d{3})+\.\d+$/.test(raw)) return null;
      normalized = raw.replace(/,/g, '');
    }
  } else if (hasComma) {
    // Comma decimal separator: e.g. 12,5 or 18,5
    if ((raw.match(/,/g) || []).length !== 1) return null;
    normalized = raw.replace(',', '.');
  } else if (hasDot) {
    // Default: dot is decimal point (0.125 * 8 = 1)
    if ((raw.match(/\./g) || []).length !== 1) return null;
    normalized = raw;
  } else {
    normalized = raw;
  }

  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function tokenizeMath(expr) {
  const tokens = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (/\d/.test(ch)) {
      let end = i;
      while (end < expr.length && /[\d.,]/.test(expr[end])) {
        end += 1;
      }
      const rawNum = expr.slice(i, end);
      const value = parseMathNumberToken(rawNum);
      if (value === null) return null;
      tokens.push({ type: 'num', value });
      i = end;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '(' || ch === ')' || ch === '%') {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }

    if (ch === '*' || ch === '×') {
      tokens.push({ type: 'op', value: '*' });
      i += 1;
      continue;
    }

    if (ch === '/' || ch === '÷') {
      tokens.push({ type: 'op', value: '/' });
      i += 1;
      continue;
    }

    // Any unknown character (letters, $, :, etc.) invalidates pure math
    return null;
  }

  return tokens;
}

function isFactorStart(token) {
  if (!token) return false;
  if (token.type === 'num') return true;
  if (token.type === 'op' && (token.value === '(' || token.value === '+' || token.value === '-')) {
    return true;
  }
  return false;
}

function evaluateTokens(tokens) {
  let pos = 0;
  let binaryOpCount = 0;

  function peek() {
    return tokens[pos] || null;
  }

  function consume() {
    const t = tokens[pos] || null;
    pos += 1;
    return t;
  }

  function parseExpr() {
    let left = parseTerm();
    if (!left) return null;

    while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      if (!right) return null;
      if (left.isPercent) return null;

      binaryOpCount += 1;
      let nextVal;
      if (right.isPercent) {
        const delta = left.value * (right.value / 100);
        nextVal = op === '+' ? left.value + delta : left.value - delta;
      } else {
        nextVal = op === '+' ? left.value + right.value : left.value - right.value;
      }

      if (!Number.isFinite(nextVal)) return null;
      left = { value: nextVal, isPercent: false };
    }

    return left;
  }

  function parseTerm() {
    let left = parseFactor();
    if (!left) return null;

    while (peek() && peek().type === 'op') {
      const op = peek().value;
      if (op !== '*' && op !== '/' && op !== '%') break;

      // In parseFactor, postfix '%' was already consumed unless followed by a factor start.
      // Here '%' only remains when it IS binary modulo.
      consume();
      const right = parseFactor();
      if (!right) return null;
      if (left.isPercent) return null;

      binaryOpCount += 1;
      let nextVal;

      if (op === '%') {
        if (right.isPercent || right.value === 0) return null;
        nextVal = left.value % right.value;
      } else if (op === '*') {
        nextVal = right.isPercent
          ? left.value * (right.value / 100)
          : left.value * right.value;
      } else {
        const divisor = right.isPercent ? right.value / 100 : right.value;
        if (divisor === 0) return null;
        nextVal = left.value / divisor;
      }

      if (!Number.isFinite(nextVal)) return null;
      left = { value: nextVal, isPercent: false };
    }

    return left;
  }

  function parseFactor() {
    const token = peek();
    if (!token) return null;

    if (token.type === 'op' && (token.value === '+' || token.value === '-')) {
      const sign = consume().value === '-' ? -1 : 1;
      const inner = parseFactor();
      if (!inner) return null;
      return { value: sign * inner.value, isPercent: inner.isPercent };
    }

    let node = null;

    if (token.type === 'num') {
      consume();
      node = { value: token.value, isPercent: false };
    } else if (token.type === 'op' && token.value === '(') {
      consume();
      const inside = parseExpr();
      if (!inside) return null;
      const close = peek();
      if (!close || close.type !== 'op' || close.value !== ')') return null;
      consume();
      node = inside;
    } else {
      return null;
    }

    // Postfix '%' shorthand ONLY when NOT followed by another factor start (otherwise it's binary modulo)
    if (peek() && peek().type === 'op' && peek().value === '%') {
      const nextAfterPercent = tokens[pos + 1] || null;
      if (!isFactorStart(nextAfterPercent)) {
        if (node.isPercent) return null; // reject "18%%"
        consume();
        node = { value: node.value, isPercent: true };
      }
    }

    return node;
  }

  const root = parseExpr();
  if (!root || pos !== tokens.length) return null;
  if (root.isPercent) return null; // reject bare "18%" or "(18%)"
  if (binaryOpCount === 0) return null; // reject single numbers like "42" or "(42)"
  if (!Number.isFinite(root.value)) return null;

  return root.value;
}

function cleanFloat(num) {
  if (!Number.isFinite(num)) return num;
  if (Math.abs(num) < 1e-12) return 0;
  return Number(num.toPrecision(12));
}

function formatMathDisplay(num, lang) {
  const cleaned = cleanFloat(num);
  const locale = lang === 'en' ? 'en-US' : 'tr-TR';
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: 6,
  }).format(cleaned);
}

function formatExpressionSubtitle(expr) {
  const tokens = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (/\d/.test(ch)) {
      let end = i;
      while (end < expr.length && /[\d.,]/.test(expr[end])) {
        end += 1;
      }
      tokens.push({ type: 'num', value: expr.slice(i, end) });
      i = end;
      continue;
    }

    if (ch === '*' || ch === '×') {
      tokens.push({ type: 'op', value: '×' });
      i += 1;
      continue;
    }

    if (ch === '/' || ch === '÷') {
      tokens.push({ type: 'op', value: '÷' });
      i += 1;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '%' || ch === '(' || ch === ')') {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }

    return expr;
  }

  let out = '';
  for (let idx = 0; idx < tokens.length; idx += 1) {
    const token = tokens[idx];
    const prev = idx > 0 ? tokens[idx - 1] : null;
    const next = idx < tokens.length - 1 ? tokens[idx + 1] : null;

    if (token.type === 'op' && token.value === '(') {
      out += '(';
      continue;
    }

    if (token.type === 'op' && token.value === ')') {
      out += ')';
      continue;
    }

    if (token.type === 'op' && token.value === '%') {
      const nextStartsFactor =
        next &&
        (next.type === 'num' ||
          (next.type === 'op' && (next.value === '(' || next.value === '+' || next.value === '-')));
      out += nextStartsFactor ? ' % ' : '%';
      continue;
    }

    if (token.type === 'op' && (token.value === '+' || token.value === '-')) {
      const isUnary =
        !prev ||
        (prev.type === 'op' && prev.value !== ')');
      if (isUnary) {
        out += token.value;
      } else {
        out += ` ${token.value} `;
      }
      continue;
    }

    if (token.type === 'op' && (token.value === '×' || token.value === '÷')) {
      out += ` ${token.value} `;
      continue;
    }

    out += token.value;
  }

  return out.trim();
}

export function parseMathPeek(text, options = {}) {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 160) return null;

  if (isRejectedPattern(trimmed)) return null;

  const expr = trimmed.replace(/\s*=\s*$/, '').trim();
  if (!expr) return null;

  const tokens = tokenizeMath(expr);
  if (!tokens || tokens.length < 3) return null;

  const rawResult = evaluateTokens(tokens);
  if (rawResult === null || !Number.isFinite(rawResult)) return null;

  const result = cleanFloat(rawResult);
  const lang = options.lang === 'en' ? 'en' : 'tr';
  const title = formatMathDisplay(result, lang);
  const subtitle = formatExpressionSubtitle(expr);

  return {
    id: `peek_math_${result}`,
    kind: 'math',
    sourceText: trimmed,
    title,
    subtitle,
    actions: [
      {
        id: 'copy',
        labelTr: 'Sonucu Kopyala',
        labelEn: 'Copy Result',
        value: String(result),
      },
    ],
    meta: {
      expression: expr,
      result,
    },
  };
}
