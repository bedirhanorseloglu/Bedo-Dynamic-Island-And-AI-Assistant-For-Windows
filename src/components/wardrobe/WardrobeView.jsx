import React, { useMemo, useState } from 'react';
import { Calendar, Check, Globe } from 'lucide-react';
import { ROBO_BODY_PALETTE } from '../../roboAppearance.mjs';
import {
  COUNTRIES,
  detectUserCountry,
  getActiveHoliday,
  getCountryLabel,
  getUpcomingHolidays,
  resolveEffectiveOutfit,
} from '../../wardrobe/holidayCatalog.mjs';
import { getOutfitLabel, getOutfitsByCategory } from '../../wardrobe/outfitCatalog.mjs';
import {
  BedoWardrobeAvatar,
  OutfitIcon,
  getOutfitStageGlow,
} from './OutfitVector.jsx';
import './wardrobe.css';

export default function WardrobeView({ settings, updateSetting, langCode }) {
  const isTr = langCode === 'tr';
  const [category, setCategory] = useState('classic');
  const [hoverOutfit, setHoverOutfit] = useState(null);

  const normalizedOutfit =
    !settings.outfit || settings.outfit === 'Best' ? 'None' : settings.outfit;
  const countryPref = settings.countryCode || 'AUTO';
  const detectedCountry = useMemo(
    () => detectUserCountry({ countryCode: countryPref, language: langCode }),
    [countryPref, langCode]
  );
  const now = useMemo(() => new Date(), []);
  const activeHoliday = useMemo(
    () => getActiveHoliday(detectedCountry, now),
    [detectedCountry, now]
  );
  const upcomingHolidays = useMemo(
    () => getUpcomingHolidays(detectedCountry, now, 4),
    [detectedCountry, now]
  );

  const effectiveOutfit = resolveEffectiveOutfit(
    normalizedOutfit,
    Boolean(settings.seasonalOutfits),
    countryPref,
    now
  );
  const previewOutfit = hoverOutfit || effectiveOutfit;

  const displayedOutfits = useMemo(
    () => getOutfitsByCategory(category),
    [category]
  );

  const bodyColors = [
    { name: 'Cloud', label: isTr ? 'Bulut' : 'Cloud', bg: 'radial-gradient(circle at 30% 30%, #ffffff, #d4d4d8)' },
    { name: 'Mint', label: isTr ? 'Nane' : 'Mint', bg: 'radial-gradient(circle at 30% 30%, #d1fae5, #6ee7b7)' },
    { name: 'Sky', label: isTr ? 'Gökyüzü' : 'Sky', bg: 'radial-gradient(circle at 30% 30%, #e0f2fe, #7dd3fc)' },
    { name: 'Rose', label: isTr ? 'Gül' : 'Rose', bg: 'radial-gradient(circle at 30% 30%, #fce7f3, #f9a8d4)' },
    { name: 'Classic', label: isTr ? 'Klasik' : 'Classic', bg: 'radial-gradient(circle at 30% 30%, #4b5563, #1f2937)' },
    { name: 'Night', label: isTr ? 'Gece' : 'Night', bg: 'radial-gradient(circle at 30% 30%, #3f3f46, #18181b)' },
    { name: 'Blue', label: isTr ? 'Mavi' : 'Blue', bg: 'radial-gradient(circle at 30% 30%, #3b82f6, #1d4ed8)' },
    { name: 'Purple', label: isTr ? 'Mor' : 'Purple', bg: 'radial-gradient(circle at 30% 30%, #8b5cf6, #4c1d95)' },
    { name: 'Pink', label: isTr ? 'Pembe' : 'Pink', bg: 'radial-gradient(circle at 30% 30%, #be185d, #500724)' },
    { name: 'Gold', label: isTr ? 'Altın' : 'Gold', bg: 'radial-gradient(circle at 30% 30%, #a16207, #422006)' },
  ];

  const eyeColors = [
    { name: 'Mint', label: isTr ? 'Nane' : 'Mint', hex: '#a7f3d0' },
    { name: 'White', label: isTr ? 'Beyaz' : 'White', hex: '#ffffff' },
    { name: 'Blue', label: isTr ? 'Mavi' : 'Blue', hex: '#7dd3fc' },
    { name: 'Pink', label: isTr ? 'Pembe' : 'Pink', hex: '#f9a8d4' },
    { name: 'Purple', label: isTr ? 'Mor' : 'Purple', hex: '#c4b5fd' },
    { name: 'Yellow', label: isTr ? 'Sarı' : 'Yellow', hex: '#fef08a' },
  ];

  const bodyHex = (ROBO_BODY_PALETTE[settings.bodyColor || 'Night'] || ROBO_BODY_PALETTE.Night).hex;
  const stageGlow = getOutfitStageGlow(previewOutfit, bodyHex);
  const particleTheme =
    previewOutfit === 'Santa'
      ? 'theme-snow'
      : previewOutfit === 'Sakura'
        ? 'theme-sakura'
        : previewOutfit === 'TrFlag'
          ? 'theme-crimson'
          : previewOutfit === 'Witch'
            ? 'theme-violet'
            : '';

  return (
    <div className="settings-page-body wardrobe-lg-page">
      <div className="wardrobe-lg-layout">
        {/* Left Awwwards-Style Live Studio Stage */}
        <section className="wardrobe-lg-preview wardrobe-v2-stage">
          <div
            className="wardrobe-lg-preview-glow"
            aria-hidden="true"
            style={{
              background: `radial-gradient(circle at 50% 42%, ${stageGlow} 0%, transparent 68%)`,
              transition: 'background 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
          {particleTheme && (
            <div className={`wardrobe-v2-particles ${particleTheme}`} aria-hidden="true">
              <i /><i /><i /><i /><i /><i />
            </div>
          )}

          <div className="wardrobe-v2-stage-top">
            <span className="wardrobe-v2-eyebrow">Studio</span>
            <span className="wardrobe-v2-live-chip">
              <span
                className={`wardrobe-v2-status-dot ${
                  settings.seasonalOutfits && activeHoliday ? 'is-live' : ''
                }`}
                aria-hidden="true"
              />
              {settings.seasonalOutfits && activeHoliday
                ? activeHoliday.shortLabel[isTr ? 'tr' : 'en']
                : getCountryLabel(detectedCountry, langCode)}
            </span>
          </div>

          <div className="wardrobe-v2-stage-center">
            <div className="wardrobe-v2-avatar-float">
              <BedoWardrobeAvatar
                outfit={previewOutfit}
                size={172}
                eyeHex={settings.eyeColorHex || '#ffffff'}
                bodyColor={settings.bodyColor || 'Night'}
              />
            </div>
            <div className="wardrobe-v2-pedestal" aria-hidden="true" />
          </div>

          <div className="wardrobe-v2-caption">
            <strong>Bedo</strong>
            <span>{getOutfitLabel(previewOutfit, langCode)}</span>
          </div>
        </section>

        {/* Right Options */}
        <div className="wardrobe-lg-options">
          {/* Outfit Catalog Card */}
          <section className="ai-lg-card">
            <div className="wardrobe-v2-head">
              <div className="wardrobe-v2-head-text">
                <strong>{isTr ? 'Kıyafet' : 'Outfit'}</strong>
                <span>
                  {isTr
                    ? 'Üzerine gelerek önizle, tıklayarak adadaki Bedo’ya giydir.'
                    : 'Hover to preview, click to equip on Bedo in the island.'}
                </span>
              </div>
              <div className="wardrobe-v2-segmented" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={category === 'classic'}
                  className={`wardrobe-v2-seg-btn ${category === 'classic' ? 'is-active' : ''}`}
                  onClick={() => setCategory('classic')}
                >
                  {isTr ? 'Klasik' : 'Classic'}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={category === 'seasonal'}
                  className={`wardrobe-v2-seg-btn ${category === 'seasonal' ? 'is-active' : ''}`}
                  onClick={() => setCategory('seasonal')}
                >
                  {isTr ? 'Özel Günler' : 'Special Days'}
                </button>
              </div>
            </div>

            <div className="wardrobe-v2-grid">
              {displayedOutfits.map((item) => {
                const selected = normalizedOutfit === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`wardrobe-v2-tile ${selected ? 'is-selected' : ''}`}
                    onMouseEnter={() => setHoverOutfit(item.id)}
                    onMouseLeave={() => setHoverOutfit(null)}
                    onClick={() => updateSetting({ outfit: item.id })}
                  >
                    {item.region && item.region !== 'GLOBAL' && (
                      <span className="wardrobe-v2-region-tag">{item.region}</span>
                    )}
                    {selected && (
                      <span className="wardrobe-lg-check">
                        <Check size={10} strokeWidth={3} />
                      </span>
                    )}
                    <OutfitIcon
                      outfit={item.id}
                      size={56}
                      bodyColor={settings.bodyColor || 'Night'}
                      eyeHex={settings.eyeColorHex || '#ffffff'}
                    />
                    <strong>{item.label[isTr ? 'tr' : 'en']}</strong>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Body Colour */}
          <section className="ai-lg-card">
            <div className="wardrobe-lg-group-head">
              <strong>{isTr ? 'Gövde Rengi' : 'Body Colour'}</strong>
            </div>
            <div className="wardrobe-lg-spheres">
              {bodyColors.map((b) => (
                <button
                  key={b.name}
                  type="button"
                  className="wardrobe-lg-sphere-item"
                  onClick={() => updateSetting({ bodyColor: b.name })}
                >
                  <span
                    className={`wardrobe-lg-sphere ${
                      settings.bodyColor === b.name ? 'is-selected' : ''
                    }`}
                    style={{ background: b.bg }}
                  />
                  <small>{b.label}</small>
                </button>
              ))}
            </div>
          </section>

          {/* Eye Colour */}
          <section className="ai-lg-card">
            <div className="wardrobe-lg-group-head">
              <strong>{isTr ? 'Göz Rengi' : 'Eye Colour'}</strong>
            </div>
            <div className="wardrobe-lg-spheres">
              {eyeColors.map((ey) => (
                <button
                  key={ey.name}
                  type="button"
                  className="wardrobe-lg-sphere-item"
                  onClick={() =>
                    updateSetting({ eyeColorName: ey.name, eyeColorHex: ey.hex })
                  }
                >
                  <span
                    className={`wardrobe-lg-sphere ${
                      (settings.eyeColorHex || '#ffffff').toLowerCase() ===
                      ey.hex.toLowerCase()
                        ? 'is-selected'
                        : ''
                    }`}
                    style={{ background: ey.hex }}
                  />
                  <small>{ey.label}</small>
                </button>
              ))}
            </div>
          </section>

          {/* Country-Aware Special Days Card */}
          <section className="ai-lg-card">
            <div className="settings-row no-border">
              <div className="row-left-with-icon">
                <div className="stat-icon-sq amber">
                  <Calendar size={15} />
                </div>
                <div className="row-text-col">
                  <strong>
                    {isTr ? 'Ülkeye özel gün kıyafetleri' : 'Country holiday outfits'}
                  </strong>
                  <span>
                    {isTr
                      ? 'Seçtiğin ülkedeki bayram ve milli günlerde Bedo otomatik hazırlanır.'
                      : 'Bedo automatically dresses up for your country’s national holidays and special days.'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className={`settings-switch ${settings.seasonalOutfits ? 'on' : ''}`}
                onClick={() =>
                  updateSetting({ seasonalOutfits: !settings.seasonalOutfits })
                }
                aria-label={isTr ? 'Ülkeye özel gün kıyafetleri' : 'Country holiday outfits'}
              >
                <i />
              </button>
            </div>

            <div className="wardrobe-v2-country-row">
              <div className="row-left-with-icon">
                <div className="stat-icon-sq blue">
                  <Globe size={15} />
                </div>
                <div className="row-text-col">
                  <strong>{isTr ? 'Ülke / Bölge' : 'Country / Region'}</strong>
                  <span>
                    {countryPref === 'AUTO'
                      ? isTr
                        ? `Algılanan: ${getCountryLabel(detectedCountry, langCode)}`
                        : `Detected: ${getCountryLabel(detectedCountry, langCode)}`
                      : getCountryLabel(detectedCountry, langCode)}
                  </span>
                </div>
              </div>
              <select
                className="wardrobe-v2-select"
                value={countryPref}
                onChange={(e) => updateSetting({ countryCode: e.target.value })}
                aria-label={isTr ? 'Ülke seç' : 'Select country'}
              >
                {COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label[isTr ? 'tr' : 'en']}
                  </option>
                ))}
              </select>
            </div>

            {/* Upcoming Special Days Strip */}
            <div className="wardrobe-v2-upcoming">
              {upcomingHolidays.map((h) => {
                const isActiveToday = h.daysUntil === 0;
                return (
                  <button
                    key={h.id}
                    type="button"
                    className={`wardrobe-v2-holiday-card ${isActiveToday ? 'is-active' : ''}`}
                    onMouseEnter={() => setHoverOutfit(h.outfit)}
                    onMouseLeave={() => setHoverOutfit(null)}
                    onClick={() => updateSetting({ outfit: h.outfit })}
                    title={h.label[isTr ? 'tr' : 'en']}
                  >
                    <OutfitIcon
                      outfit={h.outfit}
                      size={32}
                      bodyColor={settings.bodyColor || 'Night'}
                      eyeHex={settings.eyeColorHex || '#ffffff'}
                    />
                    <div className="wardrobe-v2-holiday-meta">
                      <strong>{h.shortLabel[isTr ? 'tr' : 'en']}</strong>
                      <small>
                        {isActiveToday
                          ? isTr
                            ? 'Bugün aktif'
                            : 'Active today'
                          : isTr
                            ? `${h.daysUntil} gün kaldı`
                            : `In ${h.daysUntil}d`}
                      </small>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
