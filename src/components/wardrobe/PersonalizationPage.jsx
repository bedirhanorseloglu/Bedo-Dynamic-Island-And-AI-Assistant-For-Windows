import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { ChevronRight } from 'lucide-react';
import RoboEyes from '../../RoboEyes';
import BedoLogoMark from '../BedoLogoMark';
import { RealIslandShowcaseHost } from '../whats-new/RealIslandShowcaseHost';
import { wardrobeState } from '../../wardrobe/wardrobeState.mjs';
import { getOutfitLabel } from '../../wardrobe/outfitCatalog.mjs';
import { expressions, behaviors } from '../../wardrobe/personalization.mjs';
import ColorPalette from './ColorPalette';
import './closet.css';
import './personalization.css';

export default function PersonalizationPage({ settings, updateSetting, langCode, onWardrobe }) {
  const isTr = langCode === 'tr';
  const { appearance, current } = wardrobeState(settings);
  const [mood, setMood] = useState('');
  const [visible, setVisible] = useState(false);
  const stage = useRef(null);
  const timer = useRef(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    let inView = false;
    const sync = () => setVisible(inView && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      sync();
    });
    observer.observe(stage.current);
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearTimeout(timer.current);
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  function reactTo(id) {
    clearTimeout(timer.current);
    setMood(id);
    window.twocode?.triggerIslandEmotion?.(id);
    timer.current = setTimeout(() => setMood(''), 3200);
  }

  return (
    <div className="settings-page-body closet persona" style={appearance.cssVars}>
      <section className="closet-panel closet-hero">
        <div className="persona-model">
          <div ref={stage} className="persona-stage">
            <RealIslandShowcaseHost centered designWidth={176} designHeight={110} langCode={langCode}>
              {visible && <div className="persona-face">
                <RoboEyes mood={mood || 'normal'} trackCursor={false}
                  blinkingEnabled={!reduced && settings.blinkingEnabled !== false}
                  outfit={current} seasonalOutfits={appearance.seasonalOutfits} countryCode={settings.countryCode} />
              </div>}
            </RealIslandShowcaseHost>
          </div>
          <button type="button" className="persona-wardrobe" onClick={onWardrobe}
            title={getOutfitLabel(current, isTr ? 'tr' : 'en')}>
            <BedoLogoMark appearance={appearance} size={24} variant="wardrobe" />
            {isTr ? 'Gardırop' : 'Wardrobe'} <ChevronRight size={13} />
          </button>
        </div>
        <ColorPalette {...{ appearance, isTr, updateSetting }} />
      </section>
      <section className="persona-moods">
        <h2>{isTr ? 'İfadeler' : 'Expressions'}</h2>
        <div className="persona-grid">
          {expressions.map(([id, tr, en]) => (
            <button type="button" key={id} aria-pressed={mood === id}
              onClick={() => reactTo(id)}>{isTr ? tr : en}</button>
          ))}
        </div>
      </section>
      <section className="closet-panel persona-options">
        {behaviors.map(([key, tr, en]) => {
          const enabled = settings[key] !== false;
          const label = isTr ? tr : en;
          return (
            <div key={key} className="closet-row">
              <strong>{label}</strong>
              <button type="button" role="switch" className={'settings-switch' + (enabled ? ' on' : '')}
                aria-checked={enabled} aria-label={label} onClick={() => updateSetting({ [key]: !enabled })}><i /></button>
            </div>
          );
        })}
      </section>
    </div>
  );
}
