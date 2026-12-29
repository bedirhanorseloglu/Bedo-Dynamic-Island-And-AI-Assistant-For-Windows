import React from 'react';
import { readStoredTheme } from '../../theme/theme';
import { BedoWardrobeAvatar } from '../wardrobe/OutfitVector.jsx';

export function ProviderSymbol({ provider, size = 16 }) {
  if (provider === 'claude') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M12 1.8L13.55 7.95L18.1 3.45L15.6 9.3L21.7 8.1L16.35 11.4L22.2 13.75L16.05 13.95L19.45 19.15L14.2 15.65L13.95 21.8L11.9 16.0L8.85 21.45L9.95 15.35L4.35 18.2L8.45 13.5L2.25 12.75L8.05 10.65L3.1 6.75L9.15 8.55L7.65 2.45L11.2 7.75L12 1.8Z"
          fill="#D97757"
        />
      </svg>
    );
  }
  if (provider === 'codex') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M6.8 18.5C4.1 18.5 2 16.4 2 13.8C2 11.5 3.65 9.6 5.85 9.2C6.65 6.2 9.4 4 12.65 4C16.35 4 19.4 6.8 19.65 10.4C21.05 10.95 22 12.3 22 13.9C22 16.45 19.9 18.5 17.3 18.5H6.8Z"
          fill="#F8FAFC"
        />
        <path d="M7.5 10.8L10.3 12.8L7.5 14.8" stroke="#0F172A" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        <line x1="12.2" y1="15.2" x2="15.6" y2="15.2" stroke="#0F172A" strokeWidth="1.9" strokeLinecap="round" />
      </svg>
    );
  }
  if (provider === 'antigravity') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="agGradTop" x1="12" y1="2" x2="12" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F59E0B" />
            <stop offset="28%" stopColor="#EF4444" />
            <stop offset="56%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#2563EB" />
          </linearGradient>
          <linearGradient id="agGradLeft" x1="4" y1="16" x2="13" y2="5" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1D4ED8" />
            <stop offset="55%" stopColor="#22C55E" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M12 2.4C14.3 2.4 16.05 6.25 18.2 12.1C19.6 15.9 21.15 18.95 21.65 20.15C22.05 21.1 21.25 22 20.15 21.7C18.05 21.1 16.4 18.75 15.1 15.85C14.1 13.65 13.15 12.5 12 12.5C10.85 12.5 9.9 13.65 8.9 15.85C7.6 18.75 5.95 21.1 3.85 21.7C2.75 22 1.95 21.1 2.35 20.15C2.85 18.95 4.4 15.9 5.8 12.1C7.95 6.25 9.7 2.4 12 2.4Z"
          fill="url(#agGradTop)"
        />
        <path
          d="M12 2.4C9.7 2.4 7.95 6.25 5.8 12.1C4.4 15.9 2.85 18.95 2.35 20.15C1.95 21.1 2.75 22 3.85 21.7C5.95 21.1 7.6 18.75 8.9 15.85C9.9 13.65 10.85 12.5 12 12.5V2.4Z"
          fill="url(#agGradLeft)"
          opacity="0.78"
        />
      </svg>
    );
  }
  return null;
}

export const DEFAULT_SETTINGS = {
  userName: '',
  theme: readStoredTheme(),
  onboardingCompleted: false,
  googleEmail: '',
  googleConnected: false,
  calEnabled: false,
  newMailEnabled: false,
  mailFileEnabled: false,
  claudeEnabled: true,
  codexEnabled: true,
  geminiEnabled: true,
  claudeApiKey: '',
  codexApiKey: '',
  geminiApiKey: '',
  bedoVoice: 'Charon',
  bedoEnableWake: true,
  bedoPauseMedia: true,
  bedoAutoStart: true,
  antigravityApiKey: '',
  apps: [],
  showAppsInDock: true,
  closeIslandOnAppOpen: false,
  roboBuddy: true,
  roboName: 'Robo',
  eyePreset: 'Classic',
  workingEyeColor: '#f59e0b',
  doneEyeColor: '#22c55e',
  errorEyeColor: '#ef4444',
  facesEnabled: true,
  blinkingEnabled: true,
  dancingEnabled: true,
  sleepEffectEnabled: true,
  fallAsleepMinutes: 10,
  startupAnimEnabled: true,
  hungerEnabled: true,
  outfit: 'None',
  bodyColor: 'Night',
  eyeColorName: 'White',
  eyeColorHex: '#ffffff',
  soundEffects: true,
  globalShortcutsEnabled: true,
  startWithWindows: true,
  seasonalOutfits: true,
  countryCode: 'AUTO',
  language: 'English',
  windowsNotifications: true,
  suppressWindowsBanners: false,
  suppressWindowsOsd: false,
  lastSeenReleaseVersion: '',
  doNotDisturb: false,
  notifShowWhere: 'In the island',
  notifSize: 'Big',
  notifDurationSec: 5,
  notifSound: 'Ding',
  notifColor: '#3b82f6',
  notifShowText: 'Show',
  notifDuringFocus: false,
  notifDuringGames: false,
  islandSize: 'Normal',
  islandStyle: 'Attached',
  islandSeeThrough: 4,
  islandMusicColour: true,
  islandOpenMode: 'On hover',
  leftOfRobo: 'Nothing',
  roboEyesVisible: true,
  rightOfRobo: 'Nothing',
  clockFormat: 'Automatic',
  lyricsEnabled: true,
  contextualPeekEnabled: true,
  focusGuardEnabled: false,
  focusGuardOnlyDuringFocus: false,
  focusGuardApps: ['YouTube', 'TikTok', 'Instagram'],
  focusGuardCustom: '',
  focusGuardWaitSec: 5,
  focusGuardLeaveMin: 5,
  gameOptEnabled: true,
  gameOptHideIsland: true,
  gameOptPauseAnimations: true,
  gameOptDisableBlur: true,
  gameOptPauseBackgroundPolling: true,
  gameOptPauseBedoVoice: false,
  gameOptAllowHudAndNotifs: true,
  gameOptDeepHideWindow: false,
};

export const PAGE_HEADERS = {
  home: { title: 'Home', subtitle: '' },
  connections: { title: 'Agents', subtitle: 'Connect Codex and Antigravity to Bedo' },
  aichat: { title: 'AI & Chat', subtitle: "Which AI Bedo's chat talks to" },
  bedochat: { title: 'Chat History', subtitle: 'Your text, voice, and screen conversations with Bedo' },
  apps: { title: 'Apps', subtitle: 'Pick which apps are in your Bedo' },
  robo: { title: 'Bedo', subtitle: 'His name, eyes, behaviour and badges', hasSearch: true },
  wardrobe: {
    title: 'Wardrobe',
    subtitle: 'Pick what Bedo wears. He tries it on right away.',
  },
  account: { title: 'Account', subtitle: 'Your account and your Bedo' },
  general: {
    title: 'General',
    subtitle: 'Language, behaviour and Bedo itself',
    hasSearch: true,
  },
  typography: { title: 'Typography', subtitle: 'Choose the fonts used across Bedo' },
  notifications: { title: 'Notifications', subtitle: '' },
  island: {
    title: 'Island',
    subtitle: 'How the island looks and what it shows',
    hasSearch: true,
  },
  focusguard: {
    title: 'Focus guard',
    subtitle: 'Bedo stops you for a moment when something distracts you',
    hasSearch: true,
  },
  gameopt: {
    title: 'Game optimization',
    subtitle: 'Automatically manages FPS-heavy features during games and restores them on exit',
  },
  news: { title: 'News', subtitle: 'What is new in Bedo' },
  support: { title: 'Support Bedo', subtitle: 'Help Bedo grow' },
};

export const NOTIFICATION_ITEMS = [
  { group: 'MAIL AND OTHER APPS', items: ['New mail', 'Mail sent', "Other apps' notifications"] },
  {
    group: 'CLAUDE AND AI',
    items: [
      'Claude asks for permission',
      'Claude has a question',
      'Claude is done',
      'Claude: error',
      'ChatGPT or Claude in your browser',
      'Claude limit almost full',
    ],
  },
  { group: 'FOCUS', items: ['Focus done', 'Back to work'] },
  {
    group: 'MUSIC AND SOUND',
    items: ['Next or previous song', 'Sound moved', "Can't jump in this song", 'Volume'],
  },
  {
    group: 'PHONE, CALENDAR, BATTERY',
    items: [
      'Received from your phone',
      'Calendar: in 10 minutes',
      'Calendar linked',
      'Battery low',
      'Headphones almost empty',
    ],
  },
];

export const BODY_COLOR_HEX = {
  Cloud: '#f4f4f5',
  Mint: '#6ee7b7',
  Sky: '#7dd3fc',
  Rose: '#f9a8d4',
  Classic: '#4b5563',
  Night: '#27272a',
  Blue: '#3b82f6',
  Purple: '#8b5cf6',
  Pink: '#ec4899',
  Gold: '#f59e0b',
};

// Unified sculpted Bedo avatar matching the Wardrobe Studio & Dynamic Island
export function RoboCrownAvatar({ outfit = 'None', size = 64, eyeHex = '#ffffff', bodyColor = 'Night' }) {
  return (
    <BedoWardrobeAvatar
      outfit={outfit}
      size={size}
      eyeHex={eyeHex}
      bodyColor={bodyColor}
    />
  );
}
