import React, { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import BedoLogoMark from '../BedoLogoMark';
import { RELEASES } from '../../releases/releasesData.mjs';
import { getPreviewSlides } from '../../releases/previewCatalog.mjs';
import { pickLocalizedText } from '../../releases/whatsNewViewModel.mjs';
import WhatsNewVisualStage from './WhatsNewVisualStage';
import './release-showcase-canvas.css';
import './desktop-preview.css';

const params = new URLSearchParams(window.location.search);
const desktop = params.get('display') === 'desktop';
const version = params.get('version') || RELEASES[0].version;
const langCode = params.get('lang') === 'tr' ? 'tr' : 'en';
const slides = getPreviewSlides(RELEASES, version);
const appearance = {
  outfit: params.get('outfit'),
  seasonalOutfits: params.get('seasonalOutfits') === 'true',
  bodyColor: params.get('bodyColor'),
  eyeColorHex: params.get('eyeColorHex'),
};

export default function ReleaseShowcaseCanvas() {
  const [{ index, run }, select] = useState({ index: 0, run: 0 });
  useEffect(() => {
    window.__SHOWCASE__ = { version, langCode, presets: slides.map(item => item.preset) };
    window.__SET_SHOWCASE_SLIDE__ = i => {
      if (!Number.isInteger(i) || !slides[i]) throw new RangeError('Unknown slide ' + i);
      flushSync(() => select(state => ({ index: i, run: state.run + 1 })));
    };
    return () => {
      delete window.__SHOWCASE__;
      delete window.__SET_SHOWCASE_SLIDE__;
    };
  }, []);
  const current = slides[index];
  return (
    <div className={desktop ? "rsc-root desktop-preview" : "rsc-root"}>
      <div className="rsc-ambient-top" />
      <div className="rsc-card">
        {!desktop && <div className="rsc-header">
          <div className="rsc-brand">
            <BedoLogoMark size={20} appearance={appearance} />
            <span className="rsc-brand-name">Bedo</span>
            <span className="rsc-version-pill">v{version}</span>
          </div>
          <div className="rsc-pips">
            {slides.map((item, i) => <span key={item.id}
              className={'rsc-pip ' + (i === index ? 'is-active' : i < index ? 'is-done' : '')} />)}
          </div>
        </div>}
        <div className="rsc-viewport">
          <WhatsNewVisualStage key={run} preset={current.preset} appearance={appearance} langCode={langCode} capture />
        </div>
        <div className="rsc-footer">
          <div className="rsc-copy">
            <h1 className="rsc-title">{pickLocalizedText(current.title, langCode)}</h1>
            <p className="rsc-subtitle">{pickLocalizedText(current.subtitle, langCode)}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
