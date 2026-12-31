import React, { useState } from 'react';
import { Check, ChevronLeft } from 'lucide-react';
import BedoLogoMark from '../BedoLogoMark.jsx';
import SpecialDays from './SpecialDays.jsx';
import { getOutfitDefinition, getOutfitLabel, getOutfitsByCategory } from '../../wardrobe/outfitCatalog.mjs';
import { wardrobeState } from '../../wardrobe/wardrobeState.mjs';
import { OutfitIcon, getOutfitStageGlow } from './OutfitVector.jsx';
import ColorPalette from './ColorPalette.jsx';
import './closet.css';
import './wardrobe-browser.css';

const groups = {
  classic: { tr: 'Klasik', en: 'Classic' },
  characters: { tr: 'Karakterler', en: 'Characters' },
  seasonal: { tr: 'Özel günler', en: 'Special days' },
};

export default function WardrobeView({ settings, updateSetting, langCode, onBack }) {
  const isTr = langCode === 'tr';
  const lang = isTr ? 'tr' : 'en';
  const [chosenCategory, setCategory] = useState(null);
  const [preview, setPreview] = useState(null);
  const now = new Date();
  const { appearance, saved, current, holiday, country } = wardrobeState(settings, preview, now);
  const category = chosenCategory ?? saved.category;
  const { outfit, bodyColor, eyeColorHex } = appearance;
  const glow = getOutfitStageGlow(outfit, bodyColor === 'Night' ? '#98baff' : appearance.bodyHex);
  const galleryLabel = isTr ? 'Kıyafetler' : 'Outfits';

  const trying = preview && preview !== current;

  function tryOn(id, categoryOverride) {
    return {
      onMouseEnter: () => setPreview(id),
      onMouseLeave: () => setPreview(null),
      onFocus: e => { if (e.target.matches(':focus-visible')) setPreview(id); },
      onBlur: () => setPreview(null),
      onClick: () => {
        updateSetting({ outfit: id });
        setPreview(null);
        setCategory(categoryOverride || getOutfitDefinition(id).category);
      },
    };
  }

  return (
    <div className="settings-page-body closet wardrobe-browser">
      <aside className="wardrobe-summary">
        <button type="button" className="wardrobe-back" onClick={onBack}>
          <ChevronLeft size={15} />{isTr ? 'Bedo’ya dön' : 'Back to Bedo'}
        </button>
        <div className="closet-panel">
          <div className="closet-stage" style={{ '--glow': glow }}>
            <div key={outfit} className="closet-model">
              <BedoLogoMark appearance={appearance} variant="wardrobe" size={176} />
            </div>
            <strong>{getOutfitLabel(outfit, lang)}</strong>
            <span>{trying ? (isTr ? 'Önizleme' : 'Preview')
              : holiday ? holiday.shortLabel[lang] : (isTr ? 'Adada' : 'On the Island')}</span>
          </div>
          <ColorPalette appearance={appearance} isTr={isTr} updateSetting={updateSetting} />
        </div>
      </aside>

      <section className="closet-gallery">
        <div className="closet-tabs" role="group" aria-label={galleryLabel}>
          {Object.entries(groups).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={category === id}
              onClick={() => { setCategory(id); setPreview(null); }}>{label[lang]}</button>
          ))}
        </div>
        <div className="wardrobe-items" key={category}>
          {holiday && (
            <p role="status" className="wardrobe-status">
              {isTr
                ? `Bugün adada ${getOutfitLabel(current, lang)} var. Kayıtlı seçimin ${saved.label.tr}.`
                : `Today the Island shows ${getOutfitLabel(current, lang)}. Your saved choice is ${saved.label.en}.`}
            </p>
          )}
          {category === 'seasonal' ? (
            <SpecialDays {...{ settings, country, holiday, now, lang, saved, appearance, updateSetting, tryOn }} />
          ) : (
            <div className="closet-grid">
              {getOutfitsByCategory(category).map(item => (
                <button type="button" key={item.id} aria-pressed={saved.id === item.id} {...tryOn(item.id)}>
                  <OutfitIcon outfit={item.id} size={72} bodyColor={bodyColor} eyeHex={eyeColorHex} />
                  <span>{item.label[lang]}</span>
                  {saved.id === item.id && <i><Check size={11} strokeWidth={3.5} /></i>}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
