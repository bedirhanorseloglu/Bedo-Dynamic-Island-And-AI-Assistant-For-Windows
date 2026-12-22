import React from 'react';
import HeroClock from '../../HeroClock';
import { resolveMinimalStatusLine } from '../../home-layouts/homeLayoutState.mjs';
import './home-layouts.css';

export default function MinimalHomeLayout({
  clockDisplay,
  clockFontIndex,
  clockColor,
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

  const balancedScale = Math.min(1, Number(clockScale) || 1);

  return (
    <div className="home-minimal-layout">
      <HeroClock
        timeStr={clockDisplay.time}
        suffix={clockDisplay.suffix}
        fontIndex={clockFontIndex}
        color={clockColor}
        scale={balancedScale}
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
