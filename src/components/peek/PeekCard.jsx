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
import {
  buildMinimalSubtitle,
  computePeekDimensions,
  isIconOnlyAction,
  isTurkishLang,
  parseTitleSegments,
} from '../../peek/peekLayout.mjs';
import './peek-card.css';

export { computePeekDimensions };

const CURRENCY_GLYPHS = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  TRY: '₺',
  JPY: '¥',
  CHF: 'Fr',
};

const PEEK_KIND_ACCENTS = {
  math: '167, 139, 250',
  currency: '52, 211, 153',
  gold: '245, 196, 81',
  unit: '56, 189, 248',
  time: '96, 165, 250',
  duration: '192, 132, 252',
  url: '45, 212, 191',
};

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
  const accentRgb = isColor
    ? data.accentRgb || '10, 132, 255'
    : PEEK_KIND_ACCENTS[kind] || '110, 142, 185';
  const accentHex = isColor ? data.accentHex || '#0A84FF' : '#ffffff';

  const cardStyle = {
    '--peek-total-ms': `${safeTotalMs}ms`,
    '--peek-card-rgb': accentRgb,
    '--peek-card-hex': accentHex,
  };

  const countdownKey = `${data.id || kind}-${data.triggerTimestamp || data.nonce || safeTotalMs}`;
  const subtitle = buildMinimalSubtitle(data, isTr);
  const segments = parseTitleSegments(data.title, kind, isTr);
  const isMulti = segments.length > 1;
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
        <div className={`peek-card-title ${isMulti ? 'is-multi' : ''}`} title={data.title}>
          {segments.map((seg, idx) => (
            <React.Fragment key={idx}>
              {idx > 0 ? <span className="peek-title-sep" aria-hidden="true">·</span> : null}
              <span className="peek-title-segment">
                {seg.prefix ? <span className="peek-title-prefix">{seg.prefix}</span> : null}
                <span className="peek-title-head">{seg.head}</span>
                {seg.decimal ? <span className="peek-title-decimal">{seg.decimal}</span> : null}
                {seg.tail ? <span className="peek-title-unit">{seg.tail}</span> : null}
              </span>
            </React.Fragment>
          ))}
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
            const tooltip = isTr
              ? action.tooltipTr || label
              : action.tooltipEn || label;

            if (iconOnly) {
              return (
                <button
                  key={action.id}
                  type="button"
                  className={`peek-copy-orb ${isCopied ? 'is-copied' : ''}`}
                  title={isCopied ? (isTr ? 'Kopyalandı' : 'Copied') : tooltip}
                  aria-label={tooltip}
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
                title={
                  action.value && tooltip !== label
                    ? `${tooltip} (${action.value})`
                    : action.value || tooltip
                }
                aria-label={tooltip}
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
