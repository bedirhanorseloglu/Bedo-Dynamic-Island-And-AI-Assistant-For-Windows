import React, { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { activeGameProfile, gameOptions, gameProfiles } from '../../settings/gameProfiles.mjs';
import GamePreview from './GamePreview';
import './game-optimization.css';

function Option({ label, hint, value, change }) {
  return (
    <div className="settings-row">
      <div className="row-text-col">
        <strong>{label}</strong>
        {hint && <span>{hint}</span>}
      </div>
      <button type="button" className={`settings-switch ${value ? 'on' : ''}`} role="switch"
        aria-checked={value} aria-label={label} onClick={() => change(!value)}><i/></button>
    </div>
  );
}

export default function GameOptimizationPage({ settings, updateSetting, langCode, gameModeLive }) {
  const [scene, select] = useState('desktop');
  const l = (tr, en) => langCode === 'tr' ? tr : en;
  const enabled = settings.gameOptEnabled !== false;
  const options = gameOptions(settings);
  const profile = activeGameProfile(options);
  const profiles = [
    ['light', l('Hafif', 'Light'), l('Ada görünür kalır. Bekleme animasyonları durur.', 'Keep the Island visible and pause idle animations.')],
    ['balanced', l('Dengeli', 'Balanced'), l('Ada gizlenir. Göstergeler ve bildirimler görünür.', 'Hide the Island but keep indicators and alerts.')],
    ['maxfps', l('Maksimum FPS', 'Max FPS'), l('Ada ve uyarılar gizlenir. Bedo dinlemeyi durdurur.', 'Hide the Island and alerts. Pause voice listening.')],
  ];
  const row = (key, label, hint) => (
    <Option label={label} hint={hint} value={options[key]} change={value => {
      updateSetting({ [key]: value });
      if (key === 'gameOptAllowHudAndNotifs') select('brightness');
      if (key === 'gameOptHideIsland' || key === 'gameOptDeepHideWindow') select('game');
    }}/>
  );
  return (
    <div className="settings-page-body game-settings">
      <section className="settings-card">
        <Option label={l('Otomatik optimizasyon', 'Automatic optimization')}
          hint={!enabled ? l('Kapalı. Profil seçtiğinde tekrar açılır.', 'Off. Choosing a preset turns it back on.')
            : gameModeLive ? l('Oyun algılandı. Ayarların uygulanıyor.', 'Game detected. Your settings are active.')
            : l('Tam ekran oyun algılandığında açılır. Masaüstüne dönünce kapanır.', 'Turns on for full-screen games and off when you return to the desktop.')}
          value={enabled} change={value => updateSetting({ gameOptEnabled: value })}/>
      </section>
      <GamePreview settings={settings} langCode={langCode} scene={scene} select={select}/>
      <div className="game-title">
        <strong>{l('Oyun profili', 'Game profile')}</strong>
        {profile === 'custom' && <span>{l('Özel', 'Custom')}</span>}
      </div>
      <div className="game-profiles" role="group" aria-label={l('Oyun profili', 'Game profile')}>
        {profiles.map(([id, label, hint]) => (
          <button type="button" key={id} aria-pressed={profile === id && enabled} onClick={() => {
            updateSetting({ gameOptEnabled: true, ...gameProfiles[id] });
            select('game');
          }}>
            <strong>{label}{profile === id && enabled && <Check size={16}/>}</strong>
            <span>{hint}</span>
          </button>
        ))}
      </div>
      <section className="settings-card">
        {row('gameOptHideIsland', l('Boştayken adayı gizle', 'Hide the idle Island'),
          options.gameOptDeepHideWindow ? l('Pencereyi tamamen gizleme ayarı öncelikli.', 'Full window hiding takes priority.') : null)}
        {row('gameOptAllowHudAndNotifs', l('Göstergelere ve bildirimlere izin ver', 'Allow indicators and notifications'),
          l('Ses, parlaklık, G-Helper ve Windows bildirimlerini kapsar.', 'Includes volume, brightness, G-Helper and Windows notifications.'))}
        {row('gameOptPauseBedoVoice', l('Bedo’nun dinlemesini duraklat', 'Pause voice listening'))}
        <details className="game-advanced">
          <summary>{l('Gelişmiş ayarlar', 'Advanced settings')}<ChevronDown size={16}/></summary>
          {row('gameOptPauseAnimations', l('Bekleme animasyonlarını duraklat', 'Pause idle animations'))}
          {row('gameOptDisableBlur', l('Arka plan bulanıklığını kapat', 'Turn off background blur'))}
          {row('gameOptPauseBackgroundPolling', l('Arka plan kontrollerini duraklat', 'Pause background checks'),
            l('Medya ve pano gibi kaynakların düzenli kontrolünü durdurur.', 'Pause periodic checks for sources such as media and the clipboard.'))}
          {row('gameOptDeepHideWindow', l('Ada penceresini tamamen gizle', 'Hide the entire Island window'),
            l('Ada boştayken Windows pencereyi gizler. İzin verdiğin uyarılarda yeniden görünür.', 'Windows hides the idle window. It reappears for allowed alerts.'))}
        </details>
      </section>
    </div>
  );
}
