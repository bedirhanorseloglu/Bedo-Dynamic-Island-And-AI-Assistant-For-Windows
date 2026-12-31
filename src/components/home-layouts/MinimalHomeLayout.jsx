import React from 'react';
import { getWeekStrip } from '../../home-layouts/weekStrip.mjs';
import HeroClock from '../../HeroClock';
import { resolveMinimalStatusLine } from '../../home-layouts/homeLayoutState.mjs';
import {
  DEFAULT_CLOCK_SIZE_PERCENT,
  legacyScaleToPercent,
  normalizeClockSizePercent,
} from '../clock/clockScale.mjs';
import './home-layouts.css';

export default function MinimalHomeLayout({
  now,
  langCode,
  clockDisplay,
  clockFontIndex,
  clockColor,
  clockSizePercent,
  clockScale,
  timerRunning,
  timerSeconds,
  currentMedia,
  onCustomizeClock,
  onOpenTab,
}) {
  const locale = langCode === 'tr' ? 'tr-TR' : 'en-US';
  const statusLine = resolveMinimalStatusLine({
    timerRunning,
    timerSeconds,
    currentMedia,
  });

  const resolvedPercent =
    clockSizePercent !== undefined
      ? normalizeClockSizePercent(clockSizePercent, DEFAULT_CLOCK_SIZE_PERCENT)
      : clockScale !== undefined
        ? legacyScaleToPercent(clockScale, DEFAULT_CLOCK_SIZE_PERCENT)
        : DEFAULT_CLOCK_SIZE_PERCENT;

  return (
    <div className="home-minimal-layout">
      <HeroClock
        timeStr={clockDisplay.time}
        suffix={clockDisplay.suffix}
        fontIndex={clockFontIndex}
        color={clockColor}
        sizePercent={resolvedPercent}
        onClick={onCustomizeClock}
      />
      <div className="minimal-footer">
        <button type="button" className="minimal-week" onClick={() => onOpenTab?.('agenda')}
          aria-label={now.toLocaleDateString(locale, { dateStyle: 'full' })}>
          <strong>{now.toLocaleDateString(locale, { month: 'short' })}</strong>
          {getWeekStrip(now, langCode).map(({ day, today }) => (
            <span key={day} aria-current={today ? 'date' : undefined}>{day}</span>
          ))}
        </button>
        {statusLine && (
          <button
            type="button"
            className="minimal-status-pill"
            onClick={() => onOpenTab?.(statusLine.targetTab)}
          >
            <i className={`minimal-status-dot ${statusLine.kind === 'focus' ? 'is-focus' : ''}`} />
            <span>{statusLine.primary}</span>
          </button>
        )}
      </div>
    </div>
  );
}
