const {
  app,
  BrowserWindow,
  screen,
  ipcMain,
  clipboard,
  shell,
  desktopCapturer,
  Tray,
  Menu,
  nativeImage,
  dialog,
  globalShortcut,
  session,
  net,
  safeStorage,
  powerMonitor,
} = require('electron');
const path = require('path');
const { execFile, spawn } = require('child_process');
const http = require('http');
const https = require('https');
const dns = require('dns');
const os = require('os');
const fs = require('fs');
const { fileURLToPath } = require('url');
const { executeLocalRagSearch } = require('./local-rag-bridge.cjs');
const { buildNotchShapeRects: buildNotchShapeRectsCore } = require('./notch-shape.cjs');
const { createWarmSpeechWorker } = require('./speech-worker.cjs');
const { createWebRagEngine } = require('./web-rag-engine.cjs');
const { createLlmClient } = require('./llm-client.cjs');
const { createAiHistoryLoader } = require('./ai-history-loader.cjs');
const { loadWindowRenderer, createDistAutoReloader } = require('./renderer-loader.cjs');
const {
  EMPTY_MEDIA_STATE,
  getDataUrlDimensions: getDataUrlDimensionsCore,
  isBrowserMediaSource,
  createAlbumCoverFetcher,
} = require('./media-cover-fetcher.cjs');
const { createLyricsService } = require('./lyrics-service.cjs');
const { shouldSuppressTransientMediaSwap } = require('./media-session-policy.cjs');
const {
  PAUSED_TRACK_SIG_TTL_MS,
  SUPPRESSED_SIG_TTL_MS,
  normalizeTrackCoverKey,
  computeDataUrlSignature,
  isSameTrackMetadataHydration,
  shouldUpgradeLowResVideoThumbnail,
  evaluateIncomingTrackCover,
  shouldContinueSkipFollowupPoll,
} = require('./media-cover-policy.cjs');
const lyricsService = createLyricsService();
const { analyzeScreenImage } = require('./robo-vision.cjs');
const {
  decodeToastPayloadBuffer,
  isSafeLaunchUri,
  extractGmailEntryLink,
  extractExecutableNameFromShortcut,
  resolveShortcutExecutableName,
  resolveShortcutToastClsid,
  parseToastPayloadXml,
  toastXmlMatchesNotification,
  resolveNotificationActivationPlan,
  shouldTryNativeComActivation,
  shouldTryActionCenterInvoke,
} = require('./notification-activator.cjs');
const {
  createNotificationDedupeGuard,
  isWhatsAppNotification,
  readBaselineWpnToasts,
} = require('./notification-dedupe.cjs');
const {
  resolveBackgroundPollIntervals,
  computeCursorPollDelay,
  computeFastPngSignature,
} = require('./power-poll-policy.cjs');
const {
  evaluateIslandPointerState,
  TUCK_WAKE_DWELL_MS,
} = require('./island-pointer-policy.cjs');
const {
  DEFAULT_GPU_PREFERENCE,
  normalizeGpuPreference,
  normalizeSafeGraphics,
  readEarlyBootGpuSettings,
  applyBootGpuFlags,
  syncWindowsUserGpuPreference,
} = require('./gpu-policy.cjs');
const {
  buildSettingsWindowOptions,
  attachSettingsWindowReveal,
} = require('./settings-window-policy.cjs');
const { createIslandTopmostGuard } = require('./island-topmost-guard.cjs');
try { dns.setDefaultResultOrder('ipv4first'); } catch {}
try { app.commandLine.appendSwitch('disable-ipv6'); } catch {}
if (process.platform === 'win32') {
  try { app.setAppUserModelId('com.bedo.assistant'); } catch {}
}

function ignoreBrokenPipeError(err) {
  if (!err || err.code === 'EPIPE' || err.code === 'EOF' || err.code === 'ERR_STREAM_DESTROYED') {
    return;
  }
}
try { process.stdout?.on?.('error', ignoreBrokenPipeError); } catch {}
try { process.stderr?.on?.('error', ignoreBrokenPipeError); } catch {}
process.on('uncaughtException', (err) => {
  if (err && (err.code === 'EPIPE' || err.code === 'EOF' || err.code === 'ERR_STREAM_DESTROYED')) {
    return;
  }
  try {
    dialog.showErrorBox('Bedo Main Process Error', String(err?.stack || err?.message || err));
  } catch {}
});
const { DropShareServer } = require('./drop-share-server.cjs');
const { normalizeLanguage, getLocale, t: trMain } = require('./i18n.cjs');
const { buildAgendaAddedNotification } = require('./calendar-date-format.cjs');
const {
  GHelperBridgeClient,
  checkScheduledTaskStatus: checkGHelperTaskStatus,
  installScheduledTask: installGHelperTask,
  startScheduledTask: startGHelperTask,
  resolveGHelperToast,
  readGHelperStatus,
} = require('./ghelper-service.cjs');
const { createPerfMonitor } = require('./perf-monitor.cjs');
const { BedoService } = require('./bedo-service.cjs');
// [Bedo Operator]
const { OperatorBridge } = require('./operator-bridge.cjs');
// [/Bedo Operator]
const { ensurePythonRuntimeBackground, getAvailablePythonExe, getPythonBootstrapStatus } = require('./python-bootstrap.cjs');
const { isKickStream, fetchKickStreamerCover } = require('./kick-cover.cjs');
const { fetchYouTubeHdThumbnail } = require('./youtube-cover.cjs');
const { queryWindowsBatteryEta } = require('./battery-eta.cjs');
const { createWindowsBannerSuppressor } = require('./win-banner-suppressor.cjs');
const { createWindowsOsdSuppressor } = require('./win-osd-suppressor.cjs');
const { syncWindowsStartup } = require('./startup-policy.cjs');
const { createPeekWatcher } = require('./peek-watcher.cjs');
const { createFxService } = require('./peek-fx-service.cjs');
const { resolveSystemWatcherCommand } = require('./system-watcher-launcher.cjs');
const {
  MEMORY_SWITCHES,
  CACHE_LIMITS,
  applyBootMemorySwitches,
  setBoundedMapEntry,
  trimMapToSize,
  createTtlCache,
  createMemoryHygieneController,
  collectMemoryDiagnostics,
} = require('./memory-policy.cjs');
const {
  DEFAULT_GEMINI_FALLBACK_CHAIN,
  PREFERRED_FAST_GEMINI,
  DEFAULT_GEMINI_AUDIO_TRANSCRIPTION_MODELS,
  parseGeminiVersionTuple,
  compareGeminiVersionTuples,
  rankGeminiModels,
  isGeminiAuthError,
  isGeminiModelUnavailableError,
} = require('./gemini-models.cjs');
const { transformNoteWithAi } = require('./note-ai.cjs');
const perfMonitor = createPerfMonitor();
let bedoService = null;
// [Bedo Operator]
let operatorBridge = null;
// [/Bedo Operator]
let windowsBannerSuppressor = null;
let modeBannerSuppressionOverride = false;
let windowsOsdSuppressor = null;
let notificationDedupeGuard = null;

function getNotificationDedupeGuard() {
  if (!notificationDedupeGuard) {
    notificationDedupeGuard = createNotificationDedupeGuard({
      stateFilePath: path.join(app.getPath('userData'), 'notification-dedupe-state.json'),
    });
  }
  return notificationDedupeGuard;
}

function seedNotificationDedupeBaseline(minAgeMs = 5000) {
  try {
    const rows = readBaselineWpnToasts();
    getNotificationDedupeGuard().seedBaseline(rows, { minAgeMs });
  } catch {}
}

function getWindowsBannerSuppressor() {
  if (!windowsBannerSuppressor) {
    windowsBannerSuppressor = createWindowsBannerSuppressor({
      backupFilePath: path.join(app.getPath('userData'), 'windows-banner-backup.json'),
    });
  }
  return windowsBannerSuppressor;
}

function broadcastWindowsBannerStatus() {
  if (!settingsWindow || settingsWindow.isDestroyed()) return;
  try {
    const status = getWindowsBannerSuppressor().getStatusSync();
    settingsWindow.webContents.send('windows-banner-status-update', status);
  } catch {}
}

function syncWindowsBannerSuppressorBackground() {
  try {
    const effectiveBannerSettings = modeBannerSuppressionOverride
      ? { ...userSettings, suppressWindowsBanners: true, windowsNotifications: true }
      : userSettings;
    return getWindowsBannerSuppressor()
      .syncWithSettings(effectiveBannerSettings)
      .then((res) => {
        broadcastWindowsBannerStatus();
        return res;
      })
      .catch((err) => {
        console.warn('[win-banner-suppressor] sync failed:', err?.message || err);
        broadcastWindowsBannerStatus();
        return { ok: false, error: err?.message || String(err) };
      });
  } catch (err) {
    return Promise.resolve({ ok: false, error: err?.message || String(err) });
  }
}

function handleInterceptedOsdKeyAction(action) {
  if (!systemWatcherProc || !systemWatcherProc.stdin || systemWatcherProc.stdin.destroyed) {
    return;
  }
  try {
    if (action === 'volume_mute') {
      const currentVol =
        lastSystemAudioState.initialized && typeof lastSystemAudioState.value === 'number'
          ? lastSystemAudioState.value
          : 50;
      const nextMuted = !lastSystemAudioState.muted;
      lastSystemAudioState = { value: currentVol, muted: nextMuted, initialized: true };
      systemWatcherProc.stdin.write('toggle-mute\n');
      if (mainWindow && !mainWindow.isDestroyed() && isGameOptHudAllowed()) {
        ensureWindowVisibleForHud();
        mainWindow.webContents.send('system-hud', {
          type: 'volume',
          value: currentVol,
          muted: nextMuted,
          isInit: false,
        });
      }
      return;
    }
    if (action === 'volume_up' || action === 'volume_down') {
      const current =
        lastSystemAudioState.initialized && typeof lastSystemAudioState.value === 'number'
          ? lastSystemAudioState.value
          : 50;
      const delta = action === 'volume_up' ? 2 : -2;
      const nextVol = Math.max(0, Math.min(100, Math.round(current + delta)));
      const nextMuted = nextVol <= 0;
      lastSystemAudioState = { value: nextVol, muted: nextMuted, initialized: true };
      systemWatcherProc.stdin.write(`set-volume:${nextVol}\n`);
      if (mainWindow && !mainWindow.isDestroyed() && isGameOptHudAllowed()) {
        ensureWindowVisibleForHud();
        mainWindow.webContents.send('system-hud', {
          type: 'volume',
          value: nextVol,
          muted: nextMuted,
          isInit: false,
        });
      }
    }
  } catch {}
}

let systemWatcherUnified = false;
const unifiedOsdState = { supported: process.platform === 'win32', active: false, interceptedCount: 0, error: '' };

function isUnifiedHelperRunning() {
  return Boolean(
    systemWatcherUnified &&
    systemWatcherProc &&
    !systemWatcherProc.killed &&
    systemWatcherProc.exitCode === null &&
    systemWatcherProc.stdin &&
    systemWatcherProc.stdin.writable
  );
}

function sendUnifiedHelperCommand(cmd) {
  if (!isUnifiedHelperRunning()) return false;
  try {
    systemWatcherProc.stdin.write(`${cmd}\n`);
    return true;
  } catch {
    return false;
  }
}

function getWindowsOsdSuppressor() {
  if (!windowsOsdSuppressor) {
    windowsOsdSuppressor = createWindowsOsdSuppressor({
      onKeyAction: handleInterceptedOsdKeyAction,
      onStatusChange: (status) => {
        if (!settingsWindow || settingsWindow.isDestroyed()) return;
        try {
          settingsWindow.webContents.send('windows-osd-status-update', status);
        } catch {}
      },
    });
  }
  return windowsOsdSuppressor;
}

function syncWindowsOsdSuppressorBackground() {
  try {
    if (isUnifiedHelperRunning()) {
      try { windowsOsdSuppressor?.stop?.(); } catch {}
      const want = Boolean(userSettings.suppressWindowsOsd);
      sendUnifiedHelperCommand(want ? 'osd-start' : 'osd-stop');
      unifiedOsdState.active = want;
      if (settingsWindow && !settingsWindow.isDestroyed()) {
        try { settingsWindow.webContents.send('windows-osd-status-update', { ...unifiedOsdState }); } catch {}
      }
      return Promise.resolve({ ...unifiedOsdState });
    }
    return getWindowsOsdSuppressor()
      .syncWithSettings(userSettings)
      .catch((err) => {
        console.warn('[win-osd-suppressor] sync failed:', err?.message || err);
        return { ok: false, error: err?.message || String(err) };
      });
  } catch (err) {
    return Promise.resolve({ ok: false, error: err?.message || String(err) });
  }
}

// =========================================================================
// BEDO CHAT HISTORY (Persistent JSON in userData)
// =========================================================================
const MAX_BEDO_CHAT_HISTORY = 300;
const BEDO_SESSION_IDLE_MS = 45 * 60 * 1000;
let bedoChatHistoryCache = null;
let activeLiveBedoTurnId = null;
let activeBedoSessionId = null;
let explicitBedoSession = false;
let liveBedoSaveTimer = null;

function createBedoSessionId(ts = Date.now()) {
  return `sess_${ts}_${Math.random().toString(36).slice(2, 6)}`;
}

function getBedoChatHistoryPath() {
  return path.join(app.getPath('userData'), 'bedo-chat-history.json');
}

function _dedupeBedoChatHistory(entries) {
  if (!Array.isArray(entries)) return [];
  const cleaned = [];
  for (const item of entries) {
    if (!item || typeof item !== 'object') continue;
    const u = String(item.userText || '').trim();
    const a = String(item.assistantText || '').trim();
    if (!u && !a) continue;
    // Drop orphaned empty-reply entry if an adjacent entry has the same userText within 60s
    if (!a) {
      const ts = Number(item.timestamp) || 0;
      const hasFilledSibling = entries.some(
        (other) =>
          other !== item &&
          String(other?.userText || '').trim().toLowerCase() === u.toLowerCase() &&
          String(other?.assistantText || '').trim().length > 0 &&
          Math.abs((Number(other?.timestamp) || 0) - ts) < 60000
      );
      if (hasFilledSibling) continue;
    }
    cleaned.push({ ...item });
  }

  // Assign sessionId to any legacy entries without one (chronologically grouped by 45-min gap)
  const chrono = [...cleaned].sort((a, b) => (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0));
  let curSess = null;
  let lastTs = 0;
  for (const item of chrono) {
    const ts = Number(item.timestamp) || Date.now();
    if (item.sessionId) {
      curSess = item.sessionId;
      lastTs = ts;
      continue;
    }
    if (!curSess || ts - lastTs > BEDO_SESSION_IDLE_MS) {
      curSess = createBedoSessionId(ts);
    }
    item.sessionId = curSess;
    lastTs = ts;
  }

  return cleaned.slice(0, MAX_BEDO_CHAT_HISTORY);
}

function ensureActiveBedoSessionId() {
  const list = loadBedoChatHistory();
  if (activeBedoSessionId) {
    if (explicitBedoSession) return activeBedoSessionId;
    const latestInSession = list.find((item) => item.sessionId === activeBedoSessionId);
    if (!latestInSession || Date.now() - (Number(latestInSession.timestamp) || 0) <= BEDO_SESSION_IDLE_MS) {
      return activeBedoSessionId;
    }
  }
  if (list.length > 0 && list[0].sessionId && Date.now() - (Number(list[0].timestamp) || 0) <= BEDO_SESSION_IDLE_MS) {
    activeBedoSessionId = list[0].sessionId;
    return activeBedoSessionId;
  }
  activeBedoSessionId = createBedoSessionId();
  return activeBedoSessionId;
}

function loadBedoChatHistory() {
  if (Array.isArray(bedoChatHistoryCache)) return bedoChatHistoryCache;
  try {
    const file = getBedoChatHistoryPath();
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(parsed)) {
        const cleaned = _dedupeBedoChatHistory(parsed);
        bedoChatHistoryCache = cleaned;
        if (cleaned.length !== parsed.length) {
          try {
            fs.writeFileSync(file, JSON.stringify(cleaned, null, 2), 'utf8');
          } catch {}
        }
        return bedoChatHistoryCache;
      }
    }
  } catch (err) {
    console.warn('[BedoChatHistory] load failed:', err?.message);
  }
  bedoChatHistoryCache = [];
  return bedoChatHistoryCache;
}

function broadcastBedoChatHistory(list) {
  const payload = Array.isArray(list) ? list : loadBedoChatHistory();
  if (mainWindow && !mainWindow.isDestroyed()) {
    try { mainWindow.webContents.send('bedo-chat-history-update', payload); } catch {}
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    try { settingsWindow.webContents.send('bedo-chat-history-update', payload); } catch {}
  }
}

function broadcastBedoChatSync(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    try { mainWindow.webContents.send('bedo-chat-sync', payload); } catch {}
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    try { settingsWindow.webContents.send('bedo-chat-sync', payload); } catch {}
  }
}

const _POISON_REPLY_RE = /(canlı internet erişimim|web arama aracım olmadığı|hızlıca bir arama yapıyorum|lütfen bekleyin|^(400|401|403|429|500):|API isteği başarısız|şu anda yoğun)/i;

function getCleanSessionTurns(sessionId, maxTurns = 6) {
  const list = loadBedoChatHistory();
  return list
    .filter((item) => {
      if (item.sessionId !== sessionId) return false;
      const u = String(item.userText || '').trim();
      const a = String(item.assistantText || '').trim();
      if (!u || !a) return false;
      if (_POISON_REPLY_RE.test(a)) return false;
      return true;
    })
    .sort((a, b) => (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0))
    .slice(-maxTurns)
    .map((item) => ({
      userText: String(item.userText || '').trim().slice(0, 600),
      assistantText: String(item.assistantText || '').trim().slice(0, 900),
    }));
}

function loadUserMemoryContextForPrompt() {
  const lines = [];
  if (userSettings.userName && String(userSettings.userName).trim()) {
    lines.push(`- Kullanıcı adı: ${String(userSettings.userName).trim()}`);
  }
  try {
    const candidates = [
      process.resourcesPath ? path.join(process.resourcesPath, 'bedo-runtime', 'memory', 'memory.json') : '',
      path.join(__dirname, 'bedo-runtime', 'memory', 'memory.json'),
    ].filter(Boolean);
    const memFile = candidates.find((p) => fs.existsSync(p));
    if (memFile) {
      const mem = JSON.parse(fs.readFileSync(memFile, 'utf8'));
      for (const [cat, bucket] of Object.entries(mem || {})) {
        if (cat === 'whatsapp_contacts' || !bucket) continue;
        if (typeof bucket === 'object') {
          for (const [k, v] of Object.entries(bucket)) {
            const val = v && typeof v === 'object' ? v.value ?? JSON.stringify(v) : v;
            if (val) lines.push(`- ${cat}/${k}: ${String(val).slice(0, 180)}`);
          }
        } else {
          lines.push(`- ${cat}: ${String(bucket).slice(0, 180)}`);
        }
      }
    }
  } catch {}
  return lines.length > 0 ? `[KULLANICI HAFIZASI]\n${lines.slice(0, 18).join('\n')}\n\n` : '';
}

function flushBedoChatHistoryToDisk() {
  if (liveBedoSaveTimer) {
    clearTimeout(liveBedoSaveTimer);
    liveBedoSaveTimer = null;
  }
  const list = loadBedoChatHistory();
  try {
    const file = getBedoChatHistoryPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(list, null, 2), 'utf8');
  } catch (err) {
    console.warn('[BedoChatHistory] save failed:', err?.message);
  }
}

function scheduleBedoChatHistorySave() {
  if (liveBedoSaveTimer) clearTimeout(liveBedoSaveTimer);
  liveBedoSaveTimer = setTimeout(() => {
    flushBedoChatHistoryToDisk();
  }, 450);
}

function appendBedoChatEntry({ sessionId: explicitSid = '', userText = '', assistantText = '', provider = 'Bedo', source = 'text', timestamp = Date.now() }) {
  const cleanUser = String(userText || '').trim();
  const cleanAssistant = String(assistantText || '').trim();
  if (!cleanUser && !cleanAssistant) return null;
  const list = loadBedoChatHistory();
  if (explicitSid) {
    activeBedoSessionId = explicitSid;
    explicitBedoSession = true;
  }
  const sessionId = explicitSid || ensureActiveBedoSessionId();
  const entry = {
    id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    sessionId,
    userText: cleanUser,
    assistantText: cleanAssistant,
    provider: String(provider || 'Bedo'),
    source: source === 'voice' || source === 'vision' ? source : 'text',
    timestamp: Number(timestamp) || Date.now(),
  };
  bedoChatHistoryCache = [entry, ...list].slice(0, MAX_BEDO_CHAT_HISTORY);
  flushBedoChatHistoryToDisk();
  broadcastBedoChatHistory(bedoChatHistoryCache);
  return entry;
}

function upsertLiveBedoChatTurn(role, rawText, { isNewTurn = false, source = 'voice', provider = 'Bedo' } = {}) {
  const clean = String(rawText || '').trim();
  if (!clean) return;
  const list = loadBedoChatHistory();
  let target = activeLiveBedoTurnId ? list.find((item) => item.id === activeLiveBedoTurnId) : null;

  if (role === 'user') {
    const samePendingUser =
      target &&
      !target.assistantText &&
      Date.now() - Number(target.timestamp || 0) <= 20000 &&
      (target.userText.toLowerCase() === clean.toLowerCase() ||
        clean.toLowerCase().startsWith(target.userText.toLowerCase()) ||
        target.userText.toLowerCase().startsWith(clean.toLowerCase()));

    const shouldStartNew =
      !samePendingUser &&
      (isNewTurn ||
        !target ||
        Boolean(target.assistantText) ||
        Date.now() - Number(target.timestamp || 0) > 60000);
    if (shouldStartNew) {
      const sessionId = ensureActiveBedoSessionId();
      const entry = {
        id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        sessionId,
        userText: clean,
        assistantText: '',
        provider: String(provider || 'Bedo'),
        source: source === 'text' ? 'text' : 'voice',
        timestamp: Date.now(),
      };
      activeLiveBedoTurnId = entry.id;
      bedoChatHistoryCache = [entry, ...list].slice(0, MAX_BEDO_CHAT_HISTORY);
    } else {
      target.userText = clean;
      if (source === 'text') target.source = 'text';
      target.timestamp = Date.now();
      bedoChatHistoryCache = [...list];
    }
  } else if (role === 'assistant') {
    if (!target) {
      const sessionId = ensureActiveBedoSessionId();
      const entry = {
        id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        sessionId,
        userText: '',
        assistantText: clean,
        provider: String(provider || 'Bedo'),
        source: source === 'text' ? 'text' : 'voice',
        timestamp: Date.now(),
      };
      activeLiveBedoTurnId = entry.id;
      bedoChatHistoryCache = [entry, ...list].slice(0, MAX_BEDO_CHAT_HISTORY);
    } else {
      target.assistantText = clean;
      target.provider = String(provider || target.provider || 'Bedo');
      bedoChatHistoryCache = [...list];
    }
  }
  scheduleBedoChatHistorySave();
  broadcastBedoChatHistory(bedoChatHistoryCache);
}

function hasConfiguredGeminiKey() {
  return Boolean(String(userSettings.geminiApiKey || process.env.GEMINI_API_KEY || '').trim());
}

function getLocalRagEnvOverrides() {
  const dirs = Array.isArray(userSettings.ragDirectories)
    ? userSettings.ragDirectories.map((d) => String(d || '').trim()).filter(Boolean)
    : [];
  return {
    BEDO_GEMINI_API_KEY: userSettings.geminiApiKey || process.env.GEMINI_API_KEY || '',
    BEDO_OPENAI_API_KEY: userSettings.codexApiKey || userSettings.openaiApiKey || process.env.OPENAI_API_KEY || '',
    BEDO_ANTHROPIC_API_KEY: userSettings.claudeApiKey || process.env.ANTHROPIC_API_KEY || '',
    BEDO_TAVILY_API_KEY: userSettings.tavilyApiKey || process.env.TAVILY_API_KEY || '',
    BEDO_SERPER_API_KEY: userSettings.serperApiKey || process.env.SERPER_API_KEY || '',
    ...(dirs.length > 0 ? { BEDO_RAG_DIRS: dirs.join(path.delimiter) } : {}),
  };
}

function buildDefaultBedoStartOptions({ startPaused = true } = {}) {
  return {
    apiKey: userSettings.geminiApiKey || process.env.GEMINI_API_KEY || '',
    openaiApiKey: userSettings.codexApiKey || userSettings.openaiApiKey || process.env.OPENAI_API_KEY || '',
    anthropicApiKey: userSettings.claudeApiKey || process.env.ANTHROPIC_API_KEY || '',
    tavilyApiKey: userSettings.tavilyApiKey || process.env.TAVILY_API_KEY || '',
    serperApiKey: userSettings.serperApiKey || process.env.SERPER_API_KEY || '',
    ragDirectories: Array.isArray(userSettings.ragDirectories) ? userSettings.ragDirectories : [],
    voice: userSettings.bedoVoice || 'Charon',
    speakerVolume: Number.isFinite(Number(userSettings.bedoSpeakerVolume))
      ? Number(userSettings.bedoSpeakerVolume)
      : 1,
    speakerMuted: Boolean(userSettings.bedoSpeakerMuted),
    startPaused: Boolean(startPaused),
    startMuted: Boolean(lastSystemMicMuted),
    enableWake: userSettings.bedoEnableWake !== false,
    enableClap: false,
  };
}

function getBedoService() {
  if (bedoService) return bedoService;
  bedoService = new BedoService();
  bedoService.on('event', (msg) => {
    if (msg?.type === 'wake' && mainWindow && !mainWindow.isDestroyed()) {
      try {
        if (!mainWindow.isVisible()) mainWindow.showInactive();
        mainWindow.setAlwaysOnTop(true, 'screen-saver');
      } catch {}
    }
    try {
      if (msg?.type === 'user_transcript') {
        upsertLiveBedoChatTurn('user', msg.text, { isNewTurn: Boolean(msg.new_turn), source: 'voice' });
      } else if (msg?.type === 'assistant_transcript') {
        upsertLiveBedoChatTurn('assistant', msg.text, { source: 'voice' });
      } else if (msg?.type === 'log') {
        if (msg.role === 'user') {
          const cleanUser = String(msg.text || '').replace(/^Siz:\s*/i, '').trim();
          upsertLiveBedoChatTurn('user', cleanUser, {
            isNewTurn: msg.source !== 'voice',
            source: msg.source === 'voice' ? 'voice' : 'text',
          });
        } else if (msg.role === 'assistant') {
          const cleanAssistant = String(msg.text || '').replace(/^Bedo:\s*/i, '').trim();
          upsertLiveBedoChatTurn('assistant', cleanAssistant, { source: 'voice' });
        }
      }
    } catch {}
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('bedo-event', msg);
    }
    // [Bedo Operator]
    if (msg?.type === 'operator_voice_task') {
      const voiceGoal = String(msg.goal || '').trim();
      if (voiceGoal) {
        try {
          // Pause live microphone listening while Operator executes multi-step GUI actions
          try { bedoService?.setPaused?.(true); } catch {}
          const preferredVoiceOpProvider =
            userSettings.geminiApiKey && userSettings.geminiEnabled !== false
              ? 'gemini'
              : (userSettings.codexApiKey || userSettings.openaiApiKey) && userSettings.codexEnabled !== false
                ? 'openai'
                : 'anthropic';
          const bridge = getOperatorBridge();
          const curState = bridge.getStatus()?.state;
          if (curState === 'running' || curState === 'awaiting_approval') {
            bridge.steerTask({
              text: voiceGoal,
              provider: preferredVoiceOpProvider,
              language: normalizeLanguage(userSettings.language) || 'tr',
              source: 'voice',
            });
          } else {
            bridge.startTask({
              goal: voiceGoal,
              provider: preferredVoiceOpProvider,
              language: normalizeLanguage(userSettings.language) || 'tr',
              source: 'voice',
            });
          }
        } catch {}
      }
    }
    // [/Bedo Operator]
  });
  bedoService.on('status', (status) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('bedo-status', status);
    }
  });
  bedoService.on('stderr', (line) => {
    console.warn('[Bedo]', line);
  });
  return bedoService;
}

// [Bedo Operator]
function getOperatorBridge() {
  if (operatorBridge) return operatorBridge;
  operatorBridge = new OperatorBridge({
    electronApp: app,
    BrowserWindow,
    globalShortcut,
    screen,
    getSettingsFn: () => userSettings,
    onRevealIslandFn: () => {
      try {
        showIslandWindow?.({ focus: false });
      } catch {}
    },
    onPrepareDesktopTaskFn: () => {
      let mainHwnd = 0;
      try {
        mainHwnd = Number(getMainWindowHwndString()) || 0;
      } catch {}
      try {
        // Release keyboard/OS focus from Dynamic Island back to the underlying user window
        if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused()) {
          mainWindow.blur();
        }
      } catch {}
      return { mainHwnd };
    },
  });
  operatorBridge.on('event', (ev) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainWindow.webContents.send('operator-event', ev);
      } catch {}
    }
    try {
      if (ev?.type === 'task_completed' || ev?.type === 'task_error' || ev?.type === 'task_stopped') {
        const goal = String(ev.goal || '').trim();
        const assistantText =
          ev.type === 'task_completed'
            ? String(ev.summary || '').trim()
            : ev.type === 'task_error'
              ? String(ev.error || '').trim()
              : String(ev.reason || '').trim();
        if (goal && assistantText) {
          appendBedoChatEntry({
            userText: goal,
            assistantText,
            provider: 'Bedo Operator',
            source: 'text',
          });
        }
      }
    } catch {}
  });
  operatorBridge.on('status', (status) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainWindow.webContents.send('operator-status', status);
      } catch {}
    }
  });
  operatorBridge.on('stderr', (line) => {
    console.warn('[Operator]', line);
  });
  return operatorBridge;
}
// [/Bedo Operator]

const earlyGpuSettings = (() => {
  try {
    return readEarlyBootGpuSettings({
      userDataDir: app.getPath('userData'),
      appDataDir: app.getPath('appData'),
    });
  } catch {
    return { gpuPreference: DEFAULT_GPU_PREFERENCE, safeGraphics: false };
  }
})();

if (process.env.BEDO_NO_SANDBOX === '1') {
  app.commandLine.appendSwitch('no-sandbox');
}
applyBootGpuFlags(app, earlyGpuSettings);
app.commandLine.appendSwitch('force-gpu-mem-available-mb', MEMORY_SWITCHES.forceGpuMemAvailableMb);
applyBootMemorySwitches(app, { skipForceGpuMemAvailable: true });
app.commandLine.appendSwitch('disable-breakpad');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-dev-shm-usage');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-default-apps');
app.commandLine.appendSwitch('disable-sync');
app.commandLine.appendSwitch('disable-domain-reliability');
app.commandLine.appendSwitch('disable-print-preview');
app.commandLine.appendSwitch('disable-speech-api');
app.commandLine.appendSwitch('disable-speech-synthesis-api');
app.commandLine.appendSwitch('disable-extensions');

// Handle Squirrel.Windows install / update / uninstall lifecycle events cleanly
function handleSquirrelEvent() {
  if (process.platform !== 'win32' || process.argv.length <= 1) return false;
  const squirrelCmd = process.argv[1];
  if (
    squirrelCmd !== '--squirrel-install' &&
    squirrelCmd !== '--squirrel-updated' &&
    squirrelCmd !== '--squirrel-uninstall' &&
    squirrelCmd !== '--squirrel-obsolete'
  ) {
    return false;
  }
  const appFolder = path.resolve(process.execPath, '..');
  const rootAtomFolder = path.resolve(appFolder, '..');
  const updateDotExe = path.resolve(path.join(rootAtomFolder, 'Update.exe'));
  const exeName = path.basename(process.execPath);
  const spawnUpdate = (args) => {
    try {
      const child = spawn(updateDotExe, args, { detached: true, stdio: 'ignore' });
      child.on('error', () => {});
    } catch {}
  };
  if (squirrelCmd === '--squirrel-install' || squirrelCmd === '--squirrel-updated') {
    spawnUpdate(['--createShortcut', exeName]);
    setTimeout(() => app.quit(), 400);
    return true;
  }
  if (squirrelCmd === '--squirrel-uninstall') {
    spawnUpdate(['--removeShortcut', exeName]);
    setTimeout(() => app.quit(), 400);
    return true;
  }
  if (squirrelCmd === '--squirrel-obsolete') {
    app.quit();
    return true;
  }
  return false;
}

if (handleSquirrelEvent()) {
  process.exit(0);
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.showInactive();
      mainWindow.webContents.send('notch-hover-change', true);
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      if (settingsWindow.isMinimized()) settingsWindow.restore();
      settingsWindow.setSkipTaskbar(false);
      settingsWindow.show();
      settingsWindow.focus();
    }
  });
}

function trimWorkingSetAndGC() {
  try {
    if (global.gc) {
      global.gc();
    }
  } catch {}
}

const CANVAS_WIDTH = 780;
const CANVAS_HEIGHT = 396;

const MODE_DIMENSIONS = {
  idle: { bodyWidth: 136, height: 22, earRadius: 8, bottomRadius: 11, droplet: 0 },
  'idle-live': { bodyWidth: 184, height: 22, earRadius: 8, bottomRadius: 11, droplet: 0 },
  'mini-progress': { bodyWidth: 268, height: 12, earRadius: 7, bottomRadius: 6, droplet: 0 },
  hud: { bodyWidth: 312, height: 36, earRadius: 0, bottomRadius: 18, droplet: 0 },
  battery: { bodyWidth: 366, height: 60, earRadius: 0, bottomRadius: 24, droplet: 0 },
  'notif-toast': { bodyWidth: 396, height: 60, earRadius: 0, bottomRadius: 24, droplet: 0 },
  'music-bar': { bodyWidth: 350, height: 26, earRadius: 9, bottomRadius: 13, droplet: 0 },
  'focus-bar': { bodyWidth: 76, height: 26, earRadius: 8, bottomRadius: 13, droplet: 0 },
  'focus-bar-media': { bodyWidth: 102, height: 26, earRadius: 8, bottomRadius: 13, droplet: 0 },
  'bedo-live': { bodyWidth: 256, height: 32, earRadius: 10, bottomRadius: 16, droplet: 0 },
  // [Bedo Operator]
  'operator-live': { bodyWidth: 344, height: 36, earRadius: 10, bottomRadius: 18, droplet: 0 },
  // [/Bedo Operator]
  peek: { bodyWidth: 420, height: 68, earRadius: 0, bottomRadius: 24, droplet: 0 },
  expanded: { bodyWidth: 620, height: 286, earRadius: 0, bottomRadius: 24, droplet: 0 },
};

let peekFxService = null;
let peekWatcher = null;

function getPeekFxService() {
  if (!peekFxService) {
    peekFxService = createFxService({
      cacheFilePath: path.join(app.getPath('userData'), 'peek-fx-cache.json'),
    });
  }
  return peekFxService;
}

function syncPeekWatcherState() {
  if (!peekWatcher) return;
  peekWatcher.syncActiveState({
    enabled: userSettings.contextualPeekEnabled !== false,
    blocked: Boolean(gameModeActive || isSystemLockedOrSuspended || isIslandManuallyHidden),
    sendExternalCommand: isUnifiedHelperRunning() ? sendUnifiedHelperCommand : null,
  });
}

let mainWindow = null;
let settingsWindow = null;
let distAutoReloader = null;
let tray = null;
let trayContextMenu = null;
let notificationTargetFocusTimer = null;
let ghelperBridgeClient = null;
let lastMediaTitle = '';
let lastMediaArtist = '';
let lastMediaAlbum = '';
let lastMediaSourceApp = '';
let cachedThumbnail = '';
let cachedThumbnailIsKick = false;
let hdCoverAttemptedKey = '';
let lastSmtcSignature = '';
let prevTrackCoverMeta = null;
let trackChangedAtMs = 0;
let staleSmtcSuspected = false;
let needsVerifyThumbRepoll = false;
let forceThumbRefreshNextPoll = false;
let cachedLyrics = [];
let lyricsRequestId = 0;
let lyricsLookupKey = '';
let lyricsLookupDuration = 0;
let coverCacheMap = new Map();
let trackCoverCache = new Map();
let suppressedSmtcSignatures = new Map();
let pausedTrackSmtcSignatures = new Map();

function recordSuppressedSignatures(data, nowMs = Date.now()) {
  if (!data || typeof data !== 'object') return;
  const expiresAt = nowMs + SUPPRESSED_SIG_TTL_MS;
  if (typeof data.thumbnail === 'string' && data.thumbnail.startsWith('data:image/')) {
    const sig = computeDataUrlSignature(data.thumbnail);
    if (sig) {
      setBoundedCache(suppressedSmtcSignatures, sig, expiresAt, 16);
    }
  }
  if (Array.isArray(data.suppressedThumbSigs)) {
    for (const rawSig of data.suppressedThumbSigs) {
      if (typeof rawSig === 'string' && rawSig) {
        setBoundedCache(suppressedSmtcSignatures, rawSig, expiresAt, 16);
      }
    }
  }
}

function setBoundedCache(cache, key, value, limit) {
  setBoundedMapEntry(cache, key, value, limit);
}

function getDataUrlDimensions(dataUrl) {
  return getDataUrlDimensionsCore(dataUrl, nativeImage);
}

const fetchAlbumCover = createAlbumCoverFetcher({
  coverCacheMap,
  setBoundedCache,
  cacheLimit: CACHE_LIMITS.coverCache,
  isKickStream,
  fetchKickStreamerCover,
});

let lastMediaState = { ...EMPTY_MEDIA_STATE };

function resolveScriptPath(filename) {
  const unpackedDir = __dirname.replace(/app\.asar([\\/]|$)/i, 'app.asar.unpacked$1');
  const unpacked = path.join(unpackedDir, filename);
  if (unpacked !== path.join(__dirname, filename) && fs.existsSync(unpacked)) {
    return unpacked;
  }
  return path.join(__dirname, filename);
}

function checkBrowserMediaTabExists(sourceApp, title, artist) {
  return new Promise((resolve) => {
    const scriptPath = resolveScriptPath('win-focus-media.ps1');
    execFile(
      'powershell.exe',
      [
        '-WindowStyle', 'Hidden',
        '-NoProfile',
        '-ExecutionPolicy', 'Bypass',
        '-File', scriptPath,
        '-SourceApp', sourceApp || '',
        '-Title', title || '',
        '-Artist', artist || '',
        '-CheckOnly',
      ],
      { windowsHide: true, timeout: 4000 },
      (err, stdout) => {
        if (err || !stdout) return resolve(true);
        try {
          const parsed = JSON.parse(stdout.trim().split(/\r?\n/).pop());
          resolve(parsed?.exists !== false);
        } catch {
          resolve(true);
        }
      }
    );
  });
}

let clipboardHistory = [];
let lastClipboardText = '';
let lastClipboardImageKey = '';
const pendingApprovals = new Map();

let currentModeKey = 'idle';
let isHoveringNotch = false;
let isYieldingNotch = false;
let isContextMenuOpen = false;
let isIslandManuallyHidden = false;
let tuckWakeTimer = null;
let tuckWakeSuppressExpandUntil = 0;
let isIgnoringMouse = true;
let leaveTimer = null;
let trimGcTimer = null;

// Current logical shape bounds for cursor hit-testing (visual morphing is GPU-composited in renderer)
let currentShape = { ...MODE_DIMENSIONS.idle };

function getDefaultUserName() {
  try {
    const raw = String(os.userInfo().username || '').trim();
    if (!raw) return '';
    const lower = raw.toLowerCase();
    const genericOrSystem = new Set([
      'wdagutilityaccount',
      'administrator',
      'admin',
      'defaultaccount',
      'guest',
      'user',
      'owner',
      'system',
      'localservice',
      'networkservice',
      'pc',
      'default',
      'defaultuser0',
    ]);
    if (genericOrSystem.has(lower) || /^(desktop|laptop|win)-[a-z0-9]+$/i.test(raw)) {
      return '';
    }
    return raw;
  } catch {
    return '';
  }
}

// Persistent settings state shared between Dynamic Island & TwoCode Settings window
let userSettings = {
  userName: getDefaultUserName(),
  language: 'Turkish',
  theme: 'dark',
  onboardingCompleted: false,
  googleConnected: false,
  googleEmail: '',
  apps: [],
  islandOpenMode: 'On hover',
  islandSeeThrough: 4,
  outfit: 'None',
  bodyColor: 'Night',
  eyeColorName: 'White',
  eyeColorHex: '#ffffff',
  suppressWindowsBanners: false,
  suppressWindowsOsd: false,
  lastSeenReleaseVersion: '',
  contextualPeekEnabled: true,
  gameOptEnabled: true,
  gameOptHideIsland: true,
  gameOptPauseAnimations: true,
  gameOptDisableBlur: true,
  gameOptPauseBackgroundPolling: true,
  gameOptPauseBedoVoice: false,
  gameOptAllowHudAndNotifs: true,
  gameOptDeepHideWindow: false,
  gpuPreference: DEFAULT_GPU_PREFERENCE,
  safeGraphics: false,
};

function getSettingsFilePath() {
  return path.join(app.getPath('userData'), 'twocode-settings.json');
}

function getAgentIntegrationPaths() {
  const home = os.homedir();
  return {
    codex: path.join(home, '.codex', 'hooks.json'),
    antigravity: path.join(home, '.gemini', 'config', 'hooks.json'),
    claude: path.join(home, '.claude', 'settings.json'),
    hookScript: path.join(app.getPath('userData'), 'integrations', 'twocode-agent-hook.ps1'),
  };
}

function commandExistsOnPath(names) {
  const pathEnv = process.env.PATH || process.env.Path || '';
  const dirs = pathEnv.split(path.delimiter).map((d) => d.trim()).filter(Boolean);
  for (const dir of dirs) {
    for (const name of names) {
      try {
        if (fs.existsSync(path.join(dir, name))) return true;
      } catch {}
    }
  }
  return false;
}

function detectInstalledAgents() {
  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA || '';
  const appData = process.env.APPDATA || '';
  const programFiles = process.env.ProgramFiles || 'C:\\Program Files';

  const antigravityIdePath = userSettings.antigravityIdePath || '';
  const detectedIde = [
    antigravityIdePath,
    path.join(localAppData, 'Programs', 'Antigravity', 'Antigravity.exe'),
    path.join(localAppData, 'Programs', 'Google', 'Antigravity', 'Antigravity.exe'),
    path.join(programFiles, 'Antigravity', 'Antigravity.exe'),
  ].find((candidate) => candidate && fs.existsSync(candidate)) || '';

  const codexInstalled = Boolean(
    commandExistsOnPath(['codex.exe', 'codex.cmd', 'codex.ps1']) ||
    fs.existsSync(path.join(appData, 'npm', 'codex.cmd')) ||
    fs.existsSync(path.join(localAppData, 'Programs', 'Codex', 'Codex.exe')) ||
    fs.existsSync(path.join(home, '.codex', 'config.toml')) ||
    fs.existsSync(path.join(home, '.codex', 'auth.json'))
  );

  const antigravityInstalled = Boolean(
    detectedIde ||
    commandExistsOnPath(['agy.exe', 'agy.cmd', 'antigravity.exe', 'antigravity.cmd']) ||
    fs.existsSync(path.join(home, '.gemini', 'antigravity'))
  );

  const claudeInstalled = Boolean(
    commandExistsOnPath(['claude.exe', 'claude.cmd', 'claude.ps1']) ||
    fs.existsSync(path.join(appData, 'npm', 'claude.cmd')) ||
    fs.existsSync(path.join(home, '.local', 'bin', 'claude.exe')) ||
    fs.existsSync(path.join(localAppData, 'Programs', 'claude-code', 'claude.exe')) ||
    fs.existsSync(path.join(home, '.claude.json'))
  );

  return { codexInstalled, antigravityInstalled, claudeInstalled, detectedIde };
}

function readJsonFile(filePath) {
  try { return JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch { return {}; }
}

function readExistingJsonFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') {
    throw new Error(`Invalid settings file: ${filePath}`);
  }
  return parsed;
}

function getAgentIntegrationStatus() {
  const paths = getAgentIntegrationPaths();
  const { codexInstalled, antigravityInstalled, claudeInstalled, detectedIde } = detectInstalledAgents();
  const codex = readJsonFile(paths.codex);
  const antigravity = readJsonFile(paths.antigravity);
  const claude = readJsonFile(paths.claude);
  const hasCodexHook = (eventName) => Boolean(codex.hooks?.[eventName]?.some((entry) => entry.hooks?.some((hook) => hook.command?.includes('twocode-agent-hook.ps1'))));
  const hasClaudeHook = (eventName) => Boolean(claude.hooks?.[eventName]?.some((entry) => entry.hooks?.some((hook) => hook.command?.includes('twocode-agent-hook.ps1'))));
  const antigravityMonitor = antigravity['twocode-agent-monitor'];
  return {
    codexInstalled,
    antigravityInstalled,
    claudeInstalled,
    codexConnected: codexInstalled && hasCodexHook('UserPromptSubmit') && hasCodexHook('Stop'),
    antigravityConnected: antigravityInstalled && Boolean(antigravityMonitor?.PreInvocation?.length && antigravityMonitor?.Stop?.length),
    claudeConnected: claudeInstalled && hasClaudeHook('UserPromptSubmit') && hasClaudeHook('Stop'),
    antigravityIdePath: detectedIde,
    codexConfigPath: paths.codex,
    antigravityConfigPath: paths.antigravity,
    claudeConfigPath: paths.claude,
  };
}

function createAgentHookCommand(agent) {
  const scriptPath = getAgentIntegrationPaths().hookScript;
  return `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "${scriptPath}" ${agent}`;
}

async function connectAgentIntegrations() {
  const paths = getAgentIntegrationPaths();
  const { codexInstalled, antigravityInstalled, claudeInstalled } = detectInstalledAgents();
  if (!codexInstalled && !antigravityInstalled && !claudeInstalled) {
    return getAgentIntegrationStatus();
  }
  const hookScript = [
    'param([Parameter(Mandatory=$true)][ValidateSet("codex","antigravity","claude")][string]$Agent)',
    '$ErrorActionPreference = "SilentlyContinue"',
    '$raw = [Console]::In.ReadToEnd()',
    'try { $event = $raw | ConvertFrom-Json } catch { exit 0 }',
    '$eventName = [string]$event.hook_event_name',
    'if (-not $eventName) { $eventName = [string]$event.event }',
    'if (($Agent -eq "codex" -or $Agent -eq "claude") -and $eventName -eq "UserPromptSubmit") { $type = "thinking" }',
    'elseif ($Agent -eq "antigravity" -and $eventName -eq "PreInvocation") { if ($event.invocationNum -ne 0) { exit 0 }; $type = "thinking" }',
    'elseif ($eventName -eq "Stop") { if ($Agent -eq "antigravity" -and $event.fullyIdle -eq $false) { exit 0 }; $type = if ($event.error) { "error" } else { "done" } }',
    'elseif ($eventName -eq "Interrupt") { $type = "interrupted" }',
    'else { exit 0 }',
    '$agentName = if ($Agent -eq "codex") { "Codex" } elseif ($Agent -eq "claude") { "Claude Code" } else { "Antigravity IDE" }',
    '$title = if ($type -eq "thinking") { "Düşünüyor" } elseif ($type -eq "done") { "Yanıtladı" } elseif ($type -eq "error") { "Tamamlanamadı" } else { "Durduruldu" }',
    '$detail = if ($type -eq "thinking") { if ($event.prompt) { $event.prompt } else { $event.lastUserInput } } elseif ($type -eq "done") { if ($event.last_assistant_message) { $event.last_assistant_message } elseif ($event.prompt_response) { $event.prompt_response } else { "Yanıt hazır" } } else { [string]$event.error }',
    'if ($detail -and $detail.Length -gt 500) { $detail = $detail.Substring(0, 497) + "..." }',
    '$payload = @{ agent = $agentName; type = $type; title = $title; detail = [string]$detail; event = $eventName; sessionId = if ($event.session_id) { $event.session_id } else { $event.conversationId } } | ConvertTo-Json -Compress',
    'try { Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:4242/api/agent" -ContentType "application/json" -Body $payload -TimeoutSec 2 | Out-Null } catch {}',
    'if ($Agent -eq "antigravity") { if ($eventName -eq "Stop") { @{ decision = "allow" } | ConvertTo-Json -Compress } else { "{}" } }',
    'exit 0',
  ].join('\r\n');
  fs.mkdirSync(path.dirname(paths.hookScript), { recursive: true });
  fs.writeFileSync(paths.hookScript, hookScript, 'utf8');

  if (codexInstalled) {
    const codexConfig = readExistingJsonFile(paths.codex);
    if (codexConfig.hooks && (typeof codexConfig.hooks !== 'object' || Array.isArray(codexConfig.hooks))) {
      throw new Error('Codex hooks settings have an unsupported format.');
    }
    fs.mkdirSync(path.dirname(paths.codex), { recursive: true });
    codexConfig.hooks ||= {};
    for (const eventName of ['UserPromptSubmit', 'Stop', 'Interrupt']) {
      const entries = (codexConfig.hooks[eventName] || []).filter((entry) => !entry.hooks?.some((hook) => hook.command?.includes('twocode-agent-hook.ps1')));
      entries.push({
        hooks: [{ type: 'command', command: createAgentHookCommand('codex'), commandWindows: createAgentHookCommand('codex'), async: true, timeout: 3 }],
      });
      codexConfig.hooks[eventName] = entries;
    }
    fs.writeFileSync(paths.codex, JSON.stringify(codexConfig, null, 2), 'utf8');
  }

  if (antigravityInstalled) {
    const antigravityConfig = readExistingJsonFile(paths.antigravity);
    fs.mkdirSync(path.dirname(paths.antigravity), { recursive: true });
    const antigravityMonitor = antigravityConfig['twocode-agent-monitor'] || {};
    antigravityMonitor.enabled = true;
    for (const eventName of ['PreInvocation', 'Stop']) {
      antigravityMonitor[eventName] = [{ hooks: [{ type: 'command', command: createAgentHookCommand('antigravity'), timeout: 3 }] }];
    }
    antigravityConfig['twocode-agent-monitor'] = antigravityMonitor;
    fs.writeFileSync(paths.antigravity, JSON.stringify(antigravityConfig, null, 2), 'utf8');
  }

  if (claudeInstalled) {
    const claudeConfig = readExistingJsonFile(paths.claude);
    fs.mkdirSync(path.dirname(paths.claude), { recursive: true });
    claudeConfig.hooks ||= {};
    for (const eventName of ['UserPromptSubmit', 'Stop']) {
      const entries = (claudeConfig.hooks[eventName] || []).filter((entry) => !entry.hooks?.some((hook) => hook.command?.includes('twocode-agent-hook.ps1')));
      entries.push({
        hooks: [{ type: 'command', command: createAgentHookCommand('claude'), timeout: 3 }],
      });
      claudeConfig.hooks[eventName] = entries;
    }
    fs.writeFileSync(paths.claude, JSON.stringify(claudeConfig, null, 2), 'utf8');
  }

  return getAgentIntegrationStatus();
}

const API_KEY_SETTING_NAMES = [
  'claudeApiKey',
  'codexApiKey',
  'openaiApiKey',
  'geminiApiKey',
  'antigravityApiKey',
];

function settingsForDisk(settings) {
  const stored = { ...settings };
  const encryptedApiKeys = [];
  if (safeStorage.isEncryptionAvailable()) {
    for (const name of API_KEY_SETTING_NAMES) {
      if (typeof stored[name] !== 'string' || !stored[name]) continue;
      stored[name] = safeStorage.encryptString(stored[name]).toString('base64');
      encryptedApiKeys.push(name);
    }
  }
  stored.encryptedApiKeys = encryptedApiKeys;
  return stored;
}

function restoreApiKeysFromDisk(settings) {
  const restored = { ...settings };
  const encryptedApiKeys = Array.isArray(restored.encryptedApiKeys)
    ? restored.encryptedApiKeys
    : [];
  for (const name of encryptedApiKeys) {
    if (!API_KEY_SETTING_NAMES.includes(name)) continue;
    if (!safeStorage.isEncryptionAvailable()) {
      delete restored[name];
      continue;
    }
    try {
      restored[name] = safeStorage.decryptString(Buffer.from(restored[name], 'base64'));
    } catch {
      delete restored[name];
    }
  }
  delete restored.encryptedApiKeys;
  return restored;
}

function writeFileAtomicSync(targetPath, content) {
  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${targetPath}.tmp`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, targetPath);
}

function loadSettingsFromDisk() {
  try {
    const p = getSettingsFilePath();
    const legacyPath = path.join(app.getPath('appData'), 'twocode-island', 'twocode-settings.json');
    const sourcePath = fs.existsSync(p) ? p : fs.existsSync(legacyPath) ? legacyPath : '';
    if (sourcePath) {
      const parsed = restoreApiKeysFromDisk(JSON.parse(fs.readFileSync(sourcePath, 'utf8')));
      if (parsed.onboardingCompleted === undefined) {
        parsed.onboardingCompleted = true;
      }
      if (parsed.outfit === 'Best') {
        parsed.outfit = 'None';
      }
      if (Array.isArray(parsed.apps)) {
        parsed.apps = parsed.apps
          .filter((a) => !['yt', 'ghlp', 'gm'].includes(a.id))
          .map((a) => {
            if (a.url && (/^[a-zA-Z]:\\/i.test(a.url) || /\.(exe|lnk)$/i.test(a.url))) {
              return { ...a, path: a.url, type: 'native-app' };
            }
            return a;
          });
      }
      userSettings = { ...userSettings, ...parsed };
      writeFileAtomicSync(p, JSON.stringify(settingsForDisk(userSettings), null, 2));
    }
  } catch {}
  return userSettings;
}

function saveSettingsToDisk(nextSettings, opts = {}) {
  const prevLang = normalizeLanguage(userSettings.language);
  const prevOnboarding = Boolean(userSettings.onboardingCompleted);
  const prevSuppressBanners = Boolean(userSettings.suppressWindowsBanners);
  const prevWinNotifs = userSettings.windowsNotifications !== false;
  const prevGeminiKey = String(userSettings.geminiApiKey || '').trim();
  userSettings = { ...userSettings, ...(nextSettings || {}) };
  if (
    Object.prototype.hasOwnProperty.call(nextSettings || {}, 'geminiApiKey') &&
    String(userSettings.geminiApiKey || '').trim() !== prevGeminiKey
  ) {
    _lastWorkingModel.gemini = '';
    for (const k of _discoveredModelCache.keys()) {
      if (String(k).startsWith('gemini:')) _discoveredModelCache.delete(k);
    }
    for (const k of _modelCooldownUntil.keys()) {
      const ks = String(k);
      if (
        ks.startsWith('gemini-') ||
        ks.endsWith(':react') ||
        ks.endsWith(':native_search') ||
        ks.endsWith(':synth') ||
        ks.endsWith(':vision')
      ) {
        _modelCooldownUntil.delete(k);
      }
    }
  }
  if (!prevOnboarding && userSettings.onboardingCompleted === true && !userSettings.lastSeenReleaseVersion) {
    // Fresh installs completing onboarding shouldn't immediately be shown a release popup too.
    userSettings.lastSeenReleaseVersion = app.getVersion();
  }
  if (
    Object.prototype.hasOwnProperty.call(nextSettings || {}, 'windowsNotifications') &&
    userSettings.windowsNotifications === false &&
    userSettings.suppressWindowsBanners
  ) {
    // Safety guard: never leave Windows banners suppressed if Ada notifications are turned off.
    userSettings.suppressWindowsBanners = false;
  }
  const nextSuppressBanners = Boolean(userSettings.suppressWindowsBanners);
  const nextWinNotifs = userSettings.windowsNotifications !== false;
  if (!opts.skipBannerSync && (prevSuppressBanners !== nextSuppressBanners || prevWinNotifs !== nextWinNotifs)) {
    syncWindowsBannerSuppressorBackground();
  }
  if (Object.prototype.hasOwnProperty.call(nextSettings || {}, 'startWithWindows')) {
    applyStartWithWindows(userSettings.startWithWindows !== false, { explicitToggle: true });
  }
  if (Object.prototype.hasOwnProperty.call(nextSettings || {}, 'globalShortcutsEnabled')) {
    registerGlobalShortcuts();
  }
  if (
    Object.prototype.hasOwnProperty.call(nextSettings || {}, 'geminiApiKey') ||
    Object.prototype.hasOwnProperty.call(nextSettings || {}, 'codexApiKey') ||
    Object.prototype.hasOwnProperty.call(nextSettings || {}, 'openaiApiKey') ||
    Object.prototype.hasOwnProperty.call(nextSettings || {}, 'claudeApiKey') ||
    Object.prototype.hasOwnProperty.call(nextSettings || {}, 'anthropicApiKey') ||
    Object.prototype.hasOwnProperty.call(nextSettings || {}, 'geminiEnabled') ||
    Object.prototype.hasOwnProperty.call(nextSettings || {}, 'codexEnabled') ||
    Object.prototype.hasOwnProperty.call(nextSettings || {}, 'claudeEnabled')
  ) {
    if (bedoService) {
      bedoService.setProviderKeys({
        geminiApiKey: userSettings.geminiApiKey || '',
        openaiApiKey: userSettings.codexApiKey || userSettings.openaiApiKey || '',
        anthropicApiKey: userSettings.claudeApiKey || userSettings.anthropicApiKey || '',
      });
    }
    try {
      operatorBridge?.updateApiKeys?.();
    } catch {}
  }
  if (
    Object.prototype.hasOwnProperty.call(nextSettings || {}, 'geminiApiKey') &&
    String(userSettings.geminiApiKey || '').trim() &&
    userSettings.bedoEnableWake !== false
  ) {
    try {
      const svc = getBedoService();
      if (!svc.getStatus().running) {
        svc.start(buildDefaultBedoStartOptions({ startPaused: true }));
      }
    } catch {}
  }
  if (
    Object.prototype.hasOwnProperty.call(nextSettings || {}, 'bedoVoice') ||
    Object.prototype.hasOwnProperty.call(nextSettings || {}, 'bedoEnableWake')
  ) {
    const svc = bedoService;
    if (svc && svc.getStatus().running) {
      const wasPaused = svc.getStatus().paused;
      svc.stop().then(() => {
        // If sleeping and wake-word was disabled, keep Python stopped (0 MB RAM until triggered).
        if (wasPaused && userSettings.bedoEnableWake === false) {
          return;
        }
        if (hasConfiguredGeminiKey()) {
          svc.start(buildDefaultBedoStartOptions({ startPaused: wasPaused }));
        }
      }).catch(() => {});
    } else if (
      Object.prototype.hasOwnProperty.call(nextSettings || {}, 'bedoEnableWake') &&
      userSettings.bedoEnableWake !== false &&
      hasConfiguredGeminiKey()
    ) {
      try {
        getBedoService().start(buildDefaultBedoStartOptions({ startPaused: true }));
      } catch {}
    }
  }
  try {
    writeFileAtomicSync(
      getSettingsFilePath(),
      JSON.stringify(settingsForDisk(userSettings), null, 2)
    );
  } catch {}
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('settings-updated', userSettings);
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.webContents.send('settings-updated', userSettings);
  }
  syncGameModeState();
  syncPeekWatcherState();
  if (normalizeLanguage(userSettings.language) !== prevLang && tray) {
    buildTrayContextMenu();
  }
  const startupMenuItem = trayContextMenu?.getMenuItemById('start-with-windows');
  if (startupMenuItem) startupMenuItem.checked = userSettings.startWithWindows !== false;
  return userSettings;
}

function applyStartWithWindows(enabled, { explicitToggle = false } = {}) {
  return syncWindowsStartup({ app, shell, enabled, explicitToggle });
}

// Real local AI history state (Codex, Claude Code, Gemini CLI & Antigravity)
let localAgentHistory = {
  codexJobs: [],
  claudeJobs: [],
  geminiJobs: [],
  antigravityJobs: [],
  jobsToday: 2,
};

// Local-First Google Integration state (Zero hardcoded credentials, production ready)
let localGoogleState = {
  connected: false,
  account: '',
  calendarSync: true,
  newMailSync: true,
  mailAFile: true,
  mailCounts: {
    primary: 0,
    updates: 0,
    promotions: 0,
    unreadTotal: 0,
  },
  agenda: [],
  lastUpdated: 0,
};

let localAgendaEvents = null;

function getLocalAgendaPath() {
  return path.join(app.getPath('userData'), 'local_agenda.json');
}

function getLocalAgendaEvents() {
  if (Array.isArray(localAgendaEvents)) return localAgendaEvents;
  const agendaPath = getLocalAgendaPath();
  try {
    if (fs.existsSync(agendaPath)) {
      const saved = JSON.parse(fs.readFileSync(agendaPath, 'utf8'));
      localAgendaEvents = Array.isArray(saved) ? saved.map((evt, index) => ({
        ...evt,
        id: evt?.id || `local_evt_${index}_${Date.now()}`,
      })) : [];
      return localAgendaEvents;
    }
  } catch {}

  // Preserve events from older versions while moving away from Google-backed agenda storage.
  try {
    const legacy = JSON.parse(fs.readFileSync(getGoogleSessionPath(), 'utf8'));
    localAgendaEvents = Array.isArray(legacy.agenda) ? legacy.agenda.map((evt, index) => ({
      ...evt,
      id: evt?.id || `legacy_evt_${index}_${Date.now()}`,
    })) : [];
  } catch {
    localAgendaEvents = [];
  }
  saveLocalAgendaEvents();
  return localAgendaEvents;
}

function saveLocalAgendaEvents() {
  try {
    fs.writeFileSync(getLocalAgendaPath(), JSON.stringify(localAgendaEvents || [], null, 2), 'utf8');
  } catch {}
}

function publishLocalAgendaEvents() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('local-agenda-update', getLocalAgendaEvents());
  }
}

function getGoogleSessionPath() {
  return path.join(app.getPath('userData'), 'google_session.json');
}

function loadGoogleSessionFromDisk() {
  try {
    const p = getGoogleSessionPath();
    if (fs.existsSync(p)) {
      const data = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (data && data.connected && data.account) {
        localGoogleState = { ...localGoogleState, ...data };
      }
    }
  } catch {}
  return localGoogleState;
}

function saveGoogleSessionToDisk(nextState) {
  localGoogleState = { ...localGoogleState, ...(nextState || {}) };
  try {
    fs.writeFileSync(getGoogleSessionPath(), JSON.stringify(localGoogleState, null, 2), 'utf8');
  } catch {}
  return localGoogleState;
}

const { loadLocalAiHistory } = createAiHistoryLoader({
  getLocalAgentHistory: () => localAgentHistory,
  setLocalAgentHistory: (next) => { localAgentHistory = next; },
  onHistoryUpdate: (history) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('ai-history-update', history);
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.webContents.send('ai-history-update', history);
    }
  },
});

function resolveCurrentMainMediaPosition(state, nowMs = Date.now()) {
  if (!state || !state.hasSession) return 0;
  const rawPos = Number(state.position);
  const basePos = Number.isFinite(rawPos) ? Math.max(0, rawPos) : 0;
  const rawDur = Number(state.duration);
  const dur = Number.isFinite(rawDur) ? Math.max(0, rawDur) : 0;
  if (!state.isPlaying) {
    return dur > 0 ? Math.min(dur, basePos) : basePos;
  }
  const anchorMs = Number(state.positionUpdatedAt);
  const elapsed =
    Number.isFinite(anchorMs) && anchorMs > 0
      ? Math.max(0, Math.min(3600, (nowMs - anchorMs) / 1000))
      : 0;
  const est = basePos + elapsed;
  return dur > 0 ? Math.min(dur, est) : est;
}

let isPollingMedia = false;
let pendingMediaRepoll = false;
let lastMediaPollAt = 0;
let mediaRpcSeq = 0;
let mediaControlSeq = 0;
let lastMediaControlAt = 0;
let lastMediaSkipAt = 0;
let lastMediaSkipFromPlaying = false;
let lastMediaSkipSourceApp = '';
let lastMediaSkipBeforePos = 0;
let lastMediaControlAction = '';
let lastMediaAppliedAt = 0;
let lastAcceptedSnapshotTs = 0;
let lastSkipPrevTitle = '';
let lastSkipPrevArtist = '';
let lastSkipTransitionedAt = 0;
let trackChangedSinceSkip = false;
let restartedSameTrackSinceSkip = false;
const pendingFastMediaCommands = new Map();

function hasPendingUserMediaCommand() {
  for (const entry of pendingFastMediaCommands.values()) {
    if (entry && entry.action !== 'status') return true;
  }
  return false;
}

function broadcastMediaState() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('media-update', lastMediaState);
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.webContents.send('media-update', lastMediaState);
  }
}

async function applyMediaSnapshot(data, action = 'status') {
  let sessionActive = Boolean(data && data.hasSession);
  // Only check closed browser tabs on passive background status polls — NEVER block user transport clicks!
  if (
    action === 'status' &&
    Date.now() - lastMediaControlAt > 4000 &&
    sessionActive &&
    !data.isPlaying &&
    data.title &&
    isBrowserMediaSource(data.sourceApp)
  ) {
    const tabExists = await checkBrowserMediaTabExists(data.sourceApp, data.title, data.artist);
    if (!tabExists) {
      sessionActive = false;
    }
  }

  const nowMs = Date.now();
  if (Array.isArray(data?.suppressedThumbSigs) && data.suppressedThumbSigs.length > 0) {
    const expiresAt = nowMs + SUPPRESSED_SIG_TTL_MS;
    for (const rawSig of data.suppressedThumbSigs) {
      if (typeof rawSig === 'string' && rawSig) {
        setBoundedCache(suppressedSmtcSignatures, rawSig, expiresAt, 16);
      }
    }
  }

  let titleChanged = false;
  let shouldForceThumbRepoll = false;
  const swapDecision = shouldSuppressTransientMediaSwap({
    currentState: lastMediaState,
    incoming: { ...data, hasSession: sessionActive },
    action,
    nowMs,
    lastSkipAt: lastMediaSkipAt,
    lastSkipFromPlaying: lastMediaSkipFromPlaying,
    lastSkipSourceApp: lastMediaSkipSourceApp,
    lastSkipPrevTitle,
    lastSkipPrevArtist,
    lastSkipTransitionedAt,
    isBrowserSource: isBrowserMediaSource(data?.sourceApp || lastMediaSourceApp),
  });
  if (swapDecision.suppress) {
    if (
      swapDecision.reason === 'paused-background-swap' ||
      swapDecision.reason === 'skip-paused-swap' ||
      swapDecision.reason === 'foreign-paused-source'
    ) {
      recordSuppressedSignatures(data, nowMs);
    }
    return {
      state: lastMediaState,
      titleChanged: false,
      suppressed: true,
      repollDelayMs: swapDecision.repollDelayMs,
      shouldForceThumbRepoll: false,
    };
  }

  if (sessionActive) {
    const metadataHydration = isSameTrackMetadataHydration({
      prevTitle: lastMediaTitle,
      prevArtist: lastMediaArtist,
      nextTitle: data.title,
      nextArtist: data.artist,
      nowMs,
      trackChangedAtMs,
    });
    titleChanged =
      !metadataHydration &&
      (data.title !== lastMediaTitle || data.artist !== lastMediaArtist);
    lastMediaSourceApp = data.sourceApp || '';
    const trackCoverKey = normalizeTrackCoverKey(data.sourceApp, data.artist, data.title);
    if (titleChanged) {
      prevTrackCoverMeta = {
        title: lastMediaTitle,
        artist: lastMediaArtist,
        album: lastMediaAlbum,
        smtcSignature: lastSmtcSignature,
        thumbnail: cachedThumbnail,
      };
      lastMediaTitle = data.title;
      lastMediaArtist = data.artist || '';
      lastMediaAlbum = data.album || '';
      lastSmtcSignature = '';
      trackChangedAtMs = nowMs;
      if (lastMediaSkipAt > 0 && nowMs - lastMediaSkipAt <= 2500) {
        lastSkipTransitionedAt = nowMs;
      }
      trackChangedSinceSkip = true;
      restartedSameTrackSinceSkip = false;
      staleSmtcSuspected = false;
      needsVerifyThumbRepoll = false;
      cachedThumbnail = '';
      cachedThumbnailIsKick = false;
      hdCoverAttemptedKey = '';
      cachedLyrics = [];
      lyricsLookupKey = `${data.artist || ''}__${data.title || ''}`.toLowerCase();
      lyricsLookupDuration = 0;
      lyricsRequestId += 1;
      lastMediaState = { ...lastMediaState, lyrics: [] };
    } else {
      if (metadataHydration) {
        lastMediaArtist = data.artist || '';
        if (!cachedThumbnail || staleSmtcSuspected) {
          hdCoverAttemptedKey = '';
        }
        if (cachedLyrics.length === 0) {
          lyricsLookupKey = '';
          lyricsLookupDuration = 0;
        }
      }
      if (data.album) {
        lastMediaAlbum = data.album;
      }
      if (
        lastMediaSkipAt > 0 &&
        !trackChangedSinceSkip &&
        lastMediaControlAction === 'prev' &&
        lastMediaSkipBeforePos > 3.5 &&
        Number(data.position) <= 2.5
      ) {
        restartedSameTrackSinceSkip = true;
      }
    }

    const resolveFallbackCoverAsync = (
      data,
      { requireTrackKey = false, youtubeOnly = false, allowLowResVideoUpgrade = false } = {}
    ) => {
      const trackKey = `${data.sourceApp || ''}__${data.artist || ''}__${data.title || ''}`.toLowerCase();
      if (requireTrackKey) {
        if (hdCoverAttemptedKey === trackKey) return;
        hdCoverAttemptedKey = trackKey;
      }
      const requestedTitle = data.title;
      const requestedArtist = data.artist || '';
      const requestedSourceApp = data.sourceApp || '';
      const requestedDuration = Number(data.duration) || 0;
      const requestedTrackCoverKey = normalizeTrackCoverKey(
        requestedSourceApp,
        requestedArtist,
        requestedTitle
      );
      (async () => {
        let coverUrl = '';
        const prefersMusicCatalog = /spotify|applemusic|apple\.music|tidal|deezer|foobar|vlc|winamp/i.test(
          requestedSourceApp
        );
        if (youtubeOnly) {
          coverUrl = await fetchYouTubeHdThumbnail(requestedTitle, requestedArtist, { duration: requestedDuration });
        } else if (prefersMusicCatalog) {
          coverUrl = await fetchAlbumCover(requestedTitle, requestedArtist, data.album, { requireExactMatch: true });
        } else {
          coverUrl = await fetchYouTubeHdThumbnail(requestedTitle, requestedArtist, { duration: requestedDuration });
          if (!coverUrl) {
            coverUrl = await fetchAlbumCover(requestedTitle, requestedArtist, data.album, { requireExactMatch: true });
          }
        }
        if (requestedTitle !== lastMediaTitle || requestedArtist !== lastMediaArtist) return;
        // Never overwrite a valid, non-stale cover (except upgrading a low-res browser video preview to HD YouTube).
        if (cachedThumbnail && !staleSmtcSuspected && !allowLowResVideoUpgrade) return;
        if (coverUrl) {
          if (requestedTrackCoverKey) {
            setBoundedCache(trackCoverCache, requestedTrackCoverKey, coverUrl, CACHE_LIMITS.trackCoverCache);
          }
          staleSmtcSuspected = false;
          if (lastMediaState.thumbnail !== coverUrl) {
            cachedThumbnail = coverUrl;
            lastMediaState.thumbnail = coverUrl;
            broadcastMediaState();
          }
        }
      })();
    };

    const maybeUpgradeVideoThumbnailToHd = (thumbnailDataUrl, data, isBrowserSource) => {
      const dims = getDataUrlDimensions(thumbnailDataUrl);
      if (
        shouldUpgradeLowResVideoThumbnail({
          width: dims.width,
          height: dims.height,
          isBrowserSource,
        })
      ) {
        resolveFallbackCoverAsync(data, {
          requireTrackKey: true,
          youtubeOnly: true,
          allowLowResVideoUpgrade: true,
        });
      }
    };

    // 1. Resolve Cover Art (Kick streamer avatar takes priority over browser SMTC icon; otherwise SMTC with stale-cover guard or iTunes/Deezer/YouTube HD)
    const kickStream = isKickStream(data.title, data.artist, data.album);
    if (kickStream) {
      if (!cachedThumbnailIsKick) {
        const requestedTitle = data.title;
        const requestedArtist = data.artist || '';
        const requestedTrackCoverKey = trackCoverKey;
        fetchAlbumCover(requestedTitle, requestedArtist, data.album).then((coverUrl) => {
          if (requestedTitle !== lastMediaTitle || requestedArtist !== lastMediaArtist) return;
          if (coverUrl) {
            cachedThumbnail = coverUrl;
            cachedThumbnailIsKick = true;
            staleSmtcSuspected = false;
            if (requestedTrackCoverKey) {
              setBoundedCache(trackCoverCache, requestedTrackCoverKey, coverUrl, CACHE_LIMITS.trackCoverCache);
            }
            if (lastMediaState.thumbnail !== coverUrl) {
              lastMediaState.thumbnail = coverUrl;
              broadcastMediaState();
            }
          }
        });
      }
    } else {
      const cachedCoverForTrack = trackCoverKey ? (trackCoverCache.get(trackCoverKey) || '') : '';
      const isBrowser = isBrowserMediaSource(data?.sourceApp || lastMediaSourceApp);
      const coverDecision = evaluateIncomingTrackCover({
        titleChanged,
        prevTrack: prevTrackCoverMeta,
        incoming: data,
        cachedCoverForTrack,
        currentCachedThumbnail: cachedThumbnail,
        suppressedSignatures: suppressedSmtcSignatures,
        pausedTrackSignatures: pausedTrackSmtcSignatures,
        isBrowserSource: isBrowser,
        nowMs,
        trackChangedAtMs,
      });

      cachedThumbnail = coverDecision.thumbnail;
      staleSmtcSuspected = coverDecision.isStaleSmtc;
      shouldForceThumbRepoll = coverDecision.shouldForceThumbRepoll;
      if (coverDecision.shouldVerifyOnce) {
        needsVerifyThumbRepoll = true;
      }
      if (coverDecision.smtcSignature && !coverDecision.isStaleSmtc) {
        lastSmtcSignature = coverDecision.smtcSignature;
      }
      if (!data.isPlaying) {
        const pausedDataUrl =
          typeof data.thumbnail === 'string' && data.thumbnail.startsWith('data:image/')
            ? data.thumbnail
            : cachedThumbnail && cachedThumbnail.startsWith('data:image/')
              ? cachedThumbnail
              : '';
        if (pausedDataUrl) {
          const pausedSig = computeDataUrlSignature(pausedDataUrl);
          if (pausedSig) {
            setBoundedCache(
              pausedTrackSmtcSignatures,
              pausedSig,
              {
                title: data.title,
                artist: data.artist || '',
                expiresAt: nowMs + PAUSED_TRACK_SIG_TTL_MS,
              },
              12
            );
          }
        }
      }
      if (coverDecision.shouldCacheForTrack && trackCoverKey) {
        setBoundedCache(trackCoverCache, trackCoverKey, coverDecision.thumbnail, CACHE_LIMITS.trackCoverCache);
      }

      if (cachedThumbnail && cachedThumbnail.startsWith('data:image/') && !staleSmtcSuspected) {
        maybeUpgradeVideoThumbnailToHd(cachedThumbnail, data, isBrowser);
      }
      if (coverDecision.shouldFetchFallback) {
        resolveFallbackCoverAsync(data, { requireTrackKey: true });
      }
    }

    // 2. Resolve Lyrics
    const incomingDuration = Number(data.duration) || 0;
    const shouldRetryWithDuration =
      cachedLyrics.length === 0 && lyricsLookupDuration === 0 && incomingDuration > 0;
    if (
      !kickStream &&
      (titleChanged || (!lyricsLookupKey && data.title) || shouldRetryWithDuration)
    ) {
      const requestId = lyricsRequestId;
      const requestedTitle = data.title;
      const requestedArtist = data.artist || '';
      const requestedAlbum = data.album || '';
      lyricsLookupDuration = incomingDuration;
      lyricsService
        .fetchSyncedLyrics({
          title: requestedTitle,
          artist: requestedArtist,
          album: requestedAlbum,
          duration: incomingDuration,
          sourceApp: data.sourceApp || '',
        })
        .then((lrc) => {
          if (
            requestId !== lyricsRequestId ||
            requestedTitle !== lastMediaTitle ||
            requestedArtist !== lastMediaArtist
          ) return;
          cachedLyrics = lrc || [];
          lastMediaState = { ...lastMediaState, lyrics: cachedLyrics };
          broadcastMediaState();
        });
    }

    lastMediaState = {
      ...data,
      optimistic: false,
      positionUpdatedAt: Number(data.positionUpdatedAt) || Date.now(),
      thumbnail: kickStream ? (cachedThumbnail || '') : (cachedThumbnail || ''),
      lyrics: cachedLyrics,
    };
  } else {
    lastMediaTitle = '';
    lastMediaArtist = '';
    lastMediaAlbum = '';
    lastMediaSourceApp = '';
    cachedThumbnail = '';
    cachedThumbnailIsKick = false;
    hdCoverAttemptedKey = '';
    lastSmtcSignature = '';
    prevTrackCoverMeta = null;
    trackChangedAtMs = 0;
    staleSmtcSuspected = false;
    needsVerifyThumbRepoll = false;
    forceThumbRefreshNextPoll = false;
    lastSkipPrevTitle = '';
    lastSkipPrevArtist = '';
    lastSkipTransitionedAt = 0;
    lastAcceptedSnapshotTs = 0;
    cachedLyrics = [];
    lyricsLookupKey = '';
    lyricsLookupDuration = 0;
    lastMediaState = { ...EMPTY_MEDIA_STATE };
  }

  lastMediaAppliedAt = Date.now();
  const acceptedTs = Number(data && data.positionUpdatedAt) || 0;
  if (sessionActive && acceptedTs > 0) {
    lastAcceptedSnapshotTs = Math.max(lastAcceptedSnapshotTs, acceptedTs);
  }
  broadcastMediaState();
  return {
    state: lastMediaState,
    titleChanged,
    suppressed: false,
    repollDelayMs: 0,
    shouldForceThumbRepoll,
  };
}

function sendFastMediaControl(rawAction, value = null) {
  const action = String(rawAction || '').trim().toLowerCase();
  if (!action) return Promise.resolve(lastMediaState);

  lastMediaControlAt = Date.now();
  lastMediaControlAction = action;
  const seq = ++mediaRpcSeq;
  mediaControlSeq = seq;

  // Immediate optimistic update on main-process state so renderer responds at 0ms
  if (lastMediaState && lastMediaState.hasSession) {
    const now = Date.now();
    if (action === 'playpause') {
      // Clear active skip guards so explicit Pause immediately after Next/Prev is never suppressed
      lastMediaSkipAt = 0;
      lastMediaSkipFromPlaying = false;
      lastSkipPrevTitle = '';
      lastSkipPrevArtist = '';
      lastSkipTransitionedAt = 0;
      trackChangedSinceSkip = false;
      restartedSameTrackSinceSkip = false;
      const frozenPos = resolveCurrentMainMediaPosition(lastMediaState, now);
      lastMediaState = {
        ...lastMediaState,
        optimistic: true,
        isPlaying: !lastMediaState.isPlaying,
        position: Math.round(frozenPos * 1000) / 1000,
        positionUpdatedAt: now,
      };
      broadcastMediaState();
    } else if (action === 'seek' && typeof value === 'number' && Number.isFinite(value)) {
      const dur = Number(lastMediaState.duration) || 0;
      const clamped = dur > 0 ? Math.max(0, Math.min(dur, value)) : Math.max(0, value);
      lastMediaState = {
        ...lastMediaState,
        optimistic: true,
        position: Math.round(clamped * 1000) / 1000,
        positionUpdatedAt: now,
      };
      broadcastMediaState();
    } else if (action === 'next' || action === 'prev') {
      lastMediaSkipAt = now;
      lastMediaSkipFromPlaying = Boolean(lastMediaState && lastMediaState.isPlaying);
      lastMediaSkipSourceApp = lastMediaSourceApp || (lastMediaState && lastMediaState.sourceApp) || '';
      lastMediaSkipBeforePos = resolveCurrentMainMediaPosition(lastMediaState, now);
      lastSkipPrevTitle = lastMediaTitle || '';
      lastSkipPrevArtist = lastMediaArtist || '';
      lastSkipTransitionedAt = 0;
      trackChangedSinceSkip = false;
      restartedSameTrackSinceSkip = false;
      lastMediaState = {
        ...lastMediaState,
        optimistic: true,
        position: 0,
        positionUpdatedAt: now,
      };
      broadcastMediaState();
    }
  }

  const canUseFastWatcher = Boolean(
    process.platform === 'win32' &&
      systemWatcherProc &&
      systemWatcherProc.stdin &&
      !systemWatcherProc.stdin.destroyed
  );

  if (!canUseFastWatcher) {
    return pollWindowsMediaPowerShell(action, value).then((res) => {
      scheduleNextMediaPoll(action === 'next' || action === 'prev' ? 350 : undefined);
      return res;
    });
  }

  return new Promise((resolve) => {
    const startedAt = Date.now();
    const timer = setTimeout(() => {
      if (!pendingFastMediaCommands.has(seq)) return;
      pendingFastMediaCommands.delete(seq);
      // Fallback to win-media.ps1 only if watcher didn't answer in time
      pollWindowsMediaPowerShell(action, value).then((res) => {
        scheduleNextMediaPoll();
        resolve(res);
      });
    }, 950);

    pendingFastMediaCommands.set(seq, { resolve, timer, action, startedAt });
    try {
      const posArg = action === 'seek' && typeof value === 'number' && Number.isFinite(value)
        ? String(Math.max(0, value))
        : '';
      const safeSource = String(lastMediaSourceApp || '').replace(/[\r\n]/g, '');
      systemWatcherProc.stdin.write(`media-cmd:${seq}:${action}:${posArg}:${safeSource}\n`);
    } catch {
      clearTimeout(timer);
      pendingFastMediaCommands.delete(seq);
      pollWindowsMediaPowerShell(action, value).then((res) => {
        scheduleNextMediaPoll();
        resolve(res);
      });
    }
  });
}

function pollWindowsMedia(action = 'status', value = null) {
  const normalizedAction = String(action || 'status').trim().toLowerCase();
  if (normalizedAction !== 'status') {
    return pollWindowsMediaPowerShell(normalizedAction, value);
  }
  if (gameModeActive) return Promise.resolve(lastMediaState);
  if (hasPendingUserMediaCommand()) return Promise.resolve(lastMediaState);
  if (isPollingMedia) {
    pendingMediaRepoll = true;
    return Promise.resolve(lastMediaState);
  }

  const canUseFastWatcher = Boolean(
    process.platform === 'win32' &&
      systemWatcherProc &&
      systemWatcherProc.stdin &&
      !systemWatcherProc.stdin.destroyed
  );

  if (!canUseFastWatcher) {
    return pollWindowsMediaPowerShell('status', null);
  }

  return new Promise((resolve) => {
    isPollingMedia = true;
    const pollStartedAt = Date.now();
    lastMediaPollAt = pollStartedAt;
    const seq = ++mediaRpcSeq;
    const forceThumbFlag =
      forceThumbRefreshNextPoll || staleSmtcSuspected || !cachedThumbnail ? '1' : '0';
    forceThumbRefreshNextPoll = false;

    const timer = setTimeout(() => {
      if (!pendingFastMediaCommands.has(seq)) return;
      pendingFastMediaCommands.delete(seq);
      isPollingMedia = false;
      pollWindowsMediaPowerShell('status', null).then(resolve);
    }, 700);

    pendingFastMediaCommands.set(seq, {
      resolve,
      timer,
      action: 'status',
      startedAt: pollStartedAt,
    });

    try {
      const safeSource = String(lastMediaSourceApp || '').replace(/[\r\n]/g, '');
      systemWatcherProc.stdin.write(`media-status:${seq}:${forceThumbFlag}:${safeSource}\n`);
    } catch {
      clearTimeout(timer);
      pendingFastMediaCommands.delete(seq);
      isPollingMedia = false;
      pollWindowsMediaPowerShell('status', null).then(resolve);
    }
  });
}

function pollWindowsMediaPowerShell(action = 'status', value = null) {
  return new Promise((resolve) => {
    const normalizedAction = String(action || 'status').trim().toLowerCase();
    if (gameModeActive && normalizedAction === 'status') return resolve(lastMediaState);
    if (normalizedAction === 'status' && hasPendingUserMediaCommand()) {
      return resolve(lastMediaState);
    }
    if (isPollingMedia && normalizedAction === 'status') {
      pendingMediaRepoll = true;
      return resolve(lastMediaState);
    }
    isPollingMedia = true;
    const pollStartedAt = Date.now();
    lastMediaPollAt = pollStartedAt;
    const scriptPath = resolveScriptPath('win-media.ps1');
    const passLastTitle =
      !forceThumbRefreshNextPoll && !staleSmtcSuspected && cachedThumbnail
        ? lastMediaTitle || ''
        : '';
    forceThumbRefreshNextPoll = false;
    const args = [
      '-WindowStyle',
      'Hidden',
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      scriptPath,
      '-Action',
      normalizedAction,
      '-LastTitle',
      passLastTitle,
      '-LastSourceApp',
      lastMediaSourceApp || '',
    ];
    if (normalizedAction === 'seek' && typeof value === 'number') {
      args.push('-Position', String(Math.max(0, value)));
    }

    execFile('powershell.exe', args, { timeout: 4000, windowsHide: true }, async (err, stdout) => {
      isPollingMedia = false;
      if (pendingMediaRepoll) {
        pendingMediaRepoll = false;
        scheduleNextMediaPoll(20);
      }
      if (err || !stdout) {
        return resolve(lastMediaState);
      }
      // Drop stale passive status poll if a newer control or snapshot completed while this poll was in flight
      if (
        normalizedAction === 'status' &&
        (lastMediaControlAt > pollStartedAt || lastMediaAppliedAt > pollStartedAt)
      ) {
        return resolve(lastMediaState);
      }
      try {
        const line = stdout.trim().split(/\r?\n/).pop();
        const data = JSON.parse(line);
        const incomingTs = Number(data && data.positionUpdatedAt) || 0;
        if (
          normalizedAction === 'status' &&
          incomingTs > 0 &&
          lastAcceptedSnapshotTs > 0 &&
          incomingTs < lastAcceptedSnapshotTs - 50
        ) {
          return resolve(lastMediaState);
        }
        const result = await applyMediaSnapshot(data, normalizedAction);
        const followup = shouldContinueSkipFollowupPoll({
          nowMs: Date.now(),
          lastSkipAt: lastMediaSkipAt,
          trackChangedSinceSkip,
          restartedSameTrack: restartedSameTrackSinceSkip,
          hasValidThumbnail: Boolean(lastMediaState && lastMediaState.thumbnail),
          staleSmtcSuspected,
        });
        if (result && result.suppressed && result.repollDelayMs > 0) {
          scheduleNextMediaPoll(result.repollDelayMs);
        } else if (followup.repoll) {
          forceThumbRefreshNextPoll = followup.forceThumbRefresh;
          scheduleNextMediaPoll(followup.delayMs);
        } else if (needsVerifyThumbRepoll) {
          needsVerifyThumbRepoll = false;
          forceThumbRefreshNextPoll = true;
          scheduleNextMediaPoll(550);
        } else if (result && result.shouldForceThumbRepoll) {
          forceThumbRefreshNextPoll = true;
          scheduleNextMediaPoll(300);
        }
      } catch {}
      resolve(lastMediaState);
    });
  });
}

function handleIncomingHookPayload(payload, res) {
  const id = payload.id || 'req_' + Date.now();
  const hookEventName = payload.hook_event_name || payload.event || '';
  const looksLikeClaudeHook = Boolean(
    payload.transcript_path ||
    payload.permission_mode ||
    typeof payload.stop_hook_active === 'boolean' ||
    hookEventName === 'PermissionRequest'
  );

  let mappedType = payload.type || 'working';
  if (hookEventName === 'PermissionRequest') mappedType = 'approval';
  else if (hookEventName === 'UserPromptSubmit' || hookEventName === 'PreInvocation') mappedType = 'thinking';
  else if (hookEventName === 'Interrupt') mappedType = 'interrupted';
  else if (hookEventName === 'Stop' || hookEventName === 'SessionEnd' || payload.type === 'done') {
    mappedType = payload.type || 'done';
    if (mappedType === 'done') localAgentHistory.jobsToday++;
  }

  const promptTitle =
    payload.prompt ||
    payload.title ||
    payload.tool_name ||
    (payload.tool_input && (payload.tool_input.command || payload.tool_input.file_path)) ||
    hookEventName ||
    'Processing task...';

  const eventObj = {
    id,
    agent: payload.agent || (/preinvocation/i.test(hookEventName) ? 'Antigravity IDE' : looksLikeClaudeHook ? 'Claude' : 'Codex'),
    type: mappedType,
    title: String(promptTitle).slice(0, 140),
    detail: String(payload.detail || payload.last_assistant_message || payload.prompt_response || '').slice(0, 500),
    sessionId: payload.sessionId || payload.session_id || payload.conversationId || '',
    command:
      payload.command ||
      (payload.tool_input && payload.tool_input.command) ||
      '',
    file:
      payload.file ||
      (payload.tool_input && payload.tool_input.file_path) ||
      '',
    timestamp: Date.now(),
    jobsToday: localAgentHistory.jobsToday,
  };

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('agent-event', eventObj);
  }

  if (mappedType === 'approval' && (payload.wait || hookEventName === 'PermissionRequest')) {
    pendingApprovals.set(id, (approved) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          id,
          approved,
          decision: approved ? 'approve' : 'block',
        })
      );
    });
    setTimeout(() => {
      if (pendingApprovals.has(id)) {
        pendingApprovals.delete(id);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id, approved: false, timeout: true }));
      }
    }, 60000);
  } else {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, id }));
  }
}

let localAgentServers = [];
function createAgentHttpListener(port) {
  const server = http.createServer((req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }

    if (req.method === 'GET' && (req.url === '/api/status' || req.url.startsWith('/twocode-hook'))) {
      const remoteAddress = req.socket.remoteAddress || '';
      const isLoopback =
        remoteAddress === '127.0.0.1' ||
        remoteAddress === '::1' ||
        remoteAddress.startsWith('::ffff:127.');
      if (!isLoopback) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Local connections only' }));
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, jobsToday: localAgentHistory.jobsToday }));
    }

    if (req.method === 'POST' && (req.url === '/api/agent' || req.url.startsWith('/twocode-hook'))) {
      const remoteAddress = req.socket.remoteAddress || '';
      const isLoopback =
        remoteAddress === '127.0.0.1' ||
        remoteAddress === '::1' ||
        remoteAddress.startsWith('::ffff:127.');
      if (!isLoopback) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Local connections only' }));
      }
      let body = '';
      let receivedBytes = 0;
      let requestTooLarge = false;
      req.on('data', (chunk) => {
        receivedBytes += chunk.length;
        if (receivedBytes > 1024 * 1024) {
          requestTooLarge = true;
          res.writeHead(413, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Request too large' }));
          req.destroy();
          return;
        }
        body += chunk;
      });
      req.on('end', () => {
        if (requestTooLarge) return;
        try {
          const payload = JSON.parse(body || '{}');
          handleIncomingHookPayload(payload, res);
        } catch (e) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Invalid JSON' }));
        }
      });
      return;
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });

  server.on('error', () => {
    localAgentServers = localAgentServers.filter((listener) => listener !== server);
  });
  server.listen(port, '127.0.0.1');
  return server;
}

function startLocalAgentServers() {
  if (localAgentServers.length) return;
  localAgentServers = [createAgentHttpListener(4242)];
}

function stopLocalAgentServers() {
  for (const server of localAgentServers) {
    try { server.close(); } catch {}
  }
  localAgentServers = [];
}

function getAppWindowIcon() {
  return require('./tray-icon.cjs').resolveWindowIconPath();
}

function openSafeExternalBrowserTab(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
      shell.openExternal(parsed.toString()).catch(() => {});
      return true;
    }
  } catch {}
  return false;
}

function bindExternalLinkInterceptor(win) {
  if (!win || win.isDestroyed()) return;
  win.webContents.setWindowOpenHandler(({ url }) => {
    openSafeExternalBrowserTab(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    const isDevLocal = Boolean(process.env.VITE_DEV_SERVER_URL && url.startsWith(process.env.VITE_DEV_SERVER_URL));
    if (!url.startsWith('file://') && !isDevLocal && !url.startsWith('http://localhost:5173')) {
      event.preventDefault();
      openSafeExternalBrowserTab(url);
    }
  });
}

function openOrFocusSettingsWindow(tabId = 'home') {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    if (settingsWindow.isMinimized()) settingsWindow.restore();
    settingsWindow.setSkipTaskbar(false);
    settingsWindow.show();
    settingsWindow.focus();
    if (tabId) {
      settingsWindow.webContents.send('navigate-settings-tab', tabId);
    }
    return;
  }

  const workArea = screen.getPrimaryDisplay().workArea;
  const islandTopSafeArea = 48;
  const maxWidth = Math.max(760, workArea.width - 32);
  const maxHeight = Math.max(540, workArea.height - islandTopSafeArea - 16);
  const winWidth = Math.min(1180, maxWidth);
  const winHeight = Math.min(780, maxHeight);
  const winX = Math.round(workArea.x + (workArea.width - winWidth) / 2);
  const centeredY = Math.round(workArea.y + (workArea.height - winHeight) / 2);
  const winY = Math.max(workArea.y + islandTopSafeArea, centeredY);

  settingsWindow = new BrowserWindow(
    buildSettingsWindowOptions({
      width: winWidth,
      height: winHeight,
      x: winX,
      y: winY,
      minWidth: Math.min(940, maxWidth),
      minHeight: Math.min(620, maxHeight),
      icon: getAppWindowIcon(),
      preloadPath: path.join(__dirname, 'preload.cjs'),
      devTools: !app.isPackaged,
    })
  );
  attachSettingsWindowReveal(settingsWindow);
  settingsWindow.setSkipTaskbar(false);
  bindExternalLinkInterceptor(settingsWindow);
  settingsWindow.on('page-title-updated', (event) => {
    event.preventDefault();
  });
  settingsWindow.on('minimize', () => {
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.setSkipTaskbar(false);
    }
  });
  settingsWindow.on('restore', () => {
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.setSkipTaskbar(false);
    }
  });

  const initialTab = String(tabId || 'home');
  const distHtml = path.join(__dirname, '../dist/index.html');
  loadWindowRenderer(settingsWindow, {
    isPackaged: app.isPackaged,
    envUrl: process.env.VITE_DEV_SERVER_URL,
    distHtmlPath: distHtml,
    query: { window: 'settings', tab: initialTab },
  }).catch(() => {});

  settingsWindow.webContents.on('did-finish-load', () => {
    if (tabId) {
      settingsWindow.webContents.send('navigate-settings-tab', tabId);
    }
    settingsWindow.webContents.send('settings-updated', userSettings);
    settingsWindow.webContents.send('ai-history-update', localAgentHistory);
    settingsWindow.webContents.send('media-update', lastMediaState);
  });

  settingsWindow.on('closed', () => {
    settingsWindow = null;
    if (!userSettings.onboardingCompleted) {
      saveSettingsToDisk({ onboardingCompleted: true });
    }
    memoryHygiene.notifySettingsClosed();
  });
}

let trayDpiListenersAttached = false;

function refreshTrayIcon() {
  if (!tray || tray.isDestroyed()) return;
  try {
    const icon = require('./tray-icon.cjs').resolveTrayIconInput({ nativeImage });
    tray.setImage(icon);
  } catch {}
}

function createTray() {
  const icon = require('./tray-icon.cjs').resolveTrayIconInput({ nativeImage });
  tray = new Tray(icon);
  tray.setToolTip('Bedo');
  tray.on('click', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      showIslandWindow();
      mainWindow.webContents.send('notch-hover-change', true);
    }
  });
  if (!trayDpiListenersAttached) {
    trayDpiListenersAttached = true;
    screen.on('display-metrics-changed', (_event, _display, changedMetrics) => {
      if (!Array.isArray(changedMetrics) || changedMetrics.includes('scaleFactor')) {
        refreshTrayIcon();
      }
      islandTopmostGuard.scheduleReassert([0, 250], { forceReassert: true });
    });
    screen.on('display-added', () => {
      refreshTrayIcon();
      islandTopmostGuard.scheduleReassert([0, 250], { forceReassert: true });
    });
    screen.on('display-removed', () => {
      refreshTrayIcon();
      islandTopmostGuard.scheduleReassert([0, 250], { forceReassert: true });
    });
  }
  buildTrayContextMenu();
}

function relaunchBedoCleanly() {
  try {
    app.releaseSingleInstanceLock();
  } catch {}
  app.relaunch();
  app.exit(0);
}

async function applyTrayGpuSelection(patch) {
  saveSettingsToDisk(patch);
  if (patch.gpuPreference !== undefined) {
    try {
      await syncWindowsUserGpuPreference({
        execPath: process.execPath,
        gpuPreference: userSettings.gpuPreference,
      });
    } catch {}
  }
  buildTrayContextMenu();
  relaunchBedoCleanly();
}

function buildTrayContextMenu() {
  if (!tray) return;
  const lang = userSettings.language;
  const currentGpuPref = normalizeGpuPreference(userSettings.gpuPreference);
  const currentSafeGraphics = normalizeSafeGraphics(userSettings.safeGraphics);
  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Bedo',
      enabled: false,
    },
    { type: 'separator' },
    {
      label: trMain(lang, 'trayOpenIsland'),
      accelerator: 'Alt+CommandOrControl+T',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        showIslandWindow();
        mainWindow.webContents.send('notch-hover-change', true);
      },
    },
    {
      label: trMain(lang, 'trayTuckIsland'),
      accelerator: 'Alt+CommandOrControl+H',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        mainWindow.webContents.send('notch-hover-change', false);
      },
    },
    {
      label: trMain(lang, 'traySettings'),
      click: () => openOrFocusSettingsWindow('home'),
    },
    {
      label: trMain(lang, 'traySetup'),
      click: () => openOrFocusSettingsWindow('connections'),
    },
    { type: 'separator' },
    {
      label: trMain(lang, 'trayStartWithWindows'),
      id: 'start-with-windows',
      type: 'checkbox',
      checked: userSettings.startWithWindows !== false,
      click: (item) => {
        saveSettingsToDisk({ startWithWindows: item.checked });
      },
    },
    {
      label: trMain(lang, 'traySafeGraphics'),
      type: 'checkbox',
      checked: currentSafeGraphics,
      click: (item) => {
        applyTrayGpuSelection({ safeGraphics: Boolean(item.checked) });
      },
    },
    {
      label: trMain(lang, 'trayGraphicsCard'),
      submenu: [
        {
          label: trMain(lang, 'trayGpuDefault'),
          type: 'radio',
          checked: currentGpuPref === 'default',
          click: () => {
            if (currentGpuPref !== 'default') applyTrayGpuSelection({ gpuPreference: 'default' });
          },
        },
        {
          label: trMain(lang, 'trayGpuDiscrete'),
          type: 'radio',
          checked: currentGpuPref === 'discrete',
          click: () => {
            if (currentGpuPref !== 'discrete') applyTrayGpuSelection({ gpuPreference: 'discrete' });
          },
        },
        {
          label: trMain(lang, 'trayGpuIntegrated'),
          type: 'radio',
          checked: currentGpuPref === 'integrated',
          click: () => {
            if (currentGpuPref !== 'integrated') applyTrayGpuSelection({ gpuPreference: 'integrated' });
          },
        },
      ],
    },
    { type: 'separator' },
    {
      label: trMain(lang, 'trayRestart'),
      click: () => relaunchBedoCleanly(),
    },
    {
      label: trMain(lang, 'trayQuit'),
      click: () => app.quit(),
    },
  ]);
  trayContextMenu = contextMenu;
  tray.setContextMenu(contextMenu);
}

function buildNotchShapeRects(bodyWidth, height, earRadius, bottomRadius, droplet = 0) {
  return buildNotchShapeRectsCore(bodyWidth, height, earRadius, bottomRadius, droplet, CANVAS_WIDTH);
}

function updateWindowMouseIgnore(shouldIgnore) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (isIgnoringMouse === shouldIgnore) return;
  isIgnoringMouse = shouldIgnore;
  try {
    if (shouldIgnore) {
      // Do NOT pass `{ forward: true }`: startCursorHoverWatcher already handles notch hit-testing,
      // whereas `{ forward: true }` runs Electron's internal 100Hz Win32 cursor-forwarding timer into Chromium!
      mainWindow.setIgnoreMouseEvents(true);
    } else {
      mainWindow.setIgnoreMouseEvents(false);
    }
  } catch {}
}

function updateIslandYieldState(shouldYield) {
  const next = Boolean(shouldYield);
  if (isYieldingNotch === next) return;
  isYieldingNotch = next;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    mainWindow.webContents.send('island-yield-change', next);
  } catch {}
}

function hideIslandWindow() {
  isIslandManuallyHidden = true;
  syncPeekWatcherState();
  isContextMenuOpen = false;
  isHoveringNotch = false;
  if (leaveTimer) {
    clearTimeout(leaveTimer);
    leaveTimer = null;
  }
  if (tuckWakeTimer) {
    clearTimeout(tuckWakeTimer);
    tuckWakeTimer = null;
  }
  updateIslandYieldState(false);
  updateWindowMouseIgnore(true);
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    mainWindow.webContents.send('notch-hover-change', false);
    mainWindow.webContents.send('island-tucked-change', true);
  } catch {}
}

function showIslandWindow({ focus = false, suppressExpandMs = 0 } = {}) {
  isIslandManuallyHidden = false;
  syncPeekWatcherState();
  if (suppressExpandMs > 0) {
    tuckWakeSuppressExpandUntil = Date.now() + suppressExpandMs;
  }
  if (tuckWakeTimer) {
    clearTimeout(tuckWakeTimer);
    tuckWakeTimer = null;
  }
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    const wasVisible = mainWindow.isVisible();
    mainWindow.webContents.send('island-tucked-change', false);
    if (focus) mainWindow.show();
    else if (!wasVisible) mainWindow.showInactive();
    islandTopmostGuard.assertOnTop({ forceReassert: !wasVisible });
    islandTopmostGuard.start();
  } catch {}
}

function animateWindowShapeToMode(modeOrExpanded, customBodyWidth, customHeight, hasDroplet) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const modeKey =
    typeof modeOrExpanded === 'string' && MODE_DIMENSIONS[modeOrExpanded]
      ? modeOrExpanded
      : modeOrExpanded
      ? 'expanded'
      : 'idle';

  currentModeKey = modeKey;
  const baseTarget = MODE_DIMENSIONS[modeKey];
  currentShape = {
    ...baseTarget,
    bodyWidth:
      modeKey === 'music-bar' && typeof customBodyWidth === 'number' && customBodyWidth >= 200
        ? Math.min(360, Math.max(222, Math.round(customBodyWidth)))
        : modeKey === 'notif-toast' && typeof customBodyWidth === 'number' && customBodyWidth >= 180
        ? Math.min(540, Math.max(210, Math.round(customBodyWidth)))
        : modeKey === 'hud' && typeof customBodyWidth === 'number' && customBodyWidth >= 180
        ? Math.min(460, Math.max(180, Math.round(customBodyWidth)))
        : modeKey === 'battery' && typeof customBodyWidth === 'number' && customBodyWidth >= 300
        ? Math.min(460, Math.max(366, Math.round(customBodyWidth)))
        // [Bedo Operator]
        : modeKey === 'operator-live' && typeof customBodyWidth === 'number' && customBodyWidth >= 300
        ? Math.min(500, Math.max(320, Math.round(customBodyWidth)))
        // [/Bedo Operator]
        : modeKey === 'focus-bar-media' && typeof customBodyWidth === 'number' && customBodyWidth >= 80
        ? Math.min(240, Math.max(96, Math.round(customBodyWidth)))
        : modeKey === 'peek' && typeof customBodyWidth === 'number' && customBodyWidth >= 160
        ? Math.min(480, Math.max(168, Math.round(customBodyWidth)))
        : baseTarget.bodyWidth,
    height:
      modeKey === 'expanded' && typeof customHeight === 'number' && customHeight >= 240
        ? Math.min(CANVAS_HEIGHT - 16, Math.max(baseTarget.height, Math.round(customHeight)))
        : modeKey === 'notif-toast' && typeof customHeight === 'number' && customHeight >= 48
        ? Math.min(CANVAS_HEIGHT - 16, Math.max(50, Math.round(customHeight)))
        : modeKey === 'peek' && typeof customHeight === 'number' && customHeight >= 40
        ? Math.min(80, Math.max(62, Math.round(customHeight)))
        : baseTarget.height,
    droplet: hasDroplet ? 1 : baseTarget.droplet,
  };

  if (gameModeActive && userSettings.gameOptDeepHideWindow === true) {
    if (modeKey !== 'idle') {
      showWindowForGameModeOverlay();
    } else {
      scheduleGameModeHide(450);
    }
  }
  memoryHygiene.notifyIslandMode(modeKey);
}

function startCursorHoverWatcher() {
  let cachedBounds = null;
  let hoverTimer = null;
  let lastPtX = -99999;
  let lastPtY = -99999;
  let lastCheckedMode = '';
  let lastOpenMode = '';
  let lastContextMenuOpen = false;
  let lastTucked = false;
  let lastShapeWidth = -1;
  let lastShapeHeight = -1;
  let lastDelay = 50;
  let stationaryTicks = 0;

  const invalidateBounds = () => {
    cachedBounds = null;
    lastPtX = -99999;
    lastPtY = -99999;
    stationaryTicks = 0;
  };
  screen.on('display-metrics-changed', invalidateBounds);
  screen.on('display-added', invalidateBounds);
  screen.on('display-removed', invalidateBounds);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.on('move', invalidateBounds);
    mainWindow.on('resize', invalidateBounds);
  }

  const tick = () => {
    let nextDelay = 50;
    try {
      if (isSystemLockedOrSuspended || !mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) {
        isContextMenuOpen = false;
        if (tuckWakeTimer) {
          clearTimeout(tuckWakeTimer);
          tuckWakeTimer = null;
        }
        updateIslandYieldState(false);
        nextDelay = 300;
        return;
      }
      if (gameModeActive) {
        isHoveringNotch = false;
        isContextMenuOpen = false;
        if (leaveTimer) clearTimeout(leaveTimer);
        leaveTimer = null;
        if (tuckWakeTimer) {
          clearTimeout(tuckWakeTimer);
          tuckWakeTimer = null;
        }
        updateWindowMouseIgnore(true);
        updateIslandYieldState(false);
        nextDelay = 300;
        return;
      }

      const pt = screen.getCursorScreenPoint();
      const openMode = userSettings.islandOpenMode || 'On hover';
      if (
        pt.x === lastPtX &&
        pt.y === lastPtY &&
        currentModeKey === lastCheckedMode &&
        openMode === lastOpenMode &&
        isContextMenuOpen === lastContextMenuOpen &&
        isIslandManuallyHidden === lastTucked &&
        currentShape.bodyWidth === lastShapeWidth &&
        currentShape.height === lastShapeHeight
      ) {
        stationaryTicks = Math.min(120, stationaryTicks + 1);
        nextDelay =
          stationaryTicks >= 24
            ? computeCursorPollDelay({
                isHoveringNotch,
                isExpanded: currentModeKey === 'expanded',
                stationaryTicks,
              })
            : lastDelay;
        return;
      }
      stationaryTicks = 0;
      lastPtX = pt.x;
      lastPtY = pt.y;
      lastCheckedMode = currentModeKey;
      lastOpenMode = openMode;
      lastContextMenuOpen = isContextMenuOpen;
      lastTucked = isIslandManuallyHidden;
      lastShapeWidth = currentShape.bodyWidth;
      lastShapeHeight = currentShape.height;

      if (!cachedBounds) cachedBounds = mainWindow.getBounds();
      const relX = pt.x - cachedBounds.x;
      const relY = pt.y - cachedBounds.y;

      const pointerState = evaluateIslandPointerState({
        relX,
        relY,
        canvasWidth: CANVAS_WIDTH,
        shape: currentShape,
        modeKey: currentModeKey,
        openMode,
        isHoveringNotch,
        isContextMenuOpen,
        isTucked: isIslandManuallyHidden,
      });

      updateWindowMouseIgnore(pointerState.shouldIgnoreMouse);
      updateIslandYieldState(pointerState.shouldYield);

      nextDelay = computeCursorPollDelay({
        nearNotch: pointerState.nearNotch,
        isHoveringNotch,
        isExpanded: currentModeKey === 'expanded',
        inTopBand: pointerState.inTopBand,
        stationaryTicks: 0,
      });
      lastDelay = nextDelay;

      if (isIslandManuallyHidden) {
        if (pointerState.inTuckWakeZone) {
          if (!tuckWakeTimer) {
            tuckWakeTimer = setTimeout(() => {
              tuckWakeTimer = null;
              if (isIslandManuallyHidden) {
                showIslandWindow({ suppressExpandMs: 480 });
              }
            }, TUCK_WAKE_DWELL_MS);
          }
        } else if (tuckWakeTimer) {
          clearTimeout(tuckWakeTimer);
          tuckWakeTimer = null;
        }
        return;
      }

      if (openMode === 'On click' && currentModeKey !== 'expanded') return;
      if (Date.now() < tuckWakeSuppressExpandUntil && currentModeKey !== 'expanded') return;

      if (pointerState.shouldExpand && !isHoveringNotch) {
        isHoveringNotch = true;
        if (leaveTimer) {
          clearTimeout(leaveTimer);
          leaveTimer = null;
        }
        mainWindow.webContents.send('notch-hover-change', true);
      } else if (!pointerState.shouldExpand && isHoveringNotch) {
        isHoveringNotch = false;
        if (leaveTimer) clearTimeout(leaveTimer);
        leaveTimer = setTimeout(() => {
          if (!isHoveringNotch && mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('notch-hover-change', false);
          }
        }, 140);
      }
    } catch {} finally {
      hoverTimer = setTimeout(tick, nextDelay);
    }
  };

  hoverTimer = setTimeout(tick, 16);
}

function getMainWindowHwndString() {
  if (process.platform !== 'win32' || !mainWindow || mainWindow.isDestroyed()) return '0';
  try {
    const buf = mainWindow.getNativeWindowHandle();
    if (!buf || buf.length < 4) return '0';
    return buf.length >= 8 ? buf.readBigInt64LE(0).toString() : String(buf.readInt32LE(0));
  } catch {
    return '0';
  }
}

function requestOverlayFramelessEnforcement() {
  if (process.platform !== 'win32') return;
  try {
    if (systemWatcherProc && systemWatcherProc.stdin && !systemWatcherProc.stdin.destroyed) {
      const hwndStr = getMainWindowHwndString();
      if (hwndStr !== '0') {
        systemWatcherProc.stdin.write(`overlay-hwnd:${hwndStr}\n`);
      }
    }
  } catch {}
}

function createWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: screenWidth } = primaryDisplay.bounds;
  const x = Math.round((screenWidth - CANVAS_WIDTH) / 2);

  mainWindow = new BrowserWindow({
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    x,
    y: 0,
    title: '',
    show: false,
    frame: false,
    icon: getAppWindowIcon(),
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false,
      devTools: !app.isPackaged,
    },
  });

  mainWindow.setSkipTaskbar(true);
  mainWindow.on('page-title-updated', (event) => {
    event.preventDefault();
  });
  bindExternalLinkInterceptor(mainWindow);

  isIgnoringMouse = true;
  try {
    mainWindow.setIgnoreMouseEvents(true);
  } catch {}

  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  requestOverlayFramelessEnforcement();
  islandTopmostGuard.start();

  mainWindow.on('blur', () => {
    islandTopmostGuard.scheduleReassert([60], { forceReassert: false });
  });

  mainWindow.on('show', () => {
    islandTopmostGuard.assertOnTop({ forceReassert: false });
  });

  mainWindow.on('restore', () => {
    islandTopmostGuard.assertOnTop({ forceReassert: false });
  });

  mainWindow.on('closed', () => {
    islandTopmostGuard.dispose();
  });

  const revealIsland = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setSkipTaskbar(true);
    requestOverlayFramelessEnforcement();
    if (!mainWindow.isVisible()) {
      mainWindow.showInactive();
      islandTopmostGuard.assertOnTop({ forceReassert: false });
      try { mainWindow.webContents.send('island-revealed'); } catch {}
    }
  };

  // Show on first painted frame — never wait for external Google Fonts / subresources
  mainWindow.once('ready-to-show', revealIsland);

  mainWindow.webContents.on('did-finish-load', () => {
    revealIsland();
    mainWindow.webContents.send('ai-history-update', localAgentHistory);
    mainWindow.webContents.send('settings-updated', userSettings);
    mainWindow.webContents.send('game-mode-change', gameModeActive);
    console.log(
      '✓ TwoCode Dynamic Island yüklendi ve ekranda gösteriliyor! Bounds:',
      JSON.stringify(mainWindow.getBounds())
    );
  });

  mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    console.log(`[RENDERER ${level}] ${message} (${sourceId}:${line})`);
  });

  const distHtml = path.join(__dirname, '../dist/index.html');
  loadWindowRenderer(mainWindow, {
    isPackaged: app.isPackaged,
    envUrl: process.env.VITE_DEV_SERVER_URL,
    distHtmlPath: distHtml,
  }).catch(() => {});

  if (!app.isPackaged && !distAutoReloader) {
    distAutoReloader = createDistAutoReloader({
      isPackaged: app.isPackaged,
      distHtmlPath: distHtml,
      getWindows: () => [mainWindow, settingsWindow],
      onReload: (count) => {
        console.log(`↻ dist/index.html güncellendi — ${count} pencere otomatik yenilendi.`);
      },
    });
    distAutoReloader.start();
  }
}

function registerGlobalShortcuts() {
  try {
    globalShortcut.unregisterAll();
    if (userSettings.globalShortcutsEnabled === false) return;

    globalShortcut.register('CommandOrControl+Alt+T', () => {
      if (gameModeActive) return;
      if (mainWindow && !mainWindow.isDestroyed()) {
        showIslandWindow();
        mainWindow.webContents.send('notch-hover-change', true);
      }
    });
    globalShortcut.register('CommandOrControl+Alt+H', () => {
      if (gameModeActive) return;
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isVisible() && !isIslandManuallyHidden) hideIslandWindow();
      else showIslandWindow();
    });
    globalShortcut.register('CommandOrControl+Alt+Space', () => {
      if (gameModeActive) return;
      if (mainWindow && !mainWindow.isDestroyed()) {
        showIslandWindow({ focus: true });
        mainWindow.webContents.send('island-shortcut-action', { action: 'bedo' });
      }
    });
    const tabShortcuts = [
      ['CommandOrControl+Alt+Shift+1', 'home'],
      ['CommandOrControl+Alt+Shift+2', 'music'],
      ['CommandOrControl+Alt+Shift+3', 'robo'],
      ['CommandOrControl+Alt+Shift+4', 'timer'],
      ['CommandOrControl+Alt+Shift+5', 'notes'],
      ['CommandOrControl+Alt+Shift+6', 'cal'],
    ];
    for (const [accelerator, tab] of tabShortcuts) {
      globalShortcut.register(accelerator, () => {
        if (gameModeActive) return;
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.show();
          mainWindow.webContents.send('island-shortcut-action', { action: 'tab', tab });
        }
      });
    }
  } catch {} finally {
    // [Bedo Operator]
    operatorBridge?.syncEscapeShortcut?.();
    // [/Bedo Operator]
  }
}

let systemWatcherProc = null;
let lastSystemAudioState = { value: null, muted: false, initialized: false };
let lastSystemMicMuted = false;
let systemWatcherRestartTimer = null;
let systemWatcherRestartAttempts = 0;
let isAppQuitting = false;
let gameModeActive = false;
let isSystemLockedOrSuspended = false;
const islandTopmostGuard = createIslandTopmostGuard({
  getWindow: () => mainWindow,
  shouldKeepOnTop: () =>
    !isAppQuitting &&
    !gameModeActive &&
    !isIslandManuallyHidden &&
    !isSystemLockedOrSuspended,
  level: 'screen-saver',
  intervalMs: 5000,
});
let gameModeSettingsWasVisible = false;
let rawGameDetected = false;
let gameModeHideTimer = null;
let gameModePausedBedoVoice = false;
let agentHistoryPollTimer = null;
let mediaPollTimeout = null;
let clipboardPollTimer = null;

function isGameOptHudAllowed() {
  if (!gameModeActive) return true;
  return userSettings.gameOptAllowHudAndNotifs !== false;
}

function showWindowForGameModeOverlay() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (gameModeHideTimer) {
    clearTimeout(gameModeHideTimer);
    gameModeHideTimer = null;
  }
  try {
    if (userSettings.gameOptDeepHideWindow === true) {
      mainWindow.setAlwaysOnTop(true, 'screen-saver');
    }
    if (!mainWindow.isVisible()) {
      mainWindow.showInactive();
      updateWindowMouseIgnore(true);
    }
    if (userSettings.gameOptDeepHideWindow === true) {
      mainWindow.moveTop();
    }
  } catch {}
}

function ensureWindowVisibleForHud() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (gameModeActive) {
    showWindowForGameModeOverlay();
    return;
  }
  try {
    if (!mainWindow.isVisible()) {
      mainWindow.showInactive();
      updateWindowMouseIgnore(true);
    }
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
    mainWindow.moveTop();
  } catch {}
}

function scheduleGameModeHide(delayMs = 450) {
  if (gameModeHideTimer) {
    clearTimeout(gameModeHideTimer);
    gameModeHideTimer = null;
  }
  if (!gameModeActive || userSettings.gameOptDeepHideWindow !== true) return;
  gameModeHideTimer = setTimeout(() => {
    gameModeHideTimer = null;
    if (!gameModeActive || userSettings.gameOptDeepHideWindow !== true) return;
    if (!mainWindow || mainWindow.isDestroyed() || currentModeKey !== 'idle') return;
    try {
      mainWindow.setAlwaysOnTop(false);
      mainWindow.hide();
    } catch {}
  }, delayMs);
}

function scheduleNextMediaPoll(customDelay) {
  if ((gameModeActive && userSettings.gameOptPauseBackgroundPolling !== false) || isSystemLockedOrSuspended) return;
  if (mediaPollTimeout) clearTimeout(mediaPollTimeout);

  let delay = customDelay;
  if (!delay) {
    // win-system-watcher.ps1 emits 'media-changed' in-process on play/pause/track changes;
    // keep calm power-friendly drift intervals even when plugged into AC so CPU cores enter C-states.
    delay = resolveBackgroundPollIntervals({
      hasMediaSession: Boolean(lastMediaState && lastMediaState.hasSession),
      isMediaPlaying: Boolean(lastMediaState && lastMediaState.hasSession && lastMediaState.isPlaying),
    }).mediaDelayMs;
  }

  mediaPollTimeout = setTimeout(async () => {
    try {
      await pollWindowsMedia('status');
    } catch {}
    scheduleNextMediaPoll();
  }, delay);
}

function stopBackgroundPolling() {
  if (agentHistoryPollTimer) clearInterval(agentHistoryPollTimer);
  if (mediaPollTimeout) clearTimeout(mediaPollTimeout);
  if (clipboardPollTimer) clearInterval(clipboardPollTimer);
  agentHistoryPollTimer = null;
  mediaPollTimeout = null;
  clipboardPollTimer = null;
}

function startBackgroundPolling() {
  if ((gameModeActive && userSettings.gameOptPauseBackgroundPolling !== false) || isSystemLockedOrSuspended) return;
  const pollCadence = resolveBackgroundPollIntervals({
    hasMediaSession: Boolean(lastMediaState && lastMediaState.hasSession),
    isMediaPlaying: Boolean(lastMediaState && lastMediaState.hasSession && lastMediaState.isPlaying),
  });
  if (!agentHistoryPollTimer) {
    setTimeout(() => {
      try { loadLocalAiHistory(); } catch {}
    }, 900);
    agentHistoryPollTimer = setInterval(() => loadLocalAiHistory(), pollCadence.agentHistoryDelayMs);
  }
  scheduleNextMediaPoll(100);
  if (!clipboardPollTimer) {
    try { lastClipboardText = clipboard.readText() || ''; } catch {}
    let lastClipboardPngSig = '';
    clipboardPollTimer = setInterval(() => {
      try {
        const formats = clipboard.availableFormats();
        if (formats.some((f) => f.startsWith('text/'))) {
          const txt = clipboard.readText();
          if (txt && txt.trim() && txt !== lastClipboardText) {
            lastClipboardText = txt;
            clipboardHistory = [
              {
                id: Date.now(),
                kind: 'text',
                text: txt.slice(0, 400),
                time: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
              },
              ...clipboardHistory.filter((item) => item.kind !== 'text' || item.text !== txt),
            ].slice(0, 15);
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('clipboard-update', clipboardHistory);
            }
            return;
          }
        }
        if (formats.some((f) => f.startsWith('image/'))) {
          // Fast PNG buffer signature check avoids decoding & resizing multi-megabyte 4K bitmaps every poll
          if (formats.includes('image/png')) {
            const rawPng = clipboard.readBuffer('image/png');
            const fastSig = computeFastPngSignature(rawPng);
            if (fastSig && fastSig === lastClipboardPngSig) {
              return;
            }
            if (fastSig) lastClipboardPngSig = fastSig;
          }
          const img = clipboard.readImage();
          if (img && !img.isEmpty()) {
            const size = img.getSize();
            // Compute a tiny 24px fingerprint instead of allocating a full-res RGBA bitmap every poll.
            const tinyBmp = img.resize({ width: 24, quality: 'good' }).toBitmap();
            const imgKey = `${size.width}x${size.height}:${tinyBmp.toString('base64')}`;
            if (imgKey !== lastClipboardImageKey) {
              lastClipboardImageKey = imgKey;
              const maxDim = 320;
              const scale = Math.min(1, maxDim / Math.max(size.width || 1, size.height || 1));
              const resized = scale < 1
                ? img.resize({ width: Math.max(1, Math.round(size.width * scale)), quality: 'good' })
                : img;
              const jpegBuf = resized.toJPEG(82);
              const thumb = jpegBuf && jpegBuf.length > 0
                ? `data:image/jpeg;base64,${jpegBuf.toString('base64')}`
                : resized.toDataURL();
              clipboardHistory = [
                {
                  id: Date.now(),
                  kind: 'image',
                  thumb,
                  dims: `${size.width}×${size.height}`,
                  time: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
                },
                ...clipboardHistory,
              ].slice(0, 15);
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('clipboard-update', clipboardHistory);
              }
            }
          }
        }
      } catch {}
    }, pollCadence.clipboardDelayMs);
  }
}

function applyGameModeRuntimeOptions() {
  if (!gameModeActive) return;

  if (userSettings.gameOptPauseBackgroundPolling !== false) {
    stopBackgroundPolling();
  } else {
    startBackgroundPolling();
  }

  if (userSettings.gameOptPauseBedoVoice === true) {
    try {
      const st = bedoService?.getStatus?.();
      if (st && st.running && !st.paused) {
        gameModePausedBedoVoice = true;
        bedoService.setPaused(true);
      }
    } catch {}
  } else if (gameModePausedBedoVoice) {
    gameModePausedBedoVoice = false;
    try { bedoService?.setPaused?.(false); } catch {}
  }

  if (userSettings.gameOptDeepHideWindow === true) {
    if (currentModeKey === 'idle') scheduleGameModeHide(450);
  } else {
    if (gameModeHideTimer) {
      clearTimeout(gameModeHideTimer);
      gameModeHideTimer = null;
    }
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      try {
        mainWindow.showInactive();
        mainWindow.setAlwaysOnTop(true, 'screen-saver');
        mainWindow.moveTop();
      } catch {}
    }
  }
}

function syncGameModeState() {
  const effectiveActive = Boolean(rawGameDetected && userSettings.gameOptEnabled !== false);
  if (effectiveActive !== gameModeActive) {
    setGameModeActive(effectiveActive);
  } else if (gameModeActive) {
    applyGameModeRuntimeOptions();
  }
}

function setGameModeActive(active) {
  const nextActive = Boolean(active);
  if (gameModeActive === nextActive) return;
  gameModeActive = nextActive;

  if (nextActive) {
    islandTopmostGuard.stop();
    syncPeekWatcherState();
    gameModeSettingsWasVisible = Boolean(
      settingsWindow &&
        !settingsWindow.isDestroyed() &&
        settingsWindow.isVisible() &&
        !settingsWindow.isMinimized()
    );
    applyGameModeRuntimeOptions();
    if (mainWindow && !mainWindow.isDestroyed()) {
      animateWindowShapeToMode('idle');
      mainWindow.webContents.send('game-mode-change', true);
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.webContents.send('game-mode-change', true);
      settingsWindow.setSkipTaskbar(false);
      if (!settingsWindow.isMinimized()) {
        settingsWindow.minimize();
      }
    }
    return;
  }

  if (gameModeHideTimer) {
    clearTimeout(gameModeHideTimer);
    gameModeHideTimer = null;
  }
  syncPeekWatcherState();
  startBackgroundPolling();
  if (gameModePausedBedoVoice) {
    gameModePausedBedoVoice = false;
    try { bedoService?.setPaused?.(false); } catch {}
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      if (!mainWindow.isVisible()) {
        mainWindow.showInactive();
      }
      islandTopmostGuard.start();
      islandTopmostGuard.scheduleReassert([0, 150], { forceReassert: true });
    } catch {}
    mainWindow.webContents.send('game-mode-change', false);
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.webContents.send('game-mode-change', false);
    settingsWindow.setSkipTaskbar(false);
    if (gameModeSettingsWasVisible) {
      if (settingsWindow.isMinimized()) settingsWindow.restore();
      settingsWindow.showInactive();
    }
  }
  gameModeSettingsWasVisible = false;
}

function scheduleSystemWatcherRestart() {
  if (isAppQuitting || isSystemLockedOrSuspended) return;
  if (systemWatcherRestartTimer) return;
  const delayMs = Math.min(10000, 1500 * Math.pow(2, Math.min(systemWatcherRestartAttempts, 3)));
  systemWatcherRestartAttempts += 1;
  systemWatcherRestartTimer = setTimeout(() => {
    systemWatcherRestartTimer = null;
    startSystemWatcher();
  }, delayMs);
}

function finalizeSystemNotification(ev, toastMeta = {}) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const exactLaunch = toastMeta?.matchedByExactId ? (toastMeta.launch || '') : '';
  const decision = getNotificationDedupeGuard().evaluate({
    id: ev.id,
    app: ev.app || '',
    appId: ev.appId || '',
    title: ev.title || '',
    body: ev.body || '',
    createdAt: Number(ev.createdAt) || 0,
    toastLaunch: exactLaunch,
    notificationKind: ev.notificationKind || '',
  });
  if (!decision.allow) return;

  if (((userSettings.suppressWindowsBanners && userSettings.windowsNotifications !== false) || modeBannerSuppressionOverride) && ev.appId) {
    getWindowsBannerSuppressor()
      .ensureAppSuppressed(ev.appId)
      .then((r) => {
        if (r && !r.alreadySuppressed && !r.skipped) {
          broadcastWindowsBannerStatus();
        }
      })
      .catch(() => {});
  }
  const isEmail = /gmail|outlook|mail|posta/i.test(`${ev.app || ''} ${ev.appId || ''} ${ev.title || ''}`);
  const isExplicitGmail = /gmail/i.test(`${ev.app || ''} ${ev.appId || ''}`);
  if (isEmail && localGoogleState.connected) {
    localGoogleState.mailCounts.primary = (localGoogleState.mailCounts.primary || 0) + 1;
    localGoogleState.mailCounts.unreadTotal = (localGoogleState.mailCounts.unreadTotal || 0) + 1;
    localGoogleState.latestMails = [
      {
        id: 'm_' + Date.now(),
        from: ev.title || 'Google Mail',
        subject: ev.body || 'Yeni e-posta alındı',
        time: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
      },
      ...(localGoogleState.latestMails || []),
    ].slice(0, 10);
    mainWindow.webContents.send('google-data-update', localGoogleState);
  }
  if (!isGameOptHudAllowed()) return;
  if (gameModeActive) showWindowForGameModeOverlay();
  if (ev.id && (toastMeta.launch || toastMeta.protocolUrl || toastMeta.localFilePath)) {
    rememberNotificationPayload(ev.id, toastMeta);
  } else if (ev.id && ev.appId) {
    const retryId = String(ev.id);
    const retryAppId = String(ev.appId);
    const retryTitle = String(ev.title || '');
    const retryBody = String(ev.body || '');
    const retryApp = String(ev.app || '');
    const runLateLookup = (delayMs, nextDelayMs = 0) => {
      setTimeout(() => {
        try {
          const lateMeta = lookupWindowsToastLaunchPayload({
            id: retryId,
            appId: retryAppId,
            title: retryTitle,
            body: retryBody,
          });
          if (lateMeta.launch || lateMeta.protocolUrl || lateMeta.localFilePath) {
            rememberNotificationPayload(retryId, lateMeta);
            if (lateMeta.matchedByExactId) {
              getNotificationDedupeGuard().rememberLateMetadata({
                id: retryId,
                app: retryApp,
                appId: retryAppId,
                toastLaunch: lateMeta.launch || '',
              });
            }
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('windows-notification-meta-update', {
                id: retryId,
                targetUrl: lateMeta.protocolUrl || '',
                toastLaunch: lateMeta.launch || '',
                toastActivationType: lateMeta.activationType || '',
              });
            }
          } else if (nextDelayMs > 0) {
            runLateLookup(nextDelayMs, 0);
          }
        } catch {}
      }, delayMs);
    };
    runLateLookup(350, 850);
  }
  mainWindow.webContents.send('windows-notification', {
    id: ev.id,
    app: isExplicitGmail ? 'Gmail' : ev.app || 'Windows',
    appId: ev.appId || '',
    logo: ev.logo || '',
    sender: ev.sender || '',
    profileImage: ev.profileImage || ev.avatar || '',
    notificationKind: ev.notificationKind || '',
    callKind: ev.callKind || '',
    targetUrl: ev.targetUrl || toastMeta.protocolUrl || '',
    toastLaunch: toastMeta.launch || '',
    toastActivationType: toastMeta.activationType || '',
    title: ev.title || ev.app || 'Notification',
    body: ev.body || '',
  });
}

function dispatchIncomingSystemNotification(ev) {
  const guard = getNotificationDedupeGuard();
  const quickCheck = guard.isObviouslyStaleOrDuplicateId({
    id: ev.id,
    app: ev.app || '',
    appId: ev.appId || '',
    createdAt: Number(ev.createdAt) || 0,
  });
  if (quickCheck.blocked) {
    guard.evaluate({
      id: ev.id,
      app: ev.app || '',
      appId: ev.appId || '',
      title: ev.title || '',
      body: ev.body || '',
      createdAt: Number(ev.createdAt) || 0,
      notificationKind: ev.notificationKind || '',
    });
    return;
  }

  const toastMeta = lookupWindowsToastLaunchPayload({
    id: ev.id,
    appId: ev.appId || '',
    title: ev.title || '',
    body: ev.body || '',
  });

  if (isWhatsAppNotification(ev) && !toastMeta.matchedByExactId && ev.id) {
    setTimeout(() => {
      let effectiveMeta = toastMeta;
      try {
        const retryMeta = lookupWindowsToastLaunchPayload({
          id: ev.id,
          appId: ev.appId || '',
          title: ev.title || '',
          body: ev.body || '',
          exactIdOnly: true,
        });
        if (retryMeta.matchedByExactId) {
          effectiveMeta = retryMeta;
        }
      } catch {}
      finalizeSystemNotification(ev, effectiveMeta);
    }, 180);
    return;
  }

  finalizeSystemNotification(ev, toastMeta);
}

function startSystemWatcher(options = {}) {
  if (isAppQuitting) return;
  if (systemWatcherRestartTimer) {
    clearTimeout(systemWatcherRestartTimer);
    systemWatcherRestartTimer = null;
  }
  if (systemWatcherProc && !systemWatcherProc.killed && systemWatcherProc.exitCode === null) {
    return;
  }
  try {
    const overlayHwndStr = getMainWindowHwndString();
    const launch = resolveSystemWatcherCommand({
      resolveScriptPath,
      electronPid: process.pid,
      overlayHwnd: overlayHwndStr,
      preferPowerShell: Boolean(options.preferPowerShell),
    });
    const proc = spawn(
      launch.command,
      launch.args,
      { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }
    );
    let fellBackToPs = false;
    systemWatcherProc = proc;
    systemWatcherUnified = Boolean(launch.unified);
    if (systemWatcherUnified) {
      setTimeout(() => {
        try { syncPeekWatcherState(); } catch {}
        try { syncWindowsOsdSuppressorBackground(); } catch {}
      }, 150);
    }
    try { proc.stdin?.on?.('error', ignoreBrokenPipeError); } catch {}
    try { proc.stdout?.on?.('error', ignoreBrokenPipeError); } catch {}
    let buffer = '';
    const watcherStartedAt = Date.now();
    proc.stdout.on('data', (chunk) => {
      systemWatcherRestartAttempts = 0;
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('{')) continue;
        try {
          const ev = JSON.parse(trimmed);
          if (ev.event === 'peek-text') {
            peekWatcher?.handleWatcherLine?.(trimmed);
            continue;
          }
          if (ev.event === 'notif-cmd-result') {
            const seqNum = Number(ev.seq);
            const pending = pendingNotifCommands.get(seqNum);
            if (pending) {
              clearTimeout(pending.timer);
              pendingNotifCommands.delete(seqNum);
              pending.resolve(ev);
            }
            continue;
          }
          if (ev.event === 'osd-action' && typeof ev.action === 'string') {
            unifiedOsdState.interceptedCount += 1;
            handleInterceptedOsdKeyAction(ev.action);
            continue;
          }
          if (ev.event === 'osd-status') {
            unifiedOsdState.active = Boolean(ev.active);
            if (settingsWindow && !settingsWindow.isDestroyed()) {
              try { settingsWindow.webContents.send('windows-osd-status-update', { ...unifiedOsdState }); } catch {}
            }
            continue;
          }
          if (ev.event === 'game-mode') {
            rawGameDetected = Boolean(ev.active);
            syncGameModeState();
            continue;
          }
          if (ev.event === 'app-context') {
            if (mainWindow && !mainWindow.isDestroyed()) {
              if (!gameModeActive) {
                islandTopmostGuard.scheduleReassert([0], { forceReassert: false });
              }
              mainWindow.webContents.send('app-context', {
                app: ev.app || '',
                category: ev.category || 'desktop',
              });
            }
            continue;
          }
          if (ev.event === 'mic-mute') {
            const isMuted = Boolean(ev.muted);
            lastSystemMicMuted = isMuted;
            try {
              getBedoService().setSystemMicMuted(isMuted);
            } catch {}
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('system-hud', {
                type: 'mic-mute',
                muted: isMuted,
                isInit: true,
              });
            }
            continue;
          }
          if (ev.event === 'ghelper-notification') {
            const parsed = resolveGHelperToast(ev.title);
            if (parsed?.category === 'fnlock') {
              continue;
            }
            if (parsed?.category === 'aura' && ghelperBridgeClient?.shouldSuppressAuraToast()) {
              continue;
            }
            if (parsed?.category === 'mic' && ghelperBridgeClient?.hasRecentMicToast()) {
              continue;
            }
            if (mainWindow && !mainWindow.isDestroyed() && isGameOptHudAllowed()) {
              if (gameModeActive) showWindowForGameModeOverlay();
              mainWindow.webContents.send('system-hud', {
                type: 'ghelper',
                value: 0,
                ghelper: {
                  ...(parsed || {}),
                  raw: ev.title,
                  label: parsed?.label || 'G-Helper',
                  icon: parsed?.icon || 'ghelper',
                  valueText: parsed?.valueText || ev.title,
                  category: parsed?.category || 'generic',
                },
                isInit: false,
              });
            }
            continue;
          }
          if (!mainWindow || mainWindow.isDestroyed()) continue;
          // Suppress any volume HUD popup during startup grace period (first 4.5 seconds)
          const isStartupGrace = Date.now() - watcherStartedAt < 4500;
          if (ev.event === 'init-audio') {
            const rawVol = typeof ev.volume === 'number' ? ev.volume : ev.value;
            const vol = Math.max(0, Math.min(100, Math.round(Number(rawVol) || 0)));
            const muted = Boolean(ev.muted);
            lastSystemAudioState = { value: vol, muted, initialized: true };
            mainWindow.webContents.send('system-hud', {
              type: 'init-audio',
              value: vol,
              muted,
              isInit: true,
            });
          } else if (ev.event === 'volume') {
            const vol = Math.max(0, Math.min(100, Math.round(Number(ev.value) || 0)));
            const muted = Boolean(ev.muted);
            lastSystemAudioState = { value: vol, muted, initialized: true };
            if (!isStartupGrace && isGameOptHudAllowed()) {
              ensureWindowVisibleForHud();
              mainWindow.webContents.send('system-hud', {
                type: 'volume',
                value: vol,
                muted,
                isInit: false,
              });
            } else {
              mainWindow.webContents.send('system-hud', {
                type: 'init-audio',
                value: vol,
                muted,
                isInit: true,
              });
            }
          } else if (ev.event === 'brightness') {
            if (!isStartupGrace && isGameOptHudAllowed()) {
              ensureWindowVisibleForHud();
              mainWindow.webContents.send('system-hud', {
                type: 'brightness',
                value: ev.value,
                isInit: false,
              });
            }
          } else if (ev.event === 'media-state') {
            const seqNum = Number(ev.seq);
            const pending = pendingFastMediaCommands.get(seqNum);
            if (pending) {
              clearTimeout(pending.timer);
              pendingFastMediaCommands.delete(seqNum);
            }
            const evAction = String(ev.action || pending?.action || 'status').trim().toLowerCase();
            if (evAction === 'status') {
              isPollingMedia = false;
              if (pendingMediaRepoll) {
                pendingMediaRepoll = false;
                scheduleNextMediaPoll(20);
              }
            }
            const startedAt = pending?.startedAt || 0;
            const isFreshStatus =
              evAction === 'status' &&
              seqNum > mediaControlSeq &&
              (!startedAt || (lastMediaControlAt <= startedAt && lastMediaAppliedAt <= startedAt));
            const isFreshCommand =
              evAction !== 'status' && (!seqNum || seqNum >= mediaControlSeq);

            // Ignore outdated out-of-order responses if a newer control command was already issued
            if (isFreshCommand || isFreshStatus) {
              applyMediaSnapshot(ev, evAction)
                .then(({ state, titleChanged, suppressed, repollDelayMs, shouldForceThumbRepoll }) => {
                  const followup = shouldContinueSkipFollowupPoll({
                    nowMs: Date.now(),
                    lastSkipAt: lastMediaSkipAt,
                    trackChangedSinceSkip,
                    restartedSameTrack: restartedSameTrackSinceSkip,
                    hasValidThumbnail: Boolean(state && state.thumbnail),
                    staleSmtcSuspected,
                  });
                  if (suppressed && repollDelayMs > 0) {
                    scheduleNextMediaPoll(repollDelayMs);
                  } else if (followup.repoll) {
                    forceThumbRefreshNextPoll = followup.forceThumbRefresh;
                    scheduleNextMediaPoll(followup.delayMs);
                  } else if (needsVerifyThumbRepoll) {
                    needsVerifyThumbRepoll = false;
                    forceThumbRefreshNextPoll = true;
                    scheduleNextMediaPoll(550);
                  } else if (shouldForceThumbRepoll) {
                    forceThumbRefreshNextPoll = true;
                    scheduleNextMediaPoll(300);
                  } else if (titleChanged || evAction === 'next' || evAction === 'prev') {
                    if (!state || !state.thumbnail) {
                      forceThumbRefreshNextPoll = true;
                      scheduleNextMediaPoll(220);
                    } else {
                      scheduleNextMediaPoll();
                    }
                  } else {
                    scheduleNextMediaPoll();
                  }
                  if (pending) pending.resolve(state);
                })
                .catch(() => {
                  if (pending) pending.resolve(lastMediaState);
                });
            } else if (pending) {
              pending.resolve(lastMediaState);
            }
          } else if (ev.event === 'media-timeline') {
            const nowTimelineMs = Date.now();
            const skipInFlight =
              (lastMediaControlAction === 'next' || lastMediaControlAction === 'prev') &&
              !trackChangedSinceSkip &&
              !restartedSameTrackSinceSkip &&
              lastMediaSkipAt > 0 &&
              nowTimelineMs - lastMediaSkipAt < 1800;
            if (ev.sourceApp && lastMediaSourceApp && ev.sourceApp !== lastMediaSourceApp) {
              // Ignore timeline jitter from a background media session
            } else if (
              !skipInFlight &&
              nowTimelineMs - lastMediaControlAt > 450 &&
              lastMediaState &&
              lastMediaState.hasSession
            ) {
              lastMediaState = {
                ...lastMediaState,
                optimistic: false,
                position: Number(ev.position) || 0,
                positionUpdatedAt: Number(ev.positionUpdatedAt) || nowTimelineMs,
                ...(Number(ev.duration) > 0 ? { duration: Number(ev.duration) } : {}),
              };
              broadcastMediaState();
            }
          } else if (ev.event === 'media-changed') {
            if (
              !hasPendingUserMediaCommand() &&
              (Date.now() - lastMediaControlAt > 450 ||
                lastMediaControlAction === 'next' ||
                lastMediaControlAction === 'prev')
            ) {
              scheduleNextMediaPoll(35);
            }
          } else if (ev.event === 'notification') {
            dispatchIncomingSystemNotification(ev);
          }
        } catch {}
      }
    });
    proc.on('error', () => {
      if (systemWatcherProc === proc) {
        systemWatcherProc = null;
        systemWatcherUnified = false;
      }
      if (!fellBackToPs && launch.mode === 'native') {
        fellBackToPs = true;
        startSystemWatcher({ preferPowerShell: true });
        return;
      }
      scheduleSystemWatcherRestart();
    });
    proc.on('exit', () => {
      if (systemWatcherProc === proc) {
        systemWatcherProc = null;
        systemWatcherUnified = false;
      }
      scheduleSystemWatcherRestart();
    });
  } catch {
    scheduleSystemWatcherRestart();
  }
}

app.on('will-quit', () => {
  isAppQuitting = true;
  try { distAutoReloader?.stop?.(); } catch {}
  islandTopmostGuard.dispose();
  try { windowsOsdSuppressor?.stop?.(); } catch {}
  try { notificationDedupeGuard?.flush?.(); } catch {}
  if (systemWatcherRestartTimer) {
    clearTimeout(systemWatcherRestartTimer);
    systemWatcherRestartTimer = null;
  }
  if (gameModeHideTimer) {
    clearTimeout(gameModeHideTimer);
    gameModeHideTimer = null;
  }
  stopBackgroundPolling();
  memoryHygiene.dispose();
  perfMonitor.stop();
  stopLocalAgentServers();
  if (dropShareServerInstance) {
    try { dropShareServerInstance.stop(); } catch {}
  }
  if (ghelperBridgeClient) {
    try { ghelperBridgeClient.stop(); } catch {}
    ghelperBridgeClient = null;
  }
  if (systemWatcherProc) {
    try {
      systemWatcherProc.kill();
    } catch {}
  }
  if (bedoService) {
    try { bedoService.stop(); } catch {}
  }
  // [Bedo Operator]
  if (operatorBridge) {
    try { operatorBridge.stop(); } catch {}
  }
  // [/Bedo Operator]
  warmSpeechWorker.stop();
  if (peekWatcher) {
    try { peekWatcher.stop(); } catch {}
  }
  if (gmailPollTimer) clearInterval(gmailPollTimer);
});

function ensureDesktopShortcutOnce() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  if (userSettings.desktopShortcutCreated) return;
  try {
    const desktopDir = app.getPath('desktop');
    const shortcutPath = path.join(desktopDir, 'Bedo.lnk');
    if (!fs.existsSync(shortcutPath)) {
      const created = shell.writeShortcutLink(shortcutPath, 'create', {
        target: process.execPath,
        cwd: path.dirname(process.execPath),
        icon: process.execPath,
        iconIndex: 0,
        description: 'Bedo — Dynamic Island & AI Assistant',
        appUserModelId: 'com.bedo.assistant',
      });
      if (!created) return;
    }
    saveSettingsToDisk({ desktopShortcutCreated: true });
  } catch (err) {
    console.warn('[Shortcut] Desktop shortcut creation skipped:', err?.message || err);
  }
}

let autoUpdaterInstance = null;
let latestUpdateStatus = { state: 'idle', version: app.getVersion() };

function broadcastUpdateStatus(next) {
  latestUpdateStatus = { ...latestUpdateStatus, ...next };
  if (mainWindow && !mainWindow.isDestroyed()) {
    try { mainWindow.webContents.send('update-status', latestUpdateStatus); } catch {}
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    try { settingsWindow.webContents.send('update-status', latestUpdateStatus); } catch {}
  }
}

function setupAutoUpdater() {
  ipcMain.handle('app:get-version', () => app.getVersion());
  ipcMain.handle('app:check-for-updates', async () => {
    if (!app.isPackaged || !autoUpdaterInstance) {
      return { ok: false, status: latestUpdateStatus };
    }
    try {
      await autoUpdaterInstance.checkForUpdates();
      return { ok: true, status: latestUpdateStatus };
    } catch (err) {
      return { ok: false, error: err?.message || String(err), status: latestUpdateStatus };
    }
  });
  ipcMain.handle('app:install-update', () => {
    if (!app.isPackaged || !autoUpdaterInstance) return { ok: false };
    try {
      autoUpdaterInstance.quitAndInstall(true, true);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  if (!app.isPackaged) return;
  try {
    const { autoUpdater } = require('electron-updater');
    autoUpdaterInstance = autoUpdater;
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowPrerelease = false;

    autoUpdater.on('checking-for-update', () => {
      broadcastUpdateStatus({ state: 'checking' });
    });
    autoUpdater.on('update-available', (info) => {
      broadcastUpdateStatus({ state: 'available', version: info?.version || '' });
    });
    autoUpdater.on('update-not-available', () => {
      broadcastUpdateStatus({ state: 'up-to-date', version: app.getVersion() });
    });
    autoUpdater.on('download-progress', (p) => {
      broadcastUpdateStatus({ state: 'downloading', percent: Math.round(p?.percent || 0) });
    });
    autoUpdater.on('update-downloaded', (info) => {
      broadcastUpdateStatus({ state: 'downloaded', version: info?.version || '' });
    });
    autoUpdater.on('error', (err) => {
      broadcastUpdateStatus({ state: 'error', message: err?.message || 'Update error' });
    });

    // Silent background check 12s after startup, then every 4 hours
    setTimeout(() => {
      autoUpdater.checkForUpdates().catch(() => {});
    }, 12000);
    setInterval(() => {
      autoUpdater.checkForUpdates().catch(() => {});
    }, 4 * 60 * 60 * 1000);
  } catch (err) {
    console.warn('[AutoUpdater] Init skipped:', err?.message || err);
  }
}

app.whenReady().then(() => {
  try {
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
      callback(permission === 'media');
    });
    session.defaultSession.setPermissionCheckHandler((_wc, permission) => {
      return permission === 'media' || permission === 'microphone' || permission === 'audioCapture';
    });
  } catch {}
  loadSettingsFromDisk();
  try {
    const readyPy = getAvailablePythonExe(app.getPath('userData'));
    if (readyPy) process.env.BEDO_BOOTSTRAP_PYTHON = readyPy;
  } catch {}

  // Phase 0 (t=0ms): Critical path only — paint the Dynamic Island immediately with zero main-thread stutter.
  createWindow();
  createTray();
  ipcMain.handle('get-python-bootstrap-status', () => getPythonBootstrapStatus());
  startCursorHoverWatcher();
  seedNotificationDedupeBaseline(5000);

  if (!userSettings.onboardingCompleted) {
    setTimeout(() => {
      try { openOrFocusSettingsWindow('home'); } catch {}
    }, 650);
  }

  // Phase 1 (t=350ms): Core watchers after first frame has painted cleanly.
  setTimeout(() => {
    startSystemWatcher();
    try {
      if (userSettings.suppressWindowsOsd) {
        syncWindowsOsdSuppressorBackground();
      }
    } catch {}
    // [Bedo Operator]
    getOperatorBridge();
    // [/Bedo Operator]
  }, 350);

  // Phase 2 (t=1200ms): Secondary bridges & integrations after startup eye animation settles.
  setTimeout(() => {
    try { loadSavedGoogleSession(); } catch {}
    try {
      const agentStatus = getAgentIntegrationStatus();
      if (agentStatus.codexConnected || agentStatus.antigravityConnected || agentStatus.claudeConnected) {
        startLocalAgentServers();
      }
    } catch {}
    try {
      const initialBannerStatus = getWindowsBannerSuppressor().getStatusSync();
      if (userSettings.suppressWindowsBanners || initialBannerStatus.active) {
        syncWindowsBannerSuppressorBackground();
      }
    } catch {}
    // Start elevated GHelper bridge pipe listener only if G-Helper is installed on this PC
    if (isGHelperInstalled()) try {
      ghelperBridgeClient = new GHelperBridgeClient({
        onToast: (toast) => {
          if (!mainWindow || mainWindow.isDestroyed() || !isGameOptHudAllowed()) return;
          if (gameModeActive) showWindowForGameModeOverlay();
          mainWindow.webContents.send('system-hud', {
            type: 'ghelper',
            value: 0,
            ghelper: toast,
            isInit: false,
          });
        },
        onStatus: (status) => {
          if (!mainWindow || mainWindow.isDestroyed()) return;
          mainWindow.webContents.send('ghelper-status-update', status);
        },
      });
      ghelperBridgeClient.start();
      powerMonitor.on('on-battery', () => {
        ghelperBridgeClient?.notifyPowerChange();
      });
      powerMonitor.on('on-ac', () => {
        ghelperBridgeClient?.notifyPowerChange();
      });
    } catch (err) {
      console.warn('[Main] GHelper pipe bridge setup error:', err.message);
    }
  }, 1200);

  // Phase 3 (t=12000ms): Sync registry/shortcut/updater housekeeping well after launch,
  // and skip synchronous reg.exe if the user is actively hovering/expanding the island.
  const runDeferredHousekeeping = () => {
    if (isHoveringNotch || currentModeKey === 'expanded') {
      setTimeout(runDeferredHousekeeping, 4000);
      return;
    }
    syncWindowsUserGpuPreference({
      execPath: process.execPath,
      gpuPreference: userSettings.gpuPreference,
    }).catch(() => {});
    try { applyStartWithWindows(userSettings.startWithWindows !== false); } catch {}
    try { ensureDesktopShortcutOnce(); } catch {}
    try { setupAutoUpdater(); } catch {}
  };
  setTimeout(runDeferredHousekeeping, 12000);

  // Phase 4 (t=4500ms): Background Python runtime bootstrap & voice service.
  setTimeout(() => {
    ensurePythonRuntimeBackground(app.getPath('userData'), (status) => {
      if (settingsWindow && !settingsWindow.isDestroyed()) {
        settingsWindow.webContents.send('python-bootstrap-status', status);
      }
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('python-bootstrap-status', status);
      }
      if (
        status?.state === 'ready' &&
        userSettings.bedoAutoStart !== false &&
        userSettings.bedoEnableWake !== false &&
        hasConfiguredGeminiKey()
      ) {
        try {
          const svc = getBedoService();
          if (!svc.getStatus().running) {
            svc.start(buildDefaultBedoStartOptions({ startPaused: true }));
          }
        } catch {}
      }
    }).catch(() => {});
  }, 4500);

  // Automatically ensure the elevated G-Helper bridge background task is running on startup
  let ghelperTaskKnownMissing = false;
  let lastGHelperMissingCheckAt = 0;
  setTimeout(async () => {
    try {
      const taskStatus = await checkGHelperTaskStatus();
      ghelperTaskKnownMissing = !taskStatus.installed;
      lastGHelperMissingCheckAt = Date.now();
      if (taskStatus.installed && !taskStatus.running) {
        console.log('[Main] Auto-starting G-Helper bridge task...');
        await startGHelperTask();
      }
    } catch (err) {
      console.warn('[Main] G-Helper bridge task auto-start error:', err.message);
    }
  }, 2000);

  // Pause background polling on system suspend or screen lock to save power/CPU
  const handlePowerPause = () => {
    // [Bedo Operator]
    try { operatorBridge?.abortOnPowerPause?.(); } catch {}
    // [/Bedo Operator]
    if (isSystemLockedOrSuspended) return;
    isSystemLockedOrSuspended = true;
    islandTopmostGuard.stop();
    syncPeekWatcherState();
    stopBackgroundPolling();
    memoryHygiene.notifyPowerPause();
  };
  const handlePowerResume = () => {
    if (!isSystemLockedOrSuspended) return;
    isSystemLockedOrSuspended = false;
    syncPeekWatcherState();
    if (!gameModeActive) {
      startBackgroundPolling();
      islandTopmostGuard.start();
      islandTopmostGuard.scheduleReassert([0, 250], { forceReassert: true, revealIfHidden: true });
    }
    seedNotificationDedupeBaseline(15000);
    if (!systemWatcherProc || systemWatcherProc.killed || systemWatcherProc.exitCode !== null) {
      startSystemWatcher();
    } else if (systemWatcherProc.stdin && !systemWatcherProc.stdin.destroyed) {
      try { systemWatcherProc.stdin.write('refresh-watchers\n'); } catch {}
    }
  };
  powerMonitor.on('suspend', handlePowerPause);
  powerMonitor.on('lock-screen', handlePowerPause);
  powerMonitor.on('resume', handlePowerResume);
  powerMonitor.on('unlock-screen', handlePowerResume);

  // Periodic bridge health check (every 3 min); avoid trimming working set during active use to prevent page-fault stutters
  setInterval(async () => {
    if (isSystemLockedOrSuspended || gameModeActive) return;
    if (ghelperBridgeClient?.connected) return;
    // Avoid spawning schtasks.exe repeatedly if the task is not installed (re-check every 10 min).
    if (ghelperTaskKnownMissing && Date.now() - lastGHelperMissingCheckAt < 600000) return;
    try {
      const taskStatus = await checkGHelperTaskStatus();
      ghelperTaskKnownMissing = !taskStatus.installed;
      lastGHelperMissingCheckAt = Date.now();
      if (taskStatus.installed && !taskStatus.running) {
        console.log('[Main] Background check: G-Helper bridge task stopped, restarting...');
        await startGHelperTask();
      }
    } catch {}
  }, 180000);

  registerGlobalShortcuts();
  startGoogleMailAndAgendaWatcher();
  startBackgroundPolling();
  getPeekFxService();
  peekWatcher = createPeekWatcher({
    electronPid: process.pid,
    resolveScriptPath: (name) => resolveScriptPath(name),
    enabled: userSettings.contextualPeekEnabled !== false,
    blocked: Boolean(gameModeActive || isSystemLockedOrSuspended || isIslandManuallyHidden),
    onTrigger: (payload) => {
      if (gameModeActive || isSystemLockedOrSuspended || isIslandManuallyHidden) return;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('peek-trigger', payload);
      }
    },
    onError: (err) => {
      console.warn('[PeekWatcher]', err?.message || err);
    },
  });
  syncPeekWatcherState();
});

function scheduleTrimWorkingSetAndGC() {
  if (trimGcTimer) {
    clearTimeout(trimGcTimer);
    trimGcTimer = null;
  }
}

ipcMain.on('set-ignore-mouse-events', (_event, ignore) => {
  updateWindowMouseIgnore(Boolean(ignore));
});

ipcMain.on('set-expanded', (_event, expanded) => {
  const isExp = Boolean(expanded);
  animateWindowShapeToMode(isExp);
  if (isExp && Date.now() - lastMediaPollAt > 5000) {
    scheduleNextMediaPoll(400);
  }
});

ipcMain.on('set-island-mode', (_event, mode, customWidth, customHeight, hasDroplet) => {
  animateWindowShapeToMode(mode, customWidth, customHeight, hasDroplet);
  if ((mode === 'expanded' || mode === 'music-bar') && Date.now() - lastMediaPollAt > 5000) {
    scheduleNextMediaPoll(400);
  }
});

ipcMain.handle('get-ghelper-bridge-status', async () => {
  const installed = isGHelperInstalled();
  if (!installed) {
    return { installed: false, running: false, ghelperInstalled: false };
  }
  const status = await checkGHelperTaskStatus();
  return { ...status, ghelperInstalled: true };
});

ipcMain.handle('get-windows-banner-status', async () => {
  return getWindowsBannerSuppressor().getStatus();
});

ipcMain.handle('get-windows-osd-status', async () => {
  if (isUnifiedHelperRunning()) return { ...unifiedOsdState };
  return getWindowsOsdSuppressor().getStatus();
});

ipcMain.handle('set-windows-osd-suppression', async (_event, enabled) => {
  const wantEnabled = Boolean(enabled);
  saveSettingsToDisk({ suppressWindowsOsd: wantEnabled }, { skipBannerSync: true });
  const res = await syncWindowsOsdSuppressorBackground();
  const status = getWindowsOsdSuppressor().getStatusSync();
  return { ...status, ok: res?.ok !== false, error: status.error || res?.error || '' };
});

ipcMain.handle('set-windows-banner-suppression', async (_event, enabled, opts) => {
  const wantEnabled = Boolean(enabled);
  if (opts?.transient) {
    modeBannerSuppressionOverride = wantEnabled;
    const res = await syncWindowsBannerSuppressorBackground();
    const status = getWindowsBannerSuppressor().getStatusSync();
    return { ...status, ok: res?.ok !== false, error: res?.error || '' };
  }
  const patch = wantEnabled
    ? { suppressWindowsBanners: true, windowsNotifications: true }
    : { suppressWindowsBanners: false };
  saveSettingsToDisk(patch, { skipBannerSync: true });
  const res = await syncWindowsBannerSuppressorBackground();
  const status = getWindowsBannerSuppressor().getStatusSync();
  return { ...status, ok: res?.ok !== false, error: res?.error || '' };
});

ipcMain.handle('open-windows-notification-settings', async () => {
  if (process.platform === 'win32') {
    await shell.openExternal('ms-settings:notifications');
  }
  return true;
});

ipcMain.handle('get-ghelper-status', () => {
  const status = ghelperBridgeClient?.getGHelperStatus() || readGHelperStatus();
  return { ...status, ghelperInstalled: isGHelperInstalled() };
});

ipcMain.handle('install-ghelper-bridge', async () => {
  const res = await installGHelperTask();
  if (res.ok && ghelperBridgeClient) {
    startGHelperTask();
  }
  return res;
});

ipcMain.handle('start-ghelper-bridge', async () => {
  return await startGHelperTask();
});

ipcMain.handle('test-ghelper-hud', (_event, sampleText = 'Zone Test') => {
  const parsed = resolveGHelperToast(sampleText);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('system-hud', {
      type: 'ghelper',
      value: 0,
      ghelper: parsed,
      isInit: false,
    });
  }
  return { ok: true, parsed };
});

ipcMain.handle('is-game-mode-active', () => gameModeActive);

ipcMain.handle('open-settings-window', (_event, tabId) => {
  openOrFocusSettingsWindow(tabId || 'home');
  return true;
});

ipcMain.on('settings-window-control', (_event, action) => {
  if (!settingsWindow || settingsWindow.isDestroyed()) return;
  if (action === 'minimize') {
    settingsWindow.setSkipTaskbar(false);
    settingsWindow.minimize();
  } else if (action === 'maximize') {
    if (settingsWindow.isMaximized()) settingsWindow.unmaximize();
    else settingsWindow.maximize();
  } else if (action === 'close') {
    settingsWindow.close();
  }
});

ipcMain.handle('get-settings', async () => {
  return userSettings;
});

ipcMain.handle('save-settings', async (_event, nextSettings) => {
  return saveSettingsToDisk(nextSettings);
});

ipcMain.handle('pick-program-file', async () => {
  try {
    const res = await dialog.showOpenDialog(settingsWindow || mainWindow, {
      title: 'Choose a program',
      properties: ['openFile'],
      filters: [
        { name: 'Programs & Shortcuts', extensions: ['exe', 'lnk', 'bat', 'cmd'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    if (!res.canceled && res.filePaths && res.filePaths.length > 0) {
      return res.filePaths[0];
    }
  } catch {}
  return null;
});

ipcMain.on('trigger-island-emotion', (_event, emotion) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('island-emotion', emotion);
  }
});

ipcMain.on('trigger-test-notification', (_event, notif) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    let resolvedApp = notif?.app || 'Bedo';
    if (!notif?.app && typeof notif?.title === 'string') {
      const lower = notif.title.toLowerCase();
      if (lower.includes('whatsapp')) resolvedApp = 'WhatsApp';
      else if (lower.includes('discord')) resolvedApp = 'Discord';
      else if (lower.includes('spotify')) resolvedApp = 'Spotify';
      else if (lower.includes('claude')) resolvedApp = 'Claude';
      else if (lower.includes('chatgpt')) resolvedApp = 'ChatGPT';
      else if (lower.includes('chrome')) resolvedApp = 'Chrome';
      else if (lower.includes('telegram')) resolvedApp = 'Telegram';
    }
    mainWindow.webContents.send('windows-notification', {
      id: 'notif_' + Date.now(),
      app: resolvedApp,
      title: notif?.title || 'Bedo Bildirim',
      body: notif?.subtitle || notif?.body || trMain(userSettings.language, 'testNotifDefaultBody'),
      accentHex: notif?.accentHex,
      logo: notif?.logo || notif?.appLogoUri || '',
      appLogoUri: notif?.appLogoUri,
    });
  }
});

ipcMain.handle('get-ai-history', async () => {
  return loadLocalAiHistory();
});

ipcMain.handle('get-agent-integration-status', async () => getAgentIntegrationStatus());

ipcMain.handle('connect-agent-integrations', async () => {
  try {
    const status = await connectAgentIntegrations();
    startLocalAgentServers();
    return { ok: true, status };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

ipcMain.handle('test-agent-integration', async (_event, agent = 'Codex') => {
  const payload = JSON.stringify({ agent, type: 'done', title: trMain(userSettings.language, 'agentTestTitle', { agent }), event: 'test' });
  return new Promise((resolve) => {
    const request = http.request({ hostname: '127.0.0.1', port: 4242, path: '/api/agent', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }, timeout: 2500 }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => resolve({ ok: response.statusCode === 200, statusCode: response.statusCode, body }));
    });
    request.on('timeout', () => request.destroy(new Error('Agent server timeout')));
    request.on('error', (error) => resolve({ ok: false, error: error.message }));
    request.end(payload);
  });
});

ipcMain.handle('media-control', async (_event, action, value) => {
  return await sendFastMediaControl(action, value);
});

function getGHelperCandidatePaths() {
  return [
    path.join(os.homedir(), 'OneDrive', 'Masaüstü', 'GHelper.exe'),
    path.join(os.homedir(), 'Desktop', 'GHelper.exe'),
    path.join(os.homedir(), 'OneDrive', 'Desktop', 'GHelper.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'GHelper', 'GHelper.exe'),
    'C:\\Program Files\\GHelper\\GHelper.exe',
  ];
}

function isGHelperInstalled() {
  const exeExists = getGHelperCandidatePaths().some((p) => p && fs.existsSync(p));
  if (exeExists) return true;
  const cfgPath = path.join(process.env.APPDATA || '', 'GHelper', 'config.json');
  return Boolean(cfgPath && fs.existsSync(cfgPath));
}

async function openGHelper() {
  const candidatePaths = getGHelperCandidatePaths();

  const targetPath = candidatePaths.find((p) => p && fs.existsSync(p));
  if (!targetPath) {
    return { ok: false, error: 'GHelper.exe not found' };
  }

  try {
    const err = await shell.openPath(targetPath);
    if (!err) {
      return { ok: true, path: targetPath, method: 'openPath' };
    }
  } catch (e) {}

  // Fallback if shell.openPath encounters any issues
  try {
    execFile('cmd.exe', ['/c', 'start', '""', targetPath], { windowsHide: true }, () => {});
  } catch (e) {}

  return { ok: true, path: targetPath };
}

ipcMain.handle('open-ghelper', async () => {
  return openGHelper();
});

ipcMain.handle('launch-music-service', async (_event, service) => {
  const appData = process.env.APPDATA || '';
  const localAppData = process.env.LOCALAPPDATA || '';

  if (service === 'spotify') {
    const candidatePaths = [
      path.join(appData, 'Spotify', 'Spotify.exe'),
      path.join(localAppData, 'Microsoft', 'WindowsApps', 'Spotify.exe'),
      path.join(localAppData, 'Spotify', 'Spotify.exe'),
      path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Spotify.lnk'),
    ];
    for (const p of candidatePaths) {
      if (p && fs.existsSync(p)) {
        try {
          const err = await shell.openPath(p);
          if (!err) return { launched: 'app', service: 'spotify' };
        } catch {}
      }
    }

    // Check if Spotify URI handler actually has a valid shell\open\command or Store package
    const hasUriHandler = await new Promise((resolve) => {
      execFile(
        'powershell.exe',
        [
          '-WindowStyle',
          'Hidden',
          '-NoProfile',
          '-Command',
          '$cmd = (Get-ItemProperty "HKCU:\\Software\\Classes\\spotify\\shell\\open\\command" -ErrorAction SilentlyContinue)."(default)"; if (-not $cmd) { $cmd = (Get-ItemProperty "HKLM:\\Software\\Classes\\spotify\\shell\\open\\command" -ErrorAction SilentlyContinue)."(default)" }; if ($cmd -or (Get-AppxPackage -Name "*Spotify*" -ErrorAction SilentlyContinue)) { Write-Output "INSTALLED" } else { Write-Output "NONE" }',
        ],
        { windowsHide: true, timeout: 2500 },
        (_err, stdout) => resolve((stdout || '').includes('INSTALLED'))
      );
    });

    if (hasUriHandler) {
      try {
        await shell.openExternal('spotify:');
        return { launched: 'app', service: 'spotify' };
      } catch {}
    }

    await shell.openExternal('https://open.spotify.com');
    return { launched: 'web', service: 'spotify' };
  }

  if (service === 'ytmusic') {
    const candidatePaths = [
      path.join(localAppData, 'Programs', 'youtube-music', 'YouTube Music.exe'),
      path.join(localAppData, 'YouTube Music', 'YouTube Music.exe'),
      path.join(localAppData, 'Programs', 'YouTube Music Desktop App', 'YouTube Music Desktop App.exe'),
      path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Chrome Apps', 'YouTube Music.lnk'),
      path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Edge Apps', 'YouTube Music.lnk'),
      path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'YouTube Music.lnk'),
    ];
    for (const p of candidatePaths) {
      if (p && fs.existsSync(p)) {
        await shell.openPath(p);
        return { launched: 'app', service: 'ytmusic' };
      }
    }
    await shell.openExternal('https://music.youtube.com');
    return { launched: 'web', service: 'ytmusic' };
  }

  return { launched: 'none' };
});

ipcMain.handle('get-media-status', async () => {
  return lastMediaState;
});

ipcMain.handle('copy-text', (_event, text) => {
  lastClipboardText = text || '';
  peekWatcher?.markSelfCopy(text || '');
  clipboard.writeText(text || '');
  return true;
});

ipcMain.handle('copy-clip', (_event, clip = {}) => {
  try {
    if (clip.kind === 'image' && typeof clip.thumb === 'string' && clip.thumb.startsWith('data:image/')) {
      const img = nativeImage.createFromDataURL(clip.thumb);
      if (img && !img.isEmpty()) {
        const size = img.getSize();
        const bmp = img.toBitmap();
        lastClipboardImageKey = `${size.width}x${size.height}:${bmp.subarray(0, 256).toString('base64')}`;
        clipboard.writeImage(img);
        return true;
      }
    }
    if (typeof clip.text === 'string' && clip.text) {
      lastClipboardText = clip.text;
      peekWatcher?.markSelfCopy(clip.text);
      clipboard.writeText(clip.text);
      return true;
    }
  } catch (error) {
    console.warn('Could not copy clip:', error.message);
  }
  return false;
});

ipcMain.handle('peek:get-fx-rates', async (_event, opts = {}) => {
  return getPeekFxService().getFxRates(opts || {});
});

ipcMain.handle('peek:suppress-copy', (_event, text) => {
  peekWatcher?.markSelfCopy(text);
  return true;
});

ipcMain.handle('clear-clips', () => {
  clipboardHistory = [];
  return true;
});

ipcMain.handle('open-note-attachment', async (_event, payload = {}) => {
  try {
    if (typeof payload.path === 'string' && payload.path && fs.existsSync(payload.path)) {
      const err = await shell.openPath(payload.path);
      return !err;
    }
    if (typeof payload.thumb === 'string' && payload.thumb.startsWith('data:image/')) {
      const match = payload.thumb.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
      if (match) {
        const ext = match[1] === 'jpeg' ? 'jpg' : match[1].replace(/[^a-z0-9]/gi, '') || 'png';
        const tmpFile = path.join(os.tmpdir(), `twocode-note-${Date.now()}.${ext}`);
        fs.writeFileSync(tmpFile, Buffer.from(match[2], 'base64'));
        const err = await shell.openPath(tmpFile);
        return !err;
      }
    }
  } catch (error) {
    console.warn('Could not open note attachment:', error.message);
  }
  return false;
});

ipcMain.handle('copy-note-attachment', (_event, payload = {}) => {
  try {
    if (payload.isImage) {
      let img = null;
      if (typeof payload.path === 'string' && payload.path && fs.existsSync(payload.path)) {
        img = nativeImage.createFromPath(payload.path);
      }
      if ((!img || img.isEmpty()) && typeof payload.thumb === 'string' && payload.thumb.startsWith('data:image/')) {
        img = nativeImage.createFromDataURL(payload.thumb);
      }
      if (img && !img.isEmpty()) {
        clipboard.writeImage(img);
        return true;
      }
    }
    const textVal = (typeof payload.path === 'string' && payload.path) || payload.name || '';
    if (textVal) {
      lastClipboardText = textVal;
      clipboard.writeText(textVal);
      return true;
    }
  } catch (error) {
    console.warn('Could not copy note attachment:', error.message);
  }
  return false;
});

const warmSpeechWorker = createWarmSpeechWorker({
  resolvePythonExe: () => getAvailablePythonExe(app.getPath('userData')) || 'python',
  onPipeError: ignoreBrokenPipeError,
});

function transcribeWithWarmPythonWorker(wavPath, lang) {
  return warmSpeechWorker.transcribe(wavPath, lang);
}

ipcMain.handle('transcribe-audio', async (_event, payload = {}) => {
  const wavBase64 = typeof payload.wavBase64 === 'string' ? payload.wavBase64 : '';
  const lang = typeof payload.lang === 'string' && payload.lang ? payload.lang : getLocale(userSettings.language);
  if (!wavBase64) return { ok: false, error: trMain(userSettings.language, 'speechEmptyAudio') };

  const geminiKey = userSettings.geminiApiKey || process.env.GEMINI_API_KEY;
  if (geminiKey) {
    for (const modelId of DEFAULT_GEMINI_AUDIO_TRANSCRIPTION_MODELS) {
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`,
          {
            method: 'POST',
            signal: AbortSignal.timeout(12000),
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': geminiKey,
            },
            body: JSON.stringify({
              contents: [{
                parts: [
                  { text: trMain(userSettings.language, 'speechGeminiPrompt') },
                  { inline_data: { mime_type: 'audio/wav', data: wavBase64 } },
                ],
              }],
            }),
          }
        );
        if (resp.ok) {
          const data = await resp.json();
          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (text) return { ok: true, text, provider: modelId };
        } else {
          const errText = await resp.text().catch(() => '');
          console.warn(`${modelId} audio transcription HTTP ${resp.status}`);
          if (isGeminiAuthError(resp.status, errText) || resp.status === 401 || resp.status === 403) {
            break;
          }
        }
      } catch (error) {
        console.warn(`${modelId} audio transcription failed, trying fallback:`, error.message);
        if (isGeminiAuthError(error)) break;
      }
    }
  }

  const tmpWav = path.join(os.tmpdir(), `twocode-voice-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.wav`);
  try {
    fs.writeFileSync(tmpWav, Buffer.from(wavBase64, 'base64'));
    const res = await transcribeWithWarmPythonWorker(tmpWav, lang);
    if (res?.ok && res.text) return { ok: true, text: res.text.trim(), provider: 'python-worker' };
    return { ok: false, error: res?.error || 'Konuşma algılanamadı.' };
  } catch {
    return { ok: false, error: 'Ses yazıya dökülemedi.' };
  } finally {
    try { if (fs.existsSync(tmpWav)) fs.unlinkSync(tmpWav); } catch {}
  }
});

ipcMain.handle('open-external', (_event, url) => {
  if (url && /^https?:\/\//i.test(url)) {
    shell.openExternal(url);
  } else if (url && /^file:\/\//i.test(url)) {
    try {
      shell.openPath(fileURLToPath(url));
    } catch {}
  } else if (url) {
    shell.openPath(url);
  }
  return true;
});

ipcMain.handle('open-app', async (_event, target = {}) => {
  try {
    const appTarget = typeof target === 'string' ? { url: target } : target;
    if (appTarget.type === 'uwp-app' && typeof appTarget.aumid === 'string' && /^[A-Za-z0-9_.!-]+$/.test(appTarget.aumid)) {
      const child = spawn('explorer.exe', [`shell:AppsFolder\\${appTarget.aumid}`], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
      return true;
    }
    const localPath = appTarget.path || appTarget.url;
    if (appTarget.type === 'native-app' || (typeof localPath === 'string' && /\.(exe|lnk|bat|cmd)$/i.test(localPath))) {
      if (typeof localPath !== 'string' || !path.isAbsolute(localPath) || !fs.existsSync(localPath)) return false;
      const error = await shell.openPath(localPath);
      return !error;
    }
    const url = appTarget.url;
    if (typeof url !== 'string') return false;
    const parsed = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    if (!['https:', 'http:'].includes(parsed.protocol)) return false;
    await shell.openExternal(parsed.toString());
    return true;
  } catch {
    return false;
  }
});

const installedAppsCache = createTtlCache({ ttlMs: CACHE_LIMITS.installedAppsTtlMs });

function collectStartMenuLinks(dir, depth = 0, out = []) {
  if (!dir || depth > 3 || !fs.existsSync(dir)) return out;
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  const ignorePattern = /(uninstall|kaldır|readme|documentation|manual|license|changelog|release notes|setup|updater|installer|website|help|yardım)/i;
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectStartMenuLinks(fullPath, depth + 1, out);
    } else if (entry.isFile() && /\.lnk$/i.test(entry.name)) {
      const displayName = entry.name.replace(/\.lnk$/i, '').trim();
      if (!displayName || ignorePattern.test(displayName)) continue;
      out.push({ name: displayName, path: fullPath });
    }
  }
  return out;
}

function getUwpStartApps() {
  return new Promise((resolve) => {
    const ps = [
      '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;',
      '$pkgMap = @{};',
      'Get-AppxPackage | ForEach-Object { if ($_.PackageFamilyName -and $_.InstallLocation) { $pkgMap[$_.PackageFamilyName] = $_.InstallLocation } };',
      'Get-StartApps | ForEach-Object {',
      '  $aid = [string]$_.AppID;',
      '  $loc = "";',
      '  if ($aid -match "^([^!]+)!") { $loc = $pkgMap[$matches[1]] };',
      '  [PSCustomObject]@{ Name = $_.Name; AppID = $aid; InstallLocation = $loc }',
      '} | ConvertTo-Json -Compress',
    ].join(' ');
    execFile(
      'powershell.exe',
      ['-WindowStyle', 'Hidden', '-NoProfile', '-NonInteractive', '-Command', ps],
      { timeout: 5500, maxBuffer: 1024 * 1024 * 4, windowsHide: true },
      (err, stdout) => {
        if (err || !stdout) return resolve([]);
        try {
          const parsed = JSON.parse(stdout.trim());
          const list = Array.isArray(parsed) ? parsed : [parsed];
          resolve(list.filter((item) => item && item.Name && item.AppID));
        } catch {
          resolve([]);
        }
      }
    );
  });
}

function resolveUwpIconDataUrl(installLocation) {
  if (!installLocation || !fs.existsSync(installLocation)) return '';
  try {
    const manifestPath = path.join(installLocation, 'AppxManifest.xml');
    if (!fs.existsSync(manifestPath)) return '';
    const xml = fs.readFileSync(manifestPath, 'utf8');
    const match =
      xml.match(/Square44x44Logo="([^"]+)"/i) ||
      xml.match(/<Logo>([^<]+)<\/Logo>/i) ||
      xml.match(/Square150x150Logo="([^"]+)"/i);
    if (!match?.[1]) return '';
    const rel = match[1].replace(/\//g, path.sep);
    const direct = path.join(installLocation, rel);
    let chosen = fs.existsSync(direct) ? direct : '';
    if (!chosen) {
      const dir = path.dirname(direct);
      const ext = path.extname(direct) || '.png';
      const base = path.basename(direct, ext);
      if (fs.existsSync(dir)) {
        const files = fs.readdirSync(dir);
        const hit =
          files.find((f) => f.startsWith(base) && /targetsize-48|scale-200|scale-150|scale-100/i.test(f) && /\.(png|ico)$/i.test(f)) ||
          files.find((f) => f.startsWith(base) && /\.(png|ico)$/i.test(f));
        if (hit) chosen = path.join(dir, hit);
      }
    }
    if (!chosen || !fs.existsSync(chosen)) return '';
    const buf = fs.readFileSync(chosen);
    if (!buf.length) return '';
    return `data:image/${chosen.toLowerCase().endsWith('.ico') ? 'x-icon' : 'png'};base64,${buf.toString('base64')}`;
  } catch {
    return '';
  }
}

async function scanInstalledApps(forceRefresh = false) {
  const cachedApps = installedAppsCache.get();
  if (cachedApps && !forceRefresh) return cachedApps;

  const startDirs = [
    process.env.APPDATA ? path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs') : '',
    process.env.ProgramData ? path.join(process.env.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs') : '',
  ].filter(Boolean);

  const byKey = new Map();
  const rawLinks = [];
  for (const d of startDirs) {
    collectStartMenuLinks(d, 0, rawLinks);
  }

  for (const lnk of rawLinks) {
    const key = lnk.name.toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, {
        id: `local-${key}`,
        name: lnk.name,
        type: 'native-app',
        path: lnk.path,
        source: 'desktop',
        iconDataUrl: '',
      });
    }
  }

  const lnkItems = Array.from(byKey.values());
  const batchSize = 15;
  for (let i = 0; i < lnkItems.length; i += batchSize) {
    const slice = lnkItems.slice(i, i + batchSize);
    await Promise.all(
      slice.map(async (item) => {
        try {
          let iconSource = item.path;
          try {
            const sc = shell.readShortcutLink(item.path);
            if (sc?.icon && fs.existsSync(sc.icon)) {
              iconSource = sc.icon;
            } else if (sc?.target && fs.existsSync(sc.target)) {
              iconSource = sc.target;
            }
          } catch {}
          const img = await app.getFileIcon(iconSource, { size: 'normal' });
          if (img && !img.isEmpty()) {
            item.iconDataUrl = img.toDataURL();
          }
        } catch {}
      })
    );
  }

  const ignoreStorePattern = /(uninstall|kaldır|help|yardım|readme|troubleshooting|command prompt|developer|powershell|sdk|settings|ayarlar)/i;
  const uwpApps = await getUwpStartApps();
  for (const uwp of uwpApps) {
    const cleanName = String(uwp.Name || '').trim();
    const aumid = String(uwp.AppID || '').trim();
    if (!cleanName || !aumid || ignoreStorePattern.test(cleanName)) continue;
    if (!/^[A-Za-z0-9_.!-]+$/.test(aumid)) continue;
    const key = cleanName.toLowerCase();
    if (!byKey.has(key) && aumid.includes('!')) {
      byKey.set(key, {
        id: `uwp-${key}`,
        name: cleanName,
        type: 'uwp-app',
        aumid,
        source: 'store',
        iconDataUrl: resolveUwpIconDataUrl(uwp.InstallLocation),
      });
    }
  }

  const sorted = Array.from(byKey.values()).sort((a, b) =>
    a.name.localeCompare(b.name, 'tr', { sensitivity: 'base' })
  );
  installedAppsCache.set(sorted);
  return sorted;
}

ipcMain.handle('get-installed-apps', async (_event, opts = {}) => {
  try {
    return await scanInstalledApps(Boolean(opts?.forceRefresh));
  } catch {
    return [];
  }
});

const notificationPayloadCache = new Map();

function rememberNotificationPayload(id, meta) {
  const key = String(id || '').trim();
  if (!key || !meta) return;
  setBoundedMapEntry(notificationPayloadCache, key, meta, CACHE_LIMITS.notificationPayloadCache);
}

function lookupWindowsToastLaunchPayload({ id, appId, title, body, exactIdOnly = false } = {}) {
  const empty = {
    launch: '',
    activationType: '',
    protocolUrl: '',
    localFilePath: '',
    fallbackUrl: '',
    matchedByExactId: false,
    existsInActionCenter: false,
  };
  if (process.platform !== 'win32') return empty;
  let DatabaseSync;
  try {
    ({ DatabaseSync } = require('node:sqlite'));
  } catch {
    return empty;
  }
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const srcDb = path.join(localAppData, 'Microsoft', 'Windows', 'Notifications', 'wpndatabase.db');
  if (!fs.existsSync(srcDb)) return empty;

  const tmpBase = path.join(os.tmpdir(), `tc_wpn_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.db`);
  let db = null;
  try {
    fs.copyFileSync(srcDb, tmpBase);
    for (const ext of ['-wal', '-shm']) {
      if (fs.existsSync(srcDb + ext)) {
        try { fs.copyFileSync(srcDb + ext, tmpBase + ext); } catch {}
      }
    }
    db = new DatabaseSync(tmpBase, { open: true });

    let existsInActionCenter = false;
    const numericId = /^\d+$/.test(String(id || '').trim()) ? Number(String(id).trim()) : null;
    if (numericId !== null && Number.isSafeInteger(numericId)) {
      const row = db.prepare('SELECT Payload FROM Notification WHERE Id = ? LIMIT 1').get(numericId);
      if (row) {
        existsInActionCenter = true;
        const parsed = parseToastPayloadXml(decodeToastPayloadBuffer(row?.Payload));
        if (parsed.launch || parsed.protocolUrl || parsed.localFilePath) {
          return { ...parsed, matchedByExactId: true, existsInActionCenter: true };
        }
      }
    }

    if (exactIdOnly) {
      return { ...empty, existsInActionCenter };
    }

    const cleanAppId = String(appId || '').trim();
    if (cleanAppId) {
      const rows = db
        .prepare(
          "SELECT n.Payload FROM Notification n JOIN NotificationHandler h ON n.HandlerId = h.RecordId WHERE LOWER(h.PrimaryId) = LOWER(?) AND n.Type = 'toast' AND n.Payload IS NOT NULL ORDER BY n.Id DESC LIMIT 25"
        )
        .all(cleanAppId);
      const hasCriteria = Boolean(String(title || '').trim() || String(body || '').trim());
      for (const r of rows) {
        const xml = decodeToastPayloadBuffer(r?.Payload);
        const matchesThisNotif = !hasCriteria || toastXmlMatchesNotification(xml, { title, body });
        if (matchesThisNotif) {
          existsInActionCenter = true;
        }
        const parsed = parseToastPayloadXml(xml);
        if (!parsed.launch && !parsed.protocolUrl && !parsed.localFilePath) continue;
        if (matchesThisNotif) {
          return { ...parsed, matchedByExactId: false, existsInActionCenter: true };
        }
      }
    }
    return { ...empty, existsInActionCenter };
  } catch {
    return empty;
  } finally {
    try { db?.close(); } catch {}
    for (const ext of ['', '-wal', '-shm', '-journal']) {
      try { if (fs.existsSync(tmpBase + ext)) fs.unlinkSync(tmpBase + ext); } catch {}
    }
  }
}

const resolvedToastClsidCache = new Map();

function resolveToastActivatorClsid(appId) {
  const lower = String(appId || '').trim().toLowerCase();
  if (!lower) return '';
  if (resolvedToastClsidCache.has(lower)) {
    return resolvedToastClsidCache.get(lower);
  }
  try {
    const matchedClsid = resolveShortcutToastClsid(appId, getStartMenuShortcuts());
    if (matchedClsid) {
      setBoundedMapEntry(resolvedToastClsidCache, lower, matchedClsid, CACHE_LIMITS.resolvedToastClsidCache);
      return matchedClsid;
    }
    return '';
  } catch {
    return '';
  }
}

const pendingNotifCommands = new Map();
let notifCmdSeqCounter = 1;

function encodeB64Utf8(val) {
  const str = String(val || '');
  return str ? Buffer.from(str, 'utf8').toString('base64') : '';
}

function runNativeNotifCommand(prefix, payload, timeoutMs = 3500) {
  const canUseNative = Boolean(
    systemWatcherUnified &&
    systemWatcherProc &&
    !systemWatcherProc.killed &&
    systemWatcherProc.exitCode === null &&
    systemWatcherProc.stdin &&
    !systemWatcherProc.stdin.destroyed
  );
  if (!canUseNative) return Promise.resolve(null);

  const seq = notifCmdSeqCounter++;
  if (notifCmdSeqCounter > 1000000) notifCmdSeqCounter = 1;

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (!pendingNotifCommands.has(seq)) return;
      pendingNotifCommands.delete(seq);
      resolve(null);
    }, timeoutMs);

    pendingNotifCommands.set(seq, { resolve, timer });
    try {
      systemWatcherProc.stdin.write(`${prefix}:${seq}:${payload}\n`);
    } catch {
      clearTimeout(timer);
      pendingNotifCommands.delete(seq);
      resolve(null);
    }
  });
}

function runPowerShellJsonScript(scriptName, namedParams = {}, timeoutMs = 6000) {
  const scriptPath = resolveScriptPath(scriptName);
  const cliArgs = [];
  for (const [key, val] of Object.entries(namedParams)) {
    if (val === true) {
      cliArgs.push(`-${key}`);
      continue;
    }
    if (val === false || val === undefined || val === null) continue;
    const str = String(val);
    if (str.length > 0) {
      cliArgs.push(`-${key}`, str);
    }
  }
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-WindowStyle', 'Hidden', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, ...cliArgs],
      { windowsHide: true, timeout: timeoutMs },
      (_err, stdout) => {
        try {
          const lastLine = String(stdout || '').trim().split(/\r?\n/).filter(Boolean).pop();
          resolve(lastLine ? JSON.parse(lastLine) : { ok: false });
        } catch {
          resolve({ ok: false });
        }
      }
    );
  });
}

ipcMain.handle('open-notification-target', async (_event, target = {}) => {
  try {
    const cleanAppId = typeof target.appId === 'string' ? target.appId.trim() : '';
    const appName = typeof target.app === 'string' ? target.app.trim() : '';
    const notifTitle = typeof target.title === 'string' ? target.title.trim() : '';
    const notifBody = typeof target.body === 'string' ? target.body.trim() : '';
    const notifId = target.id !== undefined && target.id !== null ? String(target.id).trim() : '';
    const isBrowserApp =
      /^(chrome|msedge|microsoftedge|brave|comet|firefox|opera|vivaldi|arc|zen|thorium|chromium|waterfox|librewolf|floorp)(\.|$)/i.test(cleanAppId) ||
      /\b(chrome|edge|brave|comet|firefox|opera|vivaldi|arc|zen)\b/i.test(appName);

    const cachedToastMeta = notifId ? notificationPayloadCache.get(notifId) || null : null;
    const hasCachedPayload = Boolean(
      cachedToastMeta?.launch || cachedToastMeta?.protocolUrl || cachedToastMeta?.localFilePath
    );
    const dbToastMeta =
      !hasCachedPayload && cleanAppId && !/[\r\n\0"<>|&^;]/.test(cleanAppId)
        ? lookupWindowsToastLaunchPayload({ id: notifId, appId: cleanAppId, title: notifTitle, body: notifBody })
        : null;
    const mergedXmlMeta = {
      launch: cachedToastMeta?.launch || dbToastMeta?.launch || '',
      activationType: cachedToastMeta?.activationType || dbToastMeta?.activationType || '',
      protocolUrl: cachedToastMeta?.protocolUrl || dbToastMeta?.protocolUrl || '',
      localFilePath: cachedToastMeta?.localFilePath || dbToastMeta?.localFilePath || '',
      fallbackUrl: cachedToastMeta?.fallbackUrl || dbToastMeta?.fallbackUrl || '',
    };

    const plan = resolveNotificationActivationPlan({
      url: target.url || '',
      appId: cleanAppId,
      app: appName,
      title: notifTitle,
      toastLaunch: target.toastLaunch || '',
      toastActivationType: target.toastActivationType || '',
      body: notifBody,
      xmlPayload: mergedXmlMeta,
    });

    const focusSource = cleanAppId || appName;
    const resolvedProcessHint = focusSource
      ? resolveShortcutExecutableName(cleanAppId, appName, getStartMenuShortcuts())
      : '';

    const ensureAppWindowForeground = async (activatedPid = 0, delayMs = 90) => {
      if (!focusSource && !activatedPid) return;
      if (delayMs > 0) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
      const nativeRaisePayload = [
        encodeB64Utf8(resolvedProcessHint),
        encodeB64Utf8(appName),
        encodeB64Utf8(notifTitle),
        String(activatedPid > 0 ? activatedPid : 0),
        encodeB64Utf8(notifBody),
        '1',
      ].join('|');
      const nativeRaised = await runNativeNotifCommand('notif-raise', nativeRaisePayload, 900);
      if (nativeRaised?.ok) return;

      await runPowerShellJsonScript(
        'win-focus-media.ps1',
        {
          SourceApp: focusSource,
          AppName: appName,
          ProcessHint: resolvedProcessHint,
          Title: notifTitle,
          Artist: notifBody,
          SiteHint: plan.siteHint || '',
          TargetPid: activatedPid > 0 ? activatedPid : '',
          NotificationMode: true,
          FocusOnly: true,
          SkipIfAppForeground: true,
        },
        4500
      );
    };

    // 1. Direct protocol / deep-link URI activation (e.g., https://..., antigravity-ide://..., vscode://..., tg://..., discord://...)
    if (plan.protocolUrl && isSafeLaunchUri(plan.protocolUrl)) {
      try {
        await shell.openExternal(plan.protocolUrl);
        if (focusSource && (isBrowserApp || !/^https?:\/\//i.test(plan.protocolUrl))) {
          await ensureAppWindowForeground(0, 90);
        }
        return true;
      } catch {}
    }

    // 1b. Safe local document path from toast payload (e.g., WhatsApp downloaded PDF/PPT/image)
    if (plan.localFilePath && fs.existsSync(plan.localFilePath)) {
      try {
        const openErr = await shell.openPath(plan.localFilePath);
        if (!openErr) return true;
      } catch {}
    }

    // 2. Native Windows Toast Activation (precompiled in bedo-win-helper.exe ~15-40ms, PowerShell fallback):
    //    - Win32 & Packaged MSIX COM INotificationActivationCallback (WhatsApp, Teams, Outlook, Chrome/Edge/Brave/Comet/Firefox, System Toasts)
    //    - UWP/MSIX IApplicationActivationManager fallback (Store apps)
    if (cleanAppId && !/[\r\n\0"<>|&^;]/.test(cleanAppId)) {
      const clsid = resolveToastActivatorClsid(cleanAppId);
      const shouldTryNativeActivator = shouldTryNativeComActivation({
        appId: cleanAppId,
        invokedArgs: plan.invokedArgs,
        isPackaged: plan.isPackaged,
        shortcutClsid: clsid,
        isBrowserApp,
      });
      if (shouldTryNativeActivator) {
        const invokedArgsBase64 = plan.invokedArgs
          ? Buffer.from(plan.invokedArgs, 'utf8').toString('base64')
          : '';
        const nativeComPayload = [
          encodeB64Utf8(clsid),
          encodeB64Utf8(cleanAppId),
          invokedArgsBase64,
          '0',
          '2500',
        ].join('|');
        let comRes = await runNativeNotifCommand('notif-com', nativeComPayload, 3200);
        if (comRes === null) {
          comRes = await runPowerShellJsonScript(
            'win-activate-notification.ps1',
            {
              Clsid: clsid,
              AppId: cleanAppId,
              InvokedArgsBase64: invokedArgsBase64,
              TimeoutMs: 2500,
            },
            6500
          );
        }
        if (comRes?.ok) {
          if (comRes.clsid && cleanAppId) {
            setBoundedMapEntry(
              resolvedToastClsidCache,
              cleanAppId.toLowerCase(),
              String(comRes.clsid),
              CACHE_LIMITS.resolvedToastClsidCache
            );
          }
          // Already-open (minimized or background) apps often switch chats/tabs in-place without
          // winning Windows' foreground lock; raise the app only if it is not already foreground.
          await ensureAppWindowForeground(Number(comRes.pid) || 0, 110);
          return true;
        }
      }
    }

    // 3. Embedded web URL fallback (e.g., web-push origin/link if COM activator failed)
    if (plan.fallbackUrl && isSafeLaunchUri(plan.fallbackUrl)) {
      try {
        await shell.openExternal(plan.fallbackUrl);
        return true;
      } catch {}
    }

    // 4. Instant native multi-window focus for desktop apps (~15ms, zero Windows Notification Center popup),
    //    and UIA tab-matching via win-focus-media.ps1 for browser apps or when native raise didn't match.
    if (focusSource) {
      if (!isBrowserApp) {
        const directRaisePayload = [
          encodeB64Utf8(resolvedProcessHint),
          encodeB64Utf8(appName),
          encodeB64Utf8(notifTitle),
          '0',
          encodeB64Utf8(notifBody),
          '0',
        ].join('|');
        const directRaised = await runNativeNotifCommand('notif-raise', directRaisePayload, 900);
        if (directRaised?.ok) return true;
      }

      const focusRes = await runPowerShellJsonScript('win-focus-media.ps1', {
        SourceApp: focusSource,
        AppName: appName,
        ProcessHint: resolvedProcessHint,
        Title: notifTitle,
        Artist: notifBody,
        SiteHint: plan.siteHint || '',
        NotificationMode: true,
      });
      if (focusRes?.ok) return true;
    }

    // 5. Last resort: launch app via shell:AppsFolder when not currently open
    if (cleanAppId && !/[\r\n\0"<>|&^;]/.test(cleanAppId)) {
      const child = spawn('explorer.exe', [`shell:AppsFolder\\${cleanAppId}`], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
      return true;
    }
  } catch (error) {
    console.warn('Could not open notification target:', error.message);
  } finally {
    if (mainWindow && !mainWindow.isDestroyed() && !gameModeActive) {
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed() && !gameModeActive) {
          mainWindow.setAlwaysOnTop(true, 'screen-saver');
        }
      }, 300);
    }
  }
  return false;
});

ipcMain.handle('focus-media-source', async (_event, media = {}) => {
  try {
    const sourceApp = typeof media.sourceApp === 'string' ? media.sourceApp.trim() : '';
    const title = typeof media.title === 'string' ? media.title.trim() : '';
    const artist = typeof media.artist === 'string' ? media.artist.trim() : '';
    const isPlaying = typeof media.isPlaying === 'boolean'
      ? media.isPlaying
      : Boolean(lastMediaState.isPlaying);

    const scriptPath = resolveScriptPath('win-focus-media.ps1');
    const psArgs = [
      '-WindowStyle', 'Hidden',
      '-NoProfile',
      '-ExecutionPolicy', 'Bypass',
      '-File', scriptPath,
      '-SourceApp', sourceApp,
      '-Title', title,
      '-Artist', artist,
    ];
    if (isPlaying) {
      psArgs.push('-IsPlaying');
    }
    const result = await new Promise((resolve) => {
      execFile(
        'powershell.exe',
        psArgs,
        { windowsHide: true, timeout: 8000 },
        (_err, stdout) => {
          try {
            const parsed = JSON.parse((stdout || '').trim().split(/\r?\n/).pop());
            resolve(parsed);
          } catch {
            resolve({ ok: false });
          }
        }
      );
    });

    if (result && result.ok) {
      if (!result.alreadyActive && mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused()) {
        mainWindow.blur();
      }
      return { ok: true, alreadyActive: Boolean(result.alreadyActive) };
    }

    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused()) {
      mainWindow.blur();
    }

    // Never launch shell:AppsFolder for a browser when focus fails, because
    // Windows opens a blank new tab in the existing browser instead.
    const isBrowserSource =
      /(?:chrome|msedge|microsoftedge|brave|opera|vivaldi|\barc\b|firefox|308046b0af4a39cb|0d797b6d|comet|zen|floorp|waterfox|librewolf|thorium|chromium|yandex)/i.test(sourceApp) &&
      !/_crx_/i.test(sourceApp);

    if (sourceApp && !isBrowserSource && !/[\r\n\0"<>|&^;]/.test(sourceApp)) {
      const child = spawn('explorer.exe', [`shell:AppsFolder\\${sourceApp}`], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
      return true;
    }
  } catch (error) {
    console.warn('Could not focus media source:', error.message);
  } finally {
    if (mainWindow && !mainWindow.isDestroyed() && !gameModeActive) {
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed() && !gameModeActive) {
          mainWindow.setAlwaysOnTop(true, 'screen-saver');
        }
      }, 300);
    }
  }
  return false;
});

ipcMain.handle('capture-screen', async () => {
  try {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 960, height: 540 },
    });
    if (sources && sources.length > 0) {
      return sources[0].thumbnail.toDataURL();
    }
  } catch {}
  return null;
});

ipcMain.handle('get-system-mic-muted', async () => {
  try {
    const psCmd = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int f0(); int f1(); int f2(); int f3(); int f4(); int f5(); int f6(); int f7(); int f8(); int f9(); int f10(); int f11();
  int GetMute(out bool pbMute);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, out IntPtr ppInterface); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int f0(); int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator {}
public class MicMuteQuery {
  public static bool IsMuted() {
    var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
    IMMDevice dev;
    enumerator.GetDefaultAudioEndpoint(1, 1, out dev);
    var iid = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");
    IntPtr ptr;
    dev.Activate(ref iid, 23, IntPtr.Zero, out ptr);
    var vol = (IAudioEndpointVolume)Marshal.GetObjectForIUnknown(ptr);
    bool muted;
    vol.GetMute(out muted);
    return muted;
  }
}
"@
[MicMuteQuery]::IsMuted()
`;
    const out = await new Promise((resolve) => {
      execFile(
        'powershell.exe',
        ['-WindowStyle', 'Hidden', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCmd],
        { windowsHide: true, timeout: 4000 },
        (_err, stdout) => resolve((stdout || '').trim().toLowerCase())
      );
    });
    if (out === 'true') return true;
    if (out === 'false') return false;
  } catch {}
  return null;
});

ipcMain.handle('set-system-mic-muted', async (_event, muted) => {
  const target = Boolean(muted);
  try {
    if (systemWatcherProc && systemWatcherProc.stdin && !systemWatcherProc.stdin.destroyed) {
      systemWatcherProc.stdin.write(`set-mic-mute:${target ? 'true' : 'false'}\n`);
    }
    const psCmd = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int f0(); int f1(); int f2(); int f3(); int f4(); int f5(); int f6(); int f7(); int f8(); int f9(); int f10();
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
  int GetMute(out bool pbMute);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, out IntPtr ppInterface); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int f0(); int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator {}
public class MicMuteSetter {
  public static bool SetMuted(bool mute) {
    var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
    var iid = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");
    for (int role = 0; role < 3; role++) {
      IMMDevice dev;
      enumerator.GetDefaultAudioEndpoint(1, role, out dev);
      if (dev != null) {
        IntPtr ptr;
        dev.Activate(ref iid, 23, IntPtr.Zero, out ptr);
        var vol = (IAudioEndpointVolume)Marshal.GetObjectForIUnknown(ptr);
        vol.SetMute(mute, Guid.Empty);
      }
    }
    return mute;
  }
}
"@
[MicMuteSetter]::SetMuted($${target ? 'true' : 'false'})
`;
    await new Promise((resolve) => {
      execFile(
        'powershell.exe',
        ['-WindowStyle', 'Hidden', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCmd],
        { windowsHide: true, timeout: 4000 },
        () => resolve()
      );
    });
    getBedoService().setSystemMicMuted(target);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('system-hud', {
        type: 'mic-mute',
        muted: target,
        isInit: true,
      });
    }
    return target;
  } catch {}
  return null;
});

ipcMain.handle('get-system-stats', async () => {
  const freeMem = os.freemem();
  const totalMem = os.totalmem();
  const memUsagePercent = Math.round(((totalMem - freeMem) / totalMem) * 100);
  return {
    memUsagePercent,
    uptimeSeconds: Math.floor(os.uptime()),
    jobsToday: localAgentHistory.jobsToday,
  };
});

ipcMain.handle('get-perf-metrics', async () => perfMonitor.getSnapshot());
ipcMain.handle('get-battery-charge-eta', async (_event, opts = {}) => queryWindowsBatteryEta(opts));

ipcMain.handle('open-taskmgr-perf', async (_event, section = 'cpu') => {
  const scriptPath = resolveScriptPath('open-taskmgr-perf.ps1');
  execFile(
    'powershell.exe',
    ['-WindowStyle', 'Hidden', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-Section', String(section || 'cpu')],
    { windowsHide: true, timeout: 8000 },
    () => {}
  );
  return true;
});

ipcMain.handle('focus-agent-window', async (_event, payload = {}) => {
  const agent = String(payload?.agent || '');
  const file = String(payload?.file || '');
  const title = String(payload?.title || '');
  const scriptPath = resolveScriptPath('win-focus-agent.ps1');
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      [
        '-WindowStyle', 'Hidden',
        '-NoProfile',
        '-ExecutionPolicy', 'Bypass',
        '-File', scriptPath,
        '-Agent', agent,
        '-File', file,
        '-Title', title,
      ],
      { windowsHide: true, timeout: 5000 },
      (err, stdout) => {
        try {
          const parsed = JSON.parse((stdout || '').trim() || '{}');
          if (parsed.ok) return resolve(parsed);
        } catch {}
        if (/antigravity/i.test(agent)) {
          const status = getAgentIntegrationStatus();
          if (status.antigravityIdePath && fs.existsSync(status.antigravityIdePath)) {
            try {
              const child = spawn(status.antigravityIdePath, [], { detached: true, stdio: 'ignore', windowsHide: true });
              child.unref();
              return resolve({ ok: true, launched: true });
            } catch {}
          }
        }
        resolve({ ok: false });
      }
    );
  });
});

const dropIconCache = new Map();
function cacheDropFileIcons(paths = []) {
  for (const p of paths) {
    if (!p || dropIconCache.has(p) || !fs.existsSync(p)) continue;
    app.getFileIcon(p, { size: 'normal' })
      .then((img) => {
        if (img && !img.isEmpty()) {
          setBoundedMapEntry(dropIconCache, p, img, CACHE_LIMITS.dropIconCache);
        }
      })
      .catch(() => {});
  }
}

const memoryHygiene = createMemoryHygieneController({
  sessionProvider: () => session?.defaultSession || null,
  getMainWindow: () => mainWindow,
  onTrimMainCaches: (reason) => {
    if (reason === 'settings-closed' || reason === 'power-pause' || reason === 'idle') {
      const settingsClosed = !settingsWindow || settingsWindow.isDestroyed();
      if (reason !== 'idle' || settingsClosed) {
        installedAppsCache.clear();
        startMenuLnkCache = null;
        startMenuLnkCachedAt = 0;
      }
      trimMapToSize(coverCacheMap, reason === 'power-pause' ? 4 : 8);
      trimMapToSize(trackCoverCache, reason === 'power-pause' ? 4 : 8);
      trimMapToSize(appLogoCache, reason === 'power-pause' ? 12 : 24);
      trimMapToSize(dropIconCache, reason === 'power-pause' ? 8 : CACHE_LIMITS.dropIconCache);
      trimMapToSize(resolvedToastClsidCache, CACHE_LIMITS.resolvedToastClsidCache);
      trimMapToSize(notificationPayloadCache, CACHE_LIMITS.notificationPayloadCache);
    }
  },
  gcFn: () => {
    try {
      if (global.gc) global.gc();
    } catch {}
  },
  idleDelayMs: 15000,
});

ipcMain.handle('get-memory-diagnostics', () =>
  collectMemoryDiagnostics({ app, processObj: process })
);

let dropShareServerInstance = null;
function getDropShareServer() {
  if (!dropShareServerInstance) {
    const uploadDir = path.join(app.getPath('downloads'), 'Bedo Drop');
    dropShareServerInstance = new DropShareServer({
    uploadDir,
    port: 4343,
    getLanguage: () => userSettings.language,
    getAppearance: () => ({ eyeColorHex: userSettings.eyeColorHex, bodyColor: userSettings.bodyColor }),
  });
    dropShareServerInstance.on('change', (files) => {
      cacheDropFileIcons(files.map((f) => f.path));
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('drop-shelf-update', files);
      }
    });
    dropShareServerInstance.on('phone-upload-start', (meta) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('system-hud', {
          type: 'phone-upload',
          phase: 'receiving',
          file: meta || null,
        });
      }
    });
    dropShareServerInstance.on('phone-upload', (file) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('system-hud', {
          type: 'phone-upload',
          phase: 'done',
          file: file
            ? {
                id: file.id,
                name: file.name,
                path: file.path,
                size: file.size,
                ext: file.ext,
                isImage: Boolean(file.isImage),
              }
            : null,
        });
      }
    });
  }
  return dropShareServerInstance;
}

ipcMain.handle('get-drop-shelf', async () => getDropShareServer().getFiles());

ipcMain.handle('add-drop-files', async (_event, paths = []) => {
  const list = Array.isArray(paths) ? paths : [];
  cacheDropFileIcons(list);
  const srv = getDropShareServer();
  srv.addFiles(list, 'pc');
  return srv.getFiles();
});

ipcMain.handle('pick-drop-files', async () => {
  const res = await dialog.showOpenDialog(mainWindow || undefined, {
    title: trMain(userSettings.language, 'dropPickTitle'),
    properties: ['openFile', 'multiSelections'],
  });
  if (res.canceled || !res.filePaths?.length) return getDropShareServer().getFiles();
  cacheDropFileIcons(res.filePaths);
  const srv = getDropShareServer();
  srv.addFiles(res.filePaths, 'pc');
  return srv.getFiles();
});

ipcMain.handle('remove-drop-file', async (_event, id) => {
  const srv = getDropShareServer();
  srv.removeFile(id);
  return srv.getFiles();
});

ipcMain.handle('clear-drop-shelf', async () => {
  const srv = getDropShareServer();
  srv.clearFiles();
  return [];
});

ipcMain.handle('get-drop-share-status', async () => getDropShareServer().getStatus());

ipcMain.handle('toggle-drop-share-server', async (_event, enabled) => {
  const srv = getDropShareServer();
  if (enabled) return srv.start();
  return srv.stop();
});

ipcMain.handle('open-drop-file', async (_event, filePath) => {
  if (!filePath || !fs.existsSync(filePath)) return false;
  shell.showItemInFolder(filePath);
  return true;
});

ipcMain.handle('open-drop-folder', async () => {
  const srv = getDropShareServer();
  const dir = srv.uploadDir;
  if (!dir) return false;
  try {
    fs.mkdirSync(dir, { recursive: true });
    await shell.openPath(dir);
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('save-all-drop-files', async () => {
  const srv = getDropShareServer();
  const files = srv.getFiles();
  if (!files.length) return { ok: false, canceled: false, count: 0 };

  const res = await dialog.showOpenDialog(mainWindow || undefined, {
    title: trMain(userSettings.language, 'dropSaveAllTitle'),
    defaultPath: app.getPath('desktop'),
    properties: ['openDirectory', 'createDirectory'],
  });
  if (res.canceled || !res.filePaths?.[0]) {
    return { ok: false, canceled: true, count: 0 };
  }

  const targetDir = res.filePaths[0];
  let savedCount = 0;

  for (const item of files) {
    const srcPath = item?.path;
    if (!srcPath || !fs.existsSync(srcPath)) continue;
    const baseName = path.basename(item.name || srcPath);
    const ext = path.extname(baseName);
    const stem = ext ? baseName.slice(0, -ext.length) : baseName;
    let destPath = path.join(targetDir, baseName);
    let idx = 1;
    while (fs.existsSync(destPath)) {
      destPath = path.join(targetDir, `${stem} (${idx})${ext}`);
      idx += 1;
    }
    try {
      fs.copyFileSync(srcPath, destPath);
      savedCount += 1;
      srv.removeFile(item.id);
    } catch {}
  }

  return { ok: savedCount > 0, canceled: false, count: savedCount, targetDir };
});

const FALLBACK_DRAG_ICON = nativeImage.createFromDataURL(
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAQAAAC1+jfqAAAAE0lEQVR42mP8/5+hngELGJUYEQAAB88PAf0J+5UAAAAASUVORK5CYII='
);

ipcMain.on('start-drop-drag', (event, filePathOrList) => {
  const rawList = Array.isArray(filePathOrList) ? filePathOrList : [filePathOrList];
  const validPaths = rawList
    .filter((p) => typeof p === 'string' && p && fs.existsSync(p))
    .map((p) => path.resolve(p));
  if (!validPaths.length) {
    event.returnValue = false;
    return;
  }
  const icon = dropIconCache.get(validPaths[0]) || FALLBACK_DRAG_ICON;
  try {
    if (validPaths.length === 1) {
      event.sender.startDrag({ file: validPaths[0], icon });
    } else {
      event.sender.startDrag({ file: validPaths[0], files: validPaths, icon });
    }
    const srv = getDropShareServer();
    const draggedSet = new Set(validPaths.map((p) => p.toLowerCase()));
    for (const item of srv.getFiles()) {
      if (item?.path && draggedSet.has(path.resolve(item.path).toLowerCase())) {
        srv.removeFile(item.id);
      }
    }
    event.returnValue = true;
  } catch {
    event.returnValue = false;
  }
});

ipcMain.handle('resolve-agent-approval', (_event, { id, approved }) => {
  if (pendingApprovals.has(id)) {
    const resolver = pendingApprovals.get(id);
    pendingApprovals.delete(id);
    resolver(Boolean(approved));
  }
  if (approved) {
    localAgentHistory.jobsToday++;
  }
  return { ok: true, jobsToday: localAgentHistory.jobsToday };
});

ipcMain.handle('simulate-agent-task', (_event, type) => {
  if (type === 'done') {
    localAgentHistory.jobsToday++;
  }
  return { jobsToday: localAgentHistory.jobsToday };
});

ipcMain.handle('get-volume', () => {
  if (systemWatcherProc && systemWatcherProc.stdin && !systemWatcherProc.stdin.destroyed) {
    try {
      systemWatcherProc.stdin.write('query-audio\n');
    } catch {}
  }
  return {
    ok: lastSystemAudioState.initialized,
    value: lastSystemAudioState.value,
    muted: lastSystemAudioState.muted,
  };
});

ipcMain.handle('adjust-volume', (_event, direction) => {
  if (systemWatcherProc && systemWatcherProc.stdin && !systemWatcherProc.stdin.destroyed) {
    try {
      if (direction === 'mute') {
        systemWatcherProc.stdin.write('toggle-mute\n');
        return true;
      }
      if ((direction === 'up' || direction === 'down') && lastSystemAudioState.initialized && typeof lastSystemAudioState.value === 'number') {
        const delta = direction === 'up' ? 4 : -4;
        const nextVol = Math.max(0, Math.min(100, Math.round(lastSystemAudioState.value + delta)));
        lastSystemAudioState = { value: nextVol, muted: nextVol <= 0, initialized: true };
        systemWatcherProc.stdin.write(`set-volume:${nextVol}\n`);
        return true;
      }
    } catch {}
  }
  const keyChar = direction === 'up' ? '[char]175' : direction === 'down' ? '[char]174' : '[char]173';
  execFile(
    'powershell.exe',
    ['-WindowStyle', 'Hidden', '-NoProfile', '-Command', `(New-Object -ComObject WScript.Shell).SendKeys(${keyChar})`],
    { windowsHide: true },
    () => {}
  );
  return true;
});

ipcMain.handle('set-volume', (_event, percent) => {
  const clamped = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
  lastSystemAudioState = { value: clamped, muted: clamped <= 0, initialized: true };
  if (systemWatcherProc && systemWatcherProc.stdin && !systemWatcherProc.stdin.destroyed) {
    try {
      systemWatcherProc.stdin.write(`set-volume:${clamped}\n`);
      return true;
    } catch {
      return false;
    }
  }
  return false;
});

ipcMain.handle('set-volume-mute', (_event, muted) => {
  const targetMuted = Boolean(muted);
  lastSystemAudioState = { ...lastSystemAudioState, muted: targetMuted };
  if (systemWatcherProc && systemWatcherProc.stdin && !systemWatcherProc.stdin.destroyed) {
    try {
      systemWatcherProc.stdin.write(`set-mute:${targetMuted ? 'true' : 'false'}\n`);
      return true;
    } catch {
      return false;
    }
  }
  return false;
});

ipcMain.handle('set-brightness', (_event, percent) => {
  const clamped = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
  if (systemWatcherProc && systemWatcherProc.stdin && !systemWatcherProc.stdin.destroyed) {
    try {
      systemWatcherProc.stdin.write(`set-brightness:${clamped}\n`);
      return true;
    } catch {}
  }
  execFile(
    'powershell.exe',
    [
      '-WindowStyle', 'Hidden',
      '-NoProfile',
      '-Command',
      `(Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightnessMethods).WmiSetBrightness(1, ${clamped})`,
    ],
    { windowsHide: true },
    () => {}
  );
  return true;
});

ipcMain.handle('toggle-radio', async (_event, kind) => {
  if (kind !== 'Wifi' && kind !== 'Bluetooth') {
    return { success: false, error: 'Unknown radio type.' };
  }
  return new Promise((resolve) => {
    const scriptPath = resolveScriptPath('win-radio.ps1');
    execFile(
      'powershell.exe',
      ['-WindowStyle', 'Hidden', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-Action', 'Toggle', '-Kind', kind],
      { windowsHide: true, timeout: 12000 },
      (err, stdout) => {
        try {
          const result = JSON.parse((stdout || '').trim().split(/\r?\n/).pop());
          if (err && result.success) return resolve({ success: false, error: err.message });
          resolve(result);
        } catch {
          resolve({ success: false, error: err?.message || 'Windows radio control returned no status.' });
        }
      }
    );
  });
});

ipcMain.handle('get-radio-states', async () => {
  return new Promise((resolve) => {
    const scriptPath = resolveScriptPath('win-radio.ps1');
    const readState = (kind) => new Promise((done) => {
      execFile(
        'powershell.exe',
        ['-WindowStyle', 'Hidden', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-Action', 'Status', '-Kind', kind],
        { windowsHide: true, timeout: 9000 },
        (_err, stdout) => {
          try { done(JSON.parse((stdout || '').trim().split(/\r?\n/).pop())); }
          catch { done({ success: false, kind, error: 'Could not read radio state.' }); }
        }
      );
    });
    Promise.all([readState('Wifi'), readState('Bluetooth')]).then(([wifi, bluetooth]) => {
      resolve({
        wifiState: wifi.success ? wifi.state : null,
        bluetoothState: bluetooth.success ? bluetooth.state : null,
        error: wifi.error || bluetooth.error || null,
      });
    });
  });
});

ipcMain.handle('scan-wifi-networks', async () => {
  return { success: false, networks: [], error: 'Wi-Fi taraması devre dışı.' };
});

ipcMain.handle('scan-bluetooth-devices', async () => {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-WindowStyle', 'Hidden', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', resolveScriptPath('win-bluetooth.ps1'), '-Action', 'Scan'],
      { windowsHide: true, timeout: 15000 },
      (err, stdout) => {
        try {
          const result = JSON.parse((stdout || '').trim().split(/\r?\n/).pop());
          if (err && result.success) return resolve({ success: false, devices: [], error: err.message });
          resolve(result);
        } catch {
          resolve({ success: false, devices: [], error: err?.message || 'Bluetooth cihaz taraması başarısız oldu.' });
        }
      }
    );
  });
});

ipcMain.handle('pair-bluetooth-device', async (_event, deviceId) => {
  if (typeof deviceId !== 'string' || !deviceId || deviceId.length > 2048) {
    return { success: false, error: 'Geçersiz Bluetooth cihazı.' };
  }
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-WindowStyle', 'Hidden', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', resolveScriptPath('win-bluetooth.ps1'), '-Action', 'Pair', '-DeviceId', deviceId],
      { windowsHide: true, timeout: 16000 },
      (err, stdout) => {
        try {
          const result = JSON.parse((stdout || '').trim().split(/\r?\n/).pop());
          if (err && result.success) return resolve({ success: false, error: err.message });
          resolve(result);
        } catch {
          resolve({ success: false, error: err?.message || 'Bluetooth eşleştirme başarısız oldu.' });
        }
      }
    );
  });
});

ipcMain.handle('get-network-info', async () => {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      [
        '-WindowStyle',
        'Hidden',
        '-NoProfile',
        '-Command',
        '$ErrorActionPreference = "SilentlyContinue"; $wifiAdapter = Get-NetAdapter -Physical | Where-Object { $_.Status -eq "Up" -and ($_.NdisPhysicalMedium -eq 9 -or $_.InterfaceDescription -match "Wi-Fi|Wireless|802\.11") } | Select-Object -First 1; $wifiProfile = if ($wifiAdapter) { Get-NetConnectionProfile -InterfaceIndex $wifiAdapter.ifIndex | Select-Object -First 1 }; $ssid = ((netsh wlan show interfaces) | Select-String "^\\s*SSID\\s*:\\s*(.+)$" | Select-Object -First 1).Matches.Groups[1].Value.Trim(); $b = ((Get-Service bthserv).Status); @{ wifi = if ($wifiProfile) { $wifiProfile.Name } elseif ($ssid) { $ssid } else { "Bağlı değil" }; wifiConnected = [bool]($wifiAdapter -and $wifiProfile); bluetooth = if ($b -eq "Running") { "On" } else { "Off" } } | ConvertTo-Json -Compress',
      ],
      { windowsHide: true, timeout: 3000 },
      (_err, stdout) => {
        try {
          const res = JSON.parse(stdout.trim());
          resolve(res);
        } catch {
          resolve({ wifi: 'Bağlı değil', wifiConnected: false, bluetooth: 'On' });
        }
      }
    );
  });
});

ipcMain.handle('add-agenda-event', async (_event, evt) => {
  if (!evt || !String(evt.title || '').trim()) return getLocalAgendaEvents();
  const now = new Date();
  const defaultTime = new Date(now.getTime() + 15 * 60 * 1000).toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const newEvt = {
    id: evt.id || `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    title: String(evt.title).trim(),
    time: evt.time || defaultTime,
    date: evt.date || 'Bugün',
    notified: false,
    completed: Boolean(evt.completed),
  };
  localAgendaEvents = [...getLocalAgendaEvents(), newEvt];
  saveLocalAgendaEvents();
  publishLocalAgendaEvents();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(
      'windows-notification',
      buildAgendaAddedNotification(newEvt, { lang: userSettings.language, now })
    );
  }
  return localAgendaEvents;
});

ipcMain.handle('get-agenda-events', () => getLocalAgendaEvents());

ipcMain.handle('delete-agenda-event', async (_event, eventId) => {
  if (eventId === undefined || eventId === null) return getLocalAgendaEvents();
  localAgendaEvents = getLocalAgendaEvents().filter((evt) => String(evt?.id) !== String(eventId));
  agendaNotifiedIds.delete(String(eventId));
  saveLocalAgendaEvents();
  publishLocalAgendaEvents();
  return localAgendaEvents;
});

ipcMain.handle('toggle-agenda-event', async (_event, eventId) => {
  if (eventId === undefined || eventId === null) return getLocalAgendaEvents();
  localAgendaEvents = getLocalAgendaEvents().map((evt) =>
    String(evt?.id) === String(eventId) ? { ...evt, completed: !evt?.completed } : evt
  );
  saveLocalAgendaEvents();
  publishLocalAgendaEvents();
  return localAgendaEvents;
});

// Google Mail state is polled through the authenticated session without a hidden renderer.
let agendaNotifiedIds = new Set();
let gmailPollTimer = null;
let gmailPollInFlight = false;
let gmailFeedInitialized = false;
const knownGmailMessageIds = new Set();

function decodeAtomText(value) {
  return String(value || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#x([\da-f]{1,6});/gi, (_match, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_match, code) => String.fromCodePoint(Number(code)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '\"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function readAtomTag(source, tag) {
  const match = String(source || '').match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return match ? decodeAtomText(match[1]) : '';
}

function publishGmailData() {
  saveGoogleSessionToDisk(localGoogleState);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('google-data-update', { ...localGoogleState });
  }
}

async function pollGmailAtomFeed() {
  if (gmailPollInFlight || !localGoogleState?.connected) return;
  gmailPollInFlight = true;
  try {
    const authSession = session.fromPartition('persist:google_account_session');
    const response = await authSession.fetch('https://mail.google.com/mail/feed/atom', {
      credentials: 'include',
      headers: { Accept: 'application/atom+xml, application/xml, text/xml' },
    });
    if (!response.ok || /accounts\.google\.com/i.test(response.url || '')) return;
    const xml = await response.text();
    if (!/<feed\b/i.test(xml)) return;

    const fullCount = Number(readAtomTag(xml, 'fullcount')) || 0;
    const entries = [...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)].map((match) => {
      const entry = match[1];
      const author = entry.match(/<author\b[^>]*>([\s\S]*?)<\/author>/i)?.[1] || '';
      return {
        id: readAtomTag(entry, 'id'),
        link: extractGmailEntryLink(entry),
        sender: readAtomTag(author, 'name') || readAtomTag(author, 'email') || 'Google Mail',
        subject: readAtomTag(entry, 'title') || 'Yeni e-posta',
        snippet: readAtomTag(entry, 'summary'),
        time: readAtomTag(entry, 'issued') || readAtomTag(entry, 'modified'),
      };
    }).filter((mail) => mail.id);

    const previousCounts = localGoogleState.mailCounts || {};
    localGoogleState.mailCounts = {
      primary: fullCount,
      updates: Number(previousCounts.updates) || 0,
      promotions: Number(previousCounts.promotions) || 0,
      unreadTotal: fullCount,
    };
    localGoogleState.latestMails = entries.slice(0, 10).map((mail) => ({
      id: mail.id,
      from: mail.sender,
      subject: mail.subject,
      snippet: mail.snippet,
      time: mail.time ? new Date(mail.time).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : 'Şimdi',
    }));

    if (gmailFeedInitialized) {
      for (const mail of entries) {
        if (knownGmailMessageIds.has(mail.id)) continue;
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('windows-notification', {
            id: `notif_mail_${Date.now()}`,
            app: 'Gmail',
            appId: 'com.google.gmail',
            sender: mail.sender,
            notificationKind: 'message',
            targetUrl: mail.link || 'https://mail.google.com/',
            title: `${mail.sender} (Gmail)`,
            body: mail.subject + (mail.snippet ? ` — ${mail.snippet}` : ''),
          });
        }
      }
    }

    entries.forEach((mail) => knownGmailMessageIds.add(mail.id));
    while (knownGmailMessageIds.size > 300) knownGmailMessageIds.delete(knownGmailMessageIds.values().next().value);
    gmailFeedInitialized = true;
    publishGmailData();
  } catch (error) {
    console.warn('[Gmail] Hafif posta kontrolü başarısız:', error?.message || error);
  } finally {
    gmailPollInFlight = false;
  }
}

function startGoogleBackgroundWorker() {
  // Mail is paused for now; keep its polling logic here for later reactivation.
  // if (!localGoogleState?.connected || gmailPollTimer) return;
  // pollGmailAtomFeed();
  // gmailPollTimer = setInterval(pollGmailAtomFeed, 15000);
}
function startGoogleMailAndAgendaWatcher() {
  // Mail polling triggers are paused; calendar reminders below still run.
  // setTimeout(() => {
  //   if (localGoogleState && localGoogleState.connected) {
  //     startGoogleBackgroundWorker();
  //   }
  // }, 1000);

  setInterval(() => {
    // Local calendar reminders run independently from any Google account.
    try {
      const now = new Date();
      const currentHHMM = now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
      const currentMinutes = now.getHours() * 60 + now.getMinutes();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

      for (const evt of getLocalAgendaEvents()) {
        if (!evt || agendaNotifiedIds.has(String(evt.id))) continue;
        if (evt.date && evt.date !== 'Bugün' && evt.date !== today) continue;
        if (evt.time) {
          const [h, m] = evt.time.split(':').map(Number);
          if (!isNaN(h) && !isNaN(m)) {
            const evtMinutes = h * 60 + m;
            if (Math.abs(currentMinutes - evtMinutes) <= 1 || currentHHMM === evt.time) {
              agendaNotifiedIds.add(String(evt.id));
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('windows-notification', {
                  id: 'notif_cal_due_' + evt.id,
                  app: 'Takvim',
                  appId: 'twocode.calendar',
                  logo: '',
                  title: 'Etkinlik zamanı',
                  body: `${evt.title} · ${evt.time}`,
                });
              }
            }
          }
        }
      }
    } catch (e) {}

    // Mail polling is paused; calendar reminders are checked above.
  }, 30000);
}

ipcMain.handle('test-mail-notif', async () => {
  localGoogleState.mailCounts.unreadTotal = (localGoogleState.mailCounts.unreadTotal || 0) + 1;
  localGoogleState.mailCounts.primary = (localGoogleState.mailCounts.primary || 0) + 1;
  const newMail = {
    id: 'm_' + Date.now(),
    from: 'Google Güvenlik Ekibi',
    subject: 'Yeni e-posta alındı: İki faktörlü güvenlik ve hesap özeti.',
    time: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
  };
  localGoogleState.latestMails = [newMail, ...(localGoogleState.latestMails || [])].slice(0, 10);
  saveGoogleSessionToDisk(localGoogleState);

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('google-data-update', localGoogleState);
    mainWindow.webContents.send('windows-notification', {
      id: 'notif_mail_' + Date.now(),
      app: 'Gmail',
      appId: 'com.google.gmail',
      targetUrl: 'https://mail.google.com/',
      logo: '',
      title: 'Google Mail (' + (localGoogleState.account || 'Gelen Kutusu') + ')',
      body: newMail.subject,
    });
  }
  return true;
});

ipcMain.handle('test-agenda-notif', async () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('windows-notification', {
      id: 'notif_agenda_' + Date.now(),
      app: 'Takvim',
      appId: 'twocode.calendar',
      logo: '',
      title: 'Ajanda Hatırlatıcısı',
      body: '15 dakika sonra: Haftalık Ekip Senkronizasyonu (14:30)',
    });
  }
  return true;
});

async function extractNativePathIconDataUri(rawPath) {
  try {
    if (!rawPath || !fs.existsSync(rawPath)) return null;
    let iconSourcePath = rawPath;
    if (/\.lnk$/i.test(rawPath)) {
      let resolvedTarget = '';
      try {
        const sl = shell.readShortcutLink(rawPath);
        const cleanIconPath = String(sl?.icon || '')
          .trim()
          .replace(/,\s*-?\d+\s*$/, '')
          .replace(/^"(.*)"$/, '$1');
        const cleanTargetPath = String(sl?.target || '')
          .trim()
          .replace(/^"(.*)"$/, '$1');
        if (cleanIconPath && fs.existsSync(cleanIconPath) && !/\.(lnk|url)$/i.test(cleanIconPath)) {
          resolvedTarget = cleanIconPath;
        } else if (cleanTargetPath && fs.existsSync(cleanTargetPath) && !/\.(lnk|url)$/i.test(cleanTargetPath)) {
          resolvedTarget = cleanTargetPath;
        }
      } catch {}
      // Never call app.getFileIcon directly on .lnk — Windows Shell returns a generic blank sheet icon
      if (!resolvedTarget) return null;
      iconSourcePath = resolvedTarget;
    }

    if (/\.(ico|png|jpe?g|webp|bmp)$/i.test(iconSourcePath)) {
      try {
        const directImg = nativeImage.createFromPath(iconSourcePath);
        if (directImg && !directImg.isEmpty()) {
          return directImg.toDataURL();
        }
      } catch {}
    }

    const icon = await app.getFileIcon(iconSourcePath, { size: 'normal' });
    if (!icon || icon.isEmpty()) return null;
    return icon.toDataURL();
  } catch {
    return null;
  }
}

ipcMain.handle('get-file-icon', async (_event, filePath) => {
  return await extractNativePathIconDataUri(filePath);
});

const appLogoCache = new Map();
const appLogoInFlight = new Map();
let startMenuLnkCache = null;
let startMenuLnkCachedAt = 0;
const START_MENU_CACHE_TTL_MS = 5 * 60 * 1000;

const APP_ICON_ALIASES = {
  'visual studio code': ['code', 'visual studio code'],
  vscode: ['code', 'visual studio code'],
  'google chrome': ['chrome', 'google chrome'],
  'microsoft edge': ['msedge', 'microsoft edge'],
  'telegram desktop': ['telegram', 'telegram desktop'],
  'g-helper': ['ghelper', 'g-helper'],
  ghelper: ['ghelper', 'g-helper'],
  'nvidia app': ['nvidia app', 'nvidia overlay', 'nvcontainer'],
  nvidia: ['nvidia app', 'nvidia overlay', 'nvcontainer'],
  'windows security': ['securityhealthsystray'],
  'windows defender': ['securityhealthsystray'],
  'dosya yöneticisi': ['explorer'],
  'file explorer': ['explorer'],
  'windows powershell': ['powershell', 'windows powershell'],
  powershell: ['powershell', 'pwsh'],
};

function getStartMenuShortcuts() {
  if (Array.isArray(startMenuLnkCache) && Date.now() - startMenuLnkCachedAt < START_MENU_CACHE_TTL_MS) {
    return startMenuLnkCache;
  }
  const results = [];
  const roots = [
    process.env.APPDATA ? path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs') : '',
    process.env.ProgramData ? path.join(process.env.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs') : '',
  ].filter(Boolean);

  const walk = (dir, depth) => {
    if (depth > 4) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath, depth + 1);
      } else if (entry.isFile() && /\.lnk$/i.test(entry.name)) {
        let appIdLower = '';
        let toastActivatorClsid = '';
        let exeName = '';
        try {
          const sl = shell.readShortcutLink(fullPath);
          appIdLower = String(sl?.appUserModelId || '').trim().toLowerCase();
          toastActivatorClsid = String(sl?.toastActivatorClsid || '').trim();
          exeName = extractExecutableNameFromShortcut({ target: sl?.target, args: sl?.args });
        } catch {}
        results.push({
          nameLower: entry.name.replace(/\.lnk$/i, '').toLowerCase(),
          appIdLower,
          toastActivatorClsid,
          exeName,
          path: fullPath,
        });
      }
    }
  };

  for (const root of roots) walk(root, 0);
  startMenuLnkCache = results;
  startMenuLnkCachedAt = Date.now();
  return results;
}

function buildAppLogoCandidates(appName, appId) {
  const genericNames = new Set(['windows', 'notification', 'bildirim', 'sistem', 'system', 'app', 'unknown']);
  const candidates = [];
  const push = (val) => {
    const clean = String(val || '').trim();
    if (!clean || clean.length < 2) return;
    if (!candidates.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      candidates.push(clean);
    }
  };

  if (appId && !/^twocode\./i.test(appId) && !/^com\.google\.gmail$/i.test(appId)) {
    const idTail = appId.replace(/\.exe$/i, '').split(/[!\\/.]/).pop();
    if (idTail && idTail.toLowerCase() !== 'app') push(idTail);
    const idClean = appId.replace(/^electron\.app\./i, '');
    if (idClean && !idClean.includes('!')) push(idClean);
  }

  const lowerName = String(appName || '').trim().toLowerCase();
  if (appName && !genericNames.has(lowerName)) {
    push(appName);
    push(appName.replace(/\s+/g, ''));
    const aliases = APP_ICON_ALIASES[lowerName];
    if (Array.isArray(aliases)) {
      aliases.forEach(push);
    }
  }
  return candidates;
}

function resolveAppLogoViaPowerShell(appName, appId, candidates) {
  return new Promise((resolve) => {
    const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$appName = [string]$env:TWOCODE_APP_NAME
$appId = [string]$env:TWOCODE_APP_ID
$cands = @(([string]$env:TWOCODE_APP_CANDIDATES) -split '\\|' | Where-Object { $_ -and $_.Length -ge 2 })

$procs = Get-Process
$genericTitleHosts = @('antigravity', 'code', 'cursor', 'windsurf', 'devenv', 'chrome', 'msedge', 'firefox', 'brave', 'opera', 'vivaldi', 'arc', 'explorer', 'powershell', 'pwsh', 'cmd', 'windowsterminal')
foreach ($cand in $cands) {
  $low = $cand.ToLowerInvariant()
  $m = $procs | Where-Object {
    $pName = $_.ProcessName.ToLowerInvariant()
    $_.Path -and (
      $pName -eq $low -or
      ($low.Length -ge 4 -and $pName.Contains($low)) -or
      ($_.MainWindowTitle -and $low.Length -ge 4 -and ($genericTitleHosts -notcontains $pName) -and $_.MainWindowTitle.ToLowerInvariant().Contains($low))
    )
  } | Select-Object -First 1
  if ($null -ne $m -and $m.Path -and (Test-Path -LiteralPath $m.Path)) {
    Write-Output ('PATH:' + $m.Path)
    exit 0
  }
}

$pfn = ''
if ($appId -match '^([^!]+)!') {
  $pfn = $Matches[1]
}
if (-not $pfn -and $cands.Count -gt 0) {
  $startApps = Get-StartApps
  foreach ($cand in $cands) {
    $low = $cand.ToLowerInvariant()
    $sa = $startApps | Where-Object {
      ($_.AppID -and $_.AppID.ToLowerInvariant() -eq $appId.ToLowerInvariant()) -or
      ($_.Name -and $_.Name.ToLowerInvariant() -eq $low) -or
      ($_.Name -and $low.Length -ge 4 -and $_.Name.ToLowerInvariant().Contains($low))
    } | Select-Object -First 1
    if ($null -ne $sa -and $sa.AppID) {
      if ($sa.AppID -match '^[A-Za-z]:\\\\' -and (Test-Path -LiteralPath $sa.AppID)) {
        Write-Output ('PATH:' + $sa.AppID)
        exit 0
      }
      if ($sa.AppID -match '^([^!]+)!') {
        $pfn = $Matches[1]
        break
      }
    }
  }
}

if ($pfn) {
  $pkg = Get-AppxPackage | Where-Object { $_.PackageFamilyName -eq $pfn } | Select-Object -First 1
  if ($null -ne $pkg -and $pkg.InstallLocation) {
    $manifestPath = Join-Path $pkg.InstallLocation 'AppxManifest.xml'
    if (Test-Path -LiteralPath $manifestPath) {
      [xml]$xml = Get-Content -LiteralPath $manifestPath -Raw
      $ns = New-Object System.Xml.XmlNamespaceManager($xml.NameTable)
      $ns.AddNamespace('m', 'http://schemas.microsoft.com/appx/manifest/foundation/windows10')
      $ns.AddNamespace('uap', 'http://schemas.microsoft.com/appx/manifest/uap/windows10')
      $vis = $xml.SelectSingleNode('//uap:VisualElements', $ns)
      $logoRel = ''
      if ($null -ne $vis) {
        $logoRel = $vis.GetAttribute('Square44x44Logo')
        if (-not $logoRel) { $logoRel = $vis.GetAttribute('Square150x150Logo') }
      }
      if (-not $logoRel) {
        $logoNode = $xml.SelectSingleNode('//m:Properties/m:Logo', $ns)
        if ($null -ne $logoNode) { $logoRel = $logoNode.InnerText }
      }
      if ($logoRel) {
        $full = Join-Path $pkg.InstallLocation $logoRel
        $dir = Split-Path $full -Parent
        $base = [System.IO.Path]::GetFileNameWithoutExtension($full)
        $ext = [System.IO.Path]::GetExtension($full)
        $files = @(Get-ChildItem -LiteralPath $dir -Filter "$base*$ext" | Where-Object { $_.Name -notmatch 'contrast-' })
        $pick = $files | Where-Object { $_.Name -match 'scale-200|targetsize-48' } | Select-Object -First 1
        if ($null -eq $pick) { $pick = $files | Where-Object { $_.Name -match 'scale-150|scale-100|targetsize-32' } | Select-Object -First 1 }
        if ($null -eq $pick) { $pick = $files | Select-Object -First 1 }
        if ($null -ne $pick -and (Test-Path -LiteralPath $pick.FullName)) {
          $bytes = [System.IO.File]::ReadAllBytes($pick.FullName)
          if ($bytes.Length -gt 0 -and $bytes.Length -le 524288) {
            $mime = if ($ext -ieq '.jpg' -or $ext -ieq '.jpeg') { 'image/jpeg' } else { 'image/png' }
            Write-Output ("DATA:data:$mime;base64," + [Convert]::ToBase64String($bytes))
            exit 0
          }
        }
      }
    }
  }
}
`;
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
      {
        timeout: 5500,
        windowsHide: true,
        env: {
          ...process.env,
          TWOCODE_APP_NAME: appName,
          TWOCODE_APP_ID: appId,
          TWOCODE_APP_CANDIDATES: candidates.join('|'),
        },
      },
      async (err, stdout) => {
        if (err || !stdout) return resolve(null);
        const line = String(stdout).split(/\r?\n/).map((l) => l.trim()).find((l) => l.startsWith('PATH:') || l.startsWith('DATA:'));
        if (!line) return resolve(null);
        if (line.startsWith('DATA:')) return resolve(line.slice(5));
        if (line.startsWith('PATH:')) {
          const exePath = line.slice(5);
          try {
            if (exePath && fs.existsSync(exePath)) {
              const icon = await app.getFileIcon(exePath, { size: 'normal' });
              return resolve(icon ? icon.toDataURL() : null);
            }
          } catch {}
        }
        resolve(null);
      }
    );
  });
}

function resolveKnownFolderAppIdPath(appId) {
  const raw = String(appId || '').trim();
  if (!raw) return '';
  if (/^[a-zA-Z]:[/\\]/.test(raw)) return raw;
  const match = raw.match(/^(\{[0-9a-fA-F-]{36}\})[/\\](.+)$/);
  if (!match) return '';
  const guid = match[1].toUpperCase();
  const rel = match[2];
  const winDir = process.env.SystemRoot || 'C:\\Windows';
  const knownFolders = {
    '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}': path.join(winDir, 'System32'),
    '{D65231B0-B2F1-4857-A4CE-A8E7C6EA7D27}': path.join(winDir, 'SysWOW64'),
    '{F38BF404-1D43-42F2-9305-67DE0B28FC23}': winDir,
    '{6D809377-6AF0-444B-8957-A3773F02200E}': process.env.ProgramFiles || 'C:\\Program Files',
    '{905E63B6-C1BF-494E-B29C-65B732D3D21A}': process.env.ProgramFiles || 'C:\\Program Files',
    '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}': process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
  };
  const base = knownFolders[guid];
  return base ? path.join(base, rel) : '';
}

ipcMain.handle('resolve-app-logo', async (_event, payload) => {
  try {
    const appName = String(payload?.app || '').trim();
    const appId = String(payload?.appId || '').trim();
    if (/^(?:twocode\.|twocode-agent-|com\.bedo\.|com\.google\.gmail$)/i.test(appId)) {
      return null;
    }
    const cacheKey = `${appId}|${appName}`.toLowerCase();
    if (!cacheKey || cacheKey === '|') return null;

    const cached = appLogoCache.get(cacheKey);
    if (cached) {
      if (cached.dataUri) return cached.dataUri;
      if (Date.now() - cached.ts < 5 * 60 * 1000) return null;
    }

    if (appLogoInFlight.has(cacheKey)) {
      return await appLogoInFlight.get(cacheKey);
    }

    const promise = (async () => {
      const directExePath = resolveKnownFolderAppIdPath(appId);
      if (directExePath && fs.existsSync(directExePath)) {
        const dataUri = await extractNativePathIconDataUri(directExePath);
        if (dataUri) {
          setBoundedMapEntry(appLogoCache, cacheKey, { dataUri, ts: Date.now() }, CACHE_LIMITS.appLogoCache);
          return dataUri;
        }
      }

      const candidates = buildAppLogoCandidates(appName, appId);
      const lowerAppId = appId.toLowerCase();

      // 1. Fast Start Menu .lnk lookup (exact AppUserModelId first, then shortcut name)
      const shortcuts = getStartMenuShortcuts();
      let lnkMatch = lowerAppId
        ? shortcuts.find((s) => s.appIdLower && s.appIdLower === lowerAppId)
        : null;
      if (!lnkMatch) {
        for (const cand of candidates) {
          const low = cand.toLowerCase();
          lnkMatch = shortcuts.find((s) => s.nameLower === low);
          if (lnkMatch) break;
        }
      }
      if (!lnkMatch) {
        for (const cand of candidates) {
          const low = cand.toLowerCase();
          if (low.length < 4) continue;
          lnkMatch = shortcuts.find((s) => s.nameLower.includes(low) || low.includes(s.nameLower));
          if (lnkMatch) break;
        }
      }
      if (lnkMatch) {
        const dataUri = await extractNativePathIconDataUri(lnkMatch.path);
        if (dataUri) {
          setBoundedMapEntry(appLogoCache, cacheKey, { dataUri, ts: Date.now() }, CACHE_LIMITS.appLogoCache);
          return dataUri;
        }
      }

      if (candidates.length === 0) {
        setBoundedMapEntry(appLogoCache, cacheKey, { dataUri: null, ts: Date.now() }, CACHE_LIMITS.appLogoCache);
        return null;
      }

      // 2. Running process / UWP AppxManifest fallback
      const psResult = await resolveAppLogoViaPowerShell(appName, appId, candidates);
      setBoundedMapEntry(appLogoCache, cacheKey, { dataUri: psResult || null, ts: Date.now() }, CACHE_LIMITS.appLogoCache);
      return psResult || null;
    })();

    appLogoInFlight.set(cacheKey, promise);
    try {
      return await promise;
    } finally {
      appLogoInFlight.delete(cacheKey);
    }
  } catch {
    return null;
  }
});

function getGoogleSessionFilePath() {
  return path.join(app.getPath('userData'), 'google_session.json');
}

function loadSavedGoogleSession() {
  try {
    const sPath = getGoogleSessionFilePath();
    if (fs.existsSync(sPath)) {
      const data = JSON.parse(fs.readFileSync(sPath, 'utf8'));
      if (data && data.account) {
        localGoogleState.connected = true;
        localGoogleState.account = data.account;
        localGoogleState.lastUpdated = data.lastUpdated || Date.now();
        if (data.mailCounts) {
          localGoogleState.mailCounts = { ...localGoogleState.mailCounts, ...data.mailCounts };
        }
        if (Array.isArray(data.agenda)) {
          localGoogleState.agenda = data.agenda;
        }
        if (Array.isArray(data.latestMails)) {
          localGoogleState.latestMails = data.latestMails;
        }
        userSettings.googleConnected = true;
        userSettings.googleEmail = data.account;
        setTimeout(() => {
          startGoogleBackgroundWorker();
        }, 800);
      }
    }
  } catch {}
}

function completeGoogleConnection(email) {
  const cleanEmail = (email || '').trim();
  if (!cleanEmail) return localGoogleState;

  localGoogleState.connected = true;
  localGoogleState.account = cleanEmail;
  localGoogleState.lastUpdated = Date.now();
  userSettings.googleConnected = true;
  userSettings.googleEmail = cleanEmail;
  saveUserSettings();

  try {
    fs.writeFileSync(
      getGoogleSessionFilePath(),
      JSON.stringify(
        {
          account: cleanEmail,
          agenda: localGoogleState.agenda,
          mailCounts: localGoogleState.mailCounts,
          lastUpdated: Date.now(),
        },
        null,
        2
      ),
      'utf8'
    );
  } catch {}

  // Trigger background live Gmail & Calendar worker
  setTimeout(() => {
    startGoogleBackgroundWorker();
  }, 300);

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('google-data-update', localGoogleState);
    mainWindow.webContents.send('settings-updated', userSettings);
    mainWindow.webContents.send('windows-notification', {
      id: 'notif_g_' + Date.now(),
      app: 'Google',
      title: localGoogleState.account,
      body: 'Google hesabı başarıyla bağlandı. Mail ve Ajanda senkronize edildi.',
    });
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.webContents.send('google-data-update', localGoogleState);
    settingsWindow.webContents.send('settings-updated', userSettings);
  }
  return localGoogleState;
}

let googleAuthWindow = null;

ipcMain.handle('get-google-data', async () => {
  return localGoogleState;
});

ipcMain.handle('connect-google', async (_event, opts) => {
  const expectedEmail = (opts?.email || '').trim().toLowerCase();
  if (expectedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(expectedEmail)) {
    return { connected: false, message: 'INVALID_EMAIL' };
  }

  return new Promise((resolve) => {
    if (googleAuthWindow && !googleAuthWindow.isDestroyed()) {
      googleAuthWindow.focus();
      return resolve({ connected: false, message: 'ALREADY_OPEN' });
    }

    const FIREFOX_UA =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0';

    const authSession = session.fromPartition('persist:google_account_session');
    authSession.setUserAgent(FIREFOX_UA);

    // Strip Chromium client hints so Google sees standard Firefox without embedded Chromium checks
    try {
      authSession.webRequest.onBeforeSendHeaders((details, callback) => {
        const reqHeaders = { ...details.requestHeaders };
        delete reqHeaders['sec-ch-ua'];
        delete reqHeaders['sec-ch-ua-mobile'];
        delete reqHeaders['sec-ch-ua-platform'];
        delete reqHeaders['sec-ch-ua-model'];
        delete reqHeaders['sec-ch-ua-platform-version'];
        delete reqHeaders['sec-ch-ua-full-version'];
        delete reqHeaders['sec-ch-ua-full-version-list'];
        reqHeaders['User-Agent'] = FIREFOX_UA;
        callback({ cancel: false, requestHeaders: reqHeaders });
      });
    } catch (e) {}

    googleAuthWindow = new BrowserWindow({
      width: 520,
      height: 680,
      title: 'Google ile Giriş Yap - Bedo',
      parent: settingsWindow && !settingsWindow.isDestroyed() ? settingsWindow : undefined,
      modal: false,
      autoHideMenuBar: true,
      backgroundColor: '#ffffff',
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        partition: 'persist:google_account_session',
      },
    });

    googleAuthWindow.webContents.setUserAgent(FIREFOX_UA);

    googleAuthWindow.webContents.setWindowOpenHandler(({ url }) => {
      googleAuthWindow.loadURL(url);
      return { action: 'deny' };
    });

    const googleLoginUrl =
      'https://accounts.google.com/ServiceLogin?service=mail&continue=https://mail.google.com/mail/u/0/' +
      (expectedEmail ? `&login_hint=${encodeURIComponent(expectedEmail)}` : '');
    googleAuthWindow.loadURL(googleLoginUrl, { userAgent: FIREFOX_UA });

    let isResolved = false;

    const tryExtractAccountAndComplete = async () => {
      if (isResolved || !googleAuthWindow || googleAuthWindow.isDestroyed()) return;
      try {
        const currentUrl = googleAuthWindow.webContents.getURL() || '';
        if (
          !currentUrl.includes('/ServiceLogin') &&
          !currentUrl.includes('/identifier') &&
          !currentUrl.includes('/challenge')
        ) {
          // If on myaccount, redirect to mail to establish gmail cookies
          if (currentUrl.includes('myaccount.google.com')) {
            googleAuthWindow.loadURL('https://mail.google.com/mail/u/0/');
            return;
          }

          const detectedEmail = await googleAuthWindow.webContents.executeJavaScript(`
            (() => {
              try {
                if (location.hostname !== 'mail.google.com') return null;
                const labels = Array.from(document.querySelectorAll('[aria-label]'))
                  .map((el) => el.getAttribute('aria-label') || '')
                  .filter((label) => /google account|google hesab/i.test(label));
                for (const label of labels) {
                  const m = label.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}/);
                  if (m) return m[0];
                }
              } catch (e) {}
              return null;
            })()
          `);

          if (
            detectedEmail &&
            currentUrl.includes('mail.google.com') &&
            (!expectedEmail || detectedEmail.toLowerCase() === expectedEmail)
          ) {
            isResolved = true;
            const res = completeGoogleConnection(detectedEmail);
            setTimeout(() => {
              if (googleAuthWindow && !googleAuthWindow.isDestroyed()) {
                googleAuthWindow.close();
              }
            }, 800);
            return resolve(res);
          } else if (detectedEmail && !currentUrl.includes('mail.google.com')) {
            googleAuthWindow.loadURL('https://mail.google.com/mail/u/0/');
          }
        }
      } catch (err) {}
    };

    const pollInterval = setInterval(tryExtractAccountAndComplete, 500);

    googleAuthWindow.webContents.on('did-finish-load', () => {
      tryExtractAccountAndComplete();
    });

    googleAuthWindow.webContents.on('did-navigate', tryExtractAccountAndComplete);
    googleAuthWindow.webContents.on('did-navigate-in-page', tryExtractAccountAndComplete);

    googleAuthWindow.on('closed', () => {
      clearInterval(pollInterval);
      googleAuthWindow = null;
      if (!isResolved) {
        resolve(localGoogleState);
      }
    });
  });
});

ipcMain.handle('disconnect-google', async () => {
  localGoogleState.connected = false;
  localGoogleState.account = '';
  localGoogleState.lastUpdated = Date.now();
  userSettings.googleConnected = false;
  userSettings.googleEmail = '';
  saveUserSettings();

  try {
    const sPath = getGoogleSessionFilePath();
    if (fs.existsSync(sPath)) fs.unlinkSync(sPath);
  } catch {}

  if (gmailPollTimer) {
    clearInterval(gmailPollTimer);
    gmailPollTimer = null;
  }

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('google-data-update', localGoogleState);
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.webContents.send('google-data-update', localGoogleState);
  }
  return localGoogleState;
});

// Translation helper via MyMemory free API
function translateTextMyMemory(text, from = 'tr', to = 'en') {
  return new Promise((resolve) => {
    if (!text || !text.trim()) return resolve('');
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.trim())}&langpair=${from}|${to}`;
    https
      .get(url, { timeout: 5000 }, (res) => {
        let b = '';
        res.on('data', (c) => (b += c));
        res.on('end', () => {
          try {
            const j = JSON.parse(b);
            if (j?.responseData?.translatedText) {
              return resolve(j.responseData.translatedText);
            }
          } catch {}
          resolve('');
        });
      })
      .on('error', () => resolve(''));
  });
}

// Google Gemini API query
function httpsPostJson(urlStr, headers, bodyStr, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const req = https.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: parsed.pathname + parsed.search,
        method: 'POST',
        family: 4,
        headers: {
          ...headers,
          'Content-Length': Buffer.byteLength(bodyStr, 'utf8'),
        },
        timeout: timeoutMs,
      },
      (res) => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => resolve({ status: res.statusCode || 0, statusText: res.statusMessage || '', body: data }));
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('TIMEOUT'));
    });
    req.on('error', reject);
    req.write(bodyStr);
    req.end();
  });
}

function httpsGetJsonIpv4(urlStr, headers = {}, timeoutMs = 4500) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const req = https.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: parsed.pathname + parsed.search,
        method: 'GET',
        family: 4,
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          const status = res.statusCode || 0;
          try {
            resolve({ ok: status >= 200 && status < 300, status, json: JSON.parse(data) });
          } catch {
            resolve({ ok: false, status, json: null });
          }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('TIMEOUT')));
    req.on('error', reject);
    req.end();
  });
}

function httpsStreamSseIpv4(urlStr, headers, bodyStr, onEventJson, firstByteTimeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    let settled = false;
    let idleTimer = null;
    const armTimer = (ms) => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          req.destroy(new Error('TIMEOUT'));
          reject(new Error('TIMEOUT'));
        }
      }, ms);
    };

    const req = https.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: parsed.pathname + parsed.search,
        method: 'POST',
        family: 4,
        headers: {
          ...headers,
          'Content-Length': Buffer.byteLength(bodyStr, 'utf8'),
        },
      },
      (res) => {
        const status = res.statusCode || 0;
        res.setEncoding('utf8');

        if (status < 200 || status >= 300) {
          let errRaw = '';
          res.on('data', (chunk) => {
            armTimer(8000);
            errRaw += chunk;
          });
          res.on('end', () => {
            if (idleTimer) clearTimeout(idleTimer);
            if (settled) return;
            settled = true;
            let errJson = {};
            try { errJson = JSON.parse(errRaw); } catch {}
            resolve({ ok: false, status, errJson, errRaw });
          });
          return;
        }

        let buffer = '';
        armTimer(20000);
        res.on('data', (chunk) => {
          armTimer(20000);
          buffer += chunk;
          let idx;
          while ((idx = buffer.indexOf('\n')) !== -1) {
            const line = buffer.slice(0, idx).trim();
            buffer = buffer.slice(idx + 1);
            if (!line.startsWith('data:')) continue;
            const raw = line.slice(5).trim();
            if (!raw || raw === '[DONE]') continue;
            try {
              onEventJson(JSON.parse(raw));
            } catch {}
          }
        });
        res.on('end', () => {
          if (idleTimer) clearTimeout(idleTimer);
          if (settled) return;
          settled = true;
          const tail = buffer.trim();
          if (tail.startsWith('data:')) {
            const raw = tail.slice(5).trim();
            if (raw && raw !== '[DONE]') {
              try { onEventJson(JSON.parse(raw)); } catch {}
            }
          }
          resolve({ ok: true, status });
        });
        res.on('error', (err) => {
          if (idleTimer) clearTimeout(idleTimer);
          if (!settled) {
            settled = true;
            reject(err);
          }
        });
      }
    );

    armTimer(firstByteTimeoutMs);
    req.on('error', (err) => {
      if (idleTimer) clearTimeout(idleTimer);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    req.write(bodyStr);
    req.end();
  });
}

const _discoveredModelCache = new Map();
const MODEL_CACHE_TTL_MS = 15 * 60 * 1000;

const _parseVersionTuple = parseGeminiVersionTuple;
const _compareVersionTuples = compareGeminiVersionTuples;

const _modelCooldownUntil = new Map();

async function resolveGeminiModels(apiKey) {
  const cacheKey = `gemini:${String(apiKey || '').slice(-8)}`;
  const cached = _discoveredModelCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < MODEL_CACHE_TTL_MS) return cached.models;

  try {
    const allModels = [];
    let pageToken = '';
    for (let page = 0; page < 4; page += 1) {
      const qs = `pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
      const res = await httpsGetJsonIpv4(
        `https://generativelanguage.googleapis.com/v1beta/models?${qs}`,
        { 'x-goog-api-key': apiKey },
        4000
      );
      if (!res.ok || !res.json) break;
      if (Array.isArray(res.json.models)) allModels.push(...res.json.models);
      pageToken = res.json.nextPageToken || '';
      if (!pageToken) break;
    }

    if (allModels.length > 0) {
      const ranked = rankGeminiModels(allModels);
      _discoveredModelCache.set(cacheKey, { ts: Date.now(), models: ranked });
      return ranked;
    }
  } catch {}
  return [...DEFAULT_GEMINI_FALLBACK_CHAIN];
}

async function resolveClaudeModels(apiKey) {
  const cacheKey = `claude:${String(apiKey || '').slice(-8)}`;
  const cached = _discoveredModelCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < MODEL_CACHE_TTL_MS) return cached.models;

  const fallback = ['claude-fable-5-2', 'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'];
  try {
    const res = await httpsGetJsonIpv4(
      'https://api.anthropic.com/v1/models?limit=50',
      { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      4000
    );
    if (res.ok && res.json) {
      const candidates = [];
      for (const m of res.json?.data || []) {
        const id = String(m?.id || '').trim();
        const low = id.toLowerCase();
        if (!low.startsWith('claude-')) continue;
        const ver = _parseVersionTuple(low);
        const tier = low.includes('fable') ? 5 : low.includes('opus') ? 4 : low.includes('sonnet') ? 3 : low.includes('haiku') ? 2 : 1;
        candidates.push({ id, ver, tier });
      }
      candidates.sort((x, y) => _compareVersionTuples(x.ver, y.ver) || y.tier - x.tier);
      const ranked = [...new Set(candidates.slice(0, 4).map((c) => c.id))];
      if (ranked.length > 0) {
        _discoveredModelCache.set(cacheKey, { ts: Date.now(), models: ranked });
        return ranked;
      }
    }
  } catch {}
  return fallback;
}

async function resolveOpenAiModels(apiKey) {
  const cacheKey = `openai:${String(apiKey || '').slice(-8)}`;
  const cached = _discoveredModelCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < MODEL_CACHE_TTL_MS) return cached.models;

  const fallback = ['gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6-astra', 'gpt-6-sol'];
  try {
    const res = await httpsGetJsonIpv4(
      'https://api.openai.com/v1/models',
      { Authorization: `Bearer ${apiKey}` },
      4000
    );
    if (res.ok && res.json) {
      const excluded = ['audio', 'realtime', 'transcribe', 'tts', 'image', 'embedding', 'whisper', 'dall-e', 'moderation'];
      const candidates = [];
      for (const m of res.json?.data || []) {
        const id = String(m?.id || '').trim();
        const low = id.toLowerCase();
        if (!low.startsWith('gpt-') || excluded.some((bad) => low.includes(bad))) continue;
        const ver = _parseVersionTuple(low);
        const tier = low.includes('astra') ? 5 : low.includes('sol') ? 4 : low.includes('pro') ? 3 : 2;
        candidates.push({ id, ver, tier });
      }
      candidates.sort((x, y) => _compareVersionTuples(x.ver, y.ver) || y.tier - x.tier);
      const ranked = [...new Set(candidates.slice(0, 4).map((c) => c.id))];
      if (ranked.length > 0) {
        _discoveredModelCache.set(cacheKey, { ts: Date.now(), models: ranked });
        return ranked;
      }
    }
  } catch {}
  return fallback;
}

const _lastWorkingModel = { gemini: '', claude: '', openai: '' };

function _extractEffectiveSearchQuery(question, historyTurns = []) {
  const latest = String(question || '').trim();
  if (latest.length < 28 && Array.isArray(historyTurns) && historyTurns.length > 0) {
    const prevSubstantive = [...historyTurns]
      .reverse()
      .find((t) => String(t.userText || '').trim().length >= 8);
    if (prevSubstantive) {
      return `${prevSubstantive.userText} ${latest}`.trim();
    }
  }
  return latest;
}

function _shouldRetrieveWebContext(question, historyTurns = []) {
  const effective = _extractEffectiveSearchQuery(question, historyTurns).toLowerCase();
  if (effective.length < 4) return false;
  // Skip pure greetings, short acknowledgements, or code snippets
  if (/^(merhaba|selam|slm|naber|nasılsın|teşekkürler|sağol|tamam|evet|hayır|hi|hello|thanks)\b[!?.]*$/i.test(effective)) {
    return false;
  }
  if (/```|function\s+\w+|const\s+\w+\s*=|import\s+.+from\s+|def\s+\w+\(/.test(effective)) {
    return false;
  }
  // Trigger for factual, real-time, version, price, weather, sports, entity, or question queries
  return /(son\b|en yeni|güncel|çıkan|sürüm|model|versiyon|fiyat|kur\b|dolar|euro|sterlin|altın|bitcoin|btc|eth|kripto|bist|hisse|asgari|enflasyon|hava\b|derece|yağmur|maç|skor|puan|haber|bugün|dün|bu yıl|2025|2026|kimdir|kim\b|nedir|nerede|ne zaman|kaç\b|listesi|sırayla|neymiş|araştır|latest|current|price|weather|version|release|who is|what is|\?)/i.test(effective);
}

async function fetchLiveFxAndCryptoIpv4(queryText) {
  const q = String(queryText || '');
  const blocks = [];
  if (/(dolar|euro|sterlin|usd|eur|gbp|döviz|kur\b|kaç\s*tl)/i.test(q)) {
    try {
      const res = await httpsGetJsonIpv4('https://open.er-api.com/v6/latest/USD', {}, 2200);
      const rates = res.ok ? res.json?.rates : null;
      if (rates?.TRY) {
        const usdTry = Number(rates.TRY).toFixed(2);
        const eurTry = rates.EUR ? (Number(rates.TRY) / Number(rates.EUR)).toFixed(2) : null;
        const gbpTry = rates.GBP ? (Number(rates.TRY) / Number(rates.GBP)).toFixed(2) : null;
        const parts = [`1 USD = ${usdTry} TL`];
        if (eurTry) parts.push(`1 EUR = ${eurTry} TL`);
        if (gbpTry) parts.push(`1 GBP = ${gbpTry} TL`);
        blocks.push(`[ANLIK DÖVİZ KURLARI]: ${parts.join(' | ')}`);
      }
    } catch {}
  }
  if (/(bitcoin|\bbtc\b|ethereum|\beth\b|kripto)/i.test(q)) {
    try {
      const [btc, eth] = await Promise.all([
        httpsGetJsonIpv4('https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT', {}, 1800),
        httpsGetJsonIpv4('https://api.binance.com/api/v3/ticker/price?symbol=ETHUSDT', {}, 1800),
      ]);
      const parts = [];
      if (btc.ok && btc.json?.price) parts.push(`BTC = $${Number(btc.json.price).toLocaleString('en-US', { maximumFractionDigits: 0 })}`);
      if (eth.ok && eth.json?.price) parts.push(`ETH = $${Number(eth.json.price).toLocaleString('en-US', { maximumFractionDigits: 0 })}`);
      if (parts.length) blocks.push(`[ANLIK KRİPTO FİYATLARI]: ${parts.join(' | ')}`);
    } catch {}
  }
  return blocks.length ? `${blocks.join('\n')}\n` : '';
}

async function fetchLiveWeatherIpv4(queryText) {
  const q = String(queryText || '');
  if (!/(hava\s+nasıl|hava\s+durumu|kaç\s+derece|yağmur\s+yağacak|weather)/i.test(q)) return '';
  try {
    const cityMatch = /\b(istanbul|ankara|izmir|bursa|antalya|adana|konya|gaziantep|kayseri|mersin|eskişehir|samsun|trabzon|diyarbakır|erzurum|london|berlin|new york|paris)\b/i.exec(q);
    const city = cityMatch ? cityMatch[1] : 'Istanbul';
    const geo = await httpsGetJsonIpv4(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=tr&format=json`,
      {},
      1800
    );
    const loc = geo.ok ? geo.json?.results?.[0] : null;
    if (!loc) return '';
    const wx = await httpsGetJsonIpv4(
      `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,apparent_temperature,wind_speed_10m,weather_code&timezone=auto`,
      {},
      1800
    );
    const cur = wx.ok ? wx.json?.current : null;
    if (!cur) return '';
    return `[ANLIK HAVA DURUMU — ${loc.name}]: Sıcaklık ${cur.temperature_2m}°C (Hissedilen ${cur.apparent_temperature}°C), Rüzgar ${cur.wind_speed_10m} km/s\n`;
  } catch {
    return '';
  }
}

async function fetchWikipediaSnippetsIpv4(queryText, isTr) {
  try {
    const host = isTr ? 'tr.wikipedia.org' : 'en.wikipedia.org';
    const cleanQ = String(queryText || '').replace(/\b(nedir|kimdir|ne zaman|kaç|hangi|sırayla|izlemem|lazım|2026)\b/gi, ' ').replace(/\s+/g, ' ').trim();
    if (cleanQ.length < 3) return [];
    const res = await httpsGetJsonIpv4(
      `https://${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleanQ)}&srlimit=2&format=json`,
      { 'User-Agent': 'BedoDesktopAssistant/1.0' },
      1800
    );
    const hits = res.ok ? res.json?.query?.search || [] : [];
    return hits
      .map((h) => {
        const snip = String(h?.snippet || '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim();
        return snip ? `- [Wikipedia: ${h.title}] ${snip}` : '';
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

function fetchSingleRssIpv4(q, isTr) {
  const hl = isTr ? 'hl=tr&gl=TR&ceid=TR:tr' : 'hl=en-US&gl=US&ceid=US:en';
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&${hl}`;
  return new Promise((resolve) => {
    try {
      const parsed = new URL(url);
      const req = https.request(
        {
          hostname: parsed.hostname,
          port: 443,
          path: parsed.pathname + parsed.search,
          method: 'GET',
          family: 4,
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
          timeout: 1800,
        },
        (res) => {
          let xml = '';
          res.setEncoding('utf8');
          res.on('data', (c) => { if (xml.length < 56000) xml += c; });
          res.on('end', () => {
            const items = [];
            const itemRe = /<item>([\s\S]*?)<\/item>/gi;
            let m;
            while ((m = itemRe.exec(xml)) !== null && items.length < 6) {
              const block = m[1];
              const title = (/<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>|<title>([\s\S]*?)<\/title>/i.exec(block) || [])[1]
                || (/<title>([\s\S]*?)<\/title>/i.exec(block) || [])[2] || '';
              const desc = (/<description><!\[CDATA\[([\s\S]*?)\]\]><\/description>|<description>([\s\S]*?)<\/description>/i.exec(block) || [])[1]
                || (/<description>([\s\S]*?)<\/description>/i.exec(block) || [])[2] || '';
              const pub = (/<pubDate>([\s\S]*?)<\/pubDate>/i.exec(block) || [])[1] || '';
              const cleanTitle = title.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/<[^>]+>/g, '').trim();
              const cleanDesc = desc
                .replace(/&lt;/g, '<')
                .replace(/&gt;/g, '>')
                .replace(/&amp;/g, '&')
                .replace(/&nbsp;/g, ' ')
                .replace(/<[^>]+>/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
              if (cleanTitle) {
                const snippet = cleanDesc && cleanDesc !== cleanTitle ? ` — ${cleanDesc.slice(0, 180)}` : '';
                items.push(`- ${cleanTitle}${pub ? ` (${pub.trim()})` : ''}${snippet}`);
              }
            }
            resolve(items);
          });
        }
      );
      req.on('timeout', () => { req.destroy(); resolve([]); });
      req.on('error', () => resolve([]));
      req.end();
    } catch {
      resolve([]);
    }
  });
}

const {
  httpsRequestTextIpv4,
  _extractDomainLabel,
  _executeAgentWebSearch,
  _executeAgentReadWebpage,
  sanitizeModelAnswer,
  _wrapDelta,
  GEMINI_AGENT_FUNCTION_DECLARATIONS,
} = createWebRagEngine({
  getLanguage: () => userSettings.language,
  fetchLiveFxAndCryptoIpv4,
  fetchLiveWeatherIpv4,
  httpsGetJsonIpv4,
});

const {
  callGeminiApi,
  callClaudeApi,
  callOpenAiApi,
  getLocalSmartReply,
} = createLlmClient({
  getLanguage: () => userSettings.language,
  httpsStreamSseIpv4,
  httpsRequestTextIpv4,
  resolveGeminiModels,
  resolveClaudeModels,
  resolveOpenAiModels,
  GEMINI_AGENT_FUNCTION_DECLARATIONS,
  _executeAgentWebSearch,
  _executeAgentReadWebpage,
  _extractDomainLabel,
  sanitizeModelAnswer,
  _wrapDelta,
  isGeminiAuthError,
  isGeminiModelUnavailableError,
  PREFERRED_FAST_GEMINI,
  _lastWorkingModel,
  _modelCooldownUntil,
  loadUserMemoryContextForPrompt,
  getLocalRagEnvOverrides,
  executeLocalRagSearch,
  trMain,
});

ipcMain.handle('validate-api-key', async (_event, payload = {}) => {
  const provider = String(payload?.provider || 'gemini').toLowerCase();
  const key = String(payload?.apiKey || '').trim();
  if (!key || key.length < 10) {
    return { ok: false, reason: 'invalid' };
  }
  try {
    let res;
    if (provider === 'openai' || provider === 'codex') {
      res = await fetch('https://api.openai.com/v1/models', {
        method: 'GET',
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(8000),
      });
    } else if (provider === 'claude' || provider === 'anthropic') {
      res = await fetch('https://api.anthropic.com/v1/models?limit=1', {
        method: 'GET',
        headers: {
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
        },
        signal: AbortSignal.timeout(8000),
      });
    } else {
      res = await net.fetch(
        'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',
        {
          method: 'GET',
          headers: { 'x-goog-api-key': key },
          signal: AbortSignal.timeout(8000),
        }
      );
    }
    if (res.ok) return { ok: true, status: res.status };
    let detail = '';
    try {
      const json = await res.json();
      detail = String(json?.error?.message || json?.message || '').trim();
    } catch {}
    if (res.status === 429) {
      return { ok: true, status: res.status };
    }
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      return { ok: false, reason: 'invalid', status: res.status, detail };
    }
    return { ok: false, reason: 'invalid', status: res.status, detail };
  } catch (err) {
    return { ok: false, reason: 'network', detail: err?.message || '' };
  }
});

ipcMain.handle('notes:transform', async (_event, payload = {}) => {
  const { text, mode, lang } = payload || {};
  return transformNoteWithAi({
    text,
    mode,
    lang: lang || userSettings.language || 'en',
    userSettings,
    env: process.env,
    calls: {
      gemini: callGeminiApi,
      openai: callOpenAiApi,
      claude: callClaudeApi,
    },
  });
});

ipcMain.handle('ask-robo', async (_event, payload = {}) => {
  const { question, provider, mode, sessionId: requestedSessionId } = payload || {};
  const q = (question || '').trim();
  if (!q) return { text: 'Lütfen bir soru veya metin girin.' };
  if (requestedSessionId && typeof requestedSessionId === 'string') {
    activeBedoSessionId = requestedSessionId;
    explicitBedoSession = true;
    activeLiveBedoTurnId = null;
  }

  const hasAnyConfiguredKey = Boolean(
    (userSettings.geminiApiKey || process.env.GEMINI_API_KEY || '').trim() ||
    (userSettings.codexApiKey || userSettings.openaiApiKey || process.env.OPENAI_API_KEY || '').trim() ||
    (userSettings.claudeApiKey || process.env.ANTHROPIC_API_KEY || '').trim()
  );

  // Mode: Translate — only use free MyMemory fallback when no LLM API key is configured
  if (
    !hasAnyConfiguredKey &&
    (mode === 'Translate' ||
      q.toLowerCase().startsWith('çevir:') ||
      q.toLowerCase().startsWith('translate:'))
  ) {
    const textToTranslate = q.replace(/^(çevir|translate):\s*/i, '');
    const isTurkish =
      /[çğıöşü]/i.test(textToTranslate) ||
      /^(merhaba|naber|nasılsın|bugün|evet|hayır|kitap|masa|gideceğiz|güzel)/i.test(textToTranslate);
    const from = isTurkish ? 'tr' : 'en';
    const to = isTurkish ? 'en' : 'tr';
    const translated = await translateTextMyMemory(textToTranslate, from, to);
    if (translated) {
      const replyText = `Çeviri (${from.toUpperCase()} → ${to.toUpperCase()}):\n${translated}`;
      appendBedoChatEntry({ userText: q, assistantText: replyText, provider: 'Çeviri', source: 'text' });
      return { text: replyText };
    }
  }

  // Route only to the provider selected in Robo. Never disguise API failures as AI answers.
  const lang = userSettings.language;
  const selected = String(provider || 'Claude').toLowerCase();
  const providers = {
    claude: {
      label: 'Claude',
      enabled: userSettings.claudeEnabled !== false,
      key: userSettings.claudeApiKey || process.env.ANTHROPIC_API_KEY,
      call: callClaudeApi,
      setup: trMain(lang, 'roboSetupClaude'),
    },
    codex: {
      label: 'OpenAI',
      enabled: userSettings.codexEnabled !== false,
      key: userSettings.codexApiKey || userSettings.openaiApiKey || process.env.OPENAI_API_KEY,
      call: callOpenAiApi,
      setup: trMain(lang, 'roboSetupCodex'),
    },
    gemini: {
      label: 'Gemini',
      enabled: userSettings.geminiEnabled !== false,
      key: userSettings.geminiApiKey || process.env.GEMINI_API_KEY,
      call: callGeminiApi,
      setup: trMain(lang, 'roboSetupGemini'),
    },
  };
  const selectedProvider = selected.includes('claude')
    ? providers.claude
    : selected.includes('codex') || selected.includes('openai')
    ? providers.codex
    : selected.includes('gemini')
    ? providers.gemini
    : null;

  if (!selectedProvider) {
    return { error: trMain(lang, 'roboUnsupportedProvider') };
  }
  if (!selectedProvider.enabled) {
    return { error: trMain(lang, 'roboProviderDisabled', { provider: selectedProvider.label }) };
  }
  if (!selectedProvider.key) {
    const localReply = getLocalSmartReply(q, mode);
    if (localReply) {
      appendBedoChatEntry({ userText: q, assistantText: localReply, provider: 'Bedo', source: 'text' });
      return { text: localReply, provider: 'Robo' };
    }
    return { error: trMain(lang, 'roboMissingApiKey', { provider: selectedProvider.label, setup: selectedProvider.setup }) };
  }

  const sessionId = ensureActiveBedoSessionId();
  broadcastBedoChatSync({
    type: 'turn-start',
    sessionId,
    userText: q,
    provider: selectedProvider.label,
  });

  try {
    const historyTurns = getCleanSessionTurns(sessionId, 6);
    const effectiveQuestion =
      mode === 'Translate' && !/^(çevir|translate):/i.test(q)
        ? `Şu metni doğal ve akıcı şekilde çevir (Türkçe ise İngilizceye, yabancı dilde ise Türkçeye): ${q}`
        : q;
    // Adaptive 45fps word-boundary stream pacer so coarse SSE packets glide word-by-word like Claude/Gemini
    // instead of dumping 600+ characters onto the screen in a single frame.
    let targetStreamText = '';
    let shownLen = 0;
    let streamDone = false;
    let finishResolve = null;
    let finishDeadline = 0;
    const emitSlice = (len) => {
      shownLen = len;
      broadcastBedoChatSync({
        type: 'turn-stream',
        sessionId,
        userText: q,
        assistantText: targetStreamText.slice(0, shownLen),
        provider: selectedProvider.label,
      });
    };
    const nextBoundaryIndex = (full, fromIdx, stepChars) => {
      let idx = Math.min(full.length, fromIdx + stepChars);
      // Hold before an in-progress Markdown link [label](url) until its closing ')' arrives in SSE,
      // then emit the entire [label](url) atomically so partial "[Hürr" syntax never flashes on screen.
      const openBr = full.lastIndexOf('[', idx);
      if (openBr !== -1 && idx >= openBr && idx - openBr < 180) {
        const rest = full.slice(openBr);
        const completeLink = /^\[[^\]]+\]\(https?:\/\/(?:[^\s()]+|\([^\s()]*\))+\)/.exec(rest);
        if (completeLink) {
          const endOfLink = openBr + completeLink[0].length;
          if (idx < endOfLink) return endOfLink;
        } else if (!streamDone && /^\[[^\]]*(?:\]\([^\s)]*)?$/.test(rest) && rest.length < 260) {
          return openBr;
        }
      }
      if (idx >= full.length) return full.length;
      // Snap forward up to 9 chars to end of current word
      for (let k = idx; k < Math.min(full.length, idx + 9); k += 1) {
        const ch = full[k];
        if (ch === ' ' || ch === '\n' || ch === '\t') return k + 1;
      }
      return idx;
    };
    const pacerTimer = setInterval(() => {
      const total = targetStreamText.length;
      if (shownLen < total) {
        const backlog = total - shownLen;
        let step = Math.max(4, Math.min(20, Math.ceil(backlog / 13)));
        if (streamDone && finishDeadline) {
          const remTicks = Math.max(1, Math.ceil((finishDeadline - Date.now()) / 22));
          step = Math.max(step, Math.ceil(backlog / remTicks));
        }
        const nextLen = nextBoundaryIndex(targetStreamText, shownLen, step);
        emitSlice(nextLen);
      }
      if (streamDone && shownLen >= targetStreamText.length) {
        clearInterval(pacerTimer);
        if (finishResolve) {
          const r = finishResolve;
          finishResolve = null;
          r();
        }
      }
    }, 22);

    const handleStreamDelta = (partialText) => {
      targetStreamText = String(partialText || '');
    };
    const handleResearchProgress = (researchPatch) => {
      broadcastBedoChatSync({
        type: 'turn-research',
        sessionId,
        userText: q,
        provider: selectedProvider.label,
        research: researchPatch,
      });
    };
    let reply = '';
    try {
      reply = await selectedProvider.call(
        selectedProvider.key,
        effectiveQuestion,
        handleStreamDelta,
        historyTurns,
        handleResearchProgress
      );
    } catch (callErr) {
      clearInterval(pacerTimer);
      throw callErr;
    }
    if (reply) {
      targetStreamText = reply;
      streamDone = true;
      finishDeadline = Date.now() + Math.min(2200, Math.max(320, (reply.length - shownLen) * 2.1));
      if (shownLen < reply.length) {
        await new Promise((resolve) => {
          finishResolve = resolve;
          setTimeout(resolve, 2400);
        });
      } else {
        clearInterval(pacerTimer);
      }
      const entry = appendBedoChatEntry({
        sessionId,
        userText: q,
        assistantText: reply,
        provider: selectedProvider.label,
        source: 'text',
      });
      broadcastBedoChatSync({
        type: 'turn-done',
        sessionId: entry?.sessionId || sessionId,
        entry,
      });
      return { text: reply, provider: selectedProvider.label };
    }
    clearInterval(pacerTimer);
    const emptyErr = trMain(lang, 'roboEmptyReply', { provider: selectedProvider.label });
    broadcastBedoChatSync({ type: 'turn-error', sessionId, error: emptyErr });
    return { error: emptyErr };
  } catch (err) {
    console.error(`${selectedProvider.label} API call failed:`, err.message);
    const reason = /TIMEOUT/i.test(err.message)
      ? trMain(lang, 'roboTimeout', { provider: selectedProvider.label })
      : /^(429|500|502|503|504):/.test(err.message)
        ? trMain(lang, 'roboBusy', { provider: selectedProvider.label })
      : /401|403|API.?KEY.?INVALID|invalid API key|unauthorized/i.test(err.message)
        ? `${trMain(lang, 'roboBadApiKey')}${err.message ? ` (${err.message.slice(0, 140)})` : ''}`
        : trMain(lang, 'roboRequestFailed', { message: err.message });
    const fullErr = `${selectedProvider.label}: ${reason}`;
    broadcastBedoChatSync({ type: 'turn-error', sessionId, error: fullErr });
    return { error: fullErr };
  }
});

// [Bedo Operator]
ipcMain.handle('operator:start', async (_event, opts = {}) => {
  return getOperatorBridge().startTask(opts);
});

ipcMain.handle('operator:steer', async (_event, opts = {}) => {
  return getOperatorBridge().steerTask(opts);
});

ipcMain.handle('operator:stop', async (_event, source = 'stop_button') => {
  return getOperatorBridge().stopTask(source);
});

ipcMain.handle('operator:approve', async (_event, payload = {}) => {
  return getOperatorBridge().resolveApproval(payload);
});

ipcMain.handle('operator:status', async () => {
  return getOperatorBridge().getStatus();
});

ipcMain.handle('operator:set-agent-mode', async (_event, enabled) => {
  return getOperatorBridge().setAgentMode(Boolean(enabled));
});
// [/Bedo Operator]

ipcMain.handle('bedo:start', async (_event, opts = {}) => {
  const svc = getBedoService();
  return svc.start({
    apiKey: opts.apiKey || userSettings.geminiApiKey || process.env.GEMINI_API_KEY || '',
    openaiApiKey: opts.openaiApiKey || userSettings.codexApiKey || process.env.OPENAI_API_KEY || '',
    anthropicApiKey: opts.anthropicApiKey || userSettings.claudeApiKey || process.env.ANTHROPIC_API_KEY || '',
    voice: opts.voice || userSettings.bedoVoice || 'Charon',
    speakerVolume:
      opts.speakerVolume !== undefined
        ? Number(opts.speakerVolume)
        : Number.isFinite(Number(userSettings.bedoSpeakerVolume))
          ? Number(userSettings.bedoSpeakerVolume)
          : 1,
    speakerMuted:
      opts.speakerMuted !== undefined
        ? Boolean(opts.speakerMuted)
        : Boolean(userSettings.bedoSpeakerMuted),
    startPaused: Boolean(opts.startPaused),
    enableWake: opts.enableWake !== undefined ? opts.enableWake !== false : userSettings.bedoEnableWake !== false,
    enableClap: Boolean(opts.enableClap),
    dryRun: Boolean(opts.dryRun),
  });
});

ipcMain.handle('bedo:stop', async () => {
  if (!bedoService) return { ok: true };
  await bedoService.stop();
  return { ok: true, status: bedoService.getStatus() };
});

ipcMain.handle('bedo:status', async () => {
  return getBedoService().getStatus();
});

ipcMain.handle('bedo:send-text', async (_event, text) => {
  const cleanText = String(text || '').trim();
  if (!cleanText) return { ok: false };
  upsertLiveBedoChatTurn('user', cleanText, { isNewTurn: true, source: 'text', provider: 'Bedo' });
  const svc = getBedoService();
  if (!svc.getStatus().running && hasConfiguredGeminiKey()) {
    const started = svc.start(buildDefaultBedoStartOptions({ startPaused: false }));
    if (!started.ok) return { ok: false };
  }
  const ok = svc.sendText(cleanText);
  return { ok };
});

ipcMain.handle('bedo:get-chat-history', async () => {
  return loadBedoChatHistory();
});

ipcMain.handle('bedo:delete-chat-entry', async (_event, id) => {
  const list = loadBedoChatHistory();
  bedoChatHistoryCache = list.filter((item) => item.id !== id);
  if (activeLiveBedoTurnId === id) activeLiveBedoTurnId = null;
  flushBedoChatHistoryToDisk();
  broadcastBedoChatHistory(bedoChatHistoryCache);
  return { ok: true, history: bedoChatHistoryCache };
});

ipcMain.handle('bedo:clear-chat-history', async () => {
  bedoChatHistoryCache = [];
  activeLiveBedoTurnId = null;
  activeBedoSessionId = createBedoSessionId();
  flushBedoChatHistoryToDisk();
  broadcastBedoChatHistory(bedoChatHistoryCache);
  return { ok: true, history: [], sessionId: activeBedoSessionId };
});

ipcMain.handle('bedo:new-chat-session', async () => {
  activeLiveBedoTurnId = null;
  activeBedoSessionId = createBedoSessionId();
  explicitBedoSession = true;
  if (mainWindow && !mainWindow.isDestroyed()) {
    try { mainWindow.webContents.send('bedo-chat-session-reset', { sessionId: activeBedoSessionId }); } catch {}
  }
  broadcastBedoChatSync({ type: 'session-new', sessionId: activeBedoSessionId });
  return { ok: true, sessionId: activeBedoSessionId };
});

ipcMain.handle('bedo:select-chat-session', async (_event, sessionId) => {
  if (sessionId && typeof sessionId === 'string') {
    activeBedoSessionId = sessionId;
    explicitBedoSession = true;
    activeLiveBedoTurnId = null;
    const list = loadBedoChatHistory();
    const latestEntry = list.find((item) => item.sessionId === sessionId) || null;
    broadcastBedoChatSync({ type: 'session-selected', sessionId, latestEntry });
  }
  return { ok: true, sessionId: activeBedoSessionId };
});

ipcMain.handle('bedo:delete-chat-session', async (_event, sessionId) => {
  const list = loadBedoChatHistory();
  bedoChatHistoryCache = list.filter((item) => item.sessionId !== sessionId);
  if (activeBedoSessionId === sessionId) {
    activeBedoSessionId = createBedoSessionId();
    activeLiveBedoTurnId = null;
  }
  flushBedoChatHistoryToDisk();
  broadcastBedoChatHistory(bedoChatHistoryCache);
  return { ok: true, history: bedoChatHistoryCache, sessionId: activeBedoSessionId };
});

ipcMain.handle('bedo:set-muted', async (_event, muted) => {
  const ok = getBedoService().setMuted(Boolean(muted));
  return { ok };
});

ipcMain.handle('bedo:set-speaker-volume', async (_event, volume) => {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(Number(volume)) ? Number(volume) : 1));
  userSettings.bedoSpeakerVolume = clamped;
  try { saveSettingsToDisk(userSettings); } catch {}
  const ok = getBedoService().setSpeakerVolume(clamped);
  return { ok, volume: clamped };
});

ipcMain.handle('bedo:set-speaker-muted', async (_event, muted) => {
  const flag = Boolean(muted);
  userSettings.bedoSpeakerMuted = flag;
  try { saveSettingsToDisk(userSettings); } catch {}
  const ok = getBedoService().setSpeakerMuted(flag);
  return { ok, muted: flag };
});

ipcMain.handle('bedo:set-system-mic-muted', async (_event, muted) => {
  const ok = getBedoService().setSystemMicMuted(Boolean(muted));
  return { ok };
});

ipcMain.handle('bedo:set-paused', async (_event, paused) => {
  const targetPaused = Boolean(paused);
  const svc = getBedoService();
  if (!targetPaused && !svc.getStatus().running) {
    if (!hasConfiguredGeminiKey()) return { ok: false };
    const started = svc.start(buildDefaultBedoStartOptions({ startPaused: false }));
    return { ok: Boolean(started.ok), status: svc.getStatus() };
  }
  if (targetPaused && userSettings.bedoEnableWake === false && svc.getStatus().running) {
    await svc.stop();
    return { ok: true, status: svc.getStatus() };
  }
  const ok = svc.setPaused(targetPaused);
  return { ok };
});

ipcMain.handle('bedo:set-webcam', async (_event, active) => {
  const targetActive = Boolean(active);
  const svc = getBedoService();
  if (targetActive && !svc.getStatus().running && hasConfiguredGeminiKey()) {
    svc.start(buildDefaultBedoStartOptions({ startPaused: false }));
  }
  const ok = svc.setWebcam(targetActive);
  return { ok };
});

ipcMain.handle('bedo:island-state', async (_event, state) => {
  const ok = getBedoService().syncIslandState(state);
  return { ok };
});

ipcMain.handle('bedo:preview-voice', async (_event, opts = {}) => {
  const apiKey = String(userSettings.geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
  const isTr = normalizeLanguage(userSettings.language) === 'tr';
  if (!apiKey) {
    return {
      ok: false,
      error: isTr
        ? 'Ses önizlemesi için Gemini API anahtarı gerekli.'
        : 'A Gemini API key is required to preview voices.',
    };
  }
  const voiceName = String(opts.voice || userSettings.bedoVoice || 'Charon').trim();
  const text = String(
    opts.text ||
      (isTr
        ? 'Merhaba, ben Bedo. Senin için buradayım, nasıl yardımcı olabilirim?'
        : "Hello, I'm Bedo. I'm right here for you, how can I help?")
  ).trim();

  const ttsModels = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'];
  const retryableStatuses = new Set([404, 429, 500, 502, 503, 504]);
  const bodyPayload = JSON.stringify({
    contents: [{ parts: [{ text }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName,
          },
        },
      },
    },
  });

  let lastError = 'Ses önizleme hatası.';
  for (let index = 0; index < ttsModels.length; index += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${ttsModels[index]}:generateContent`;
      const response = await net.fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: bodyPayload,
        signal: controller.signal,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        lastError = data?.error?.message || `HTTP ${response.status}`;
        if (retryableStatuses.has(response.status) && index < ttsModels.length - 1) continue;
        return { ok: false, error: lastError };
      }
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const audioPart = parts.find((p) => p?.inlineData?.data);
      if (!audioPart?.inlineData?.data) {
        lastError = 'Ses verisi alınamadı.';
        if (index < ttsModels.length - 1) continue;
        return { ok: false, error: lastError };
      }
      return {
        ok: true,
        mimeType: audioPart.inlineData.mimeType || 'audio/L16;codec=pcm;rate=24000',
        data: audioPart.inlineData.data,
      };
    } catch (err) {
      lastError = err?.message || 'Ses önizleme hatası.';
      if (index === ttsModels.length - 1) {
        return { ok: false, error: lastError };
      }
    } finally {
      clearTimeout(timeout);
    }
  }
  return { ok: false, error: lastError };
});

let buddyOverlayWindow = null;

function captureWindowsRegionFast(physRect) {
  return new Promise((resolve) => {
    const x = Math.round(physRect.x);
    const y = Math.round(physRect.y);
    const w = Math.max(10, Math.round(physRect.width));
    const h = Math.max(10, Math.round(physRect.height));
    const ps = [
      'Add-Type -AssemblyName System.Drawing',
      'Add-Type -MemberDefinition "[DllImport(\\"user32.dll\\")] public static extern bool SetProcessDPIAware();" -Name Win32Dpi -Namespace BedoBuddy',
      '[void][BedoBuddy.Win32Dpi]::SetProcessDPIAware()',
      `$bmp = New-Object System.Drawing.Bitmap(${w}, ${h})`,
      '$g = [System.Drawing.Graphics]::FromImage($bmp)',
      `$g.CopyFromScreen(${x}, ${y}, 0, 0, $bmp.Size, [System.Drawing.CopyPixelOperation]::SourceCopy)`,
      '$g.Dispose()',
      '$maxDim = 1600',
      '$outBmp = $bmp',
      'if ($bmp.Width -gt $maxDim -or $bmp.Height -gt $maxDim) {',
      '  $sc = [Math]::Min($maxDim / $bmp.Width, $maxDim / $bmp.Height)',
      '  $nw = [Math]::Max(1, [int][Math]::Round($bmp.Width * $sc))',
      '  $nh = [Math]::Max(1, [int][Math]::Round($bmp.Height * $sc))',
      '  $outBmp = New-Object System.Drawing.Bitmap($nw, $nh)',
      '  $rg = [System.Drawing.Graphics]::FromImage($outBmp)',
      '  $rg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic',
      '  $rg.DrawImage($bmp, 0, 0, $nw, $nh)',
      '  $rg.Dispose()',
      '  $bmp.Dispose()',
      '}',
      '$ms = New-Object System.IO.MemoryStream',
      '$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq "image/jpeg" } | Select-Object -First 1',
      '$ep = New-Object System.Drawing.Imaging.EncoderParameters(1)',
      '$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]86)',
      'if ($codec) { $outBmp.Save($ms, $codec, $ep) } else { $outBmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Jpeg) }',
      '$outBmp.Dispose()',
      '$b64 = [Convert]::ToBase64String($ms.ToArray())',
      '$ms.Dispose()',
      '[Console]::Out.Write($b64)',
    ].join('\n');

    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { windowsHide: true, timeout: 4000, maxBuffer: 12 * 1024 * 1024 },
      (err, stdout) => {
        if (err || !stdout || !stdout.trim()) {
          resolve(null);
          return;
        }
        resolve(`data:image/jpeg;base64,${stdout.trim()}`);
      }
    );
  });
}

ipcMain.handle('bedo-buddy:start', async () => {
  if (buddyOverlayWindow && !buddyOverlayWindow.isDestroyed()) {
    buddyOverlayWindow.focus();
    return { ok: true };
  }
  const cursorPoint = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursorPoint);
  const { x: dx, y: dy, width: dw, height: dh } = display.bounds;
  const scaleFactor = display.scaleFactor || 1;
  const eyeHex = String(userSettings.eyeColorHex || '#ffffff');

  buddyOverlayWindow = new BrowserWindow({
    x: dx,
    y: dy,
    width: dw,
    height: dh,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    hasShadow: false,
    fullscreenable: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });
  buddyOverlayWindow.setAlwaysOnTop(true, 'screen-saver');

  const isLightBuddy = String(userSettings?.theme || 'dark').toLowerCase() === 'light';
  const hintBg = isLightBuddy ? 'rgba(252,253,255,0.94)' : 'rgba(12,15,24,0.9)';
  const hintBorder = isLightBuddy ? 'rgba(15,23,42,0.16)' : 'rgba(255,255,255,0.2)';
  const hintColor = isLightBuddy ? '#0f172a' : '#fff';
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;width:100%;height:100%;overflow:hidden;background:rgba(6,9,18,0.14);cursor:none;user-select:none;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;}
    .hint{position:fixed;top:18px;left:50%;transform:translateX(-50%);padding:8px 16px;border-radius:999px;background:${hintBg};border:1px solid ${hintBorder};color:${hintColor};font-size:12.5px;font-weight:600;box-shadow:0 8px 20px rgba(0,0,0,0.25);pointer-events:none;}
    .sel{position:fixed;border:2px solid #38bdf8;background:rgba(56,189,248,0.14);border-radius:10px;display:none;pointer-events:none;box-shadow:0 0 0 1px rgba(56,189,248,0.35);}
    .orb{position:fixed;left:0;top:0;width:42px;height:28px;border-radius:16px 16px 8px 8px;background:rgba(14,18,28,0.92);border:1.5px solid rgba(255,255,255,0.35);display:flex;align-items:center;justify-content:center;gap:6px;will-change:transform;pointer-events:none;box-shadow:0 6px 16px rgba(0,0,0,0.45);}
    .eye{width:5.5px;height:9px;border-radius:50%;background:${eyeHex};box-shadow:0 0 8px ${eyeHex};}
  </style></head><body>
    <div class="hint">Bedo Buddy: Ekranda bir yere tıklayın veya sürükleyip bölge seçin (Esc: İptal)</div>
    <div class="sel" id="sel"></div>
    <div class="orb" id="orb"><span class="eye"></span><span class="eye"></span></div>
    <script>
      const orb=document.getElementById('orb'), sel=document.getElementById('sel');
      let start=null;
      window.addEventListener('mousemove',e=>{
        orb.style.transform='translate3d('+(e.clientX-21)+'px,'+(e.clientY-14)+'px,0)';
        if(start){
          const x=Math.min(start.x,e.clientX), y=Math.min(start.y,e.clientY);
          const w=Math.abs(e.clientX-start.x), h=Math.abs(e.clientY-start.y);
          sel.style.display='block'; sel.style.left=x+'px'; sel.style.top=y+'px'; sel.style.width=w+'px'; sel.style.height=h+'px';
        }
      });
      window.addEventListener('mousedown',e=>{
        if(e.button!==0){document.title='BUDDY_CANCEL';return;}
        start={x:e.clientX,y:e.clientY};
      });
      window.addEventListener('mouseup',e=>{
        if(!start)return;
        const w=Math.abs(e.clientX-start.x), h=Math.abs(e.clientY-start.y);
        let box;
        if(w>24 && h>24){
          box={x:Math.min(start.x,e.clientX),y:Math.min(start.y,e.clientY),width:w,height:h};
        } else {
          const bw=540, bh=340;
          box={x:Math.max(0,Math.min(window.innerWidth-bw,e.clientX-bw/2)),y:Math.max(0,Math.min(window.innerHeight-bh,e.clientY-bh/2)),width:bw,height:bh};
        }
        start=null;
        document.title='BUDDY_PICK:'+JSON.stringify(box);
      });
      window.addEventListener('keydown',e=>{if(e.key==='Escape')document.title='BUDDY_CANCEL';});
      window.addEventListener('contextmenu',e=>{e.preventDefault();document.title='BUDDY_CANCEL';});
    </script></body></html>`;

  buddyOverlayWindow.on('page-title-updated', async (_ev, title) => {
    if (!buddyOverlayWindow || buddyOverlayWindow.isDestroyed()) return;
    if (title === 'BUDDY_CANCEL') {
      const win = buddyOverlayWindow;
      buddyOverlayWindow = null;
      win.hide();
      setTimeout(() => { if (!win.isDestroyed()) win.destroy(); }, 30);
      return;
    }
    if (title.startsWith('BUDDY_PICK:')) {
      let box = null;
      try { box = JSON.parse(title.slice('BUDDY_PICK:'.length)); } catch {}
      const win = buddyOverlayWindow;
      buddyOverlayWindow = null;
      win.hide();
      setTimeout(() => { if (!win.isDestroyed()) win.destroy(); }, 30);
      if (!box) return;
      await new Promise((r) => setTimeout(r, 45));
      try {
        let imageDataUrl = null;
        if (process.platform === 'win32') {
          const dipRect = {
            x: Math.round(dx + box.x),
            y: Math.round(dy + box.y),
            width: Math.max(10, Math.round(box.width)),
            height: Math.max(10, Math.round(box.height)),
          };
          const physRect = typeof screen.dipToScreenRect === 'function'
            ? screen.dipToScreenRect(null, dipRect)
            : {
                x: Math.round(dipRect.x * scaleFactor),
                y: Math.round(dipRect.y * scaleFactor),
                width: Math.round(dipRect.width * scaleFactor),
                height: Math.round(dipRect.height * scaleFactor),
              };
          imageDataUrl = await captureWindowsRegionFast(physRect);
        }

        if (!imageDataUrl) {
          const capScale = Math.min(scaleFactor, 1920 / Math.max(dw, 1));
          const sources = await desktopCapturer.getSources({
            types: ['screen'],
            thumbnailSize: {
              width: Math.round(dw * capScale),
              height: Math.round(dh * capScale),
            },
          });
          const match =
            sources.find((s) => String(s.display_id) === String(display.id)) || sources[0];
          if (!match) return;
          const cropRect = {
            x: Math.max(0, Math.round(box.x * capScale)),
            y: Math.max(0, Math.round(box.y * capScale)),
            width: Math.max(10, Math.round(box.width * capScale)),
            height: Math.max(10, Math.round(box.height * capScale)),
          };
          const cropped = match.thumbnail.crop(cropRect);
          const jpgBuf = cropped.toJPEG(86);
          imageDataUrl = `data:image/jpeg;base64,${jpgBuf.toString('base64')}`;
        }

        if (imageDataUrl && mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.show();
          mainWindow.webContents.send('buddy-captured', { imageDataUrl });
        }
      } catch {}
    }
  });

  buddyOverlayWindow.on('closed', () => {
    buddyOverlayWindow = null;
  });

  buddyOverlayWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  return { ok: true };
});

ipcMain.handle('clipboard:read-image', async () => {
  try {
    const img = clipboard.readImage();
    if (!img || img.isEmpty()) return { ok: false };
    const size = img.getSize();
    let target = img;
    if (size.width > 1600) {
      target = img.resize({ width: 1600 });
    }
    const jpgBuf = target.toJPEG(88);
    return {
      ok: true,
      imageDataUrl: `data:image/jpeg;base64,${jpgBuf.toString('base64')}`,
    };
  } catch {
    return { ok: false };
  }
});

ipcMain.handle('bedo-buddy:capture-screen', async () => {
  try {
    const cursorPoint = screen.getCursorScreenPoint();
    const display = screen.getDisplayNearestPoint(cursorPoint);
    const { x: dx, y: dy, width: dw, height: dh } = display.bounds;
    const scaleFactor = display.scaleFactor || 1;
    let wasVisible = false;
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
      wasVisible = true;
      try { mainWindow.setOpacity(0); } catch {}
      await new Promise((r) => setTimeout(r, 35));
    }
    let imageDataUrl = null;
    try {
      if (process.platform === 'win32') {
        const physRect = typeof screen.dipToScreenRect === 'function'
          ? screen.dipToScreenRect(null, { x: dx, y: dy, width: dw, height: dh })
          : {
              x: Math.round(dx * scaleFactor),
              y: Math.round(dy * scaleFactor),
              width: Math.round(dw * scaleFactor),
              height: Math.round(dh * scaleFactor),
            };
        imageDataUrl = await captureWindowsRegionFast(physRect);
      }
      if (!imageDataUrl) {
        const capScale = Math.min(scaleFactor, 1600 / Math.max(dw, 1));
        const sources = await desktopCapturer.getSources({
          types: ['screen'],
          thumbnailSize: {
            width: Math.max(320, Math.round(dw * capScale)),
            height: Math.max(200, Math.round(dh * capScale)),
          },
        });
        const match = sources.find((s) => String(s.display_id) === String(display.id)) || sources[0];
        if (match) {
          imageDataUrl = `data:image/jpeg;base64,${match.thumbnail.toJPEG(86).toString('base64')}`;
        }
      }
    } finally {
      if (wasVisible && mainWindow && !mainWindow.isDestroyed()) {
        try { mainWindow.setOpacity(1); } catch {}
      }
    }
    if (!imageDataUrl) return { ok: false };
    return { ok: true, imageDataUrl };
  } catch {
    return { ok: false };
  }
});

ipcMain.handle('ask-robo-vision', async (_event, payload = {}) => {
  const isTr = normalizeLanguage(userSettings.language) === 'tr';
  const res = await analyzeScreenImage({
    payload,
    userSettings,
    isTr,
    fetchFn: net.fetch.bind(net),
    resolveGeminiModelsFn: resolveGeminiModels,
    modelCooldownMap: _modelCooldownUntil,
    lastWorkingModelObj: _lastWorkingModel,
  });
  if (res?.ok && res?.text) {
    appendBedoChatEntry({
      userText:
        String(payload.question || '').trim() ||
        (isTr ? 'Ekran görüntüsü analizi' : 'Screenshot analysis'),
      assistantText: res.text,
      provider: res.provider || 'Gemini Vision',
      source: 'vision',
    });
  }
  return res;
});

ipcMain.on('set-context-menu-open', (_event, open) => {
  isContextMenuOpen = Boolean(open);
  if (isContextMenuOpen) {
    updateWindowMouseIgnore(false);
    updateIslandYieldState(false);
  }
});

ipcMain.on('hide-island', () => {
  hideIslandWindow();
});

ipcMain.on('quit-app', () => {
  app.quit();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
