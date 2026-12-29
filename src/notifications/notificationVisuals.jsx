import React, { useState, useEffect } from 'react';
import { Mail } from 'lucide-react';
import { hslToRgb } from '../hooks/useDominantColor';
import { isFocusCompletionNotification } from '../focus/focusCompletionPolicy.mjs';
import {
  formatCalendarNotificationText,
  isCalendarNotification,
  isInternalVirtualAppId,
} from '../calendar/calendarDateFormat.mjs';
import FocusCompleteBadge from '../components/focus/FocusCompleteBadge';
import BedoLogoMark from '../components/BedoLogoMark';
import RealAppIcon from '../RealAppIcon';

function NotifAiProviderGlyph({ provider, size = 26 }) {
  const normalized = String(provider || '').toLowerCase();
  if (normalized === 'claude') {
    return (
      <svg className="ai-provider-logo claude-logo" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path fill="currentColor" d="M17.304 3.541h-3.672l6.696 16.918H24Zm-10.608 0L0 20.459h3.744l1.37-3.553h7.005l1.369 3.553h3.744L10.536 3.541Zm-.371 10.223L8.616 7.82l2.291 5.945Z" />
      </svg>
    );
  }
  return (
    <svg className="ai-provider-logo openai-logo" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M22.282 9.821a6 6 0 0 0-.516-4.91a6.05 6.05 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a6 6 0 0 0-3.998 2.9a6.05 6.05 0 0 0 .743 7.097a5.98 5.98 0 0 0 .51 4.911a6.05 6.05 0 0 0 6.515 2.9A6 6 0 0 0 13.26 24a6.06 6.06 0 0 0 5.772-4.206a6 6 0 0 0 3.997-2.9a6.06 6.06 0 0 0-.747-7.073M13.26 22.43a4.48 4.48 0 0 1-2.876-1.04l.141-.081l4.779-2.758a.8.8 0 0 0 .392-.681v-6.737l2.02 1.168a.07.07 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494M3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085l4.783 2.759a.77.77 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646M2.34 7.896a4.5 4.5 0 0 1 2.366-1.973V11.6a.77.77 0 0 0 .388.677l5.815 3.354l-2.02 1.168a.08.08 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.08.08 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667m2.01-3.023l-.141-.085l-4.774-2.782a.78.78 0 0 0-.785 0L9.409 9.23V6.897a.07.07 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zM8.306 12.863l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.376-3.454l-.142.081L8.704 5.46a.8.8 0 0 0-.393.681zm1.098-2.365l2.602-1.5l2.607 1.5v2.999l-2.597 1.5l-2.607-1.5z" />
    </svg>
  );
}

export function generateAppGradient(name) {
  let hash = 0;
  const str = String(name || 'App').trim();
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  const hue1 = Math.abs(hash) % 360;
  const hue2 = (hue1 + 42) % 360;
  const rgb1 = hslToRgb(hue1, 92, 54);
  const rgb2 = hslToRgb(hue2, 92, 42);
  const toHex = (n) => n.toString(16).padStart(2, '0');
  return {
    rgb: `${rgb1[0]}, ${rgb1[1]}, ${rgb1[2]}`,
    hex: `#${toHex(rgb1[0])}${toHex(rgb1[1])}${toHex(rgb1[2])}`,
    secondaryRgb: `${rgb2[0]}, ${rgb2[1]}, ${rgb2[2]}`,
    secondaryHex: `#${toHex(rgb2[0])}${toHex(rgb2[1])}${toHex(rgb2[2])}`,
  };
}

// Brand color definitions with rich primary + secondary gradients
const NOTIFICATION_BRANDS = [
  { match: /gmail|google.?mail|com\.google\.android\.gm/, rgb: '234, 67, 53', hex: '#EA4335', secondaryRgb: '66, 133, 244', secondaryHex: '#4285F4', brand: 'gmail' },
  { match: /google.?calendar|calendar|takvim|ajanda/, rgb: '66, 133, 244', hex: '#4285F4', secondaryRgb: '52, 168, 83', secondaryHex: '#34A853', brand: 'calendar' },
  { match: /outlook|microsoft\.office\.outlook/, rgb: '0, 120, 212', hex: '#0078D4', secondaryRgb: '0, 90, 158', secondaryHex: '#005A9E', brand: 'outlook' },
  { match: /teams|msteams/, rgb: '98, 100, 167', hex: '#6264A7', secondaryRgb: '70, 71, 117', secondaryHex: '#464775', brand: 'teams' },
  { match: /whatsapp/, rgb: '37, 211, 102', hex: '#25D366', secondaryRgb: '18, 140, 126', secondaryHex: '#128C7E', brand: 'whatsapp' },
  { match: /discord/, rgb: '88, 101, 242', hex: '#5865F2', secondaryRgb: '71, 82, 196', secondaryHex: '#4752C4', brand: 'discord' },
  { match: /telegram/, rgb: '42, 171, 238', hex: '#2AABEE', secondaryRgb: '34, 158, 217', secondaryHex: '#229ED9', brand: 'telegram' },
  { match: /spotify/, rgb: '30, 215, 96', hex: '#1ED760', secondaryRgb: '29, 185, 84', secondaryHex: '#1DB954', brand: 'spotify' },
  { match: /youtube|ytmusic/, rgb: '255, 0, 51', hex: '#FF0033', secondaryRgb: '196, 48, 43', secondaryHex: '#C4302B', brand: 'youtube' },
  { match: /instagram/, rgb: '225, 48, 108', hex: '#E1306C', secondaryRgb: '253, 29, 29', secondaryHex: '#FD1D1D', brand: 'instagram' },
  { match: /slack/, rgb: '97, 31, 105', hex: '#611F69', secondaryRgb: '236, 178, 46', secondaryHex: '#ECB22E', brand: 'slack' },
  { match: /twitter|(^|[\s._-])x($|[\s._-])/, rgb: '29, 155, 240', hex: '#1D9BF0', secondaryRgb: '15, 20, 25', secondaryHex: '#0F1419', brand: 'x' },
  { match: /linkedin/, rgb: '10, 102, 194', hex: '#0A66C2', secondaryRgb: '0, 65, 130', secondaryHex: '#004182', brand: 'linkedin' },
  { match: /facebook|messenger|meta/, rgb: '8, 102, 255', hex: '#0866FF', secondaryRgb: '0, 198, 255', secondaryHex: '#00C6FF', brand: 'facebook' },
  { match: /tiktok/, rgb: '254, 44, 85', hex: '#FE2C55', secondaryRgb: '37, 244, 238', secondaryHex: '#25F4EE', brand: 'tiktok' },
  { match: /snapchat/, rgb: '255, 252, 0', hex: '#FFFC00', secondaryRgb: '230, 220, 0', secondaryHex: '#E6DC00', brand: 'snapchat' },
  { match: /steam/, rgb: '102, 192, 244', hex: '#66C0F4', secondaryRgb: '27, 40, 56', secondaryHex: '#1B2838', brand: 'steam' },
  { match: /epic\s*games|epicgames/, rgb: '0, 120, 242', hex: '#0078F2', secondaryRgb: '49, 49, 49', secondaryHex: '#313131', brand: 'epic' },
  { match: /github/, rgb: '110, 64, 201', hex: '#6E40C9', secondaryRgb: '36, 41, 47', secondaryHex: '#24292F', brand: 'github' },
  { match: /claude|anthropic/, rgb: '217, 119, 87', hex: '#D97757', secondaryRgb: '193, 95, 60', secondaryHex: '#C15F3C', brand: 'claude' },
  { match: /chatgpt|openai/, rgb: '16, 163, 127', hex: '#10A37F', secondaryRgb: '26, 127, 100', secondaryHex: '#1A7F64', brand: 'openai' },
  { match: /codex/, rgb: '97, 152, 255', hex: '#6198FF', secondaryRgb: '138, 92, 246', secondaryHex: '#8A5CF6', brand: 'codex' },
  { match: /antigravity/, rgb: '73, 218, 202', hex: '#49DACA', secondaryRgb: '42, 157, 143', secondaryHex: '#2A9D8F', brand: 'antigravity' },
  { match: /ghelper|g-helper/, rgb: '56, 166, 255', hex: '#38A6FF', secondaryRgb: '0, 184, 116', secondaryHex: '#00B874', brand: 'ghelper' },
  { match: /\bbedo\b|com\.bedo\.assistant/, rgb: '212, 212, 216', hex: '#D4D4D8', secondaryRgb: '113, 113, 122', secondaryHex: '#71717A', brand: 'bedo' },
  { match: /twocode|two.?code/, rgb: '97, 152, 255', hex: '#6198FF', secondaryRgb: '138, 92, 246', secondaryHex: '#8A5CF6', brand: 'twocode' },
  { match: /chrome|google chrome/, rgb: '66, 133, 244', hex: '#4285F4', secondaryRgb: '234, 67, 53', secondaryHex: '#EA4335', brand: 'chrome' },
  { match: /microsoft edge|\bedge\b/, rgb: '10, 155, 140', hex: '#0A9B8C', secondaryRgb: '0, 120, 212', secondaryHex: '#0078D4', brand: 'edge' },
  { match: /firefox|mozilla/, rgb: '255, 113, 57', hex: '#FF7139', secondaryRgb: '255, 59, 48', secondaryHex: '#FF3B30', brand: 'firefox' },
  { match: /visual studio code|vscode/, rgb: '0, 122, 204', hex: '#007ACC', secondaryRgb: '0, 152, 255', secondaryHex: '#0098FF', brand: 'vscode' },
  { match: /onedrive/, rgb: '0, 120, 212', hex: '#0078D4', secondaryRgb: '35, 144, 235', secondaryHex: '#2390EB', brand: 'onedrive' },
  { match: /güç\s*&?\s*pil|power\s*&?\s*battery|enerji\s*tasarrufu|energy\s*saver|battery\s*saver|pil\s*tasarrufu|windows\.systemtoast\.power/i, rgb: '52, 211, 153', hex: '#34D399', secondaryRgb: '16, 185, 129', secondaryHex: '#10B981', brand: 'power' },
  { match: /windows security|defender/, rgb: '0, 164, 239', hex: '#00A4EF', secondaryRgb: '0, 102, 204', secondaryHex: '#0066CC', brand: 'security' },
  { match: /windows|system|ayarlar|settings|explorer|dosya yöneticisi|terminal|cmd|powershell/, rgb: '0, 120, 212', hex: '#0078D4', secondaryRgb: '0, 199, 253', secondaryHex: '#00C7FD', brand: 'windows' },
  { match: /brave/, rgb: '251, 84, 43', hex: '#FB542B', secondaryRgb: '255, 26, 85', secondaryHex: '#FF1A55', brand: 'brave' },
  { match: /notion/, rgb: '35, 35, 35', hex: '#232323', secondaryRgb: '0, 0, 0', secondaryHex: '#000000', brand: 'notion' },
  { match: /riot|valorant|league of legends/, rgb: '235, 0, 41', hex: '#EB0029', secondaryRgb: '20, 20, 20', secondaryHex: '#141414', brand: 'riot' },
  { match: /nvidia|geforce|nvapp/, rgb: '118, 185, 0', hex: '#76B900', secondaryRgb: '68, 114, 0', secondaryHex: '#447200', brand: 'nvidia' },
];

export function resolveNotifBrand(banner, logoAccent) {
  const appIdentity = `${banner?.app || ''} ${banner?.appId || ''}`.toLowerCase();
  const genericApp = /^(windows|notification|unknown|app)?\s*$/i.test(banner?.app || '');
  const fallbackText = genericApp ? `${banner?.title || ''} ${banner?.body || ''}` : '';
  const identity = `${appIdentity} ${fallbackText}`;

  if (isFocusCompletionNotification(banner)) {
    return {
      rgb: '176, 133, 245',
      hex: '#B085F5',
      secondaryRgb: '139, 92, 246',
      secondaryHex: '#8B5CF6',
      brand: 'focus-complete',
    };
  }

  const knownBrand = NOTIFICATION_BRANDS.find(({ match }) => match.test(identity));
  const customAccentRgb = String(banner?.accentRgb || '');
  const customAccentHex = String(banner?.accentHex || '');
  const customAccentSecondaryRgb = String(banner?.accentSecondaryRgb || '');
  const customAccentSecondaryHex = String(banner?.accentSecondaryHex || '');
  const validAccentRgb = (rgb) => /^\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*$/.test(rgb) && rgb.split(',').every((part) => Number(part.trim()) <= 255);
  if (
    /ghelper|g-helper/i.test(appIdentity) &&
    validAccentRgb(customAccentRgb) &&
    /^#[\da-f]{6}$/i.test(customAccentHex) &&
    validAccentRgb(customAccentSecondaryRgb) &&
    /^#[\da-f]{6}$/i.test(customAccentSecondaryHex)
  ) {
    return { rgb: customAccentRgb, hex: customAccentHex, secondaryRgb: customAccentSecondaryRgb, secondaryHex: customAccentSecondaryHex, brand: 'ghelper' };
  }
  if (knownBrand) {
    return {
      ...knownBrand,
      secondaryRgb: knownBrand.secondaryRgb || knownBrand.rgb,
      secondaryHex: knownBrand.secondaryHex || knownBrand.hex,
    };
  }
  if (logoAccent?.isLiveCover) {
    return {
      rgb: logoAccent.rgb,
      hex: logoAccent.hex,
      secondaryRgb: logoAccent.rgb,
      secondaryHex: logoAccent.hex,
      brand: 'native-logo',
    };
  }

  // Dynamic consistent gradient generation for any app
  const appName = banner?.app || banner?.appId || 'Notification';
  const dynamic = generateAppGradient(appName);
  return {
    ...dynamic,
    brand: 'generated-app',
  };
}

export function resolveNotificationPresentation(banner, lang = 'tr') {
  const app = String(banner?.app || 'Windows');
  const title = String(banner?.title || app);
  const rawBody = String(banner?.body || '');
  const body = isCalendarNotification(banner)
    ? formatCalendarNotificationText(rawBody, { lang })
    : rawBody;
  const identity = `${app} ${banner?.appId || ''}`.toLowerCase();
  const text = `${title} ${body}`.toLowerCase();
  const videoCall = /video call|video calling|görüntülü arama|görüntülü arıyor|görüntülü çağrı|görüntülü görüşme/.test(text);
  const audioCall = /voice call|audio call|calling you|incoming call|sesli arama|sesli arıyor|sesli çağrı|seni arıyor|aranıyor/.test(text);
  const call = banner?.notificationKind === 'call' || videoCall || audioCall;
  const chatApp = /whatsapp|telegram|messenger|facebook|instagram|discord|slack|teams|signal|messages|gmail|google.?mail|com\.google\.android\.gm/.test(identity);
  const titleLooksLikeApp = title.toLowerCase() === app.toLowerCase() || /^(incoming|missed|video|voice|audio) (call|arama)|^(new message|message from|\d+ new messages?)\b|^(google mail|gmail|google calendar|whatsapp|telegram|messenger|microsoft teams)(\s|\(|:|$)/i.test(title);
  const bodySender = body.match(/^(.*?)\s+(?:is calling|seni arıyor|arıyor)(?=$|\s|[.,!?])/i)?.[1]?.trim()
    || body.match(/(?:from|arayan|şu kişiden)\s*:?\s*([^\n]+)/i)?.[1]?.trim()
    || body.match(/^([^:–—\n]{1,70})\s*[:–—]\s*\S/)?.[1]?.trim()
    || body.split(/[\n:]/)[0];
  const sender = String(banner?.sender || ((call || chatApp) && titleLooksLikeApp ? bodySender : title))
    .replace(/\s*\((?:gmail|whatsapp|telegram|messenger)\)\s*$/i, '')
    .trim();
  const hasPerson = Boolean(banner?.profileImage || (sender && sender.toLowerCase() !== app.toLowerCase() && (chatApp || call)));
  const kind = call ? (videoCall || banner?.callKind === 'video' ? 'video' : 'audio') : chatApp ? 'message' : 'notification';
  const titleText = hasPerson ? sender : title;
  const subtitle = call
    ? `${kind === 'video' ? (lang === 'tr' ? 'Görüntülü arama' : 'Video call') : (lang === 'tr' ? 'Sesli arama' : 'Voice call')} · ${app}`
    : body;

  return { app, title: titleText, subtitle, sender, hasPerson, kind };
}

export function isSafeNotificationImage(src) {
  if (typeof src !== 'string' || !src.trim()) return false;
  return (
    /^data:image\//i.test(src) ||
    /^https?:\/\//i.test(src) ||
    /^file:\/\//i.test(src) ||
    /^[a-zA-Z]:[/\\]/i.test(src)
  );
}

export function formatNotifTime(timestamp, lang = 'tr') {
  const isTr = lang === 'tr';
  if (!timestamp) return isTr ? 'şimdi' : 'now';
  const now = Date.now();
  const time = typeof timestamp === 'number' ? timestamp : new Date(timestamp).getTime();
  if (isNaN(time)) return isTr ? 'şimdi' : 'now';
  const diffSec = Math.max(0, Math.floor((now - time) / 1000));
  if (diffSec < 45) return isTr ? 'şimdi' : 'now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return isTr ? `${diffMin} dk` : `${diffMin}m`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return isTr ? `${diffHours} sa` : `${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return isTr ? 'dün' : 'yesterday';
  if (diffDays < 7) return isTr ? `${diffDays} gün` : `${diffDays}d`;
  const d = new Date(time);
  return d.toLocaleDateString(isTr ? 'tr-TR' : 'en-US', { day: 'numeric', month: 'short' });
}

export function NotificationAvatar({ banner, brand, presentation, roboAppearance }) {
  const profileImage = isSafeNotificationImage(banner?.profileImage) ? banner.profileImage : '';
  const initials = presentation.sender
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => Array.from(part)[0]?.toLocaleUpperCase('tr-TR') || '')
    .join('');
  const personAvatar = Boolean(profileImage);

  return (
    <div className={`notif-toast-avatar ${personAvatar ? 'is-person-avatar' : 'is-app-avatar'} ${presentation.kind === 'audio' || presentation.kind === 'video' ? 'is-call-avatar' : ''}`}>
      {profileImage ? (
        <>
          <span className="notif-toast-initials is-image-fallback">{initials || '?'}</span>
          <img className="notif-toast-profile-image" src={profileImage} alt={`${presentation.sender} profil fotoğrafı`} onError={(event) => { event.currentTarget.style.display = 'none'; }} />
          <span className="notif-toast-app-chip" aria-label={`${presentation.app} logosu`}>
            <NotifBrandIcon key={`${brand}-${banner?.logo || 'brand'}`} brand={brand} logo={banner?.logo} appName={presentation.app || banner?.app} banner={banner} roboAppearance={roboAppearance} />
          </span>
        </>
      ) : (
        <NotifBrandIcon key={`${brand}-${banner?.logo || 'brand'}`} brand={brand} logo={banner?.logo} appName={presentation.app || banner?.app} banner={banner} roboAppearance={roboAppearance} />
      )}
    </div>
  );
}

const resolvedAppLogoCache = new Map();
const resolvedAppLogoInFlight = new Map();

export function getAppLogoCacheKey(appName, appId) {
  return `${String(appId || '').trim()}|${String(appName || '').trim()}`.toLowerCase();
}

export function resolveCachedAppLogo(appName, appId, title) {
  const key = getAppLogoCacheKey(appName, appId);
  if (!key || key === '|' || !window.twocode?.resolveAppLogo) {
    return Promise.resolve(null);
  }
  if (resolvedAppLogoCache.has(key)) {
    return Promise.resolve(resolvedAppLogoCache.get(key));
  }
  if (resolvedAppLogoInFlight.has(key)) {
    return resolvedAppLogoInFlight.get(key);
  }
  const promise = window.twocode
    .resolveAppLogo({ app: appName, appId, title })
    .then((dataUri) => {
      const valid = isSafeNotificationImage(dataUri) ? dataUri : null;
      resolvedAppLogoCache.set(key, valid);
      return valid;
    })
    .catch(() => null)
    .finally(() => {
      resolvedAppLogoInFlight.delete(key);
    });
  resolvedAppLogoInFlight.set(key, promise);
  return promise;
}

export function NotifBrandIcon({ brand, logo, appName, banner, roboAppearance }) {
  const [logoFailed, setLogoFailed] = useState(false);
  const resolvedAppName = appName || banner?.app || '';
  const resolvedAppId = banner?.appId || '';
  const isInternalVirtualApp = isInternalVirtualAppId(resolvedAppId);
  const cacheKey = getAppLogoCacheKey(resolvedAppName, resolvedAppId);
  const [resolvedLogo, setResolvedLogo] = useState(
    () => (isInternalVirtualApp ? '' : resolvedAppLogoCache.get(cacheKey) || '')
  );

  useEffect(() => {
    setLogoFailed(false);
  }, [logo]);

  useEffect(() => {
    if (isInternalVirtualApp) {
      setResolvedLogo('');
      return;
    }
    const hasDirectLogo = Boolean(logo && isSafeNotificationImage(logo) && !logoFailed);
    if (hasDirectLogo) {
      setResolvedLogo('');
      return;
    }
    const cached = resolvedAppLogoCache.get(cacheKey);
    if (cached !== undefined) {
      setResolvedLogo(cached || '');
      return;
    }
    let cancelled = false;
    resolveCachedAppLogo(resolvedAppName, resolvedAppId, banner?.title).then((dataUri) => {
      if (!cancelled && dataUri) {
        setResolvedLogo(dataUri);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isInternalVirtualApp, logo, logoFailed, cacheKey, resolvedAppName, resolvedAppId, banner?.title]);

  const powerIdentity = `${resolvedAppName} ${resolvedAppId} ${banner?.title || ''} ${banner?.body || ''}`;
  const isPowerNotif =
    brand === 'power' ||
    /güç\s*&?\s*pil|power\s*&?\s*battery|windows\.systemtoast\.power/i.test(`${resolvedAppName} ${resolvedAppId}`);
  if (isPowerNotif) {
    const isLowBattery = /düşük|zayıf|kritik|low\s*battery|critical/i.test(powerIdentity);
    const bg = isLowBattery
      ? 'linear-gradient(145deg, #F59E0B, #EF4444)'
      : 'linear-gradient(145deg, #34D399, #059669)';
    return (
      <div
        className="notif-custom-app-badge"
        style={{
          background: bg,
          boxShadow: isLowBattery
            ? 'inset 0 1px 0 rgba(255,255,255,0.28), 0 4px 12px rgba(239,68,68,0.32)'
            : 'inset 0 1px 0 rgba(255,255,255,0.28), 0 4px 12px rgba(16,185,129,0.32)',
        }}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="2.5" y="6.5" width="16.5" height="11" rx="3" stroke="#ffffff" strokeWidth="1.9" />
          <path d="M20.8 10v4" stroke="#ffffff" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M11.6 8.6L8.8 12.2h2.6l-.8 3.2 3-3.6h-2.6l.6-3.2z" fill="#ffffff" />
        </svg>
      </div>
    );
  }

  if (brand === 'focus-complete' || isFocusCompletionNotification(banner)) {
    return <FocusCompleteBadge key={banner?.id || 'focus-complete'} />;
  }

  const b = String(brand || '').toLowerCase();
  if (b === 'bedo' || /\bbedo\b|com\.bedo\.assistant/i.test(`${resolvedAppName} ${resolvedAppId}`)) {
    return <BedoLogoMark size={28} appearance={roboAppearance} />;
  }
  if (b === 'gemini' || /gemini/i.test(`${resolvedAppName} ${resolvedAppId}`)) {
    return <RealAppIcon sc={{ id: 'gemini-agent-mark', type: 'gemini' }} size={26} />;
  }

  const effectiveLogo = (!logoFailed && logo && isSafeNotificationImage(logo) ? logo : '') || resolvedLogo;
  if (effectiveLogo && isSafeNotificationImage(effectiveLogo)) {
    return <img src={effectiveLogo} alt="" className="notif-toast-app-logo" onError={() => { if (!logoFailed && logo) setLogoFailed(true); else setResolvedLogo(''); }} />;
  }
  const name = String(appName || banner?.app || banner?.title || '').toLowerCase();

  if (b === 'gmail' || /gmail|google.?mail/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="2" y="3" width="20" height="18" rx="4" fill="#ffffff" />
        <path d="M4.5 17.5V7.2l7.5 5.5 7.5-5.5v10.3" fill="none" stroke="#EA4335" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M4.5 7.2v10.3" stroke="#4285F4" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M19.5 7.2v10.3" stroke="#34A853" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M12 12.7 19.5 7.2" stroke="#FBBC04" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (b === 'calendar' || /calendar|takvim|ajanda/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="4" width="18" height="17" rx="4" fill="#ffffff" />
        <path d="M3 8a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3V10H3z" fill="#4285F4" />
        <path d="M7 2.5v3.5M17 2.5v3.5" stroke="#EA4335" strokeWidth="2" strokeLinecap="round" />
        <text x="12" y="18" textAnchor="middle" fontFamily="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" fontSize="8.5" fontWeight="800" fill="#4285F4">31</text>
      </svg>
    );
  }
  if (b === 'whatsapp' || /whatsapp/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="url(#gh-wa-grad)" />
        <defs>
          <linearGradient id="gh-wa-grad" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
            <stop stopColor="#25D366" />
            <stop offset="1" stopColor="#128C7E" />
          </linearGradient>
        </defs>
        <path
          d="M12 4.2C7.7 4.2 4.2 7.7 4.2 12c0 1.4.4 2.8 1.1 4L4 20l4.2-1.1c1.2.6 2.5 1 3.8 1 4.3 0 7.8-3.5 7.8-7.8S16.3 4.2 12 4.2zm4.6 11.1c-.2.6-1.1 1-1.5 1.1-.4.1-.9.1-1.5-.1-.4-.1-.8-.3-1.4-.5-2.4-1-3.9-3.4-4-3.6-.1-.2-.9-1.3-.9-2.5 0-1.2.6-1.7.8-2 .2-.2.5-.3.7-.3h.5c.2 0 .4 0 .6.5.2.5.7 1.7.8 1.8.1.1.1.3 0 .4s-.2.3-.3.4l-.3.3c-.1.1-.2.2 0 .5.2.3.7 1.1 1.4 1.8 1 .9 1.8 1.1 2 .1.2-.2.7-.8.9-1.1.2-.3.4-.2.6-.1.2.1 1.4.7 1.6.8.2.1.4.2.5.3 0 .2 0 .7-.4 1.3z"
          fill="#FFFFFF"
        />
      </svg>
    );
  }
  if (b === 'discord' || /discord/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="#5865F2" />
        <path
          d="M17.4 6.8c-.9-.4-1.9-.7-2.9-.9-.1.3-.3.6-.4.9-1.1-.2-2.2-.2-3.3 0-.1-.3-.3-.6-.4-.9-1 .2-2 .5-2.9.9-1.8 2.7-2.3 5.4-2.1 8.1 1.2.9 2.4 1.5 3.6 1.8.3-.4.6-.8.8-1.3-.4-.2-.8-.4-1.2-.6.1-.1.2-.2.3-.2 2.3 1.1 4.8 1.1 7.1 0 .1.1.2.2.3.2-.4.2-.8.4-1.2.6.2.4.5.9.8 1.3 1.2-.4 2.4-.9 3.6-1.8.3-3.1-.5-5.7-2.2-8.1zm-7.2 6.4c-.7 0-1.3-.6-1.3-1.4 0-.8.6-1.4 1.3-1.4.7 0 1.3.6 1.3 1.4 0 .8-.6 1.4-1.3 1.4zm3.6 0c-.7 0-1.3-.6-1.3-1.4 0-.8.6-1.4 1.3-1.4.7 0 1.3.6 1.3 1.4 0 .8-.6 1.4-1.3 1.4z"
          fill="#FFFFFF"
        />
      </svg>
    );
  }
  if (b === 'telegram' || /telegram/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="url(#gh-tg-grad)" />
        <defs>
          <linearGradient id="gh-tg-grad" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
            <stop stopColor="#2AABEE" />
            <stop offset="1" stopColor="#229ED9" />
          </linearGradient>
        </defs>
        <path
          d="M18.8 5.6L4.5 11.1c-1 .4-1 1-.2 1.2l3.7 1.1 8.5-5.4c.4-.2.8-.1.5.2l-6.9 6.2h-.1l-.2 3.8c.4 0 .5-.2.7-.4l1.8-1.7 3.7 2.7c.7.4 1.2.2 1.4-.6l2.4-11.5c.3-1-.4-1.5-1-.9z"
          fill="#FFFFFF"
        />
      </svg>
    );
  }
  if (b === 'spotify' || /spotify/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="#1ED760" />
        <path
          d="M16.5 9.7c-2.9-1.7-7.6-1.9-10.3-1.1-.4.1-.9-.1-1-.5-.1-.4.1-.9.5-1 3.1-.9 8.3-.7 11.5 1.2.4.2.5.7.3 1.1-.2.4-.6.5-1 .3zm-.9 3.6c-.2.3-.6.4-1 .2-2-.9-5.1-1.3-7.5-.6-.3.1-.7-.1-.8-.4-.1-.3.1-.7.4-.8 2.7-.8 6.1-.4 8.4.6.4.2.5.7.3 1zm-1.1 2.3c-.2.2-.5.3-.7.1-1.8-1.1-4-1.3-6.5-.7-.3.1-.5-.1-.6-.4-.1-.3.1-.5.4-.6 2.8-.6 5.3-.4 7.3.9.2.2.3.5.1.7z"
          fill="#000000"
        />
      </svg>
    );
  }
  if (b === 'youtube' || /youtube|ytmusic/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="#FF0000" />
        <polygon points="9.5,7.5 16.5,12 9.5,16.5" fill="#FFFFFF" />
      </svg>
    );
  }
  if (b === 'instagram' || /instagram/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="url(#gh-ig-grad)" />
        <defs>
          <linearGradient id="gh-ig-grad" x1="0" y1="24" x2="24" y2="0" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FCB045" />
            <stop offset="0.5" stopColor="#FD1D1D" />
            <stop offset="1" stopColor="#833AB4" />
          </linearGradient>
        </defs>
        <rect x="5.5" y="5.5" width="13" height="13" rx="3.5" stroke="#FFFFFF" strokeWidth="1.8" />
        <circle cx="12" cy="12" r="3" stroke="#FFFFFF" strokeWidth="1.8" />
        <circle cx="15.5" cy="8.5" r="0.9" fill="#FFFFFF" />
      </svg>
    );
  }
  if (b === 'x' || /twitter|\bx\b/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="#000000" />
        <path
          d="M16.5 5.5h2.1l-4.6 5.3 5.4 7.2h-4.3l-3.3-4.4-3.8 4.4H5.9l4.9-5.6L5.5 5.5h4.4l3 4 3.6-4zm-.7 11.2h1.2L8.3 6.7H7L15.8 16.7z"
          fill="#FFFFFF"
        />
      </svg>
    );
  }
  if (b === 'steam' || /steam/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="url(#gh-steam-grad)" />
        <defs>
          <linearGradient id="gh-steam-grad" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
            <stop stopColor="#1B2838" />
            <stop offset="1" stopColor="#2A475E" />
          </linearGradient>
        </defs>
        <circle cx="14.5" cy="8.5" r="3.2" stroke="#66C0F4" strokeWidth="1.8" fill="none" />
        <circle cx="9" cy="15.5" r="2.2" stroke="#66C0F4" strokeWidth="1.6" fill="none" />
        <path d="M12.5 10.5L8.5 14" stroke="#66C0F4" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (b === 'vscode' || /visual studio code|vscode/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="#1E1E1E" />
        <path d="M17.5 4.5l-6 5.5-4-3-3 1.5 3 3.5-3 3.5 3 1.5 4-3 6 5.5 2.5-1V5.5l-2.5-1zM15 15.5l-4-3.5 4-3.5v7z" fill="#007ACC" />
      </svg>
    );
  }
  if (b === 'chrome' || /chrome/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="#FFFFFF" />
        <circle cx="12" cy="12" r="4" fill="#4285F4" />
        <path d="M12 4a8 8 0 0 1 6.9 4H12z" fill="#EA4335" />
        <path d="M18.9 8A8 8 0 0 1 15.5 18.5L12 12z" fill="#FBBC04" />
        <path d="M15.5 18.5A8 8 0 0 1 5.1 8H12z" fill="#34A853" />
      </svg>
    );
  }
  if (b === 'edge' || /microsoft edge|\bedge\b/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="url(#gh-edge-grad)" />
        <defs>
          <linearGradient id="gh-edge-grad" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
            <stop stopColor="#0A9B8C" />
            <stop offset="1" stopColor="#0078D4" />
          </linearGradient>
        </defs>
        <path d="M12 5a7 7 0 0 1 7 7c0 4-3 7-7 7s-7-3-7-7c0-2 1-4 3-5 .5 1.5 1.5 2.5 3 2.5 2 0 3-1.5 3-3.5 0-1-.3-1.8-.8-2.4C10.7 5.2 11.3 5 12 5z" fill="#FFFFFF" />
      </svg>
    );
  }
  if (b === 'firefox' || /firefox|mozilla/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="url(#gh-ff-grad)" />
        <defs>
          <linearGradient id="gh-ff-grad" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FF7139" />
            <stop offset="1" stopColor="#FF3B30" />
          </linearGradient>
        </defs>
        <circle cx="12" cy="12" r="5" fill="#FFCC00" />
        <circle cx="12" cy="12" r="3.5" fill="#007ACC" />
      </svg>
    );
  }
  if (b === 'github' || /github/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="#24292F" />
        <path
          d="M12 4.5a7.5 7.5 0 0 0-2.4 14.6c.4.1.5-.2.5-.4v-1.4c-2.1.5-2.5-.9-2.5-.9-.3-.8-.8-1-.8-1-.7-.5.1-.5.1-.5.8.1 1.2.8 1.2.8.7 1.2 1.8.8 2.2.6.1-.5.3-.8.5-1-1.7-.2-3.4-.8-3.4-3.7 0-.8.3-1.5.8-2-.1-.2-.4-1 .1-2 0 0 .6-.2 2.1.8a7.2 7.2 0 0 1 3.8 0c1.5-1 2.1-.8 2.1-.8.5 1 .2 1.8.1 2 .5.5.8 1.2.8 2 0 2.9-1.8 3.5-3.5 3.7.3.3.6.8.6 1.6v2.4c0 .2.1.5.5.4A7.5 7.5 0 0 0 12 4.5z"
          fill="#FFFFFF"
        />
      </svg>
    );
  }
  if (b === 'slack' || /slack/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="#FFFFFF" />
        <path d="M6 10.5a1.5 1.5 0 1 1 1.5-1.5v1.5H6zm2.5 0a1.5 1.5 0 1 1 3 0v4a1.5 1.5 0 1 1-3 0v-4z" fill="#36C5F0" />
        <path d="M13.5 6a1.5 1.5 0 1 1 1.5 1.5H13.5V6zm0 2.5a1.5 1.5 0 1 1 0 3h-4a1.5 1.5 0 1 1 0-3h4z" fill="#2EB67D" />
        <path d="M18 13.5a1.5 1.5 0 1 1-1.5 1.5v-1.5H18zm-2.5 0a1.5 1.5 0 1 1-3 0v-4a1.5 1.5 0 1 1 3 0v4z" fill="#ECB22E" />
        <path d="M10.5 18a1.5 1.5 0 1 1-1.5-1.5h1.5V18zm0-2.5a1.5 1.5 0 1 1 0-3h4a1.5 1.5 0 1 1 0 3h-4z" fill="#E01E5A" />
      </svg>
    );
  }
  if (b === 'teams' || /teams|msteams/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="#6264A7" />
        <circle cx="15.5" cy="8.5" r="2" fill="#FFFFFF" opacity="0.85" />
        <path d="M13.5 12h4c1 0 2 .8 2 1.8V15h-8v-1.2c0-1 1-1.8 2-1.8z" fill="#FFFFFF" opacity="0.85" />
        <circle cx="9.5" cy="9.5" r="2.5" fill="#FFFFFF" />
        <path d="M7 14h5c1.1 0 2 .9 2 2v1.5H5V16c0-1.1.9-2 2-2z" fill="#FFFFFF" />
      </svg>
    );
  }
  if (b === 'outlook' || /outlook/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="#0078D4" />
        <path d="M5 8l7 4.5L19 8v8a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V8z" fill="#FFFFFF" opacity="0.4" />
        <rect x="4.5" y="6" width="9" height="12" rx="2" fill="#FFFFFF" />
        <text x="9" y="14.5" textAnchor="middle" fontFamily="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" fontSize="8" fontWeight="850" fill="#0078D4">O</text>
      </svg>
    );
  }
  if (b === 'linkedin' || /linkedin/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="#0A66C2" />
        <text x="12" y="16.5" textAnchor="middle" fontFamily="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" fontSize="13" fontWeight="850" fill="#FFFFFF">in</text>
      </svg>
    );
  }
  if (b === 'facebook' || /facebook|meta|messenger/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="#0866FF" />
        <path d="M13 18v-5.5h2l.3-2.3H13V8.8c0-.7.2-1.1 1.2-1.1h1.1V5.7c-.2 0-.9-.1-1.8-.1-1.8 0-3 1.1-3 3.1v1.5H8.5v2.3H10.5V18H13z" fill="#FFFFFF" />
      </svg>
    );
  }
  if (b === 'tiktok' || /tiktok/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="#000000" />
        <path d="M16.5 8.5c-1-.2-1.9-.9-2.2-1.8h-2.1v9c0 1.2-1 2.2-2.2 2.2s-2.2-1-2.2-2.2 1-2.2 2.2-2.2c.3 0 .5 0 .8.1v-2.2c-.3 0-.5-.1-.8-.1-2.4 0-4.3 1.9-4.3 4.4s1.9 4.4 4.3 4.4 4.3-1.9 4.3-4.4v-4.8c1.1.8 2.4 1.2 3.8 1.2V10.2c-1.3 0-2.4-.7-2.9-1.7h1.6V8.5z" fill="#25F4EE" />
        <path d="M15.5 7.5c-1-.2-1.9-.9-2.2-1.8h-2.1v9c0 1.2-1 2.2-2.2 2.2s-2.2-1-2.2-2.2 1-2.2 2.2-2.2c.3 0 .5 0 .8.1v-2.2c-.3 0-.5-.1-.8-.1-2.4 0-4.3 1.9-4.3 4.4s1.9 4.4 4.3 4.4 4.3-1.9 4.3-4.4v-4.8c1.1.8 2.4 1.2 3.8 1.2V9.2c-1.3 0-2.4-.7-2.9-1.7h1.6V7.5z" fill="#FE2C55" opacity="0.8" />
      </svg>
    );
  }
  if (b === 'windows' || b === 'security' || /windows|system|ayarlar|settings|defender|explorer/.test(name)) {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="url(#gh-win-grad)" />
        <defs>
          <linearGradient id="gh-win-grad" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
            <stop stopColor="#0078D4" />
            <stop offset="1" stopColor="#00C7FD" />
          </linearGradient>
        </defs>
        <rect x="5.5" y="5.5" width="5.8" height="5.8" rx="1" fill="#FFFFFF" />
        <rect x="12.7" y="5.5" width="5.8" height="5.8" rx="1" fill="#FFFFFF" />
        <rect x="5.5" y="12.7" width="5.8" height="5.8" rx="1" fill="#FFFFFF" />
        <rect x="12.7" y="12.7" width="5.8" height="5.8" rx="1" fill="#FFFFFF" />
      </svg>
    );
  }
  if (b === 'claude' || /claude|anthropic/.test(name)) {
    return <NotifAiProviderGlyph provider="claude" size={26} />;
  }
  if (b === 'openai' || /chatgpt|openai/.test(name)) {
    return <NotifAiProviderGlyph provider="ChatGPT" size={26} />;
  }
  if (b === 'codex' || b === 'twocode' || /twocode|codex/.test(name)) {
    return (
      <div className="notif-custom-app-badge" style={{ background: 'linear-gradient(135deg, #6198FF, #8A5CF6)' }}>
        <span className="notif-badge-letter">2</span>
      </div>
    );
  }
  if (b === 'antigravity' || /antigravity/.test(name)) {
    return <RealAppIcon sc={{ id: 'antigravity-agent-mark', type: 'antigravity' }} size={26} />;
  }
  if (b === 'gemini' || /gemini/.test(name)) {
    return <RealAppIcon sc={{ id: 'gemini-agent-mark', type: 'gemini' }} size={26} />;
  }
  if (b === 'ghelper' || /ghelper|g-helper/.test(name)) {
    return (
      <div className="notif-custom-app-badge" style={{ background: 'linear-gradient(135deg, #38A6FF, #00B874)' }}>
        <span className="notif-badge-letter">G</span>
      </div>
    );
  }
  if (b === 'mail' || /mail|posta/.test(name)) {
    return (
      <div className="notif-custom-app-badge" style={{ background: 'linear-gradient(135deg, #0078D4, #4285F4)' }}>
        <Mail size={17} strokeWidth={2.4} color="#ffffff" />
      </div>
    );
  }

  // Universal dynamic monogram tile for all other applications
  const effectiveName = appName || banner?.app || banner?.title || 'App';
  const initial = String(effectiveName).trim().charAt(0).toLocaleUpperCase('tr-TR') || 'A';
  const grad = generateAppGradient(effectiveName);

  return (
    <div
      className="notif-custom-app-badge"
      style={{
        background: `linear-gradient(135deg, ${grad.hex}, ${grad.secondaryHex})`,
      }}
    >
      <span className="notif-badge-letter">{initial}</span>
    </div>
  );
}
