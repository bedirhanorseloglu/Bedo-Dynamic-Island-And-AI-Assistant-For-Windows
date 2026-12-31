import React, { useState } from 'react';
import { ChevronDown, CirclePlay, Languages, Keyboard, Power, ShieldCheck, SunMoon, Volume2, Blend, RotateCcw } from 'lucide-react';
import { languageLabel } from '../../i18n';
import { generalShortcuts, generalMatcher } from '../../settings/generalShortcuts.mjs';
import { wardrobeState } from '../../wardrobe/wardrobeState.mjs';
import BedoLogoMark from '../BedoLogoMark';
import { normalizeSeeThrough } from '../../theme/themeState.mjs';
import ThemeSelector from '../theme/ThemeSelector';
import './general-page.css';

function Row({ icon: Icon, mark, title, hint, children }) {
  return (
    <div className="settings-row">
      <div className="row-left-with-icon">
        <div className="general-symbol" aria-hidden="true">{mark || <Icon size={17} />}</div>
        <div className="row-text-col">
          <strong>{title}</strong>
          {hint && <span>{hint}</span>}
        </div>
      </div>
      {children}
    </div>
  );
}

export default function GeneralPage({ query = '', settings, updateSetting, langCode, t, setOnboardingStep, setShowOnboarding }) {
  const tr = langCode === 'tr';
  const [open, setOpen] = useState(false);
  const { appearance } = wardrobeState(settings);
  const transparency = normalizeSeeThrough(settings.islandSeeThrough);
  const percent = new Intl.NumberFormat(tr ? 'tr' : 'en', { style: 'percent' }).format(transparency / 100);
  const glassLabel = tr ? 'Cam saydamlığı' : 'Glass transparency';
  const languageTitle = tr ? 'Uygulama dili' : 'App language';
  const matches = generalMatcher(query);
  const shortcuts = generalShortcuts(langCode);
  const keyTitle = tr ? 'Klavye kısayolları' : 'Keyboard shortcuts';
  const matchingKeys = shortcuts.filter(row => matches(keyTitle, row.label, ...row.keys));
  const searching = Boolean(query.trim());
  const expanded = searching || open;
  const tours = [tr ? 'Karşılama ekranı' : 'Welcome screen', tr ? 'Ada turunu başlat' : 'Start Island tour'];

  function toggle(name, title, props) {
    if (name !== 'globalShortcutsEnabled' && !matches(title, props.hint)) return null;
    const checked = settings[name] !== false;
    return (
      <Row title={title} {...props}>
        <button type="button" role="switch" aria-label={title} aria-checked={checked}
          className={`settings-switch ${checked ? 'on' : ''}`}
          onClick={() => updateSetting({ [name]: !checked })}><i /></button>
      </Row>
    );
  }

  return (
    <div className="settings-page-body general-page">
      <section className="settings-card" aria-label={tr ? 'Dil ve görünüm' : 'Language and appearance'}>
        {matches(languageTitle, 'Türkçe English') && <Row icon={Languages} title={languageTitle}>
          <div className="bedo-theme-segmented settings-language" role="group" aria-label={languageTitle}>
            {['Türkçe', 'English'].map(language => {
              const selected = languageLabel(settings.language) === language;
              return (
                <button key={language} type="button" aria-pressed={selected}
                  className={`bedo-theme-seg-btn ${selected ? 'is-active' : ''}`}
                  onClick={() => updateSetting({ language })}>{language}</button>
              );
            })}
          </div>
        </Row>}
        {matches(t('settings.general.themeTitle'), 'Açık Koyu Light Dark') && <Row icon={SunMoon} title={t('settings.general.themeTitle')}>
          <ThemeSelector theme={settings.theme} langCode={langCode} onChange={theme => updateSetting({ theme })} />
        </Row>}
        {matches(glassLabel, 'Liquid Glass Ada Island') && <Row icon={Blend} title={glassLabel} hint={tr ? 'Ada, bildirimler, göstergeler ve Ayarlar' : 'Island, notifications, indicators and Settings'}>
          <div className="slider-with-val">
            <input type="range" min="0" max="100" aria-label={glassLabel} aria-valuetext={percent}
              value={transparency} onChange={e => updateSetting({ islandSeeThrough: e.target.valueAsNumber })} />
            <output>{percent}</output>
          </div>
        </Row>}
      </section>

      <section className="settings-card" aria-label={tr ? 'Davranış' : 'Behavior'}>
        {toggle('startWithWindows', tr ? 'Windows ile başlat' : 'Start with Windows', { icon: Power })}
        {toggle('soundEffects', t('settings.general.soundEffects'), { icon: Volume2 })}
        {toggle('bedoEnableWake', tr ? '“Hey Bedo” ile uyandır' : 'Listen for “Hey Bedo”', {
          mark: <BedoLogoMark appearance={appearance} variant="wardrobe" size={48} />,
          hint: tr ? 'Sesle uyandırma bellek kullanımını artırabilir.' : 'Voice activation may increase memory use.',
        })}
      </section>

      {matchingKeys.length > 0 && <section className="settings-card general-keys">
        {toggle('globalShortcutsEnabled', keyTitle, {
          icon: Keyboard,
          hint: settings.globalShortcutsEnabled === false
            ? (tr ? 'Kısayollar kapalı.' : 'Shortcuts are off.')
            : (tr ? 'Diğer uygulamalarda da çalışır.' : 'Also available in other apps.'),
        })}
        {!searching && <button type="button" className="general-disclosure" aria-expanded={expanded}
          aria-controls="general-shortcuts" onClick={() => setOpen(!open)}>
          {expanded ? (tr ? 'Kısayolları gizle' : 'Hide shortcuts') : (tr ? 'Kısayolları göster' : 'Show shortcuts')}
          <ChevronDown size={15} />
        </button>}
        <div id="general-shortcuts" aria-hidden={!expanded}>
          <div>
            {matchingKeys.map(({ label, keys }) => (
              <div className="general-key-row" key={label}>
                <span>{label}</span>
                <span>{keys.map(key => <kbd key={key}>{key}</kbd>)}</span>
              </div>
            ))}
          </div>
        </div>
      </section>}

      <section className="settings-card">
        {toggle('telemetryEnabled', tr ? 'Anonim istatistikleri paylaş' : 'Share anonymous statistics', {
          icon: ShieldCheck,
          hint: tr ? 'Bedo’nun sürüm ve güncelleme bilgilerini paylaşır.' : 'Shares Bedo version and update information.',
        })}
      </section>
      <div className="general-tours">
        {matches(tours[0]) && <button type="button" onClick={() => { setOnboardingStep(1); setShowOnboarding(true); }}>
          <RotateCcw size={15} />{tours[0]}
        </button>}
        {matches(tours[1]) && <button type="button" onClick={() => updateSetting({ replayIslandTour: Date.now(), islandTourCompleted: false })}>
          <CirclePlay size={16} />{tours[1]}
        </button>}
      </div>
      <p role="status" className="general-empty">{tr ? 'Bu aramayla eşleşen ayar yok.' : 'No matching settings.'}</p>
    </div>
  );
}
