import { AntigravityLogo } from '../installed-apps/InstalledAppLogo';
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
    return <AntigravityLogo size={size}/>;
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
  roboName: 'Bedo',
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
  performanceProfile: 'balanced',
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
  robo: { title: 'Bedo', subtitle: 'Appearance, expressions and sound effects' },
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
  performance: { title: 'Performance', subtitle: 'Tune background resource usage' },
  gameopt: {
    title: 'Game optimization',
    subtitle: 'Choose how Bedo works while you play',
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
