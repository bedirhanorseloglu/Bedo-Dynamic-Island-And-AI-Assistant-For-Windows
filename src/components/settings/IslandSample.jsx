import React, { useEffect, useState } from 'react';
import { RealExpandedIsland, RealIslandShowcaseHost } from '../whats-new/RealIslandShowcaseHost';
import { useShellMotion } from '../island/useShellMotion';
import RestingSlot from '../island/RestingSlot';
import RoboEyes from '../../RoboEyes';
import HeroClock from '../../HeroClock';
import { resolveRoboAppearance } from '../../roboAppearance.mjs';
import { isLightTheme, resolveGlassStyle } from '../../theme/themeState.mjs';
import { computeOptimalIdleWidth, computeOptimalIslandScale } from '../../islandScale.mjs';
import { restingSlot } from '../../island/restingSlots.mjs';
import { getLocale } from '../../i18n';
import { formatIslandClock } from '../../island/clockDisplay.mjs';
import { CLOCK_STORAGE_KEY } from '../../typography';

const evening = new Date(2026, 0, 1, 18, 30);

export default function IslandSample({ settings, expanded, langCode, numberFontIndex, children, topbarExtra }) {
  const [clock24, setClock24] = useState(() => {
    try { return JSON.parse(localStorage.getItem(CLOCK_STORAGE_KEY) || '{}').clock24Hour !== false; }
    catch { return true; }
  });
  useEffect(() => {
    const syncClock = (event) => {
      if (event.key !== CLOCK_STORAGE_KEY) return;
      try { setClock24(JSON.parse(event.newValue || '{}').clock24Hour !== false); }
      catch { /* Keep the last valid preference. */ }
    };
    window.addEventListener('storage', syncClock);
    return () => window.removeEventListener('storage', syncClock);
  }, []);
  const clock = formatIslandClock(evening, settings.clockFormat, clock24);
  const light = isLightTheme(settings.theme);
  const appearance = resolveRoboAppearance(settings);
  const mode = expanded ? 'expanded' : 'idle';
  const motion = useShellMotion(mode);
  const leftSlot = restingSlot(settings.leftOfRobo);
  const rightSlot = restingSlot(settings.rightOfRobo);
  const left = leftSlot !== 'Nothing';
  const right = rightSlot !== 'Nothing';
  const eyes = settings.roboEyesVisible !== false;
  const screenWidth = globalThis.window?.screen?.width;
  const width = computeOptimalIdleWidth({ screenWidth, roboEyesVisible: eyes,
    hasLeftRestingSlot: left, hasRightRestingSlot: right });
  const scale = computeOptimalIslandScale({ screenWidth, islandSize: settings.islandSize });
  const slot = key => <RestingSlot slotKey={key} clock={clock} batteryPercent={80} batteryCharging date={evening} locale={getLocale(langCode)} unreadCount={3}/>;
  const shellPreview = {
    motion,
    classes: [
      'state-' + mode, settings.islandStyle === 'Floating' ? 'style-floating' : 'style-attached',
      'size-' + (settings.islandSize || 'Normal').toLowerCase(),
      left || right ? 'has-resting-slots' : '', motion ? 'is-morphing' : '',
      settings.islandSeeThrough >= 10 ? 'is-see-through' : '',
    ].join(' '),
    style: {
      ...resolveGlassStyle(settings.theme, settings.islandSeeThrough),
      '--collapsed-base-w': width + 'px', '--island-scale': scale,
    },
    idleLayer: expanded ? null : (
      <div className="morph-layer layer-idle is-visible">
        <div className={`idle-resting-row ${left || right ? 'has-slots' : ''}`}>
          {slot(leftSlot)}
          {eyes ? <div className="idle-eyes-center">
            <RoboEyes size="normal" trackCursor={false} blinkingEnabled={false}
              countryCode={settings.countryCode} outfit={appearance.outfit} seasonalOutfits={appearance.seasonalOutfits}/>
          </div> : !left && !right && <span className="idle-minimal-bar"/>}
          {slot(rightSlot)}
        </div>
      </div>
    ),
  };
  return (
    <div className="island-sample" inert>
      <RealIslandShowcaseHost designWidth={expanded ? 716 : 300} designHeight={expanded ? 310 : 80}
        lightBackdrop={light} langCode={langCode}>
        <RealExpandedIsland {...appearance} shellPreview={shellPreview} topbarExtra={topbarExtra} countryCode={settings.countryCode}
          langCode={langCode} isLight={light} blinkingEnabled={false}>
          {children ?? <div className="home-view is-layout-classic">
            <HeroClock timeStr={clock.time} suffix={clock.suffix} sizePercent={100}
              color={light ? '#152235' : '#ffffff'} fontIndex={numberFontIndex}/>
          </div>}
        </RealExpandedIsland>
      </RealIslandShowcaseHost>
    </div>
  );
}
