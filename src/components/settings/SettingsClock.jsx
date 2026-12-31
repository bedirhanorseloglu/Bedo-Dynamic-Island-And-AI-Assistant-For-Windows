import React from 'react';
import BedoLogoMark from '../BedoLogoMark.jsx';
import { clockDisplay } from '../../settings/clockDisplay.mjs';
import './settings-clock.css';

export default function SettingsClock({ now, locale, settings, media }) {
  const { time, weekday, date, title, cover } = clockDisplay(now, locale, media);
  return (
    <div className="settings-clock" data-playing={!!title}>
      <div className="settings-clock-art" key={cover || 'bedo'}>
        {cover ? <img src={cover} alt="" draggable={false} /> :
          <BedoLogoMark size={34} appearance={settings} />}
      </div>
      <time dateTime={time} aria-label={time}>
        {Array.from(time, (digit, index) => (
          <span key={index + digit} aria-hidden="true">{digit}</span>
        ))}
      </time>
      <div className="settings-clock-detail" key={title || date}>
        <strong>{title || weekday}</strong>
        <span>{title ? media.artist || date : date}</span>
      </div>
    </div>
  );
}
