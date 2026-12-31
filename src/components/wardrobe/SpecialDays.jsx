import React from 'react';
import { CalendarDays, Check } from 'lucide-react';
import { COUNTRIES, detectUserCountry, getCountryLabel, getUpcomingHolidays } from '../../wardrobe/holidayCatalog.mjs';
import { OutfitIcon, getOutfitStageGlow } from './OutfitVector.jsx';
import './special-days.css';

function dateLabel(h, lang) {
  const format = new Intl.DateTimeFormat(lang === 'tr' ? 'tr-TR' : 'en-US', { day: 'numeric', month: 'short' });
  const stamp = ([m, d]) => format.format(new Date(2000, m - 1, d));
  return stamp(h.start) === stamp(h.end) ? stamp(h.start) : `${stamp(h.start)} – ${stamp(h.end)}`;
}

export default function SpecialDays({ settings, country, holiday, now, lang, saved, appearance, updateSetting, tryOn }) {
  const isTr = lang === 'tr';
  const autoLabel = isTr ? 'Özel günlerde otomatik giydir' : 'Dress up on special days';
  const list = getUpcomingHolidays(country, now, Infinity);
  const detected = detectUserCountry();
  const groups = country === 'GLOBAL' ? ['GLOBAL'] : [country, 'GLOBAL'];
  const { bodyColor, eyeColorHex } = appearance;

  return (
    <>
      <section className="closet-panel closet-calendar">
        <div className="closet-row">
          <CalendarDays size={19} />
          <div><strong>{autoLabel}</strong>
            <p>{isTr ? 'Özel gün sona erdiğinde Bedo seçtiğin kıyafete döner.' : 'Bedo returns to your saved outfit when the occasion ends.'}</p>
          </div>
          <button type="button" role="switch" aria-checked={!!settings.seasonalOutfits} aria-label={autoLabel}
            className={`settings-switch ${settings.seasonalOutfits ? 'on' : ''}`}
            onClick={() => updateSetting({ seasonalOutfits: !settings.seasonalOutfits })}><i /></button>
        </div>
        <label className="closet-row">
          <strong>{isTr ? 'Ülke veya bölge' : 'Country or region'}</strong>
          <select value={settings.countryCode || 'AUTO'} onChange={e => updateSetting({ countryCode: e.target.value })}>
            {COUNTRIES.map(c => <option key={c.code} value={c.code}>
              {c.code === 'AUTO' ? `${c.label[lang]} (${getCountryLabel(detected, lang)})` : c.label[lang]}
            </option>)}
          </select>
        </label>
      </section>
      {groups.map(code => (
        <section key={code} className="season-collection">
          <h3>{code === 'GLOBAL' ? (isTr ? 'Dünya genelinde' : 'Worldwide') : getCountryLabel(code, lang)}</h3>
          <div className="season-grid">
            {list.filter(h => h.country === code).map(h => (
              <button type="button" key={h.id} aria-pressed={saved.id === h.outfit}
                style={{ '--wash': getOutfitStageGlow(h.outfit) }} {...tryOn(h.outfit, 'seasonal')}>
                <OutfitIcon outfit={h.outfit} size={64} bodyColor={bodyColor} eyeHex={eyeColorHex} />
                <span>
                  <small>{dateLabel(h, lang)}{holiday?.id === h.id && (isTr ? ' (Etkin)' : ' (Active)')}</small>
                  {h.label[lang]}
                </span>
                {saved.id === h.outfit && <Check size={16} strokeWidth={3} />}
              </button>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
