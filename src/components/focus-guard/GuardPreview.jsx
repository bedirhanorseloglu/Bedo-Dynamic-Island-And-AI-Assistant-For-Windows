import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { RealExpandedIsland, RealIslandShowcaseHost } from '../whats-new/RealIslandShowcaseHost';
import { resolveRoboAppearance } from '../../roboAppearance.mjs';
import { isLightTheme, resolveGlassStyle } from '../../theme/themeState.mjs';
import GuardPrompt from './GuardPrompt';

export default function GuardPreview({ settings, langCode, appLabel, wait, leave }) {
  const [seconds, setSeconds] = useState(wait);
  const [playing, setPlaying] = useState(false);
  const [visible, setVisible] = useState(false);
  const host = useRef(null);
  const light = isLightTheme(settings.theme);
  useEffect(() => {
    let inside = true;
    const update = () => setVisible(inside && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      inside = entry.isIntersecting;
      update();
    });
    observer.observe(host.current);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  useEffect(() => {
    if (!visible || !playing || seconds <= 0) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds, playing, visible]);
  const tr = langCode === 'tr';
  return (
    <div ref={host} className="guard-preview">
      <div className="guard-stage" inert>
        <RealIslandShowcaseHost langCode={langCode} designHeight={300} lightBackdrop={light} ambientRgb="92, 173, 161">
          <RealExpandedIsland {...resolveRoboAppearance(settings)} langCode={langCode}
            blinkingEnabled={false} countryCode={settings.countryCode} isLight={light}
            shellPreview={{
              classes: 'state-expanded size-normal ' + (settings.islandStyle === 'Floating' ? 'style-floating' : 'style-attached'),
              style: resolveGlassStyle(settings.theme, settings.islandSeeThrough),
            }}
            overlay={<GuardPrompt appLabel={appLabel} secondsLeft={seconds} totalSec={wait} leaveMin={leave} langCode={langCode}/>}/>
        </RealIslandShowcaseHost>
      </div>
      <button type="button" className="guard-pill" onClick={() => { setSeconds(wait); setPlaying(true); }}>
        <RotateCcw size={14}/>{playing ? (tr ? 'Yeniden oynat' : 'Replay') : (tr ? 'Molayı dene' : 'Preview pause')}
      </button>
    </div>
  );
}
