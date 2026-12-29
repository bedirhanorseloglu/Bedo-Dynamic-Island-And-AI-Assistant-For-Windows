import React from 'react';
import { ArrowDown, ArrowUp, Check, ExternalLink, LayoutGrid, Plus, RefreshCw } from 'lucide-react';
import RealAppIcon from '../../RealAppIcon';
import { MAX_DOCK_SHORTCUTS, clampDockShortcuts } from '../../dock/dockShortcutsPolicy.mjs';

export default function AppsPage({ settings, updateSetting, langCode, t, handleAddApp, handleAddPresetApp, handleChooseProgram, handleMoveApp, handleRemoveApp, installedApps, installedAppsLoading, installedAppsQuery, setInstalledAppsQuery, loadInstalledApps, newAppName, setNewAppName, newAppUrl, setNewAppUrl }) {
          const appsList = settings.apps || [];
          const isFull = appsList.length >= MAX_DOCK_SHORTCUTS;
          const presetApps = [
            { name: 'YouTube', url: 'https://youtube.com', type: 'youtube' },
            { name: 'Spotify', url: 'https://open.spotify.com', type: 'spotify' },
            { name: 'GitHub', url: 'https://github.com', type: 'github' },
            { name: 'WhatsApp', url: 'https://web.whatsapp.com', type: 'whatsapp' },
            { name: 'Gemini', url: 'https://gemini.google.com', type: 'gemini' },
            { name: 'ChatGPT', url: 'https://chatgpt.com', type: 'custom', iconUrl: 'https://www.google.com/s2/favicons?domain=chatgpt.com&sz=64' },
          ];

          return (
            <div className="settings-page-body apps-lg-page">
              {/* Liquid Glass Hero */}
              <section className="apps-lg-hero">
                <div className="apps-lg-hero-glow" aria-hidden="true" />
                <div className="ai-lg-hero-copy">
                  <span className="apps-lg-eyebrow">
                    {langCode === 'tr' ? 'ADA KISAYOLLARI' : 'ISLAND SHORTCUTS'}
                  </span>
                  <h2>
                    {langCode === 'tr' ? 'Uygulamalar' : 'Apps'}{' '}
                    <span>{langCode === 'tr' ? '& Hızlı Erişim' : '& Quick Launch'}</span>
                  </h2>
                  <p>
                    {langCode === 'tr'
                      ? `Dock'ta yer dolana kadar en fazla ${MAX_DOCK_SHORTCUTS} web sitesi veya yerel program ekleyin. Adanın alt çubuğundan ve Tüm Uygulamalar menüsünden tek tıkla açılır.`
                      : `Add up to ${MAX_DOCK_SHORTCUTS} websites or local programs until the dock fills up. Launch them in one click from the Island dock and All Apps menu.`}
                  </p>
                </div>
                <div className="ai-lg-hero-action">
                  <span className={`ai-lg-status-pill ${appsList.length > 0 ? 'is-active' : ''}`}>
                    {appsList.length} / {MAX_DOCK_SHORTCUTS} {langCode === 'tr' ? 'dolu' : 'used'}
                  </span>
                  <button
                    type="button"
                    className="agents-lg-connect-btn"
                    disabled={isFull}
                    onClick={handleChooseProgram}
                  >
                    <Plus size={14} />
                    <span>{langCode === 'tr' ? 'Program Seç (.exe)' : 'Choose Program'}</span>
                  </button>
                </div>
              </section>

              {/* Installed Shortcuts + Add Form */}
              <section className="ai-lg-card">
                <div className="apps-lg-list-head">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? 'Ekli Kısayollar' : 'Pinned Shortcuts'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Sıralamayı değiştirebilir, doğrudan test edebilir veya kaldırabilirsiniz.'
                        : 'Reorder, test-launch, or remove your pinned shortcuts.'}
                    </span>
                  </div>
                </div>

                {appsList.length === 0 ? (
                  <div className="apps-lg-empty">
                    <LayoutGrid size={18} />
                    <span>
                      {langCode === 'tr'
                        ? 'Henüz kısayol eklenmedi. Aşağıdan web sitesi, popüler uygulama veya .exe seçin.'
                        : 'No shortcuts added yet. Add a website, preset app, or .exe below.'}
                    </span>
                  </div>
                ) : (
                  <div className="apps-lg-list">
                    {appsList.map((app, index) => (
                      <div key={app.id} className="apps-lg-item">
                        <div className="app-item-left">
                          <span className="app-brand-badge">
                            <RealAppIcon sc={app} size={17} />
                          </span>
                          <div className="apps-lg-item-meta">
                            <strong className="app-item-name">{app.name}</strong>
                            <span className="app-item-path">{app.url}</span>
                          </div>
                        </div>
                        <div className="apps-lg-item-actions">
                          <button
                            type="button"
                            className="apps-lg-mini-btn"
                            disabled={index === 0}
                            onClick={() => handleMoveApp(index, -1)}
                            title={langCode === 'tr' ? 'Yukarı taşı' : 'Move up'}
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            className="apps-lg-mini-btn"
                            disabled={index === appsList.length - 1}
                            onClick={() => handleMoveApp(index, 1)}
                            title={langCode === 'tr' ? 'Aşağı taşı' : 'Move down'}
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            className="apps-lg-mini-btn"
                            onClick={() => window.twocode?.openApp?.(app)}
                            title={langCode === 'tr' ? 'Şimdi aç' : 'Open now'}
                          >
                            <ExternalLink size={13} />
                          </button>
                          <button
                            type="button"
                            className="apps-lg-remove-btn"
                            onClick={() => handleRemoveApp(app.id)}
                          >
                            {t('common.remove')}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Add custom URL / local path */}
                <div className="apps-lg-add-row">
                  <input
                    type="text"
                    className="settings-input"
                    disabled={isFull}
                    placeholder={langCode === 'tr' ? 'Ad (ör. YouTube)' : 'Name (e.g. YouTube)'}
                    value={newAppName}
                    onChange={(e) => setNewAppName(e.target.value)}
                  />
                  <input
                    type="text"
                    className="settings-input"
                    disabled={isFull}
                    placeholder={langCode === 'tr' ? 'Adres veya dosya yolu (ör. youtube.com)' : 'URL or path (e.g. youtube.com)'}
                    value={newAppUrl}
                    onChange={(e) => setNewAppUrl(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && !isFull && handleAddApp()}
                  />
                  <button
                    type="button"
                    className="white-pill-btn"
                    disabled={isFull || !newAppName.trim() || !newAppUrl.trim()}
                    onClick={handleAddApp}
                  >
                    {t('common.add')}
                  </button>
                </div>

                {/* One-click popular presets */}
                <div className="apps-lg-presets-wrap">
                  <span className="apps-lg-presets-label">
                    {isFull
                      ? (langCode === 'tr'
                          ? `Dock tamamen dolu (${MAX_DOCK_SHORTCUTS} / ${MAX_DOCK_SHORTCUTS} kısayol).`
                          : `Dock is full (${MAX_DOCK_SHORTCUTS} / ${MAX_DOCK_SHORTCUTS} shortcuts).`)
                      : (langCode === 'tr' ? 'Hızlı Ekle:' : 'Quick Add:')}
                  </span>
                  <div className="apps-lg-presets">
                    {presetApps.map((preset) => {
                      const alreadyAdded = appsList.some(
                        (a) => a.url === preset.url || a.name.toLowerCase() === preset.name.toLowerCase()
                      );
                      return (
                        <button
                          key={preset.name}
                          type="button"
                          className={`apps-lg-preset-chip ${alreadyAdded ? 'is-added' : ''}`}
                          disabled={isFull || alreadyAdded}
                          onClick={() => handleAddPresetApp(preset)}
                        >
                          <RealAppIcon sc={{ id: `preset-${preset.name}`, ...preset }} size={13} />
                          <span>{preset.name}</span>
                          {alreadyAdded ? <Check size={11} /> : <Plus size={11} />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Installed Apps Auto-Discovery */}
              <section className="ai-lg-card">
                <div className="apps-lg-installed-head">
                  <div className="row-text-col">
                    <strong>
                      {langCode === 'tr' ? 'Bu Bilgisayarda Yüklü Uygulamalar' : 'Installed Apps on This PC'}
                    </strong>
                    <span>
                      {installedAppsLoading
                        ? langCode === 'tr'
                          ? 'Başlat Menüsü ve Microsoft Store uygulamaları taranıyor…'
                          : 'Scanning Start Menu and Microsoft Store apps…'
                        : langCode === 'tr'
                        ? `${installedApps.length} uygulama algılandı · Tek tıkla adaya ekle`
                        : `${installedApps.length} apps detected · Add to island in one click`}
                    </span>
                  </div>
                  <div className="apps-lg-installed-tools">
                    <input
                      type="text"
                      className="settings-input apps-lg-installed-search"
                      placeholder={langCode === 'tr' ? 'Uygulama ara…' : 'Search apps…'}
                      value={installedAppsQuery}
                      onChange={(e) => setInstalledAppsQuery(e.target.value)}
                    />
                    <button
                      type="button"
                      className="apps-lg-mini-btn"
                      disabled={installedAppsLoading}
                      onClick={() => loadInstalledApps(true)}
                      title={langCode === 'tr' ? 'Listeyi yenile' : 'Refresh list'}
                    >
                      <RefreshCw size={13} className={installedAppsLoading ? 'spin-icon' : ''} />
                    </button>
                  </div>
                </div>

                {installedAppsLoading && installedApps.length === 0 ? (
                  <div className="apps-lg-empty">
                    <RefreshCw size={16} className="spin-icon" />
                    <span>
                      {langCode === 'tr' ? 'Yüklü programlar taranıyor…' : 'Scanning installed programs…'}
                    </span>
                  </div>
                ) : (
                  <div className="apps-lg-installed-grid">
                    {installedApps
                      .filter((item) =>
                        !installedAppsQuery.trim()
                          ? true
                          : item.name.toLowerCase().includes(installedAppsQuery.trim().toLowerCase())
                      )
                      .slice(0, 24)
                      .map((item) => {
                        const alreadyAdded = appsList.some(
                          (a) =>
                            a.name.toLowerCase() === item.name.toLowerCase() ||
                            (item.path && a.path === item.path) ||
                            (item.aumid && a.aumid === item.aumid)
                        );
                        return (
                          <button
                            key={item.id}
                            type="button"
                            className={`apps-lg-installed-item ${alreadyAdded ? 'is-added' : ''}`}
                            disabled={isFull || alreadyAdded}
                            onClick={() => {
                              if (isFull || alreadyAdded) return;
                              const nextApp = {
                                id: `app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                name: item.name,
                                url: item.path || item.aumid || '',
                                path: item.path || '',
                                aumid: item.aumid || '',
                                type: item.type,
                                iconUrl: item.iconDataUrl || '',
                              };
                              updateSetting({ apps: clampDockShortcuts([...appsList, nextApp]) });
                            }}
                          >
                            <span className="apps-lg-installed-icon">
                              {item.iconDataUrl ? (
                                <img src={item.iconDataUrl} alt="" />
                              ) : (
                                <span className="apps-lg-installed-mono">
                                  {item.name.slice(0, 1).toUpperCase()}
                                </span>
                              )}
                            </span>
                            <span className="apps-lg-installed-info">
                              <strong>{item.name}</strong>
                              <small>
                                {item.source === 'store'
                                  ? 'Store'
                                  : langCode === 'tr'
                                  ? 'Masaüstü'
                                  : 'Desktop'}
                              </small>
                            </span>
                            <span className="apps-lg-installed-act">
                              {alreadyAdded ? <Check size={12} /> : <Plus size={12} />}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                )}
              </section>

              {/* Island Dock Behavior Settings */}
              <section className="ai-lg-card">
                <div className="settings-row">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? 'Adada Hızlı Kısayollar' : 'Show Shortcuts in Island Dock'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Eklediğiniz uygulamaları genişletilmiş adanın alt çubuğunda gösterir.'
                        : 'Displays your pinned apps in the bottom dock of the expanded island.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`settings-switch ${settings.showAppsInDock !== false ? 'on' : ''}`}
                    onClick={() => updateSetting({ showAppsInDock: settings.showAppsInDock === false })}
                  >
                    <i />
                  </button>
                </div>

                <div className="settings-row no-border">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? 'Uygulama Açılınca Adayı Küçült' : 'Collapse Island on App Launch'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Bir kısayola tıkladığınızda uygulamayı açar ve adayı otomatik kapatır.'
                        : 'Automatically collapses the island after launching a shortcut.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`settings-switch ${settings.closeIslandOnAppOpen ? 'on' : ''}`}
                    onClick={() => updateSetting({ closeIslandOnAppOpen: !settings.closeIslandOnAppOpen })}
                  >
                    <i />
                  </button>
                </div>
              </section>
            </div>
          );
}
