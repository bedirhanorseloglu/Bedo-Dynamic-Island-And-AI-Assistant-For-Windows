import React, { useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import HeroClock from '../../HeroClock';
import { RealExpandedIsland, RealIslandShowcaseHost } from '../whats-new/RealIslandShowcaseHost';
import { resolveRoboAppearance } from '../../roboAppearance.mjs';
import { isLightTheme, resolveGlassStyle } from '../../theme/themeState.mjs';
import { previewFonts } from '../../settings/typographyPreview.mjs';
import {
  TEXT_FONT_OPTIONS, CLOCK_FONT_OPTIONS, DEFAULT_TEXT_FONT_INDEX, DEFAULT_CLOCK_FONT_INDEX,
} from '../../typography';
import './typography-page.css';

function FontPreview({ settings, langCode, text, clock, trying }) {
  const tr = langCode === 'tr';
  const light = isLightTheme(settings.theme);
  const appearance = resolveRoboAppearance(settings);
  const glass = resolveGlassStyle(settings.theme, settings.islandSeeThrough);
  return (
    <aside className="font-sample">
      <div className="font-island" inert style={{
        '--font-family-ui': text.family,
        '--font-family-label': text.family,
        '--font-family-number': clock.family,
        '--clock-number-font': clock.family,
        '--sample-opacity': glass['--island-bg-opacity'],
        '--glass-density': glass['--glass-density'],
      }}>
        <RealIslandShowcaseHost langCode={langCode} lightBackdrop={light} designHeight={302}>
          <RealExpandedIsland {...appearance} countryCode={settings.countryCode} blinkingEnabled={false}
            isLight={light} langCode={langCode}>
            <div className="home-view is-layout-classic">
              <HeroClock key={clock.id} timeStr="09:41" sizePercent={100}
                color={light ? '#152235' : '#ffffff'} fontIndex={CLOCK_FONT_OPTIONS.indexOf(clock)} />
            </div>
          </RealExpandedIsland>
        </RealIslandShowcaseHost>
      </div>
      <div className="font-specimen">
        <span>{trying ? (tr ? 'Önizleme' : 'Preview') : (tr ? 'Seçili' : 'Selected')}</span>
        <div key={text.id} style={{ fontFamily: text.family }}>
          <strong>{tr ? 'Günaydın, bugün ne yapalım?' : 'Good morning, what shall we do?'}</strong>
          <p>{tr ? 'Öğleden sonra küçük bir yürüyüş.' : 'A short walk in the afternoon.'}</p>
        </div>
        <div className="font-pair"><span>{text.name}</span><span>{clock.name}</span></div>
      </div>
    </aside>
  );
}

export default function TypographyPage({ settings = {}, langCode, textFontIndex, numberFontIndex, selectTextFont, selectNumberFont }) {
  const tr = langCode === 'tr';
  const [kind, setKind] = useState('text');
  const [sample, setSample] = useState(null);
  const numeric = kind === 'clock';
  const options = numeric ? CLOCK_FONT_OPTIONS : TEXT_FONT_OPTIONS;
  const selected = numeric ? numberFontIndex : textFontIndex;
  const active = previewFonts(textFontIndex, numberFontIndex, sample);
  const isDefault = textFontIndex === DEFAULT_TEXT_FONT_INDEX && numberFontIndex === DEFAULT_CLOCK_FONT_INDEX;
  const labels = { text: tr ? 'Arayüz' : 'Interface', clock: tr ? 'Saat ve sayılar' : 'Clock and numbers' };

  return (
    <div className="settings-page-body font-page">
      <div className="font-layout">
        <div className="font-overview">
          <FontPreview {...active} settings={settings} langCode={langCode} trying={sample != null && sample.index !== selected} />
          <p className="font-help">{tr ? 'Denemek için üzerine gel, uygulamak için tıkla.' : 'Hover to preview, click to apply.'}</p>
          <button type="button" className="font-reset" disabled={isDefault} onClick={() => {
            setSample(null);
            selectTextFont(DEFAULT_TEXT_FONT_INDEX);
            selectNumberFont(DEFAULT_CLOCK_FONT_INDEX);
          }}><RotateCcw size={14}/>{tr ? 'İki yazı tipini de sıfırla' : 'Reset both fonts'}</button>
        </div>
        <section className="font-picker">
          <div className="bedo-theme-segmented" role="group" aria-label={tr ? 'Yazı tipi grubu' : 'Font category'}>
            {Object.entries(labels).map(([id, label]) => (
              <button type="button" key={id} className={`bedo-theme-seg-btn ${kind === id ? 'is-active' : ''}`}
                aria-pressed={kind === id} onClick={() => { setSample(null); setKind(id); }}>{label}</button>
            ))}
          </div>
          <div key={kind} className="settings-card font-choices" role="group" aria-label={labels[kind]}>
            {options.map((font, index) => (
              <button type="button" key={font.id} aria-label={font.name} aria-pressed={selected === index}
                onMouseEnter={() => setSample({ kind, index })} onMouseLeave={() => setSample(null)}
                onFocus={e => { if (e.target.matches(':focus-visible')) setSample({ kind, index }); }}
                onBlur={() => setSample(null)}
                onClick={() => { (numeric ? selectNumberFont : selectTextFont)(index); setSample(null); }}>
                <span aria-hidden="true" style={{ fontFamily: font.family, fontWeight: font.weight || 550 }}>
                  {numeric ? '09:41' : 'Aa'}
                </span>
                <strong>{font.name}</strong>
                {selected === index && <Check size={16} strokeWidth={2.5}/>}
              </button>
            ))}
          </div>
          <small>{tr ? 'Kod ve teknik değerlerde JetBrains Mono kullanılır.' : 'Code and technical values use JetBrains Mono.'}</small>
        </section>
      </div>
    </div>
  );
}
