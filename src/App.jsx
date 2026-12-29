import React, { Suspense, lazy, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import './styles.css';
import { useDominantColor, hslToRgb } from './hooks/useDominantColor';
import NotifToastLayer from './components/island/NotifToastLayer';
import OperatorLiveLayer from './components/island/OperatorLiveLayer';
import SystemHudLayer from './components/island/SystemHudLayer';
import BatteryAlertLayer from './components/island/BatteryAlertLayer';
import RoboTabView from './components/island/RoboTabView';
import HomeTabView from './components/island/HomeTabView';
import ClipsTabView from './components/island/ClipsTabView';
import CodeTabView from './components/island/CodeTabView';
import {
  generateAppGradient,
  resolveNotifBrand,
  resolveNotificationPresentation,
  isSafeNotificationImage,
  formatNotifTime,
  NotificationAvatar,
  getAppLogoCacheKey,
  resolveCachedAppLogo,
  NotifBrandIcon,
} from './notifications/notificationVisuals';
import RealAppIcon from './RealAppIcon';
import {
  EXPANDED_IDLE_HIBERNATE_MS,
  shouldHibernateExpandedLayer,
  shouldMountCollapsedLayer,
} from './performance/memoryHygiene.mjs';
import './components/island-yield/island-yield.css';
import { resolveRightClickIntent } from './components/island-context-menu/contextMenuPolicy.mjs';
import {
  evaluateHoverCollapse,
  isBedoTurnBusy,
  POST_REPLY_AUTO_PAUSE_DELAY_MS,
  shouldAutoPauseBedo,
  TURN_ACTIVITY_GRACE_MS,
} from './components/island-hover/hoverCollapsePolicy.mjs';
import { shouldPersistNotification, shouldSuppressPowerNotificationToast } from './notification-history-policy.mjs';
import {
  buildFocusCompletionNotification,
  isFocusCompletionNotification,
  resolvePostToastMode,
  shouldBypassNotificationFilters,
  shouldSyncCollapsedIslandMode,
} from './focus/focusCompletionPolicy.mjs';
import { resolveRulerMinutesFromRatio } from './focus/focusRuler.mjs';
import ControlCenterVolumeSlider from './components/volume/ControlCenterVolumeSlider.jsx';
import ControlCenterMenuPopover from './components/control-menu/ControlCenterMenuPopover.jsx';
const AllAppsOverlay = lazy(() => import('./components/all-apps/AllAppsOverlay.jsx'));
import { clampVolumePercent, resolveMuteToggle } from './volume/volumeControl.mjs';
const FocusTabView = lazy(() => import('./components/focus/FocusTabView.jsx'));
const NotificationHistoryPanel = lazy(() => import('./components/notification-history/NotificationHistoryPanel.jsx'));
import ModesTabView, { getModeIconComponent } from './components/modes/ModesTabView.jsx';
import { ModesDockIcon } from './components/modes/ModeIcons.jsx';
import {
  getActiveModeRuleCount,
  getModeDefinition,
  getNormalModeSettingsReset,
  planModeTransition,
  readModePreferences,
  resolveEffectiveModeEffects,
  toggleModeRule,
  writeModePreferences,
} from './modes/modesState.mjs';
import MusicTabView, { formatMMSS, useIsolatedMediaPosition } from './components/MusicTabView.jsx';
import CustomizeCarousel from './components/home-layouts/CustomizeCarousel.jsx';
import GridHomeLayout from './components/home-layouts/GridHomeLayout.jsx';
import DialHomeLayout from './components/home-layouts/DialHomeLayout.jsx';
import MinimalHomeLayout from './components/home-layouts/MinimalHomeLayout.jsx';
import {
  HOME_LAYOUTS,
  readSavedHomeLayoutIndex,
  saveHomeLayoutIndex,
} from './home-layouts/homeLayoutState.mjs';
import MusicAmbientDock from './components/music-tab/MusicAmbientDock.jsx';
import DockShortcutsPill from './components/dock/DockShortcutsPill.jsx';
import NotesCanvasView from './components/notes/NotesCanvasView.jsx';
import {
  applyOptimisticMediaAction,
  reconcileIncomingMediaState,
} from './components/media/mediaControlState.mjs';
import {
  resolveMediaPosition,
  computeLyricIndex,
  computeNextLyricDelayMs,
} from './components/media/lyricsTiming.mjs';
import { applyThemeToDocument, readStoredTheme } from './theme/theme';
import {
  computeOptimalIslandScale,
  computeOptimalIdleWidth,
} from './islandScale.mjs';
import {
  resolveEffectiveClockColor,
  resolveLightAmbientRgb,
  resolveShellBgOpacity,
} from './theme/themeState.mjs';
import {
  Home,
  Terminal,
  Music,
  Timer,
  Inbox,
  Copy,
  FileText,
  Calendar,
  Mail,
  Volume2,
  VolumeX,
  Wifi,
  Bluetooth,
  MoreHorizontal,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Laptop,
  Fan,
  Flame,
  Leaf,
  Zap,
  Bike,
  Car,
  Rocket,
  Flower2,
  Plus,
  Check,
  X,
  Mic,
  ArrowUp,
  Gamepad2,
  Shield,
  Bell,
  Settings,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Video,
  Sun,
  Trash2,
  Search,
  ExternalLink,
  Target,
  Tag,
  Bot,
  Sunrise,
  MicOff,
  Gauge,
  Layers,
  Lock,
  Cpu,
  Palette,
  Keyboard,
  Sparkles,
  Activity,
  Paperclip,
  AlignLeft,
  Touchpad as TouchpadIcon,
  UploadCloud,
  Smartphone,
  Image as ImageIcon,
  File as FileIcon,
} from 'lucide-react';
import RoboEyes from './RoboEyes';
const MirrorOverlay = lazy(() => import('./components/MirrorOverlay'));
const PerfMonitorTab = lazy(() => import('./components/PerfMonitorTab'));
const DropShareTab = lazy(() => import('./components/DropShareTab'));
import NotifToastContent from './components/NotifToastContent';
import NotifDepthStack from './components/notifications/NotifDepthStack.jsx';
import ExpandedNotifCurtain from './components/notifications/ExpandedNotifCurtain.jsx';
import {
  pushNotificationToStack,
  dismissNotificationFromStack,
  cycleNotificationStack,
  patchNotificationStackLogo,
  computeNotifStackLayout,
  advanceNotificationStackOnTimeout,
  shouldSuppressExpandedNotifCurtain,
} from './notifications/notificationStackState.mjs';
import {
  computeNotifToastWidth,
  resolveNotificationBodyFont,
} from './notifications/notifToastSizing.mjs';
import {
  isWheelAdjustableHudType,
  resolveHudWheelStep,
} from './hud/hudWheelControl.mjs';
import FocusCompleteBadge from './components/focus/FocusCompleteBadge';
import FocusCompactBar from './components/focus/FocusCompactBar';
import { useFocusMediaPeek } from './components/focus/useFocusMediaPeek';
import {
  FOCUS_PILL_WIDTH_SOLO,
  resolveDualBarWidth,
  shouldSuppressMediaPeek,
  toShellBodyWidth,
} from './focus/focusCompactBar.mjs';
const BedoStage = lazy(() => import('./components/BedoStage'));
import BedoIslandOverlay from './components/BedoIslandOverlay';
const BedoTourOverlay = lazy(() => import('./components/BedoTourOverlay'));
import BedoLogoMark from './components/BedoLogoMark';
import { evaluatePeek } from './peek/index.mjs';
import PeekCard, { computePeekDimensions } from './components/peek/PeekCard.jsx';
// [Bedo Operator]
import OperatorLiveStrip from './components/operator/OperatorLiveStrip';
import {
  useOperatorState,
  useOperatorSync,
  startOperatorTask,
  steerOperatorTask,
} from './components/operator/useOperatorController';
import {
  shouldTriggerOperator,
  shouldRouteImageToOperator,
} from './operator/intentClassifier.mjs';
import {
  extractImageFromFileList,
  hasImageInFileList,
} from './operator/imageAttachment.mjs';
import {
  reduceOperatorStatus,
  isOperatorActive,
} from './operator/operatorState.mjs';
// [/Bedo Operator]
import { hasUnseenRelease, resolveActiveRelease } from './releases/releaseState.mjs';
import {
  HomeLiveAndContextStrip,
} from './components/LiveActivityBar';
import HeroClock, { CLOCK_FONT_FAMILIES } from './HeroClock';
const ClockCustomizerPanel = lazy(() => import('./components/clock/ClockCustomizerPanel.jsx'));
import { CLOCK_DEFAULT_PREFERENCES } from './components/clock/clockCustomizerState.mjs';
import {
  DEFAULT_CLOCK_SIZE_PERCENT,
  percentToLegacyScale,
  resolveStoredClockSizePercent,
} from './components/clock/clockScale.mjs';
import {
  applyTypographyTokens,
  CLOCK_FONT_OPTIONS,
  DEFAULT_CLOCK_FONT_INDEX,
  getClockFontOption,
  getTextFontOption,
  readTypographyPreferences,
  resolveStoredFontIndex,
  TYPOGRAPHY_STORAGE_KEY,
} from './typography';
import NotificationText from './NotificationText';
const AgendaCalendar = lazy(() => import('./AgendaCalendar'));
import {
  formatCalendarNotificationText,
  isCalendarNotification,
  isInternalVirtualAppId,
} from './calendar/calendarDateFormat.mjs';
import RoboMarkdown from './RoboMarkdown';
import { playRoboSound, playNotifSound } from './sounds';
import { LanguageProvider, createTranslator, getLocale, normalizeLanguage } from './i18n';
import { useIslandFrameBudget } from './components/performance/useIslandFrameBudget';

function RoboDockIcon({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none">
      <rect x="1.5" y="3.5" width="15" height="11" rx="5.5" stroke="currentColor" strokeWidth="1.6" />
      <line x1="7" y1="7" x2="7" y2="11" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <line x1="11" y1="7" x2="11" y2="11" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

const GHELPER_PERF_MODES = {
  0: { name: 'Dengeli', color: '#38a6ff', icon: Car },
  1: { name: 'Turbo', color: '#ff453a', icon: Rocket },
  2: { name: 'Sessiz', color: '#64d2ff', icon: Bike },
};

const GHELPER_GPU_MODES = {
  0: { name: 'Eko', color: '#00b874', icon: Leaf },
  1: { name: 'Standart', color: '#0a84ff', icon: Flower2 },
  2: { name: 'Ultimate', color: '#ff453a', icon: Gamepad2 },
  3: { name: 'Optimize', color: '#ffd60a', icon: RotateCw },
};

const MAIL_FOLDERS = [
  { id: 'primary', label: 'Öncelikli', countKey: 'primary', icon: Inbox, url: 'https://mail.google.com/mail/u/0/#inbox' },
  { id: 'updates', label: 'Güncellemeler', countKey: 'updates', icon: RotateCw, url: 'https://mail.google.com/mail/u/0/#category/updates' },
  { id: 'promotions', label: 'Tanıtımlar', countKey: 'promotions', icon: Tag, url: 'https://mail.google.com/mail/u/0/#category/promotions' },
];

function AiProviderLogo({ provider, size = 18 }) {
  const normalized = String(provider || '').toLowerCase();
  if (normalized === 'bedo') {
    return <BedoLogoMark size={size} variant="brand" className="ai-provider-logo bedo-logo" />;
  }
  if (normalized === 'gemini') {
    return <RealAppIcon sc={{ id: 'gemini-provider-mark', type: 'gemini' }} size={size} />;
  }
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

function readClockPreferences() {
  try {
    return JSON.parse(localStorage.getItem('twocode-clock-preferences') || '{}');
  } catch {
    return {};
  }
}

function renderTooltipContent(text) {
  if (!text) return null;

  // Format "Title (Hint)" - e.g. "Ses Kontrolü (Tıkla: Sessize Al, Tekerlek: Ses Aç/Kıs)"
  const parenMatch = text.match(/^(.*?)\s*\((.*?)\)$/);
  if (parenMatch) {
    const mainTitle = parenMatch[1].trim();
    const hint = parenMatch[2].trim();
    return (
      <div className="modern-tooltip-inner">
        <span className="modern-tooltip-main">{mainTitle}</span>
        <span className="modern-tooltip-kbd">{hint}</span>
      </div>
    );
  }

  // Format "Category: Value" - e.g. "G-Helper Performans: Turbo" or "G-Helper GPU: Eko"
  if (text.includes(': ') && !text.startsWith('http')) {
    const idx = text.indexOf(': ');
    const label = text.slice(0, idx).trim();
    const value = text.slice(idx + 2).trim();
    return (
      <div className="modern-tooltip-inner">
        <span className="modern-tooltip-label">{label}</span>
        <span className="modern-tooltip-pill">{value}</span>
      </div>
    );
  }

  // Format "Primary · Secondary"
  if (text.includes(' · ')) {
    const parts = text.split(' · ');
    return (
      <div className="modern-tooltip-inner">
        <span className="modern-tooltip-main">{parts[0]}</span>
        <span className="modern-tooltip-sep">•</span>
        <span className="modern-tooltip-sub">{parts.slice(1).join(' · ')}</span>
      </div>
    );
  }

  return <span className="modern-tooltip-main">{text}</span>;
}

const MiniProgressBar = React.memo(function MiniProgressBar({ liveMedia, active }) {
  const [pos] = useIsolatedMediaPosition(liveMedia, active, false, 600);
  const pct =
    liveMedia?.duration > 0
      ? Math.min(100, Math.max(0, (pos / liveMedia.duration) * 100))
      : liveMedia?.hasSession
        ? 35
        : 0;
  return (
    <div className="mini-progress-track">
      <div
        className="mini-progress-fill"
        style={{ width: `${Math.max(6, pct)}%` }}
      />
    </div>
  );
});

export default function App() {
  // Island mode: 'idle' | 'mini-progress' | 'battery' | 'music-bar' | 'expanded'
  const [islandMode, setIslandMode] = useState('idle');
  const [isPointerYielding, setIsPointerYielding] = useState(false);
  const [isIslandTucked, setIsIslandTucked] = useState(false);
  const [isIslandUntucking, setIsIslandUntucking] = useState(false);
  const untuckAnimTimerRef = useRef(null);
  const islandModeRef = useRef(islandMode);
  islandModeRef.current = islandMode;
  // [Bedo Operator]
  const {
    operatorState,
    setOperatorState,
    operatorStateRef,
    operatorActive,
    dynamicOperatorWidth,
  } = useOperatorState();
  // [/Bedo Operator]
  const [isShellMorphing, setIsShellMorphing] = useState(false);
  const hasMountedModeRef = useRef(false);
  useEffect(() => {
    if (!hasMountedModeRef.current) {
      hasMountedModeRef.current = true;
      return undefined;
    }
    setIsShellMorphing(true);
    const timer = setTimeout(() => setIsShellMorphing(false), 240);
    return () => clearTimeout(timer);
  }, [islandMode]);
  const [expandedWarm, setExpandedWarm] = useState(false);
  const shouldRenderExpanded = islandMode === 'expanded' || expandedWarm;
  const [gameModeActive, setGameModeActive] = useState(false);
  // Right-click thin progress bar toggle
  const [isMiniProgressBar, setIsMiniProgressBar] = useState(false);
  const [activeTab, setActiveTab] = useState('home');
  // Overlay inside expanded island: null | 'all-apps' | 'customize-carousel' | 'mirror'
  const [islandOverlay, setIslandOverlay] = useState(null);
  const dockRef = useRef(null);
  const dockTabsRef = useRef(null);
  const [dockBubble, setDockBubble] = useState({ left: 0, width: 0, visible: false });
  const [homeLayoutIndex, setHomeLayoutIndex] = useState(() => readSavedHomeLayoutIndex());
  useEffect(() => {
    saveHomeLayoutIndex(homeLayoutIndex);
  }, [homeLayoutIndex]);
  const [showMenu, setShowMenu] = useState(false);
  const showMenuRef = useRef(false);
  showMenuRef.current = showMenu;
  const [notificationHistoryOpen, setNotificationHistoryOpen] = useState(false);
  const notificationHistoryOpenRef = useRef(false);
  notificationHistoryOpenRef.current = notificationHistoryOpen;
  const notificationHistoryPanelRef = useRef(null);
  const notificationHistoryTriggerRef = useRef(null);
  const [notifPreview, setNotifPreview] = useState({
    visible: false,
    title: '',
    body: '',
    time: '',
    accentRgb: '56, 189, 248',
    accentHex: '#38bdf8',
    x: 0,
    y: 0,
    width: 340,
    maxHeight: 220,
    placement: 'bottom',
  });
  const notifPreviewTimerRef = useRef(null);

  const hideNotifPreview = useCallback(() => {
    clearTimeout(notifPreviewTimerRef.current);
    notifPreviewTimerRef.current = null;
    setNotifPreview((prev) => (prev.visible ? { ...prev, visible: false } : prev));
  }, []);

  const scheduleNotifPreview = useCallback((event, item, title, body, accent) => {
    clearTimeout(notifPreviewTimerRef.current);
    const buttonEl = event.currentTarget;
    if (!buttonEl) return;

    notifPreviewTimerRef.current = setTimeout(() => {
      if (!buttonEl.isConnected) return;
      const titleEl = buttonEl.querySelector('.notif-card-title');
      const bodyEl = buttonEl.querySelector('.notif-card-body');
      const isTitleTruncated = Boolean(titleEl && titleEl.scrollWidth > titleEl.clientWidth + 1);
      const isBodyTruncated = Boolean(bodyEl && bodyEl.scrollWidth > bodyEl.clientWidth + 1);
      if (!isTitleTruncated && !isBodyTruncated) return;

      const cardEl = buttonEl.closest('.notif-card') || buttonEl;
      const rect = cardEl.getBoundingClientRect();
      const viewportW = window.innerWidth;
      const viewportH = window.innerHeight;
      const width = Math.min(Math.max(rect.width, 260), viewportW - 20);
      const left = Math.max(10, Math.min(viewportW - width - 10, rect.left));
      const spaceBelow = viewportH - rect.bottom - 10;
      const spaceAbove = rect.top - 10;
      const placement = spaceBelow >= 130 || spaceBelow >= spaceAbove ? 'bottom' : 'top';
      const availableSpace = placement === 'bottom' ? spaceBelow : spaceAbove;
      const maxHeight = Math.min(240, Math.max(96, availableSpace - 6));
      const top = placement === 'bottom' ? rect.bottom + 6 : rect.top - 6;

      setNotifPreview({
        visible: true,
        title,
        body,
        time: formatNotifTime(item.timestamp),
        accentRgb: accent.rgb,
        accentHex: accent.hex,
        x: left,
        y: top,
        width,
        maxHeight,
        placement,
      });
    }, 450);
  }, []);

  useEffect(() => {
    if (!notificationHistoryOpen) {
      hideNotifPreview();
    }
  }, [notificationHistoryOpen, hideNotifPreview]);

  useEffect(() => () => {
    clearTimeout(notifPreviewTimerRef.current);
  }, []);
  const [notificationHistory, setNotificationHistory] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('twocode-notification-history') || '[]')
        .filter(shouldPersistNotification)
        .slice(0, 100)
        .map((item) => ({ ...item, isRead: item.isRead !== false }));
    }
    catch { return []; }
  });
  const [quitConfirming, setQuitConfirming] = useState(false);
  const [showControlCenter, setShowControlCenter] = useState(false);
  const showControlCenterRef = useRef(false);
  showControlCenterRef.current = showControlCenter;
  const [networkInfo, setNetworkInfo] = useState({ wifi: 'Ağ aranıyor…', bluetooth: 'On', wifiConnected: false, wifiState: null, bluetoothState: null });
  const [radioBusy, setRadioBusy] = useState('');
  const [radioError, setRadioError] = useState('');
  const [radioPanel, setRadioPanel] = useState('');
  const [radioScanBusy, setRadioScanBusy] = useState(false);
  const [wifiNetworks, setWifiNetworks] = useState([]);
  const [bluetoothDevices, setBluetoothDevices] = useState([]);

  // Clock & Customization state
  const [now, setNow] = useState(new Date());
  const [batteryDelta] = useState(-10);
  const [batteryPercent, setBatteryPercent] = useState(80);
  const [batteryCharging, setBatteryCharging] = useState(false);
  const [batteryAlertKind, setBatteryAlertKind] = useState('charging');
  const [batteryChargeEta, setBatteryChargeEta] = useState(null);
  const batteryEtaReqIdRef = useRef(0);
  const batteryPercentRef = useRef(batteryPercent);
  batteryPercentRef.current = batteryPercent;
  const batteryChargingRef = useRef(batteryCharging);
  batteryChargingRef.current = batteryCharging;
  const [isCustomizingClock, setIsCustomizingClock] = useState(false);
  const [clockFontIndex, setClockFontIndex] = useState(() =>
    resolveStoredFontIndex(
      readClockPreferences(),
      CLOCK_FONT_OPTIONS,
      DEFAULT_CLOCK_FONT_INDEX,
      'fontId',
      'fontIndex'
    )
  );
  const [clockColor, setClockColor] = useState(() => readClockPreferences().color || '#ffffff');
  const [userPickedClockColor, setUserPickedClockColor] = useState(() => readClockPreferences().customColor === true);
  const [clockSizePercent, setClockSizePercent] = useState(() =>
    resolveStoredClockSizePercent(readClockPreferences())
  );
  const [clock24Hour, setClock24Hour] = useState(() => readClockPreferences().clock24Hour !== false);
  const [textFontIndex, setTextFontIndex] = useState(() => readTypographyPreferences().textFontIndex);

  // Modern Sleek Global Tooltip State
  const [tooltipState, setTooltipState] = useState({
    visible: false,
    text: '',
    x: 0,
    y: 0,
    placement: 'bottom',
  });
  const tooltipTimerRef = useRef(null);
  const activeTooltipElRef = useRef(null);
  const tooltipWarmRef = useRef(false);
  const tooltipWarmTimerRef = useRef(null);

  useEffect(() => {
    const handlePointerOver = (e) => {
      const target = e.target?.closest?.('[title], [data-tooltip], [data-modern-tooltip]');
      if (!target || target.closest('[data-no-tooltip]')) return;

      let text = '';
      if (target.hasAttribute('title')) {
        text = target.getAttribute('title');
        target.setAttribute('data-modern-tooltip', text);
        target.removeAttribute('title');
      } else {
        text = target.getAttribute('data-tooltip') || target.getAttribute('data-modern-tooltip');
      }

      if (!text || !text.trim()) return;

      if (activeTooltipElRef.current === target && tooltipState.visible && tooltipState.text === text) {
        return;
      }

      activeTooltipElRef.current = target;
      clearTimeout(tooltipTimerRef.current);

      const show = () => {
        if (activeTooltipElRef.current !== target) return;
        const rect = target.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const placement = rect.top < 100 ? 'bottom' : 'top';
        const y = placement === 'bottom' ? rect.bottom + 7 : rect.top - 7;

        setTooltipState({
          visible: true,
          text,
          x,
          y,
          placement,
        });

        tooltipWarmRef.current = true;
        clearTimeout(tooltipWarmTimerRef.current);
      };

      const delay = tooltipWarmRef.current ? 40 : 200;
      tooltipTimerRef.current = setTimeout(show, delay);
    };

    const hideTooltip = () => {
      clearTimeout(tooltipTimerRef.current);
      activeTooltipElRef.current = null;
      setTooltipState((prev) => (prev.visible ? { ...prev, visible: false } : prev));

      clearTimeout(tooltipWarmTimerRef.current);
      tooltipWarmTimerRef.current = setTimeout(() => {
        tooltipWarmRef.current = false;
      }, 350);
    };

    const handlePointerOut = (e) => {
      if (activeTooltipElRef.current && !e.relatedTarget?.closest?.('[data-modern-tooltip], [data-tooltip], [title]')) {
        hideTooltip();
      }
    };

    const handlePointerDown = () => {
      hideTooltip();
    };

    document.addEventListener('pointerover', handlePointerOver, true);
    document.addEventListener('pointerout', handlePointerOut, true);
    document.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('scroll', hideTooltip, true);

    return () => {
      document.removeEventListener('pointerover', handlePointerOver, true);
      document.removeEventListener('pointerout', handlePointerOut, true);
      document.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('scroll', hideTooltip, true);
      clearTimeout(tooltipTimerRef.current);
      clearTimeout(tooltipWarmTimerRef.current);
    };
  }, [tooltipState.visible, tooltipState.text]);

  useEffect(() => {
    localStorage.setItem('twocode-clock-preferences', JSON.stringify({
      fontIndex: clockFontIndex,
      fontId: getClockFontOption(clockFontIndex).id,
      color: clockColor,
      customColor: userPickedClockColor,
      sizePercent: clockSizePercent,
      scale: percentToLegacyScale(clockSizePercent),
      clock24Hour,
    }));
  }, [clockFontIndex, clockColor, userPickedClockColor, clockSizePercent, clock24Hour]);

  useEffect(() => {
    applyTypographyTokens({ textFontIndex, numberFontIndex: clockFontIndex });
  }, [textFontIndex, clockFontIndex]);

  const handleSelectTextFont = (index) => {
    setTextFontIndex(index);
    localStorage.setItem(
      TYPOGRAPHY_STORAGE_KEY,
      JSON.stringify({ textFontIndex: index, textFontId: getTextFontOption(index).id })
    );
  };

  useEffect(() => {
    const syncTypography = (event) => {
      if (event.key === TYPOGRAPHY_STORAGE_KEY) {
        setTextFontIndex(readTypographyPreferences().textFontIndex);
      }
      if (event.key === 'twocode-clock-preferences' && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue);
          setClockFontIndex(
            resolveStoredFontIndex(
              parsed,
              CLOCK_FONT_OPTIONS,
              DEFAULT_CLOCK_FONT_INDEX,
              'fontId',
              'fontIndex'
            )
          );
        } catch { /* Ignore malformed storage updates. */ }
      }
    };
    window.addEventListener('storage', syncTypography);
    return () => window.removeEventListener('storage', syncTypography);
  }, []);

  // Live Windows Media (SMTC) state — NO mock track
  const [liveMedia, setLiveMedia] = useState({
    hasSession: false,
    title: '',
    artist: '',
    album: '',
    isPlaying: false,
    position: 0,
    duration: 0,
    positionUpdatedAt: 0,
    thumbnail: '',
    lyrics: [],
  });
  const pendingMediaActionRef = useRef(null);
  const liveMediaRef = useRef(liveMedia);
  liveMediaRef.current = liveMedia;
  const [lastTrackSkipDir, setLastTrackSkipDir] = useState('next');

  // Focus / Timer state
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [timerSeconds, setTimerSeconds] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const timerRunningRef = useRef(false);
  timerRunningRef.current = timerRunning;
  const rulerRef = useRef(null);
  const [isDraggingRuler, setIsDraggingRuler] = useState(false);
  const [showPlayOnPopover, setShowPlayOnPopover] = useState(false);
  const [showMusicServicePicker, setShowMusicServicePicker] = useState(false);
  const showMusicServicePickerRef = useRef(false);
  showMusicServicePickerRef.current = showMusicServicePicker;

  // AI Agent (Claude / Codex / Gemini / Antigravity) state — NO mock prompts
  const [selectedAiProvider, setSelectedAiProvider] = useState('Bedo');
  const [jobsToday, setJobsToday] = useState(0);
  const [roboMood, setRoboMood] = useState('normal');
  const [previewEmotion, setPreviewEmotion] = useState('');
  const previewEmotionTimerRef = useRef(null);
  const [roboReaction, setRoboReaction] = useState(null);
  const [documentVisible, setDocumentVisible] = useState(() => document.visibilityState !== 'hidden');
  const appMountedAtRef = useRef(Date.now());
  const roboReactionRef = useRef(null);
  const roboReactionTimerRef = useRef(null);
  const roboReactionKeyRef = useRef(0);
  const previousMediaRef = useRef(null);
  const previousTabRef = useRef(activeTab);
  const previousTimerRunningRef = useRef(timerRunning);
  const previousTimerSecondsRef = useRef(timerSeconds);
  const focusNaturalCompleteRef = useRef(false);
  const showIslandNotificationRef = useRef(null);
  const previousBatteryChargingRef = useRef(batteryCharging);
  const previousBatteryLowRef = useRef(batteryPercent <= 20);
  const previousClipboardIdRef = useRef(null);
  const [codexHistory, setCodexHistory] = useState([]);
  const [claudeHistory, setClaudeHistory] = useState([]);
  const [geminiHistory, setGeminiHistory] = useState([]);
  const [antigravityHistory, setAntigravityHistory] = useState([]);
  const [agentActivity, setAgentActivity] = useState([]);
  const [agentIntegration, setAgentIntegration] = useState({ codexConnected: false, antigravityConnected: false, antigravityIdePath: '' });
  const [selectedAgentJobId, setSelectedAgentJobId] = useState(null);
  const [copiedAgentJobId, setCopiedAgentJobId] = useState(null);
  const [agentFilter, setAgentFilter] = useState('all');
  const [agentNowTick, setAgentNowTick] = useState(() => Date.now());
  const [pendingApproval, setPendingApproval] = useState(null);
  const [activeHookTask, setActiveHookTask] = useState(null);

  // Robo Ask state
  const [roboQuestion, setRoboQuestion] = useState('');
  const [roboReply, setRoboReply] = useState(null);
  const [roboReplyProvider, setRoboReplyProvider] = useState(null);
  const [roboLoading, setRoboLoading] = useState(false);
  const [roboResearchState, setRoboResearchState] = useState(null);
  const [roboStreaming, setRoboStreaming] = useState(false);

  // Bedo (JARVIS Headless Bridge) live state
  const [bedoStatus, setBedoStatus] = useState({
    running: false,
    ready: false,
    jarvisState: 'INITIALISING',
    muted: false,
    speakerVolume: 1,
    speakerMuted: false,
    paused: true,
    webcamActive: false,
  });
  const bedoStatusRef = useRef(bedoStatus);
  bedoStatusRef.current = bedoStatus;
  const [bedoWebcamFrame, setBedoWebcamFrame] = useState(null);
  const [bedoUserTranscript, setBedoUserTranscript] = useState('');
  const [pendingBuddyImage, setPendingBuddyImage] = useState(null);
  const [voiceSteerActive, setVoiceSteerActive] = useState(false);
  const voiceSteerActiveRef = useRef(false);
  voiceSteerActiveRef.current = voiceSteerActive;
  const lastVisionContextRef = useRef({ imageDataUrl: null, turns: [] });
  const [bedoMicLevel, setBedoMicLevel] = useState(0);
  const [bedoThinkingHint, setBedoThinkingHint] = useState('');
  const bedoPausedMediaRef = useRef(false);
  const lastBedoWakeAtRef = useRef(0);
  const lastBedoTurnActivityRef = useRef(0);
  const currentMediaRef = useRef({ hasSession: false, isPlaying: false });

  const pauseMediaForBedo = useCallback(() => {
    if (islandSettingsRef.current?.bedoPauseMedia === false) return;
    if (currentMediaRef.current?.hasSession && currentMediaRef.current?.isPlaying && !bedoPausedMediaRef.current) {
      bedoPausedMediaRef.current = true;
      window.twocode?.mediaControl?.('playPause');
    }
  }, []);

  const resumeMediaAfterBedo = useCallback(() => {
    if (bedoPausedMediaRef.current) {
      bedoPausedMediaRef.current = false;
      if (currentMediaRef.current?.hasSession && !currentMediaRef.current?.isPlaying) {
        window.twocode?.mediaControl?.('playPause');
      }
    }
  }, []);

  useEffect(() => {
    if (bedoStatus?.paused || bedoStatus?.jarvisState !== 'THINKING') return undefined;
    const isTrLang = () => normalizeLanguage(islandSettingsRef.current?.language) === 'tr';
    const t1 = setTimeout(() => {
      setBedoThinkingHint((prev) => prev || (isTrLang() ? 'Hâlâ araştırıyorum...' : 'Still looking into it...'));
    }, 3500);
    const t2 = setTimeout(() => {
      setBedoThinkingHint(isTrLang() ? 'Biraz uzun sürdü, hâlâ kontrol ediyorum...' : 'Taking a bit longer, still checking...');
    }, 8500);
    const t3 = setTimeout(() => {
      setBedoThinkingHint('');
      setRoboLoading(false);
      setRoboMood('listening');
      setRoboReply(isTrLang() ? 'Yanıt gecikti, tekrar deneyebilirsiniz.' : 'Response timed out, please try again.');
      setBedoStatus((prev) => ({ ...prev, jarvisState: 'LISTENING' }));
    }, 28000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [bedoStatus?.paused, bedoStatus?.jarvisState]);

  useEffect(() => {
    const api = window.twocode;
    if (!api?.bedoStart) return;

    (api.getSettings ? api.getSettings() : Promise.resolve(null)).then((saved) => {
      const syncInitialStatus = () => {
        api.bedoStatus?.().then((st) => {
          if (st) setBedoStatus(st);
        }).catch(() => {});
      };
      if (saved?.bedoAutoStart === false) {
        syncInitialStatus();
        return;
      }
      // Only pre-spawn Python in sleep mode when "Hey Bedo" wake-word is enabled AND a Gemini key exists;
      // otherwise stay at 0 MB RAM and lazy-start on first voice/UI trigger.
      if (saved?.bedoEnableWake === false || !String(saved?.geminiApiKey || '').trim()) {
        syncInitialStatus();
        return;
      }
      api.bedoStart({
        startPaused: true,
        enableWake: true,
        enableClap: false,
      }).then((res) => {
        if (res?.status) setBedoStatus(res.status);
      }).catch(() => {});
    }).catch(() => {});

    let prevPaused = true;
    const unsubStatus = api.onBedoStatus?.((status) => {
      if (!status) return;
      const nowPaused = Boolean(status.paused);
      if (
        prevPaused &&
        !nowPaused &&
        islandModeRef.current !== 'expanded' &&
        // [Bedo Operator]
        islandModeRef.current !== 'operator-live' &&
        !isOperatorActive(operatorStateRef.current) &&
        // [/Bedo Operator]
        Date.now() - appMountedAtRef.current > 4000
      ) {
        lastBedoWakeAtRef.current = Date.now();
        islandModeRef.current = 'bedo-live';
        setIslandMode('bedo-live');
        window.twocode?.setIslandMode?.('bedo-live');
      }
      const becamePaused = !prevPaused && nowPaused;
      prevPaused = nowPaused;
      if (becamePaused) {
        setRoboLoading(false);
        setBedoThinkingHint('');
      }
      setBedoStatus(status);
    });
    const unsubEvent = api.onBedoEvent?.((ev) => {
      if (!ev || typeof ev !== 'object') return;
      if (ev.type === 'wake') {
        lastBedoWakeAtRef.current = Date.now();
        if (hoverExpandTimerRef.current) {
          clearTimeout(hoverExpandTimerRef.current);
          hoverExpandTimerRef.current = null;
        }
        pauseMediaForBedo();
        suppressHoverCollapseUntilRef.current = Date.now() + 9000;
        suppressHoverExpandUntilRef.current = Date.now() + 600;
        // [Bedo Operator]
        if (islandModeRef.current !== 'operator-live' && !isOperatorActive(operatorStateRef.current)) {
          setShowMenu(false);
          setNotificationHistoryOpen(false);
          setIslandOverlay(null);
          islandModeRef.current = 'bedo-live';
          setIslandMode('bedo-live');
          window.twocode?.setIslandMode?.('bedo-live');
        }
        // [/Bedo Operator]
        setSelectedAiProvider('Bedo');
        setRoboMood('listening');
        setBedoThinkingHint('');
        triggerRoboReaction('happy', 5, 1600);
        playRoboSound('curious', islandSettings.soundEffects !== false);
      } else if (ev.type === 'sleep') {
        suppressHoverExpandUntilRef.current = 0;
        suppressHoverCollapseUntilRef.current = 0;
        resumeMediaAfterBedo();
        setRoboLoading(false);
        setBedoThinkingHint('');
        // [Bedo Operator]
        if (islandModeRef.current !== 'operator-live' && !isOperatorActive(operatorStateRef.current)) {
          setIslandMode(resolvedCollapsedModeRef.current || 'idle');
        }
        // [/Bedo Operator]
      } else if (ev.type === 'island_action') {
        const act = String(ev.action || '').trim().toLowerCase();
        const val = String(ev.value || '').trim();
        if (act === 'media_play') {
          bedoPausedMediaRef.current = false;
          if (!currentMediaRef.current?.hasSession || !currentMediaRef.current?.isPlaying) {
            window.twocode?.mediaControl?.('playPause');
          }
        } else if (act === 'media_pause') {
          bedoPausedMediaRef.current = false;
          if (currentMediaRef.current?.hasSession && currentMediaRef.current?.isPlaying) {
            window.twocode?.mediaControl?.('playPause');
          }
        } else if (act === 'media_next') {
          window.twocode?.mediaControl?.('next');
        } else if (act === 'media_prev') {
          window.twocode?.mediaControl?.('prev');
        } else if (act === 'open_tab' && val) {
          setShowMenu(false);
          setIslandOverlay(null);
          setIslandMode(val);
        } else if (act === 'focus_start') {
          setTimerRunning(true);
        } else if (act === 'focus_pause') {
          setTimerRunning(false);
        } else if (act === 'focus_reset') {
          setTimerRunning(false);
          setTimerSeconds(focusMinutes * 60);
        } else if (act === 'note_add' && val) {
          setNotesList((prev) => {
            if (!Array.isArray(prev) || prev.length === 0) {
              return [{ id: `note_${Date.now()}`, color: '#38BDF8', text: val, attachments: [] }];
            }
            const first = prev[0];
            const sep = first.text && !first.text.endsWith('\n') ? '\n' : '';
            return prev.map((item, idx) => (idx === 0 ? { ...item, text: `${item.text || ''}${sep}${val}` } : item));
          });
        }
      } else if (ev.type === 'thinking_progress') {
        const hintText = String(ev.text || '').trim();
        if (hintText) setBedoThinkingHint(hintText);
      } else if (ev.type === 'state') {
        if (isOperatorActive(operatorStateRef.current) || islandModeRef.current === 'operator-live') {
          return;
        }
        if (ev.state !== 'THINKING') {
          setBedoThinkingHint('');
        }
        if (ev.state === 'SPEAKING') {
          lastBedoTurnActivityRef.current = Date.now();
          setRoboMood('speaking');
          triggerRoboReaction('speaking', 4, 2400);
          setRoboLoading(false);
        } else if (ev.state === 'THINKING') {
          lastBedoTurnActivityRef.current = Date.now();
          setRoboMood('thinking');
          triggerRoboReaction('thinking', 4, 2600);
        } else if (ev.state === 'ERROR') {
          setRoboMood('sad');
          triggerRoboReaction('error', 5, 2000);
          setRoboLoading(false);
        } else if (ev.state === 'LISTENING') {
          setRoboMood('listening');
          setRoboLoading(false);
        }
      } else if (ev.type === 'sfx') {
        triggerRoboReaction('happy', 4, 1500);
        playRoboSound('happy', islandSettings.soundEffects !== false);
      } else if (ev.type === 'user_transcript') {
        if (isOperatorActive(operatorStateRef.current) || islandModeRef.current === 'operator-live') {
          return;
        }
        const cleanUser = String(ev.text || '').trim();
        if (cleanUser) {
          if (ev.new_turn) {
            setRoboReply(null);
            setBedoThinkingHint('');
            setRoboLoading(false);
          }
          setBedoUserTranscript(cleanUser);
        }
      } else if (ev.type === 'assistant_transcript') {
        if (isOperatorActive(operatorStateRef.current) || islandModeRef.current === 'operator-live') {
          return;
        }
        const cleanAssistant = String(ev.text || '').trim();
        if (cleanAssistant) {
          lastBedoTurnActivityRef.current = Date.now();
          setRoboReply(cleanAssistant);
          setRoboReplyProvider('Bedo');
          setRoboLoading(false);
        }
      } else if (ev.type === 'log') {
        if (isOperatorActive(operatorStateRef.current) || islandModeRef.current === 'operator-live') {
          if (ev.role === 'user' && ev.source === 'voice' && voiceSteerActiveRef.current) {
            const spokenSteer = String(ev.text || '').replace(/^Siz:\s*/i, '').trim();
            if (spokenSteer) {
              voiceSteerActiveRef.current = false;
              setVoiceSteerActive(false);
              Promise.resolve(window.twocode?.bedoSetPaused?.(true)).catch(() => {});
              window.twocode?.operatorSteerTask?.({
                text: spokenSteer,
                language: langCode,
                source: 'voice_steer',
              });
            }
          }
          return;
        }
        if (ev.role === 'user') {
          const cleanUser = String(ev.text || '').replace(/^Siz:\s*/i, '').trim();
          if (cleanUser) {
            setBedoUserTranscript(cleanUser);
            if (ev.source !== 'voice') {
              lastBedoTurnActivityRef.current = Date.now();
              setRoboReply(null);
              setRoboLoading(true);
              setRoboMood('curious');
            }
          }
        } else if (ev.role === 'assistant') {
          const clean = String(ev.text || '').replace(/^Bedo:\s*/i, '').trim();
          lastBedoTurnActivityRef.current = Date.now();
          if (clean) {
            setRoboReply(clean);
            setRoboReplyProvider('Bedo');
          }
          setRoboLoading(false);
        } else if (ev.role === 'error') {
          setRoboReply(String(ev.text || ''));
          setRoboReplyProvider('Bedo');
          setRoboLoading(false);
        }
      } else if (ev.type === 'webcam_frame' && ev.jpeg_b64) {
        setBedoWebcamFrame(`data:image/jpeg;base64,${ev.jpeg_b64}`);
      } else if (ev.type === 'webcam_state' && !ev.active) {
        setBedoWebcamFrame(null);
      } else if (ev.type === 'mic_level') {
        setBedoMicLevel(Number(ev.level) || 0);
      }
    });

    const unsubSessionReset = api.onBedoChatSessionReset?.(() => {
      setRoboReply(null);
      setBedoUserTranscript('');
      setRoboLoading(false);
    });

    const unsubChatSync = api.onBedoChatSync?.((ev) => {
      if (!ev || typeof ev !== 'object') return;
      if (ev.type === 'turn-start') {
        lastBedoTurnActivityRef.current = Date.now();
        if (ev.userText) setBedoUserTranscript(ev.userText);
        setRoboReply(null);
        setRoboResearchState(null);
        setRoboStreaming(false);
        setRoboLoading(true);
        setRoboMood('curious');
      } else if (ev.type === 'turn-research') {
        if (ev.userText) setBedoUserTranscript(ev.userText);
        setRoboResearchState(ev.research?.phase === 'idle' ? null : ev.research || null);
      } else if (ev.type === 'turn-stream') {
        if (ev.userText) setBedoUserTranscript(ev.userText);
        if (ev.assistantText) {
          setRoboReply(ev.assistantText);
          setRoboReplyProvider(ev.provider || 'Bedo');
          setRoboStreaming(true);
        }
      } else if (ev.type === 'turn-done' && ev.entry) {
        lastBedoTurnActivityRef.current = Date.now();
        if (ev.entry.userText) setBedoUserTranscript(ev.entry.userText);
        setRoboReply(ev.entry.assistantText || null);
        setRoboReplyProvider(ev.entry.provider || 'Bedo');
        setRoboResearchState(null);
        setRoboStreaming(false);
        setRoboLoading(false);
        setRoboMood('happy');
      } else if (ev.type === 'turn-error') {
        setRoboResearchState(null);
        setRoboStreaming(false);
        setRoboLoading(false);
        setRoboMood('sad');
        if (ev.error) setRoboReply(ev.error);
      } else if (ev.type === 'session-new') {
        setRoboReply(null);
        setBedoUserTranscript('');
        setRoboResearchState(null);
        setRoboStreaming(false);
        setRoboLoading(false);
      } else if (ev.type === 'session-selected') {
        if (ev.latestEntry) {
          setBedoUserTranscript(ev.latestEntry.userText || '');
          setRoboReply(ev.latestEntry.assistantText || null);
          setRoboReplyProvider(ev.latestEntry.provider || 'Bedo');
        } else {
          setBedoUserTranscript('');
          setRoboReply(null);
        }
        setRoboLoading(false);
      }
    });

    return () => {
      unsubStatus?.();
      unsubEvent?.();
      unsubSessionReset?.();
      unsubChatSync?.();
    };
  }, []);

  const isBedoBusy = isBedoTurnBusy({
    roboLoading,
    roboStreaming,
    jarvisState: bedoStatus.jarvisState,
    paused: bedoStatus.paused,
  });

  // Siri modu: Ada kapalıyken veya Bedo görünümü dışındayken otomatik uyku moduna geç;
  // ancak aktif bir soru/yanıt veya araç-yanıt geçişi sürerken imleç çekilse bile Bedo'yu ASLA kesme!
  useEffect(() => {
    if (!bedoStatus.running || bedoStatus.paused || isBedoBusy) {
      return undefined;
    }
    const inBedoView =
      islandMode === 'bedo-live' || (islandMode === 'expanded' && activeTab === 'robo');
    const isTransientToast =
      islandMode === 'notif-toast' ||
      islandMode === 'hud' ||
      islandMode === 'battery' ||
      islandMode === 'peek';
    if (inBedoView || isTransientToast) {
      return undefined;
    }

    const nowMs = Date.now();
    const wakeRemaining = Math.max(0, 1500 - (nowMs - lastBedoWakeAtRef.current));
    const turnRemaining =
      lastBedoTurnActivityRef.current > 0
        ? Math.max(0, TURN_ACTIVITY_GRACE_MS - (nowMs - lastBedoTurnActivityRef.current))
        : 0;
    const delayMs = Math.max(wakeRemaining, turnRemaining, POST_REPLY_AUTO_PAUSE_DELAY_MS);

    const timer = setTimeout(() => {
      if (
        shouldAutoPauseBedo({
          islandMode: islandModeRef.current,
          activeTab,
          bedoRunning: bedoStatus.running,
          bedoPaused: bedoStatus.paused,
          busy: isBedoTurnBusy({
            roboLoading,
            roboStreaming,
            jarvisState: bedoStatus.jarvisState,
            paused: bedoStatus.paused,
          }),
          lastWakeAtMs: lastBedoWakeAtRef.current,
          lastTurnActivityMs: lastBedoTurnActivityRef.current,
        })
      ) {
        window.twocode?.bedoSetPaused?.(true);
      }
    }, delayMs);

    return () => clearTimeout(timer);
  }, [islandMode, activeTab, bedoStatus.running, bedoStatus.paused, bedoStatus.jarvisState, roboLoading, roboStreaming, isBedoBusy]);

  // Siri otomatik kapanma: bedo-live modunda 9 sn sessizlik olursa (kamera kapalıyken) adayı kapat
  useEffect(() => {
    if (islandMode !== 'bedo-live') return undefined;
    if (bedoStatus.paused || bedoStatus.webcamActive || isBedoBusy) return undefined;
    if (bedoMicLevel > 0.24) return undefined;

    const timer = setTimeout(() => {
      window.twocode?.bedoSetPaused?.(true);
      resumeMediaAfterBedo();
      setIslandMode(resolvedCollapsedModeRef.current || 'idle');
    }, 9000);
    return () => clearTimeout(timer);
  }, [
    islandMode,
    bedoStatus.paused,
    bedoStatus.webcamActive,
    bedoStatus.jarvisState,
    bedoMicLevel,
    bedoUserTranscript,
    roboReply,
  ]);

  // G-Helper live status (performance_mode & gpu_mode)
  const [systemMicMuted, setSystemMicMuted] = useState(false);

  useEffect(() => {
    if (!bedoStatus.running) return;
    window.twocode?.bedoSetSystemMicMuted?.(systemMicMuted);
  }, [systemMicMuted, bedoStatus.running]);

  const [ghelperStatus, setGhelperStatus] = useState({
    performanceMode: 0,
    performanceName: 'Dengeli',
    gpuMode: 0,
    gpuName: 'Standart',
    gpuAuto: false,
  });

  useEffect(() => {
    let mounted = true;
    if (window.twocode?.getGHelperStatus) {
      window.twocode.getGHelperStatus().then((status) => {
        if (mounted && status) {
          setGhelperStatus((prev) => ({ ...prev, ...status }));
        }
      });
    }

    const unsub = window.twocode?.onGHelperStatusUpdate?.((status) => {
      if (mounted && status) {
        setGhelperStatus((prev) => ({ ...prev, ...status }));
      }
    });

    return () => {
      mounted = false;
      if (unsub) unsub();
    };
  }, []);

  const triggerRoboReaction = useCallback((name, priority = 2, duration = 1250) => {
    if (!name || document.visibilityState === 'hidden') return;
    const current = roboReactionRef.current;
    if (current && current.priority > priority && current.expiresAt > Date.now()) return;
    if (roboReactionTimerRef.current) clearTimeout(roboReactionTimerRef.current);
    const next = { name, priority, key: ++roboReactionKeyRef.current, expiresAt: Date.now() + duration };
    roboReactionRef.current = next;
    setRoboReaction(next);
    roboReactionTimerRef.current = setTimeout(() => {
      if (roboReactionRef.current?.key !== next.key) return;
      roboReactionRef.current = null;
      setRoboReaction(null);
      roboReactionTimerRef.current = null;
    }, duration);
  }, []);

  useEffect(() => {
    const handleVisibilityChange = () => {
      const visible = document.visibilityState !== 'hidden';
      setDocumentVisible(visible);
      if (!visible) {
        if (roboReactionTimerRef.current) clearTimeout(roboReactionTimerRef.current);
        roboReactionTimerRef.current = null;
        roboReactionRef.current = null;
        setRoboReaction(null);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (roboReactionTimerRef.current) clearTimeout(roboReactionTimerRef.current);
    };
  }, []);

  useEffect(() => {
    previousTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    if (timerRunning && !previousTimerRunningRef.current) {
      triggerRoboReaction('focus-start', 2, 1100);
    }
    if (
      !timerRunning && previousTimerRunningRef.current &&
      (focusNaturalCompleteRef.current || (previousTimerSecondsRef.current <= 1 && timerSeconds === focusMinutes * 60))
    ) {
      focusNaturalCompleteRef.current = false;
      triggerRoboReaction('focus-complete', 3, 1650);
      playRoboSound('happy', islandSettingsRef.current?.soundEffects !== false);
      setRoboMood('happy');
      showIslandNotificationRef.current?.(
        buildFocusCompletionNotification({
          focusMinutes,
          language: normalizeLanguage(islandSettingsRef.current?.language),
        })
      );
    }
    previousTimerRunningRef.current = timerRunning;
    previousTimerSecondsRef.current = timerSeconds;
  }, [timerRunning, timerSeconds, focusMinutes, triggerRoboReaction]);

  useEffect(() => {
    const isStartup = Date.now() - appMountedAtRef.current < 5000;
    if (batteryCharging && !previousBatteryChargingRef.current && !isStartup) {
      triggerRoboReaction('charging', 4, 1450);
    }
    const isLow = batteryPercent <= 20 && !batteryCharging;
    if (isLow && !previousBatteryLowRef.current && !isStartup) {
      triggerRoboReaction('battery-low', 4, 1450);
    }
    previousBatteryChargingRef.current = batteryCharging;
    previousBatteryLowRef.current = isLow;
  }, [batteryCharging, batteryPercent, triggerRoboReaction]);

  // MODES tab state
  const [modePrefs, setModePrefs] = useState(() => readModePreferences());
  const activeMode = modePrefs.activeMode;
  const modeEffects = useMemo(
    () => resolveEffectiveModeEffects(modePrefs.activeMode, modePrefs.rulesByMode),
    [modePrefs]
  );
  const modeEffectsRef = useRef(modeEffects);
  modeEffectsRef.current = modeEffects;
  const prevModeEffectsRef = useRef(resolveEffectiveModeEffects('normal', {}));
  const modeOwnedRef = useRef({
    pausedBedo: false,
    suppressedBanners: false,
    startedTimer: false,
  });

  useEffect(() => {
    writeModePreferences(modePrefs);
  }, [modePrefs]);

  useEffect(() => {
    const prevEffects = prevModeEffectsRef.current;
    prevModeEffectsRef.current = modeEffects;
    const { actions, nextOwned } = planModeTransition(
      prevEffects,
      modeEffects,
      {
        isMediaPlaying: Boolean(currentMediaRef.current?.hasSession && currentMediaRef.current?.isPlaying),
        isBedoPaused: Boolean(bedoStatusRef.current?.paused),
        isTimerRunning: Boolean(timerRunningRef.current),
        settingsSuppressWindowsBanners: Boolean(islandSettingsRef.current?.suppressWindowsBanners),
      },
      modeOwnedRef.current
    );
    modeOwnedRef.current = nextOwned;

    if (actions.pauseMedia) {
      window.twocode?.mediaControl?.('playPause');
    }
    if (actions.setBedoPaused !== null) {
      window.twocode?.bedoSetPaused?.(actions.setBedoPaused);
    }
    if (actions.setWindowsBannerSuppression !== null) {
      window.twocode?.setWindowsBannerSuppression?.(actions.setWindowsBannerSuppression, { transient: true });
    }
    if (actions.setTimerRunning !== null) {
      setTimerRunning(actions.setTimerRunning);
    }
  }, [modeEffects]);

  // TRAY tab & Global Drag-Drop state
  const morphShellRef = useRef(null);

  const refreshRadioStates = async () => {
    const states = await window.twocode?.getRadioStates?.();
    if (states) {
      setNetworkInfo((current) => ({ ...current, ...states }));
      if (states.error) setRadioError(states.error);
    }
  };

  const lastNetworkRefreshRef = useRef(0);
  useEffect(() => {
    if (islandMode !== 'expanded') return undefined;
    let mounted = true;
    const refresh = async () => {
      lastNetworkRefreshRef.current = Date.now();
      try {
        const network = await window.twocode?.getNetworkInfo?.();
        if (!mounted || !network) return;
        setNetworkInfo((current) => ({ ...current, ...network }));
      } catch { }
    };
    let initialTimer = null;
    if (Date.now() - lastNetworkRefreshRef.current > 45000) {
      initialTimer = setTimeout(refresh, 450);
    }
    const timer = setInterval(refresh, 45000);
    return () => {
      mounted = false;
      if (initialTimer) clearTimeout(initialTimer);
      clearInterval(timer);
    };
  }, [islandMode]);

  const toggleRadio = async (kind) => {
    if (radioBusy) return;
    setRadioBusy(kind);
    setRadioError('');
    playRoboSound('tap', islandSettings.soundEffects !== false);
    const isTrLang = normalizeLanguage(islandSettings.language) === 'tr';
    try {
      const result = await window.twocode?.toggleRadio?.(kind);
      if (!result?.success) {
        setRadioError(result?.error || (isTrLang ? 'Ayar değiştirilemedi.' : 'Could not change setting.'));
      } else {
        const key = kind === 'Wifi' ? 'wifiState' : 'bluetoothState';
        setNetworkInfo((current) => ({ ...current, [key]: result.state }));
      }
    } catch (err) {
      setRadioError(err?.message || (isTrLang ? 'Ayar değiştirilemedi.' : 'Could not change setting.'));
    } finally {
      setRadioBusy('');
    }
  };

  const scanWifiNetworks = async () => {
    setRadioPanel('wifi');
    setRadioScanBusy(true);
    setRadioError('');
    const isTrLang = normalizeLanguage(islandSettings.language) === 'tr';
    try {
      const result = await window.twocode?.scanWifiNetworks?.();
      if (result?.success) {
        setWifiNetworks(result.networks || []);
        if (result.connectedSsid) {
          setNetworkInfo((current) => ({ ...current, wifi: result.connectedSsid }));
        }
      } else {
        setWifiNetworks([]);
        setRadioError(result?.error || (isTrLang ? 'Wi-Fi ağları taranamadı.' : 'Could not scan Wi-Fi networks.'));
      }
    } catch (err) {
      setWifiNetworks([]);
      setRadioError(err?.message || (isTrLang ? 'Wi-Fi ağları taranamadı.' : 'Could not scan Wi-Fi networks.'));
    } finally {
      setRadioScanBusy(false);
    }
  };

  const scanBluetoothDevices = async () => {
    setRadioPanel('bluetooth');
    setRadioScanBusy(true);
    setRadioError('');
    const isTrLang = normalizeLanguage(islandSettings.language) === 'tr';
    try {
      const result = await window.twocode?.scanBluetoothDevices?.();
      if (result?.success) setBluetoothDevices(result.devices || []);
      else {
        setBluetoothDevices([]);
        setRadioError(result?.error || (isTrLang ? 'Bluetooth aygıtları bulunamadı.' : 'No Bluetooth devices found.'));
      }
    } catch (err) {
      setBluetoothDevices([]);
      setRadioError(err?.message || (isTrLang ? 'Bluetooth aygıtları bulunamadı.' : 'No Bluetooth devices found.'));
    } finally {
      setRadioScanBusy(false);
    }
  };

  const pairBluetoothDevice = async (device) => {
    if (radioBusy) return;
    setRadioBusy(device.id);
    setRadioError('');
    const isTrLang = normalizeLanguage(islandSettings.language) === 'tr';
    try {
      const result = await window.twocode?.pairBluetoothDevice?.(device.id);
      if (!result?.success) setRadioError(result?.error || (isTrLang ? `“${device.name}” eşleştirilemedi.` : `Could not pair “${device.name}”.`));
      else {
        setRadioError('');
        scanBluetoothDevices();
      }
    } catch (err) {
      setRadioError(err?.message || (isTrLang ? 'Bluetooth eşleştirme başarısız oldu.' : 'Bluetooth pairing failed.'));
    } finally {
      setRadioBusy('');
    }
  };

  // CLIPS tab state
  const [clips, setClips] = useState([]);
  const [copiedId, setCopiedId] = useState(null);
  const [clipsFilter, setClipsFilter] = useState('all');
  const [clipPreview, setClipPreview] = useState(null);

  const handleCopyClip = async (clip) => {
    if (!clip) return;
    const ok = await window.twocode?.copyClip?.(clip);
    if (!ok && clip.text) {
      window.twocode?.copyText?.(clip.text);
    }
    setCopiedId(clip.id);
    setTimeout(() => setCopiedId((curr) => (curr === clip.id ? null : curr)), 1100);
  };

  // NOTE tab state (multi-note glassmorphism pockets persisted in localStorage)
  const NOTE_DOT_COLORS = ['#38BDF8', '#FBBF24', '#34D399', '#FB7185', '#A78BFA'];
  const [notesList, setNotesList] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('twocode_notes_v2') || 'null');
      if (Array.isArray(saved) && saved.length > 0) return saved;
      const legacy = localStorage.getItem('twocode_note') || '';
      return [{ id: 'note_1', color: '#38BDF8', text: legacy, attachments: [] }];
    } catch {
      return [{ id: 'note_1', color: '#38BDF8', text: '', attachments: [] }];
    }
  });
  const [activeNoteIndex, setActiveNoteIndex] = useState(0);
  const [noteSummaryOpen, setNoteSummaryOpen] = useState(false);
  const [noteCopied, setNoteCopied] = useState(false);
  const [noteAttCopiedId, setNoteAttCopiedId] = useState(null);
  const [notePreviewAtt, setNotePreviewAtt] = useState(null);
  const [noteDragOver, setNoteDragOver] = useState(false);
  const noteFileInputRef = useRef(null);
  const noteImageInputRef = useRef(null);
  const noteTextareaRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem('twocode_notes_v2', JSON.stringify(notesList));
    } catch {
      try {
        const compact = notesList.map((n) => ({
          ...n,
          attachments: (n.attachments || []).map((a) => ({ ...a, thumb: a.path ? '' : a.thumb })),
        }));
        localStorage.setItem('twocode_notes_v2', JSON.stringify(compact));
      } catch { }
    }
  }, [notesList]);

  useEffect(() => {
    if (activeNoteIndex >= notesList.length) {
      setActiveNoteIndex(Math.max(0, notesList.length - 1));
    }
  }, [activeNoteIndex, notesList.length]);

  const activeNote = notesList[activeNoteIndex] || notesList[0];

  const updateActiveNote = (updater) => {
    setNotesList((prev) => prev.map((item, idx) => (idx === activeNoteIndex ? updater(item) : item)));
  };

  const addNotePocket = () => {
    const nextColor = NOTE_DOT_COLORS[notesList.length % NOTE_DOT_COLORS.length];
    const newIndex = notesList.length;
    setNotesList((prev) => [...prev, { id: `note_${Date.now()}`, color: nextColor, text: '', attachments: [] }]);
    setActiveNoteIndex(newIndex);
    setNoteSummaryOpen(false);
    setNotePreviewAtt(null);
    setTimeout(() => noteTextareaRef.current?.focus(), 40);
  };

  const deleteNotePocketAt = (targetIndex) => {
    const idxToDelete = Number.isInteger(targetIndex) ? targetIndex : activeNoteIndex;
    setNotePreviewAtt(null);
    if (notesList.length <= 1) {
      updateActiveNote((n) => ({ ...n, text: '', attachments: [] }));
      setNoteSummaryOpen(false);
      return;
    }
    setNotesList((prev) => prev.filter((_, idx) => idx !== idxToDelete));
    setActiveNoteIndex((curr) => {
      if (idxToDelete < curr) return curr - 1;
      if (idxToDelete === curr) return Math.max(0, curr - 1);
      return curr;
    });
    if (idxToDelete === activeNoteIndex) {
      setNoteSummaryOpen(false);
    }
  };

  const deleteActiveNotePocket = () => deleteNotePocketAt(activeNoteIndex);

  const buildImageThumbnail = (file) => new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const maxDim = 640;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          canvas.width = 0;
          canvas.height = 0;
          img.src = '';
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const out = canvas.toDataURL('image/jpeg', 0.82);
        canvas.width = 0;
        canvas.height = 0;
        img.src = '';
        resolve(out);
      };
      img.onerror = () => {
        img.src = '';
        resolve(dataUrl);
      };
      img.src = dataUrl;
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });

  const handleNoteFiles = (fileList) => {
    const files = Array.from(fileList || []).slice(0, 6);
    if (!files.length) return;
    files.forEach(async (file, idx) => {
      const filePath = window.twocode?.getPathForFile?.(file) || file.path || '';
      const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name || '');
      const fallbackName = isImage
        ? `${langCode === 'tr' ? 'Görsel' : 'Image'}-${new Date().toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }).replace(':', '')}${idx ? `-${idx + 1}` : ''}.png`
        : 'Dosya';
      const name = file.name && file.name !== 'image.png' ? file.name : fallbackName;
      const thumb = isImage ? await buildImageThumbnail(file) : '';
      updateActiveNote((n) => ({
        ...n,
        attachments: [
          ...(n.attachments || []),
          { id: `att_${Date.now()}_${Math.random()}`, name, path: filePath, isImage, thumb },
        ].slice(-6),
      }));
    });
  };

  const handleNotePaste = (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imageFiles = items
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter(Boolean);
    if (imageFiles.length > 0) {
      e.preventDefault();
      handleNoteFiles(imageFiles);
    }
  };

  const removeNoteAttachment = (attId) => {
    if (notePreviewAtt?.id === attId) setNotePreviewAtt(null);
    updateActiveNote((n) => ({
      ...n,
      attachments: (n.attachments || []).filter((a) => a.id !== attId),
    }));
  };

  const copyNoteAttachment = async (att) => {
    const ok = await window.twocode?.copyNoteAttachment?.({
      isImage: Boolean(att.isImage),
      path: att.path || '',
      thumb: att.thumb || '',
      name: att.name || '',
    });
    if (ok) {
      setNoteAttCopiedId(att.id);
      setTimeout(() => setNoteAttCopiedId((curr) => (curr === att.id ? null : curr)), 1200);
    }
  };

  const noteSummaryLines = useMemo(() => {
    const raw = String(activeNote?.text || '').trim();
    if (!raw) return [];
    return raw
      .split(/\n+/)
      .map((l) => l.replace(/^[-•*]\s*/, '').trim())
      .filter(Boolean)
      .slice(0, 5);
  }, [activeNote?.text]);

  // Agenda event data is owned here; its calendar UI is isolated in AgendaCalendar.
  const [agendaItems, setAgendaItems] = useState([]);

  // Real Google Data (Gmail & Calendar - Zero mock, Firebase Spark / Local-First optimized)
  const [googleData, setGoogleData] = useState(null);
  const [mailCategory, setMailCategory] = useState('primary');
  const [mailCounts, setMailCounts] = useState({
    primary: 0,
    updates: 0,
    promotions: 0,
  });

  // User's custom apps synced from TwoCode Settings — EMPTY by default (no mock GHelper/YouTube)
  const [shortcuts, setShortcuts] = useState([]);
  const [islandSettings, setIslandSettings] = useState(() => ({
    language: 'English',
    theme: readStoredTheme(),
    outfit: 'None',
    bodyColor: 'Night',
    eyeColorName: 'White',
    eyeColorHex: '#ffffff',
    islandOpenMode: 'On hover',
    islandSeeThrough: 4,
    leftOfRobo: 'Nothing',
    rightOfRobo: 'Nothing',
    roboEyesVisible: true,
    lyricsEnabled: true,
    contextualPeekEnabled: true,
    soundEffects: true,
    notifSound: 'Ding',
    googleConnected: false,
    googleEmail: '',
    bedoEnableWake: true,
    bedoPauseMedia: true,
    bedoAutoStart: true,
    showAppsInDock: true,
    closeIslandOnAppOpen: false,
    gameOptEnabled: true,
    gameOptHideIsland: true,
    gameOptPauseAnimations: true,
    gameOptDisableBlur: true,
    gameOptPauseBackgroundPolling: true,
    gameOptPauseBedoVoice: false,
    gameOptAllowHudAndNotifs: true,
    gameOptDeepHideWindow: false,
  }));
  const islandSettingsRef = useRef(islandSettings);
  islandSettingsRef.current = islandSettings;

  useLayoutEffect(() => {
    applyThemeToDocument(islandSettings.theme);
  }, [islandSettings.theme]);

  useLayoutEffect(() => {
    const nav = dockTabsRef.current;
    if (!nav || !shouldRenderExpanded) {
      setDockBubble((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const updateBubble = () => {
      const activeBtn = nav.querySelector('.dock-tab-btn.is-active');
      if (!activeBtn) {
        setDockBubble((prev) => (prev.visible ? { ...prev, visible: false } : prev));
        return;
      }
      const nextLeft = activeBtn.offsetLeft;
      const nextWidth = activeBtn.offsetWidth;
      setDockBubble((prev) =>
        prev.left === nextLeft && prev.width === nextWidth && prev.visible
          ? prev
          : { left: nextLeft, width: nextWidth, visible: true }
      );
    };
    updateBubble();
    const rafId = requestAnimationFrame(updateBubble);
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateBubble);
      ro.observe(nav);
      const activeBtn = nav.querySelector('.dock-tab-btn.is-active');
      if (activeBtn) ro.observe(activeBtn);
      return () => {
        cancelAnimationFrame(rafId);
        ro.disconnect();
      };
    }
    return () => cancelAnimationFrame(rafId);
  }, [activeTab, islandOverlay, shouldRenderExpanded, shortcuts.length, islandSettings.showAppsInDock]);

  const [screenWidth, setScreenWidth] = useState(() =>
    typeof window !== 'undefined' ? (window.screen?.availWidth || window.innerWidth || 1920) : 1920
  );
  useEffect(() => {
    const handleResize = () => {
      setScreenWidth(window.screen?.availWidth || window.innerWidth || 1920);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const manualGameHide = Boolean(modeEffects.hideIslandInGame);
    const effectiveGameMode = Boolean(gameModeActive || manualGameHide);
    const isGameIdle = Boolean(effectiveGameMode && islandMode === 'idle');
    document.body.classList.toggle(
      'game-mode-hide-island',
      isGameIdle && (manualGameHide || islandSettings.gameOptHideIsland !== false)
    );
    document.body.classList.toggle(
      'game-mode-pause-anims',
      isGameIdle && (manualGameHide || islandSettings.gameOptPauseAnimations !== false)
    );
    document.body.classList.toggle(
      'game-mode-no-blur',
      Boolean(effectiveGameMode && (manualGameHide || islandSettings.gameOptDisableBlur !== false))
    );
    return () => {
      document.body.classList.remove('game-mode-hide-island', 'game-mode-pause-anims', 'game-mode-no-blur');
    };
  }, [
    gameModeActive,
    modeEffects.hideIslandInGame,
    islandMode,
    islandSettings.gameOptHideIsland,
    islandSettings.gameOptPauseAnimations,
    islandSettings.gameOptDisableBlur,
  ]);
  const langCode = normalizeLanguage(islandSettings.language);
  const t = useMemo(() => createTranslator(langCode), [langCode]);
  const locale = getLocale(langCode);

  // Volume state for the `•••` Control Center slider
  const [volumePercent, setVolumePercent] = useState(68);
  const [isMuted, setIsMuted] = useState(false);
  const lastNonZeroVolumeRef = useRef(68);
  const isVolumeDraggingRef = useRef(false);

  useEffect(() => {
    if (volumePercent > 0) {
      lastNonZeroVolumeRef.current = clampVolumePercent(volumePercent);
    }
  }, [volumePercent]);

  // App-Aware Context
  const [appContext, setAppContext] = useState({ app: '', category: 'desktop' });
  const [focusGuardPrompt, setFocusGuardPrompt] = useState(null);
  const [showIslandWelcome, setShowIslandWelcome] = useState(false);
  const [tourActive, setTourActive] = useState(false);
  useEffect(() => {
    if (islandMode === 'expanded') {
      setExpandedWarm(true);
      return undefined;
    }
    if (shouldHibernateExpandedLayer({ islandMode, hasActiveOverlay: Boolean(islandOverlay), hasActiveTimer: timerRunning, notificationHistoryOpen, tourActive, showIslandWelcome })) {
      const hibernateTimer = setTimeout(() => {
        setExpandedWarm(false);
        try { window.twocode?.clearRendererCache?.(); } catch {}
      }, EXPANDED_IDLE_HIBERNATE_MS);
      return () => clearTimeout(hibernateTimer);
    }
    return undefined;
  }, [islandMode, islandOverlay, timerRunning, notificationHistoryOpen, tourActive, showIslandWelcome]);
  const [tourStep, setTourStep] = useState(0);
  const [updateBanner, setUpdateBanner] = useState(null);
  const [updateState, setUpdateState] = useState({ state: 'idle', version: '', percent: 0 });
  const [appVersion, setAppVersion] = useState('');
  const announcedReleaseRef = useRef('');
  const [pythonBootstrapStatus, setPythonBootstrapStatus] = useState({ state: 'idle', detail: '' });
  const wasOnboardingIncompleteRef = useRef(false);
  const lastReplayTourNonceRef = useRef(0);
  const focusGuardCooldownRef = useRef({});
  const focusGuardLastAppRef = useRef('');

  const startIslandTour = () => {
    setShowIslandWelcome(false);
    setTourStep(0);
    setTourActive(true);
    setIsMiniProgressBar(false);
    setIslandMode('expanded');
    suppressHoverCollapseUntilRef.current = Date.now() + 10 * 60 * 1000;
  };

  const finishIslandTour = () => {
    setTourActive(false);
    setTourStep(0);
    setIsMiniProgressBar(false);
    suppressHoverCollapseUntilRef.current = 0;
    suppressHoverExpandUntilRef.current = Date.now() + 900;
    window.twocode?.saveSettings?.({
      onboardingCompleted: true,
      islandTourCompleted: true,
      replayIslandTour: 0,
    });
    setIslandMode(resolvedCollapsedMode);
  };

  const recordFocusGuardStat = (field) => {
    try {
      const todayKey = new Date().toISOString().slice(0, 10);
      const raw = JSON.parse(localStorage.getItem('twocode_focus_guard_stats') || '{}');
      const current = raw.date === todayKey ? raw : { date: todayKey, turnedBack: 0, openedAnyway: 0 };
      const next = {
        date: todayKey,
        turnedBack: Number(current.turnedBack || 0) + (field === 'turnedBack' ? 1 : 0),
        openedAnyway: Number(current.openedAnyway || 0) + (field === 'openedAnyway' ? 1 : 0),
      };
      localStorage.setItem('twocode_focus_guard_stats', JSON.stringify(next));
    } catch {}
  };

  useEffect(() => {
    if (!focusGuardPrompt || focusGuardPrompt.secondsLeft <= 0) return;
    const tId = setTimeout(() => {
      setFocusGuardPrompt((prev) =>
        prev ? { ...prev, secondsLeft: Math.max(0, prev.secondsLeft - 1) } : null
      );
    }, 1000);
    return () => clearTimeout(tId);
  }, [focusGuardPrompt]);

  const batteryTimerRef = useRef(null);
  const hudTimerRef = useRef(null);
  const hudVisibleTimerRef = useRef(null);
  const notifTimerRef = useRef(null);
  const notifRemainingMsRef = useRef(0);
  const notifTimerStartedAtRef = useRef(0);
  const notifPrevModeRef = useRef('idle');
  const isShowingNotifToastRef = useRef(false);
  const PEEK_AUTO_DISMISS_MS = 4500;
  const [peekData, setPeekData] = useState(null);
  const [peekHovered, setPeekHovered] = useState(false);
  const [peekCopiedActionId, setPeekCopiedActionId] = useState(null);
  const peekTimerRef = useRef(null);
  const peekRemainingMsRef = useRef(0);
  const peekTimerStartedAtRef = useRef(0);
  const peekHoveredRef = useRef(false);
  const peekCopiedTimerRef = useRef(null);
  const peekRequestIdRef = useRef(0);
  const gameModeActiveRef = useRef(gameModeActive);
  gameModeActiveRef.current = gameModeActive;
  const isIslandTuckedRef = useRef(isIslandTucked);
  isIslandTuckedRef.current = isIslandTucked;
  const hoverExpandTimerRef = useRef(null);
  const deferredCollapseTimerRef = useRef(null);
  const isNotchHoveredRef = useRef(false);
  const suppressHoverExpandUntilRef = useRef(0);
  const suppressHoverCollapseUntilRef = useRef(0);
  const suppressGHelperHudUntilRef = useRef(0);
  const suppressMicHudUntilRef = useRef(0);
  const suppressPowerNotifToastUntilRef = useRef(0);

  // Live Windows System HUD (Volume & Screen Brightness) and Windows Notification Toast state
  const [hudOverlay, setHudOverlay] = useState({
    type: 'volume',
    value: 68,
    muted: false,
    ghelper: null,
  });
  const [isSystemHudVisible, setIsSystemHudVisible] = useState(false);
  const hudOverlayRef = useRef(hudOverlay);
  hudOverlayRef.current = hudOverlay;
  const [isHudHovered, setIsHudHovered] = useState(false);
  const isHudHoveredRef = useRef(false);
  isHudHoveredRef.current = isHudHovered;
  const hudWheelAccumRef = useRef(0);
  const hudLocalAdjustRef = useRef({ type: '', until: 0 });

  useEffect(() => {
    if (islandMode !== 'hud' && !isSystemHudVisible) {
      setIsHudHovered(false);
      hudWheelAccumRef.current = 0;
    }
  }, [islandMode, isSystemHudVisible]);

  const handleHudHoverChange = useCallback((hovering) => {
    if (hovering) {
      if (!isWheelAdjustableHudType(hudOverlayRef.current?.type)) return;
      setIsHudHovered(true);
      if (hudTimerRef.current) {
        clearTimeout(hudTimerRef.current);
        hudTimerRef.current = null;
      }
      if (hudVisibleTimerRef.current) {
        clearTimeout(hudVisibleTimerRef.current);
        hudVisibleTimerRef.current = null;
      }
      return;
    }

    setIsHudHovered(false);
    hudWheelAccumRef.current = 0;
    if (hudVisibleTimerRef.current) clearTimeout(hudVisibleTimerRef.current);
    hudVisibleTimerRef.current = setTimeout(() => setIsSystemHudVisible(false), 1350);
    if (islandModeRef.current === 'hud') {
      if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
      hudTimerRef.current = setTimeout(() => {
        setIslandMode((c) => (c === 'hud' ? resolvedCollapsedModeRef.current : c));
      }, 1350);
    }
  }, []);

  const handleHudWheel = useCallback((event) => {
    const current = hudOverlayRef.current;
    if (!isWheelAdjustableHudType(current?.type)) return;
    event.preventDefault();
    event.stopPropagation();

    const res = resolveHudWheelStep({
      type: current.type,
      currentValue: current.value,
      muted: current.muted,
      deltaY: event.deltaY,
      deltaX: event.deltaX,
      shiftKey: event.shiftKey,
      accumulator: hudWheelAccumRef.current,
    });
    hudWheelAccumRef.current = res.nextAccumulator;
    if (!res.changed) return;

    hudLocalAdjustRef.current = { type: current.type, until: Date.now() + 260 };
    setHudOverlay((prev) => ({
      ...prev,
      value: res.nextValue,
      muted: res.nextMuted,
      seq: Date.now(),
    }));
    if (current.type === 'volume') {
      setVolumePercent(res.nextValue);
      setIsMuted(res.nextMuted);
      window.twocode?.setVolume?.(res.nextValue);
    } else if (current.type === 'brightness') {
      window.twocode?.setBrightness?.(res.nextValue);
    }

    if (!isHudHoveredRef.current) {
      if (hudVisibleTimerRef.current) clearTimeout(hudVisibleTimerRef.current);
      hudVisibleTimerRef.current = setTimeout(() => setIsSystemHudVisible(false), 1800);
      if (islandModeRef.current === 'hud') {
        if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
        hudTimerRef.current = setTimeout(() => {
          setIslandMode((c) => (c === 'hud' ? resolvedCollapsedModeRef.current : c));
        }, 1800);
      }
    }
  }, []);
  const [toastBanner, setToastBanner] = useState({
    app: 'Windows',
    appId: '',
    logo: '',
    title: '',
    body: '',
  });
  const [toastNotifStack, setToastNotifStack] = useState([]);
  const toastNotifStackRef = useRef([]);
  toastNotifStackRef.current = toastNotifStack;
  const [isNotifStackHovered, setIsNotifStackHovered] = useState(false);
  const isNotifStackHoveredRef = useRef(false);
  isNotifStackHoveredRef.current = isNotifStackHovered;
  const notifHoverLeaveTimerRef = useRef(null);
  const [toastStayMs, setToastStayMs] = useState(5000);

  const [expandedNotifStack, setExpandedNotifStack] = useState([]);
  const expandedNotifStackRef = useRef([]);
  expandedNotifStackRef.current = expandedNotifStack;
  const isExpandedCurtainVisible =
    islandMode === 'expanded' &&
    expandedNotifStack.length > 0 &&
    !shouldSuppressExpandedNotifCurtain({
      notificationHistoryOpen,
      showMenu,
      showControlCenter,
      showMusicServicePicker,
    });
  const [isExpandedCurtainHovered, setIsExpandedCurtainHovered] = useState(false);
  const isExpandedCurtainHoveredRef = useRef(false);
  isExpandedCurtainHoveredRef.current = isExpandedCurtainHovered;
  const expandedNotifTimerRef = useRef(null);
  const expandedNotifRemainingMsRef = useRef(0);
  const expandedNotifStartedAtRef = useRef(0);
  const [expandedNotifStayMs, setExpandedNotifStayMs] = useState(5000);

  const [bellAbsorbPulse, setBellAbsorbPulse] = useState(false);
  const bellAbsorbTimerRef = useRef(null);
  const [bedoEmitPulse, setBedoEmitPulse] = useState(false);
  const bedoEmitTimerRef = useRef(null);
  const lastCurtainAccentRgbRef = useRef('110, 142, 185');
  const scheduleToastDismissRef = useRef(null);
  const scheduleExpandedCurtainDismissRef = useRef(null);

  const triggerBedoEmitPulse = useCallback(() => {
    if (bedoEmitTimerRef.current) clearTimeout(bedoEmitTimerRef.current);
    setBedoEmitPulse(false);
    requestAnimationFrame(() => {
      setBedoEmitPulse(true);
      bedoEmitTimerRef.current = setTimeout(() => {
        bedoEmitTimerRef.current = null;
        setBedoEmitPulse(false);
      }, 460);
    });
  }, []);

  const triggerBellAbsorbPulse = useCallback(() => {
    if (bellAbsorbTimerRef.current) clearTimeout(bellAbsorbTimerRef.current);
    setBellAbsorbPulse(false);
    requestAnimationFrame(() => {
      setBellAbsorbPulse(true);
      bellAbsorbTimerRef.current = setTimeout(() => {
        bellAbsorbTimerRef.current = null;
        setBellAbsorbPulse(false);
      }, 660);
    });
  }, []);

  const scheduleToastDismiss = useCallback((ms) => {
    if (notifTimerRef.current) {
      clearTimeout(notifTimerRef.current);
      notifTimerRef.current = null;
    }
    const safeMs = Math.max(900, Number(ms) || 5000);
    notifRemainingMsRef.current = safeMs;
    notifTimerStartedAtRef.current = Date.now();
    const prevMode = notifPrevModeRef.current;
    notifTimerRef.current = setTimeout(() => {
      const baseStayMs = Math.max(
        3000,
        (Number(islandSettingsRef.current?.notifDurationSec) || 5) * 1000
      );
      const { nextItems, nextStayMs, shouldClose } = advanceNotificationStackOnTimeout(
        toastNotifStackRef.current,
        baseStayMs
      );
      if (shouldClose) {
        isShowingNotifToastRef.current = false;
        notifRemainingMsRef.current = 0;
        notifTimerRef.current = null;
        toastNotifStackRef.current = [];
        setIsNotifStackHovered(false);
        setToastNotifStack([]);
        setIslandMode(
          resolvePostToastMode({
            prevMode,
            resolvedCollapsedMode: resolvedCollapsedModeRef.current,
          })
        );
        return;
      }

      toastNotifStackRef.current = nextItems;
      setToastNotifStack(nextItems);
      setToastBanner(nextItems[0]);
      setToastStayMs(nextStayMs);
      if (isNotifStackHoveredRef.current) {
        notifTimerRef.current = null;
        notifRemainingMsRef.current = nextStayMs;
      } else {
        scheduleToastDismissRef.current?.(nextStayMs);
      }
    }, safeMs);
  }, []);
  scheduleToastDismissRef.current = scheduleToastDismiss;

  const scheduleExpandedCurtainDismiss = useCallback((ms) => {
    if (expandedNotifTimerRef.current) {
      clearTimeout(expandedNotifTimerRef.current);
      expandedNotifTimerRef.current = null;
    }
    const safeMs = Math.max(900, Number(ms) || 5000);
    expandedNotifRemainingMsRef.current = safeMs;
    expandedNotifStartedAtRef.current = Date.now();
    expandedNotifTimerRef.current = setTimeout(() => {
      const baseStayMs = Math.max(
        3000,
        (Number(islandSettingsRef.current?.notifDurationSec) || 5) * 1000
      );
      const { nextItems, nextStayMs, shouldClose } = advanceNotificationStackOnTimeout(
        expandedNotifStackRef.current,
        baseStayMs
      );
      if (shouldClose) {
        expandedNotifTimerRef.current = null;
        expandedNotifRemainingMsRef.current = 0;
        expandedNotifStackRef.current = [];
        setIsExpandedCurtainHovered(false);
        setExpandedNotifStack([]);
        triggerBellAbsorbPulse();
        return;
      }

      expandedNotifStackRef.current = nextItems;
      setExpandedNotifStack(nextItems);
      setExpandedNotifStayMs(nextStayMs);
      if (isExpandedCurtainHoveredRef.current) {
        expandedNotifTimerRef.current = null;
        expandedNotifRemainingMsRef.current = nextStayMs;
      } else {
        scheduleExpandedCurtainDismissRef.current?.(nextStayMs);
      }
    }, safeMs);
  }, [triggerBellAbsorbPulse]);
  scheduleExpandedCurtainDismissRef.current = scheduleExpandedCurtainDismiss;

  const handleToastStackHoverChange = useCallback((hovering) => {
    if (hovering) {
      if (notifHoverLeaveTimerRef.current) {
        clearTimeout(notifHoverLeaveTimerRef.current);
        notifHoverLeaveTimerRef.current = null;
      }
      if (!isNotifStackHoveredRef.current) {
        setIsNotifStackHovered(true);
      }
      if (isShowingNotifToastRef.current && notifTimerRef.current) {
        clearTimeout(notifTimerRef.current);
        notifTimerRef.current = null;
        notifRemainingMsRef.current = Math.max(
          0,
          notifRemainingMsRef.current - (Date.now() - notifTimerStartedAtRef.current)
        );
      }
      return;
    }

    if (notifHoverLeaveTimerRef.current) clearTimeout(notifHoverLeaveTimerRef.current);
    notifHoverLeaveTimerRef.current = setTimeout(() => {
      notifHoverLeaveTimerRef.current = null;
      setIsNotifStackHovered(false);
      if (isShowingNotifToastRef.current && !notifTimerRef.current) {
        scheduleToastDismiss(Math.max(1100, notifRemainingMsRef.current));
      }
    }, 85);
  }, [scheduleToastDismiss]);

  const handleExpandedCurtainHoverChange = useCallback((hovering) => {
    if (hovering) {
      setIsExpandedCurtainHovered(true);
      if (expandedNotifTimerRef.current) {
        clearTimeout(expandedNotifTimerRef.current);
        expandedNotifTimerRef.current = null;
        expandedNotifRemainingMsRef.current = Math.max(
          0,
          expandedNotifRemainingMsRef.current - (Date.now() - expandedNotifStartedAtRef.current)
        );
      }
      return;
    }

    setIsExpandedCurtainHovered(false);
    if (!expandedNotifTimerRef.current && expandedNotifRemainingMsRef.current > 0) {
      scheduleExpandedCurtainDismiss(Math.max(1100, expandedNotifRemainingMsRef.current));
    }
  }, [scheduleExpandedCurtainDismiss]);

  const handleDismissToastNotification = useCallback((notifId) => {
    const stayMs = Math.max(3000, (Number(islandSettingsRef.current?.notifDurationSec) || 5) * 1000);
    setToastNotifStack((prev) => {
      const next = dismissNotificationFromStack(prev, notifId);
      if (next.length === 0) {
        if (notifHoverLeaveTimerRef.current) {
          clearTimeout(notifHoverLeaveTimerRef.current);
          notifHoverLeaveTimerRef.current = null;
        }
        if (notifTimerRef.current) {
          clearTimeout(notifTimerRef.current);
          notifTimerRef.current = null;
        }
        notifRemainingMsRef.current = 0;
        isShowingNotifToastRef.current = false;
        setIsNotifStackHovered(false);
        setIslandMode(
          resolvePostToastMode({
            prevMode: notifPrevModeRef.current,
            resolvedCollapsedMode: resolvedCollapsedModeRef.current,
          })
        );
      } else {
        setToastBanner(next[0]);
        setToastStayMs(stayMs);
        if (isNotifStackHoveredRef.current) {
          notifRemainingMsRef.current = stayMs;
        } else {
          scheduleToastDismiss(stayMs);
        }
      }
      return next;
    });
  }, [scheduleToastDismiss]);

  const handleDismissExpandedNotification = useCallback((notifId) => {
    const stayMs = Math.max(3000, (Number(islandSettingsRef.current?.notifDurationSec) || 5) * 1000);
    setExpandedNotifStack((prev) => {
      const next = dismissNotificationFromStack(prev, notifId);
      if (next.length === 0) {
        if (expandedNotifTimerRef.current) {
          clearTimeout(expandedNotifTimerRef.current);
          expandedNotifTimerRef.current = null;
        }
        expandedNotifRemainingMsRef.current = 0;
        setIsExpandedCurtainHovered(false);
        triggerBellAbsorbPulse();
      } else {
        setExpandedNotifStayMs(stayMs);
        if (isExpandedCurtainHoveredRef.current) {
          expandedNotifRemainingMsRef.current = stayMs;
        } else {
          scheduleExpandedCurtainDismiss(stayMs);
        }
      }
      return next;
    });
  }, [scheduleExpandedCurtainDismiss, triggerBellAbsorbPulse]);

  const handleCycleToastStack = useCallback((direction = 1) => {
    const stayMs = Math.max(3000, (Number(islandSettingsRef.current?.notifDurationSec) || 5) * 1000);
    setToastNotifStack((prev) => {
      const next = cycleNotificationStack(prev, direction);
      if (next !== prev && next[0]) {
        setToastBanner(next[0]);
        setToastStayMs(stayMs);
        if (isNotifStackHoveredRef.current) {
          notifRemainingMsRef.current = stayMs;
        } else {
          scheduleToastDismiss(stayMs);
        }
      }
      return next;
    });
  }, [scheduleToastDismiss]);

  const handleCycleExpandedStack = useCallback((direction = 1) => {
    const stayMs = Math.max(3000, (Number(islandSettingsRef.current?.notifDurationSec) || 5) * 1000);
    setExpandedNotifStack((prev) => {
      const next = cycleNotificationStack(prev, direction);
      if (next !== prev && next[0]) {
        setExpandedNotifStayMs(stayMs);
        if (isExpandedCurtainHoveredRef.current) {
          expandedNotifRemainingMsRef.current = stayMs;
        } else {
          scheduleExpandedCurtainDismiss(stayMs);
        }
      }
      return next;
    });
  }, [scheduleExpandedCurtainDismiss]);

  useEffect(() => {
    if (islandMode !== 'expanded') {
      if (expandedNotifTimerRef.current) {
        clearTimeout(expandedNotifTimerRef.current);
        expandedNotifTimerRef.current = null;
      }
      expandedNotifRemainingMsRef.current = 0;
      setIsExpandedCurtainHovered(false);
      setExpandedNotifStack([]);
    }
    if (islandMode !== 'notif-toast') {
      if (notifHoverLeaveTimerRef.current) {
        clearTimeout(notifHoverLeaveTimerRef.current);
        notifHoverLeaveTimerRef.current = null;
      }
      setIsNotifStackHovered(false);
      setToastNotifStack([]);
    }
  }, [islandMode]);

  useEffect(() => () => {
    if (expandedNotifTimerRef.current) clearTimeout(expandedNotifTimerRef.current);
    if (notifHoverLeaveTimerRef.current) clearTimeout(notifHoverLeaveTimerRef.current);
    if (bellAbsorbTimerRef.current) clearTimeout(bellAbsorbTimerRef.current);
    if (bedoEmitTimerRef.current) clearTimeout(bedoEmitTimerRef.current);
  }, []);
  useEffect(() => {
    try { localStorage.setItem('twocode-notification-history', JSON.stringify(notificationHistory.slice(0, 100))); } catch { }
  }, [notificationHistory]);
  const openNotification = (item) => {
    const hadUnread = notificationHistory.some((entry) => entry.id === item?.id && !entry.isRead);
    setNotificationHistory((items) => items.map((entry) => entry.id === item?.id ? { ...entry, isRead: true } : entry));
    if (hadUnread) {
      triggerRoboReaction('notif-read', 3, 950);
    }
    if (hoverExpandTimerRef.current) {
      clearTimeout(hoverExpandTimerRef.current);
      hoverExpandTimerRef.current = null;
    }
    suppressHoverExpandUntilRef.current = Date.now() + 700;
    if (notifTimerRef.current) {
      clearTimeout(notifTimerRef.current);
      notifTimerRef.current = null;
    }
    if (notifHoverLeaveTimerRef.current) {
      clearTimeout(notifHoverLeaveTimerRef.current);
      notifHoverLeaveTimerRef.current = null;
    }
    if (expandedNotifTimerRef.current) {
      clearTimeout(expandedNotifTimerRef.current);
      expandedNotifTimerRef.current = null;
    }
    notifRemainingMsRef.current = 0;
    expandedNotifRemainingMsRef.current = 0;
    isShowingNotifToastRef.current = false;
    setIsNotifStackHovered(false);
    setIsExpandedCurtainHovered(false);
    setToastNotifStack([]);
    setExpandedNotifStack([]);
    setNotificationHistoryOpen(false);
    setIslandMode((mode) => (mode === 'notif-toast' || mode === 'expanded') ? resolvedCollapsedModeRef.current : mode);
    if (item?.notificationKind === 'release-whats-new') {
      window.twocode?.openSettingsWindow?.('whats-new');
      return;
    }
    if (isFocusCompletionNotification(item)) {
      setActiveTab('timer');
      setIslandMode('expanded');
      return;
    }
    if (String(item?.appId || '').trim().toLowerCase() === 'twocode.calendar') {
      setActiveTab('cal');
      setIslandMode('expanded');
      return;
    }
    if (item?.targetUrl || item?.appId || item?.app || item?.toastLaunch) {
      window.twocode?.openNotificationTarget?.({
        id: item.id || '',
        url: item.targetUrl || '',
        appId: item.appId || '',
        app: item.app || '',
        title: item.title || '',
        body: item.body || '',
        toastLaunch: item.toastLaunch || '',
        toastActivationType: item.toastActivationType || '',
      });
    }
  };
  const activeToastBanner = toastNotifStack[0] || toastBanner;
  const notifLogoAccent = useDominantColor(activeToastBanner.logo);
  useEffect(() => {
    if (!activeToastBanner.id || !notifLogoAccent.isLiveCover) return;
    const logoAccent = { rgb: notifLogoAccent.rgb, hex: notifLogoAccent.hex, isLiveCover: true };
    setNotificationHistory((items) => items.map((item) => (
      item.id === activeToastBanner.id && !item.logoAccent?.isLiveCover
        ? { ...item, logoAccent }
        : item
    )));
  }, [activeToastBanner.id, notifLogoAccent.rgb, notifLogoAccent.hex, notifLogoAccent.isLiveCover]);
  const notifBrand = useMemo(
    () => resolveNotifBrand(activeToastBanner, notifLogoAccent),
    [activeToastBanner, notifLogoAccent]
  );
  const notifPresentation = useMemo(
    () => resolveNotificationPresentation(activeToastBanner, langCode),
    [activeToastBanner, langCode]
  );

  const dynamicNotifToastWidth = useMemo(() => {
    let fontFamily;
    let measureText = null;

    if (typeof document !== 'undefined') {
      try {
        fontFamily = resolveNotificationBodyFont(getComputedStyle(document.documentElement));
        const canvas = (window.__twocodeMeasureCanvas ||= document.createElement('canvas'));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          measureText = (segment, fontSpec) => {
            ctx.font = fontSpec;
            return ctx.measureText(segment).width;
          };
        }
      } catch {
        // Fallback to pure width estimation inside computeNotifToastWidth.
      }
    }

    return computeNotifToastWidth({
      title: notifPresentation.title,
      subtitle: notifPresentation.subtitle,
      app: notifPresentation.app,
      stackCount: toastNotifStack.length,
      hasTrailingPill: Boolean(
        isFocusCompletionNotification(activeToastBanner) && activeToastBanner.durationLabel
      ),
      hasDismiss: true,
      fontFamily,
      measureText,
    });
  }, [
    notifPresentation.title,
    notifPresentation.subtitle,
    notifPresentation.app,
    activeToastBanner,
    toastNotifStack.length,
    textFontIndex,
  ]);

  const dynamicNotifToastHeight = useMemo(() => {
    const title = String(notifPresentation.title || '').trim();
    const rawSub = String(notifPresentation.subtitle || '').trim();
    const hasSub = Boolean(rawSub && rawSub !== title && rawSub !== notifPresentation.app);
    return hasSub ? 60 : 50;
  }, [notifPresentation.title, notifPresentation.subtitle, notifPresentation.app]);

  const notifStackLayout = useMemo(
    () =>
      computeNotifStackLayout({
        count: toastNotifStack.length,
        primaryWidth: dynamicNotifToastWidth,
        primaryHeight: dynamicNotifToastHeight,
        isExpandedStack: isNotifStackHovered && toastNotifStack.length > 1,
        islandStyle: islandSettings.islandStyle,
      }),
    [
      toastNotifStack.length,
      dynamicNotifToastWidth,
      dynamicNotifToastHeight,
      isNotifStackHovered,
      islandSettings.islandStyle,
    ]
  );

  const dynamicHudSize = useMemo(() => {
    if (hudOverlay.type === 'phone-upload' && hudOverlay.file) {
      return {
        width: hudOverlay.phase === 'receiving' ? 228 : 246,
        height: 38,
      };
    }
    if (hudOverlay.type === 'ghelper' && hudOverlay.ghelper) {
      if (hudOverlay.ghelper.category === 'aura') {
        const valLen = String(hudOverlay.ghelper.valueText || '').trim().length;
        return {
          width: Math.round(Math.min(346, Math.max(290, 210 + valLen * 7.5))),
          height: 38,
        };
      }
      const labelLen = String(hudOverlay.ghelper.label || '').trim().length;
      const valLen = String(hudOverlay.ghelper.valueText || '').trim().length;
      const hasDots = hudOverlay.ghelper.category === 'backlight' && typeof hudOverlay.ghelper.level === 'number';
      const extra = (hasDots ? 28 : 0) + (hudOverlay.ghelper.category === 'mic' ? 12 : 0);
      const w = Math.round(Math.min(340, Math.max(200, 96 + labelLen * 6.8 + valLen * 8.2 + extra)));
      return { width: w, height: 38 };
    }
    // Volume or Brightness HUD: compact & balanced
    return { width: 278, height: 36 };
  }, [hudOverlay]);

  // Active media comes strictly from live Windows SMTC without triggering 4Hz App re-renders
  const currentMedia = useMemo(() => {
    if (liveMedia && liveMedia.hasSession && liveMedia.title) {
      return {
        ...liveMedia,
        isLive: true,
        position: liveMedia.position || 0,
        thumbnail: liveMedia.thumbnail || '',
        lyrics: liveMedia.lyrics || [],
      };
    }
    return {
      hasSession: false,
      isLive: false,
      title: t('music.nothingPlaying'),
      artist: t('music.playPrompt'),
      album: '',
      isPlaying: false,
      position: 0,
      duration: 0,
      thumbnail: '',
      lyrics: [],
    };
  }, [liveMedia, t]);

  const musicAccent = useDominantColor(
    currentMedia.thumbnail,
    currentMedia.hasSession,
    currentMedia.hasSession ? `${currentMedia.title || ''}__${currentMedia.artist || ''}` : ''
  );
  currentMediaRef.current = currentMedia;

  useIslandFrameBudget({
    shellRef: morphShellRef,
    islandMode,
    activeTab,
    documentVisible,
    isShellMorphing,
    hasActiveReaction: Boolean(roboReaction),
    isMediaPlaying: Boolean(currentMedia.hasSession && currentMedia.isPlaying),
  });

  useEffect(() => {
    if (!bedoStatus?.running) return;
    window.twocode?.bedoSyncIslandState?.({
      mode: islandMode,
      media: {
        hasSession: Boolean(currentMedia.hasSession),
        isPlaying: Boolean(currentMedia.isPlaying),
        title: String(currentMedia.title || ''),
        artist: String(currentMedia.artist || ''),
      },
      focus: {
        minutes: focusMinutes,
        running: Boolean(timerRunning),
      },
    });
  }, [
    bedoStatus?.running,
    islandMode,
    currentMedia.hasSession,
    currentMedia.isPlaying,
    currentMedia.title,
    currentMedia.artist,
    focusMinutes,
    timerRunning,
  ]);

  // In Dark Theme, default clock is crisp white (#ffffff); in Light Theme, deep slate ink (#0f172a).
  // Live cover colors adapt automatically for contrast unless user picked a fixed color.
  const effectiveClockColor = resolveEffectiveClockColor({
    theme: islandSettings.theme,
    userPickedClockColor,
    clockColor,
    isLiveCover: musicAccent.isLiveCover,
    islandMusicColour: islandSettings.islandMusicColour,
    musicAccentHex: musicAccent.hex,
  });

  // Compute active lyric index without re-rendering App on every sub-second tick:
  // App only updates when the active lyric line index actually changes.
  const [activeLyricIndex, setActiveLyricIndex] = useState(() =>
    computeLyricIndex(liveMedia?.lyrics, resolveMediaPosition(liveMedia, Date.now()))
  );
  const activeLyricIndexRef = useRef(activeLyricIndex);
  activeLyricIndexRef.current = activeLyricIndex;

  useLayoutEffect(() => {
    if (liveMedia?.isPendingSkip) return;
    const pos = resolveMediaPosition(liveMedia, Date.now());
    const nextIdx = computeLyricIndex(liveMedia?.lyrics, pos);
    if (nextIdx !== activeLyricIndexRef.current) {
      setActiveLyricIndex(nextIdx);
    }
  }, [
    liveMedia?.isPendingSkip,
    liveMedia?.position,
    liveMedia?.positionUpdatedAt,
    liveMedia?.isPlaying,
    liveMedia?.title,
    liveMedia?.lyrics,
  ]);

  useEffect(() => {
    const list = currentMedia.lyrics || [];
    const lyricsSurfaceVisible =
      islandMode === 'music-bar' || (islandMode === 'expanded' && activeTab === 'music');
    if (
      liveMedia?.isPendingSkip ||
      islandSettings.lyricsEnabled === false ||
      list.length === 0 ||
      !currentMedia.isPlaying ||
      !lyricsSurfaceVisible
    ) {
      return undefined;
    }

    let cancelled = false;
    let timer = null;

    const scheduleNext = () => {
      if (cancelled) return;
      const latest = liveMediaRef.current;
      const activeList = latest?.lyrics || list;
      const posNow = resolveMediaPosition(latest, Date.now());
      const currentIdx = computeLyricIndex(activeList, posNow);
      if (currentIdx !== activeLyricIndexRef.current) {
        activeLyricIndexRef.current = currentIdx;
        setActiveLyricIndex(currentIdx);
      }

      const delayMs = computeNextLyricDelayMs(activeList, currentIdx, posNow);
      if (delayMs === null) return;

      // Add a tiny +10ms safety cushion so OS timer jitter rarely wakes up
      // before the target timestamp; if it still wakes early, re-schedule.
      timer = setTimeout(() => {
        if (cancelled) return;
        const nowLatest = liveMediaRef.current;
        const nowList = nowLatest?.lyrics || list;
        const nowPos = resolveMediaPosition(nowLatest, Date.now());
        const nextIdx = computeLyricIndex(nowList, nowPos);
        if (nextIdx !== activeLyricIndexRef.current) {
          activeLyricIndexRef.current = nextIdx;
          setActiveLyricIndex(nextIdx);
        } else {
          // Early wakeup — immediately reschedule so the timer never stalls.
          scheduleNext();
        }
      }, delayMs + 10);
    };

    scheduleNext();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [
    currentMedia.lyrics,
    currentMedia.isPlaying,
    islandSettings.lyricsEnabled,
    islandMode,
    activeTab,
    activeLyricIndex,
    liveMedia?.isPendingSkip,
    liveMedia?.position,
    liveMedia?.positionUpdatedAt,
  ]);

  // Synced lyrics & karaoke line progress calculation with accurate intro & break handling
  const { hasSyncedLyrics, primaryLine, secondaryLine } = useMemo(() => {
    const list = currentMedia.lyrics || [];
    if (islandSettings.lyricsEnabled !== false && list.length > 0) {
      const effectiveIdx =
        activeLyricIndex >= list.length
          ? computeLyricIndex(list, resolveMediaPosition(liveMedia, Date.now()))
          : activeLyricIndex;
      if (effectiveIdx === -2) {
        return {
          hasSyncedLyrics: true,
          primaryLine: currentMedia.title,
          secondaryLine: list[0]?.text || '',
        };
      }
      const idx = Math.max(0, Math.min(list.length - 1, effectiveIdx));
      const currItem = list[idx];
      const rawText = (currItem?.text || '').trim();
      const nextRawText = (list[idx + 1]?.text || '').trim();

      return {
        hasSyncedLyrics: true,
        primaryLine: rawText || '♪ ♪ ♪',
        secondaryLine: nextRawText || '',
      };
    }
    return {
      hasSyncedLyrics: false,
      primaryLine: currentMedia.title || t('music.nothingPlaying'),
      secondaryLine: currentMedia.artist || '',
    };
  }, [currentMedia.lyrics, currentMedia.title, currentMedia.artist, islandSettings.lyricsEnabled, activeLyricIndex, liveMedia]);

  // Dynamic width for the compact music/karaoke notch taking into account cover art + lyric + soundwave
  const dynamicMusicBarWidth = useMemo(() => {
    const text = primaryLine || currentMedia.title || '';
    const charLen = Math.min(38, Math.max(8, text.length));
    // A compact cap keeps the media notch from covering neighboring dock tabs.
    return Math.round(Math.min(322, Math.max(222, charLen * 5.2 + 170)));
  }, [primaryLine, currentMedia.title]);

  // Determine which collapsed state to use when mouse leaves
  // IMPORTANT: Only show music-bar when media is actively playing (`currentMedia.isPlaying`).
  // When paused or stopped, return to Robo's glowing eyes (`idle`).
  const resolvedCollapsedMode = useMemo(() => {
    // Fullscreen Game Mode keeps Robo visible even when a browser video has an SMTC session.
    if (gameModeActive) return 'idle';
    const isActivelyPlaying = Boolean(currentMedia.hasSession && currentMedia.isPlaying);
    if (isMiniProgressBar && isActivelyPlaying) {
      return 'mini-progress';
    }
    if (timerRunning) {
      return isActivelyPlaying ? 'focus-bar-media' : 'focus-bar';
    }
    if (isActivelyPlaying) {
      return 'music-bar';
    }
    return 'idle';
  }, [
    isMiniProgressBar,
    gameModeActive,
    timerRunning,
    currentMedia.hasSession,
    currentMedia.isPlaying,
  ]);

  const hasLeftRestingSlot = Boolean(islandSettings.leftOfRobo && islandSettings.leftOfRobo !== 'Nothing');
  const hasRightRestingSlot = Boolean(islandSettings.rightOfRobo && islandSettings.rightOfRobo !== 'Nothing');
  const hasRestingSlots = hasLeftRestingSlot || hasRightRestingSlot;

  // Unified Dual-Zone: Focus + Music stay visible side by side; track title peeks briefly on change.
  const focusMediaPeeking = useFocusMediaPeek({
    enabled: resolvedCollapsedMode === 'focus-bar-media',
    suppressed: shouldSuppressMediaPeek(timerSeconds),
    trackKey: `${currentMedia.title || ''}|${currentMedia.artist || ''}`,
  });
  const focusDualWidth = resolveDualBarWidth({
    peeking: focusMediaPeeking,
    title: currentMedia.title,
  });

  const collapsedBaseWidth = useMemo(() => {
    if (resolvedCollapsedMode === 'music-bar') return dynamicMusicBarWidth + 18;
    if (resolvedCollapsedMode === 'mini-progress') return 268;
    if (resolvedCollapsedMode === 'focus-bar') return FOCUS_PILL_WIDTH_SOLO;
    if (resolvedCollapsedMode === 'focus-bar-media') return focusDualWidth;
    return computeOptimalIdleWidth({
      screenWidth,
      roboEyesVisible: islandSettings.roboEyesVisible !== false,
      hasLeftRestingSlot,
      hasRightRestingSlot,
    });
  }, [resolvedCollapsedMode, dynamicMusicBarWidth, focusDualWidth, screenWidth, hasLeftRestingSlot, hasRightRestingSlot, islandSettings.roboEyesVisible]);

  const hasBedoFeed = Boolean(
    !tourActive &&
    activeTab === 'robo' &&
    (roboReply ||
      bedoUserTranscript ||
      operatorActive ||
      pendingBuddyImage ||
      (roboLoading && !bedoStatus.paused) ||
      (!bedoStatus.paused && bedoStatus.running && bedoStatus.jarvisState === 'THINKING'))
  );

  const dynamicPeekSize = useMemo(() => computePeekDimensions(peekData, langCode), [peekData, langCode]);

  const clearPeekTimers = useCallback(() => {
    if (peekTimerRef.current) {
      clearTimeout(peekTimerRef.current);
      peekTimerRef.current = null;
    }
    if (peekCopiedTimerRef.current) {
      clearTimeout(peekCopiedTimerRef.current);
      peekCopiedTimerRef.current = null;
    }
    peekRemainingMsRef.current = 0;
    peekTimerStartedAtRef.current = 0;
    peekHoveredRef.current = false;
  }, []);

  const dismissPeek = useCallback(({ restoreCollapsed = true } = {}) => {
    peekRequestIdRef.current += 1;
    clearPeekTimers();
    setPeekHovered(false);
    setPeekCopiedActionId(null);
    setPeekData(null);
    if (restoreCollapsed) {
      setIslandMode((curr) => (curr === 'peek' ? resolvedCollapsedModeRef.current : curr));
    }
  }, [clearPeekTimers]);

  const startPeekTimer = useCallback((durationMs = PEEK_AUTO_DISMISS_MS) => {
    if (peekTimerRef.current) {
      clearTimeout(peekTimerRef.current);
      peekTimerRef.current = null;
    }
    const safeMs = Math.max(1200, Number(durationMs) || PEEK_AUTO_DISMISS_MS);
    peekRemainingMsRef.current = safeMs;
    peekTimerStartedAtRef.current = Date.now();
    peekTimerRef.current = setTimeout(() => {
      peekTimerRef.current = null;
      peekRemainingMsRef.current = 0;
      peekTimerStartedAtRef.current = 0;
      peekHoveredRef.current = false;
      setPeekHovered(false);
      setPeekCopiedActionId(null);
      setPeekData(null);
      setIslandMode((curr) => (curr === 'peek' ? resolvedCollapsedModeRef.current : curr));
    }, safeMs);
  }, []);

  const handlePeekHoverChange = useCallback((hovering) => {
    const nextHover = Boolean(hovering);
    peekHoveredRef.current = nextHover;
    setPeekHovered(nextHover);
    if (nextHover) {
      if (peekTimerRef.current) {
        clearTimeout(peekTimerRef.current);
        peekTimerRef.current = null;
        peekRemainingMsRef.current = Math.max(
          0,
          peekRemainingMsRef.current - (Date.now() - peekTimerStartedAtRef.current)
        );
      }
    } else if (islandModeRef.current === 'peek' && !peekTimerRef.current) {
      startPeekTimer(Math.max(1200, peekRemainingMsRef.current));
    }
  }, [startPeekTimer]);

  const handlePeekAction = useCallback(async (action) => {
    if (!action || typeof action !== 'object') return;
    if (action.id === 'start-focus') {
      const secs = Math.max(5, Math.round(Number(action.durationSeconds) || 0));
      if (!secs) return;
      focusNaturalCompleteRef.current = false;
      setFocusMinutes(Math.max(1, Math.round(secs / 60)));
      setTimerSeconds(secs);
      setTimerRunning(true);
      peekRequestIdRef.current += 1;
      clearPeekTimers();
      setPeekHovered(false);
      setPeekCopiedActionId(null);
      setPeekData(null);
      const nextFocusMode =
        currentMediaRef.current?.hasSession && currentMediaRef.current?.isPlaying
          ? 'focus-bar-media'
          : 'focus-bar';
      islandModeRef.current = nextFocusMode;
      setIslandMode(nextFocusMode);
      playRoboSound('focused', islandSettingsRef.current?.soundEffects !== false);
      return;
    }

    if (typeof action.value === 'string' && action.value.length > 0) {
      try {
        await window.twocode?.peekSuppressCopy?.(action.value);
      } catch {}
      try {
        if (window.twocode?.copyText) {
          await window.twocode.copyText(action.value);
        } else if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(action.value);
        }
      } catch {}
      if (peekCopiedTimerRef.current) {
        clearTimeout(peekCopiedTimerRef.current);
      }
      setPeekCopiedActionId(action.id);
      peekCopiedTimerRef.current = setTimeout(() => {
        peekCopiedTimerRef.current = null;
        setPeekCopiedActionId((curr) => (curr === action.id ? null : curr));
      }, 1200);
    }
  }, [clearPeekTimers]);

  useEffect(() => {
    if (islandMode !== 'peek') {
      if (
        islandMode === 'expanded' ||
        islandMode === 'bedo-live' ||
        islandMode === 'operator-live' ||
        islandMode === 'notif-toast' ||
        islandMode === 'hud' ||
        islandMode === 'battery'
      ) {
        peekRequestIdRef.current += 1;
      }
      clearPeekTimers();
      setPeekHovered(false);
      setPeekCopiedActionId(null);
      setPeekData((prev) => (prev ? null : prev));
    }
  }, [islandMode, clearPeekTimers]);

  useEffect(() => {
    if (islandSettings.contextualPeekEnabled === false) {
      dismissPeek({ restoreCollapsed: true });
    }
  }, [islandSettings.contextualPeekEnabled, dismissPeek]);

  useEffect(() => {
    const unsubPeek = window.twocode?.onPeekTrigger?.(async (payload) => {
      const BLOCKED_MODES = new Set([
        'expanded',
        'bedo-live',
        'operator-live',
        'notif-toast',
        'hud',
        'battery',
      ]);
      const canPresentPeek = () => {
        if (islandSettingsRef.current?.contextualPeekEnabled === false) return false;
        if (gameModeActiveRef.current || isIslandTuckedRef.current) return false;
        if (isShowingNotifToastRef.current) return false;
        if (isOperatorActive(operatorStateRef.current)) return false;
        if (BLOCKED_MODES.has(islandModeRef.current)) return false;
        return true;
      };

      if (!payload || typeof payload.text !== 'string' || !canPresentPeek()) return;

      const reqId = ++peekRequestIdRef.current;
      const initialLang = normalizeLanguage(islandSettingsRef.current?.language);
      let resolvedLang = initialLang;
      let result = evaluatePeek(payload.text, { lang: initialLang, allowPendingFx: true });
      if (!result) return;

      if (result.needsFx) {
        let fxData = null;
        try {
          fxData = await window.twocode?.peekGetFxRates?.();
        } catch {
          fxData = null;
        }
        if (reqId !== peekRequestIdRef.current || !canPresentPeek()) return;
        if (!fxData) return;
        const freshLang = normalizeLanguage(islandSettingsRef.current?.language);
        resolvedLang = freshLang;
        result = evaluatePeek(payload.text, { lang: freshLang, fxData, allowPendingFx: false });
        if (!result) return;
      }

      if (reqId !== peekRequestIdRef.current || !canPresentPeek()) return;

      const stampedResult = {
        ...result,
        triggerTimestamp: payload.timestamp || Date.now(),
        nonce: reqId,
      };
      const { width, height } = computePeekDimensions(stampedResult, resolvedLang);
      clearPeekTimers();
      setPeekCopiedActionId(null);
      setPeekHovered(false);
      peekHoveredRef.current = false;
      setPeekData(stampedResult);
      islandModeRef.current = 'peek';
      setIslandMode('peek');
      window.twocode?.setIslandMode?.('peek', width, height);
      startPeekTimer(PEEK_AUTO_DISMISS_MS);
    });

    return () => {
      if (unsubPeek) unsubPeek();
      clearPeekTimers();
    };
  }, [clearPeekTimers, startPeekTimer]);

  // Sync window shape & 60fps animation with Electron main process whenever islandMode or dynamic widths change
  useEffect(() => {
    if (islandMode === 'music-bar') {
      window.twocode?.setIslandMode('music-bar', dynamicMusicBarWidth);
    } else if (islandMode === 'notif-toast') {
      window.twocode?.setIslandMode('notif-toast', dynamicNotifToastWidth, notifStackLayout.totalHitHeight);
    } else if (islandMode === 'hud') {
      window.twocode?.setIslandMode('hud', dynamicHudSize.width);
    } else if (islandMode === 'battery') {
      window.twocode?.setIslandMode('battery', 366);
    } else if (islandMode === 'peek') {
      window.twocode?.setIslandMode('peek', dynamicPeekSize.width, dynamicPeekSize.height);
    } else if (islandMode === 'bedo-live') {
      window.twocode?.setIslandMode('bedo-live');
    // [Bedo Operator]
    } else if (islandMode === 'operator-live') {
      window.twocode?.setIslandMode('operator-live', dynamicOperatorWidth);
    // [/Bedo Operator]
    } else if (islandMode === 'focus-bar-media') {
      window.twocode?.setIslandMode('focus-bar-media', toShellBodyWidth(focusDualWidth));
    } else if (islandMode === 'idle' && hasRestingSlots) {
      window.twocode?.setIslandMode('idle-live');
    } else if (islandMode === 'expanded') {
      window.twocode?.setIslandMode(
        'expanded',
        undefined,
        hasBedoFeed ? 354 : undefined,
        false
      );
    } else {
      window.twocode?.setIslandMode(islandMode);
    }
  }, [islandMode, dynamicMusicBarWidth, dynamicNotifToastWidth, notifStackLayout.totalHitHeight, dynamicHudSize.width, dynamicPeekSize.width, dynamicPeekSize.height, dynamicOperatorWidth, focusDualWidth, hasRestingSlots, hasBedoFeed]);

  // Keep collapsed notch updated if media starts/pauses/stops while collapsed
  useEffect(() => {
    if (
      shouldSyncCollapsedIslandMode({
        currentMode: islandModeRef.current,
        isShowingNotifToast: isShowingNotifToastRef.current,
      })
    ) {
      setIslandMode(resolvedCollapsedMode);
    }
  }, [resolvedCollapsedMode]);

  // Startup wave sound — synchronized to the exact moment the Island becomes visible
  useEffect(() => {
    let played = false;
    const playOnce = () => {
      if (played) return;
      played = true;
      requestAnimationFrame(() => {
        playRoboSound('wave', islandSettingsRef.current?.soundEffects !== false);
      });
    };
    const unsub = window.twocode?.onIslandRevealed?.(playOnce);
    // Fallback if window was already visible before listener attached
    const fallbackTimer = setTimeout(() => {
      if (!document.hidden) playOnce();
    }, 900);
    return () => {
      clearTimeout(fallbackTimer);
      unsub?.();
    };
  }, []);

  // Listen for App-Aware Context & Live Activities (Steam / Downloads)
  useEffect(() => {
    const cleanups = [];
    if (window.twocode?.onAppContext) {
      cleanups.push(window.twocode.onAppContext((ctx) => {
        if (!ctx) return;
        setAppContext(ctx);

        const cfg = islandSettingsRef.current;
        const modeFocusGuard = Boolean(modeEffectsRef.current?.focusGuardActive);
        if (!cfg?.focusGuardEnabled && !modeFocusGuard) {
          focusGuardLastAppRef.current = ctx.app || '';
          return;
        }
        if (!modeFocusGuard && cfg?.focusGuardOnlyDuringFocus && !timerRunningRef.current) return;

        const rawApp = String(ctx.app || '').trim();
        const lowerApp = rawApp.toLowerCase();
        if (!lowerApp || lowerApp === focusGuardLastAppRef.current.toLowerCase()) return;
        focusGuardLastAppRef.current = rawApp;
        if (lowerApp.includes('twocode') || lowerApp.includes('bedo')) return;

        const selectedApps = Array.isArray(cfg.focusGuardApps) ? cfg.focusGuardApps : [];
        let matchedLabel = '';
        let matchedKey = '';
        for (const site of selectedApps) {
          const sLower = String(site || '').toLowerCase();
          if (!sLower) continue;
          const hit = sLower === 'x'
            ? /(\bx\b|twitter)/i.test(rawApp)
            : lowerApp.includes(sLower);
          if (hit) {
            matchedLabel = site;
            matchedKey = sLower;
            break;
          }
        }
        if (!matchedKey && cfg.focusGuardCustom) {
          const customTerms = String(cfg.focusGuardCustom)
            .split(',')
            .map((t) => t.trim())
            .filter((t) => t.length >= 2);
          for (const term of customTerms) {
            if (lowerApp.includes(term.toLowerCase())) {
              matchedLabel = term;
              matchedKey = term.toLowerCase();
              break;
            }
          }
        }
        if (!matchedKey) return;

        const until = focusGuardCooldownRef.current[matchedKey] || 0;
        if (Date.now() < until) return;

        const waitSec = Number(cfg.focusGuardWaitSec) || 5;
        suppressHoverCollapseUntilRef.current = Date.now() + (waitSec + 4) * 1000;
        setFocusGuardPrompt({
          appLabel: matchedLabel,
          matchedKey,
          secondsLeft: waitSec,
          totalSec: waitSec,
        });
        setIslandMode('expanded');
      }));
    }
    return () => cleanups.forEach((fn) => fn && fn());
  }, []);

  const resolvedCollapsedModeRef = useRef(resolvedCollapsedMode);
  useEffect(() => {
    resolvedCollapsedModeRef.current = resolvedCollapsedMode;
  }, [resolvedCollapsedMode]);

  // [Bedo Operator]
  useOperatorSync({
    operatorStateRef,
    setOperatorState,
    langCode,
    triggerRoboReaction,
    resolvedCollapsedModeRef,
    islandModeRef,
    setIslandMode,
    setShowMenu,
    setNotificationHistoryOpen,
    setIslandOverlay,
    setBedoUserTranscript,
    setRoboReply,
    setRoboReplyProvider,
    setRoboLoading,
    setRoboMood,
    setJobsToday,
    playRoboSound,
    islandSettingsRef,
    setVoiceSteerActive,
  });
  // [/Bedo Operator]

  const hasShown20AlertRef = useRef(false);

  // Keep the battery banner's lifetime tied to its visible state so every
  // entry path (battery API or the manual preview) dismisses consistently.
  useEffect(() => {
    if (islandMode !== 'battery') return undefined;
    const durationMs = batteryAlertKind === 'charging' ? 6500 : 4800;
    batteryTimerRef.current = setTimeout(() => {
      setIslandMode((current) =>
        current === 'battery' ? resolvedCollapsedModeRef.current : current
      );
    }, durationMs);
    return () => {
      clearTimeout(batteryTimerRef.current);
      batteryTimerRef.current = null;
    };
  }, [islandMode, batteryAlertKind]);

  // Read real Windows battery percentage, charging ETA, and alert only at exactly 20%.
  useEffect(() => {
    let batteryObj = null;
    let wasCharging = null;
    let isDisposed = false;
    let etaRetryTimer = null;

    const clearEtaRetry = () => {
      if (etaRetryTimer) {
        clearTimeout(etaRetryTimer);
        etaRetryTimer = null;
      }
    };

    const getBrowserFallbackEta = (bat) => {
      if (!bat) return null;
      const pct = Math.round(bat.level * 100);
      if (bat.charging) {
        if (pct >= 100) return { status: 'full', mode: 'charging', minutes: 0, source: 'browser' };
        if (Number.isFinite(bat.chargingTime) && bat.chargingTime > 0) {
          const mins = Math.round(bat.chargingTime / 60);
          if (mins >= 1 && mins <= 720) {
            return { status: 'ok', mode: 'charging', minutes: mins, source: 'browser' };
          }
        }
        return null;
      }
      if (Number.isFinite(bat.dischargingTime) && bat.dischargingTime > 0) {
        const mins = Math.round(bat.dischargingTime / 60);
        if (mins >= 1 && mins <= 1440) {
          return { status: 'ok', mode: 'discharging', minutes: mins, source: 'browser' };
        }
      }
      return null;
    };

    const RAMP_RETRY_DELAYS_MS = [600, 1800, 3400, 5000];

    const refreshChargeEta = (bat, retryIndex = -1) => {
      clearEtaRetry();
      const expectedCharging = Boolean(bat?.charging);
      const expectedMode = expectedCharging ? 'charging' : 'discharging';
      const reqId = ++batteryEtaReqIdRef.current;
      const browserFallback = getBrowserFallbackEta(bat);
      if (browserFallback) {
        setBatteryChargeEta((prev) =>
          prev?.source === 'wmi' && prev?.mode === expectedMode ? prev : browserFallback
        );
      }

      const fetchEta = window.twocode?.getBatteryChargeEta;
      if (typeof fetchEta !== 'function') {
        if (browserFallback) setBatteryChargeEta(browserFallback);
        return;
      }

      fetchEta({ force: true })
        .then((res) => {
          if (isDisposed || reqId !== batteryEtaReqIdRef.current || Boolean(bat?.charging) !== expectedCharging) return;
          const resMatchesMode = !res?.mode || res.mode === expectedMode;
          if (res && resMatchesMode && (res.status === 'ok' || (expectedCharging && (res.status === 'full' || res.status === 'limit-reached')))) {
            setBatteryChargeEta(res);
            return;
          }
          if (retryIndex >= 0 && retryIndex < RAMP_RETRY_DELAYS_MS.length) {
            const delay = RAMP_RETRY_DELAYS_MS[retryIndex];
            etaRetryTimer = setTimeout(() => {
              etaRetryTimer = null;
              if (!isDisposed && Boolean(bat?.charging) === expectedCharging) {
                refreshChargeEta(bat, retryIndex + 1);
              }
            }, delay);
          } else {
            const fallback = getBrowserFallbackEta(bat);
            setBatteryChargeEta(fallback);
          }
        })
        .catch(() => {
          if (isDisposed || reqId !== batteryEtaReqIdRef.current || Boolean(bat?.charging) !== expectedCharging) return;
          const fallback = getBrowserFallbackEta(bat);
          if (fallback) setBatteryChargeEta(fallback);
        });
    };

    const clearActiveToastTimer = () => {
      if (notifTimerRef.current) {
        clearTimeout(notifTimerRef.current);
        notifTimerRef.current = null;
      }
      notifRemainingMsRef.current = 0;
      isShowingNotifToastRef.current = false;
    };

    const triggerBatteryAlert = (pct) => {
      suppressPowerNotifToastUntilRef.current = Date.now() + 10000;
      clearActiveToastTimer();
      peekRequestIdRef.current += 1;
      clearPeekTimers();
      setPeekHovered(false);
      setPeekCopiedActionId(null);
      setPeekData(null);
      setBatteryPercent(pct);
      setBatteryCharging(false);
      setBatteryChargeEta(null);
      setBatteryAlertKind('low');
      setIslandMode((current) => {
        if (current === 'expanded' || current === 'operator-live' || isOperatorActive(operatorStateRef.current)) return current;
        return 'battery';
      });
      playRoboSound('surprised', islandSettings.soundEffects !== false);
    };

    const triggerChargingAlert = () => {
      suppressPowerNotifToastUntilRef.current = Date.now() + 10000;
      clearActiveToastTimer();
      peekRequestIdRef.current += 1;
      clearPeekTimers();
      setPeekHovered(false);
      setPeekCopiedActionId(null);
      setPeekData(null);
      setBatteryCharging(true);
      setBatteryAlertKind('charging');
      setIslandMode((current) => (current === 'expanded' || current === 'operator-live' || isOperatorActive(operatorStateRef.current) ? current : 'battery'));
      playRoboSound('happy', islandSettings.soundEffects !== false);
    };

    const handleBatteryChange = () => {
      if (!batteryObj) return;
      const isStartup = Date.now() - appMountedAtRef.current < 5000;
      const nextPct = Math.round(batteryObj.level * 100);
      setBatteryPercent(nextPct);

      const nextCharging = Boolean(batteryObj.charging);
      if (wasCharging !== null && wasCharging !== nextCharging) {
        suppressMicHudUntilRef.current = Date.now() + 4500;
      }

      if (nextCharging) {
        setBatteryCharging(true);
        const justPluggedIn = wasCharging === false;
        if (justPluggedIn) {
          setBatteryChargeEta(null);
          triggerChargingAlert();
        }
        refreshChargeEta(batteryObj, justPluggedIn ? 0 : -1);
        wasCharging = true;
        hasShown20AlertRef.current = false;
        return;
      }
      const justUnplugged = wasCharging === true;
      if (justUnplugged) {
        setBatteryChargeEta(null);
      }
      setBatteryCharging(false);
      wasCharging = false;
      refreshChargeEta(batteryObj, justUnplugged ? 0 : -1);

      if (nextPct > 20) {
        hasShown20AlertRef.current = false;
        return;
      }

      if (nextPct === 20 && !batteryObj.charging && !hasShown20AlertRef.current && !isStartup) {
        hasShown20AlertRef.current = true;
        triggerBatteryAlert(nextPct);
      }
    };

    const handleBatteryTimeChange = () => {
      if (!batteryObj) return;
      const expectedMode = batteryObj.charging ? 'charging' : 'discharging';
      const fallback = getBrowserFallbackEta(batteryObj);
      if (fallback) {
        setBatteryChargeEta((prev) =>
          prev?.source === 'wmi' && prev?.status === 'ok' && prev?.mode === expectedMode ? prev : fallback
        );
      }
    };

    if (navigator.getBattery) {
      navigator
        .getBattery()
        .then((bat) => {
          if (isDisposed) return;
          batteryObj = bat;
          wasCharging = Boolean(bat.charging);
          previousBatteryChargingRef.current = wasCharging;
          setBatteryCharging(wasCharging);
          const pct = Math.round(bat.level * 100);
          if (pct > 0 && pct <= 100) {
            setBatteryPercent(pct);
            previousBatteryLowRef.current = pct <= 20 && !wasCharging;
          }
          refreshChargeEta(bat, -1);
          bat.addEventListener('levelchange', handleBatteryChange);
          bat.addEventListener('chargingchange', handleBatteryChange);
          bat.addEventListener('chargingtimechange', handleBatteryTimeChange);
          bat.addEventListener('dischargingtimechange', handleBatteryTimeChange);
        })
        .catch(() => { });
    }
    return () => {
      isDisposed = true;
      clearEtaRetry();
      if (batteryObj) {
        batteryObj.removeEventListener('levelchange', handleBatteryChange);
        batteryObj.removeEventListener('chargingchange', handleBatteryChange);
        batteryObj.removeEventListener('chargingtimechange', handleBatteryTimeChange);
        batteryObj.removeEventListener('dischargingtimechange', handleBatteryTimeChange);
      }
      if (batteryTimerRef.current) clearTimeout(batteryTimerRef.current);
    };
  }, []);

  // Refresh live battery ETA (charging & discharging) only while expanded (zero background cost when collapsed)
  useEffect(() => {
    if (islandMode !== 'expanded') return undefined;
    const fetchEta = window.twocode?.getBatteryChargeEta;
    if (typeof fetchEta !== 'function') return undefined;
    let cancelled = false;
    const expectedMode = batteryCharging ? 'charging' : 'discharging';

    const pull = () => {
      fetchEta({ force: true })
        .then((res) => {
          if (cancelled || !res) return;
          if (res.mode && res.mode !== expectedMode) return;
          if (res.status === 'ok' || (batteryCharging && (res.status === 'full' || res.status === 'limit-reached'))) {
            setBatteryChargeEta(res);
          }
        })
        .catch(() => {});
    };

    pull();
    const timer = setInterval(pull, 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [islandMode, batteryCharging]);

  // Synchronize clock when expanded only if minute/hour/date changed to avoid redundant re-render
  useEffect(() => {
    if (islandMode === 'expanded') {
      setNow((prev) => {
        const d = new Date();
        if (
          d.getMinutes() === prev.getMinutes() &&
          d.getHours() === prev.getHours() &&
          d.getDate() === prev.getDate()
        ) {
          return prev;
        }
        return d;
      });
    }
  }, [islandMode]);

  // Clock & Focus timer: Ticks every 1s when expanded or timer is actively counting down,
  // but `now` only updates state when the displayed minute changes (60x fewer App re-renders).
  useEffect(() => {
    const isHighFrequencyNeeded = islandMode === 'expanded' || timerRunning;
    const intervalMs = isHighFrequencyNeeded ? 1000 : 30000;
    const timer = setInterval(() => {
      setNow((prev) => {
        const d = new Date();
        if (
          d.getMinutes() === prev.getMinutes() &&
          d.getHours() === prev.getHours() &&
          d.getDate() === prev.getDate()
        ) {
          return prev;
        }
        return d;
      });
      if (timerRunning) {
        setTimerSeconds((prev) => {
          if (prev <= 1) {
            focusNaturalCompleteRef.current = true;
            setTimerRunning(false);
            return focusMinutes * 60;
          }
          return prev - 1;
        });
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [islandMode, timerRunning, focusMinutes]);

  const showIslandNotification = useCallback((notif) => {
    if (!notif || (!notif.title && !notif.body)) return;
    const liveSettings = islandSettingsRef.current || {};
    const bypass = shouldBypassNotificationFilters(notif);
    const isFocusDone = isFocusCompletionNotification(notif);
    if (
      (!bypass.bypassDoNotDisturb && liveSettings.doNotDisturb) ||
      (!bypass.bypassModeMute && modeEffectsRef.current?.muteNotifications) ||
      (!bypass.bypassWindowsNotificationsToggle && liveSettings.windowsNotifications === false)
    ) {
      return;
    }
    const isGHelperFeedback = /^(ghelper|g-helper)$/i.test(`${notif.app || ''}`) || /(?:^|[\s_-])g-?helper(?:$|[\s_-])/i.test(`${notif.appId || ''}`);
    if (
      !bypass.bypassFocusTimerSuppression &&
      timerRunningRef.current &&
      !liveSettings?.notifDuringFocus &&
      !isGHelperFeedback
    ) {
      return;
    }
    const hideNotifText = !isFocusDone && liveSettings?.notifShowText === 'Hide';
    const notifId = notif.id || `notification_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const notification = {
      id: notifId,
      app: notif.app || 'Windows',
      appId: notif.appId || '',
      accentHex: notif.accentHex || '',
      accentRgb: notif.accentRgb || '',
      accentSecondaryHex: notif.accentSecondaryHex || '',
      accentSecondaryRgb: notif.accentSecondaryRgb || '',
      logo: notif.logo || notif.appLogoUri || '',
      profileImage: notif.profileImage || notif.avatar || '',
      sender: notif.sender || '',
      notificationKind: notif.notificationKind || '',
      focusMinutes: notif.focusMinutes || 0,
      durationLabel: notif.durationLabel || '',
      callKind: notif.callKind || '',
      title: hideNotifText ? (notif.app || 'Yeni bildirim') : (notif.title || notif.app || 'Notification'),
      body: hideNotifText ? '' : (notif.body || ''),
      targetUrl: notif.targetUrl || '',
      toastLaunch: notif.toastLaunch || '',
      toastActivationType: notif.toastActivationType || '',
      isAgentActivity: Boolean(notif.isAgentActivity),
    };

    if (
      shouldSuppressPowerNotificationToast(notification, {
        islandMode: islandModeRef.current,
        suppressUntil: suppressPowerNotifToastUntilRef.current,
        batteryPercent: batteryPercentRef.current,
        batteryCharging: batteryChargingRef.current,
        hasShown20Alert: hasShown20AlertRef.current,
      })
    ) {
      return;
    }

    if (shouldPersistNotification(notification)) {
      setNotificationHistory((items) => [{ ...notification, timestamp: Date.now(), isRead: false }, ...items.filter((item) => item.id !== notifId)].slice(0, 100));
    }
    if (!notification.logo) {
      resolveCachedAppLogo(notification.app, notification.appId, notification.title).then((dataUri) => {
        if (!dataUri) return;
        setToastBanner((curr) => (curr && curr.id === notifId && !curr.logo ? { ...curr, logo: dataUri } : curr));
        setToastNotifStack((items) => patchNotificationStackLogo(items, notifId, dataUri));
        setExpandedNotifStack((items) => patchNotificationStackLogo(items, notifId, dataUri));
        setNotificationHistory((items) =>
          items.map((item) => (item.id === notifId && !item.logo ? { ...item, logo: dataUri } : item))
        );
      });
    }
    playNotifSound(liveSettings.notifSound || 'Ding', liveSettings.soundEffects !== false);
    if (isFocusDone) {
      setRoboMood('happy');
      triggerRoboReaction('focus-complete', 4, 1650);
    } else {
      setRoboMood('surprised');
      triggerRoboReaction('notification', 4, 1450);
    }
    setTimeout(() => setRoboMood('normal'), 2600);

    const stayMs = Math.max(3000, (Number(liveSettings.notifDurationSec) || 5) * 1000);
    // [Bedo Operator]
    if (islandModeRef.current === 'operator-live' || isOperatorActive(operatorStateRef.current)) {
      return;
    }
    // [/Bedo Operator]
    if (islandModeRef.current === 'expanded') {
      if (
        shouldSuppressExpandedNotifCurtain({
          notificationHistoryOpen: notificationHistoryOpenRef.current,
          showMenu: showMenuRef.current,
          showControlCenter: showControlCenterRef.current,
          showMusicServicePicker: showMusicServicePickerRef.current,
        })
      ) {
        triggerBellAbsorbPulse();
        return;
      }
      const wasEmpty = expandedNotifStackRef.current.length === 0;
      const nextExpanded = pushNotificationToStack(expandedNotifStackRef.current, notification);
      expandedNotifStackRef.current = nextExpanded;
      if (wasEmpty) {
        setExpandedNotifStayMs(stayMs);
        const emitAccent = resolveNotifBrand(notification, notification?.logoAccent);
        if (emitAccent?.rgb) {
          lastCurtainAccentRgbRef.current = emitAccent.rgb;
        }
        triggerBedoEmitPulse();
        if (isExpandedCurtainHoveredRef.current) {
          expandedNotifRemainingMsRef.current = stayMs;
        } else {
          scheduleExpandedCurtainDismiss(stayMs);
        }
      }
      setExpandedNotifStack(nextExpanded);
      return;
    }
    const wasToastEmpty = toastNotifStackRef.current.length === 0;
    const nextToastStack = pushNotificationToStack(toastNotifStackRef.current, notification);
    toastNotifStackRef.current = nextToastStack;
    if (nextToastStack[0]) {
      setToastBanner(nextToastStack[0]);
    }
    if (wasToastEmpty) {
      setToastStayMs(stayMs);
    }
    setToastNotifStack(nextToastStack);
    isShowingNotifToastRef.current = true;
    peekRequestIdRef.current += 1;
    clearPeekTimers();
    setPeekHovered(false);
    setPeekCopiedActionId(null);
    setPeekData(null);
    islandModeRef.current = 'notif-toast';
    setIslandMode((curr) => {
      const prevMode =
        curr === 'notif-toast' || curr === 'hud' || curr === 'battery'
          ? (notifPrevModeRef.current || resolvedCollapsedModeRef.current)
          : curr;
      notifPrevModeRef.current = prevMode;
      if (!wasToastEmpty && isShowingNotifToastRef.current) {
        return curr;
      }
      if (isNotifStackHoveredRef.current) {
        if (notifTimerRef.current) {
          clearTimeout(notifTimerRef.current);
          notifTimerRef.current = null;
        }
        notifRemainingMsRef.current = stayMs;
      } else {
        scheduleToastDismiss(stayMs);
      }
      return 'notif-toast';
    });
  }, [triggerRoboReaction, triggerBellAbsorbPulse, triggerBedoEmitPulse, scheduleToastDismiss, scheduleExpandedCurtainDismiss]);
  showIslandNotificationRef.current = showIslandNotification;

  // Connect to Electron IPC bridges
  useEffect(() => {
    if (!window.twocode) return;

    const syncSystemMicMuted = () => {
      window.twocode?.getSystemMicMuted?.().then((mutedState) => {
        if (typeof mutedState === 'boolean') setSystemMicMuted(mutedState);
      }).catch(() => {});
    };
    syncSystemMicMuted();
    window.addEventListener('focus', syncSystemMicMuted);

    window.twocode.getSettings?.().then((saved) => {
      if (saved && typeof saved === 'object') {
        setShortcuts(Array.isArray(saved.apps) ? saved.apps : []);
        setIslandSettings((prev) => ({ ...prev, ...saved }));
        if (saved.language) {
          try { localStorage.setItem('twocode_lang', normalizeLanguage(saved.language)); } catch {}
        }
        if (saved.replayIslandTour) {
          lastReplayTourNonceRef.current = Number(saved.replayIslandTour) || 0;
        }
        if (saved.onboardingCompleted === false) {
          // Keep the Dynamic Island calmly tucked in its compact pill while the
          // dedicated Setup Assistant in the Settings window is active, preventing
          // overlapping always-on-top welcome UIs.
          wasOnboardingIncompleteRef.current = true;
          setShowIslandWelcome(false);
          setTourActive(false);
        } else if (saved.onboardingCompleted === true && saved.islandTourCompleted === false) {
          setTimeout(() => startIslandTour(), 550);
        } else {
          window.twocode.getAppVersion?.().then((ver) => {
            const cleanVer = String(ver || '');
            if (cleanVer) setAppVersion(cleanVer);
            const rel = resolveActiveRelease(cleanVer);
            if (
              rel &&
              !saved.doNotDisturb &&
              announcedReleaseRef.current !== rel.version &&
              hasUnseenRelease({
                currentVersion: cleanVer,
                lastSeenReleaseVersion: saved.lastSeenReleaseVersion,
                onboardingCompleted: saved.onboardingCompleted,
              })
            ) {
              announcedReleaseRef.current = rel.version;
              const isTr = normalizeLanguage(saved.language) === 'tr';
              setTimeout(() => {
                showIslandNotification({
                  id: `release_whats_new_${rel.version}`,
                  app: 'Bedo',
                  notificationKind: 'release-whats-new',
                  accentHex: '#D4D4D8',
                  title: `Bedo ${rel.version}`,
                  body: isTr ? 'Yenilikleri gör' : 'See what’s new',
                });
              }, 1100);
            }
          }).catch(() => {});
        }
      }
    });

    window.twocode.getAppVersion?.().then((ver) => {
      if (ver) setAppVersion(String(ver));
    }).catch(() => {});

    const unsubMemoryPurge = window.twocode.onMemoryPurgeCache?.(() => {
      try { window.twocode?.clearRendererCache?.(); } catch {}
    });

    const unsubSettings = window.twocode.onSettingsUpdated?.((updated) => {
      if (updated && typeof updated === 'object') {
        if (Array.isArray(updated.apps)) {
          setShortcuts(updated.apps);
        }
        setIslandSettings((prev) => ({ ...prev, ...updated }));
        if (updated.language) {
          try { localStorage.setItem('twocode_lang', normalizeLanguage(updated.language)); } catch {}
        }
        if (updated.onboardingCompleted === false) {
          wasOnboardingIncompleteRef.current = true;
          setShowIslandWelcome(false);
          setTourActive(false);
        }
        if (
          updated.replayIslandTour &&
          Number(updated.replayIslandTour) !== lastReplayTourNonceRef.current &&
          updated.onboardingCompleted !== false
        ) {
          lastReplayTourNonceRef.current = Number(updated.replayIslandTour);
          startIslandTour();
        }
        if (updated.onboardingCompleted === true) {
          setShowIslandWelcome(false);
          suppressHoverCollapseUntilRef.current = 0;
          if (wasOnboardingIncompleteRef.current) {
            wasOnboardingIncompleteRef.current = false;
            clearTimeout(previewEmotionTimerRef.current);
            setPreviewEmotion('happy');
            setRoboMood('happy');
            playRoboSound('happy', islandSettingsRef.current?.soundEffects !== false);
            previewEmotionTimerRef.current = setTimeout(() => {
              setPreviewEmotion('');
              setRoboMood('normal');
            }, 3200);
            if (updated.islandTourCompleted !== true) {
              setTimeout(() => startIslandTour(), 650);
            }
          }
        }
      }
    });

    window.twocode.getPythonBootstrapStatus?.().then((st) => {
      if (st && typeof st === 'object') setPythonBootstrapStatus(st);
    }).catch(() => {});
    const unsubPythonBootstrap = window.twocode.onPythonBootstrapStatus?.((st) => {
      if (st && typeof st === 'object') setPythonBootstrapStatus(st);
    });

    const unsubUpdate = window.twocode.onUpdateStatus?.((status) => {
      if (!status || typeof status !== 'object') return;
      setUpdateState((prev) => ({ ...prev, ...status }));
      if (status.state === 'downloaded' && status.version) {
        setUpdateBanner({ version: status.version });
      }
      if (status.state === 'up-to-date') {
        setTimeout(() => {
          setUpdateState((prev) => (prev.state === 'up-to-date' ? { ...prev, state: 'idle' } : prev));
        }, 3500);
      }
    });

    const unsubEmotion = window.twocode.onIslandEmotion?.((emotion) => {
      if (emotion) {
        clearTimeout(previewEmotionTimerRef.current);
        setPreviewEmotion(emotion);
        setRoboMood(emotion);
        playRoboSound(emotion, islandSettingsRef.current?.soundEffects !== false);
        previewEmotionTimerRef.current = setTimeout(() => {
          setPreviewEmotion('');
          setRoboMood('normal');
        }, 3200);
      }
    });

    const unsubShortcutAction = window.twocode.onIslandShortcutAction?.((payload) => {
      if (!payload || typeof payload !== 'object') return;
      setShowMenu(false);
      setNotificationHistoryOpen(false);
      setIslandOverlay(null);
      if (payload.action === 'bedo') {
        pauseMediaForBedo();
        setSelectedAiProvider('Bedo');
        setActiveTab('robo');
        setIslandMode('expanded');
        window.twocode?.bedoSetPaused?.(false);
      } else if (payload.action === 'tab' && payload.tab) {
        setActiveTab(payload.tab);
        setIslandMode('expanded');
      }
    });

    const unsubBuddy = window.twocode.onBedoBuddyCaptured?.((payload) => {
      if (!payload?.imageDataUrl) return;
      setShowMenu(false);
      setNotificationHistoryOpen(false);
      setIslandOverlay(null);
      setSelectedAiProvider('Bedo');
      setActiveTab('robo');
      setIslandMode('expanded');
      setPendingBuddyImage(payload.imageDataUrl);
      playRoboSound('tap', islandSettingsRef.current?.soundEffects !== false);
    });

    window.twocode.getAiHistory?.().then((hist) => {
      if (hist) {
        setCodexHistory(Array.isArray(hist.codexJobs) ? hist.codexJobs : []);
        setClaudeHistory(Array.isArray(hist.claudeJobs) ? hist.claudeJobs : []);
        setGeminiHistory(Array.isArray(hist.geminiJobs) ? hist.geminiJobs : []);
        setAntigravityHistory(Array.isArray(hist.antigravityJobs) ? hist.antigravityJobs : []);
        if (typeof hist.jobsToday === 'number') {
          setJobsToday(hist.jobsToday);
        }
      }
    });

    window.twocode.getAgentIntegrationStatus?.().then((status) => {
      if (status) setAgentIntegration(status);
    });

    const unsubAiHist = window.twocode.onAiHistoryUpdate?.((hist) => {
      if (!hist) return;
      setCodexHistory(Array.isArray(hist.codexJobs) ? hist.codexJobs : []);
      setClaudeHistory(Array.isArray(hist.claudeJobs) ? hist.claudeJobs : []);
      setGeminiHistory(Array.isArray(hist.geminiJobs) ? hist.geminiJobs : []);
      setAntigravityHistory(Array.isArray(hist.antigravityJobs) ? hist.antigravityJobs : []);
      if (typeof hist.jobsToday === 'number') {
        setJobsToday(hist.jobsToday);
      }
    });

    // Mail is paused; keep its Google data wiring here for a later reactivation.
    // window.twocode.getGoogleData?.().then((g) => {
    //   if (g) {
    //     setGoogleData(g);
    //     if (g.mailCounts) setMailCounts({ ...g.mailCounts });
    //   }
    // });
    // const unsubGoogle = window.twocode.onGoogleDataUpdate?.((g) => {
    //   if (!g) return;
    //   setGoogleData(g);
    //   if (g.mailCounts) setMailCounts({ ...g.mailCounts });
    // });

    window.twocode.getAgendaEvents?.().then((events) => {
      if (Array.isArray(events)) setAgendaItems(events);
    });
    const unsubAgenda = window.twocode.onAgendaEventsUpdate?.((events) => {
      if (Array.isArray(events)) setAgendaItems(events);
    });

    window.twocode.getMediaStatus?.().then((m) => {
      if (m) setLiveMedia(m);
    });

    window.twocode.getVolume?.().then((audio) => {
      if (!audio || !audio.ok || isVolumeDraggingRef.current) return;
      if (hudLocalAdjustRef.current.type === 'volume' && Date.now() < hudLocalAdjustRef.current.until) return;
      if (typeof audio.value === 'number' && audio.value >= 0) {
        const clamped = clampVolumePercent(audio.value);
        setVolumePercent(clamped);
        if (clamped > 0) lastNonZeroVolumeRef.current = clamped;
      }
      if (typeof audio.muted === 'boolean') setIsMuted(audio.muted);
    }).catch(() => {});

    const unsubHover = window.twocode.onNotchHoverChange?.((hovering) => {
      if (gameModeActive) return;
      if (isShowingNotifToastRef.current) return;
      // [Bedo Operator]
      if (islandModeRef.current === 'operator-live' || isOperatorActive(operatorStateRef.current)) return;
      // [/Bedo Operator]
      if (islandModeRef.current === 'bedo-live') return;
      if (islandModeRef.current === 'peek') return;
      if (islandModeRef.current === 'hud' && isWheelAdjustableHudType(hudOverlayRef.current?.type)) return;
      const collapseNow = () => {
        setShowMenu(false);
        setNotificationHistoryOpen(false);
        setShowMusicServicePicker(false);
        setIsDraggingRuler(false);
        isVolumeDraggingRef.current = false;
        if (!pendingApproval) {
          setIslandMode(resolvedCollapsedModeRef.current);
        }
      };

      if (hovering) {
        isNotchHoveredRef.current = true;
        if (deferredCollapseTimerRef.current) {
          clearTimeout(deferredCollapseTimerRef.current);
          deferredCollapseTimerRef.current = null;
        }
        if (Date.now() < suppressHoverExpandUntilRef.current) return;
        if (!isMiniProgressBar) {
          setIslandMode('expanded');
        }
      } else {
        isNotchHoveredRef.current = false;
        const decision = evaluateHoverCollapse({
          isHovered: false,
          pendingApproval: Boolean(pendingApproval),
          suppressUntilMs: suppressHoverCollapseUntilRef.current,
        });
        if (decision.action === 'defer') {
          if (deferredCollapseTimerRef.current) clearTimeout(deferredCollapseTimerRef.current);
          deferredCollapseTimerRef.current = setTimeout(() => {
            deferredCollapseTimerRef.current = null;
            const later = evaluateHoverCollapse({
              isHovered: isNotchHoveredRef.current,
              pendingApproval: Boolean(pendingApproval),
              suppressUntilMs: suppressHoverCollapseUntilRef.current,
            });
            if (later.action === 'collapse') {
              collapseNow();
            }
          }, decision.deferMs);
          return;
        }
        if (decision.action === 'collapse') {
          collapseNow();
        }
      }
    });

    const unsubYield = window.twocode.onIslandYieldChange?.((yielding) => {
      setIsPointerYielding(Boolean(yielding));
    });

    const unsubTucked = window.twocode.onIslandTuckedChange?.((tucked) => {
      const nextTucked = Boolean(tucked);
      if (untuckAnimTimerRef.current) {
        clearTimeout(untuckAnimTimerRef.current);
        untuckAnimTimerRef.current = null;
      }
      setIsIslandTucked((prevTucked) => {
        if (prevTucked && !nextTucked) {
          setIsIslandUntucking(true);
          untuckAnimTimerRef.current = setTimeout(() => {
            untuckAnimTimerRef.current = null;
            setIsIslandUntucking(false);
          }, 480);
        } else if (nextTucked) {
          setIsIslandUntucking(false);
        }
        return nextTucked;
      });
    });

    const handleWindowDragOver = (e) => {
      if (e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes('Files')) {
        e.preventDefault();
        setIslandMode('expanded');
        setActiveTab('drop');
      }
    };
    const handleWindowDrop = (e) => {
      if (e.dataTransfer?.files?.length) {
        e.preventDefault();
      }
    };
    window.addEventListener('dragover', handleWindowDragOver);
    window.addEventListener('drop', handleWindowDrop);

    const handleGameModeChange = (active) => {
      const nextActive = Boolean(active);
      setGameModeActive(nextActive);
      if (nextActive) {
        peekRequestIdRef.current += 1;
        clearPeekTimers();
        setPeekHovered(false);
        setPeekCopiedActionId(null);
        setPeekData(null);
        setIslandMode('idle');
        setShowMenu(false);
        setNotificationHistoryOpen(false);
        setShowMusicServicePicker(false);
      } else {
        setIslandMode((curr) =>
          curr === 'expanded' || curr === 'operator-live' || curr === 'notif-toast' || curr === 'hud' || curr === 'battery'
            ? curr
            : resolvedCollapsedModeRef.current
        );
      }
    };
    const unsubGameMode = window.twocode.onGameModeChange?.(handleGameModeChange);
    window.twocode.isGameModeActive?.().then((active) => {
      setGameModeActive(Boolean(active));
      if (active) handleGameModeChange(true);
    }).catch(() => { });

    const unsubMedia = window.twocode.onMediaUpdate((data) => {
      const nextMedia = data || { hasSession: false, isPlaying: false };
      const previousMedia = previousMediaRef.current;
      if (previousMedia) {
        if (nextMedia.isPlaying && !previousMedia.isPlaying) {
          triggerRoboReaction('media-start', 2);
        } else if (!nextMedia.isPlaying && previousMedia.isPlaying) {
          triggerRoboReaction('media-pause', 2);
        } else if (
          nextMedia.isPlaying && previousMedia.isPlaying &&
          nextMedia.title && nextMedia.title !== previousMedia.title
        ) {
          triggerRoboReaction('media-change', 2);
        }
      }
      if (data && data.hasSession) {
        setShowMusicServicePicker(false);
      }
      setLiveMedia((prev) => {
        const { mergedMedia, nextPending } = reconcileIncomingMediaState(
          prev,
          nextMedia,
          pendingMediaActionRef.current
        );
        pendingMediaActionRef.current = nextPending;
        previousMediaRef.current = mergedMedia;
        return mergedMedia;
      });
    });

    const unsubClip = window.twocode.onClipboardUpdate((list) => {
      if (Array.isArray(list)) {
        previousClipboardIdRef.current = list[0]?.id ?? null;
        setClips(list);
      }
    });

    const unsubAgent = window.twocode.onAgentEvent((ev) => {
      const newEntry = {
        id: ev.id || `agent_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        agent: ev.agent || selectedAiProvider,
        title: ev.title || ev.detail || ev.command || 'Agent activity',
        detail: ev.detail || '',
        command: ev.command || '',
        file: ev.file || '',
        timestamp: ev.timestamp || Date.now(),
        time: new Date(ev.timestamp || Date.now()).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
        type: ev.type || 'active',
      };
      setActiveHookTask(ev.type === 'thinking' || ev.type === 'working' || ev.type === 'approval' ? newEntry : null);
      setAgentActivity((items) => [newEntry, ...items.filter((item) => item.id !== newEntry.id)].slice(0, 20));

      const agentId = (ev.agent || '').toLowerCase();
      if (ev.type === 'done' && agentId.includes('claude')) setClaudeHistory((prev) => [newEntry, ...prev].slice(0, 15));
      else if (ev.type === 'done' && agentId.includes('antigravity')) setAntigravityHistory((prev) => [newEntry, ...prev].slice(0, 15));
      else if (ev.type === 'done' && agentId.includes('gemini')) setGeminiHistory((prev) => [newEntry, ...prev].slice(0, 15));
      else if (ev.type === 'done') setCodexHistory((prev) => [newEntry, ...prev].slice(0, 15));

      if (ev.type === 'approval') {
        setPendingApproval(ev);
        setRoboMood('curious');
        triggerRoboReaction('agent-approval', 3, 1500);
        setIslandMode('expanded');
        setActiveTab('code');
        playRoboSound('curious', true);
      } else {
        if (ev.type === 'done') setJobsToday((j) => j + 1);
      }
      if (ev.type === 'done') {
        setRoboMood('happy');
        triggerRoboReaction('success', 3, 1450);
      }
    });

    const unsubHud = window.twocode.onSystemHud?.((hud) => {
      if (!hud) return;
      if (hud.type === 'mic-mute') {
        if (typeof hud.muted === 'boolean') setSystemMicMuted(hud.muted);
        return;
      }
      if (hud.isInit || hud.type === 'init-audio') {
        if (
          !isVolumeDraggingRef.current &&
          !(hudLocalAdjustRef.current.type === 'volume' && Date.now() < hudLocalAdjustRef.current.until)
        ) {
          if (typeof hud.value === 'number' && hud.value >= 0) {
            const clamped = clampVolumePercent(hud.value);
            setVolumePercent(clamped);
            if (clamped > 0) lastNonZeroVolumeRef.current = clamped;
          }
          if (typeof hud.muted === 'boolean') setIsMuted(hud.muted);
        }
        return;
      }
      if (hud.type === 'volume') {
        if (
          !isVolumeDraggingRef.current &&
          !(hudLocalAdjustRef.current.type === 'volume' && Date.now() < hudLocalAdjustRef.current.until)
        ) {
          if (typeof hud.value === 'number') {
            const clamped = clampVolumePercent(hud.value);
            setVolumePercent(clamped);
            if (clamped > 0) lastNonZeroVolumeRef.current = clamped;
          }
          if (typeof hud.muted === 'boolean') setIsMuted(hud.muted);
        }
      }
      if (hud.type === 'ghelper') {
        if (hud.ghelper?.category === 'fnlock') {
          return;
        }
        if (hud.ghelper?.category === 'mic') {
          window.twocode?.getSystemMicMuted?.().then((realMuted) => {
            if (typeof realMuted === 'boolean') setSystemMicMuted(realMuted);
          }).catch(() => {});
          if (Date.now() < suppressMicHudUntilRef.current) {
            return;
          }
        }
        if (hud.ghelper?.category === 'mode' && typeof hud.ghelper.modeIndex === 'number') {
          setGhelperStatus((prev) => ({
            ...prev,
            performanceMode: hud.ghelper.modeIndex,
            performanceName: hud.ghelper.valueText || prev.performanceName,
          }));
        }
        if (Date.now() < suppressGHelperHudUntilRef.current) {
          return;
        }
      }
      if (
        (hud.type === 'volume' || hud.type === 'brightness') &&
        hud.type === hudLocalAdjustRef.current.type &&
        Date.now() < hudLocalAdjustRef.current.until
      ) {
        return;
      }
      const isPhoneUpload = hud.type === 'phone-upload';
      const hudDuration = isPhoneUpload ? (hud.phase === 'receiving' ? 8000 : 3600) : 2100;
      const keepPaused = isHudHoveredRef.current && isWheelAdjustableHudType(hud.type);
      setHudOverlay({
        type: isPhoneUpload
          ? 'phone-upload'
          : hud.type === 'brightness'
            ? 'brightness'
            : hud.type === 'ghelper'
              ? 'ghelper'
              : 'volume',
        value: typeof hud.value === 'number' ? hud.value : 0,
        muted: Boolean(hud.muted),
        ghelper: hud.ghelper || null,
        phase: hud.phase || 'done',
        file: hud.file || null,
        seq: Date.now(),
      });
      setIsSystemHudVisible(true);
      if (hudVisibleTimerRef.current) {
        clearTimeout(hudVisibleTimerRef.current);
        hudVisibleTimerRef.current = null;
      }
      if (!keepPaused) {
        hudVisibleTimerRef.current = setTimeout(() => setIsSystemHudVisible(false), hudDuration);
      }
      setIslandMode((curr) => {
        if (curr === 'expanded') return curr;
        // [Bedo Operator]
        if (curr === 'operator-live' || isOperatorActive(operatorStateRef.current)) return curr;
        // [/Bedo Operator]
        if (curr === 'battery' && hud.type === 'ghelper') return curr;
        if (curr === 'peek') {
          peekRequestIdRef.current += 1;
          clearPeekTimers();
          setPeekHovered(false);
          setPeekCopiedActionId(null);
          setPeekData(null);
        }
        if (hudTimerRef.current) {
          clearTimeout(hudTimerRef.current);
          hudTimerRef.current = null;
        }
        if (!keepPaused) {
          hudTimerRef.current = setTimeout(() => {
            setIslandMode((c) => (c === 'hud' ? resolvedCollapsedModeRef.current : c));
          }, hudDuration);
        }
        return 'hud';
      });
    });

    const unsubWinNotif = window.twocode.onWindowsNotification?.((notif) => {
      showIslandNotificationRef.current?.(notif);
    });

    const unsubWinNotifMeta = window.twocode.onWindowsNotificationMetaUpdate?.((patch) => {
      const targetId = String(patch?.id || '').trim();
      if (!targetId) return;
      const applyPatch = (entry) => {
        if (!entry || String(entry.id || '') !== targetId) return entry;
        return {
          ...entry,
          targetUrl: entry.targetUrl || patch.targetUrl || '',
          toastLaunch: entry.toastLaunch || patch.toastLaunch || '',
          toastActivationType: entry.toastActivationType || patch.toastActivationType || '',
        };
      };
      setToastBanner((curr) => applyPatch(curr));
      setToastNotifStack((items) => items.map(applyPatch));
      setExpandedNotifStack((items) => items.map(applyPatch));
      setNotificationHistory((items) => items.map(applyPatch));
    });

    return () => {
      if (deferredCollapseTimerRef.current) clearTimeout(deferredCollapseTimerRef.current);
      if (unsubSettings) unsubSettings();
      if (unsubMemoryPurge) unsubMemoryPurge();
      if (unsubEmotion) unsubEmotion();
      if (unsubShortcutAction) unsubShortcutAction();
      if (unsubBuddy) unsubBuddy();
      if (unsubAiHist) unsubAiHist();
      if (unsubHover) unsubHover();
      if (unsubYield) unsubYield();
      if (unsubTucked) unsubTucked();
      if (untuckAnimTimerRef.current) {
        clearTimeout(untuckAnimTimerRef.current);
        untuckAnimTimerRef.current = null;
      }
      if (unsubGameMode) unsubGameMode();
      if (unsubMedia) unsubMedia();
      if (unsubClip) unsubClip();
      window.removeEventListener('focus', syncSystemMicMuted);
      window.removeEventListener('dragover', handleWindowDragOver);
      window.removeEventListener('drop', handleWindowDrop);
      if (unsubAgent) unsubAgent();
      if (unsubHud) unsubHud();
      if (unsubWinNotif) unsubWinNotif();
      if (unsubWinNotifMeta) unsubWinNotifMeta();
      // if (unsubGoogle) unsubGoogle(); // Mail is paused.
      if (unsubAgenda) unsubAgenda();
    };
  }, [
    selectedAiProvider,
    triggerRoboReaction,
    pendingApproval,
    resolvedCollapsedMode,
    gameModeActive,
    isMiniProgressBar,
    islandSettings.notifSound,
    islandSettings.soundEffects,
    islandSettings.doNotDisturb,
    islandSettings.windowsNotifications,
    islandSettings.notifDurationSec,
    activeMode,
    modeEffects.muteNotifications,
  ]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (notificationHistoryOpen) setNotificationHistoryOpen(false);
        if (showMenu) {
          setShowMenu(false);
          setQuitConfirming(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    const handleOutsidePointer = (event) => {
      if (!notificationHistoryOpen) return;
      if (notificationHistoryPanelRef.current?.contains(event.target)) return;
      if (notificationHistoryTriggerRef.current?.contains(event.target)) return;
      setNotificationHistoryOpen(false);
    };
    document.addEventListener('pointerdown', handleOutsidePointer, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handleOutsidePointer, true);
    };
  }, [showMenu, notificationHistoryOpen]);

  // Format helpers
  const formatTimeHHMM = (d) => {
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  };

  const formatClockDisplay = (d) => {
    const hour = d.getHours();
    const use24Hour =
      islandSettings.clockFormat === '24-hour · 18:30'
        ? true
        : islandSettings.clockFormat === '12-hour · 6:30 PM'
        ? false
        : clock24Hour;
    const displayHour = use24Hour ? hour : hour % 12 || 12;
    const time = `${String(displayHour).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return { time, suffix: use24Hour ? '' : hour < 12 ? 'AM' : 'PM' };
  };

  const renderRestingSlot = (slotKey) => {
    if (!slotKey || slotKey === 'Nothing') return null;
    if (slotKey === 'Time') {
      const { time, suffix } = formatClockDisplay(now);
      return (
        <span className="idle-slot-badge is-time">
          {time}{suffix ? ` ${suffix}` : ''}
        </span>
      );
    }
    if (slotKey === 'Battery') {
      return (
        <span
          className={`idle-slot-badge is-battery ${batteryPercent <= 20 && !batteryCharging ? 'is-low' : ''} ${batteryCharging ? 'is-charging' : ''}`}
          title={batteryCharging ? batteryChargingSubtext : undefined}
        >
          {batteryCharging ? '⚡' : ''}{batteryPercent}%
        </span>
      );
    }
    if (slotKey === 'Wi-Fi') {
      return (
        <span className={`idle-slot-badge is-icon ${networkInfo.wifiConnected ? 'is-on' : 'is-off'}`} title={networkInfo.wifi || 'Wi-Fi'}>
          <Wifi size={11} strokeWidth={2.4} />
        </span>
      );
    }
    if (slotKey === 'Bluetooth') {
      return (
        <span className={`idle-slot-badge is-icon ${networkInfo.bluetoothState === 'On' ? 'is-on' : 'is-off'}`} title="Bluetooth">
          <Bluetooth size={11} strokeWidth={2.4} />
        </span>
      );
    }
    return null;
  };

  const renderDateTop = (d, compact = false) => {
    const wd = d.toLocaleDateString(locale, { weekday: 'short' }).replace('.', '').toUpperCase();
    const mo = d.toLocaleDateString(locale, { month: 'short' }).replace('.', '').toUpperCase();
    return (
      <span className={`topbar-date ${compact ? 'is-compact' : ''}`}>
        <span className="topbar-date-weekday">{wd}</span>
        <span className="topbar-date-day clock-number-text">{d.getDate()}</span>
        <span className="topbar-date-month">{mo}</span>
      </span>
    );
  };

  const formatHMS = (totalSec) => {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const formatTimerBig = (sec) => {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  };

  const doneAtTimeStr = useMemo(() => {
    const target = new Date(now.getTime() + timerSeconds * 1000);
    return formatTimeHHMM(target);
  }, [now, timerSeconds]);

  const batteryChargingSubtext = useMemo(() => {
    const target = Number.isFinite(Number(batteryChargeEta?.targetPercent))
      ? Math.round(Number(batteryChargeEta.targetPercent))
      : 100;
    if (batteryPercent >= 100 || batteryChargeEta?.status === 'full') {
      return t('battery.fullyCharged');
    }
    if (batteryChargeEta?.status === 'limit-reached' || (target < 100 && batteryPercent >= target)) {
      return t('battery.limitReached', { target });
    }
    const mins = batteryChargeEta?.status === 'ok' ? Number(batteryChargeEta.minutes) : NaN;
    if (Number.isFinite(mins) && mins >= 1) {
      if (mins < 60) {
        return t('battery.etaMinutes', { minutes: mins, target });
      }
      const hours = Math.floor(mins / 60);
      const remMins = mins % 60;
      if (remMins === 0) {
        return t('battery.etaHours', { hours, target });
      }
      return t('battery.etaHoursMinutes', { hours, minutes: remMins, target });
    }
    return t('battery.powerConnected');
  }, [batteryPercent, batteryChargeEta, t]);

  const batteryChargingCompactEta = useMemo(() => {
    if (batteryPercent >= 100 || batteryChargeEta?.status === 'full') return null;
    const target = Number.isFinite(Number(batteryChargeEta?.targetPercent))
      ? Math.round(Number(batteryChargeEta.targetPercent))
      : 100;
    if (batteryChargeEta?.status === 'limit-reached' || (target < 100 && batteryPercent >= target)) {
      return null;
    }
    const mins = batteryChargeEta?.status === 'ok' ? Number(batteryChargeEta.minutes) : NaN;
    if (!Number.isFinite(mins) || mins < 1) return null;
    if (mins < 60) return t('battery.shortMinutes', { minutes: mins });
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (remMins === 0) return t('battery.shortHours', { hours });
    return t('battery.shortHoursMinutes', { hours, minutes: remMins });
  }, [batteryPercent, batteryChargeEta, t]);

  const batteryChargingPopoverEta = useMemo(() => {
    const target = Number.isFinite(Number(batteryChargeEta?.targetPercent))
      ? Math.round(Number(batteryChargeEta.targetPercent))
      : 100;
    if (batteryPercent >= 100 || batteryChargeEta?.status === 'full') {
      return t('battery.fullyCharged');
    }
    if (batteryChargeEta?.status === 'limit-reached' || (target < 100 && batteryPercent >= target)) {
      return t('battery.limitReached', { target });
    }
    const mins = batteryChargeEta?.status === 'ok' ? Number(batteryChargeEta.minutes) : NaN;
    if (Number.isFinite(mins) && mins >= 1) {
      if (mins < 60) return t('battery.etaToTargetMinutes', { minutes: mins, target });
      const hours = Math.floor(mins / 60);
      const remMins = mins % 60;
      if (remMins === 0) return t('battery.etaToTargetHours', { hours, target });
      return t('battery.etaToTargetHoursMinutes', { hours, minutes: remMins, target });
    }
    return t('battery.powerConnected');
  }, [batteryPercent, batteryChargeEta, t]);

  const batteryDischargingCompactEta = useMemo(() => {
    if (batteryCharging) return null;
    if (batteryChargeEta?.mode && batteryChargeEta.mode !== 'discharging') return null;
    const mins = batteryChargeEta?.status === 'ok' ? Number(batteryChargeEta.minutes) : NaN;
    if (!Number.isFinite(mins) || mins < 1) return null;
    if (mins < 60) return t('battery.shortMinutes', { minutes: mins });
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (remMins === 0) return t('battery.shortHours', { hours });
    return t('battery.shortHoursMinutes', { hours, minutes: remMins });
  }, [batteryCharging, batteryChargeEta, t]);

  const batteryDischargingPopoverEta = useMemo(() => {
    if (batteryCharging) return null;
    if (batteryChargeEta?.mode && batteryChargeEta.mode !== 'discharging') {
      return t('battery.onBattery');
    }
    const mins = batteryChargeEta?.status === 'ok' ? Number(batteryChargeEta.minutes) : NaN;
    if (Number.isFinite(mins) && mins >= 1) {
      if (mins < 60) return t('battery.remainingMinutes', { minutes: mins });
      const hours = Math.floor(mins / 60);
      const remMins = mins % 60;
      if (remMins === 0) return t('battery.remainingHours', { hours });
      return t('battery.remainingHoursMinutes', { hours, minutes: remMins });
    }
    return t('battery.onBattery');
  }, [batteryCharging, batteryChargeEta, t]);

  const showBatteryPopup = () => {
    suppressPowerNotifToastUntilRef.current = Date.now() + 10000;
    if (notifTimerRef.current) {
      clearTimeout(notifTimerRef.current);
      notifTimerRef.current = null;
    }
    if (notifHoverLeaveTimerRef.current) {
      clearTimeout(notifHoverLeaveTimerRef.current);
      notifHoverLeaveTimerRef.current = null;
    }
    notifRemainingMsRef.current = 0;
    isShowingNotifToastRef.current = false;
    setIsNotifStackHovered(false);
    setToastNotifStack([]);
    setBatteryAlertKind('low');
    setIslandMode('battery');
    playRoboSound('surprised', islandSettings.soundEffects !== false);
  };

  // Direct context-aware right-click gesture (no popup menu):
  // - Temporary alerts/HUDs -> instant dismiss
  // - Active media or focus timer -> toggle thin mini-progress bar
  // - Otherwise -> auto-hide tuck off top edge (wakes on y<=1px dwell, Ctrl+Alt+H, or tray click)
  const handleNotchContextMenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    playRoboSound('tap', islandSettings.soundEffects !== false);

    const hasActiveMediaOrLive = Boolean(
      (currentMedia.hasSession && currentMedia.isPlaying) || timerRunning
    );
    const intent = resolveRightClickIntent({
      islandMode,
      isMiniProgressBar,
      hasActiveMediaOrLive,
    });

    if (intent === 'dismiss') {
      if (notifTimerRef.current) {
        clearTimeout(notifTimerRef.current);
        notifTimerRef.current = null;
      }
      if (hudTimerRef.current) {
        clearTimeout(hudTimerRef.current);
        hudTimerRef.current = null;
      }
      if (hudVisibleTimerRef.current) {
        clearTimeout(hudVisibleTimerRef.current);
        hudVisibleTimerRef.current = null;
      }
      if (batteryTimerRef.current) {
        clearTimeout(batteryTimerRef.current);
        batteryTimerRef.current = null;
      }
      peekRequestIdRef.current += 1;
      clearPeekTimers();
      setPeekHovered(false);
      setPeekCopiedActionId(null);
      setPeekData(null);
      notifRemainingMsRef.current = 0;
      isShowingNotifToastRef.current = false;
      setIsNotifStackHovered(false);
      setToastNotifStack([]);
      setIslandMode(resolvedCollapsedModeRef.current);
      return;
    }

    if (intent === 'restore-from-mini') {
      setIsMiniProgressBar(false);
      setIslandMode(currentMedia.hasSession && currentMedia.isPlaying ? 'music-bar' : resolvedCollapsedModeRef.current);
      return;
    }

    if (intent === 'mini-progress') {
      setIsMiniProgressBar(true);
      setShowMenu(false);
      setIslandMode('mini-progress');
      return;
    }

    setShowMenu(false);
    setNotificationHistoryOpen(false);
    setShowMusicServicePicker(false);
    window.twocode?.hideIsland?.();
  };

  const dispatchMediaControl = useCallback((action, value = null) => {
    setLiveMedia((prev) => {
      const { nextMedia, pending } = applyOptimisticMediaAction(prev, action, value);
      if (pending) {
        pendingMediaActionRef.current = pending;
      }
      previousMediaRef.current = nextMedia;
      return nextMedia;
    });
    if (value !== null && value !== undefined) {
      window.twocode?.mediaControl?.(action, value);
    } else {
      window.twocode?.mediaControl?.(action);
    }
  }, []);

  // Media transport controls
  const handlePlayPause = (e) => {
    if (e) e.stopPropagation();
    playRoboSound('tap', islandSettings.soundEffects !== false);
    if (!currentMedia.hasSession) {
      setShowMusicServicePicker((prev) => !prev);
      return;
    }
    dispatchMediaControl('playpause');
  };

  const handleLaunchMusicService = (e, service) => {
    if (e) e.stopPropagation();
    playRoboSound('tap', islandSettings.soundEffects !== false);
    setShowMusicServicePicker(false);
    window.twocode?.launchMusicService?.(service);
  };

  const handleOpenMediaSource = async (e) => {
    if (e) e.stopPropagation();
    if (!currentMedia.hasSession) return;
    playRoboSound('tap', islandSettings.soundEffects !== false);
    const result = await window.twocode?.focusMediaSource?.({
      sourceApp: currentMedia.sourceApp || '',
      title: currentMedia.title || '',
      artist: currentMedia.artist || '',
      isPlaying: Boolean(currentMedia.isPlaying),
    });
    if (islandMode === 'expanded' && !result?.alreadyActive) {
      setShowMenu(false);
      setNotificationHistoryOpen(false);
      setIslandMode(resolvedCollapsedMode);
    }
  };

  const handleNext = (e) => {
    if (e) e.stopPropagation();
    if (!currentMedia.hasSession) return;
    suppressHoverCollapseUntilRef.current = Date.now() + 1500;
    setLastTrackSkipDir('next');
    playRoboSound('tap', islandSettings.soundEffects !== false);
    dispatchMediaControl('next');
  };

  const handlePrev = (e) => {
    if (e) e.stopPropagation();
    if (!currentMedia.hasSession) return;
    suppressHoverCollapseUntilRef.current = Date.now() + 1500;
    setLastTrackSkipDir('prev');
    playRoboSound('tap', islandSettings.soundEffects !== false);
    dispatchMediaControl('prev');
  };

  const handleSeek = useCallback((sec) => {
    dispatchMediaControl('seek', sec);
  }, [dispatchMediaControl]);

  const updateRulerMinutes = (clientX) => {
    if (!rulerRef.current) return;
    const rect = rulerRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const mins = resolveRulerMinutesFromRatio(ratio);
    setFocusMinutes(mins);
    setTimerRunning(false);
    setTimerSeconds(mins * 60);
  };

  const handlePopoverVolumePreview = useCallback((pct) => {
    const clamped = clampVolumePercent(pct);
    hudLocalAdjustRef.current = { type: 'volume', until: Date.now() + 450 };
    setVolumePercent(clamped);
    setIsMuted(clamped <= 0);
    if (clamped > 0) lastNonZeroVolumeRef.current = clamped;
  }, []);

  const handlePopoverVolumeCommit = useCallback((pct) => {
    const clamped = clampVolumePercent(pct);
    handlePopoverVolumePreview(clamped);
    window.twocode?.setVolume?.(clamped);
  }, [handlePopoverVolumePreview]);

  const handlePopoverToggleMute = useCallback(() => {
    const next = resolveMuteToggle({
      volumePercent,
      isMuted,
      lastNonZeroVolume: lastNonZeroVolumeRef.current,
    });
    hudLocalAdjustRef.current = { type: 'volume', until: Date.now() + 450 };
    setVolumePercent(next.nextVolume);
    setIsMuted(next.nextMuted);
    lastNonZeroVolumeRef.current = next.nextLastNonZeroVolume;
    if (next.action === 'set-volume') {
      window.twocode?.setVolume?.(next.nextVolume);
    } else {
      window.twocode?.setVolumeMute?.(next.nextMuted);
    }
  }, [volumePercent, isMuted]);

  const handlePopoverVolumeDragChange = useCallback((dragging) => {
    isVolumeDraggingRef.current = dragging;
    if (dragging) {
      suppressHoverCollapseUntilRef.current = Date.now() + 60_000;
    } else {
      suppressHoverCollapseUntilRef.current = Date.now() + 450;
    }
  }, []);

  useEffect(() => {
    if (!showMenu) return;
    let cancelled = false;
    window.twocode?.getVolume?.().then((audio) => {
      if (cancelled || !audio || !audio.ok || isVolumeDraggingRef.current) return;
      if (hudLocalAdjustRef.current.type === 'volume' && Date.now() < hudLocalAdjustRef.current.until) return;
      if (typeof audio.value === 'number' && audio.value >= 0) {
        const clamped = clampVolumePercent(audio.value);
        setVolumePercent(clamped);
        if (clamped > 0) lastNonZeroVolumeRef.current = clamped;
      }
      if (typeof audio.muted === 'boolean') setIsMuted(audio.muted);
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [showMenu]);

  const handleApprovalDecision = async (approved) => {
    if (!pendingApproval) return;
    const id = pendingApproval.id;
    await window.twocode?.resolveAgentApproval(id, approved);
    if (approved) {
      setJobsToday((j) => j + 1);
      setRoboMood('happy');
      playRoboSound('happy', islandSettings.soundEffects !== false);
    } else {
      setRoboMood('normal');
      playRoboSound('sad', islandSettings.soundEffects !== false);
    }
    setPendingApproval(null);
  };

  const submitRoboPrompt = async (promptText, explicitMode) => {
    const currentlyOperatorBusy = isOperatorActive(operatorStateRef.current);
    if (roboLoading && !currentlyOperatorBusy) return;
    let q = (promptText ?? roboQuestion).trim();

    const resolveActiveOpProvider = () => (
      selectedAiProvider === 'Bedo'
        ? (islandSettings.geminiApiKey?.trim() && islandSettings.geminiEnabled !== false
            ? 'gemini'
            : (islandSettings.codexApiKey || islandSettings.openaiApiKey)?.trim() && islandSettings.codexEnabled !== false
              ? 'openai'
              : (islandSettings.claudeApiKey || islandSettings.anthropicApiKey)?.trim() && islandSettings.claudeEnabled !== false
                ? 'claude'
                : 'gemini')
        : selectedAiProvider
    );

    // 1. Live mid-task steering (text, screenshot, or both) while Bedo Operator is running!
    if (currentlyOperatorBusy) {
      const steerImg = pendingBuddyImage;
      if (!q && !steerImg) return;
      await steerOperatorTask({
        text: q,
        referenceImageDataUrl: steerImg || undefined,
        provider: resolveActiveOpProvider(),
        language: langCode,
        source: 'bedo_composer_steer',
        setRoboQuestion,
        setPendingBuddyImage,
        setBedoUserTranscript,
        setRoboReply,
        setRoboReplyProvider,
        setRoboMood,
      });
      return;
    }

    // 2. Multimodal screenshot submission: route either to Operator Agent (with reference image) or Vision Chat
    if (pendingBuddyImage) {
      const imageDataUrl = pendingBuddyImage;
      const imageRoute = shouldRouteImageToOperator({
        text: q,
        agentModeEnabled: Boolean(operatorStateRef.current?.agentModeEnabled),
        operatorBusy: false,
      });
      if (imageRoute.trigger) {
        await startOperatorTask({
          goal: q,
          referenceImageDataUrl: imageDataUrl,
          provider: resolveActiveOpProvider(),
          language: langCode,
          source: imageRoute.reason,
          setRoboQuestion,
          setPendingBuddyImage,
          setBedoUserTranscript,
          setRoboReply,
          setRoboReplyProvider,
          setRoboLoading,
          setShowMenu,
          setNotificationHistoryOpen,
          setIslandOverlay,
          islandModeRef,
          setIslandMode,
          resolvedCollapsedModeRef,
          setRoboMood,
        });
        return;
      }

      setPendingBuddyImage(null);
      setRoboQuestion('');
      const displayQuestion = q || (langCode === 'tr' ? 'Ekran görüntüsü analizi' : 'Screenshot analysis');
      setBedoUserTranscript(displayQuestion);
      setRoboReply(null);
      setRoboLoading(true);
      setRoboMood('thinking');
      triggerRoboReaction('thinking', 3, 1800);
      playRoboSound('curious', islandSettings.soundEffects !== false);
      try {
        const prevTurns =
          lastVisionContextRef.current.imageDataUrl === imageDataUrl
            ? lastVisionContextRef.current.turns
            : [];
        const res = await window.twocode?.askRoboVision?.({
          imageDataUrl,
          question: q || undefined,
          provider: resolveActiveOpProvider(),
          history: prevTurns,
        });
        setRoboLoading(false);
        if (res?.ok && res?.text) {
          lastVisionContextRef.current = {
            imageDataUrl,
            turns: [...prevTurns.slice(-3), { user: displayQuestion, assistant: res.text }],
          };
          setRoboMood('happy');
          triggerRoboReaction('success', 3, 1450);
          playRoboSound('happy', islandSettingsRef.current?.soundEffects !== false);
          setRoboReply(res.text);
          setRoboReplyProvider(res.provider || 'Gemini Vision');
        } else {
          setRoboMood('sad');
          playRoboSound('sad', islandSettingsRef.current?.soundEffects !== false);
          setRoboReply(res?.error || (langCode === 'tr' ? 'Ekran görüntüsü analiz edilemedi.' : 'Could not analyze screenshot.'));
        }
      } catch (err) {
        setRoboLoading(false);
        setRoboMood('sad');
        setRoboReply(err?.message || (langCode === 'tr' ? 'Ekran analizi başarısız oldu.' : 'Screen analysis failed.'));
      }
      return;
    }

    if (!q) {
      if (explicitMode && lastClipboardText) {
        q = lastClipboardText;
      } else {
        return;
      }
    }
    // [Bedo Operator]
    const operatorDecision = shouldTriggerOperator({
      text: q,
      agentModeEnabled: Boolean(operatorStateRef.current?.agentModeEnabled),
      hasPendingBuddyImage: Boolean(pendingBuddyImage),
    });
    if (operatorDecision.trigger) {
      const resolvedOpProvider = resolveActiveOpProvider();
      await startOperatorTask({
        goal: q,
        provider: resolvedOpProvider,
        language: langCode,
        source: operatorDecision.reason,
        setRoboQuestion,
        setPendingBuddyImage,
        setBedoUserTranscript,
        setRoboReply,
        setRoboReplyProvider,
        setRoboLoading,
        setShowMenu,
        setNotificationHistoryOpen,
        setIslandOverlay,
        islandModeRef,
        setIslandMode,
        resolvedCollapsedModeRef,
        setRoboMood,
      });
      return;
    }
    // [/Bedo Operator]

    // Follow-up question explicitly referencing the active screenshot in the current Bedo chat session
    if (
      lastVisionContextRef.current.imageDataUrl &&
      /\b(görsel\w*|gorsel\w*|ekran görüntüs\w*|ekran goruntus\w*|resim\w*|resm\w*|fotoğraf\w*|burada\w*|üstteki|alttaki|sağdaki|soldaki|screenshot|in this image)\b/i.test(q)
    ) {
      const ctxImg = lastVisionContextRef.current.imageDataUrl;
      const prevTurns = lastVisionContextRef.current.turns || [];
      setRoboQuestion('');
      setBedoUserTranscript(q);
      setRoboReply(null);
      setRoboLoading(true);
      setRoboMood('thinking');
      try {
        const res = await window.twocode?.askRoboVision?.({
          imageDataUrl: ctxImg,
          question: q,
          provider: resolveActiveOpProvider(),
          history: prevTurns,
        });
        setRoboLoading(false);
        if (res?.ok && res?.text) {
          lastVisionContextRef.current = {
            imageDataUrl: ctxImg,
            turns: [...prevTurns.slice(-3), { user: q, assistant: res.text }],
          };
          setRoboMood('happy');
          setRoboReply(res.text);
          setRoboReplyProvider(res.provider || 'Gemini Vision');
          return;
        }
      } catch {}
      setRoboLoading(false);
    }
    setRoboQuestion('');
    lastBedoTurnActivityRef.current = Date.now();
    setRoboLoading(true);
    setRoboMood('curious');
    triggerRoboReaction('thinking', 3, 1800);
    playRoboSound('curious', islandSettings.soundEffects !== false);
    const timeStr = formatTimeHHMM(new Date());
    const entryId = 'job_' + Date.now();
    const entry = {
      id: entryId,
      agent: selectedAiProvider,
      title: q.length > 55 ? q.slice(0, 52) + '...' : q,
      detail: q,
      time: timeStr,
      timestamp: Date.now(),
      type: 'thinking',
      status: 'working',
    };
    setAgentActivity((items) => [entry, ...items.filter((item) => item.id !== entryId)].slice(0, 20));
    if (selectedAiProvider === 'Claude') {
      setClaudeHistory((prev) => [entry, ...prev]);
    } else if (selectedAiProvider === 'Antigravity') {
      setAntigravityHistory((prev) => [entry, ...prev]);
    } else {
      setCodexHistory((prev) => [entry, ...prev]);
    }
    if (selectedAiProvider === 'Bedo') {
      setBedoUserTranscript(q);
      setRoboReply(null);
      setRoboLoading(true);
      const isOsDesktopCommand = /\b(aç\b|kapat\b|sesi\b|ses\s+seviye|parlaklık|alarm|hatırlat|zamanlayıcı|ekran\s+görüntüsü|kamerayı|open\s+|launch\s+|close\s+|volume|brightness)/i.test(q);
      const canLazyStartLiveEngine = Boolean(bedoStatus.available && islandSettings.geminiApiKey?.trim());
      const shouldUseLiveVoiceEngine = (bedoStatus.running || canLazyStartLiveEngine) && (!bedoStatus.paused || isOsDesktopCommand);
      if (shouldUseLiveVoiceEngine) {
        if (bedoStatus.paused) {
          await window.twocode?.bedoSetPaused?.(false);
        }
        const res = await window.twocode?.bedoSendText?.(q);
        setRoboQuestion('');
        if (!res?.ok) {
          setRoboLoading(false);
          setRoboMood('sad');
          setRoboReply(
            langCode === 'tr'
              ? 'Bedo şu anda hazır değil. Lütfen birkaç saniye sonra tekrar deneyin.'
              : 'Bedo is not ready right now. Please try again in a few seconds.'
          );
          setRoboReplyProvider('Bedo');
        }
        return;
      }
      // Fallback to text AI chat when Bedo Live voice isn't running (e.g. OpenAI GPT / Claude / Gemini text key)
      const hasGemini = Boolean(islandSettings.geminiApiKey?.trim());
      const hasOpenAi = Boolean((islandSettings.codexApiKey || islandSettings.openaiApiKey)?.trim());
      const hasClaude = Boolean(islandSettings.claudeApiKey?.trim());
      const fallbackProvider = hasGemini ? 'Gemini' : hasOpenAi ? 'OpenAI' : hasClaude ? 'Claude' : null;
      if (!fallbackProvider) {
        setRoboLoading(false);
        setRoboMood('sad');
        setRoboReply(
          langCode === 'tr'
            ? 'Devam etmek için bir Gemini, OpenAI veya Claude API anahtarı girin.'
            : 'Please enter a Gemini, OpenAI, or Claude API key to continue.'
        );
        setRoboReplyProvider('Bedo');
        return;
      }
      try {
        const res = await window.twocode?.askRobo?.({
          question: q,
          provider: fallbackProvider,
          mode: explicitMode,
        });
        if (!res) throw new Error(langCode === 'tr' ? 'AI servisine ulaşılamadı.' : 'Could not reach the AI service.');
        if (res.error) throw new Error(res.error);
        lastBedoTurnActivityRef.current = Date.now();
        setRoboLoading(false);
        setRoboMood('happy');
        triggerRoboReaction('success', 3, 1450);
        playRoboSound('happy', islandSettings.soundEffects !== false);
        setJobsToday((j) => j + 1);
        setRoboReply(res?.text || (langCode === 'tr' ? 'Cevap hazırlandı.' : 'Response ready.'));
        setRoboReplyProvider(res?.provider || fallbackProvider);
        setRoboQuestion('');
      } catch (err) {
        setRoboLoading(false);
        setRoboMood('sad');
        triggerRoboReaction('error', 3, 1450);
        setRoboReply(err?.message || (langCode === 'tr' ? 'Yanıt alınamadı.' : 'Could not get a response.'));
        setRoboReplyProvider(fallbackProvider);
      }
      return;
    }
    try {
      const res = await window.twocode?.askRobo?.({
        question: q,
        provider: selectedAiProvider,
        mode: explicitMode,
      });
      if (!res) throw new Error(langCode === 'tr' ? 'AI servisine ulaşılamadı. Uygulamayı yeniden başlatıp tekrar deneyin.' : 'Could not reach the AI service. Please restart the app and try again.');
      if (res.error) throw new Error(res.error);
      lastBedoTurnActivityRef.current = Date.now();
      setRoboLoading(false);
      setRoboMood('happy');
      triggerRoboReaction('success', 3, 1450);
      playRoboSound('happy', islandSettings.soundEffects !== false);
      setJobsToday((j) => j + 1);
      setRoboReply(res?.text || (langCode === 'tr' ? 'Cevap hazırlandı.' : 'Response ready.'));
      setRoboReplyProvider(res?.provider || selectedAiProvider);
      setAgentActivity((items) =>
        items.map((item) =>
          item.id === entryId
            ? { ...item, type: 'done', status: 'done', detail: res?.text || item.detail }
            : item
        )
      );
      setRoboQuestion('');
    } catch (err) {
      setRoboLoading(false);
      setRoboMood('sad');
      triggerRoboReaction('error', 3, 1450);
      playRoboSound('sad', islandSettings.soundEffects !== false);
      setRoboReply(err?.message || (langCode === 'tr' ? 'Bir hata oluştu. Lütfen tekrar deneyin.' : 'An error occurred. Please try again.'));
      setRoboReplyProvider(selectedAiProvider);
      setAgentActivity((items) =>
        items.map((item) =>
          item.id === entryId
            ? { ...item, type: 'error', status: 'error', detail: err?.message || item.detail }
            : item
        )
      );
    }
  };

  const clearNotificationRestrictions = () => {
    const patch = getNormalModeSettingsReset(islandSettings);
    if (!patch) return;
    setIslandSettings((current) => ({ ...current, ...patch }));
    window.twocode?.saveSettings?.(patch);
  };

  const handleSelectMode = (modeId) => {
    const nextId = getModeDefinition(modeId).id;
    playRoboSound('tap', islandSettings.soundEffects !== false);
    setModePrefs((prev) => ({
      ...prev,
      activeMode: nextId,
    }));
    if (nextId === 'normal') {
      clearNotificationRestrictions();
      setFocusGuardPrompt(null);
    }
  };

  const handleToggleModeRule = (modeId, ruleKey) => {
    playRoboSound('tap', islandSettings.soundEffects !== false);
    setModePrefs((prev) => toggleModeRule(prev, modeId, ruleKey));
  };

  const handleAddShortcut = () => {
    window.twocode?.openSettingsWindow?.('apps');
  };

  // Agents, Mail and Clips are temporarily disabled; keep their entries for later.
  const navItems = [
    { id: 'home', label: t('dock.home'), icon: Home },
    { id: 'music', label: t('dock.music'), icon: Music },
    { id: 'drop', label: t('dock.drop'), icon: UploadCloud },
    // { id: 'code', label: t('dock.agents'), icon: Terminal, badge: pendingApproval ? '!' : null },
    { id: 'robo', label: 'Bedo', icon: RoboDockIcon },
    { id: 'timer', label: t('dock.focus'), icon: Timer },
    { id: 'sleep', label: t('dock.modes'), icon: ModesDockIcon },
    // { id: 'clips', label: t('dock.clips'), icon: Copy },
    { id: 'notes', label: t('dock.notes'), icon: FileText },
    { id: 'cal', label: t('dock.agenda'), icon: Calendar },
    { id: 'perf', label: t('dock.perf'), icon: Activity },
    // { id: 'inbox', label: t('dock.mail'), icon: Mail },
  ];

  useEffect(() => {
    if (activeTab !== 'code') return;
    window.twocode?.getAgentIntegrationStatus?.().then((status) => {
      if (status) setAgentIntegration(status);
    });
  }, [activeTab]);

  const activeRecentJobs = useMemo(() => {
    const merged = [];
    const seen = new Set();
    const pushUnique = (item) => {
      if (!item || !item.title) return;
      const key = `${(item.agent || '').toLowerCase()}::${String(item.title).trim().toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      merged.push({
        ...item,
        type: item.type || (item.status === 'working' ? 'thinking' : item.status === 'error' ? 'error' : 'done'),
      });
    };
    agentActivity.forEach(pushUnique);
    const historyItems = [
      ...antigravityHistory,
      ...codexHistory,
      ...claudeHistory,
      ...geminiHistory,
    ].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0) || String(b.time || '').localeCompare(String(a.time || '')));
    historyItems.forEach(pushUnique);
    return merged;
  }, [agentActivity, antigravityHistory, codexHistory, claudeHistory, geminiHistory]);

  const selectedAgentJob = useMemo(
    () => activeRecentJobs.find((job) => job.id === selectedAgentJobId) || null,
    [activeRecentJobs, selectedAgentJobId]
  );

  const activeThinkingCount = useMemo(
    () => activeRecentJobs.filter((job) => job.type === 'thinking').length,
    [activeRecentJobs]
  );

  useEffect(() => {
    if (islandMode !== 'expanded' || activeTab !== 'code' || activeThinkingCount === 0) return undefined;
    setAgentNowTick(Date.now());
    const id = setInterval(() => setAgentNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [islandMode, activeTab, activeThinkingCount]);

  const filteredAgentJobs = useMemo(() => {
    if (agentFilter === 'all') return activeRecentJobs;
    return activeRecentJobs.filter((job) => (job.agent || '').toLowerCase().includes(agentFilter));
  }, [activeRecentJobs, agentFilter]);

  const agentBreakdown = useMemo(() => {
    const buckets = [
      { key: 'antigravity', label: 'Antigravity', color: '#49daca', count: 0 },
      { key: 'codex', label: 'Codex', color: '#6198ff', count: 0 },
      { key: 'claude', label: 'Claude', color: '#ff9f68', count: 0 },
      { key: 'gemini', label: 'Gemini', color: '#a88bff', count: 0 },
    ];
    for (const job of activeRecentJobs) {
      const name = (job.agent || '').toLowerCase();
      const match = buckets.find((b) => name.includes(b.key));
      if (match) match.count += 1;
    }
    const total = buckets.reduce((sum, b) => sum + b.count, 0);
    return { total, items: buckets.filter((b) => b.count > 0) };
  }, [activeRecentJobs]);

  // Robo's eyes & props reflect the most relevant live device/app state (never random).
  // Explicit Live Expression Test previews always take priority so Settings previews work even in sleep mode.
  const topEyeMood = previewEmotion
    ? previewEmotion
    : timerRunning || activeTab === 'timer'
      ? 'focus-arc'
      : currentMedia.hasSession && currentMedia.isPlaying
        ? 'music'
        : (islandSettings.doNotDisturb || modeEffects.muteNotifications)
          ? 'dnd-sleep'
          : activeHookTask
            ? 'thinking'
            : bedoStatus.paused
              ? 'sleepy'
              : roboMood;

  const currentLayoutId = HOME_LAYOUTS[homeLayoutIndex]?.id || 'clock';
  const clockDisplay = formatClockDisplay(now);
  const activeModeOption = getModeDefinition(activeMode);
  const ActiveModeIcon = getModeIconComponent(activeModeOption.icon);
  const activeModeRuleCount = getActiveModeRuleCount(activeMode, modePrefs.rulesByMode);
  const activeModeSummary = activeMode === 'normal'
    ? t('modes.summaryNormal')
    : activeModeRuleCount > 0
      ? t('modes.summaryCount', { count: activeModeRuleCount })
      : t('modes.summaryNone');
  const unreadNotificationCount = notificationHistory.filter((item) => !item.isRead).length;
  const pendingAgendaCount = agendaItems.filter((item) => !item?.completed).length;
  const currentMailFolder = MAIL_FOLDERS.find((folder) => folder.id === mailCategory) || MAIL_FOLDERS[0];
  const CurrentMailFolderIcon = currentMailFolder.icon;
  const mailIsConnected = Boolean(googleData?.connected || islandSettings.googleConnected);
  const latestMailItems = Array.isArray(googleData?.latestMails) ? googleData.latestMails : [];
  const visibleMailItems = latestMailItems.filter((item) => {
    const category = String(item.category || item.label || '').toLowerCase();
    const categoryMatches = mailCategory === 'primary'
      ? !category || /primary|inbox|birincil|öncelikli/.test(category)
      : mailCategory === 'updates'
        ? /updates|güncellemeler/.test(category)
        : /promotions|tanıtımlar|promosyon/.test(category);
    return categoryMatches;
  });
  const handleOpenHistoryFromStack = useCallback(() => {
    if (notifTimerRef.current) {
      clearTimeout(notifTimerRef.current);
      notifTimerRef.current = null;
    }
    if (notifHoverLeaveTimerRef.current) {
      clearTimeout(notifHoverLeaveTimerRef.current);
      notifHoverLeaveTimerRef.current = null;
    }
    notifRemainingMsRef.current = 0;
    isShowingNotifToastRef.current = false;
    setIsNotifStackHovered(false);
    setToastNotifStack([]);
    setShowMenu(false);
    setNotificationHistory((items) => items.map((item) => ({ ...item, isRead: true })));
    setIslandMode('expanded');
    setNotificationHistoryOpen(true);
  }, []);
  const openNotificationHistory = () => {
    setShowMenu(false);
    if (unreadNotificationCount > 0) {
      triggerRoboReaction('notif-read', 3, 950);
    }
    setNotificationHistory((items) => items.map((item) => ({ ...item, isRead: true })));
    setNotificationHistoryOpen((open) => !open);
  };
  const handleAddAgendaEvent = (event) => {
    if (!event?.title || !event?.time) return;
    window.twocode?.addAgendaEvent?.(event);
  };
  const handleDeleteAgendaEvent = (eventId) => {
    setAgendaItems((items) => items.filter((event) => String(event.id) !== String(eventId)));
    window.twocode?.deleteAgendaEvent?.(eventId);
  };
  const handleToggleAgendaEvent = (eventId) => {
    setAgendaItems((items) =>
      items.map((event) =>
        String(event.id) === String(eventId) ? { ...event, completed: !event.completed } : event
      )
    );
    window.twocode?.toggleAgendaEvent?.(eventId);
  };

  const computedIslandScale = computeOptimalIslandScale({
    islandSize: islandSettings.islandSize,
    screenWidth,
  });
  const computedIslandBgOpacity = resolveShellBgOpacity(
    islandSettings.theme,
    islandSettings.islandSeeThrough ?? 4
  );
  const computedLightAmbientRgb = resolveLightAmbientRgb(
    islandSettings.islandMusicColour !== false ? musicAccent.rgb : '110, 142, 185'
  );

  return (
    <LanguageProvider language={islandSettings.language}>
    <div
      className="notch-stage"
      style={{ '--clock-number-font': CLOCK_FONT_FAMILIES[clockFontIndex] || CLOCK_FONT_FAMILIES[1] }}
      onContextMenu={handleNotchContextMenu}
      onMouseMove={(e) => {
        if (isDraggingRuler && activeTab === 'timer') {
          updateRulerMinutes(e.clientX);
        }
      }}
      onMouseUp={() => {
        setIsDraggingRuler(false);
      }}
    >
      <div
        ref={morphShellRef}
        className={`notch-morph-shell state-${islandMode} mode-${activeTab} ${isPointerYielding ? 'is-pointer-yielding' : ''} ${isIslandTucked ? 'is-tucked' : ''} ${isIslandUntucking ? 'is-untucking' : ''} ${tourActive ? 'is-tour-active' : ''} ${isShellMorphing ? 'is-morphing' : ''} ${hasRestingSlots ? 'has-resting-slots' : ''} ${islandSettings.islandStyle === 'Floating' ? 'style-floating' : 'style-attached'} ${islandSettings.islandSize === 'Compact' ? 'size-compact' : islandSettings.islandSize === 'Large' ? 'size-large' : 'size-normal'} ${Number(islandSettings.islandSeeThrough ?? 4) >= 10 ? 'is-see-through' : ''} ${batteryAlertKind === 'charging' ? 'is-charging' : ''} ${activeTab === 'home' && isCustomizingClock ? 'customizing-clock' : ''
          } ${activeTab === 'robo' && !bedoStatus.paused && (roboLoading || bedoStatus.jarvisState === 'THINKING') ? 'is-bedo-thinking' : ''
          } ${hasBedoFeed ? 'has-bedo-feed' : ''} ${musicAccent.hasColor ? 'has-cover-color' : ''} ${islandMode === 'peek' && peekData?.kind === 'color' ? 'is-color-peek' : ''} ${islandMode === 'hud' && hudOverlay.ghelper?.category === 'aura'
            ? `has-aura-hud effect-${hudOverlay.ghelper.effectType || 'static'}`
            : ''
          }`}
        style={{
          '--island-scale': computedIslandScale,
          '--island-bg-opacity': computedIslandBgOpacity.toFixed(2),
          '--music-accent-rgb': musicAccent.rgb,
          '--music-accent-hex': musicAccent.hex,
          '--island-light-ambient-rgb': computedLightAmbientRgb,
          '--notif-accent-rgb': notifBrand.rgb,
          '--notif-accent-hex': notifBrand.hex,
          '--notif-accent-secondary-rgb': notifBrand.secondaryRgb || notifBrand.rgb,
          '--notif-accent-secondary-hex': notifBrand.secondaryHex || notifBrand.hex,
          '--robo-eye-color': islandSettings.eyeColorHex || '#ffffff',
          '--robo-body-hex': ({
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
          }[islandSettings.bodyColor || 'Night'] || '#27272a'),
          '--robo-body-rgb': ({
            Cloud: '255, 255, 255',
            Mint: '110, 231, 183',
            Sky: '125, 211, 252',
            Rose: '249, 168, 212',
            Classic: '148, 163, 184',
            Night: '82, 82, 91',
            Blue: '59, 130, 246',
            Purple: '139, 92, 246',
            Pink: '236, 72, 153',
            Gold: '245, 158, 11',
          }[islandSettings.bodyColor || 'Night'] || '82, 82, 91'),
          '--dynamic-music-w': `${dynamicMusicBarWidth}px`,
          '--dynamic-notif-w': `${dynamicNotifToastWidth}px`,
          '--dynamic-notif-h': `${dynamicNotifToastHeight}px`,
          '--dynamic-hud-w': `${dynamicHudSize.width}px`,
          '--dynamic-hud-h': `${dynamicHudSize.height}px`,
          '--dynamic-operator-w': `${dynamicOperatorWidth}px`,
          '--dynamic-peek-w': `${dynamicPeekSize.width}px`,
          '--dynamic-peek-h': `${dynamicPeekSize.height}px`,
          '--collapsed-base-w': `${collapsedBaseWidth}px`,
          '--focus-dual-w': `${focusDualWidth}px`,
          ...(islandMode === 'peek' && peekData?.kind === 'color' ? {
            '--peek-accent-hex': peekData.accentHex || '#0A84FF',
            '--peek-accent-rgb': peekData.accentRgb || '10, 132, 255',
          } : {}),
          ...(hudOverlay.ghelper?.color ? {
            '--ghelper-aura-color': hudOverlay.ghelper.color,
            '--ghelper-aura-color2': hudOverlay.ghelper.color2 || hudOverlay.ghelper.color,
            '--ghelper-aura-gradient': hudOverlay.ghelper.gradient || `linear-gradient(135deg, ${hudOverlay.ghelper.color}, ${hudOverlay.ghelper.color2 || hudOverlay.ghelper.color})`,
          } : {}),
          ...(hudOverlay.ghelper?.category === 'mode' ? {
            '--hud-mode-color': (GHELPER_PERF_MODES[typeof hudOverlay.ghelper.modeIndex === 'number' ? hudOverlay.ghelper.modeIndex : ghelperStatus.performanceMode] || GHELPER_PERF_MODES[0]).color,
          } : {}),
          ...(hudOverlay.ghelper?.category === 'gpu' ? {
            '--hud-mode-color': (GHELPER_GPU_MODES[typeof hudOverlay.ghelper.gpuIndex === 'number' ? hudOverlay.ghelper.gpuIndex : ghelperStatus.gpuMode] || GHELPER_GPU_MODES[0]).color,
          } : {}),
        }}
        onMouseEnter={() => {
          window.twocode?.setIgnoreMouseEvents?.(false);
          if (gameModeActive || isShowingNotifToastRef.current) return;
          // [Bedo Operator]
          if (islandMode === 'operator-live' || isOperatorActive(operatorStateRef.current)) return;
          // [/Bedo Operator]
          if (islandMode === 'peek') return;
          if (islandMode === 'hud' && isWheelAdjustableHudType(hudOverlay.type)) return;
          if (islandMode === 'bedo-live') return;
          if (islandMode === 'peek') return;
          if (islandSettings.islandOpenMode === 'On click') return;
          if (Date.now() < suppressHoverExpandUntilRef.current) return;
          if (hoverExpandTimerRef.current) {
            clearTimeout(hoverExpandTimerRef.current);
            hoverExpandTimerRef.current = null;
          }
          if (islandMode !== 'expanded' && !isMiniProgressBar) {
            setIslandMode('expanded');
          }
        }}
        onMouseLeave={(e) => {
          if (window.twocode?.onNotchHoverChange) return;
          if (Date.now() < suppressHoverCollapseUntilRef.current) return;
          if (e.clientX === 0 && e.clientY === 0) return;
          const rect = morphShellRef.current?.getBoundingClientRect();
          if (
            rect &&
            e.clientX >= rect.left &&
            e.clientX <= rect.right &&
            e.clientY >= rect.top &&
            e.clientY <= rect.bottom
          ) {
            return;
          }
          if (hoverExpandTimerRef.current) {
            clearTimeout(hoverExpandTimerRef.current);
            hoverExpandTimerRef.current = null;
          }
          if (gameModeActive) return;
          if (islandMode === 'expanded') {
            setShowMenu(false);
            setNotificationHistoryOpen(false);
            setIslandMode(resolvedCollapsedMode);
          }
        }}
        onClick={() => {
          if (hoverExpandTimerRef.current) {
            clearTimeout(hoverExpandTimerRef.current);
            hoverExpandTimerRef.current = null;
          }
          // [Bedo Operator]
          if (islandMode === 'operator-live' || isOperatorActive(operatorStateRef.current)) return;
          // [/Bedo Operator]
          if (islandMode === 'peek') return;
          if (isMiniProgressBar) {
            setIsMiniProgressBar(false);
            setIslandMode('expanded');
          } else if (islandMode !== 'expanded') {
            if (islandMode === 'hud' && hudOverlay.type === 'phone-upload') {
              setActiveTab('drop');
            }
            setIslandMode('expanded');
          }
        }}
        onDragEnter={(e) => {
          if (e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes('Files')) {
            e.preventDefault();
            if (hoverExpandTimerRef.current) {
              clearTimeout(hoverExpandTimerRef.current);
              hoverExpandTimerRef.current = null;
            }
            if (islandMode !== 'expanded') setIslandMode('expanded');
            if (activeTab !== 'robo' && activeTab !== 'drop') setActiveTab('drop');
          }
        }}
        onDragOver={(e) => {
          if (e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes('Files')) {
            e.preventDefault();
            if (islandMode !== 'expanded') setIslandMode('expanded');
            if (activeTab !== 'robo' && activeTab !== 'drop') setActiveTab('drop');
          }
        }}
        onDrop={(e) => {
          if (e.dataTransfer?.files?.length) {
            e.preventDefault();
            if (activeTab === 'robo' && hasImageInFileList(e.dataTransfer.files)) {
              extractImageFromFileList(e.dataTransfer.files).then((dataUrl) => {
                if (dataUrl) {
                  setIslandMode('expanded');
                  setSelectedAiProvider('Bedo');
                  setPendingBuddyImage(dataUrl);
                }
              });
              return;
            }
            const paths = window.twocode?.getDroppedFilePaths?.(e.dataTransfer.files) || [];
            if (paths.length) {
              window.twocode?.addDropFiles?.(paths);
            }
            setIslandMode('expanded');
            setActiveTab('drop');
          }
        }}
      >
        {/* ============================================================
            COLLAPSED LAYER 1: IDLE MINI-NOTCH (Robo's glowing eyes + Live Activity / Mic)
            ============================================================ */}
        <div className={`morph-layer layer-idle ${islandMode === 'idle' ? 'is-visible' : ''}`}>
            <div className={`idle-resting-row ${hasRestingSlots ? 'has-slots' : ''}`}>
              {renderRestingSlot(islandSettings.leftOfRobo)}
              {islandSettings.roboEyesVisible !== false ? (
                <div className="idle-eyes-center">
                  <RoboEyes
                    mood={topEyeMood}
                    reaction={roboReaction}
                    active={documentVisible && islandMode === 'idle'}
                    trackCursor={false}
                    blinkingEnabled={islandSettings.blinkingEnabled !== false}
                    outfit={islandSettings.outfit || 'None'}
                    seasonalOutfits={Boolean(islandSettings.seasonalOutfits)}
                    countryCode={islandSettings.countryCode || 'AUTO'}
                    size="normal"
                    onPoke={() => {
                      pauseMediaForBedo();
                      suppressHoverCollapseUntilRef.current = Date.now() + 6000;
                      setIslandMode('bedo-live');
                      setSelectedAiProvider('Bedo');
                      if (bedoStatus.paused) {
                        window.twocode?.bedoSetPaused?.(false);
                      }
                    }}
                    batteryPercent={previewEmotion ? 100 : batteryPercent}
                    batteryCharging={previewEmotion ? false : batteryCharging}
                    unreadNotificationCount={previewEmotion ? 0 : unreadNotificationCount}
                    pendingAgendaCount={previewEmotion ? 0 : pendingAgendaCount}
                  />
                </div>
              ) : !hasRestingSlots ? (
                <span className="idle-minimal-bar" />
              ) : null}
              {renderRestingSlot(islandSettings.rightOfRobo)}
            </div>
        </div>

        {/* ============================================================
            COLLAPSED LAYER 1B: THIN PROGRESS BAR NOTCH (Right-click mode)
            Matches screenshot media_1794017471677_b790137d.png
            ============================================================ */}
        <div
          className={`morph-layer layer-mini-progress ${islandMode === 'mini-progress' ? 'is-visible' : ''
            }`}
          title={t('island.miniProgressTitle')}
        >
          {shouldMountCollapsedLayer('mini-progress', islandMode) && (
            <MiniProgressBar liveMedia={liveMedia} active={islandMode === 'mini-progress'} />
          )}
        </div>

        {/* ============================================================
            COLLAPSED LAYER 2: BATTERY ALERT NOTCH (Charging & Low Battery)
            ============================================================ */}
        <BatteryAlertLayer
          batteryAlertKind={batteryAlertKind}
          batteryPercent={batteryPercent}
          islandMode={islandMode}
          langCode={langCode}
          resolvedCollapsedModeRef={resolvedCollapsedModeRef}
          setIslandMode={setIslandMode}
          t={t}
        />

        {/* ============================================================
            COLLAPSED LAYER 2B: SYSTEM VOLUME / BRIGHTNESS HUD NOTCH
            ============================================================ */}
        <SystemHudLayer
          FileIcon={FileIcon}
          GHELPER_GPU_MODES={GHELPER_GPU_MODES}
          GHELPER_PERF_MODES={GHELPER_PERF_MODES}
          Sunrise={Sunrise}
          TouchpadIcon={TouchpadIcon}
          ghelperStatus={ghelperStatus}
          handleHudHoverChange={handleHudHoverChange}
          handleHudWheel={handleHudWheel}
          hudOverlay={hudOverlay}
          isHudHovered={isHudHovered}
          isSystemHudVisible={isSystemHudVisible}
          islandMode={islandMode}
          t={t}
        />

        {/* ============================================================
            COLLAPSED LAYER 2C: WINDOWS SYSTEM NOTIFICATION BANNER NOTCH
            Sleek, modern, uncluttered Dynamic Island notification
            ============================================================ */}
        <div className={`morph-layer layer-bedo-live ${islandMode === 'bedo-live' ? 'is-visible' : ''}`}>
          {shouldMountCollapsedLayer('bedo-live', islandMode) && (
          <BedoIslandOverlay
            status={bedoStatus}
            micLevel={bedoMicLevel}
            roboMood={roboMood}
            roboReaction={roboReaction}
            outfit={islandSettings.outfit || 'None'}
            seasonalOutfits={Boolean(islandSettings.seasonalOutfits)}
            blinkingEnabled={islandSettings.blinkingEnabled !== false}
            userTranscript={bedoUserTranscript}
            reply={roboReply}
            thinkingHint={bedoThinkingHint}
            webcamActive={bedoStatus.webcamActive}
            webcamFrame={bedoWebcamFrame}
            active={documentVisible && islandMode === 'bedo-live'}
            onToggleMute={() => window.twocode?.bedoSetMuted?.(!bedoStatus.muted)}
            onToggleWebcam={() => window.twocode?.bedoSetWebcam?.(!bedoStatus.webcamActive)}
            onOpenMain={() => {
              setShowMenu(false);
              setNotificationHistoryOpen(false);
              setIslandOverlay(null);
              setActiveTab('robo');
              setSelectedAiProvider('Bedo');
              setIslandMode('expanded');
            }}
            onClose={() => {
              suppressHoverExpandUntilRef.current = Date.now() + 800;
              suppressHoverCollapseUntilRef.current = 0;
              window.twocode?.bedoSetPaused?.(true);
              resumeMediaAfterBedo();
              setIslandMode(resolvedCollapsedMode);
            }}
          />
          )}
        </div>

        {/* [Bedo Operator] */}
        <OperatorLiveLayer
          bedoStatus={bedoStatus}
          islandMode={islandMode}
          islandModeRef={islandModeRef}
          islandSettings={islandSettings}
          langCode={langCode}
          operatorState={operatorState}
          setActiveTab={setActiveTab}
          setBedoUserTranscript={setBedoUserTranscript}
          setIslandMode={setIslandMode}
          setIslandOverlay={setIslandOverlay}
          setNotificationHistoryOpen={setNotificationHistoryOpen}
          setOperatorState={setOperatorState}
          setRoboMood={setRoboMood}
          setRoboReply={setRoboReply}
          setRoboReplyProvider={setRoboReplyProvider}
          setSelectedAiProvider={setSelectedAiProvider}
          setShowMenu={setShowMenu}
          setVoiceSteerActive={setVoiceSteerActive}
          steerOperatorTask={steerOperatorTask}
          t={t}
          voiceSteerActive={voiceSteerActive}
          voiceSteerActiveRef={voiceSteerActiveRef}
        />
        {/* [/Bedo Operator] */}

        <NotifToastLayer
          activeToastBanner={activeToastBanner}
          handleCycleToastStack={handleCycleToastStack}
          handleDismissToastNotification={handleDismissToastNotification}
          handleToastStackHoverChange={handleToastStackHoverChange}
          isNotifStackHovered={isNotifStackHovered}
          islandMode={islandMode}
          islandSettings={islandSettings}
          notifBrand={notifBrand}
          notifPresentation={notifPresentation}
          openNotification={openNotification}
          resolveNotifBrand={resolveNotifBrand}
          t={t}
          toastNotifStack={toastNotifStack}
          toastStayMs={toastStayMs}
        />

        <div className={`morph-layer layer-peek ${islandMode === 'peek' && peekData ? 'is-visible' : ''}`}>
          {shouldMountCollapsedLayer('peek', islandMode, Boolean(islandMode === 'peek' && peekData)) && (
          <PeekCard
            data={peekData}
            lang={langCode}
            totalMs={PEEK_AUTO_DISMISS_MS}
            isPaused={peekHovered}
            copiedActionId={peekCopiedActionId}
            onHoverChange={handlePeekHoverChange}
            onAction={handlePeekAction}
            onDismiss={() => dismissPeek({ restoreCollapsed: true })}
          />
          )}
        </div>

        {/* ============================================================
            COLLAPSED LAYER 3: COMPACT MUSIC / KARAOKE BAR NOTCH
            Matches screenshots media_1794017581469_4fb13cc8.png & media_1794019642044_7536817b.png
            ============================================================ */}
        <div
          className={`morph-layer layer-music-bar ${islandMode === 'music-bar' ? 'is-visible' : ''
            } ${hasSyncedLyrics ? 'is-karaoke-mode' : ''}`}
        >
          <div
            className="compact-left"
            onClick={(e) => {
              if (currentMedia.hasSession) handleOpenMediaSource(e);
            }}
            title={currentMedia.hasSession ? t('home.openMediaSource') : undefined}
            style={currentMedia.hasSession ? { cursor: 'pointer' } : undefined}
          >
            {currentMedia.thumbnail ? (
              <img
                src={currentMedia.thumbnail}
                alt=""
                className="compact-album-thumb"
              />
            ) : (
              <div className="compact-album-placeholder">
                <Music size={12} />
              </div>
            )}
          </div>
          <div className="compact-center">
            <span
              key={hasSyncedLyrics ? `compact-${activeLyricIndex}` : 'compact-static'}
              className={`compact-lyric ${hasSyncedLyrics ? 'karaoke-fill' : ''}`}
            >
              {primaryLine}
            </span>
          </div>
          {/* Equalizer soundwave commented out to keep music-bar at 0 FPS / 0% CPU-GPU while playing:
          <div className="compact-right">
            <div className={`soundwave ${currentMedia.isPlaying ? 'playing' : 'paused'}`}>
              <span />
              <span />
              <span />
              <span />
            </div>
          </div>
          */}
        </div>

        {/* ============================================================
            COLLAPSED LAYER 3B: FOCUS RUNNING BAR NOTCH
            Matches screenshot media_1794019559611_7bcce858.png
            ============================================================ */}
        <div
          className={`morph-layer layer-focus-bar ${islandMode === 'focus-bar' || islandMode === 'focus-bar-media' ? 'is-visible' : ''
            }`}
        >
          {shouldMountCollapsedLayer('focus-bar', islandMode, islandMode === 'focus-bar-media') && (
          <FocusCompactBar
            timerSeconds={timerSeconds}
            focusMinutes={focusMinutes}
            formattedTime={formatTimerBig(timerSeconds)}
            mediaActive={islandMode === 'focus-bar-media'}
            mediaPeeking={focusMediaPeeking}
            currentMedia={currentMedia}
            musicAccent={musicAccent}
            islandMusicColour={islandSettings.islandMusicColour !== false}
            onOpenMusic={(e) => {
              e.stopPropagation();
              setActiveTab('music');
              setIslandMode('expanded');
            }}
            onOpenFocus={(e) => {
              e.stopPropagation();
              setActiveTab('timer');
              setIslandMode('expanded');
            }}
          />
          )}
        </div>

        {/* ============================================================
            EXPANDED LAYER 4: FULL DYNAMIC ISLAND
            ============================================================ */}
        <div
          className={`morph-layer layer-expanded ${islandMode === 'expanded' ? 'is-visible' : ''
            }`}
        >
          {shouldRenderExpanded && (
            <>
          <MusicAmbientDock
            active={islandMode === 'expanded' && Boolean(currentMedia?.hasSession)}
            thumbnail={currentMedia?.thumbnail}
            isPlaying={Boolean(currentMedia?.isPlaying)}
            trackKey={
              currentMedia?.hasSession
                ? `${currentMedia.title || ''}__${currentMedia.artist || ''}`
                : ''
            }
            direction={lastTrackSkipDir}
          />
          {/* TOP STATUS BAR */}
          {!tourActive && (activeTab !== 'robo' || Boolean(islandOverlay)) && (
          <header className="island-topbar">
            <div className="topbar-left">
              {islandOverlay === 'all-apps' ? (
                <button
                  type="button"
                  className="topbar-apps-back-btn"
                  aria-label={t('allApps.backAria')}
                  onClick={() => {
                    playRoboSound('tap', islandSettings.soundEffects !== false);
                    setIslandOverlay(null);
                  }}
                >
                  <ChevronLeft size={13} strokeWidth={2.5} />
                  <span>{t('allApps.title')}</span>
                </button>
              ) : islandOverlay === 'mirror' ? (
                <button
                  type="button"
                  className="topbar-apps-back-btn"
                  aria-label={t('common.close')}
                  onClick={() => {
                    playRoboSound('tap', islandSettings.soundEffects !== false);
                    setIslandOverlay(null);
                  }}
                >
                  <ChevronLeft size={13} strokeWidth={2.5} />
                  <span>{t('live.mirror')}</span>
                </button>
              ) : (
                <>
                  {activeTab === 'home' && !islandOverlay && (
                    <div
                      className={`topbar-charge-pill-wrap ${batteryCharging ? 'is-charging' : ''} ${batteryPercent <= 20 && !batteryCharging ? 'is-low' : ''}`}
                      onClick={(event) => event.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="topbar-charge-pill"
                        aria-label={
                          batteryCharging
                            ? `${batteryPercent}% · ${batteryChargingPopoverEta}`
                            : `${batteryPercent}% · ${batteryDischargingPopoverEta}`
                        }
                      >
                        <svg className="topbar-charge-svg" width="17" height="10" viewBox="0 0 18 10" fill="none" aria-hidden="true">
                          <rect
                            x="0.75"
                            y="0.75"
                            width="14"
                            height="8.5"
                            rx="2.4"
                            stroke={
                              batteryCharging
                                ? (islandSettings.theme === 'light' ? '#059669' : '#30D158')
                                : batteryPercent <= 20
                                  ? (islandSettings.theme === 'light' ? '#dc2626' : '#FF453A')
                                  : (islandSettings.theme === 'light' ? 'rgba(24, 34, 53, 0.68)' : 'rgba(255,255,255,0.68)')
                            }
                            strokeWidth="1.35"
                          />
                          <rect
                            x="2.25"
                            y="2.25"
                            width={Math.max(1.8, (11 * Math.min(100, Math.max(0, batteryPercent))) / 100)}
                            height="5.5"
                            rx="1.2"
                            fill={
                              batteryCharging
                                ? (islandSettings.theme === 'light' ? '#10b981' : '#30D158')
                                : batteryPercent <= 20
                                  ? (islandSettings.theme === 'light' ? '#ef4444' : '#FF453A')
                                  : (islandSettings.theme === 'light' ? 'rgba(24, 34, 53, 0.86)' : 'rgba(255,255,255,0.88)')
                            }
                          />
                          <path
                            d="M16.2 3.3V6.7"
                            stroke={
                              batteryCharging
                                ? (islandSettings.theme === 'light' ? '#059669' : '#30D158')
                                : batteryPercent <= 20
                                  ? (islandSettings.theme === 'light' ? '#dc2626' : '#FF453A')
                                  : (islandSettings.theme === 'light' ? 'rgba(24, 34, 53, 0.68)' : 'rgba(255,255,255,0.68)')
                            }
                            strokeWidth="1.4"
                            strokeLinecap="round"
                          />
                        </svg>
                        {(batteryCharging ? batteryChargingCompactEta : batteryDischargingCompactEta) && (
                          <span className="topbar-charge-pct">
                            {batteryCharging ? batteryChargingCompactEta : batteryDischargingCompactEta}
                          </span>
                        )}
                      </button>

                      <div className="topbar-charge-popover" role="status">
                        <div className="topbar-charge-popover-head">
                          <span className="topbar-charge-popover-pct">
                            {langCode === 'tr' ? `%${batteryPercent}` : `${batteryPercent}%`}
                          </span>
                          {batteryCharging && batteryChargeEta?.chargeRateW >= 1 && (
                            <span className="topbar-charge-popover-watt">
                              {batteryChargeEta.chargeRateW.toLocaleString(locale, { maximumFractionDigits: 1 })} W
                            </span>
                          )}
                          {!batteryCharging && batteryChargeEta?.dischargeRateW >= 1 && (
                            <span className="topbar-charge-popover-watt">
                              {batteryChargeEta.dischargeRateW.toLocaleString(locale, { maximumFractionDigits: 1 })} W
                            </span>
                          )}
                        </div>
                        <div className="topbar-charge-popover-bar">
                          <div
                            className="topbar-charge-popover-fill"
                            style={{ width: `${Math.min(100, Math.max(4, batteryPercent))}%` }}
                          />
                          {batteryCharging && Number(batteryChargeEta?.targetPercent) > 0 && Number(batteryChargeEta?.targetPercent) < 100 && (
                            <span
                              className="topbar-charge-popover-limit-tick"
                              style={{ left: `${Number(batteryChargeEta.targetPercent)}%` }}
                            />
                          )}
                        </div>
                        <div className="topbar-charge-popover-foot">
                          <span>{batteryCharging ? batteryChargingPopoverEta : batteryDischargingPopoverEta}</span>
                        </div>
                      </div>
                    </div>
                  )}
                  {renderDateTop(now)}
                </>
              )}
            </div>

            {/* ============================================================
                CONTROL CENTER POPOVER (Exact replica of screenshot media_1794051605526_7a537730.png)
                ============================================================ */}
            {showControlCenter && (
              <div
                className="twocode-control-center-popover"
                onClick={(e) => e.stopPropagation()}
                onMouseLeave={() => setShowControlCenter(false)}
              >
                <div className="cc-tiles-grid">
                  <div
                    className="cc-tile cc-wifi-tile"
                    role="button"
                    tabIndex={0}
                    aria-pressed={networkInfo.wifiState === 'On'}
                    aria-busy={radioBusy === 'Wifi'}
                    onClick={() => toggleRadio('Wifi')}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        toggleRadio('Wifi');
                      }
                    }}
                  >
                    <div className={`cc-tile-icon-circle ${networkInfo.wifiConnected ? 'connected' : networkInfo.wifiState === 'On' ? 'blue' : 'off'}`}>
                      <Wifi size={18} strokeWidth={2.4} color="currentColor" />
                    </div>
                    <strong className="cc-tile-title">Wi-Fi</strong>
                    <span className="cc-tile-sub">{radioBusy === 'Wifi' ? t('cc.changing') : networkInfo.wifiConnected ? t('cc.connectedWithName', { name: networkInfo.wifi || 'Wi-Fi' }) : networkInfo.wifiState === 'Off' ? t('cc.wifiOff') : networkInfo.wifiState === 'On' ? t('cc.wifiNotConnected') : t('cc.fetchingStatus')}</span>
                  </div>

                  <div
                    className="cc-tile cc-bt-tile"
                    role="button"
                    tabIndex={0}
                    aria-pressed={networkInfo.bluetoothState === 'On'}
                    aria-busy={radioBusy === 'Bluetooth'}
                    onClick={() => toggleRadio('Bluetooth')}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        toggleRadio('Bluetooth');
                      }
                    }}
                  >
                    <div className={`cc-tile-icon-circle ${networkInfo.bluetoothState === 'On' ? 'blue' : networkInfo.bluetoothState === 'Off' ? 'off' : 'pending'}`}>
                      <Bluetooth size={18} strokeWidth={2.4} color="currentColor" />
                    </div>
                    <strong className="cc-tile-title">Bluetooth</strong>
                    <span className="cc-tile-sub">{radioBusy === 'Bluetooth' ? t('cc.changing') : networkInfo.bluetoothState === 'On' ? t('common.on') : networkInfo.bluetoothState === 'Off' ? t('common.off') : t('cc.fetchingStatus')}</span>
                  </div>
                </div>

                {radioError && <div className="cc-radio-error" role="status">{radioError}</div>}

                {radioPanel && (
                  <section className="cc-nearby-panel" aria-live="polite">
                    <div className="cc-nearby-heading">
                      <strong>{radioPanel === 'wifi' ? t('cc.nearbyWifi') : t('cc.nearbyBt')}</strong>
                      <div>
                        <button
                          type="button"
                          className="cc-nearby-icon-button"
                          aria-label={t('cc.rescan')}
                          disabled={radioScanBusy}
                          onClick={radioPanel === 'wifi' ? scanWifiNetworks : scanBluetoothDevices}
                        ><RotateCw size={13} className={radioScanBusy ? 'is-spinning' : ''} /></button>
                        <button type="button" className="cc-nearby-icon-button" aria-label={t('cc.closeList')} onClick={() => setRadioPanel('')}><X size={14} /></button>
                      </div>
                    </div>
                    {radioScanBusy ? (
                      <div className="cc-nearby-empty">{t('cc.searchingDevices')}</div>
                    ) : radioPanel === 'wifi' ? (
                      wifiNetworks.length ? wifiNetworks.map((network) => (
                        <div className="cc-nearby-item" key={`${network.ssid}-${network.profileName || ''}`}>
                          <Wifi size={15} />
                          <span className="cc-nearby-name">
                            <strong>{network.ssid}</strong>
                            <small>{network.connected ? t('cc.connected') : t('cc.signalInfo', { signal: network.signal, sec: network.secured ? t('cc.secured') : t('cc.openNetwork') })}</small>
                          </span>
                          {network.connected && <Check size={15} className="cc-nearby-check" />}
                        </div>
                      )) : <div className="cc-nearby-empty">{t('cc.noNetworksFound')}</div>
                    ) : bluetoothDevices.length ? bluetoothDevices.map((device) => (
                      <div className="cc-nearby-item" key={device.id}>
                        <Bluetooth size={15} />
                        <span className="cc-nearby-name"><strong>{device.name}</strong><small>{device.paired ? t('cc.paired') : t('cc.nearby')}</small></span>
                        {!device.paired && <button type="button" className="cc-nearby-action" disabled={Boolean(radioBusy)} onClick={() => pairBluetoothDevice(device)}>{radioBusy === device.id ? '…' : t('cc.pair')}</button>}
                      </div>
                    )) : <div className="cc-nearby-empty">{t('cc.noDevicesFound')}</div>}
                  </section>
                )}

                <div className="cc-list-rows">
                  <button
                    type="button"
                    className="cc-list-row"
                    onClick={scanWifiNetworks}
                  >
                    <div className="cc-row-left">
                      <Wifi size={14} strokeWidth={2.2} />
                      <span>{t('cc.scanWifi')}</span>
                    </div>
                    <ChevronRight size={14} strokeWidth={2.2} className="cc-row-chev" />
                  </button>

                  <button
                    type="button"
                    className="cc-list-row"
                    onClick={scanBluetoothDevices}
                  >
                    <div className="cc-row-left">
                      <Bluetooth size={14} strokeWidth={2.2} />
                      <span>{t('cc.scanNearbyDevices')}</span>
                    </div>
                    <ChevronRight size={14} strokeWidth={2.2} className="cc-row-chev" />
                  </button>
                </div>
              </div>
            )}

            {(() => {
              const activeCurtainAccent =
                isExpandedCurtainVisible && expandedNotifStack[0]
                  ? resolveNotifBrand(expandedNotifStack[0], expandedNotifStack[0]?.logoAccent)
                  : null;
              if (activeCurtainAccent?.rgb) {
                lastCurtainAccentRgbRef.current = activeCurtainAccent.rgb;
              }
              return (
                <div
                  className={`topbar-center ${bedoEmitPulse ? 'is-emitting-notif' : ''} ${bellAbsorbPulse ? 'is-receiving-notif' : ''} ${isExpandedCurtainVisible ? 'is-viewing-notif' : ''}`}
                  style={{ '--notif-pulse-rgb': lastCurtainAccentRgbRef.current }}
                >
                  {(islandOverlay || roboReaction ||
                    (activeTab !== 'code' && activeTab !== 'robo')) && (
                      <RoboEyes
                        mood={topEyeMood}
                        reaction={roboReaction}
                        active={documentVisible && islandMode === 'expanded'}
                        blinkingEnabled={islandSettings.blinkingEnabled !== false}
                        outfit={islandSettings.outfit || 'None'}
                        seasonalOutfits={Boolean(islandSettings.seasonalOutfits)}
                        countryCode={islandSettings.countryCode || 'AUTO'}
                        batteryPercent={previewEmotion ? 100 : batteryPercent}
                        batteryCharging={previewEmotion ? false : batteryCharging}
                        unreadNotificationCount={previewEmotion ? 0 : unreadNotificationCount}
                        pendingAgendaCount={previewEmotion ? 0 : pendingAgendaCount}
                        onPoke={(m) => {
                          setRoboMood(m);
                          playRoboSound(m, islandSettings.soundEffects !== false);
                        }}
                      />
                    )}
                </div>
              );
            })()}

            <div className="topbar-right">
              {activeTab === 'home' && !islandOverlay && (
                <>
                  {(ghelperStatus.ghelperInstalled !== false) && (
                  <div className="topbar-ghelper-group" role="group" aria-label={t('topbar.ghelperGroup')}>
                    {(() => {
                      const perfMeta = GHELPER_PERF_MODES[ghelperStatus.performanceMode] || GHELPER_PERF_MODES[0];
                      const PerfIcon = perfMeta.icon;
                      const perfLabel = t('topbar.ghelperPerf', { name: t(`ghelper.perf.${ghelperStatus.performanceMode in GHELPER_PERF_MODES ? ghelperStatus.performanceMode : 0}`) });
                      return (
                        <button
                          type="button"
                          className={`topbar-ghelper-btn perf-mode-${ghelperStatus.performanceMode}`}
                          style={{ '--gh-color': perfMeta.color }}
                          aria-label={perfLabel}
                          data-tooltip={perfLabel}
                          onClick={(event) => {
                            event.stopPropagation();
                            suppressGHelperHudUntilRef.current = Date.now() + 6000;
                            playRoboSound('tap', islandSettings.soundEffects !== false);
                            window.twocode?.openGHelper?.();
                          }}
                        >
                          <PerfIcon size={13} strokeWidth={2.2} />
                        </button>
                      );
                    })()}
                    {(() => {
                      const gpuMeta = GHELPER_GPU_MODES[ghelperStatus.gpuMode] || GHELPER_GPU_MODES[0];
                      const GpuIcon = gpuMeta.icon;
                      const gpuLabel = t('topbar.ghelperGpu', { name: t(`ghelper.gpu.${ghelperStatus.gpuMode in GHELPER_GPU_MODES ? ghelperStatus.gpuMode : 0}`) });
                      return (
                        <button
                          type="button"
                          className={`topbar-ghelper-btn gpu-mode-${ghelperStatus.gpuMode}`}
                          style={{ '--gh-color': gpuMeta.color }}
                          aria-label={gpuLabel}
                          data-tooltip={gpuLabel}
                          onClick={(event) => {
                            event.stopPropagation();
                            suppressGHelperHudUntilRef.current = Date.now() + 6000;
                            playRoboSound('tap', islandSettings.soundEffects !== false);
                            window.twocode?.openGHelper?.();
                          }}
                        >
                          <GpuIcon size={13} strokeWidth={2.2} />
                        </button>
                      );
                    })()}
                  </div>
                  )}
                  <button
                    type="button"
                    className="topbar-mode-btn"
                    style={{ '--mode-color': activeModeOption.color }}
                    onClick={(event) => { event.stopPropagation(); setActiveTab('sleep'); setNotificationHistoryOpen(false); setShowMenu(false); }}
                    aria-label={t('topbar.openMode', { name: t(activeModeOption.labelKey) })}
                    title={`${t(activeModeOption.labelKey)} · ${activeModeSummary}`}
                  >
                    <ActiveModeIcon size={14} strokeWidth={2.2} />
                  </button>
                  <button
                    ref={notificationHistoryTriggerRef}
                    type="button"
                    className={`topbar-notifications-btn ${notificationHistoryOpen ? 'is-open' : ''} ${unreadNotificationCount ? 'has-unread' : ''} ${bellAbsorbPulse ? 'is-absorbing' : ''}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      playRoboSound('tap', islandSettings.soundEffects !== false);
                      openNotificationHistory();
                    }}
                    aria-label={unreadNotificationCount ? t('notif.historyUnreadAria', { count: unreadNotificationCount }) : t('notif.historyAria')}
                    aria-expanded={notificationHistoryOpen}
                    aria-controls="notification-history-panel"
                    title={t('notif.historyAria')}
                  >
                    <Bell size={14} strokeWidth={2} />
                    {unreadNotificationCount > 0 && <span className="notification-count-badge">{unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}</span>}
                  </button>
                </>
              )}
              {islandOverlay === 'all-apps' && (
                <button
                  type="button"
                  className="topbar-apps-manage-btn"
                  title={t('allApps.manageApps')}
                  aria-label={t('allApps.manageApps')}
                  onClick={(event) => {
                    event.stopPropagation();
                    playRoboSound('tap', islandSettings.soundEffects !== false);
                    window.twocode?.openSettingsWindow?.('apps');
                    setIslandOverlay(null);
                  }}
                >
                  <Plus size={14} strokeWidth={2.3} />
                </button>
              )}
              <button
                type="button"
                className={`topbar-dots-btn ${showMenu ? 'is-open' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  playRoboSound('tap', islandSettings.soundEffects !== false);
                  setShowMenu((s) => !s);
                  setNotificationHistoryOpen(false);
                  setQuitConfirming(false);
                }}
                title={t('common.menu')}
              >
                <MoreHorizontal size={16} />
              </button>
            </div>

            {/* ============================================================
                CONTROL CENTER `•••` POPOVER MENU
                ============================================================ */}
            {showMenu && (
              <ControlCenterMenuPopover
                volumePercent={volumePercent}
                isMuted={isMuted}
                onVolumeChange={handlePopoverVolumePreview}
                onVolumeCommit={handlePopoverVolumeCommit}
                onToggleMute={handlePopoverToggleMute}
                onVolumeDragStateChange={handlePopoverVolumeDragChange}
                updateState={updateState}
                quitConfirming={quitConfirming}
                langCode={langCode}
                t={t}
                onClose={() => {
                  setShowMenu(false);
                  setQuitConfirming(false);
                }}
                onOpenAllApps={() => {
                  playRoboSound('tap', islandSettings.soundEffects !== false);
                  setIslandOverlay('all-apps');
                  setShowMenu(false);
                }}
                onOpenCustomize={() => {
                  playRoboSound('tap', islandSettings.soundEffects !== false);
                  setIslandOverlay('customize-carousel');
                  setShowMenu(false);
                }}
                onOpenSettings={() => {
                  playRoboSound('tap', islandSettings.soundEffects !== false);
                  window.twocode?.openSettingsWindow?.('home');
                  setShowMenu(false);
                }}
                onCheckUpdates={async () => {
                  playRoboSound('tap', islandSettings.soundEffects !== false);
                  if (updateState.state === 'downloaded') {
                    window.twocode?.installUpdate?.();
                    return;
                  }
                  if (updateState.state === 'checking' || updateState.state === 'downloading') {
                    return;
                  }
                  setUpdateState((prev) => ({ ...prev, state: 'checking' }));
                  const res = await window.twocode?.checkForUpdates?.();
                  if (!res?.ok) {
                    setUpdateState((prev) => ({ ...prev, state: 'up-to-date' }));
                    setTimeout(() => {
                      setUpdateState((prev) => (prev.state === 'up-to-date' ? { ...prev, state: 'idle' } : prev));
                    }, 3000);
                  }
                }}
                onFoldIn={() => {
                  playRoboSound('tap', islandSettings.soundEffects !== false);
                  setShowMenu(false);
                  setIslandMode(resolvedCollapsedMode);
                }}
                onQuitClick={() => {
                  if (!quitConfirming) {
                    playRoboSound('tap', islandSettings.soundEffects !== false);
                    setQuitConfirming(true);
                  } else {
                    window.twocode?.quitApp();
                  }
                }}
              />
            )}
          </header>
          )}

          <ExpandedNotifCurtain
            visible={isExpandedCurtainVisible}
            items={expandedNotifStack}
            stayMs={expandedNotifStayMs}
            isPaused={isExpandedCurtainHovered}
            langCode={langCode}
            t={t}
            resolveBrand={resolveNotifBrand}
            resolvePresentation={resolveNotificationPresentation}
            renderAvatar={(item, accent, cardPresentation) => (
              <NotificationAvatar
                banner={item}
                brand={accent?.brand}
                presentation={cardPresentation}
                roboAppearance={islandSettings}
              />
            )}
            renderMiniIcon={(item, accent) => (
              <NotifBrandIcon
                brand={accent?.brand}
                logo={item.logo}
                appName={item.app}
                banner={item}
                roboAppearance={islandSettings}
              />
            )}
            renderText={(text) => <NotificationText text={text} />}
            onHoverChange={handleExpandedCurtainHoverChange}
            onOpenNotification={openNotification}
            onDismissNotification={handleDismissExpandedNotification}
            onCycleStack={handleCycleExpandedStack}
            onOpenHistory={handleOpenHistoryFromStack}
          />

          {notificationHistoryOpen && (
            <Suspense fallback={null}>
            <NotificationHistoryPanel
              panelRef={notificationHistoryPanelRef}
              items={notificationHistory}
              unreadCount={unreadNotificationCount}
              langCode={langCode}
              t={t}
              resolveBrand={resolveNotifBrand}
              resolvePresentation={resolveNotificationPresentation}
              formatTime={formatNotifTime}
              renderAvatar={(item, accent, cardPresentation) => (
                <NotificationAvatar
                  banner={item}
                  brand={accent.brand}
                  presentation={cardPresentation}
                  roboAppearance={islandSettings}
                />
              )}
              renderText={(text) => <NotificationText text={text} />}
              onOpenNotification={openNotification}
              onDeleteNotification={(id) => {
                setNotificationHistory((items) => items.filter((entry) => entry.id !== id));
              }}
              onClearAll={() => setNotificationHistory([])}
              onClose={() => setNotificationHistoryOpen(false)}
              onPreviewEnter={scheduleNotifPreview}
              onPreviewLeave={hideNotifPreview}
              onListScroll={hideNotifPreview}
            />
            </Suspense>
          )}

          {updateBanner && (
            <div className="island-update-pill" role="status">
              <span>
                {langCode === 'tr'
                  ? `Bedo v${updateBanner.version} hazır`
                  : `Bedo v${updateBanner.version} is ready`}
              </span>
              <div className="island-update-actions">
                <button
                  type="button"
                  className="island-update-btn"
                  onClick={() => window.twocode?.installUpdate?.()}
                >
                  {langCode === 'tr' ? 'Güncelle' : 'Update'}
                </button>
                <button
                  type="button"
                  className="island-update-close"
                  onClick={() => setUpdateBanner(null)}
                  aria-label="Kapat"
                >
                  <X size={12} />
                </button>
              </div>
            </div>
          )}

          {/* ============================================================
              OVERLAY 0: FILE DRAG-DROP 3-CARD TARGETS (Matches media_1794049683895_d176ec76.jpg)
              ============================================================ */}
          {focusGuardPrompt ? (
            <div className="focus-guard-island-overlay">
              <div className="focus-guard-breath-ring">
                <span>{focusGuardPrompt.secondsLeft > 0 ? focusGuardPrompt.secondsLeft : '✓'}</span>
              </div>
              <div className="focus-guard-copy">
                <strong>
                  {langCode === 'tr'
                    ? `${focusGuardPrompt.appLabel} açılıyor — bir an dur`
                    : `Opening ${focusGuardPrompt.appLabel} — pause for a moment`}
                </strong>
                <span>
                  {focusGuardPrompt.secondsLeft > 0
                    ? langCode === 'tr'
                      ? `Derin bir nefes al (${focusGuardPrompt.secondsLeft} sn)...`
                      : `Take a deep breath (${focusGuardPrompt.secondsLeft}s)...`
                    : langCode === 'tr'
                    ? 'Odakta kalmak ister misin?'
                    : 'Do you want to stay focused?'}
                </span>
              </div>
              <div className="focus-guard-actions">
                <button
                  type="button"
                  className="focus-guard-btn primary"
                  onClick={() => {
                    recordFocusGuardStat('turnedBack');
                    setFocusGuardPrompt(null);
                    setIslandMode(resolvedCollapsedMode);
                  }}
                >
                  {langCode === 'tr' ? 'Geri dön' : 'Turn back'}
                </button>
                <button
                  type="button"
                  className="focus-guard-btn ghost"
                  disabled={focusGuardPrompt.secondsLeft > 0}
                  onClick={() => {
                    const leaveMin = Number(islandSettingsRef.current?.focusGuardLeaveMin) || 5;
                    focusGuardCooldownRef.current[focusGuardPrompt.matchedKey] = Date.now() + leaveMin * 60 * 1000;
                    recordFocusGuardStat('openedAnyway');
                    setFocusGuardPrompt(null);
                    setIslandMode(resolvedCollapsedMode);
                  }}
                >
                  {langCode === 'tr'
                    ? `Yine de aç (${Number(islandSettingsRef.current?.focusGuardLeaveMin) || 5} dk)`
                    : `Open anyway (${Number(islandSettingsRef.current?.focusGuardLeaveMin) || 5}m)`}
                </button>
              </div>
            </div>
          ) : tourActive ? (
            <Suspense fallback={null}>
            <BedoTourOverlay
              open={tourActive}
              langCode={langCode}
              soundEffects={islandSettings.soundEffects !== false}
              outfit={islandSettings.outfit || 'None'}
              seasonalOutfits={Boolean(islandSettings.seasonalOutfits)}
              step={tourStep}
              onStepChange={setTourStep}
              onComplete={finishIslandTour}
              onSkip={finishIslandTour}
            />
            </Suspense>
          ) : showIslandWelcome ? (
            <div className="island-welcome-screen">
              <div className="island-welcome-glow" aria-hidden="true" />
              <div className="island-welcome-top">
                <div className="island-welcome-avatar">
                  <RoboEyes
                    mood="happy"
                    reaction="happy"
                    active={documentVisible && islandMode === 'expanded'}
                    trackCursor={true}
                    blinkingEnabled={true}
                    outfit={islandSettings.outfit || 'None'}
                    seasonalOutfits={false}
                    size="normal"
                  />
                </div>
                <div className="island-welcome-copy">
                  <span className="island-welcome-badge">
                    {langCode === 'tr' ? 'BEDO’YA HOŞ GELDİN' : 'WELCOME TO BEDO'}
                  </span>
                  <h3>
                    {langCode === 'tr'
                      ? 'Dinamik Adan Hazır'
                      : 'Your Dynamic Island Is Ready'}
                  </h3>
                  <p>
                    {langCode === 'tr'
                      ? 'Yapay zeka asistanın, odak sayacın, akıllı bildirimlerin ve kısayolların tek yerde.'
                      : 'Your AI companion, focus timer, smart notifications, and app shortcuts in one place.'}
                  </p>
                </div>
                <div className="island-welcome-lang">
                  {['Turkish', 'English'].map((lng) => (
                    <button
                      key={lng}
                      type="button"
                      className={islandSettings.language === lng ? 'active' : ''}
                      onClick={() => {
                        setIslandSettings((prev) => ({ ...prev, language: lng }));
                        window.twocode?.saveSettings?.({ language: lng });
                      }}
                    >
                      {lng === 'Turkish' ? 'TR' : 'EN'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="island-welcome-pills">
                <div className="island-welcome-pill" style={{ animationDelay: '0.06s' }}>
                  <strong>Ctrl+Alt+T</strong>
                  <span>{langCode === 'tr' ? 'Adayı Aç / Kapat' : 'Toggle Island'}</span>
                </div>
                <div className="island-welcome-pill" style={{ animationDelay: '0.14s' }}>
                  <strong>Ctrl+Alt+Space</strong>
                  <span>{langCode === 'tr' ? 'Bedo ile Konuş' : 'Talk to Bedo'}</span>
                </div>
                <div className="island-welcome-pill" style={{ animationDelay: '0.22s' }}>
                  <strong>{langCode === 'tr' ? 'Akıllı Odak' : 'Smart Focus'}</strong>
                  <span>{langCode === 'tr' ? 'Sayaç & Koruma' : 'Timer & Guard'}</span>
                </div>
              </div>

              <div className="island-welcome-actions">
                <button
                  type="button"
                  className="island-welcome-btn primary"
                  onClick={() => {
                    playRoboSound('happy', islandSettingsRef.current?.soundEffects !== false);
                    suppressHoverCollapseUntilRef.current = 0;
                    setShowIslandWelcome(false);
                    window.twocode?.saveSettings?.({ onboardingCompleted: true });
                    setIslandMode(resolvedCollapsedMode);
                  }}
                >
                  {langCode === 'tr' ? 'Hadi Başlayalım' : 'Get Started'}
                </button>
                <button
                  type="button"
                  className="island-welcome-btn ghost"
                  onClick={() => {
                    suppressHoverCollapseUntilRef.current = 0;
                    setShowIslandWelcome(false);
                    window.twocode?.saveSettings?.({ onboardingCompleted: true });
                    window.twocode?.openSettingsWindow?.('home');
                    setIslandMode(resolvedCollapsedMode);
                  }}
                >
                  {langCode === 'tr' ? 'Ayarları Aç' : 'Open Settings'}
                </button>
              </div>
            </div>
          ) : islandOverlay === 'all-apps' ? (
            <Suspense fallback={null}>
            <AllAppsOverlay
              shortcuts={shortcuts}
              activeTab={activeTab}
              currentMedia={currentMedia}
              timerRunning={timerRunning}
              now={now}
              islandSettings={islandSettings}
              langCode={langCode}
              t={t}
              onTapSound={() => playRoboSound('tap', islandSettings.soundEffects !== false)}
              onDismissMenu={() => setShowMenu(false)}
              onClose={() => setIslandOverlay(null)}
              onManageApps={() => {
                window.twocode?.openSettingsWindow?.('apps');
                setIslandOverlay(null);
              }}
              onOpenShortcut={(sc) => {
                triggerRoboReaction('app-open', 2, 1050);
                window.twocode?.openApp(sc);
                setIslandOverlay(null);
              }}
              onSelectBuiltIn={(appId) => {
                if (appId === 'music') {
                  setActiveTab('music');
                  setIslandOverlay(null);
                } else if (appId === 'drop') {
                  setActiveTab('drop');
                  setIslandOverlay(null);
                } else if (appId === 'robo') {
                  setActiveTab('robo');
                  setSelectedAiProvider('Bedo');
                  setIslandOverlay(null);
                  if (bedoStatus.paused) window.twocode?.bedoSetPaused?.(false);
                } else if (appId === 'timer') {
                  setActiveTab('timer');
                  setIslandOverlay(null);
                } else if (appId === 'notes') {
                  setActiveTab('notes');
                  setIslandOverlay(null);
                } else if (appId === 'cal') {
                  setActiveTab('cal');
                  setIslandOverlay(null);
                } else if (appId === 'mirror') {
                  setIslandOverlay('mirror');
                } else if (appId === 'settings') {
                  window.twocode?.openSettingsWindow?.('home');
                  setIslandOverlay(null);
                }
              }}
            />
            </Suspense>
          ) : islandOverlay === 'mirror' ? (
            <Suspense fallback={null}>
            <MirrorOverlay
              onClose={() => setIslandOverlay(null)}
              soundEnabled={islandSettings.soundEffects !== false}
              roboAppearance={{
                outfit: islandSettings.outfit || 'None',
                bodyColor: islandSettings.bodyColor || 'Night',
                eyeColorHex: islandSettings.eyeColorHex || '#ffffff',
                seasonalOutfits: Boolean(islandSettings.seasonalOutfits),
                countryCode: islandSettings.countryCode || 'AUTO',
                blinkingEnabled: islandSettings.blinkingEnabled !== false,
              }}
            />
            </Suspense>
          ) : (
            <>
              {/* MAIN TAB CONTENT AREA */}
              <main className="island-body" onClick={() => setShowMenu(false)}>
                {/* ============================================================
                    OVERLAY 2: CUSTOMIZE 4-LAYOUT CAROUSEL
                    Matches screenshot media_1794017528945_3ce66107.png
                    ============================================================ */}
                {islandOverlay === 'customize-carousel' ? (
                  <CustomizeCarousel
                    homeLayoutIndex={homeLayoutIndex}
                    onSelectIndex={setHomeLayoutIndex}
                    onClose={() => setIslandOverlay(null)}
                    onOpenClockCustomizer={() => {
                      playRoboSound('tap', islandSettings.soundEffects !== false);
                      setIslandOverlay(null);
                      setActiveTab('home');
                      setIsCustomizingClock(true);
                    }}
                    now={now}
                    renderDateTop={renderDateTop}
                    renderLayoutPreview={(previewId) => {
                      if (previewId === 'grid') {
                        return (
                          <GridHomeLayout
                            now={now}
                            currentMedia={currentMedia}
                            timerSeconds={timerSeconds}
                            timerRunning={timerRunning}
                            focusMinutes={focusMinutes}
                            agendaItems={agendaItems}
                            notesList={notesList}
                            bedoStatus={bedoStatus}
                            bedoMicLevel={bedoMicLevel}
                            roboMood={roboMood}
                            roboReaction={roboReaction}
                            islandSettings={islandSettings}
                            documentVisible={false}
                            islandMode="expanded"
                            langCode={langCode}
                            t={t}
                          />
                        );
                      }
                      if (previewId === 'dial') {
                        return (
                          <DialHomeLayout
                            now={now}
                            clockDisplay={clockDisplay}
                            clockColor={effectiveClockColor}
                            timerRunning={timerRunning}
                            timerSeconds={timerSeconds}
                            focusMinutes={focusMinutes}
                            currentMedia={currentMedia}
                            langCode={langCode}
                            t={t}
                          />
                        );
                      }
                      if (previewId === 'minimal') {
                        return (
                          <MinimalHomeLayout
                            clockDisplay={clockDisplay}
                            clockFontIndex={clockFontIndex}
                            clockColor={effectiveClockColor}
                            clockSizePercent={clockSizePercent}
                            timerRunning={timerRunning}
                            timerSeconds={timerSeconds}
                            currentMedia={currentMedia}
                          />
                        );
                      }
                      return (
                        <div className="home-view is-layout-clock">
                          <HeroClock
                            timeStr={clockDisplay.time}
                            suffix={clockDisplay.suffix}
                            fontIndex={clockFontIndex}
                            color={effectiveClockColor}
                            sizePercent={clockSizePercent}
                          />
                          <div className="home-cards-row">
                            <div className={`home-card jobs-card bedo-home-card ${bedoStatus.paused ? 'is-sleeping' : ''}`}>
                              <div className="bedo-home-orb" aria-hidden="true">
                                <RoboEyes
                                  mood={bedoStatus.paused ? 'sleepy' : roboMood}
                                  reaction={roboReaction}
                                  micLevel={bedoMicLevel}
                                  showMouth={true}
                                  size="mini"
                                  trackCursor={false}
                                  blinkingEnabled={false}
                                  outfit={islandSettings.outfit || 'None'}
                                  seasonalOutfits={Boolean(islandSettings.seasonalOutfits)}
                    countryCode={islandSettings.countryCode || 'AUTO'}
                                  active={false}
                                />
                              </div>
                              <div className="home-card-meta">
                                <strong className="bedo-home-name">Bedo</strong>
                                <span className="home-card-sub bedo-home-status">
                                  {bedoStatus.paused ? (langCode === 'tr' ? 'Uyku Modu' : 'Sleep Mode') : (langCode === 'tr' ? 'Hazır' : 'Ready')}
                                </span>
                              </div>
                              <span className="bedo-home-chevron" aria-hidden="true">
                                <ChevronRight size={14} strokeWidth={2.1} />
                              </span>
                            </div>
                            <div className={`home-card media-mini-card ${musicAccent.hasColor ? 'tinted-media-card' : ''} ${!currentMedia.hasSession ? 'is-nothing-playing' : ''}`}>
                              {currentMedia.thumbnail ? (
                                <img src={currentMedia.thumbnail} alt="" className="mini-card-cover" />
                              ) : (
                                <div className="mini-card-cover crimson-placeholder-cover" />
                              )}
                              <div className="home-card-meta truncate">
                                <strong className="home-card-title">{currentMedia.title}</strong>
                                {currentMedia.hasSession && currentMedia.artist && (
                                  <span className="home-card-sub">{currentMedia.artist}</span>
                                )}
                              </div>
                              <span className={`circle-white-btn ${!currentMedia.hasSession ? 'nothing-play-btn' : ''}`}>
                                {currentMedia.isPlaying ? (
                                  <Pause size={13} fill="currentColor" color="currentColor" strokeWidth={2.2} />
                                ) : (
                                  <Play size={13} fill="currentColor" color="currentColor" strokeWidth={2.2} style={{ marginLeft: 1 }} />
                                )}
                              </span>
                            </div>
                            <div className="home-card focus-mini-card">
                              <div className="home-card-meta">
                                <strong className="home-card-big mono">{formatTimerBig(timerSeconds)}</strong>
                                <span className="home-card-sub">{t('home.focusLabel')}</span>
                              </div>
                              <span className="circle-white-btn">
                                {timerRunning ? (
                                  <Pause size={14} fill="currentColor" color="currentColor" strokeWidth={2.2} />
                                ) : (
                                  <Play size={14} fill="currentColor" color="currentColor" strokeWidth={2.2} style={{ marginLeft: 1 }} />
                                )}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                    playTap={() => playRoboSound('tap', islandSettings.soundEffects !== false)}
                    t={t}
                  />
                ) : (
                  <div key={activeTab} className="tab-stage-enter">
                    {/* ============================================================
                        1. HOME TAB (Supports Clock / Grid / Dial / Minimal + Clock Customizer)
                        ============================================================ */}
                    {activeTab === 'home' && (
                      <HomeTabView
                        activeTab={activeTab}
                        agendaItems={agendaItems}
                        appContext={appContext}
                        bedoMicLevel={bedoMicLevel}
                        bedoStatus={bedoStatus}
                        clock24Hour={clock24Hour}
                        clockColor={clockColor}
                        clockDisplay={clockDisplay}
                        clockFontIndex={clockFontIndex}
                        clockSizePercent={clockSizePercent}
                        currentLayoutId={currentLayoutId}
                        currentMedia={currentMedia}
                        documentVisible={documentVisible}
                        effectiveClockColor={effectiveClockColor}
                        focusMinutes={focusMinutes}
                        formatTimerBig={formatTimerBig}
                        handleLaunchMusicService={handleLaunchMusicService}
                        handleOpenMediaSource={handleOpenMediaSource}
                        handlePlayPause={handlePlayPause}
                        handleSelectTextFont={handleSelectTextFont}
                        isCustomizingClock={isCustomizingClock}
                        islandMode={islandMode}
                        islandSettings={islandSettings}
                        langCode={langCode}
                        lastBedoWakeAtRef={lastBedoWakeAtRef}
                        musicAccent={musicAccent}
                        notesList={notesList}
                        now={now}
                        pythonBootstrapStatus={pythonBootstrapStatus}
                        roboMood={roboMood}
                        roboReaction={roboReaction}
                        setActiveTab={setActiveTab}
                        setClock24Hour={setClock24Hour}
                        setClockColor={setClockColor}
                        setClockFontIndex={setClockFontIndex}
                        setClockSizePercent={setClockSizePercent}
                        setFocusMinutes={setFocusMinutes}
                        setIsCustomizingClock={setIsCustomizingClock}
                        setIslandOverlay={setIslandOverlay}
                        setRoboMood={setRoboMood}
                        setSelectedAiProvider={setSelectedAiProvider}
                        setShowMusicServicePicker={setShowMusicServicePicker}
                        setTimerRunning={setTimerRunning}
                        setTimerSeconds={setTimerSeconds}
                        setUserPickedClockColor={setUserPickedClockColor}
                        showMusicServicePicker={showMusicServicePicker}
                        t={t}
                        textFontIndex={textFontIndex}
                        timerRunning={timerRunning}
                        timerSeconds={timerSeconds}
                        triggerRoboReaction={triggerRoboReaction}
                        userPickedClockColor={userPickedClockColor}
                      />
                    )}

                    {activeTab === 'drop' && <Suspense fallback={null}><DropShareTab /></Suspense>}

                    {/* ============================================================
                        2. CODEX / CLAUDE TAB
                        ============================================================ */}
                    {activeTab === 'code' && (
                      <CodeTabView
                        islandSettings={islandSettings}
                        activeThinkingCount={activeThinkingCount}
                        t={t}
                        jobsToday={jobsToday}
                        agentBreakdown={agentBreakdown}
                        pendingApproval={pendingApproval}
                        handleApprovalDecision={handleApprovalDecision}
                        agentIntegration={agentIntegration}
                        selectedAgentJob={selectedAgentJob}
                        setSelectedAgentJobId={setSelectedAgentJobId}
                        agentFilter={agentFilter}
                        setAgentFilter={setAgentFilter}
                        copiedAgentJobId={copiedAgentJobId}
                        setCopiedAgentJobId={setCopiedAgentJobId}
                        filteredAgentJobs={filteredAgentJobs}
                        agentNowTick={agentNowTick}
                      />
                    )}

                    {/* ============================================================
                        3. MUSIC TAB (Live Cover Art + Karaoke Lyrics + Dynamic Color)
                        ============================================================ */}
                    {activeTab === 'music' && (
                      <MusicTabView
                        currentMedia={currentMedia}
                        active={islandMode === 'expanded' && activeTab === 'music'}
                        hasSyncedLyrics={hasSyncedLyrics}
                        hasAvailableLyrics={Boolean(
                          currentMedia.hasSession &&
                          (currentMedia.lyrics || []).length > 0 &&
                          activeLyricIndex !== -1
                        )}
                        lyricsEnabled={islandSettings.lyricsEnabled !== false}
                        onToggleLyrics={() => {
                          const next = islandSettings.lyricsEnabled === false;
                          setIslandSettings((prev) => ({ ...prev, lyricsEnabled: next }));
                          window.twocode?.saveSettings?.({ lyricsEnabled: next });
                        }}
                        activeLyricIndex={activeLyricIndex}
                        primaryLine={primaryLine}
                        secondaryLine={secondaryLine}
                        showMusicServicePicker={showMusicServicePicker}
                        setShowMusicServicePicker={setShowMusicServicePicker}
                        showPlayOnPopover={showPlayOnPopover}
                        setShowPlayOnPopover={setShowPlayOnPopover}
                        onOpenMediaSource={handleOpenMediaSource}
                        onLaunchMusicService={handleLaunchMusicService}
                        onPrev={handlePrev}
                        onPlayPause={handlePlayPause}
                        onNext={handleNext}
                        onSeek={handleSeek}
                        onInteractionStart={() => {
                          suppressHoverCollapseUntilRef.current = Date.now() + 2000;
                        }}
                        soundEffectsEnabled={islandSettings.soundEffects !== false}
                        t={t}
                      />
                    )}

                    {/* ============================================================
                        4. ROBO TAB
                        ============================================================ */}
                    {activeTab === 'robo' && (
                      <RoboTabView
                        bedoMicLevel={bedoMicLevel}
                        bedoStatus={bedoStatus}
                        bedoUserTranscript={bedoUserTranscript}
                        bedoWebcamFrame={bedoWebcamFrame}
                        documentVisible={documentVisible}
                        islandMode={islandMode}
                        islandModeRef={islandModeRef}
                        islandSettings={islandSettings}
                        langCode={langCode}
                        lastVisionContextRef={lastVisionContextRef}
                        operatorActive={operatorActive}
                        operatorState={operatorState}
                        operatorStateRef={operatorStateRef}
                        pendingBuddyImage={pendingBuddyImage}
                        pythonBootstrapStatus={pythonBootstrapStatus}
                        roboLoading={roboLoading}
                        roboMood={roboMood}
                        roboQuestion={roboQuestion}
                        roboReaction={roboReaction}
                        roboReply={roboReply}
                        roboResearchState={roboResearchState}
                        roboStreaming={roboStreaming}
                        setBedoStatus={setBedoStatus}
                        setBedoUserTranscript={setBedoUserTranscript}
                        setIslandMode={setIslandMode}
                        setIslandSettings={setIslandSettings}
                        setOperatorState={setOperatorState}
                        setPendingBuddyImage={setPendingBuddyImage}
                        setRoboQuestion={setRoboQuestion}
                        setRoboReply={setRoboReply}
                        setSelectedAiProvider={setSelectedAiProvider}
                        setSystemMicMuted={setSystemMicMuted}
                        setVoiceSteerActive={setVoiceSteerActive}
                        submitRoboPrompt={submitRoboPrompt}
                        systemMicMuted={systemMicMuted}
                        t={t}
                        triggerRoboReaction={triggerRoboReaction}
                      />
                    )}

                    {/* ============================================================
                        5. FOCUS TAB
                        ============================================================ */}
                    {activeTab === 'timer' && (
                      <Suspense fallback={null}>
                      <FocusTabView
                        timerSeconds={timerSeconds}
                        focusMinutes={focusMinutes}
                        timerRunning={timerRunning}
                        isDraggingRuler={isDraggingRuler}
                        rulerRef={rulerRef}
                        clockFontIndex={clockFontIndex}
                        isLightTheme={islandSettings.theme === 'light'}
                        formattedTime={formatTimerBig(timerSeconds)}
                        doneAtTimeStr={doneAtTimeStr}
                        onAdd5Min={() => {
                          playRoboSound('tap', islandSettings.soundEffects !== false);
                          setFocusMinutes((m) => Math.min(60, m + 5));
                          setTimerSeconds((s) => Math.min(60 * 60, s + 5 * 60));
                        }}
                        onStop={() => {
                          playRoboSound('tap', islandSettings.soundEffects !== false);
                          setTimerRunning(false);
                          setTimerSeconds(focusMinutes * 60);
                        }}
                        onToggleRun={() => {
                          if (timerRunning) {
                            playRoboSound('tap', islandSettings.soundEffects !== false);
                            setTimerRunning(false);
                          } else {
                            playRoboSound('focused', islandSettings.soundEffects !== false);
                            setTimerRunning(true);
                          }
                        }}
                        onRulerMouseDown={(e) => {
                          setIsDraggingRuler(true);
                          updateRulerMinutes(e.clientX);
                        }}
                        t={t}
                      />
                      </Suspense>
                    )}

                    {/* ============================================================
                        6. MODES TAB
                        ============================================================ */}
                    {activeTab === 'sleep' && (
                      <ModesTabView
                        activeMode={activeMode}
                        rulesByMode={modePrefs.rulesByMode}
                        onSelectMode={handleSelectMode}
                        onToggleRule={handleToggleModeRule}
                        onOpenFocusGuardSettings={() => window.twocode?.openSettingsWindow?.('focusguard')}
                        focusGuardApps={islandSettings.focusGuardApps}
                        focusGuardCustom={islandSettings.focusGuardCustom}
                        focusMinutes={focusMinutes}
                        settingsDnd={islandSettings.doNotDisturb === true}
                        settingsNotificationsOff={islandSettings.windowsNotifications === false}
                        settingsFocusGuardEnabled={islandSettings.focusGuardEnabled === true}
                        onClearRestrictions={clearNotificationRestrictions}
                        t={t}
                      />
                    )}

                    {/* ============================================================
                        8. CLIPS TAB (Minimal Glassmorphism + Image & Text Clips)
                        ============================================================ */}
                    {activeTab === 'clips' && (
                      <ClipsTabView
                        clipPreview={clipPreview}
                        setClipPreview={setClipPreview}
                        t={t}
                        handleCopyClip={handleCopyClip}
                        copiedId={copiedId}
                        clipsFilter={clipsFilter}
                        setClipsFilter={setClipsFilter}
                        clips={clips}
                        setClips={setClips}
                      />
                    )}

                    {/* ============================================================
                        9. NOTE TAB (Minimal Glassmorphism Pockets)
                        ============================================================ */}
                    {activeTab === 'notes' && (
                      <NotesCanvasView
                        notesList={notesList}
                        activeNote={activeNote}
                        activeNoteIndex={activeNoteIndex}
                        setActiveNoteIndex={setActiveNoteIndex}
                        onAddNote={addNotePocket}
                        onDeleteNote={deleteActiveNotePocket}
                        onDeleteNoteAt={deleteNotePocketAt}
                        onUpdateActiveNote={updateActiveNote}
                        onHandleFiles={handleNoteFiles}
                        onHandlePaste={handleNotePaste}
                        onRemoveAttachment={removeNoteAttachment}
                        onCopyAttachment={copyNoteAttachment}
                        noteSummaryOpen={noteSummaryOpen}
                        setNoteSummaryOpen={setNoteSummaryOpen}
                        notePreviewAtt={notePreviewAtt}
                        setNotePreviewAtt={setNotePreviewAtt}
                        noteDragOver={noteDragOver}
                        setNoteDragOver={setNoteDragOver}
                        noteCopied={noteCopied}
                        onCopyText={(text) => {
                          if (!text) return;
                          if (window.twocode?.copyText) {
                            window.twocode.copyText(text);
                          } else {
                            navigator.clipboard?.writeText?.(text).catch(() => {});
                          }
                          setNoteCopied(true);
                          setTimeout(() => setNoteCopied(false), 1200);
                        }}
                        noteAttCopiedId={noteAttCopiedId}
                        noteTextareaRef={noteTextareaRef}
                        noteFileInputRef={noteFileInputRef}
                        noteImageInputRef={noteImageInputRef}
                        suppressHoverCollapseUntilRef={suppressHoverCollapseUntilRef}
                        t={t}
                      />
                    )}

                    {/* ============================================================
                        10. AGENDA TAB
                        ============================================================ */}
                    {activeTab === 'cal' && (
                      <Suspense fallback={null}>
                      <AgendaCalendar
                        events={agendaItems}
                        onAddEvent={handleAddAgendaEvent}
                        onDeleteEvent={handleDeleteAgendaEvent}
                        onToggleEvent={handleToggleAgendaEvent}
                      />
                      </Suspense>
                    )}
                    {activeTab === 'perf' && islandMode === 'expanded' && <Suspense fallback={null}><PerfMonitorTab /></Suspense>}
                    {/* ============================================================
                        11. MAIL TAB
                        ============================================================ */}
                    {activeTab === 'inbox' && (
                      <div className="mail-workspace">
                        <section className="mail-main-panel">
                          <header className="mail-main-header">
                            <nav className="mail-folder-list" aria-label={t('mail.categoriesAria')}>
                              {MAIL_FOLDERS.map((folder) => {
                                const FolderIcon = folder.icon;
                                const count = Number(mailCounts[folder.countKey]) || 0;
                                return (
                                  <button key={folder.id} type="button" className={`mail-folder-btn ${mailCategory === folder.id ? 'active' : ''}`} onClick={() => setMailCategory(folder.id)} aria-current={mailCategory === folder.id ? 'page' : undefined}>
                                    <FolderIcon size={15} strokeWidth={1.9} />
                                    <span>{t(`mail.${folder.id}`)}</span>
                                    {count > 0 && <small>{count > 99 ? '99+' : count}</small>}
                                  </button>
                                );
                              })}
                            </nav>
                            <div className="mail-header-actions">
                              <span className={`mail-connection-state ${mailIsConnected ? 'connected' : ''}`} title={mailIsConnected ? t('mail.gmailConnected') : t('mail.gmailNotConnected')} aria-label={mailIsConnected ? t('mail.gmailConnected') : t('mail.gmailNotConnected')}><i /></span>
                              <button type="button" className="mail-open-gmail" title={t('mail.openGmail')} aria-label={t('mail.openGmail')} onClick={() => window.twocode?.openExternal(currentMailFolder.url)}><ExternalLink size={15} /></button>
                              <button type="button" className="mail-compose-btn" title={t('mail.compose')} aria-label={t('mail.compose')} onClick={() => window.twocode?.openExternal('https://mail.google.com/mail/u/0/#compose')}><Plus size={17} /></button>
                            </div>
                          </header>

                          <div className="mail-message-list">
                            {visibleMailItems.length > 0 ? visibleMailItems.map((item, index) => {
                              const sender = item.from || item.sender || t('mail.unknownSender');
                              const mailId = String(item.id || '');
                              const hasThreadId = Boolean(mailId && !/^(m_|mail_count_bump|row_)/i.test(mailId));
                              const messageUrl = hasThreadId ? `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(mailId)}` : currentMailFolder.url;
                              return (
                                <button key={mailId || `${sender}-${item.subject}-${index}`} type="button" className="mail-message-row" aria-label={`${sender}: ${item.subject || t('mail.noSubject')}`} onClick={() => window.twocode?.openExternal(messageUrl)}>
                                  <span className="mail-sender-avatar">
                                    {(item.senderPhoto || item.profileImage) ? <img src={item.senderPhoto || item.profileImage} alt="" onError={(event) => { event.currentTarget.style.display = 'none'; }} /> : sender.trim().charAt(0).toLocaleUpperCase(locale)}
                                  </span>
                                  <span className="mail-message-copy">
                                    <span className="mail-message-topline"><strong>{sender}</strong><time className="clock-number-text">{item.time || t('common.today')}</time></span>
                                    <span className="mail-message-subject">{item.subject || t('mail.noSubject')}</span>
                                    <small>{item.snippet || ' '}</small>
                                  </span>
                                  <ExternalLink className="mail-message-open-icon" size={13} />
                                </button>
                              );
                            }) : (
                              <div className="mail-empty-state">
                                <span className="mail-empty-icon"><CurrentMailFolderIcon size={18} /></span>
                                <strong>{!mailIsConnected ? t('mail.connectGmail') : mailCategory !== 'primary' ? t('mail.noMessagesInFolder') : t('mail.inboxEmpty')}</strong>
                                {!mailIsConnected ? <button type="button" onClick={() => window.twocode?.openSettingsWindow?.('connections')} aria-label={t('mail.connectGmail')}><ExternalLink size={14} /></button> : mailCategory !== 'primary' ? <button type="button" onClick={() => window.twocode?.openExternal(currentMailFolder.url)} aria-label={t('mail.viewInGmail')}><ExternalLink size={14} /></button> : null}
                              </div>
                            )}
                          </div>
                        </section>
                      </div>
                    )}
                  </div>
                )}
              </main>

              {/* BOTTOM NAVIGATION DOCK */}
              <footer className="island-dock" ref={dockRef}>
                <nav className="dock-tabs" ref={dockTabsRef} aria-label={t('dock.modesAria')}>
                  <div
                    className={`dock-liquid-bubble ${dockBubble.visible ? 'is-visible' : ''}`}
                    style={{
                      width: `${dockBubble.width}px`,
                      transform: `translate3d(${dockBubble.left}px, 0, 0)`,
                    }}
                    aria-hidden="true"
                  />
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id && !islandOverlay;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`dock-tab-btn ${isActive ? 'is-active' : ''}`}
                        onClick={() => {
                          playRoboSound('tap', islandSettings.soundEffects !== false);
                          setIslandOverlay(null);
                          setActiveTab(item.id);
                          if (item.id === 'robo' && bedoStatus.paused) {
                            window.twocode?.bedoSetPaused?.(false);
                          }
                        }}
                        title={item.label}
                      >
                        <Icon size={14} strokeWidth={2} />
                        {isActive && <span className="dock-tab-label">{item.label}</span>}
                        {item.badge && <span className="dock-tab-badge">{item.badge}</span>}
                      </button>
                    );
                  })}
                </nav>

                {islandSettings.showAppsInDock !== false && (
                  <>
                    <span className="dock-divider" aria-hidden="true" />
                    <DockShortcutsPill
                      shortcuts={shortcuts}
                      setShortcuts={setShortcuts}
                      dockRef={dockRef}
                      navTabCount={navItems.length}
                      onPersistShortcuts={(latest) => {
                        window.twocode?.saveSettings?.({ apps: latest });
                      }}
                      onOpenApp={(sc) => {
                        triggerRoboReaction('app-open', 2, 1050);
                        window.twocode?.openApp(sc);
                        if (islandSettings.closeIslandOnAppOpen) {
                          setShowMenu(false);
                          setNotificationHistoryOpen(false);
                          setIslandMode(resolvedCollapsedMode);
                        }
                      }}
                      onAddShortcut={handleAddShortcut}
                      addTooltip={t('dock.addAppTooltip')}
                    />
                  </>
                )}
              </footer>
            </>
          )}
            </>
          )}
        </div>
      </div>

      {/* Unified Liquid Depth Stack when 2+ notifications arrive while collapsed */}
      <NotifDepthStack
        visible={islandMode === 'notif-toast' && toastNotifStack.length > 1}
        items={toastNotifStack}
        primaryWidth={dynamicNotifToastWidth}
        primaryHeight={dynamicNotifToastHeight}
        islandScale={computedIslandScale}
        islandStyle={islandSettings.islandStyle}
        isExpandedStack={isNotifStackHovered && toastNotifStack.length > 1}
        langCode={langCode}
        t={t}
        resolveBrand={resolveNotifBrand}
        resolvePresentation={resolveNotificationPresentation}
        renderAvatar={(item, accent, cardPresentation) => (
          <NotificationAvatar
            banner={item}
            brand={accent?.brand}
            presentation={cardPresentation}
            roboAppearance={islandSettings}
          />
        )}
        renderText={(text) => <NotificationText text={text} />}
        onHoverChange={handleToastStackHoverChange}
        onOpenNotification={openNotification}
        onDismissNotification={handleDismissToastNotification}
        onOpenHistory={handleOpenHistoryFromStack}
      />

      {/* Modern Sleek Global Tooltip */}
      <div
        className={`modern-tooltip-portal is-${tooltipState.placement} ${tooltipState.visible ? 'is-visible' : 'is-hidden'
          }`}
        style={{
          left: Math.max(70, Math.min(window.innerWidth - 70, tooltipState.x)),
          top: tooltipState.y,
        }}
        aria-hidden="true"
      >
        <div className="modern-tooltip-bubble">
          {renderTooltipContent(tooltipState.text)}
        </div>
      </div>

      {/* Notification History Full-Message Hover Preview */}
      <div
        className={`notif-history-preview-portal is-${notifPreview.placement} ${notifPreview.visible ? 'is-visible' : 'is-hidden'}`}
        style={{
          left: notifPreview.x,
          top: notifPreview.y,
          width: notifPreview.width,
          maxHeight: notifPreview.maxHeight,
          '--notif-accent-rgb': notifPreview.accentRgb,
          '--notif-accent-hex': notifPreview.accentHex,
        }}
        aria-hidden="true"
      >
        <div className="notif-history-preview-card">
          <div className="notif-history-preview-header">
            <span className="notif-history-preview-title">
              <NotificationText text={notifPreview.title} />
            </span>
            {notifPreview.time && (
              <span className="notif-history-preview-time">{notifPreview.time}</span>
            )}
          </div>
          {notifPreview.body && (
            <div className="notif-history-preview-body">
              <NotificationText text={notifPreview.body} />
            </div>
          )}
        </div>
      </div>
    </div>
    </LanguageProvider>
  );
}
