// Pure Dynamic Island notification toast width calculator.
// Constants match `.layer-notif-toast`, `.notif-toast-avatar`, `.notif-kinetic-slot`,
// `.notif-front-controls`, and `.notif-dismiss-orb` geometry so titles/usernames are never clipped.

export const NOTIF_TOAST_MIN_WIDTH = 220;
export const NOTIF_TOAST_MAX_WIDTH = 540;

// Reserve the larger person/call avatar so changing notification types doesn't clip text.
export const NOTIF_TOAST_FIXED_CHROME_NO_DISMISS_PX = 16 + 42 + 11 + 16;
export const NOTIF_TOAST_FIXED_CHROME_PX = NOTIF_TOAST_FIXED_CHROME_NO_DISMISS_PX + 10 + 22;

// DirectWrite hinting / kerning / breathing room so exact-fit text never clips by a few pixels.
export const NOTIF_TOAST_SAFETY_BUFFER_PX = 16;

// `.notif-trailing-peek-pill` (up to 2 overlapping mini icons + "+N") + 6px flex gap.
export const NOTIF_TOAST_STACK_EXTRA_PX = 72;
// `.focus-complete-pill` + 6px flex gap.
export const NOTIF_TOAST_TRAILING_EXTRA_PX = 72;

export const NOTIF_TITLE_FONT_SIZE_PX = 14.5;
export const NOTIF_TITLE_FONT_WEIGHT = 600;
export const NOTIF_SUB_FONT_SIZE_PX = 12.5;
export const NOTIF_SUB_FONT_WEIGHT = 450;

export const DEFAULT_NOTIF_FONT_FAMILY =
  "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

const INVISIBLE_MARKS_RE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const EMOJI_LIKE_RE = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u;
const graphemeSegmenter =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

/**
 * Removes invisible BiDi/zero-width marks (common in WhatsApp phone numbers and names),
 * collapses whitespace runs to a single space, and trims edges.
 */
export function normalizeNotifMeasureText(value) {
  return String(value ?? '')
    .replace(INVISIBLE_MARKS_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Reads the active body font stack matching `.notif-kinetic-body`.
 */
export function resolveNotificationBodyFont(rootStyle) {
  if (!rootStyle || typeof rootStyle.getPropertyValue !== 'function') {
    return DEFAULT_NOTIF_FONT_FAMILY;
  }
  const bodyFont = String(rootStyle.getPropertyValue('--font-family-body') || '').trim();
  if (bodyFont) return bodyFont;
  const uiFont = String(rootStyle.getPropertyValue('--font-family-ui') || '').trim();
  if (uiFont) return uiFont;
  return DEFAULT_NOTIF_FONT_FAMILY;
}

function splitGraphemes(text) {
  if (graphemeSegmenter) {
    return Array.from(graphemeSegmenter.segment(text), ({ segment }) => segment);
  }
  return Array.from(text);
}

function estimateFallbackTextWidth(text, fontSizePx) {
  let width = 0;
  for (const ch of text) {
    if (ch === ' ') {
      width += fontSizePx * 0.28;
    } else if (/[A-ZÇĞİÖŞÜMW]/.test(ch)) {
      width += fontSizePx * 0.68;
    } else if (/[ilI.,!|:;']/.test(ch)) {
      width += fontSizePx * 0.34;
    } else {
      width += fontSizePx * 0.58;
    }
  }
  return width;
}

/**
 * Measures notification text width accounting for Apple emoji <img> glyphs (1.08em + 0.10em margin).
 */
export function measureNotificationTextWidth(
  text,
  {
    fontSizePx = NOTIF_TITLE_FONT_SIZE_PX,
    fontWeight = NOTIF_TITLE_FONT_WEIGHT,
    fontFamily = DEFAULT_NOTIF_FONT_FAMILY,
    measureText = null,
  } = {}
) {
  const normalized = normalizeNotifMeasureText(text);
  if (!normalized) return 0;

  const fontSpec = `${fontWeight} ${fontSizePx}px ${fontFamily}`;
  const minEmojiWidth = fontSizePx * 1.2;
  const canMeasure = typeof measureText === 'function';

  let totalWidth = 0;
  let textRun = '';

  const flushRun = () => {
    if (!textRun) return;
    if (canMeasure) {
      const measured = Number(measureText(textRun, fontSpec));
      totalWidth += Number.isFinite(measured) && measured > 0
        ? measured
        : estimateFallbackTextWidth(textRun, fontSizePx);
    } else {
      totalWidth += estimateFallbackTextWidth(textRun, fontSizePx);
    }
    textRun = '';
  };

  for (const segment of splitGraphemes(normalized)) {
    if (EMOJI_LIKE_RE.test(segment)) {
      flushRun();
      let measuredEmoji = 0;
      if (canMeasure) {
        const raw = Number(measureText(segment, fontSpec));
        if (Number.isFinite(raw) && raw > 0) measuredEmoji = raw;
      }
      totalWidth += Math.max(measuredEmoji, minEmojiWidth);
    } else {
      textRun += segment;
    }
  }

  flushRun();
  return totalWidth;
}

/**
 * Computes the collapsed notification toast width required to display the full sender/title
 * and subtitle alongside fixed avatar/control chrome.
 */
export function computeNotifToastWidth({
  preferredWidth = NOTIF_TOAST_MAX_WIDTH,
  title = '',
  subtitle = '',
  app = '',
  stackCount = 1,
  hasTrailingPill = false,
  hasDismiss = true,
  fontFamily = DEFAULT_NOTIF_FONT_FAMILY,
  measureText = null,
} = {}) {
  const normalizedTitle = normalizeNotifMeasureText(title);
  const normalizedApp = normalizeNotifMeasureText(app);
  const rawSub = normalizeNotifMeasureText(subtitle);
  const effectiveSub =
    rawSub && rawSub !== normalizedTitle && rawSub !== normalizedApp ? rawSub : '';

  const resolvedFont = String(fontFamily || '').trim() || DEFAULT_NOTIF_FONT_FAMILY;

  const titleWidth = measureNotificationTextWidth(normalizedTitle, {
    fontSizePx: NOTIF_TITLE_FONT_SIZE_PX,
    fontWeight: NOTIF_TITLE_FONT_WEIGHT,
    fontFamily: resolvedFont,
    measureText,
  });

  const subWidth = effectiveSub
    ? measureNotificationTextWidth(effectiveSub, {
        fontSizePx: NOTIF_SUB_FONT_SIZE_PX,
        fontWeight: NOTIF_SUB_FONT_WEIGHT,
        fontFamily: resolvedFont,
        measureText,
      })
    : 0;

  const contentWidth = Math.max(titleWidth, subWidth);
  const fixedChrome = hasDismiss
    ? NOTIF_TOAST_FIXED_CHROME_PX
    : NOTIF_TOAST_FIXED_CHROME_NO_DISMISS_PX;
  const trailingExtra = hasTrailingPill ? NOTIF_TOAST_TRAILING_EXTRA_PX : 0;
  const stackExtra = Number(stackCount) > 1 ? NOTIF_TOAST_STACK_EXTRA_PX : 0;

  const totalWidth =
    contentWidth +
    fixedChrome +
    NOTIF_TOAST_SAFETY_BUFFER_PX +
    trailingExtra +
    stackExtra;

  return Math.min(
    NOTIF_TOAST_MAX_WIDTH,
    Math.max(NOTIF_TOAST_MIN_WIDTH, preferredWidth + trailingExtra + stackExtra),
    Math.max(NOTIF_TOAST_MIN_WIDTH, Math.ceil(totalWidth))
  );
}

export const NOTIF_TOAST_HOVER_MAX_HEIGHT = 220;
export function measuredToastHeight(contentHeight, padding, fallback) {
  if (!Number.isFinite(contentHeight) || contentHeight <= 0) return fallback;
  return Math.min(NOTIF_TOAST_HOVER_MAX_HEIGHT, Math.ceil(contentHeight + padding));
}
export const NOTIF_TITLE_LINE_HEIGHT_PX = 18;
export const NOTIF_SUB_LINE_HEIGHT_PX = 17;

/**
 * Estimates how many visual lines `text` will occupy when wrapped inside `maxLineWidth`.
 * Preserves explicit newline breaks and handles long unbroken tokens gracefully.
 */
export function estimateWrappedLineCount(
  text,
  maxLineWidth,
  {
    fontSizePx = NOTIF_SUB_FONT_SIZE_PX,
    fontWeight = NOTIF_SUB_FONT_WEIGHT,
    fontFamily = DEFAULT_NOTIF_FONT_FAMILY,
    measureText = null,
    maxLines = 8,
  } = {}
) {
  const safeMaxWidth = Math.max(60, Number(maxLineWidth) || 200);
  const raw = String(text ?? '').replace(INVISIBLE_MARKS_RE, '').trim();
  if (!raw) return 0;

  const measure = (segment) =>
    measureNotificationTextWidth(segment, {
      fontSizePx,
      fontWeight,
      fontFamily,
      measureText,
    });

  const paragraphs = raw.split(/\r?\n/);
  let totalLines = 0;

  for (const para of paragraphs) {
    const cleanPara = para.replace(/\s+/g, ' ').trim();
    if (!cleanPara) {
      totalLines += 1;
      if (totalLines >= maxLines) return maxLines;
      continue;
    }

    const fullWidth = measure(cleanPara);
    if (fullWidth <= safeMaxWidth) {
      totalLines += 1;
      if (totalLines >= maxLines) return maxLines;
      continue;
    }

    const words = cleanPara.split(' ');
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (measure(candidate) <= safeMaxWidth) {
        currentLine = candidate;
      } else {
        if (currentLine) {
          totalLines += 1;
          if (totalLines >= maxLines) return maxLines;
          currentLine = '';
        }
        const wordWidth = measure(word);
        if (wordWidth > safeMaxWidth) {
          const extraLines = Math.max(1, Math.ceil(wordWidth / safeMaxWidth));
          totalLines += extraLines;
          if (totalLines >= maxLines) return maxLines;
        } else {
          currentLine = word;
        }
      }
    }

    if (currentLine) {
      totalLines += 1;
      if (totalLines >= maxLines) return maxLines;
    }
  }

  return Math.min(maxLines, Math.max(1, totalLines));
}

/**
 * Computes the collapsed notification toast height.
 * Show one subtitle line at rest and expand on hover
 * so the full notification text is readable without opening the island.
 */
export function computeNotifToastHeight({
  title = '',
  subtitle = '',
  app = '',
  width = NOTIF_TOAST_MIN_WIDTH,
  stackCount = 1,
  hasTrailingPill = false,
  hasDismiss = true,
  isHovered = false,
  fontFamily = DEFAULT_NOTIF_FONT_FAMILY,
  measureText = null,
} = {}) {
  const normalizedTitle = String(title ?? '').replace(INVISIBLE_MARKS_RE, '').trim();
  const normalizedApp = normalizeNotifMeasureText(app);
  const rawSub = String(subtitle ?? '').replace(INVISIBLE_MARKS_RE, '').trim();
  const effectiveSub =
    rawSub &&
    normalizeNotifMeasureText(rawSub) !== normalizeNotifMeasureText(normalizedTitle) &&
    normalizeNotifMeasureText(rawSub) !== normalizedApp
      ? rawSub
      : '';

  const baseHeight = effectiveSub ? 60 : 50;
  if (!isHovered) return { height: baseHeight, isExpanded: false };

  const fixedChrome = hasDismiss
    ? NOTIF_TOAST_FIXED_CHROME_PX
    : NOTIF_TOAST_FIXED_CHROME_NO_DISMISS_PX;
  const trailingExtra = hasTrailingPill ? NOTIF_TOAST_TRAILING_EXTRA_PX : 0;
  const stackExtra = Number(stackCount) > 1 ? NOTIF_TOAST_STACK_EXTRA_PX : 0;
  const availableTextWidth = Math.max(
    120,
    (Number(width) || NOTIF_TOAST_MIN_WIDTH) - fixedChrome - trailingExtra - stackExtra - 6
  );

  const resolvedFont = String(fontFamily || '').trim() || DEFAULT_NOTIF_FONT_FAMILY;

  const titleLines = normalizedTitle
    ? estimateWrappedLineCount(normalizedTitle, availableTextWidth, {
        fontSizePx: NOTIF_TITLE_FONT_SIZE_PX,
        fontWeight: NOTIF_TITLE_FONT_WEIGHT,
        fontFamily: resolvedFont,
        measureText,
        maxLines: 3,
      })
    : 0;

  const subLines = effectiveSub
    ? estimateWrappedLineCount(effectiveSub, availableTextWidth, {
        fontSizePx: NOTIF_SUB_FONT_SIZE_PX,
        fontWeight: NOTIF_SUB_FONT_WEIGHT,
        fontFamily: resolvedFont,
        measureText,
        maxLines: 8,
      })
    : 0;

  if (titleLines <= 1 && subLines <= 1) {
    return { height: baseHeight, isExpanded: false };
  }

  const contentHeight =
    titleLines * NOTIF_TITLE_LINE_HEIGHT_PX +
    (subLines > 0 ? 4 + subLines * NOTIF_SUB_LINE_HEIGHT_PX : 0);
  const expandedHeight = Math.min(
    NOTIF_TOAST_HOVER_MAX_HEIGHT,
    Math.max(baseHeight, Math.ceil(contentHeight + 24))
  );

  return {
    height: expandedHeight,
    isExpanded: expandedHeight > baseHeight,
  };
}
