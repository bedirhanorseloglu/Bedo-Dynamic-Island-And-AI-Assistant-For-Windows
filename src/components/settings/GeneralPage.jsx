import React from 'react';
import { Eye, SlidersHorizontal } from 'lucide-react';
import { languageLabel } from '../../i18n';
import ThemeSelector from '../theme/ThemeSelector';

export default function GeneralPage({ settings, updateSetting, langCode, t, setOnboardingStep, setShowOnboarding }) {
          const shortcutsEnabled = settings.globalShortcutsEnabled !== false;
          const shortcuts = [
            { label: t('settings.general.openIsland'), keys: 'Ctrl + Alt + T' },
            { label: t('settings.general.tuckIsland'), keys: 'Ctrl + Alt + H' },
            { label: langCode === 'tr' ? 'Bedo ile konuş' : 'Talk to Bedo', keys: 'Ctrl + Alt + Space' },
            { label: t('settings.nav.home'), keys: 'Ctrl + Alt + Shift + 1' },
            { label: t('settings.opt.Music'), keys: 'Ctrl + Alt + Shift + 2' },
            { label: 'Bedo', keys: 'Ctrl + Alt + Shift + 3' },
            { label: langCode === 'tr' ? 'Odak sayacı' : 'Focus timer', keys: 'Ctrl + Alt + Shift + 4' },
            { label: langCode === 'tr' ? 'Notlar' : 'Notes', keys: 'Ctrl + Alt + Shift + 5' },
            { label: langCode === 'tr' ? 'Takvim' : 'Calendar', keys: 'Ctrl + Alt + Shift + 6' },
          ];

          return (
            <div className="settings-page-body general-lg-page">
              {/* Liquid Glass Hero */}
              <section className="general-lg-hero">
                <div className="general-lg-hero-glow" aria-hidden="true" />
                <div className="ai-lg-hero-copy">
                  <span className="general-lg-eyebrow">
                    {langCode === 'tr' ? 'SİSTEM & TERCİHLER' : 'SYSTEM & PREFERENCES'}
                  </span>
                  <h2>
                    {langCode === 'tr' ? 'Genel' : 'General'}{' '}
                    <span>{langCode === 'tr' ? '& Kısayollar' : '& Shortcuts'}</span>
                  </h2>
                  <p>
                    {langCode === 'tr'
                      ? 'Uygulama dili, Windows başlangıç davranışı, ses efektleri ve global klavye kısayollarını yönetin.'
                      : 'Manage app language, Windows startup behaviour, sound effects, and global keyboard shortcuts.'}
                  </p>
                </div>
                <div className="ai-lg-hero-action">
                  <span className={`ai-lg-status-pill ${shortcutsEnabled ? 'is-active' : ''}`}>
                    {shortcutsEnabled
                      ? (langCode === 'tr' ? 'Kısayollar Aktif' : 'Shortcuts Active')
                      : (langCode === 'tr' ? 'Kısayollar Kapalı' : 'Shortcuts Paused')}
                  </span>
                  <button
                    type="button"
                    className="agents-lg-connect-btn"
                    onClick={() => {
                      setOnboardingStep(1);
                      setShowOnboarding(true);
                    }}
                  >
                    <SlidersHorizontal size={14} />
                    <span>{langCode === 'tr' ? 'Karşılama Ekranı' : 'Welcome Setup'}</span>
                  </button>
                  <button
                    type="button"
                    className="agents-lg-connect-btn"
                    onClick={() => {
                      updateSetting({ replayIslandTour: Date.now(), islandTourCompleted: false });
                    }}
                  >
                    <Eye size={14} />
                    <span>{langCode === 'tr' ? 'Ada Tanıtım Turu' : 'Island Walkthrough'}</span>
                  </button>
                </div>
              </section>

              {/* Language & System Behaviour */}
              <section className="ai-lg-card">
                <div className="settings-row">
                  <div className="row-text-col">
                    <strong>{t('settings.general.languageTitle')}</strong>
                    <span>{t('settings.general.languageDesc')}</span>
                  </div>
                  <div className="seg-btn-group">
                    {['Türkçe', 'English'].map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        className={`seg-choice-btn ${languageLabel(settings.language) === lang ? 'active' : ''}`}
                        onClick={() => updateSetting({ language: lang })}
                      >
                        {lang}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="settings-row">
                  <div className="row-text-col">
                    <strong>{t('settings.general.themeTitle')}</strong>
                    <span>{t('settings.general.themeDesc')}</span>
                  </div>
                  <ThemeSelector
                    theme={settings.theme}
                    langCode={langCode}
                    onChange={(nextTheme) => updateSetting({ theme: nextTheme })}
                  />
                </div>

                <div className="settings-row">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? 'Liquid Glass Saydamlığı' : 'Liquid Glass Translucency'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Dinamik Ada ve Ayarlar cam yüzeylerinin arka plan geçirgenliğini ayarlar'
                        : 'Adjusts background see-through translucency across the Island and Settings'}
                    </span>
                  </div>
                  <div className="slider-with-val">
                    <input
                      type="range"
                      min="0"
                      max="80"
                      value={settings.islandSeeThrough ?? 4}
                      onChange={(e) =>
                        updateSetting({ islandSeeThrough: parseInt(e.target.value, 10) })
                      }
                    />
                    <span>{settings.islandSeeThrough ?? 4}%</span>
                  </div>
                </div>

                <div className="settings-row">
                  <div className="row-text-col">
                    <strong>{t('settings.general.startWithWindows')}</strong>
                    <span>{t('settings.general.startWithWindowsDesc')}</span>
                  </div>
                  <button
                    type="button"
                    className={`settings-switch ${settings.startWithWindows !== false ? 'on' : ''}`}
                    onClick={() => updateSetting({ startWithWindows: settings.startWithWindows === false })}
                  >
                    <i />
                  </button>
                </div>

                <div className="settings-row">
                  <div className="row-text-col">
                    <strong>{t('settings.general.soundEffects')}</strong>
                    <span>{t('settings.general.soundEffectsDesc')}</span>
                  </div>
                  <button
                    type="button"
                    className={`settings-switch ${settings.soundEffects !== false ? 'on' : ''}`}
                    onClick={() => updateSetting({ soundEffects: settings.soundEffects === false })}
                  >
                    <i />
                  </button>
                </div>

                <div className="settings-row">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? '“Hey Bedo” ile Uyandırma' : 'Listen for “Hey Bedo”'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Seslendiğinizde Bedo’yu otomatik uyandırır. Bellek kullanımını artırabilir.'
                        : 'Wakes Bedo automatically when called. May increase memory usage.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`settings-switch ${settings.bedoEnableWake !== false ? 'on' : ''}`}
                    onClick={() => updateSetting({ bedoEnableWake: settings.bedoEnableWake === false })}
                  >
                    <i />
                  </button>
                </div>

                <div className="settings-row no-border">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? 'Global Klavye Kısayolları' : 'Global Keyboard Shortcuts'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Adayı ve Bedo’yu herhangi bir uygulamadayken klavye ile açmanızı sağlar.'
                        : 'Allows opening the Island and Bedo from anywhere using keyboard shortcuts.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`settings-switch ${shortcutsEnabled ? 'on' : ''}`}
                    onClick={() => updateSetting({ globalShortcutsEnabled: !shortcutsEnabled })}
                  >
                    <i />
                  </button>
                </div>
              </section>

              {/* Working Global Shortcuts Grid */}
              <section className="ai-lg-card">
                <div className="general-lg-shortcuts-head">
                  <div className="row-text-col">
                    <strong>{t('settings.general.shortcuts')}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Tüm kısayollar sistem genelinde anlık olarak çalışır.'
                        : 'All shortcuts work system-wide in real time.'}
                    </span>
                  </div>
                </div>
                <div className={`general-lg-shortcuts-grid ${!shortcutsEnabled ? 'is-disabled' : ''}`}>
                  {shortcuts.map((sc) => (
                    <div key={sc.label} className="general-lg-shortcut-item">
                      <span>{sc.label}</span>
                      <kbd className="general-lg-kbd">{sc.keys}</kbd>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          );
}
