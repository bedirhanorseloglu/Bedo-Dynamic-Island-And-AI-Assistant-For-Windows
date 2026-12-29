import React from 'react';
import { RefreshCw, Shield } from 'lucide-react';

export default function FocusGuardPage({ settings, updateSetting, langCode, t, fgAppQuery, setFgAppQuery, fgCustomDraft, setFgCustomDraft, fgSavedFeedback, setFgSavedFeedback, fgStats, setFgStats, installedApps, installedAppsLoading, loadInstalledApps }) {
          const focusSites = [
            { name: 'YouTube', domain: 'youtube.com' },
            { name: 'TikTok', domain: 'tiktok.com' },
            { name: 'Instagram', domain: 'instagram.com' },
            { name: 'X', domain: 'x.com' },
            { name: 'Reddit', domain: 'reddit.com' },
            { name: 'Facebook', domain: 'facebook.com' },
            { name: 'Netflix', domain: 'netflix.com' },
            { name: 'Twitch', domain: 'twitch.tv' },
            { name: 'Discord', domain: 'discord.com' },
          ];
          const selectedCount = (settings.focusGuardApps || []).length + (
            String(settings.focusGuardCustom || '')
              .split(',')
              .map((s) => s.trim())
              .filter((s) => s.length >= 2).length
          );
          const saveCustomTerms = () => {
            updateSetting({ focusGuardCustom: fgCustomDraft.trim() });
            setFgSavedFeedback(true);
            setTimeout(() => setFgSavedFeedback(false), 1800);
          };
          const resetTodayStats = () => {
            try {
              const todayKey = new Date().toISOString().slice(0, 10);
              localStorage.setItem('twocode_focus_guard_stats', JSON.stringify({ date: todayKey, turnedBack: 0, openedAnyway: 0 }));
            } catch {}
            setFgStats({ turnedBack: 0, openedAnyway: 0 });
          };

          return (
          <div className="settings-page-body narrow-body fg-lg-page">
            <div className="fg-lg-hero">
              <div className="fg-lg-hero-glow" aria-hidden="true" />
              <div className="fg-lg-hero-main">
                <div className="fg-lg-hero-copy">
                  <span className="fg-lg-eyebrow">
                    <Shield size={13} />
                    {langCode === 'tr' ? 'BİLİNÇLİ ODAK KORUMASI' : 'MINDFUL FOCUS GUARD'}
                  </span>
                  <h3>{langCode === 'tr' ? 'Dikkat Dağıtıcıları Durdur' : 'Pause Distractions Before They Start'}</h3>
                  <p>
                    {langCode === 'tr'
                      ? 'Seçtiğin uygulama veya site öne geldiğinde ada nefes molası başlatır; geri dönüp dönmeyeceğine sen karar verirsin.'
                      : 'When a selected app or site comes into focus, the island triggers a breathing pause so you decide intentionally.'}
                  </p>
                </div>
                <div className={`fg-lg-status-pill ${settings.focusGuardEnabled ? 'is-on' : ''}`}>
                  <span>
                    {settings.focusGuardEnabled
                      ? langCode === 'tr'
                        ? `Aktif · ${selectedCount} hedef`
                        : `Active · ${selectedCount} targets`
                      : langCode === 'tr'
                      ? 'Kapalı'
                      : 'Off'}
                  </span>
                </div>
              </div>

              <div className="fg-lg-stats-bar">
                <div className="fg-lg-stat-chip">
                  <strong>{fgStats.turnedBack}×</strong>
                  <span>{langCode === 'tr' ? 'Geri döndün' : 'Turned back'}</span>
                </div>
                <div className="fg-lg-stat-chip">
                  <strong>{fgStats.openedAnyway}×</strong>
                  <span>{langCode === 'tr' ? 'Yine de açtın' : 'Opened anyway'}</span>
                </div>
                <button type="button" className="fg-lg-reset-btn" onClick={resetTodayStats}>
                  {langCode === 'tr' ? 'Bugünü sıfırla' : 'Reset today'}
                </button>
              </div>
            </div>

            <span className="section-eyebrow">{langCode === 'tr' ? 'KORUMA VE HEDEFLER' : 'GUARD & TARGETS'}</span>
            <div className="settings-card ai-lg-card">
              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Odak koruması' : 'Focus guard'}</strong>
                  <span>
                    {langCode === 'tr'
                      ? 'Dikkatinizi dağıtan bir şey açtığınızda Bedo sizi bir an durdurur: önce nefes alın, sonra karar verin.'
                      : 'Open something that distracts you and Bedo stops you for a moment: breathe first, then you choose.'}
                  </span>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.focusGuardEnabled ? 'on' : ''}`}
                  onClick={() => updateSetting({ focusGuardEnabled: !settings.focusGuardEnabled })}
                >
                  <i />
                </button>
              </div>

              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Yalnızca Odak Sayacı çalışırken' : 'Only while Focus Timer runs'}</strong>
                  <span>
                    {langCode === 'tr'
                      ? 'Açıkken odak koruması yalnızca ada üzerindeki odak sayacı aktifken devreye girer'
                      : 'When enabled, Focus Guard only triggers while the island Focus Timer is running'}
                  </span>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.focusGuardOnlyDuringFocus ? 'on' : ''}`}
                  onClick={() => updateSetting({ focusGuardOnlyDuringFocus: !settings.focusGuardOnlyDuringFocus })}
                >
                  <i />
                </button>
              </div>

              <div className="settings-row align-top">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Uygulamalar ve siteler' : 'Apps and sites'}</strong>
                  <span>{langCode === 'tr' ? 'Dikkatinizi neyin dağıttığını seçin' : 'Pick what distracts you'}</span>
                </div>
                <div className="fg-lg-site-grid">
                  {focusSites.map(({ name, domain }) => {
                    const active = (settings.focusGuardApps || []).includes(name);
                    return (
                      <button
                        key={name}
                        type="button"
                        className={`fg-lg-site-chip ${active ? 'active' : ''}`}
                        onClick={() => {
                          const curr = settings.focusGuardApps || [];
                          const next = active ? curr.filter((x) => x !== name) : [...curr, name];
                          updateSetting({ focusGuardApps: next });
                        }}
                      >
                        <img
                          src={`https://www.google.com/s2/favicons?domain=${domain}&sz=64`}
                          alt=""
                          className="fg-lg-site-logo"
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                        <span>{name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="settings-row align-top">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Bilgisayardaki uygulamalar' : 'Apps on this PC'}</strong>
                  <span>
                    {installedAppsLoading
                      ? langCode === 'tr'
                        ? 'Yüklü uygulamalar taranıyor…'
                        : 'Scanning installed apps…'
                      : langCode === 'tr'
                      ? 'PC’nizde algılanan programları da tek tıkla odak korumasına ekleyin'
                      : 'Add detected apps on your PC to Focus Guard in one click'}
                  </span>
                  <div className="fg-lg-local-tools">
                    <input
                      type="text"
                      className="settings-input apps-lg-installed-search"
                      placeholder={langCode === 'tr' ? 'Program ara…' : 'Search apps…'}
                      value={fgAppQuery}
                      onChange={(e) => setFgAppQuery(e.target.value)}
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
                <div className="fg-lg-site-grid fg-lg-local-grid">
                  {installedApps
                    .filter((item) =>
                      !fgAppQuery.trim()
                        ? true
                        : item.name.toLowerCase().includes(fgAppQuery.trim().toLowerCase())
                    )
                    .slice(0, 15)
                    .map((item) => {
                      const active = (settings.focusGuardApps || []).includes(item.name);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`fg-lg-site-chip ${active ? 'active' : ''}`}
                          onClick={() => {
                            const curr = settings.focusGuardApps || [];
                            const next = active ? curr.filter((x) => x !== item.name) : [...curr, item.name];
                            updateSetting({ focusGuardApps: next });
                          }}
                          title={item.name}
                        >
                          {item.iconDataUrl ? (
                            <img src={item.iconDataUrl} alt="" className="fg-lg-site-logo" />
                          ) : (
                            <span className="fg-lg-site-mono">{item.name.slice(0, 1).toUpperCase()}</span>
                          )}
                          <span className="fg-lg-site-name">{item.name}</span>
                        </button>
                      );
                    })}
                </div>
              </div>

              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Kendi uygulamanız veya siteniz' : 'Your own app or site'}</strong>
                  <span>{langCode === 'tr' ? 'Adından kelimeler, aralarına virgül koyarak (ör. roblox, fortnite)' : 'Words from its name, with commas in between (e.g. roblox, fortnite)'}</span>
                </div>
                <div className="row-right-group">
                  <input
                    type="text"
                    className="settings-input w-200"
                    placeholder="roblox, fortnite"
                    value={fgCustomDraft}
                    onChange={(e) => setFgCustomDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') saveCustomTerms();
                    }}
                  />
                  <button type="button" className="dark-pill-btn sm" onClick={saveCustomTerms}>
                    {fgSavedFeedback ? (langCode === 'tr' ? 'Kaydedildi ✓' : 'Saved ✓') : t('common.save')}
                  </button>
                </div>
              </div>
            </div>

            <span className="section-eyebrow" style={{ marginTop: 20 }}>
              {langCode === 'tr' ? 'ZAMANLAMA VE GİZLİLİK' : 'TIMING & PRIVACY'}
            </span>
            <div className="settings-card ai-lg-card">
              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Bekleme' : 'Wait'}</strong>
                  <span>{langCode === 'tr' ? 'Önce ne kadar süre nefes alıp vereceğiniz' : 'How long you breathe in and out first'}</span>
                </div>
                <div className="seg-btn-group">
                  {[3, 5, 10].map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`seg-choice-btn ${
                        settings.focusGuardWaitSec === s ? 'active' : ''
                      }`}
                      onClick={() => updateSetting({ focusGuardWaitSec: s })}
                    >
                      {langCode === 'tr' ? `${s} sn` : `${s} sec`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Sonra şu kadar rahat bırak' : 'Then leave you alone for'}</strong>
                  <span>{langCode === 'tr' ? 'Yine de açtığınızda Bedo’nun sizi ne kadar süre rahatsız etmeyeceği' : 'How long Bedo lets you be when you open it anyway'}</span>
                </div>
                <div className="seg-btn-group">
                  {[5, 15, 30].map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`seg-choice-btn ${
                        settings.focusGuardLeaveMin === m ? 'active' : ''
                      }`}
                      onClick={() => updateSetting({ focusGuardLeaveMin: m })}
                    >
                      {langCode === 'tr' ? `${m} dk` : `${m} min`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <div className="row-text-col">
                  <strong>{langCode === 'tr' ? 'Gizlilik' : 'Privacy'}</strong>
                  <span>
                    {langCode === 'tr'
                      ? 'Bedo yalnızca kendi PC’nizdeki ön pencerenin adına bakar. Hiçbir şey saklanmaz veya gönderilmez.'
                      : 'Bedo only looks at the name of the window in front, on your own PC. Nothing is stored or sent.'}
                  </span>
                </div>
              </div>
            </div>
          </div>
          );
}
