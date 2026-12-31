import React from 'react';
import { Pause, Play } from 'lucide-react';
import {
  getAnalogHandAngles,
  resolveDialRingState,
} from '../../home-layouts/homeLayoutState.mjs';
import './home-layouts.css';

export function AnalogClockSvg({
  date,
  className = 'analog-clock-face',
}) {
  const { hourDeg, minuteDeg, secondDeg } = getAnalogHandAngles(date);
  const ticks = Array.from({ length: 60 }, (_, idx) => idx * 6);

  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden="true">
      <circle
        cx="50"
        cy="50"
        r="46"
        fill="rgba(255,255,255,0.035)"
        stroke="rgba(255,255,255,0.14)"
        strokeWidth="1.5"
      />
      {ticks.map((deg) => {
        const isMajor = deg % 30 === 0;
        return (
          <line
            key={deg}
            x1="50"
            y1={isMajor ? '8' : '9.5'}
            x2="50"
            y2={isMajor ? '14' : '11'}
            stroke="currentColor"
            opacity={isMajor ? 0.92 : 0.36}
            strokeWidth={isMajor ? '1.6' : '0.7'}
            strokeLinecap="round"
            transform={`rotate(${deg} 50 50)`}
          />
        );
      })}
      {[12, 3, 6, 9].map((n, i) => (
        <text key={n} x={[50, 79, 50, 21][i]} y={[21, 50, 79, 50][i]}
          fill="currentColor" fontSize="9" fontWeight="650" textAnchor="middle" dominantBaseline="central">{n}</text>
      ))}
      <line
        x1="50"
        y1="52"
        x2="50"
        y2="27"
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinecap="round"
        transform={`rotate(${hourDeg} 50 50)`}
      />
      {/* Minute hand */}
      <line
        x1="50"
        y1="54"
        x2="50"
        y2="18"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        transform={`rotate(${minuteDeg} 50 50)`}
      />
      {/* Second hand */}
      <line
        x1="50"
        y1="58"
        x2="50"
        y2="15"
        stroke="#ff854d"
        strokeWidth="1.3"
        strokeLinecap="round"
        transform={`rotate(${secondDeg} 50 50)`}
      />
      <circle cx="50" cy="50" r="3" fill="#ff854d" />
      <circle cx="50" cy="50" r="1.2" fill="#0b0c10" />
    </svg>
  );
}

export default function DialHomeLayout({
  now,
  clockDisplay,
  clockColor,
  timerRunning,
  timerSeconds,
  focusMinutes,
  currentMedia,
  langCode,
  t,
  onCustomizeClock,
  onOpenTab,
  onToggleTimer,
  onSelectFocusMinutes,
  onTogglePlayPause,
}) {
  const ring = resolveDialRingState({
    timerRunning,
    timerSeconds,
    focusMinutes,
    currentMedia,
    now,
  });

  const radius = 43;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.max(0, Math.min(1, ring.progress)));

  const ringStroke =
    ring.mode === 'media'
      ? '#38bdf8'
      : ring.isIdle
        ? 'currentColor'
        : '#fbbf24';

  const dateStr = now.toLocaleDateString(langCode === 'tr' ? 'tr-TR' : 'en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

  const ringTitle =
    ring.mode === 'media'
      ? (ring.valueText || t('dock.music'))
      : (langCode === 'tr' ? 'Süre' : 'Duration');

  const ringSub =
    ring.mode === 'media'
      ? (ring.subText || t('dock.music'))
      : `${focusMinutes} ${langCode === 'tr' ? 'dk' : 'min'}`;

  const ringCenterLabel =
    ring.mode === 'media'
      ? t('dock.music')
      : t('carousel.focus');

  const ringCenterValue =
    ring.mode === 'media'
      ? `${Math.round(ring.progress * 100)}%`
      : ring.valueText;

  return (
    <div className="home-dial-layout">
      {/* Left: Live Analog StandBy Dial */}
      <button type="button"
        className="dial-side-card"
        onClick={onCustomizeClock}
        title={t('customizer.detailsTitle')}
      >
        <AnalogClockSvg date={now} />
        <div className="analog-clock-meta">
          <span className="analog-clock-digital" style={{ color: clockColor || '#ffffff' }}>
            {clockDisplay?.time} <small>{clockDisplay?.suffix}</small>
          </span>
          <span className="analog-clock-date">{dateStr}</span>
        </div>
      </button>

      {/* Right: Actionable Focus / Media Ring */}
      <div
        className="dial-side-card"
        onClick={() => onOpenTab?.(ring.targetTab)}
      >
        <div className="smart-ring-wrap">
          <svg className="smart-ring-svg" viewBox="0 0 104 104" aria-hidden="true">
            <circle
              cx="52"
              cy="52"
              r={radius}
              fill="none"
              stroke="currentColor" opacity=".13"
              strokeWidth="6.5"
            />
            <circle
              cx="52"
              cy="52"
              r={radius}
              fill="none"
              stroke={ringStroke}
              strokeWidth="6.5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <div className="smart-ring-center">
            <span className="smart-ring-value">{ringCenterValue}</span>
            <span className="smart-ring-label">{ringCenterLabel}</span>
          </div>
        </div>
        <div className="smart-ring-meta">
          <strong>{ringTitle}</strong>
          {ring.mode === 'focus' && ring.isIdle ? (
            <div className="dial-duration-pills" onClick={(e) => e.stopPropagation()}>
              {[15, 25, 45].map((mins) => (
                <button
                  key={mins}
                  aria-pressed={Number(focusMinutes) === mins}
                  type="button"
                  className={`dial-duration-pill ${Number(focusMinutes) === mins ? 'is-selected' : ''}`}
                  onClick={() => onSelectFocusMinutes?.(mins)}
                >
                  {mins}
                </button>
              ))}
            </div>
          ) : (
            <small>{ringSub}</small>
          )}
          {ring.mode === 'focus' && (
            <button
              type="button"
              className="smart-ring-pill-btn"
              onClick={(e) => {
                e.stopPropagation();
                onToggleTimer?.();
              }}
            >
              {timerRunning ? <Pause size={10} fill="currentColor" /> : <Play size={10} fill="currentColor" />}
              <span>
                {timerRunning
                  ? (langCode === 'tr' ? 'Duraklat' : 'Pause')
                  : ring.isIdle
                    ? (langCode === 'tr' ? 'Başlat' : 'Start')
                    : (langCode === 'tr' ? 'Sürdür' : 'Resume')}
              </span>
            </button>
          )}
          {ring.mode === 'media' && (
            <button
              type="button"
              className="smart-ring-pill-btn"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePlayPause?.(e);
              }}
            >
              {currentMedia?.isPlaying ? <Pause size={10} fill="currentColor" /> : <Play size={10} fill="currentColor" />}
              <span>{currentMedia?.isPlaying ? (langCode === 'tr' ? 'Duraklat' : 'Pause') : (langCode === 'tr' ? 'Çal' : 'Play')}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
