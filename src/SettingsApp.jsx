import SettingsClock from './components/settings/SettingsClock.jsx';
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import Welcome from './components/onboarding/Welcome';
import SettingsHome from './components/settings/SettingsHome';
import PersonalizationPage from './components/wardrobe/PersonalizationPage';
import RoboMarkdown from './RoboMarkdown';
import {
  Home,
  Plug,
  MessageSquare,
  Clock,
  Trash2,
  Scan,
  PenSquare,
  ListFilter,
  LayoutGrid,
  Bot,
  User,
  SlidersHorizontal,
  Bell,
  PanelTop,
  Shield,
  Newspaper,
  Heart,
  Sun,
  Check,
  ExternalLink,
  Play,
  Search,
  Ban,
  Crown,
  Lock,
  Download,
  Copy,
  Minus,
  Square,
  X,
  Eye,
  EyeOff,
  Type,
  Monitor,
  Link2,
  RefreshCw,
  Mic,
  Volume2,
  Power,
  ArrowUp,
  ArrowDown,
  Plus,
  Gauge,
  Gamepad2,
  Zap,
} from 'lucide-react';
import './settings.css';
import { useSettingsMotion } from './components/settings/useSettingsMotion';
import './components/settings-stability/settings-compositor-stability.css';
import { playNotifSound } from './sounds';
import {
  applyTypographyTokens,
  CLOCK_FONT_OPTIONS,
  CLOCK_STORAGE_KEY,
  DEFAULT_CLOCK_FONT_INDEX,
  DEFAULT_TEXT_FONT_INDEX,
  getClockFontOption,
  getTextFontOption,
  readTypographyPreferences,
  resolveStoredFontIndex,
  TEXT_FONT_OPTIONS,
  TYPOGRAPHY_STORAGE_KEY,
} from './typography';
import { LanguageProvider, createTranslator, getLocale, languageLabel, normalizeLanguage } from './i18n';
import { RELEASES } from './releases/releasesData.mjs';
import { hasUnseenRelease, resolveActiveRelease } from './releases/releaseState.mjs';
import WhatsNewModal, { WhatsNewPage } from './components/whats-new/WhatsNewModal';
import SidebarBrandHeader from './components/settings-brand/SidebarBrandHeader';
import SidebarFooterCard from './components/settings-brand/SidebarFooterCard';
import { applyThemeToDocument, readStoredTheme } from './theme/theme';
import { normalizeSeeThrough, resolveGlassStyle } from './theme/themeState.mjs';
import WardrobeView from './components/wardrobe/WardrobeView.jsx';
import { SidebarThemeToggleButton } from './components/theme/ThemeSelector';
import PerformancePage from './components/settings/PerformancePage';
import GameOptimizationPage from './components/settings/GameOptimizationPage';
import AppsPage from './components/settings/AppsPage';
import BedoChatPage from './components/settings/BedoChatPage';
import AiChatPage from './components/settings/AiChatPage';
import ConnectionsPage from './components/settings/ConnectionsPage';
import FocusGuardPage from './components/settings/FocusGuardPage';
import IslandAppearancePage from './components/settings/IslandAppearancePage';
import NotificationsPage from './components/settings/NotificationsPage';
import TypographyPage from './components/settings/TypographyPage';
import GeneralPage from './components/settings/GeneralPage';
import {
  DEFAULT_SETTINGS,
  PAGE_HEADERS,
  NOTIFICATION_ITEMS,
  BODY_COLOR_HEX,
} from './components/settings/SettingsShared';

export default function SettingsApp() {
  const [activePage, setActivePage] = useState(() => {
    try {
      const paramTab = new URLSearchParams(window.location.search).get('tab');
      if (paramTab === 'whats-new') return 'news';
      if (paramTab && PAGE_HEADERS[paramTab]) return paramTab;
    } catch {}
    return 'home';
  });
  const pageMotionRefs = useSettingsMotion(activePage);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [onboardingStep, setOnboardingStep] = useState(1);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [textFontIndex, setTextFontIndex] = useState(() => readTypographyPreferences().textFontIndex);
  const [numberFontIndex, setNumberFontIndex] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(CLOCK_STORAGE_KEY) || '{}');
      return resolveStoredFontIndex(stored, CLOCK_FONT_OPTIONS, DEFAULT_CLOCK_FONT_INDEX, 'fontId', 'fontIndex');
    } catch {
      return DEFAULT_CLOCK_FONT_INDEX;
    }
  });
  const [now, setNow] = useState(new Date());
  const [fgCustomDraft, setFgCustomDraft] = useState('');
  const [fgStats, setFgStats] = useState(() => {
    try {
      const todayKey = new Date().toISOString().slice(0, 10);
      const raw = JSON.parse(localStorage.getItem('twocode_focus_guard_stats') || '{}');
      return raw.date === todayKey ? { turnedBack: Number(raw.turnedBack || 0), openedAnyway: Number(raw.openedAnyway || 0) } : { turnedBack: 0, openedAnyway: 0 };
    } catch {
      return { turnedBack: 0, openedAnyway: 0 };
    }
  });

  useEffect(() => {
    setFgCustomDraft(settings.focusGuardCustom || '');
  }, [settings.focusGuardCustom]);

  const [installedApps, setInstalledApps] = useState([]);
  const [installedAppsLoading, setInstalledAppsLoading] = useState(false);
  const [fgAppQuery, setFgAppQuery] = useState('');
  const [pythonBootstrap, setPythonBootstrap] = useState({ state: 'idle', detail: '' });
  const [gameModeLive, setGameModeLive] = useState(false);

  useEffect(() => {
    window.twocode?.isGameModeActive?.().then((active) => setGameModeLive(Boolean(active))).catch(() => {});
    const unsub = window.twocode?.onGameModeChange?.((active) => setGameModeLive(Boolean(active)));
    return () => { if (typeof unsub === 'function') unsub(); };
  }, []);

  const loadInstalledApps = async (forceRefresh = false) => {
    if (!window.twocode?.getInstalledApps) return;
    setInstalledAppsLoading(true);
    try {
      const list = await window.twocode.getInstalledApps({ forceRefresh });
      setInstalledApps(Array.isArray(list) ? list : []);
    } catch {
      setInstalledApps([]);
    } finally {
      setInstalledAppsLoading(false);
    }
  };

  useEffect(() => {
    if ((activePage === 'apps' || activePage === 'focusguard') && installedApps.length === 0 && !installedAppsLoading) {
      loadInstalledApps(false);
    }
  }, [activePage]);
  const [liveMedia, setLiveMedia] = useState({ hasSession: false });
  const [aiHistory, setAiHistory] = useState({
    codexJobs: [],
    claudeJobs: [],
    jobsToday: 0,
  });
  const [agentIntegration, setAgentIntegration] = useState({
    codexInstalled: false,
    antigravityInstalled: false,
    claudeInstalled: false,
    codexConnected: false,
    antigravityConnected: false,
    claudeConnected: false,
    antigravityIdePath: '',
  });
  const [agentIntegrationBusy, setAgentIntegrationBusy] = useState(false);
  const [agentIntegrationMessage, setAgentIntegrationMessage] = useState('');
  const [ghelperStatus, setGhelperStatus] = useState({ installed: false, running: false });
  const [ghelperBusy, setGhelperBusy] = useState(false);
  const [ghelperMessage, setGhelperMessage] = useState('');

  // Inputs for Apps page
  const [activitySearch, setActivitySearch] = useState('');
  const [pageSearch, setPageSearch] = useState('');
  useEffect(() => { setPageSearch(''); }, [activePage]);
  const [roboNameDraft, setRoboNameDraft] = useState('Bedo');
  const [selectedNotifItem, setSelectedNotifItem] = useState('Claude is done');
  const [accountEmail, setAccountEmail] = useState('');
  const [accountPass, setAccountPass] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);
  const [keyVerify, setKeyVerify] = useState({});
  const [bedoChatHistory, setBedoChatHistory] = useState([]);
  const [selectedChatSessionId, setSelectedChatSessionId] = useState(null);
  const [isNewChatDraft, setIsNewChatDraft] = useState(false);
  const [chatHistorySearch, setChatHistorySearch] = useState('');
  const [chatHistoryFilter, setChatHistoryFilter] = useState('all');
  const [chatComposerText, setChatComposerText] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [chatPendingUserText, setChatPendingUserText] = useState('');
  const [chatStreamingReply, setChatStreamingReply] = useState('');
  const [chatResearchState, setChatResearchState] = useState(null);
  const [chatSendError, setChatSendError] = useState('');
  const [chatProviderChoice, setChatProviderChoice] = useState('auto');
  const [copiedChatId, setCopiedChatId] = useState(null);
  const [confirmClearChat, setConfirmClearChat] = useState(false);
  const [expandedChatIds, setExpandedChatIds] = useState({});
  const chatThreadScrollRef = useRef(null);

  const verifyProviderKey = async (provider, rawKey) => {
    const apiKey = String(rawKey || '').trim();
    if (!apiKey) {
      setKeyVerify((prev) => ({ ...prev, [provider]: null }));
      return;
    }
    setKeyVerify((prev) => ({ ...prev, [provider]: { state: 'checking', detail: '' } }));
    try {
      const res = await window.twocode?.validateApiKey?.({ provider, apiKey });
      if (res?.ok) {
        setKeyVerify((prev) => ({ ...prev, [provider]: { state: 'ok', detail: '' } }));
      } else {
        setKeyVerify((prev) => ({
          ...prev,
          [provider]: {
            state: 'error',
            detail:
              res?.detail ||
              (res?.reason === 'network'
                ? (langCode === 'tr' ? 'Ağ bağlantısı kurulamadı.' : 'Network connection failed.')
                : (langCode === 'tr' ? 'Anahtar sağlayıcı tarafından reddedildi.' : 'Key was rejected by provider.')),
          },
        }));
      }
    } catch {
      setKeyVerify((prev) => ({
        ...prev,
        [provider]: { state: 'error', detail: langCode === 'tr' ? 'Doğrulama başarısız.' : 'Verification failed.' },
      }));
    }
  };
  const [showKeyAntigravity, setShowKeyAntigravity] = useState(false);
  const [bedoStatus, setBedoStatus] = useState({ running: false, ready: false, paused: true, available: true, jarvisState: 'INITIALISING', lastError: null });
  const [bedoBusy, setBedoBusy] = useState(false);
  const [winBannerStatus, setWinBannerStatus] = useState({ supported: true, active: false, suppressedCount: 0 });
  const [winOsdStatus, setWinOsdStatus] = useState({ supported: true, active: false, hiddenCount: 0 });
  const [winOsdBusy, setWinOsdBusy] = useState(false);
  const [winOsdError, setWinOsdError] = useState('');
  const [winBannerBusy, setWinBannerBusy] = useState(false);
  const [winBannerError, setWinBannerError] = useState('');
  const [appVersion, setAppVersion] = useState('');
  const [whatsNewModalRelease, setWhatsNewModalRelease] = useState(null);
  const autoOpenedWhatsNewRef = useRef(false);

  useEffect(() => {
    const tick = () => {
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
    };
    const t = setInterval(tick, 10000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    applyTypographyTokens({ textFontIndex, numberFontIndex });
  }, [textFontIndex, numberFontIndex]);

  useEffect(() => {
    const syncTypography = (event) => {
      if (event.key === TYPOGRAPHY_STORAGE_KEY) setTextFontIndex(readTypographyPreferences().textFontIndex);
      if (event.key === CLOCK_STORAGE_KEY && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue);
          setNumberFontIndex(
            resolveStoredFontIndex(parsed, CLOCK_FONT_OPTIONS, DEFAULT_CLOCK_FONT_INDEX, 'fontId', 'fontIndex')
          );
        } catch { /* Ignore malformed storage updates. */ }
      }
    };
    window.addEventListener('storage', syncTypography);
    return () => window.removeEventListener('storage', syncTypography);
  }, []);

  const selectTextFont = (index) => {
    setTextFontIndex(index);
    localStorage.setItem(
      TYPOGRAPHY_STORAGE_KEY,
      JSON.stringify({ textFontIndex: index, textFontId: getTextFontOption(index).id })
    );
  };

  const selectNumberFont = (index) => {
    setNumberFontIndex(index);
    let current = {};
    try { current = JSON.parse(localStorage.getItem(CLOCK_STORAGE_KEY) || '{}'); } catch { /* Start from defaults. */ }
    localStorage.setItem(
      CLOCK_STORAGE_KEY,
      JSON.stringify({ ...current, fontIndex: index, fontId: getClockFontOption(index).id })
    );
  };

  // Load & sync settings + AI history + live media with Electron main process
  useEffect(() => {
    if (!window.twocode) return;

    window.twocode.getSettings?.().then((saved) => {
      if (saved && typeof saved === 'object') {
        const normalized = { ...saved, language: languageLabel(saved.language || 'en') };
        setSettings((prev) => ({ ...prev, ...normalized }));
        try { localStorage.setItem('twocode_lang', normalizeLanguage(normalized.language)); } catch {}
        if (saved.roboName) setRoboNameDraft(saved.roboName === 'Robo' ? 'Bedo' : saved.roboName);
      }
      setSettingsLoaded(true);
    }).catch(() => setSettingsLoaded(true));

    const unsubSettings = window.twocode.onSettingsUpdated?.((updated) => {
      if (updated && typeof updated === 'object') {
        const normalized = updated.language ? { ...updated, language: languageLabel(updated.language) } : updated;
        setSettings((prev) => {
          let changed = false;
          for (const key of Object.keys(normalized)) {
            if (prev[key] !== normalized[key]) {
              changed = true;
              break;
            }
          }
          return changed ? { ...prev, ...normalized } : prev;
        });
        if (normalized.language) {
          try { localStorage.setItem('twocode_lang', normalizeLanguage(normalized.language)); } catch {}
        }
      }
    });

    const unsubMemoryPurge = window.twocode.onMemoryPurgeCache?.(() => {
      try { window.twocode?.clearRendererCache?.(); } catch {}
    });

    const unsubNavigate = window.twocode.onNavigateSettingsTab?.((tabId) => {
      if (tabId === 'whats-new') {
        setActivePage('news');
        window.twocode.getAppVersion?.().then((ver) => {
          const rel = resolveActiveRelease(ver);
          if (rel) setWhatsNewModalRelease(rel);
        }).catch(() => {});
        return;
      }
      if (tabId && PAGE_HEADERS[tabId]) {
        setActivePage(tabId);
      }
    });

    try {
      if (new URLSearchParams(window.location.search).get('tab') === 'whats-new') {
        window.twocode.getAppVersion?.().then((ver) => {
          const rel = resolveActiveRelease(ver);
          if (rel) setWhatsNewModalRelease(rel);
        }).catch(() => {});
      }
    } catch {}

    window.twocode.getAppVersion?.().then((ver) => {
      if (ver) setAppVersion(String(ver));
    }).catch(() => {});

    window.twocode.getAiHistory?.().then((hist) => {
      if (hist) setAiHistory(hist);
    });

    window.twocode.getAgentIntegrationStatus?.().then((status) => {
      if (status) setAgentIntegration(status);
    });

    window.twocode.getGHelperBridgeStatus?.().then((status) => {
      if (status) setGhelperStatus(status);
    });

    window.twocode.getWindowsBannerStatus?.().then((status) => {
      if (status) setWinBannerStatus(status);
    });

    const unsubWinBanner = window.twocode.onWindowsBannerStatusUpdate?.((status) => {
      if (status) setWinBannerStatus(status);
    });

    window.twocode.getWindowsOsdStatus?.().then((status) => {
      if (status) setWinOsdStatus(status);
    });

    const unsubWinOsd = window.twocode.onWindowsOsdStatusUpdate?.((status) => {
      if (status) setWinOsdStatus(status);
    });

    const unsubAi = window.twocode.onAiHistoryUpdate?.((hist) => {
      if (hist) setAiHistory(hist);
    });

    window.twocode.getMediaStatus?.().then((m) => {
      if (m) setLiveMedia(m);
    });

    const unsubMedia = window.twocode.onMediaUpdate?.((m) => {
      if (m) setLiveMedia(m);
    });

    window.twocode.bedoGetStatus?.().then((st) => {
      if (st) setBedoStatus(st);
    });

    const unsubBedo = window.twocode.onBedoStatus?.((st) => {
      if (st) setBedoStatus(st);
    });

    window.twocode.getBedoChatHistory?.().then((list) => {
      if (Array.isArray(list)) setBedoChatHistory(list);
    });

    const unsubBedoChat = window.twocode.onBedoChatHistoryUpdate?.((list) => {
      if (Array.isArray(list)) {
        setBedoChatHistory(list);
        if (list.length > 0 && list[0]?.sessionId) {
          setIsNewChatDraft((wasDraft) => {
            if (wasDraft && Date.now() - (Number(list[0].timestamp) || 0) < 8000) {
              setSelectedChatSessionId(list[0].sessionId);
              return false;
            }
            return wasDraft;
          });
        }
        setTimeout(() => {
          const el = chatThreadScrollRef.current;
          if (el) el.scrollTop = el.scrollHeight;
        }, 40);
      }
    });

    const unsubBedoChatSync = window.twocode.onBedoChatSync?.((ev) => {
      if (!ev || typeof ev !== 'object') return;
      if (ev.type === 'turn-start') {
        if (ev.sessionId) setSelectedChatSessionId(ev.sessionId);
        setIsNewChatDraft(false);
        setChatPendingUserText(ev.userText || '');
        setChatStreamingReply('');
        setChatResearchState(null);
        setChatSending(true);
        setChatSendError('');
        setTimeout(() => {
          const el = chatThreadScrollRef.current;
          if (el) el.scrollTop = el.scrollHeight;
        }, 40);
      } else if (ev.type === 'turn-research') {
        if (ev.sessionId) setSelectedChatSessionId(ev.sessionId);
        setIsNewChatDraft(false);
        if (ev.userText) setChatPendingUserText(ev.userText);
        setChatResearchState(ev.research?.phase === 'idle' ? null : ev.research || null);
        setChatSending(true);
        const el = chatThreadScrollRef.current;
        if (el && el.scrollHeight - el.scrollTop - el.clientHeight <= 96) {
          el.scrollTop = el.scrollHeight;
        }
      } else if (ev.type === 'turn-stream') {
        if (ev.sessionId) setSelectedChatSessionId(ev.sessionId);
        setIsNewChatDraft(false);
        if (ev.userText) setChatPendingUserText(ev.userText);
        if (ev.assistantText) setChatStreamingReply(ev.assistantText);
        setChatSending(true);
        const el = chatThreadScrollRef.current;
        if (el && el.scrollHeight - el.scrollTop - el.clientHeight <= 96) {
          el.scrollTop = el.scrollHeight;
        }
      } else if (ev.type === 'turn-done') {
        if (ev.sessionId) setSelectedChatSessionId(ev.sessionId);
        setIsNewChatDraft(false);
        setChatPendingUserText('');
        setChatStreamingReply('');
        setChatResearchState(null);
        setChatSending(false);
        setTimeout(() => {
          const el = chatThreadScrollRef.current;
          if (el) el.scrollTop = el.scrollHeight;
        }, 40);
      } else if (ev.type === 'turn-error') {
        setChatPendingUserText('');
        setChatStreamingReply('');
        setChatResearchState(null);
        setChatSending(false);
      } else if (ev.type === 'session-new') {
        if (ev.sessionId) setSelectedChatSessionId(ev.sessionId);
        setChatPendingUserText('');
        setChatStreamingReply('');
        setChatResearchState(null);
        setChatSending(false);
        setIsNewChatDraft(true);
      }
    });

    window.twocode.getPythonBootstrapStatus?.().then((st) => {
      if (st) setPythonBootstrap(st);
    });

    const unsubPyBoot = window.twocode.onPythonBootstrapStatus?.((st) => {
      if (st) {
        setPythonBootstrap(st);
        if (st.state === 'ready') {
          window.twocode.bedoGetStatus?.().then((bs) => {
            if (bs) setBedoStatus(bs);
          });
        }
      }
    });

    const onStorageSync = (ev) => {
      if (ev.key === 'twocode_focus_guard_stats') {
        try {
          const todayKey = new Date().toISOString().slice(0, 10);
          const raw = JSON.parse(ev.newValue || '{}');
          if (raw.date === todayKey) {
            setFgStats({ turnedBack: Number(raw.turnedBack || 0), openedAnyway: Number(raw.openedAnyway || 0) });
          }
        } catch {}
      }
    };
    window.addEventListener('storage', onStorageSync);

    return () => {
      if (unsubSettings) unsubSettings();
      if (unsubMemoryPurge) unsubMemoryPurge();
      if (unsubNavigate) unsubNavigate();
      if (unsubWinBanner) unsubWinBanner();
      if (unsubWinOsd) unsubWinOsd();
      if (unsubAi) unsubAi();
      if (unsubMedia) unsubMedia();
      if (unsubBedo) unsubBedo();
      if (unsubBedoChat) unsubBedoChat();
      if (unsubBedoChatSync) unsubBedoChatSync();
      if (unsubPyBoot) unsubPyBoot();
      window.removeEventListener('storage', onStorageSync);
    };
  }, []);

  const langCode = normalizeLanguage(settings.language);
  const t = useMemo(() => createTranslator(langCode), [langCode]);
  const locale = getLocale(langCode);

  const updateSetting = (patch) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (patch.language) {
        next.language = languageLabel(patch.language);
        try { localStorage.setItem('twocode_lang', normalizeLanguage(next.language)); } catch {}
      }
      window.twocode?.saveSettings?.(next);
      return next;
    });
  };

  const connectAgentTools = async () => {
    setAgentIntegrationBusy(true);
    setAgentIntegrationMessage('');
    try {
      const result = await window.twocode?.connectAgentIntegrations?.();
      if (result?.ok) {
        const st = result.status || {};
        setAgentIntegration(st);
        const anyInstalled = Boolean(st.codexInstalled || st.antigravityInstalled || st.claudeInstalled);
        if (!anyInstalled) {
          setAgentIntegrationMessage(
            langCode === 'tr'
              ? 'Bu bilgisayarda kurulu Codex, Antigravity veya Claude Code bulunamadı.'
              : 'No installed Codex, Antigravity, or Claude Code found on this PC.'
          );
        } else {
          setAgentIntegrationMessage(t('settings.agents.installSuccess'));
        }
      } else {
        setAgentIntegrationMessage(result?.error || t('settings.agents.installError'));
      }
    } catch {
      setAgentIntegrationMessage(t('settings.agents.installError'));
    } finally {
      setAgentIntegrationBusy(false);
    }
  };

  const testAgentTool = async (agent) => {
    setAgentIntegrationBusy(true);
    const result = await window.twocode?.testAgentIntegration?.(agent);
    setAgentIntegrationMessage(result?.ok ? t('settings.agents.testSuccess', { agent }) : (result?.error || t('settings.agents.testError')));
    setAgentIntegrationBusy(false);
  };

  const installGHelperBridge = async () => {
    setGhelperBusy(true);
    setGhelperMessage('');
    if (ghelperStatus.installed && !ghelperStatus.running) {
      await window.twocode?.startGHelperBridge?.();
      setTimeout(async () => {
        const next = await window.twocode?.getGHelperBridgeStatus?.();
        if (next) setGhelperStatus(next);
        setGhelperBusy(false);
      }, 1200);
      return;
    }
    const res = await window.twocode?.installGHelperBridge?.();
    if (res?.ok) {
      setGhelperStatus(res.status || { installed: true, running: true });
      setGhelperMessage(t('settings.agents.ghelperInstalled'));
    } else {
      setGhelperMessage(res?.error || t('settings.agents.ghelperError'));
    }
    setGhelperBusy(false);
  };

  const testGHelperHud = async (sample) => {
    await window.twocode?.testGHelperHud?.(sample);
  };

  const toggleWindowsBannerSuppression = async () => {
    if (winBannerBusy) return;
    const nextEnabled = !settings.suppressWindowsBanners;
    setWinBannerBusy(true);
    setWinBannerError('');
    setSettings((prev) => ({
      ...prev,
      suppressWindowsBanners: nextEnabled,
      ...(nextEnabled ? { windowsNotifications: true } : {}),
    }));
    try {
      if (window.twocode?.setWindowsBannerSuppression) {
        const res = await window.twocode.setWindowsBannerSuppression(nextEnabled);
        if (res) {
          setWinBannerStatus(res);
          if (res.ok === false && res.error) {
            setWinBannerError(res.error);
          }
        }
      } else {
        updateSetting({
          suppressWindowsBanners: nextEnabled,
          ...(nextEnabled ? { windowsNotifications: true } : {}),
        });
      }
    } catch (err) {
      setWinBannerError(err?.message || String(err));
    } finally {
      setWinBannerBusy(false);
    }
  };

  const toggleWindowsOsdSuppression = async () => {
    if (winOsdBusy) return;
    const nextEnabled = !settings.suppressWindowsOsd;
    setWinOsdBusy(true);
    setWinOsdError('');
    setSettings((prev) => ({ ...prev, suppressWindowsOsd: nextEnabled }));
    try {
      if (window.twocode?.setWindowsOsdSuppression) {
        const res = await window.twocode.setWindowsOsdSuppression(nextEnabled);
        if (res) {
          setWinOsdStatus(res);
          if (res.ok === false && res.error) {
            setWinOsdError(res.error);
          }
        }
      } else {
        updateSetting({ suppressWindowsOsd: nextEnabled });
      }
    } catch (err) {
      setWinOsdError(err?.message || String(err));
    } finally {
      setWinOsdBusy(false);
    }
  };

  const chooseAntigravityIde = async () => {
    const pickedPath = await window.twocode?.pickProgramFile?.();
    if (pickedPath) {
      updateSetting({ antigravityIdePath: pickedPath });
      setAgentIntegration((current) => ({ ...current, antigravityIdePath: pickedPath }));
    }
  };

  const greetingTimeOfDay = useMemo(() => {
    const h = now.getHours();
    if (h < 6 || h >= 22) return t('settings.greeting.night');
    if (h < 12) return t('settings.greeting.morning');
    if (h < 18) return t('settings.greeting.afternoon');
    return t('settings.greeting.evening');
  }, [now, t]);


  const triggerTestNotificationOnIsland = () => {
    playNotifSound(settings.notifSound || 'Ding', settings.soundEffects !== false);
    window.twocode?.triggerTestNotification?.({
      title: selectedNotifItem,
      subtitle: langCode === 'tr' ? 'Bildirim önizlemeniz hazır' : 'Your notification preview is ready',
      color: settings.notifColor,
    });
  };

  const headerInfo = {
    title: t(`settings.header.${activePage}.title`),
    subtitle: t(`settings.header.${activePage}.sub`),
    hasSearch: Boolean(PAGE_HEADERS[activePage]?.hasSearch),
  };

  const settingsSeeThrough = normalizeSeeThrough(settings.islandSeeThrough);

  useLayoutEffect(() => {
    applyThemeToDocument(settings.theme, { animate: true });
  }, [settings.theme]);

  useEffect(() => {
    if (
      !settingsLoaded ||
      !appVersion ||
      showOnboarding ||
      settings.onboardingCompleted === false ||
      autoOpenedWhatsNewRef.current
    ) {
      return;
    }
    if (
      hasUnseenRelease({
        currentVersion: appVersion,
        lastSeenReleaseVersion: settings.lastSeenReleaseVersion,
        onboardingCompleted: settings.onboardingCompleted,
      })
    ) {
      const rel = resolveActiveRelease(appVersion);
      if (rel) {
        autoOpenedWhatsNewRef.current = true;
        setWhatsNewModalRelease(rel);
      }
    }
  }, [
    settingsLoaded,
    appVersion,
    showOnboarding,
    settings.onboardingCompleted,
    settings.lastSeenReleaseVersion,
  ]);

  return (
    <LanguageProvider language={settings.language}>
    <div
      className={`twocode-settings-window ${settingsSeeThrough > 0 ? 'is-see-through' : ''}`}
      style={resolveGlassStyle(settings.theme, settingsSeeThrough)}
    >
      {/* ============================================================
          LEFT SIDEBAR NAVIGATION
          ============================================================ */}
      <aside className="settings-sidebar">
        <SidebarBrandHeader
          subtitle={t('settings.subtitle')}
          appVersion={appVersion}
          fallbackVersion={RELEASES[0]?.version || '1.0'}
          roboAppearance={settings}
          hasUnreadRelease={hasUnseenRelease({
            currentVersion: appVersion,
            lastSeenReleaseVersion: settings.lastSeenReleaseVersion,
            onboardingCompleted: settings.onboardingCompleted,
          })}
          onClickBrand={() => setActivePage('home')}
          onClickVersion={() => {
            setActivePage('news');
            const activeRel = resolveActiveRelease(appVersion);
            if (activeRel && settings.lastSeenReleaseVersion !== activeRel.version) {
              updateSetting({ lastSeenReleaseVersion: activeRel.version });
            }
          }}
          versionTooltip={t('settings.nav.news')}
        />

        <div className="sidebar-scroll-nav" ref={pageMotionRefs.nav}>
          <div className="nav-section-group">
            <span className="nav-section-label">{t('settings.navGroup.twocode')}</span>
            {[
              { id: 'home', label: t('settings.nav.home'), icon: Home },
              { id: 'connections', label: t('settings.nav.connections'), icon: Plug },
              { id: 'aichat', label: t('settings.nav.aichat'), icon: MessageSquare },
              { id: 'apps', label: t('settings.nav.apps'), icon: LayoutGrid },
              {
                id: 'news',
                label: t('settings.nav.news'),
                icon: Newspaper,
                unread: hasUnseenRelease({
                  currentVersion: appVersion,
                  lastSeenReleaseVersion: settings.lastSeenReleaseVersion,
                  onboardingCompleted: settings.onboardingCompleted,
                }),
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={activePage === item.id ? 'page' : undefined}
                  className={`sidebar-nav-btn ${activePage === item.id ? 'active' : ''}`}
                  onClick={() => {
                    setActivePage(item.id);
                    if (item.id === 'news') {
                      const activeRel = resolveActiveRelease(appVersion);
                      if (activeRel && settings.lastSeenReleaseVersion !== activeRel.version) {
                        updateSetting({ lastSeenReleaseVersion: activeRel.version });
                      }
                    }
                  }}
                >
                  <Icon size={16} strokeWidth={2} />
                  <span>{item.label}</span>
                  {item.unread && <span className="sidebar-unread-dot" aria-hidden="true" />}
                </button>
              );
            })}
          </div>

          <div className="nav-section-group">
            <span className="nav-section-label">{t('settings.navGroup.robo')}</span>
            {[
              { id: 'robo', label: t('settings.nav.robo'), icon: Bot },
              { id: 'bedochat', label: t('settings.nav.bedochat'), icon: Clock },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={activePage === item.id ? 'page' : undefined}
                  className={`sidebar-nav-btn ${activePage === item.id ? 'active' : ''}`}
                  onClick={() => setActivePage(item.id)}
                >
                  <Icon size={16} strokeWidth={2} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="nav-section-group">
            <span className="nav-section-label">{t('settings.navGroup.settings')}</span>
            {[
              { id: 'general', label: t('settings.nav.general'), icon: SlidersHorizontal },
              { id: 'performance', label: t('settings.nav.performance'), icon: Gauge },
              { id: 'typography', label: t('settings.nav.typography'), icon: Type },
              { id: 'notifications', label: t('settings.nav.notifications'), icon: Bell },
              { id: 'island', label: t('settings.nav.island'), icon: PanelTop },
              { id: 'focusguard', label: t('settings.nav.focusguard'), icon: Shield },
              { id: 'gameopt', label: t('settings.nav.gameopt'), icon: Gamepad2 },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={activePage === item.id ? 'page' : undefined}
                  className={`sidebar-nav-btn ${activePage === item.id ? 'active' : ''}`}
                  onClick={() => setActivePage(item.id)}
                >
                  <Icon size={16} strokeWidth={2} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <SidebarFooterCard
          settings={settings}
          langCode={langCode}
          isActive={activePage === 'robo'}
          onOpenRobo={() => setActivePage('robo')}
          onToggleTheme={(nextTheme) => updateSetting({ theme: nextTheme })}
        />
      </aside>

      {/* ============================================================
          RIGHT MAIN AREA (HERO BANNER + SCROLLABLE PAGE CONTENT)
          ============================================================ */}
      <div className="settings-main-area">
        {/* TOP HERO BANNER WITH LIVE NOTCH PREVIEW & WINDOW CONTROLS */}
        <header
          className={`settings-hero-banner ${
            activePage === 'notifications' || activePage === 'bedochat' ? 'compact-banner' : ''
          }`}
        >
          {/* Draggable titlebar region */}
          <div className="settings-window-dragbar" />

          {/* Window Minimize / Maximize / Close controls */}
          <div className="settings-win-controls">
            <button
              type="button"
              onClick={() => window.twocode?.settingsWindowControl?.('minimize')}
              title={t('settings.win.minimize')}
            >
              <Minus size={14} />
            </button>
            <button
              type="button"
              onClick={() => window.twocode?.settingsWindowControl?.('maximize')}
              title={t('settings.win.maximize')}
            >
              <Square size={12} />
            </button>
            <button
              type="button"
              className="close-btn"
              onClick={() => window.twocode?.settingsWindowControl?.('close')}
              title={t('settings.win.close')}
            >
              <X size={15} />
            </button>
          </div>

          <SettingsClock now={now} locale={locale} settings={settings} media={liveMedia} />

          {/* Page Title & Subtitle at Bottom of Banner */}
          <div className="hero-banner-bottom">
            <div className="hero-title-col">
              <h1>{headerInfo.title}</h1>
              {headerInfo.subtitle && <p>{headerInfo.subtitle}</p>}
            </div>

            {headerInfo.hasSearch && (
              <div className="hero-search-box">
                <Search size={14} />
                <input
                  type="text"
                  placeholder={t('settings.searchPlaceholder')}
                  aria-label={t('settings.searchPlaceholder')}
                  onKeyDown={e => {
                    if (e.key === 'Escape' && pageSearch) {
                      e.stopPropagation();
                      setPageSearch('');
                    }
                  }}
                  value={pageSearch}
                  onChange={(e) => setPageSearch(e.target.value)}
                />
              </div>
            )}
          </div>
        </header>

        <div key={activePage} ref={pageMotionRefs.content} className="settings-page-motion">
        {/* ============================================================
            PAGE 1: HOME (Liquid Glass Bento Redesign)
            ============================================================ */}
        {activePage === 'home' && (
          <SettingsHome
            settings={settings} history={aiHistory} integration={agentIntegration}
            now={now} greeting={greetingTimeOfDay} query={activitySearch}
            setQuery={setActivitySearch} navigate={setActivePage} t={t} langCode={langCode}
          />
        )}

        {/* ============================================================
            PAGE 2: CONNECTIONS (Liquid Glass Redesign)
            ============================================================ */}
        {activePage === 'connections' && (
          <ConnectionsPage
            settings={settings}
            updateSetting={updateSetting}
            langCode={langCode}
            t={t}
            agentIntegration={agentIntegration}
            agentIntegrationBusy={agentIntegrationBusy}
            agentIntegrationMessage={agentIntegrationMessage}
            aiHistory={aiHistory}
            chooseAntigravityIde={chooseAntigravityIde}
            connectAgentTools={connectAgentTools}
            keyVerify={keyVerify}
            setKeyVerify={setKeyVerify}
            verifyProviderKey={verifyProviderKey}
          />
        )}

        {/* ============================================================
            PAGE 3: AI & CHAT (Liquid Glass & Glassmorphism)
            ============================================================ */}
        {activePage === 'aichat' && (
          <AiChatPage
            settings={settings}
            updateSetting={updateSetting}
            langCode={langCode}
            t={t}
            bedoBusy={bedoBusy}
            setBedoBusy={setBedoBusy}
            bedoChatHistory={bedoChatHistory}
            bedoStatus={bedoStatus}
            setBedoStatus={setBedoStatus}
            pythonBootstrap={pythonBootstrap}
            setActivePage={setActivePage}
            keyVerify={keyVerify}
            setKeyVerify={setKeyVerify}
            verifyProviderKey={verifyProviderKey}
          />
        )}

        {/* ============================================================
            PAGE 3B: BEDO CHAT STUDIO (Gemini / GPT / Claude Style)
            ============================================================ */}
        {activePage === 'bedochat' && (
          <BedoChatPage
            settings={settings}
            langCode={langCode}
            locale={locale}
            t={t}
            bedoChatHistory={bedoChatHistory}
            setBedoChatHistory={setBedoChatHistory}
            chatComposerText={chatComposerText}
            setChatComposerText={setChatComposerText}
            chatHistoryFilter={chatHistoryFilter}
            setChatHistoryFilter={setChatHistoryFilter}
            chatHistorySearch={chatHistorySearch}
            setChatHistorySearch={setChatHistorySearch}
            chatPendingUserText={chatPendingUserText}
            setChatPendingUserText={setChatPendingUserText}
            chatProviderChoice={chatProviderChoice}
            setChatProviderChoice={setChatProviderChoice}
            chatResearchState={chatResearchState}
            chatSendError={chatSendError}
            setChatSendError={setChatSendError}
            chatSending={chatSending}
            setChatSending={setChatSending}
            chatStreamingReply={chatStreamingReply}
            setChatStreamingReply={setChatStreamingReply}
            chatThreadScrollRef={chatThreadScrollRef}
            confirmClearChat={confirmClearChat}
            setConfirmClearChat={setConfirmClearChat}
            copiedChatId={copiedChatId}
            setCopiedChatId={setCopiedChatId}
            expandedChatIds={expandedChatIds}
            setExpandedChatIds={setExpandedChatIds}
            isNewChatDraft={isNewChatDraft}
            setIsNewChatDraft={setIsNewChatDraft}
            selectedChatSessionId={selectedChatSessionId}
            setSelectedChatSessionId={setSelectedChatSessionId}
          />
        )}

        {/* ============================================================
            PAGE 4: APPS (Liquid Glass & Glassmorphism)
            ============================================================ */}
        {activePage === 'apps' && (
          <AppsPage
            settings={settings}
            updateSetting={updateSetting}
            langCode={langCode}
            installedApps={installedApps}
            installedAppsLoading={installedAppsLoading}
            loadInstalledApps={loadInstalledApps}
          />
        )}

        {/* ============================================================
            PAGE 5: ROBO (Liquid Glass & Glassmorphism)
            ============================================================ */}
        {activePage === 'robo' && (
          <PersonalizationPage settings={settings} updateSetting={updateSetting} langCode={langCode}
            onWardrobe={() => setActivePage('wardrobe')} />
        )}

        {/* ============================================================
            PAGE 6: WARDROBE (Liquid Glass & Glassmorphism)
            ============================================================ */}
        {activePage === 'wardrobe' && (
          <WardrobeView
            onBack={() => setActivePage('robo')}
            settings={settings}
            updateSetting={updateSetting}
            langCode={langCode}
          />
        )}

        {/* ============================================================
            PAGE 8: GENERAL (Liquid Glass & Glassmorphism)
            ============================================================ */}
        {activePage === 'general' && (
          <GeneralPage
            query={pageSearch}
            settings={settings}
            updateSetting={updateSetting}
            langCode={langCode}
            t={t}
            setOnboardingStep={setOnboardingStep}
            setShowOnboarding={setShowOnboarding}
          />
        )}

        {activePage === 'typography' && (
          <TypographyPage
            settings={settings}
            langCode={langCode}
            textFontIndex={textFontIndex}
            numberFontIndex={numberFontIndex}
            selectTextFont={selectTextFont}
            selectNumberFont={selectNumberFont}
          />
        )}

        {/* ============================================================
            PAGE 9: NOTIFICATIONS (Liquid Glass & Glassmorphism)
            ============================================================ */}
        {activePage === 'notifications' && (
          <NotificationsPage
            settings={settings}
            updateSetting={updateSetting}
            langCode={langCode}
            t={t}
            ghelperBusy={ghelperBusy}
            ghelperMessage={ghelperMessage}
            ghelperStatus={ghelperStatus}
            installGHelperBridge={installGHelperBridge}
            toggleWindowsBannerSuppression={toggleWindowsBannerSuppression}
            toggleWindowsOsdSuppression={toggleWindowsOsdSuppression}
            triggerTestNotificationOnIsland={triggerTestNotificationOnIsland}
            winBannerBusy={winBannerBusy}
            winBannerError={winBannerError}
            winBannerStatus={winBannerStatus}
            winOsdBusy={winOsdBusy}
            winOsdError={winOsdError}
            winOsdStatus={winOsdStatus}
          />
        )}

        {/* ============================================================
            PAGE 10: ISLAND
            ============================================================ */}
        {activePage === 'island' && (
          <IslandAppearancePage
            numberFontIndex={numberFontIndex}
            settings={settings}
            updateSetting={updateSetting}
            langCode={langCode}
            t={t}
          />
        )}

        {/* ============================================================
            PAGE 11: FOCUS GUARD
            ============================================================ */}
        {activePage === 'focusguard' && (
          <FocusGuardPage
            settings={settings}
            updateSetting={updateSetting}
            langCode={langCode}
            t={t}
            fgAppQuery={fgAppQuery}
            setFgAppQuery={setFgAppQuery}
            fgCustomDraft={fgCustomDraft}
            setFgCustomDraft={setFgCustomDraft}
            fgStats={fgStats}
            setFgStats={setFgStats}
            installedApps={installedApps}
            installedAppsLoading={installedAppsLoading}
            loadInstalledApps={loadInstalledApps}
          />
        )}

        {activePage === 'performance' && (
          <PerformancePage settings={settings} updateSetting={updateSetting} langCode={langCode}/>
        )}

        {activePage === 'gameopt' && (
          <GameOptimizationPage
            settings={settings}
            updateSetting={updateSetting}
            langCode={langCode}
            gameModeLive={gameModeLive}
          />
        )}

        {activePage === 'news' && (
          <WhatsNewPage
            releases={RELEASES}
            langCode={langCode}
            roboAppearance={settings}
            onNavigateTab={(tab) => {
              if (tab && PAGE_HEADERS[tab]) setActivePage(tab);
            }}
          />
        )}

        {/* ============================================================
            PAGE 12: END
            ============================================================ */}
        </div>
      </div>

      <WhatsNewModal
        open={Boolean(whatsNewModalRelease)}
        release={whatsNewModalRelease}
        langCode={langCode}
        roboAppearance={settings}
        onClose={() => {
          const closedVer = whatsNewModalRelease?.version || resolveActiveRelease(appVersion)?.version;
          setWhatsNewModalRelease(null);
          if (closedVer && settings.lastSeenReleaseVersion !== closedVer) {
            updateSetting({ lastSeenReleaseVersion: closedVer });
          }
        }}
        onNavigateTab={(tab) => {
          if (tab && PAGE_HEADERS[tab]) setActivePage(tab);
        }}
      />

      {settingsLoaded && (showOnboarding || settings.onboardingCompleted === false) && (
        <Welcome settings={settings} langCode={langCode} updateSetting={updateSetting}
          step={onboardingStep} setStep={setOnboardingStep} onClose={() => setShowOnboarding(false)} />
      )}
    </div>
    </LanguageProvider>
  );
}
