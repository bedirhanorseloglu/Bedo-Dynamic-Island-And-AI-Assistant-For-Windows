import React, { useState, useEffect, useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import RealAppIcon from './RealAppIcon';
import {
  MAX_DOCK_SHORTCUTS,
  clampDockShortcuts,
} from './dock/dockShortcutsPolicy.mjs';
import NotificationText from './NotificationText';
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
  Shirt,
  User,
  SlidersHorizontal,
  Bell,
  PanelTop,
  Shield,
  Newspaper,
  Heart,
  Sun,
  Check,
  Calendar,
  Flame,
  ChevronRight,
  Hand,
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
  Gamepad2,
  Zap,
} from 'lucide-react';
import './settings.css';
import './components/settings-stability/settings-compositor-stability.css';
import { playRoboSound, playNotifSound } from './sounds';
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
import { applyThemeToDocument, readStoredTheme } from './theme/theme';
import { resolveIslandPreviewFill, resolveShellBgOpacity } from './theme/themeState.mjs';
import WardrobeView from './components/wardrobe/WardrobeView.jsx';
import { BedoWardrobeAvatar } from './components/wardrobe/OutfitVector.jsx';
import { resolveEffectiveOutfit } from './wardrobe/holidayCatalog.mjs';
import ThemeSelector, { SidebarThemeToggleButton } from './components/theme/ThemeSelector';
import BedoLogoMark from './components/BedoLogoMark';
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
  ProviderSymbol,
  DEFAULT_SETTINGS,
  PAGE_HEADERS,
  NOTIFICATION_ITEMS,
  BODY_COLOR_HEX,
  RoboCrownAvatar,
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
  const [fgSavedFeedback, setFgSavedFeedback] = useState(false);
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
  const [installedAppsQuery, setInstalledAppsQuery] = useState('');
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
  const [newAppName, setNewAppName] = useState('');
  const [newAppUrl, setNewAppUrl] = useState('');
  const [activitySearch, setActivitySearch] = useState('');
  const [pageSearch, setPageSearch] = useState('');
  const [roboNameDraft, setRoboNameDraft] = useState('Robo');
  const [selectedNotifItem, setSelectedNotifItem] = useState('Claude is done');
  const [accountEmail, setAccountEmail] = useState('');
  const [accountPass, setAccountPass] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);
  const [showKeyClaude, setShowKeyClaude] = useState(false);
  const [showKeyCodex, setShowKeyCodex] = useState(false);
  const [showKeyGemini, setShowKeyGemini] = useState(false);
  const [keyVerify, setKeyVerify] = useState({});
  const [bedoChatHistory, setBedoChatHistory] = useState([]);
  const [selectedChatSessionId, setSelectedChatSessionId] = useState(null);
  const [isNewChatDraft, setIsNewChatDraft] = useState(false);
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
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
  const [previewingVoice, setPreviewingVoice] = useState('');
  const [voicePreviewError, setVoicePreviewError] = useState('');
  const [activeTestEmotion, setActiveTestEmotion] = useState('');
  const voiceAudioRef = useRef(null);
  const voicePreviewCacheRef = useRef(new Map());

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
        if (saved.roboName) setRoboNameDraft(saved.roboName);
      }
      setSettingsLoaded(true);
    }).catch(() => setSettingsLoaded(true));

    const unsubSettings = window.twocode.onSettingsUpdated?.((updated) => {
      if (updated && typeof updated === 'object') {
        const normalized = updated.language ? { ...updated, language: languageLabel(updated.language) } : updated;
        setSettings((prev) => ({ ...prev, ...normalized }));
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
    setAgentIntegrationBusy(false);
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

  const formatTimeHHMM = (d) => {
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  };

  const formatDateTop = (d) => {
    const wd = d.toLocaleDateString(locale, { weekday: 'short' }).replace('.', '').toUpperCase();
    const mo = d.toLocaleDateString(locale, { month: 'short' }).replace('.', '').toUpperCase();
    return `${wd} ${String(d.getDate()).padStart(2, '0')} ${mo}`;
  };

  const greetingTimeOfDay = useMemo(() => {
    const h = now.getHours();
    if (h < 6 || h >= 22) return t('settings.greeting.night');
    if (h < 12) return t('settings.greeting.morning');
    if (h < 18) return t('settings.greeting.afternoon');
    return t('settings.greeting.evening');
  }, [now, t]);

  const handleAddApp = async () => {
    const current = settings.apps || [];
    if (current.length >= MAX_DOCK_SHORTCUTS) return;
    const name = newAppName.trim();
    const url = newAppUrl.trim();
    if (!name || !url) return;
    const isLocal = /^[a-zA-Z]:\\/i.test(url) || /\.(exe|lnk)$/i.test(url);
    const formattedUrl =
      isLocal || /^https?:\/\//i.test(url) ? url : `https://${url}`;
    const lower = name.toLowerCase();

    let type = 'app';
    let iconUrl = '';

    if (isLocal) {
      type = 'native-app';
      try {
        const nativeIco = await window.twocode?.getFileIcon?.(formattedUrl);
        if (nativeIco) iconUrl = nativeIco;
      } catch {}
    } else if (lower.includes('youtube') || formattedUrl.includes('youtube.com')) {
      type = 'youtube';
    } else if (lower.includes('gemini') || formattedUrl.includes('gemini.google')) {
      type = 'gemini';
    } else if (lower.includes('git') || formattedUrl.includes('github.com')) {
      type = 'github';
    } else if (lower.includes('spotify') || formattedUrl.includes('spotify.com')) {
      type = 'spotify';
    } else if (lower.includes('whatsapp') || formattedUrl.includes('whatsapp.com')) {
      type = 'whatsapp';
    } else if (lower.includes('google') || formattedUrl.includes('google.com')) {
      type = 'google';
    } else {
      type = 'custom';
      try {
        const domain = new URL(formattedUrl).hostname;
        iconUrl = `https://www.google.com/s2/favicons?domain=${domain}&sz=64`;
      } catch {}
    }

    const nextApps = clampDockShortcuts([
      ...current,
      {
        id: 'app_' + Date.now(),
        name,
        url: formattedUrl,
        path: isLocal ? formattedUrl : '',
        type,
        iconUrl,
      },
    ]);
    updateSetting({ apps: nextApps });
    setNewAppName('');
    setNewAppUrl('');
  };

  const handleChooseProgram = async () => {
    const current = settings.apps || [];
    if (current.length >= MAX_DOCK_SHORTCUTS) return;
    const pickedPath = await window.twocode?.pickProgramFile?.();
    if (pickedPath) {
      const base = pickedPath.split(/[/\\]/).pop().replace(/\.(exe|lnk)$/i, '');
      setNewAppName(base);
      setNewAppUrl(pickedPath);
      // Immediately extract icon and add
      try {
        const nativeIco = await window.twocode?.getFileIcon?.(pickedPath);
        const nextApps = clampDockShortcuts([
          ...current,
          {
            id: 'app_' + Date.now(),
            name: base,
            url: pickedPath,
            path: pickedPath,
            type: 'native-app',
            iconUrl: nativeIco || '',
          },
        ]);
        updateSetting({ apps: nextApps });
        setNewAppName('');
        setNewAppUrl('');
      } catch {}
    }
  };

  const handleRemoveApp = (id) => {
    const nextApps = (settings.apps || []).filter((a) => a.id !== id);
    updateSetting({ apps: nextApps });
  };

  const handleMoveApp = (index, delta) => {
    const list = [...(settings.apps || [])];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    updateSetting({ apps: list });
  };

  const handleAddPresetApp = (preset) => {
    const current = settings.apps || [];
    if (current.length >= MAX_DOCK_SHORTCUTS) return;
    if (current.some((a) => a.url === preset.url || a.name.toLowerCase() === preset.name.toLowerCase())) return;
    updateSetting({
      apps: clampDockShortcuts([
        ...current,
        {
          id: `app_${Date.now()}_${preset.type}`,
          name: preset.name,
          url: preset.url,
          path: '',
          type: preset.type,
          iconUrl: preset.iconUrl || '',
        },
      ]),
    });
  };

  const triggerEmotionOnIsland = (emotion) => {
    playRoboSound(emotion, settings.soundEffects !== false);
    window.twocode?.triggerIslandEmotion?.(emotion);
  };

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

  const filteredActivities = useMemo(() => {
    const all = [
      ...(aiHistory.antigravityJobs || []),
      ...(aiHistory.geminiJobs || []),
      ...(aiHistory.codexJobs || []),
      ...(aiHistory.claudeJobs || []),
    ];
    if (!activitySearch.trim()) return all;
    const q = activitySearch.toLowerCase();
    return all.filter((item) => (item.title || '').toLowerCase().includes(q));
  }, [aiHistory, activitySearch]);

  const recentAgentJobs = useMemo(() => [
    ...(aiHistory.antigravityJobs || []),
    ...(aiHistory.codexJobs || []),
  ].sort((a, b) => String(b.time || '').localeCompare(String(a.time || ''))).slice(0, 4), [aiHistory]);

  const settingsSeeThrough = Math.min(80, Math.max(0, Number(settings.islandSeeThrough ?? 4)));
  const settingsBgOpacity = resolveShellBgOpacity(settings.theme, settingsSeeThrough).toFixed(2);

  useEffect(() => {
    applyThemeToDocument(settings.theme);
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
      style={{ '--island-bg-opacity': settingsBgOpacity }}
    >
      {/* ============================================================
          LEFT SIDEBAR NAVIGATION
          ============================================================ */}
      <aside className="settings-sidebar">
        <div className="sidebar-brand-row">
          <div className="brand-logo-wrap">
            <div className="brand-robo-icon">
              <BedoLogoMark size={32} variant="brand" />
              <i className="brand-gear-badge">⚙</i>
            </div>
            <div className="brand-text-col">
              <strong>Bedo</strong>
              <span>{t('settings.subtitle')}</span>
            </div>
          </div>
          <span className="beta-pill">v{appVersion || '1.0'}</span>
        </div>

        <div className="sidebar-scroll-nav">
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

        <div className="sidebar-footer-robo" onClick={() => setActivePage('robo')}>
          <div className="mini-robo-crown-box">
            <RoboCrownAvatar
              outfit={resolveEffectiveOutfit(
                settings.outfit,
                Boolean(settings.seasonalOutfits),
                settings.countryCode || 'AUTO'
              )}
              size={34}
              eyeHex={settings.eyeColorHex || '#ffffff'}
              bodyColor={settings.bodyColor || 'Night'}
            />
          </div>
          <div className="mini-robo-meta">
            <strong>Bedo</strong>
            <span>{t('settings.tasksDone', { count: aiHistory.jobsToday || 2 })}</span>
          </div>
          <SidebarThemeToggleButton
            theme={settings.theme}
            langCode={langCode}
            onToggle={(nextTheme) => updateSetting({ theme: nextTheme })}
          />
        </div>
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

          {/* Center Top Notch Preview inside the Hero Banner */}
          <div
            className="hero-notch-preview clock-notch-preview"
            style={{ '--hero-eye-color': settings.eyeColorHex || '#ffffff' }}
          >
            {liveMedia && liveMedia.hasSession && liveMedia.isPlaying ? (
              <>
                <div className="hero-media-top-pill">
                  {liveMedia.thumbnail && (
                    <img src={liveMedia.thumbnail} alt="" className="hero-preview-thumb" />
                  )}
                  <span className="hero-preview-song">{liveMedia.title}</span>
                  <div className="hero-preview-eq">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
                <div className="hero-notch-clock">{formatTimeHHMM(now)}</div>
              </>
            ) : (
              <>
                <div className="hero-notch-eyes" aria-hidden="true">
                  <i />
                  <i />
                </div>
                <div className="hero-notch-clock">{formatTimeHHMM(now)}</div>
                <span className="hero-notch-date">{formatDateTop(now)}</span>
              </>
            )}
          </div>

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
                  value={pageSearch}
                  onChange={(e) => setPageSearch(e.target.value)}
                />
              </div>
            )}
          </div>
        </header>

        <AnimatePresence mode="wait">
          <motion.div
            key={activePage}
            className="settings-page-motion"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34, mass: 0.85 }}
          >
        {/* ============================================================
            PAGE 1: HOME (Liquid Glass Bento Redesign)
            ============================================================ */}
        {activePage === 'home' && (
          <div className="settings-page-body home-lg-page">
            {/* Hero Welcome + Agent Pills */}
            <motion.section
              className="home-lg-hero"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 400, damping: 32 }}
            >
              <div className="home-lg-hero-glow" aria-hidden="true" />
              <div className="home-lg-hero-copy">
                <h2 className="home-lg-greeting">
                  {settings.userName?.trim()
                    ? `${greetingTimeOfDay}, ${settings.userName.trim()}`
                    : greetingTimeOfDay}
                </h2>
                <p className="home-lg-sub">
                  {t('settings.home.sub')}
                </p>
              </div>
              <div className="home-lg-agents">
                <button type="button" className="home-lg-agent-pill" onClick={() => setActivePage('connections')}>
                  <span className="ai-badge-icon claude">
                    <ProviderSymbol provider="claude" size={15} />
                  </span>
                  <strong>Claude Code</strong>
                  <span className="home-lg-agent-state">{t('settings.home.idle')}</span>
                </button>
                <button type="button" className="home-lg-agent-pill" onClick={() => setActivePage('connections')}>
                  <span className="ai-badge-icon codex">
                    <ProviderSymbol provider="codex" size={15} />
                  </span>
                  <strong>Codex</strong>
                  <span className="home-lg-agent-state">{t('settings.home.idle')}</span>
                </button>
                <button type="button" className="home-lg-agent-pill is-live" onClick={() => setActivePage('connections')}>
                  <span className="ai-badge-icon gemini">
                    <RealAppIcon sc={{ id: 'settings-pill-gemini', type: 'gemini' }} size={14} />
                  </span>
                  <strong>Gemini</strong>
                  <span className="home-lg-agent-state is-active">{t('settings.home.active')}</span>
                </button>
                <button type="button" className="home-lg-agent-pill is-live" onClick={() => setActivePage('connections')}>
                  <span className="ai-badge-icon antigravity">
                    <ProviderSymbol provider="antigravity" size={14} />
                  </span>
                  <strong>Antigravity</strong>
                  <span className="home-lg-agent-state is-active">{t('settings.home.active')}</span>
                </button>
              </div>
            </motion.section>

            {/* 3-Column Liquid Glass Metrics */}
            <div className="home-lg-stats">
              <div className="home-lg-stat-card">
                <div className="stat-icon-sq green">
                  <Check size={16} strokeWidth={2.5} />
                </div>
                <div className="home-lg-stat-meta">
                  <strong>{aiHistory.jobsToday || 0}</strong>
                  <span>{t('settings.home.tasksDone')}</span>
                </div>
              </div>

              <div className="home-lg-stat-card">
                <div className="stat-icon-sq blue">
                  <Calendar size={16} />
                </div>
                <div className="home-lg-stat-meta">
                  <strong>{aiHistory.jobsToday || 0}</strong>
                  <span>{t('settings.home.today')}</span>
                </div>
              </div>

              <div className="home-lg-stat-card">
                <div className="stat-icon-sq amber">
                  <Flame size={16} />
                </div>
                <div className="home-lg-stat-meta">
                  <strong>1</strong>
                  <span>{t('settings.home.daysStreak')}</span>
                </div>
              </div>
            </div>

            {/* 2-Column Bento: Activity + Quick Links */}
            <div className="home-lg-bento">
              <div className="home-lg-activity-col">
                <div className="home-lg-activity-head">
                  <h3>{t('settings.home.activity')}</h3>
                  <div className="home-lg-search-wrap">
                    <Search size={13} aria-hidden="true" />
                    <input
                      type="text"
                      className="home-lg-search-input"
                      placeholder={t('settings.home.searchActivity')}
                      value={activitySearch}
                      onChange={(e) => setActivitySearch(e.target.value)}
                    />
                  </div>
                </div>

                <div className="home-lg-glass-card home-lg-activity-card">
                  <span className="home-lg-day-label">{t('common.today')}</span>
                  <div className="home-lg-activity-list">
                    {filteredActivities.slice(0, 8).map((job, idx) => {
                      const agent = (job.agent || '').toLowerCase();
                      const badgeClass = agent.includes('claude')
                        ? 'claude'
                        : agent.includes('gemini')
                        ? 'gemini'
                        : agent.includes('antigravity')
                        ? 'antigravity'
                        : 'codex';
                      const agentLabel = job.agent || (badgeClass === 'claude' ? 'Claude Code' : badgeClass === 'gemini' ? 'Gemini CLI' : badgeClass === 'antigravity' ? 'Antigravity' : 'Codex');
                      return (
                        <button
                          key={job.id || idx}
                          type="button"
                          className="home-lg-activity-row"
                          onClick={() => window.twocode?.focusAgentWindow?.({
                            agent: agentLabel,
                            file: job.file || '',
                            title: job.title || '',
                            conversationId: job.conversationId || job.threadId || '',
                          })}
                        >
                          <span className={`ai-badge-icon ${badgeClass}`}>
                            {badgeClass === 'gemini' ? (
                              <RealAppIcon sc={{ id: `activity-gemini-${idx}`, type: 'gemini' }} size={14} />
                            ) : (
                              <ProviderSymbol provider={badgeClass} size={14} />
                            )}
                          </span>
                          <div className="home-lg-activity-center">
                            <strong>{job.title}</strong>
                            <span>
                              {job.time} — {agentLabel} ({idx === 0 ? '2 s' : '1 s'})
                            </span>
                          </div>
                          <span className="home-lg-done-pill">{t('settings.home.done')}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="home-lg-side-col">
                <div className="home-lg-glass-card home-lg-links-card">
                  <button
                    type="button"
                    className="home-lg-link-row"
                    onClick={() => setActivePage('wardrobe')}
                  >
                    <div className="ql-left">
                      <span className="ql-icon pink">
                        <Shirt size={15} />
                      </span>
                      <strong>{t('settings.nav.wardrobe')}</strong>
                    </div>
                    <ChevronRight size={15} />
                  </button>

                  <button
                    type="button"
                    className="home-lg-link-row"
                    onClick={() => setActivePage('connections')}
                  >
                    <div className="ql-left">
                      <span className="ql-icon green">
                        <Plug size={15} />
                      </span>
                      <strong>{t('settings.nav.connections')}</strong>
                    </div>
                    <ChevronRight size={15} />
                  </button>

                  <button
                    type="button"
                    className="home-lg-link-row"
                    onClick={() => setActivePage('general')}
                  >
                    <div className="ql-left">
                      <span className="ql-icon blue">
                        <SlidersHorizontal size={15} />
                      </span>
                      <strong>{t('settings.nav.general')}</strong>
                    </div>
                    <ChevronRight size={15} />
                  </button>
                </div>

                <div className="home-lg-glass-card home-lg-tip-card">
                  <div className="tip-header">
                    <Hand size={15} />
                    <strong>{t('settings.home.tipTitle')}</strong>
                  </div>
                  <p>
                    {t('settings.home.tipBody')}
                  </p>
                </div>
              </div>
            </div>
          </div>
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
            accountEmail={accountEmail}
            setAccountEmail={setAccountEmail}
            isConnectingGoogle={isConnectingGoogle}
            setIsConnectingGoogle={setIsConnectingGoogle}
            agentIntegration={agentIntegration}
            agentIntegrationBusy={agentIntegrationBusy}
            agentIntegrationMessage={agentIntegrationMessage}
            aiHistory={aiHistory}
            recentAgentJobs={recentAgentJobs}
            chooseAntigravityIde={chooseAntigravityIde}
            connectAgentTools={connectAgentTools}
            keyVerify={keyVerify}
            setKeyVerify={setKeyVerify}
            verifyProviderKey={verifyProviderKey}
            showKeyClaude={showKeyClaude}
            setShowKeyClaude={setShowKeyClaude}
            showKeyCodex={showKeyCodex}
            setShowKeyCodex={setShowKeyCodex}
            showKeyGemini={showKeyGemini}
            setShowKeyGemini={setShowKeyGemini}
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
            previewingVoice={previewingVoice}
            setPreviewingVoice={setPreviewingVoice}
            pythonBootstrap={pythonBootstrap}
            setActivePage={setActivePage}
            showKeyClaude={showKeyClaude}
            setShowKeyClaude={setShowKeyClaude}
            showKeyCodex={showKeyCodex}
            setShowKeyCodex={setShowKeyCodex}
            showKeyGemini={showKeyGemini}
            setShowKeyGemini={setShowKeyGemini}
            voiceAudioRef={voiceAudioRef}
            voicePreviewCacheRef={voicePreviewCacheRef}
            voicePreviewError={voicePreviewError}
            setVoicePreviewError={setVoicePreviewError}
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
            chatSearchOpen={chatSearchOpen}
            setChatSearchOpen={setChatSearchOpen}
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
            t={t}
            handleAddApp={handleAddApp}
            handleAddPresetApp={handleAddPresetApp}
            handleChooseProgram={handleChooseProgram}
            handleMoveApp={handleMoveApp}
            handleRemoveApp={handleRemoveApp}
            installedApps={installedApps}
            installedAppsLoading={installedAppsLoading}
            installedAppsQuery={installedAppsQuery}
            setInstalledAppsQuery={setInstalledAppsQuery}
            loadInstalledApps={loadInstalledApps}
            newAppName={newAppName}
            setNewAppName={setNewAppName}
            newAppUrl={newAppUrl}
            setNewAppUrl={setNewAppUrl}
          />
        )}

        {/* ============================================================
            PAGE 5: ROBO (Liquid Glass & Glassmorphism)
            ============================================================ */}
        {activePage === 'robo' && (() => {
          const eyeColorOptions = [
            { name: 'White', label: langCode === 'tr' ? 'Beyaz' : 'White', hex: '#ffffff' },
            { name: 'Sky', label: langCode === 'tr' ? 'Mavi' : 'Sky', hex: '#38bdf8' },
            { name: 'Mint', label: langCode === 'tr' ? 'Nane' : 'Mint', hex: '#34d399' },
            { name: 'Violet', label: langCode === 'tr' ? 'Mor' : 'Violet', hex: '#a78bfa' },
            { name: 'Rose', label: langCode === 'tr' ? 'Pembe' : 'Rose', hex: '#f472b6' },
            { name: 'Amber', label: langCode === 'tr' ? 'Kehribar' : 'Amber', hex: '#fbbf24' },
          ];
          const emotionOptions = [
            { label: langCode === 'tr' ? '😊 Mutlu' : '😊 Happy', mood: 'happy' },
            { label: langCode === 'tr' ? '😍 Aşık' : '😍 In love', mood: 'inlove' },
            { label: langCode === 'tr' ? '🧐 Meraklı' : '🧐 Curious', mood: 'curious' },
            { label: langCode === 'tr' ? '🤨 Odaklı' : '🤨 Focused', mood: 'focus-arc' },
            { label: langCode === 'tr' ? '😉 Göz kırp' : '😉 Wink', mood: 'wink' },
            { label: langCode === 'tr' ? '😢 Üzgün' : '😢 Sad', mood: 'sad' },
            { label: langCode === 'tr' ? '😵 Baş dönmesi' : '😵 Dizzy', mood: 'dizzy' },
            { label: langCode === 'tr' ? '😴 Uykulu' : '😴 Sleepy', mood: 'dnd-sleep' },
            { label: langCode === 'tr' ? '💭 Düşünüyor' : '💭 Thinking', mood: 'thinking' },
          ];

          return (
            <div className="settings-page-body robo-lg-page">
              {/* Liquid Glass Hero */}
              <section className="robo-lg-hero">
                <div className="robo-lg-hero-glow" aria-hidden="true" />
                <div className="robo-lg-avatar-wrap">
                  <RoboCrownAvatar
                    outfit={resolveEffectiveOutfit(
                      settings.outfit,
                      Boolean(settings.seasonalOutfits),
                      settings.countryCode || 'AUTO'
                    )}
                    size={96}
                    eyeHex={settings.eyeColorHex || '#ffffff'}
                    bodyColor={settings.bodyColor || 'Night'}
                  />
                </div>
                <div className="ai-lg-hero-copy">
                  <span className="robo-lg-eyebrow">
                    {langCode === 'tr' ? 'BEDO KARAKTERİ' : 'BEDO CHARACTER'}
                  </span>
                  <h2>
                    Bedo <span>{langCode === 'tr' ? '& İfadeler' : '& Expressions'}</span>
                  </h2>
                  <p>
                    {langCode === 'tr'
                      ? 'Adadaki göz rengini, ses efektlerini, göz kırpma davranışını ve canlı ifadeleri buradan kontrol edin.'
                      : 'Control Bedo’s eye colour, sound effects, blinking behaviour, and live island expressions.'}
                  </p>
                </div>
                <div className="ai-lg-hero-action">
                  <button
                    type="button"
                    className="agents-lg-connect-btn"
                    onClick={() => setActivePage('wardrobe')}
                  >
                    <Shirt size={14} />
                    <span>{langCode === 'tr' ? 'Gardırobu Aç' : 'Open Wardrobe'}</span>
                  </button>
                </div>
              </section>

              {/* Eye Color & Visibility */}
              <section className="ai-lg-card">
                <div className="settings-row">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? 'Göz Rengi' : 'Eye Colour'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Adadaki Bedo gözlerinin parlama rengini seçin.'
                        : 'Pick the glow colour for Bedo’s eyes in the island.'}
                    </span>
                  </div>
                  <div className="robo-lg-swatches">
                    {eyeColorOptions.map((opt) => {
                      const selected = (settings.eyeColorHex || '#ffffff').toLowerCase() === opt.hex.toLowerCase();
                      return (
                        <button
                          key={opt.name}
                          type="button"
                          className={`robo-lg-swatch ${selected ? 'is-selected' : ''}`}
                          style={{ background: opt.hex }}
                          title={opt.label}
                          onClick={() => updateSetting({ eyeColorHex: opt.hex, eyeColorName: opt.name })}
                        />
                      );
                    })}
                  </div>
                </div>

                <div className="settings-row no-border">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? 'Adada Gözleri Göster' : 'Show Eyes in Island'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Ada beklemedeyken Bedo’nun gözlerini üst çubukta gösterir.'
                        : 'Shows Bedo’s eyes in the island when idle.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`settings-switch ${settings.roboEyesVisible !== false ? 'on' : ''}`}
                    onClick={() => updateSetting({ roboEyesVisible: settings.roboEyesVisible === false })}
                  >
                    <i />
                  </button>
                </div>
              </section>

              {/* Behaviour & Sound */}
              <section className="ai-lg-card">
                <div className="settings-row">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? 'Göz Kırpma' : 'Blinking'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Bedo’nun doğal aralıklarla göz kırpmasını sağlar.'
                        : 'Makes Bedo blink naturally at intervals.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`settings-switch ${settings.blinkingEnabled !== false ? 'on' : ''}`}
                    onClick={() => updateSetting({ blinkingEnabled: settings.blinkingEnabled === false })}
                  >
                    <i />
                  </button>
                </div>

                <div className="settings-row no-border">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? 'Bedo Ses Efektleri' : 'Bedo Sound Effects'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Tıklama, bildirim ve ifade tepkilerinde yumuşak ses efektleri çalar.'
                        : 'Plays subtle sound effects for taps, notifications, and reactions.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`settings-switch ${settings.soundEffects !== false ? 'on' : ''}`}
                    onClick={() => updateSetting({ soundEffects: settings.soundEffects === false })}
                  >
                    <i />
                  </button>
                </div>
              </section>

              {/* Live Expression Test */}
              <section className="ai-lg-card">
                <div className="robo-lg-emotions-head">
                  <div className="row-text-col">
                    <strong>{langCode === 'tr' ? 'Canlı İfade Testi' : 'Live Expression Test'}</strong>
                    <span>
                      {langCode === 'tr'
                        ? 'Adadaki Bedo’nun tepkisini anlık görmek için bir ifadeye tıklayın.'
                        : 'Click an expression to preview Bedo’s reaction live on the island.'}
                    </span>
                  </div>
                </div>
                <div className="robo-lg-emotions-grid">
                  {emotionOptions.map((em) => (
                    <button
                      key={em.mood}
                      type="button"
                      className={`robo-lg-emotion-btn ${activeTestEmotion === em.mood ? 'is-active' : ''}`}
                      onClick={() => {
                        setActiveTestEmotion(em.mood);
                        triggerEmotionOnIsland(em.mood);
                        setTimeout(() => {
                          setActiveTestEmotion((curr) => (curr === em.mood ? '' : curr));
                        }, 3200);
                      }}
                    >
                      <NotificationText text={em.label} />
                    </button>
                  ))}
                </div>
              </section>
            </div>
          );
        })()}

        {/* ============================================================
            PAGE 6: WARDROBE (Liquid Glass & Glassmorphism)
            ============================================================ */}
        {activePage === 'wardrobe' && (
          <WardrobeView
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
            fgSavedFeedback={fgSavedFeedback}
            setFgSavedFeedback={setFgSavedFeedback}
            fgStats={fgStats}
            setFgStats={setFgStats}
            installedApps={installedApps}
            installedAppsLoading={installedAppsLoading}
            loadInstalledApps={loadInstalledApps}
          />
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
          </motion.div>
        </AnimatePresence>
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

      <AnimatePresence>
      {settingsLoaded && (showOnboarding || settings.onboardingCompleted === false) && (
        <motion.div
          key="welcome-backdrop"
          className="bedo-welcome-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Bedo Welcome"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
        >
          <motion.div
            className="bedo-welcome-card"
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30, mass: 0.9 }}
          >
            <div className="bedo-welcome-steps">
              {[1, 2, 3].map((step) => (
                <span key={step} className={`bedo-welcome-pip ${onboardingStep === step ? 'is-active' : onboardingStep > step ? 'is-done' : ''}`} />
              ))}
            </div>

            <AnimatePresence mode="wait">
            {onboardingStep === 1 && (
              <motion.div
                key="welcome-step-1"
                className="bedo-welcome-body"
                initial={{ opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -18 }}
                transition={{ type: 'spring', stiffness: 380, damping: 30 }}
              >
                <div className="bedo-welcome-orb">
                  <span />
                  <span />
                </div>
                <h2>{langCode === 'tr' ? 'Bedo’ya Hoş Geldiniz' : 'Welcome to Bedo'}</h2>
                <p>
                  {langCode === 'tr'
                    ? 'Windows için akıllı Dynamic Island ve sesli yapay zekâ asistanınız. Başlamak için dilinizi ve adınızı seçin.'
                    : 'Your intelligent Dynamic Island and voice AI assistant for Windows. Choose your language and name to begin.'}
                </p>

                <div className="bedo-welcome-fields">
                  <div className="bedo-welcome-field">
                    <label>{langCode === 'tr' ? 'Dil / Language' : 'Language'}</label>
                    <div className="seg-btn-group bedo-welcome-seg">
                      {[
                        { value: 'Turkish', code: 'tr', label: 'Türkçe' },
                        { value: 'English', code: 'en', label: 'English' },
                      ].map((lng) => (
                        <button
                          key={lng.value}
                          type="button"
                          className={`seg-choice-btn ${langCode === lng.code ? 'active' : ''}`}
                          onClick={() => updateSetting({ language: lng.value })}
                        >
                          {lng.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="bedo-welcome-field">
                    <label>{t('settings.general.themeTitle')}</label>
                    <ThemeSelector
                      theme={settings.theme}
                      langCode={langCode}
                      onChange={(nextTheme) => updateSetting({ theme: nextTheme })}
                    />
                  </div>
                  <div className="bedo-welcome-field">
                    <label>{langCode === 'tr' ? 'Adınız' : 'Your Name'}</label>
                    <input
                      type="text"
                      className="settings-input full"
                      placeholder={langCode === 'tr' ? 'Örn. Ahmet' : 'e.g. Alex'}
                      value={settings.userName || ''}
                      onChange={(e) => updateSetting({ userName: e.target.value })}
                    />
                  </div>
                </div>
              </motion.div>
            )}

            {onboardingStep === 2 && (
              <motion.div
                key="welcome-step-2"
                className="bedo-welcome-body"
                initial={{ opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -18 }}
                transition={{ type: 'spring', stiffness: 380, damping: 30 }}
              >
                <h2>{langCode === 'tr' ? 'Bedo Ses ve API Kurulumu' : 'Voice & API Setup'}</h2>
                <p>
                  {langCode === 'tr'
                    ? 'Sesli asistan için Google Gemini API anahtarınızı ve Bedo’nun ses tonunu seçebilirsiniz.'
                    : 'Enter your Google Gemini API key for voice AI and pick Bedo’s voice.'}
                </p>

                <div className="bedo-welcome-fields">
                  <div className="bedo-welcome-field">
                    <label>
                      {langCode === 'tr' ? 'Gemini API Anahtarı (İsteğe Bağlı)' : 'Gemini API Key (Optional)'}
                    </label>
                    <input
                      type="password"
                      className="settings-input full"
                      placeholder="AIzaSy..."
                      value={settings.geminiApiKey || ''}
                      onChange={(e) => updateSetting({ geminiApiKey: e.target.value })}
                    />
                  </div>
                  <div className="bedo-welcome-field">
                    <label>{langCode === 'tr' ? 'Bedo Sesi' : 'Bedo Voice'}</label>
                    <div className="seg-btn-group">
                      {['Charon', 'Fenrir', 'Puck', 'Aoede', 'Zephyr'].map((v) => (
                        <button
                          key={v}
                          type="button"
                          className={`seg-choice-btn ${(settings.bedoVoice || 'Charon') === v ? 'active' : ''}`}
                          onClick={() => updateSetting({ bedoVoice: v })}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="bedo-welcome-switch-row">
                    <span>{langCode === 'tr' ? 'Windows ile başlat' : 'Start with Windows'}</span>
                    <button
                      type="button"
                      className={`settings-switch ${settings.startWithWindows !== false ? 'on' : ''}`}
                      onClick={() => updateSetting({ startWithWindows: settings.startWithWindows === false })}
                    >
                      <i />
                    </button>
                  </div>
                </div>
              </motion.div>
            )}

            {onboardingStep === 3 && (
              <motion.div
                key="welcome-step-3"
                className="bedo-welcome-body"
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94 }}
                transition={{ type: 'spring', stiffness: 380, damping: 28 }}
              >
                <div className="bedo-welcome-check">
                  <Check size={26} strokeWidth={2.5} />
                </div>
                <h2>{langCode === 'tr' ? 'Her Şey Hazır!' : 'All Set!'}</h2>
                <p>
                  {langCode === 'tr'
                    ? 'Ekranın üstündeki Dynamic Island’a dokunun veya istediğiniz an "Bedo" diyerek asistanınızı uyandırın.'
                    : 'Tap the Dynamic Island at the top of your screen or say "Bedo" anytime to wake your assistant.'}
                </p>
                <div className="bedo-welcome-shortcuts">
                  <div className="bedo-welcome-shortcut-card">
                    <strong>Ctrl+Alt+T</strong>
                    <span>{langCode === 'tr' ? 'Adayı Aç / Kapat' : 'Toggle Island'}</span>
                  </div>
                  <div className="bedo-welcome-shortcut-card">
                    <strong>Ctrl+Alt+Space</strong>
                    <span>{langCode === 'tr' ? 'Bedo ile Konuş' : 'Talk to Bedo'}</span>
                  </div>
                  <div className="bedo-welcome-shortcut-card">
                    <strong>{langCode === 'tr' ? 'Akıllı Odak' : 'Smart Focus'}</strong>
                    <span>{langCode === 'tr' ? 'Sayaç & Koruma' : 'Timer & Guard'}</span>
                  </div>
                </div>
              </motion.div>
            )}
            </AnimatePresence>

            <div className="bedo-welcome-footer">
              {onboardingStep > 1 ? (
                <button
                  type="button"
                  className="dark-pill-btn"
                  onClick={() => setOnboardingStep((s) => Math.max(1, s - 1))}
                >
                  {langCode === 'tr' ? 'Geri' : 'Back'}
                </button>
              ) : (
                <button
                  type="button"
                  className="dark-pill-btn"
                  onClick={() => {
                    updateSetting({ onboardingCompleted: true });
                    setShowOnboarding(false);
                  }}
                >
                  {langCode === 'tr' ? 'Atla' : 'Skip'}
                </button>
              )}

              {onboardingStep < 3 ? (
                <button
                  type="button"
                  className="white-pill-btn"
                  onClick={() => setOnboardingStep((s) => Math.min(3, s + 1))}
                >
                  {langCode === 'tr' ? 'Devam Et' : 'Continue'}
                </button>
              ) : (
                <button
                  type="button"
                  className="white-pill-btn"
                  onClick={() => {
                    updateSetting({ onboardingCompleted: true });
                    setShowOnboarding(false);
                  }}
                >
                  {langCode === 'tr' ? 'Bedo’yu Başlat' : 'Start Bedo'}
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
    </LanguageProvider>
  );
}
