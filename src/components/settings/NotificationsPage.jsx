import React from 'react';
import { ExternalLink } from 'lucide-react';
import { playNotifSound } from '../../sounds';

import NotificationSample from './NotificationSample';
import { notificationPreview } from '../../settings/notificationPreview.mjs';

export default function NotificationsPage({ settings, updateSetting, langCode, t, ghelperBusy, ghelperMessage, ghelperStatus, installGHelperBridge, toggleWindowsBannerSuppression, toggleWindowsOsdSuppression, triggerTestNotificationOnIsland, winBannerBusy, winBannerError, winBannerStatus, winOsdBusy, winOsdError, winOsdStatus }) {
  const sample = notificationPreview(settings, langCode);
  const tr = langCode === 'tr';
  return (
    <div className="settings-page-body notif-lg-page">
      <section className="settings-card">
        <NotificationSample settings={settings} sample={sample} t={t} langCode={langCode} onTest={triggerTestNotificationOnIsland}/>
        <div className="settings-row">
          <div className="row-text-col">
            <strong>{langCode === 'tr' ? 'Mesaj içeriği' : 'Message content'}</strong>
            <span>
              {langCode === 'tr'
                ? 'Gizlediğinde yalnızca uygulama adını görürsün.'
                : 'When hidden, only the app name is shown and message text is masked.'}
            </span>
          </div>
          <div className="seg-btn-group">
            {[
              { value: 'Show', label: langCode === 'tr' ? 'Göster' : 'Show' },
              { value: 'Hide', label: langCode === 'tr' ? 'Gizle' : 'Hide' },
            ].map((tx) => (
              <button
                key={tx.value} aria-pressed={(settings.notifShowText || 'Show') === tx.value}
                type="button"
                className={`seg-choice-btn ${(settings.notifShowText || 'Show') === tx.value ? 'active' : ''}`}
                onClick={() => updateSetting({ notifShowText: tx.value })}
              >
                {tx.label}
              </button>
            ))}
          </div>
        </div>
        <div className="settings-row">
          <div className="row-text-col">
            <strong>{langCode === 'tr' ? 'Gösterim süresi' : 'Display duration'}</strong>
            <span>
              {langCode === 'tr'
                ? 'Bildirimin adada kaç saniye kalacağını belirler.'
                : 'How many seconds a notification stays visible.'}
            </span>
          </div>
          <div className="slider-with-val">
            <input
              type="range"
              aria-label={tr ? 'Gösterim süresi' : 'Display duration'}
              aria-valuetext={tr ? `${sample.seconds} saniye` : `${sample.seconds} seconds`}
              min="3"
              max="15"
              value={sample.seconds}
              onChange={(e) =>
                updateSetting({ notifDurationSec: parseInt(e.target.value, 10) })
              }
            />
            <span>{langCode === 'tr' ? `${sample.seconds} sn` : `${sample.seconds} s`}</span>
          </div>
        </div>
        <div className="settings-row">
          <div className="row-text-col">
            <strong>{langCode === 'tr' ? 'Bildirim sesi' : 'Notification Sound'}</strong>
            <span>
              {langCode === 'tr'
                ? 'Bir ses seçip dinle.'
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
                key={snd.value} aria-pressed={(settings.notifSound || 'Ding') === snd.value}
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
      </section>
      <section className="settings-card">
        <div className="settings-row">
          <div className="row-text-col">
            <strong id="notif-windowsNotifications">{langCode === 'tr' ? 'Windows bildirimleri' : 'Windows Notifications'}</strong>
            <span>
              {langCode === 'tr'
                ? 'Sistem ve uygulama bildirimlerini adada gösterir.'
                : 'Shows system and app notifications in the island.'}
            </span>
          </div>
          <button
            type="button"
            role="switch" aria-labelledby="notif-windowsNotifications" aria-checked={settings.windowsNotifications !== false}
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
            <strong id="notif-dnd">{langCode === 'tr' ? 'Rahatsız Etme' : 'Do Not Disturb'}</strong>
            <span>
              {langCode === 'tr'
                ? 'Açıkken hiçbir bildirim adayı bölmez.'
                : 'Silences all incoming notifications while enabled.'}
            </span>
          </div>
          <button
            type="button"
            role="switch" aria-labelledby="notif-dnd" aria-checked={Boolean(settings.doNotDisturb)}
            className={`settings-switch ${settings.doNotDisturb ? 'on' : ''}`}
            onClick={() => updateSetting({ doNotDisturb: !settings.doNotDisturb })}
          >
            <i />
          </button>
        </div>
        <div className="settings-row">
          <div className="row-text-col">
            <strong id="notif-notifDuringFocus">{langCode === 'tr' ? 'Odak sırasında bildirimler' : 'Show During Focus Timer'}</strong>
            <span>
              {langCode === 'tr'
                ? 'Odak sayacı çalışırken gelen bildirimlerin görünmesine izin verir.'
                : 'Allows notifications to appear while the Focus timer is running.'}
            </span>
          </div>
          <button
            type="button"
            role="switch" aria-labelledby="notif-notifDuringFocus" aria-checked={Boolean(settings.notifDuringFocus)}
            className={`settings-switch ${settings.notifDuringFocus ? 'on' : ''}`}
            onClick={() => updateSetting({ notifDuringFocus: !settings.notifDuringFocus })}
          >
            <i />
          </button>
        </div>
      </section>
      <section className="settings-card">
        <div className="settings-row">
          <div className="row-text-col">
            <div className="notif-lg-bridge-title">
              <strong id="notif-suppressWindowsBanners">
                {langCode === 'tr'
                  ? 'Windows bildirimlerini yalnızca adada göster'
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
                ? 'Sağ alttaki uyarıları gizler. Bildirimler Windows Bildirim Merkezi’nde kalır. Kapattığında eski ayarların geri gelir.'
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
                    ? 'Windows bildirim ayarlarını aç'
                    : 'Open Windows Notification Settings'}
                </span>
              </button>
            </div>
            {settings.suppressWindowsBanners && winBannerStatus.listenerReady === false && (
              <em className="notif-lg-bridge-msg">
                {langCode === 'tr'
                  ? 'Bedo şu anda bildirimleri okuyamıyor. Bildirimleri kaçırmaman için Windows afişlerini açık bırakıyoruz.'
                  : 'Bedo can’t read notifications right now. Windows banners remain available so you don’t miss alerts.'}
              </em>
            )}
            {winBannerError && (
              <em className="notif-lg-bridge-msg is-error">{winBannerError}</em>
            )}
          </div>
          <button
            type="button"
            role="switch" aria-labelledby="notif-suppressWindowsBanners" aria-checked={Boolean(settings.suppressWindowsBanners)}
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
              <strong id="notif-suppressWindowsOsd">
                {langCode === 'tr'
                  ? "Windows ses ve parlaklık göstergelerini gizle"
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
                ? "Ses ve parlaklığı yalnızca adada gösterir. Bedo kapanınca Windows göstergeleri geri gelir."
                : 'Hides the default Windows volume (keyboard & touchpad) and brightness flyout so only the Island HUD appears. Automatically restored when turned off or when the app exits.'}
            </span>
            {winOsdError && (
              <em className="notif-lg-bridge-msg is-error">{winOsdError}</em>
            )}
          </div>
          <button
            type="button"
            role="switch" aria-labelledby="notif-suppressWindowsOsd" aria-checked={Boolean(settings.suppressWindowsOsd)}
            className={`settings-switch ${settings.suppressWindowsOsd ? 'on' : ''}`}
            onClick={toggleWindowsOsdSuppression}
            disabled={winOsdBusy}
          >
            <i />
          </button>
        </div>
        {(ghelperStatus.ghelperInstalled || ghelperStatus.running || ghelperStatus.installed) && (
        <div className="settings-row">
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
    </div>
  );
}
