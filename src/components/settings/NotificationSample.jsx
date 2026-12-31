import React, { useEffect, useState } from 'react';
import { Bell, RotateCcw } from 'lucide-react';
import { RealIslandShowcaseHost } from '../whats-new/RealIslandShowcaseHost';
import NotifToastLayer from '../island/NotifToastLayer';
import { useShellMotion } from '../island/useShellMotion';
import { computeNotifToastHeight } from '../../notifications/notifToastSizing.mjs';
import { resolveRoboAppearance } from '../../roboAppearance.mjs';
import { isLightTheme, resolveGlassStyle } from '../../theme/themeState.mjs';
import RoboEyes from '../../RoboEyes';
import './notification-settings.css';

const brand = { brand: 'whatsapp', rgb: '37, 211, 102' };
const noop = () => {};

export default function NotificationSample({ settings, sample, t, langCode, onTest }) {
  const { muted, message, seconds } = sample;
  const tr = langCode === 'tr';
  const [run, replay] = useState(0);
  const [phase, setPhase] = useState('still');
  const visible = !muted && (phase === 'still' || phase === 'playing');
  const mode = visible ? 'notif-toast' : 'idle';
  const motion = useShellMotion(mode);
  const appearance = resolveRoboAppearance(settings);
  const { height } = computeNotifToastHeight({ ...message, width: 432, stackCount: 1 });
  const floating = settings.islandStyle === 'Floating';
  useEffect(() => {
    if (!run || muted) {
      setPhase('still');
      return;
    }
    setPhase('ready');
    const start = setTimeout(() => setPhase('playing'), 420);
    const end = setTimeout(() => setPhase('idle'), 420 + seconds * 1000);
    return () => { clearTimeout(start); clearTimeout(end); };
  }, [run, muted, seconds, message.id]);

  return (
    <div className="notification-sample">
      <div inert className="notification-stage">
        <RealIslandShowcaseHost designWidth={460} designHeight={104}
          lightBackdrop={isLightTheme(settings.theme)} langCode={langCode} ambientRgb={muted ? '126, 137, 158' : brand.rgb}>
          <div data-motion={motion}
            className={`notch-morph-shell mode-home style-${floating ? 'floating' : 'attached'} state-${mode}${motion ? ' is-morphing' : ''}`}
            style={{ ...appearance.cssVars, ...resolveGlassStyle(settings.theme, settings.islandSeeThrough),
              '--dynamic-notif-w': '432px', '--dynamic-notif-h': height + 'px',
              '--notif-accent-rgb': brand.rgb, '--notif-accent-hex': '#25d366' }}>
            <div className={`morph-layer layer-idle${visible ? '' : ' is-visible'}`}>
              {!visible && <div className="idle-resting-row"><div className="idle-eyes-center">
                <RoboEyes size="normal" trackCursor={false} blinkingEnabled={false}
                  mood={settings.doNotDisturb ? 'dnd-sleep' : 'normal'} countryCode={settings.countryCode}
                  outfit={appearance.outfit} seasonalOutfits={appearance.seasonalOutfits}/>
              </div></div>}
            </div>
            <NotifToastLayer activeToastBanner={message} notifPresentation={message} islandMode={mode}
              islandSettings={settings} toastStayMs={seconds * 1000} notifBrand={brand}
              resolveNotifBrand={() => brand} toastNotifStack={[message]} t={t}
              isNotifStackHovered={phase === 'still'} handleToastStackHoverChange={noop}
              handleCycleToastStack={noop} handleDismissToastNotification={noop} openNotification={noop}/>
          </div>
        </RealIslandShowcaseHost>
      </div>
      <div className="notification-actions">
        <span role="status">{settings.doNotDisturb ? (tr ? 'Rahatsız Etme açık' : 'Do Not Disturb is on')
          : muted ? (tr ? 'Bildirimler kapalı' : 'Notifications are off')
          : (tr ? 'Örnek bildirim' : 'Sample notification')}</span>
        {!muted && <button type="button" onClick={() => replay(n => n + 1)}>
          <RotateCcw size={14}/>{tr ? 'Yeniden oynat' : 'Replay'}
        </button>}
        {!muted && globalThis.window?.twocode?.triggerTestNotification && <button type="button" onClick={onTest}>
          <Bell size={14}/>{tr ? 'Adada dene' : 'Test on Island'}
        </button>}
      </div>
    </div>
  );
}
