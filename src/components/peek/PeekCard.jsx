import React from 'react';
import {
  ArrowRightLeft,
  Check,
  Clock,
  Copy,
  Link2,
  Play,
  Timer,
} from 'lucide-react';
import './peek-card.css';

const PEEK_MIN_WIDTH = 228;
const PEEK_MAX_WIDTH = 368;
const PEEK_MIN_HEIGHT = 54;
const PEEK_MAX_HEIGHT = 58;

const CURRENCY_GLYPHS = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  TRY: '₺',
  JPY: '¥',
  CHF: 'Fr',
};

function clampNumber(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function isTurkishLang(lang) {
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

function isIconOnlyAction(action, totalActions) {
  if (totalActions !== 1) return false;
  return action?.id === 'copy' || action?.id === 'copy-url';
}

/**
 * Splits a formatted result like "15.978,24 TL" into prominent integer head,
 * quiet decimal part, and muted unit tail.
 */
function splitTitleParts(rawTitle, kind) {
  const text = String(rawTitle || '').trim();
  if (!text || kind === 'color' || kind === 'url' || kind === 'time') {
    return { head: text, decimal: '', tail: '' };
  }

  if (text.includes('·')) {
    return { head: text, decimal: '', tail: '' };
  }

  const suffixMatch = text.match(/^([+-]?[\d.,]+)\s*(TL|TRY|USD|EUR|GBP|CHF|JPY|CAD|AUD|RUB|SAR|AED|CNY|NOK|SEK|DKK|°C|°F|K|mm|cm|m|km|in|ft|yd|mi|g|kg|lbs|oz|sa|dk|sn|h|s)$/i);
  if (suffixMatch) {
    const numStr = suffixMatch[1];
    const unit = suffixMatch[2];
    const decMatch = numStr.match(/^([+-]?[\d.]+)(,\d+)$/);
    if (decMatch) {
      return { head: decMatch[1], decimal: decMatch[2], tail: unit };
    }
    const dotDecMatch = numStr.match(/^([+-]?[\d,]+)(\.\d+)$/);
    if (dotDecMatch && (kind === 'currency' || kind === 'gold' || kind === 'unit' || kind === 'math')) {
      return { head: dotDecMatch[1], decimal: dotDecMatch[2], tail: unit };
    }
    return { head: numStr, decimal: '', tail: unit };
  }

  if (kind === 'math') {
    const decMatch = text.match(/^([+-]?[\d.]+)(,\d+)$/);
    if (decMatch) {
      return { head: decMatch[1], decimal: decMatch[2], tail: '' };
    }
  }

  return { head: text, decimal: '', tail: '' };
}

/**
 * Keeps only the single most useful detail per card — no clutter, no ellipsis.
 */
function buildMinimalSubtitle(data, isTr) {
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
    return sub.split('·')[0]?.split('=')[0]?.trim() || sub;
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
    return sub.split('·')[0]?.trim() || (isTr ? 'Temizlendi' : 'Cleaned');
  }

  return sub;
}

export function computePeekDimensions(peekData) {
  if (!peekData || typeof peekData !== 'object') {
    return { width: 268, height: 56 };
  }

  const title = String(peekData.title || '');
  const subtitle = buildMinimalSubtitle(peekData, true);
  const actions = Array.isArray(peekData.actions) ? peekData.actions : [];
  const visibleActions = actions.slice(0, 3);

  const titleWidth = title.length * 9.0 + 4;
  const subWidth = subtitle.length * 6.2;
  const textWidth = Math.min(200, Math.max(96, Math.max(titleWidth, subWidth)));

  let actionsWidth = 0;
  if (visibleActions.length === 1 && isIconOnlyAction(visibleActions[0], 1)) {
    actionsWidth = 34;
  } else if (visibleActions.length > 1) {
    // Compact segmented group
    let sum = 8;
    for (const action of visibleActions) {
      const label = String(action?.labelTr || action?.labelEn || 'Copy');
      sum += Math.max(3, label.length) * 6.2 + 12;
    }
    actionsWidth = sum;
  } else if (visibleActions.length === 1) {
    const label = String(visibleActions[0]?.labelTr || visibleActions[0]?.labelEn || 'Copy');
    actionsWidth = Math.max(4, label.length) * 6.2 + 24;
  }

  const chromeWidth = 66; // 28px orb + gaps + outer horizontal padding
  const width = clampNumber(chromeWidth + textWidth + actionsWidth, PEEK_MIN_WIDTH, PEEK_MAX_WIDTH);
  const height = clampNumber(subtitle ? 56 : 54, PEEK_MIN_HEIGHT, PEEK_MAX_HEIGHT);

  return { width, height };
}

function renderAnchor(data, isColor, accentHex) {
  const kind = String(data.kind || 'math');

  if (isColor) {
    return (
      <span
        className="peek-color-orb"
        style={{ backgroundColor: accentHex }}
        title={accentHex}
        aria-hidden="true"
      />
    );
  }

  if (kind === 'currency') {
    const code = String(data.meta?.sourceCode || '').toUpperCase();
    const glyph = CURRENCY_GLYPHS[code] || code.slice(0, 2) || '¤';
    return (
      <span className="peek-orb-anchor is-currency" aria-hidden="true">
        {glyph}
      </span>
    );
  }

  if (kind === 'gold') {
    return (
      <span className="peek-orb-anchor is-gold" aria-hidden="true">
        Au
      </span>
    );
  }

  if (kind === 'math') {
    return (
      <span className="peek-orb-anchor is-math" aria-hidden="true">
        =
      </span>
    );
  }

  if (kind === 'unit') {
    return (
      <span className="peek-orb-anchor is-unit" aria-hidden="true">
        <ArrowRightLeft size={13.5} strokeWidth={2.1} />
      </span>
    );
  }

  if (kind === 'time') {
    return (
      <span className="peek-orb-anchor is-time" aria-hidden="true">
        <Clock size={13.5} strokeWidth={2.1} />
      </span>
    );
  }

  if (kind === 'duration') {
    return (
      <span className="peek-orb-anchor is-duration" aria-hidden="true">
        <Timer size={13.5} strokeWidth={2.1} />
      </span>
    );
  }

  if (kind === 'url') {
    return (
      <span className="peek-orb-anchor is-url" aria-hidden="true">
        <Link2 size={13.5} strokeWidth={2.1} />
      </span>
    );
  }

  return (
    <span className="peek-orb-anchor" aria-hidden="true">
      •
    </span>
  );
}

export default function PeekCard({
  data,
  lang = 'tr',
  totalMs = 4500,
  isPaused = false,
  copiedActionId = null,
  onHoverChange,
  onAction,
  onDismiss,
}) {
  if (!data) {
    return null;
  }

  const isTr = isTurkishLang(lang);
  const kind = String(data.kind || 'math');
  const isColor = kind === 'color';
  const actions = Array.isArray(data.actions) ? data.actions.slice(0, 3) : [];
  const safeTotalMs = Number.isFinite(Number(totalMs)) && Number(totalMs) > 0 ? Number(totalMs) : 4500;
  const accentRgb = isColor ? data.accentRgb || '10, 132, 255' : '255, 255, 255';
  const accentHex = isColor ? data.accentHex || '#0A84FF' : '#ffffff';

  const cardStyle = {
    '--peek-total-ms': `${safeTotalMs}ms`,
    '--peek-card-rgb': accentRgb,
    '--peek-card-hex': accentHex,
  };

  const countdownKey = `${data.id || kind}-${data.triggerTimestamp || data.nonce || safeTotalMs}`;
  const subtitle = buildMinimalSubtitle(data, isTr);
  const { head, decimal, tail } = splitTitleParts(data.title, kind);
  const useSegmented = actions.length > 1;

  return (
    <div
      className={`peek-card is-kind-${kind} ${isColor ? 'is-color-kind' : ''} ${isPaused ? 'is-paused' : ''}`}
      style={cardStyle}
      role="region"
      aria-label={data.title || 'Contextual Peek'}
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
      onContextMenu={(event) => {
        event.preventDefault();
        onDismiss?.();
      }}
    >
      <div className="peek-specular-top" aria-hidden="true" />
      {isColor ? <div className="peek-color-bloom" aria-hidden="true" /> : null}

      <div className="peek-card-anchor">
        {renderAnchor(data, isColor, accentHex)}
      </div>

      <div className="peek-card-body">
        <div className="peek-card-title" title={data.title}>
          <span className="peek-title-head">{head}</span>
          {decimal ? <span className="peek-title-decimal">{decimal}</span> : null}
          {tail ? <span className="peek-title-unit">{tail}</span> : null}
        </div>
        {subtitle ? (
          <div className="peek-card-subtitle" title={subtitle}>
            {subtitle}
          </div>
        ) : null}
      </div>

      {actions.length > 0 ? (
        <div className={`peek-card-actions ${useSegmented ? 'is-segmented' : ''}`}>
          {actions.map((action) => {
            const isCopied = Boolean(copiedActionId && copiedActionId === action.id);
            const isFocusAction = action.id === 'start-focus';
            const iconOnly = isIconOnlyAction(action, actions.length);
            const label = isTr
              ? action.labelTr || action.labelEn || 'Kopyala'
              : action.labelEn || action.labelTr || 'Copy';

            if (iconOnly) {
              return (
                <button
                  key={action.id}
                  type="button"
                  className={`peek-copy-orb ${isCopied ? 'is-copied' : ''}`}
                  title={isCopied ? (isTr ? 'Kopyalandı' : 'Copied') : label}
                  aria-label={label}
                  onMouseDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    onAction?.(action, data);
                  }}
                >
                  {isCopied ? (
                    <Check size={14} strokeWidth={2.5} />
                  ) : (
                    <Copy size={13} strokeWidth={1.95} />
                  )}
                </button>
              );
            }

            return (
              <button
                key={action.id}
                type="button"
                className={`peek-seg-btn ${isFocusAction ? 'is-primary' : ''} ${isCopied ? 'is-copied' : ''}`}
                title={action.value || label}
                aria-label={label}
                onMouseDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  onAction?.(action, data);
                }}
              >
                {isCopied ? (
                  <Check size={11} strokeWidth={2.6} />
                ) : isFocusAction ? (
                  <Play size={10} strokeWidth={2.5} fill="currentColor" />
                ) : null}
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="peek-whisper-track" aria-hidden="true">
        <div key={countdownKey} className="peek-whisper-bar" />
      </div>
    </div>
  );
}
