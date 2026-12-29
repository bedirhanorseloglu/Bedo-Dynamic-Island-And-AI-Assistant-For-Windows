import React from 'react';
import { Bell, ExternalLink } from 'lucide-react';
import { playNotifSound } from '../../sounds';

export default function NotificationsPage({ settings, updateSetting, langCode, t, ghelperBusy, ghelperMessage, ghelperStatus, installGHelperBridge, toggleWindowsBannerSuppression, toggleWindowsOsdSuppression, triggerTestNotificationOnIsland, winBannerBusy, winBannerError, winBannerStatus, winOsdBusy, winOsdError, winOsdStatus }) {
          const isMutedAll = settings.doNotDisturb || settings.windowsNotifications === false;
          const hideText = settings.notifShowText === 'Hide';

          return (
            <div className="settings-page-body notif-lg-page">
              {/* Liquid Glass Hero */}
              <section className="notif-lg-hero">
                <div className="notif-lg-hero-glow" aria-hidden="true" />
                <div className="ai-lg-hero-copy">
                  <span className="notif-lg-eyebrow">
                    {langCode === 'tr' ? 'BİLDİRİMLER & GİZLİLİK' : 'NOTIFICATIONS & PRIVACY'}
                  </span>
                  <h2>
                    {langCode === 'tr' ? 'Bildirimler' : 'Notifications'}{' '}
                    <span>{langCode === 'tr' ? '& Sesler' : '& Sounds'}</span>
                  </h2>
                  <p>
                    {langCode === 'tr'
                      ? 'Windows bildirimlerini, Rahatsız Etme modunu, G-Helper köprüsünü ve bildirim gizliliğini yönetin.'
                      : 'Manage Windows notifications, Do Not Disturb, G-Helper Bridge, and notification privacy.'}
                  </p>
                </div>
                <div className="ai-lg-hero-action">
                  <span className={`ai-lg-status-pill ${!isMutedAll ? 'is-active' : ''}`}>
                    {settings.doNotDisturb
                      ? (langCode === 'tr' ? 'Rahatsız Etme' : 'Do Not Disturb')
                      : settings.windowsNotifications === false
                        ? (langCode === 'tr' ? 'Kapalı' : 'Off')
                        : (langCode === 'tr' ? 'Bildirimler Aktif' : 'Active')}
                  </span>
                  <button
                    type="button"
                    className="agents-lg-connect-btn"
                    onClick={triggerTestNotificationOnIsland}
                  >
                    <Bell size={14} />
                    <span>{langCode === 'tr' ? 'Bildirim Test Et' : 'Test Notification'}</span>
                  </button>
                </div>
              </section>

              {/* Live Preview */}
              <section className="notif-lg-preview-stage">
                <div className="notif-lg-preview-pill">
                  <span className="notif-lg-preview-icon">
                    <Bell size={15} />
                  </span>
                  <div className="notif-preview-copy">
                    <small>{langCode === 'tr' ? 'BEDO · AZ ÖNCE' : 'BEDO · JUST NOW'}</small>
                    <strong>
                      {hideText
                        ? (langCode === 'tr' ? 'Yeni bildirim' : 'New notification')
                        : (langCode === 'tr' ? 'Örnek Bildirim' : 'Sample Notification')}
                    </strong>
                    {!hideText && (
                      <span>
                        {langCode === 'tr'
                          ? 'Bildiriminiz adada bu şekilde görüntülenir'
                          : 'Your notification appears like this in the island'}
                      </span>
                    )}
                  </div>
                </div>
              </section>

              {/* Core Notification Controls & G-Helper Bridge */}
              <section className="ai-lg-card">
                <div className="settings-row">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? 'Windows Bildirimleri' : 'Windows Notifications'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Sistem ve uygulama bildirimlerini adada gösterir.'
                        : 'Shows system and app notifications in the island.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`settings-switch ${settings.windowsNotifications !== false ? 'on' : ''}`}
                    onClick={() => {
                      const nextOn = settings.windowsNotifications === false;
                      updateSetting({
                        windowsNotifications: nextOn,
                        ...(!nextOn && settings.suppressWindowsBanners ? { suppressWindowsBanners: false } : {}),
                      });
                    }}
                  >
                    <i />
                  </button>
                </div>

                <div className="settings-row">
                  <div className="row-text-col">
                    <div className="notif-lg-bridge-title">
                      <strong>
                        {langCode === 'tr'
                          ? 'Windows Bildirim Başlıklarını Gizle'
                          : 'Hide Windows Notification Banners'}
                      </strong>
                      {winBannerBusy ? (
                        <span className="status-badge amber">
                          {langCode === 'tr' ? 'Uygulanıyor…' : 'Applying…'}
                        </span>
                      ) : settings.suppressWindowsBanners && winBannerStatus.active ? (
                        <span className="status-badge green">
                          <span className="dot" />
                          {langCode === 'tr'
                            ? `${winBannerStatus.suppressedCount} uygulama`
                            : `${winBannerStatus.suppressedCount} apps`}
                        </span>
                      ) : null}
                    </div>
                    <span>
                      {langCode === 'tr'
                        ? 'Çakışmayı önlemek için Windows sağ alt bildirim pencerelerini kapatır; bildirimler yalnızca Ada’da ve Bildirim Merkezi’nde görünür. Kapatıldığında eski uygulama ayarlarınız geri yüklenir.'
                        : 'Hides Windows bottom-right toast banners so alerts only appear in the Island and Notification Center. Restores your original per-app settings when turned off.'}
                    </span>
                    <div className="notif-lg-inline-actions">
                      <button
                        type="button"
                        className="notif-lg-link-btn"
                        onClick={() => window.twocode?.openWindowsNotificationSettings?.()}
                      >
                        <ExternalLink size={12} />
                        <span>
                          {langCode === 'tr'
                            ? 'Windows Bildirim Ayarlarını Aç'
                            : 'Open Windows Notification Settings'}
                        </span>
                      </button>
                    </div>
                    {winBannerError && (
                      <em className="notif-lg-bridge-msg is-error">{winBannerError}</em>
                    )}
                  </div>
                  <button
                    type="button"
                    className={`settings-switch ${settings.suppressWindowsBanners ? 'on' : ''}`}
                    onClick={toggleWindowsBannerSuppression}
                    disabled={winBannerBusy}
                  >
                    <i />
                  </button>
                </div>

                <div className="settings-row">
                  <div className="row-text-col">
                    <div className="notif-lg-bridge-title">
                      <strong>
                        {langCode === 'tr'
                          ? "Windows Ses ve Parlaklık HUD'unu Gizle"
                          : 'Hide Windows Volume & Brightness HUD'}
                      </strong>
                      {winOsdBusy ? (
                        <span className="status-badge amber">
                          {langCode === 'tr' ? 'Uygulanıyor…' : 'Applying…'}
                        </span>
                      ) : settings.suppressWindowsOsd && winOsdStatus.active ? (
                        <span className="status-badge green">
                          <span className="dot" />
                          {langCode === 'tr' ? 'Aktif' : 'Active'}
                        </span>
                      ) : null}
                    </div>
                    <span>
                      {langCode === 'tr'
                        ? "Ses (klavye ve touchpad) ile parlaklık ayarlanırken Windows'un varsayılan göstergesini gizler; yalnızca Ada'nın göstergesi görünür. Kapatıldığında veya uygulamadan çıkıldığında otomatik olarak geri yüklenir."
                        : 'Hides the default Windows volume (keyboard & touchpad) and brightness flyout so only the Island HUD appears. Automatically restored when turned off or when the app exits.'}
                    </span>
                    {winOsdError && (
                      <em className="notif-lg-bridge-msg is-error">{winOsdError}</em>
                    )}
                  </div>
                  <button
                    type="button"
                    className={`settings-switch ${settings.suppressWindowsOsd ? 'on' : ''}`}
                    onClick={toggleWindowsOsdSuppression}
                    disabled={winOsdBusy}
                  >
                    <i />
                  </button>
                </div>

                <div className="settings-row">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? 'Rahatsız Etme' : 'Do Not Disturb'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Açıkken hiçbir bildirim adayı bölmez.'
                        : 'Silences all incoming notifications while enabled.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`settings-switch ${settings.doNotDisturb ? 'on' : ''}`}
                    onClick={() => updateSetting({ doNotDisturb: !settings.doNotDisturb })}
                  >
                    <i />
                  </button>
                </div>

                <div className="settings-row">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? 'Odak Sırasında Bildirimler' : 'Show During Focus Timer'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Odak sayacı çalışırken gelen bildirimlerin görünmesine izin verir.'
                        : 'Allows notifications to appear while the Focus timer is running.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`settings-switch ${settings.notifDuringFocus ? 'on' : ''}`}
                    onClick={() => updateSetting({ notifDuringFocus: !settings.notifDuringFocus })}
                  >
                    <i />
                  </button>
                </div>

                {(ghelperStatus.ghelperInstalled || ghelperStatus.running || ghelperStatus.installed) && (
                <div className="settings-row no-border">
                  <div className="row-text-col">
                    <div className="notif-lg-bridge-title">
                      <strong>G-Helper Bridge</strong>
                      <span className={`status-badge ${ghelperStatus.running ? 'green' : ghelperStatus.installed ? 'amber' : ''}`}>
                        {langCode === 'tr'
                          ? (ghelperStatus.running ? 'Bağlı' : ghelperStatus.installed ? 'Beklemede' : 'Kurulum gerekli')
                          : (ghelperStatus.running ? 'Connected' : ghelperStatus.installed ? 'Idle' : 'Setup required')}
                      </span>
                    </div>
                    <span>
                      {langCode === 'tr'
                        ? (ghelperStatus.running
                            ? 'G-Helper OSD bildirimleri adaya yönlendiriliyor.'
                            : 'ASUS G-Helper mod ve fan bildirimlerini adada gösterir.')
                        : (ghelperStatus.running
                            ? 'G-Helper OSD notifications are routed to the island.'
                            : 'Routes ASUS G-Helper mode and fan OSD alerts into the island.')}
                    </span>
                    {ghelperMessage && (
                      <em className="notif-lg-bridge-msg">{ghelperMessage}</em>
                    )}
                  </div>
                  <button
                    type="button"
                    className="dark-pill-btn"
                    onClick={installGHelperBridge}
                    disabled={ghelperBusy}
                  >
                    {langCode === 'tr'
                      ? (ghelperBusy ? 'İşleniyor…' : ghelperStatus.running ? 'Yeniden Kur' : ghelperStatus.installed ? 'Başlat' : 'Bağla')
                      : (ghelperBusy ? 'Working…' : ghelperStatus.running ? 'Reinstall' : ghelperStatus.installed ? 'Start' : 'Connect')}
                  </button>
                </div>
                )}
              </section>

              {/* Duration, Sound, Privacy */}
              <section className="ai-lg-card">
                <div className="settings-row">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? 'Kalma Süresi' : 'Stay Duration'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Bildirimin adada kaç saniye kalacağını belirler.'
                        : 'How many seconds a notification stays visible.'}
                    </span>
                  </div>
                  <div className="slider-with-val">
                    <input
                      type="range"
                      min="2"
                      max="15"
                      value={settings.notifDurationSec || 5}
                      onChange={(e) =>
                        updateSetting({ notifDurationSec: parseInt(e.target.value, 10) })
                      }
                    />
                    <span>{langCode === 'tr' ? `${settings.notifDurationSec || 5} sn` : `${settings.notifDurationSec || 5} s`}</span>
                  </div>
                </div>

                <div className="settings-row">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? 'Bildirim Sesi' : 'Notification Sound'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Önizlemek için bir ses tonuna tıklayın.'
                        : 'Click a sound to preview it.'}
                    </span>
                  </div>
                  <div className="seg-btn-group">
                    {[
                      { value: 'Ding', label: 'Ding' },
                      { value: 'Pling', label: 'Pling' },
                      { value: 'Pop', label: 'Pop' },
                      { value: 'Warning', label: langCode === 'tr' ? 'Uyarı' : 'Warning' },
                      { value: 'Party', label: langCode === 'tr' ? 'Parti' : 'Party' },
                      { value: 'None', label: langCode === 'tr' ? 'Yok' : 'None' },
                    ].map((snd) => (
                      <button
                        key={snd.value}
                        type="button"
                        className={`seg-choice-btn ${(settings.notifSound || 'Ding') === snd.value ? 'active' : ''}`}
                        onClick={() => {
                          updateSetting({ notifSound: snd.value });
                          playNotifSound(snd.value, settings.soundEffects !== false);
                        }}
                      >
                        {snd.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="settings-row no-border">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? 'Bildirim İçeriği (Gizlilik)' : 'Notification Content (Privacy)'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Gizle seçildiğinde yalnızca uygulama adı görünür, mesaj içeriği saklanır.'
                        : 'When hidden, only the app name is shown and message text is masked.'}
                    </span>
                  </div>
                  <div className="seg-btn-group">
                    {[
                      { value: 'Show', label: langCode === 'tr' ? 'Göster' : 'Show' },
                      { value: 'Hide', label: langCode === 'tr' ? 'Gizle' : 'Hide' },
                    ].map((tx) => (
                      <button
                        key={tx.value}
                        type="button"
                        className={`seg-choice-btn ${(settings.notifShowText || 'Show') === tx.value ? 'active' : ''}`}
                        onClick={() => updateSetting({ notifShowText: tx.value })}
                      >
                        {tx.label}
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            </div>
          );
}
