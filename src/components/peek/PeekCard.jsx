import React from 'react';
import { ArrowRightLeft, Check, Clock, Coins, Copy, Equal, Link2, Play, Ruler, Timer } from 'lucide-react';
import {
  buildMinimalSubtitle, computePeekDimensions, isIconOnlyAction, isTurkishLang, parseTitleSegments,
} from '../../peek/peekLayout.mjs';
import LinkPeek from './LinkPeek.jsx';
import './peek-card.css';

export { computePeekDimensions };

const icons = { currency: ArrowRightLeft, gold: Coins, unit: Ruler, time: Clock, duration: Timer, url: Link2 };

function PeekSymbol({ data }) {
  const Icon = icons[data.kind] || Equal;
  return (
    <span className="peek-symbol" aria-hidden="true">
      <svg className="peek-countdown" viewBox="0 0 36 36">
        <circle cx="18" cy="18" r="17" pathLength="1" />
      </svg>
      {data.kind === 'color'
        ? <span className="peek-swatch" style={{ backgroundColor: data.accentHex || data.title }} />
        : <Icon size={18} strokeWidth={1.9} />}
    </span>
  );
}

function PeekDivider() {
  return <span className="peek-divider" aria-hidden="true" />;
}

function PeekValue({ data, isTr, subtitle }) {
  if (data.kind === 'url') return <LinkPeek data={data} summary={subtitle} />;
  const parts = parseTitleSegments(data.title, data.kind, isTr);
  const primaryFirst = data.kind === 'color' || data.kind === 'duration';
  return (
    <div className={primaryFirst ? 'peek-body primary-first' : 'peek-body'}>
      {subtitle && (
        <div className="peek-detail" title={subtitle.replaceAll(' · ', ', ')}>
          {subtitle.split(' · ').map((text, index) => (
            <React.Fragment key={index}>
              {index > 0 && <PeekDivider />}
              {text}
            </React.Fragment>
          ))}
        </div>
      )}
      <div className={parts.length > 1 ? 'peek-result dual' : 'peek-result'} title={data.title?.replaceAll(' · ', ', ')}>
        {parts.map(({ prefix, head, decimal, tail }, index) => (
          <React.Fragment key={index}>
            {index > 0 && <PeekDivider />}
            {prefix && <span className="peek-unit">{prefix}</span>}
            {head}{decimal}
            {tail && <span className="peek-unit"> {tail}</span>}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

function PeekActions({ actions, copiedActionId, data, isTr, onAction }) {
  const done = isTr ? 'Kopyalandı' : 'Copied';
  const copy = isTr ? 'Kopyala' : 'Copy';
  return (
    <div className="peek-actions">
      {actions.map(action => {
        const copied = copiedActionId === action.id;
        const focus = action.id === 'start-focus';
        const iconOnly = isIconOnlyAction(action, actions.length) && data.kind !== 'url';
        const label = (isTr ? action.labelTr : action.labelEn) || action.label || copy;
        const tooltip = (isTr ? action.tooltipTr : action.tooltipEn)
          || (actions.length > 1 ? (isTr ? label + ' kopyala' : 'Copy ' + label) : label);
        return (
          <button key={action.id} type="button" data-copied={copied}
            aria-label={tooltip} title={copied ? done : tooltip}
            onMouseDown={event => event.stopPropagation()}
            onClick={event => {
              event.stopPropagation();
              onAction?.(action, data);
            }}>
            <span className="peek-action-content">
              {focus && <Play size={10} fill="currentColor" />}
              {iconOnly ? <Copy size={15} /> : data.kind === 'url' ? copy : label}
            </span>
            {copied && <Check className="peek-check" size={16} strokeWidth={2.5} />}
          </button>
        );
      })}
      <span role="status" className="peek-status">{copiedActionId ? done : ''}</span>
    </div>
  );
}

export default function PeekCard({
  data, lang = 'tr', totalMs = 4500, isPaused = false, copiedActionId = null,
  onHoverChange, onAction, onDismiss,
}) {
  if (!data) return null;
  const isTr = isTurkishLang(lang);
  const subtitle = buildMinimalSubtitle(data, isTr);
  const actions = Array.isArray(data.actions) ? data.actions.slice(0, 3) : [];
  const duration = Number(totalMs);
  const key = [data.id || data.title, data.triggerTimestamp || data.nonce].join('-');

  return (
    <div className={`peek-card is-kind-${data.kind}${isPaused ? ' is-paused' : ''}`}
      style={{ '--peek-total-ms': `${Number.isFinite(duration) && duration > 0 ? duration : 4500}ms` }}
      role="region" aria-label={data.title?.replaceAll(' · ', ', ')}
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
      onContextMenu={event => {
        event.preventDefault();
        onDismiss?.();
      }}>
      <PeekSymbol key={'symbol-' + key} data={data} />
      <PeekValue key={key} data={data} subtitle={subtitle} isTr={isTr} />
      {actions.length > 0 && <PeekActions {...{ actions, copiedActionId, data, isTr, onAction }} />}
    </div>
  );
}
