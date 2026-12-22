import React from 'react';
import { Pause, Play } from 'lucide-react';
import {
  getAnalogHandAngles,
  resolveDialRingState,
} from '../../home-layouts/homeLayoutState.mjs';
import './home-layouts.css';

export function AnalogClockSvg({
  date,
  accentColor = '#ffffff',
  className = 'analog-clock-face',
}) {
  const { hourDeg, minuteDeg, secondDeg } = getAnalogHandAngles(date);
  const ticks = Array.from({ length: 12 }, (_, idx) => idx * 30);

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
        const isMajor = deg % 90 === 0;
        return (
          <line
            key={deg}
            x1="50"
            y1={isMajor ? '8' : '9.5'}
            x2="50"
            y2={isMajor ? '15.5' : '13'}
            stroke={isMajor ? 'rgba(255,255,255,0.78)' : 'rgba(255,255,255,0.28)'}
            strokeWidth={isMajor ? '2' : '1.2'}
            strokeLinecap="round"
            transform={`rotate(${deg} 50 50)`}
          />
        );
      })}
      {/* Hour hand */}
      <line
        x1="50"
        y1="52"
        x2="50"
        y2="27"
        stroke="#ffffff"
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
        stroke="rgba(255,255,255,0.9)"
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
        stroke={accentColor || '#fbbf24'}
        strokeWidth="1.3"
        strokeLinecap="round"
        transform={`rotate(${secondDeg} 50 50)`}
      />
      <circle cx="50" cy="50" r="3" fill={accentColor || '#fbbf24'} />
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
        ? 'rgba(255,255,255,0.28)'
        : '#fbbf24';

  const dateStr = now.toLocaleDateString(langCode === 'tr' ? 'tr-TR' : 'en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

  const ringTitle =
    ring.mode === 'media'
      ? (ring.valueText || t('dock.music'))
      : (timerRunning ? t('home.focusRunning') : t('home.focusReady'));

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
      <div
        className="dial-side-card"
        onClick={onCustomizeClock}
        title={t('customizer.detailsTitle')}
      >
        <AnalogClockSvg date={now} accentColor={clockColor} />
        <div className="analog-clock-meta">
          <span className="analog-clock-digital" style={{ color: clockColor || '#ffffff' }}>
            {clockDisplay?.time}
          </span>
          <span className="analog-clock-date">{dateStr}</span>
        </div>
      </div>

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
              stroke="rgba(255,255,255,0.1)"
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
              style={{ transition: 'stroke-dashoffset 0.45s cubic-bezier(0.22, 1, 0.36, 1)' }}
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
