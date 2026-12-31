import React from 'react';
import { levelPresentation } from '../../hud/levelPresentation.mjs';
import './level-indicator.css';

function BrightnessSun({ percent, angle }) {
  return (
    <svg className="level-sun" width="19" height="19" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
      style={{ transform: 'rotate(' + angle + 'deg)' }}>
      <circle cx="12" cy="12" r="4.1" fill="currentColor" fillOpacity={percent / 100} />
      {Array.from({length:8}, (_, index) => (
        <g key={index} transform={'rotate(' + index * 45 + ' 12 12)'}>
          <path d="M12 4.5V1.5" style={{scale:'1 ' + (.28 + percent * .0072)}}/>
        </g>
      ))}
    </svg>
  );
}

function Speaker({ waves }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 9h4l4.5-4v14L6 15H2Z" fill="currentColor" strokeWidth="1.25" />
      {['M14 10q1.5 2 0 4', 'M16.7 7.5q3.5 4.5 0 9', 'M19.4 5q5.4 7 0 14'].map((path, index) => (
        <path key={path} d={path} className="level-wave" opacity={waves > index ? 1 : 0} />
      ))}
      <path d="m15 9 6 6m0-6-6 6" className="level-mute" pathLength="1"
        strokeDasharray="1" strokeDashoffset={waves ? 1 : 0} />
    </svg>
  );
}

export default function LevelIndicator({ overlay, t }) {
  const { brightness, percent, silent, waves, angle } = levelPresentation(overlay);
  const label = t(brightness ? 'hud.brightness' : 'hud.volume');
  const value = silent ? t('hud.muted') : t('hud.percent', { value: percent });
  return (
    <>
      <div key={overlay.type} className="hud-notch-icon level-icon" aria-hidden="true">
        {brightness
          ? <BrightnessSun percent={percent} angle={angle} />
          : <Speaker waves={waves} />}
      </div>
      <span className="hud-notch-label">{label}</span>
      <div className="hud-notch-track" role="meter" aria-label={label} aria-valuemin={0}
        aria-valuemax={100} aria-valuenow={percent} aria-valuetext={value}>
        <div className={`hud-notch-fill${brightness ? ' is-brightness' : ''}`}
          style={{ width: `${percent}%` }} />
      </div>
      <span className="hud-notch-val">{value}</span>
    </>
  );
}
