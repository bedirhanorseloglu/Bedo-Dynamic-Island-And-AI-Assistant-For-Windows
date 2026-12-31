import React from 'react';
import { Gamepad2, Monitor, Sun } from 'lucide-react';
import IslandSample from './IslandSample';
import SystemHudLayer from '../island/SystemHudLayer';
import { RealIslandShowcaseHost } from '../whats-new/RealIslandShowcaseHost';
import { isLightTheme, resolveGlassStyle } from '../../theme/themeState.mjs';
import { createTranslator } from '../../i18n';
import { gamePreviewMode } from '../../settings/gameProfiles.mjs';

export default function GamePreview({ settings, langCode, scene, select }) {
  const l = (tr, en) => langCode === 'tr' ? tr : en;
  const mode = gamePreviewMode(settings, scene);
  const active = scene !== 'desktop' && settings.gameOptEnabled !== false;
  const effects = [
    'game-scene',
    mode === 'hidden' && 'game-mode-hide-island',
    (mode === 'hidden' || (active && mode === 'idle' && settings.gameOptPauseAnimations !== false)) && 'game-mode-pause-anims',
    active && settings.gameOptDisableBlur !== false && 'game-mode-no-blur',
  ].filter(Boolean).join(' ');
  const message = scene === 'desktop' ? l('Masaüstünde ada', 'Island on desktop')
    : scene === 'brightness' ? mode === 'hud' ? l('Oyun sırasında parlaklık', 'Brightness during play')
      : l('Oyunda göstergeler kapalı', 'In-game indicators are off')
    : settings.gameOptEnabled === false ? l('Otomatik optimizasyon kapalı', 'Automatic optimization is off')
    : mode === 'hidden' ? l('Oyunda ada gizlenir', 'Island hidden during play')
    : l('Oyunda ada görünür', 'Island visible during play');
  const scenes = [
    ['desktop', Monitor, l('Masaüstü', 'Desktop')],
    ['game', Gamepad2, l('Oyun', 'Game')],
    ['brightness', Sun, l('Parlaklık', 'Brightness')],
  ];
  return (
    <section className="game-preview">
      <div className={effects} inert>
        {mode === 'hud' ? (
          <RealIslandShowcaseHost langCode={langCode} designWidth={350} designHeight={95}
            lightBackdrop={isLightTheme(settings.theme)}>
            <div className={`notch-morph-shell state-hud size-normal style-${settings.islandStyle === 'Floating' ? 'floating' : 'attached'}`}
              style={resolveGlassStyle(settings.theme, settings.islandSeeThrough)}>
              <SystemHudLayer hudOverlay={{ type: 'brightness', value: 75 }} islandMode="hud" t={createTranslator(langCode)}/>
            </div>
          </RealIslandShowcaseHost>
        ) : <IslandSample settings={settings} expanded={false} langCode={langCode}/>}
      </div>
      <div className="game-caption" role="status">{message}</div>
      <div className="game-scenes" role="group" aria-label={l('Önizleme', 'Preview')}>
        {scenes.map(([key, Icon, label]) => (
          <button type="button" key={key} aria-pressed={scene === key} onClick={() => select(key)}>
            <Icon size={14}/>{label}
          </button>
        ))}
      </div>
    </section>
  );
}
