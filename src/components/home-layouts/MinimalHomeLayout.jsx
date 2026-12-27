import React from 'react';
import HeroClock from '../../HeroClock';
import { resolveMinimalStatusLine } from '../../home-layouts/homeLayoutState.mjs';
import {
  DEFAULT_CLOCK_SIZE_PERCENT,
  legacyScaleToPercent,
  normalizeClockSizePercent,
} from '../clock/clockScale.mjs';
import './home-layouts.css';

export default function MinimalHomeLayout({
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
  );
}
