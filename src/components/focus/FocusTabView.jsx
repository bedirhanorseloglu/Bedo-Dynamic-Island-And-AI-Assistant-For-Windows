import React, { useMemo, useState, useCallback } from 'react';
import { Pause, Play, Square, RotateCcw } from 'lucide-react';
import HeroClock from '../../HeroClock';
import {
  computeFocusRulerMetrics,
  getLeadingDimCount,
  getRulerTickKind,
} from '../../focus/focusRuler.mjs';
import './focus-tab.css';
import './focus-motion.css';

const RULER_LABELS = [0, 10, 20, 30, 40, 50, 60];
const RULER_TICKS = Array.from({ length: 61 }, (_, m) => m);

export default function FocusTabView({
  timerSeconds,
  focusMinutes,
  timerRunning,
  isDraggingRuler,
  rulerRef,
  clockFontIndex,
  isLightTheme = false,
  formattedTime,
  doneAtTimeStr,
  onAdd5Min,
  onStop,
  onToggleRun,
  onRulerMouseDown,
  t,
}) {
  const [hoverPercent, setHoverPercent] = useState(null);

  const metrics = useMemo(
    () => computeFocusRulerMetrics(timerSeconds, focusMinutes),
    [timerSeconds, focusMinutes],
  );

  const dimPrefixCount = useMemo(
    () => getLeadingDimCount(formattedTime),
    [formattedTime],
  );

  const handleRulerMouseMove = useCallback((e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverPercent(ratio * 100);
  }, []);

  const handleRulerMouseLeave = useCallback(() => {
    setHoverPercent(null);
  }, []);

  const clockColor = isLightTheme ? '#1e293b' : '#ffffff';
  const countingDown = timerRunning && !isDraggingRuler && !metrics.isCompleted;
  const showResetBtn = !timerRunning && metrics.isPausedWithProgress;
  const primaryLabel = timerRunning
    ? t('focus.pause')
    : metrics.isPausedWithProgress
      ? t('focus.resume')
      : t('focus.start');

  const classNames = [
    'focus-tab-view',
    timerRunning ? 'is-running' : '',
    countingDown && metrics.isFinalMinute ? 'is-final-minute' : '',
    isDraggingRuler ? 'is-dragging' : '',
    isLightTheme ? 'is-light' : '',
  ].filter(Boolean).join(' ');

  return (
    <div
      className={classNames}
      style={{ '--focus-thumb-x': `${metrics.thumbPercent.toFixed(3)}%` }}
    >
      <div className="focus-top-row">
        <HeroClock
          timeStr={formattedTime}
          fontIndex={clockFontIndex}
          color={clockColor}
          size="focus"
          dimPrefixCount={dimPrefixCount}
          colonMuted
          animateClockChanges={countingDown}
        />
        <span className="focus-done-at">{t('focus.doneAt', { time: doneAtTimeStr })}</span>

        <div className="focus-actions">
          {timerRunning && (
            <>
              <button
                type="button"
                className="focus-btn-chip"
                onClick={onAdd5Min}
                title={t('focus.add5Min')}
              >
                {t('focus.add5Min')}
              </button>
              <button
                type="button"
                className="focus-btn-icon is-destructive"
                onClick={onStop}
                title={t('focus.stop')}
                aria-label={t('focus.stop')}
              >
                <Square size={11} fill="currentColor" strokeWidth={0} />
              </button>
            </>
          )}

          {showResetBtn && (
            <button
              type="button"
              className="focus-btn-icon"
              onClick={onStop}
              title={t('focus.reset')}
              aria-label={t('focus.reset')}
            >
              <RotateCcw size={13} strokeWidth={2.2} />
            </button>
          )}

          <button
            type="button"
            className="focus-btn-primary"
            onClick={onToggleRun}
            aria-label={primaryLabel}
          >
            {timerRunning ? (
              <Pause size={13} fill="currentColor" strokeWidth={0} />
            ) : (
              <Play size={13} fill="currentColor" strokeWidth={0} />
            )}
            <span>{primaryLabel}</span>
          </button>
        </div>
      </div>

      <div
        ref={rulerRef}
        className="focus-ruler-container"
        onMouseDown={onRulerMouseDown}
        onMouseMove={handleRulerMouseMove}
        onMouseLeave={handleRulerMouseLeave}
      >
        <div className="focus-ruler-track">
          <div className="focus-ruler-ticks">
            {RULER_TICKS.map((m) => {
              const kind = getRulerTickKind(m);
              const isActive = m <= metrics.remainingMinutesFloat + 0.01;
              return (
                <div
                  key={m}
                  className={`focus-ruler-tick ${kind} ${isActive ? 'is-active' : ''}`}
                >
                  <span className="focus-ruler-tick-line" />
                </div>
              );
            })}
          </div>
          {hoverPercent !== null && (
            <span
              className="focus-ruler-hover-line"
              style={{ left: `${hoverPercent.toFixed(2)}%` }}
              aria-hidden="true"
            />
          )}
          <span className="focus-ruler-thumb" aria-hidden="true" />
        </div>

        <div className="focus-ruler-labels">
          {RULER_LABELS.map((num) => {
            const isActive = num <= metrics.remainingMinutesFloat + 0.2;
            const isNearest = Math.abs(num - metrics.selectedTick) <= 3;
            return (
              <span
                key={num}
                className={`${isActive ? 'is-active' : ''} ${isNearest ? 'is-nearest' : ''}`.trim()}
              >
                {num}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
