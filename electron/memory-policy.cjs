'use strict';

const DEFAULT_GPU_MEM_AVAILABLE_MB = '32';

const MEMORY_SWITCHES = Object.freeze({
  forceGpuMemAvailableMb: DEFAULT_GPU_MEM_AVAILABLE_MB,
  gpuProgramCacheSizeKb: '2048',
  gpuRasterizationMsaaSampleCount: '0',
  numRasterThreads: '1',
  defaultTileWidth: '256',
  defaultTileHeight: '256',
  disable2dCanvasImageChromium: true,
  jsFlags: '--expose-gc --max-old-space-size=128',
  diskCacheSize: '8388608',
  mediaCacheSize: '4194304',
  enableFeatures: 'TrimOnMemoryPressure',
  disableFeatures:
    'SpareRendererForSitePerProcess,InterestFeedContentSuggestions,AutofillServerCommunication,CertificateTransparencyComponentUpdater,MetricsReporting,OptimizationHints,MediaRouter,BackForwardCache,SkiaGraphite,CanvasOopRasterization,AudioServiceOutOfProcess',
});

const CACHE_LIMITS = Object.freeze({
  coverCache: 16,
  trackCoverCache: 16,
  appLogoCache: 48,
  dropIconCache: 32,
  resolvedToastClsidCache: 64,
  notificationPayloadCache: 150,
  installedAppsTtlMs: 180000,
});

const RESTING_COLLAPSED_MODES = Object.freeze(
  new Set(['idle', 'idle-live', 'music-bar', 'focus-bar', 'focus-bar-media', 'mini-progress'])
);

function isRestingCollapsedMode(modeKey) {
  return RESTING_COLLAPSED_MODES.has(String(modeKey || ''));
}

/**
 * Safely applies Chromium memory-budget command-line switches before app.whenReady().
 */
function applyBootMemorySwitches(app, overrides = {}) {
  const cfg = { ...MEMORY_SWITCHES, ...(overrides || {}) };
  const applied = [];
  const append = (name, value) => {
    if (!app?.commandLine?.appendSwitch || value === undefined || value === null || value === '') {
      return;
    }
    try {
      app.commandLine.appendSwitch(name, String(value));
      applied.push([name, String(value)]);
    } catch {}
  };

  if (overrides && overrides.skipForceGpuMemAvailable !== true) {
    append('force-gpu-mem-available-mb', cfg.forceGpuMemAvailableMb);
  }
  append('gpu-program-cache-size-kb', cfg.gpuProgramCacheSizeKb);
  append('gpu-rasterization-msaa-sample-count', cfg.gpuRasterizationMsaaSampleCount);
  append('num-raster-threads', cfg.numRasterThreads);
  append('default-tile-width', cfg.defaultTileWidth);
  append('default-tile-height', cfg.defaultTileHeight);
  if (cfg.disable2dCanvasImageChromium) {
    try {
      app.commandLine.appendSwitch('disable-2d-canvas-image-chromium');
      applied.push(['disable-2d-canvas-image-chromium', 'true']);
    } catch {}
  }
  append('js-flags', cfg.jsFlags);
  append('disk-cache-size', cfg.diskCacheSize);
  append('media-cache-size', cfg.mediaCacheSize);
  append('enable-features', cfg.enableFeatures);
  append('disable-features', cfg.disableFeatures);

  return applied;
}

/**
 * Inserts/updates an entry in a Map with LRU eviction bounded to maxSize.
 */
function setBoundedMapEntry(map, key, value, maxSize) {
  if (!map || typeof map.set !== 'function' || typeof map.delete !== 'function') {
    return value;
  }
  const limit = Number.isFinite(Number(maxSize)) ? Math.max(0, Math.floor(Number(maxSize))) : 0;
  if (limit === 0) {
    map.clear?.();
    return value;
  }
  map.delete(key);
  map.set(key, value);
  while (map.size > limit) {
    const oldestKey = map.keys().next().value;
    map.delete(oldestKey);
  }
  return value;
}

/**
 * Trims an existing Map down to maxSize by evicting oldest entries first.
 */
function trimMapToSize(map, maxSize) {
  if (!map || typeof map.delete !== 'function') return 0;
  const limit = Number.isFinite(Number(maxSize)) ? Math.max(0, Math.floor(Number(maxSize))) : 0;
  let removed = 0;
  while (map.size > limit) {
    const oldestKey = map.keys().next().value;
    map.delete(oldestKey);
    removed += 1;
  }
  return removed;
}

/**
 * Lightweight TTL cache container that drops large entries once expired.
 */
function createTtlCache({ ttlMs = CACHE_LIMITS.installedAppsTtlMs, nowFn = () => Date.now() } = {}) {
  let hasValue = false;
  let value = null;
  let expiresAt = 0;

  return {
    get() {
      if (!hasValue) return null;
      if (nowFn() >= expiresAt) {
        hasValue = false;
        value = null;
        expiresAt = 0;
        return null;
      }
      return value;
    },
    set(nextValue) {
      hasValue = true;
      value = nextValue;
      expiresAt = nowFn() + Math.max(0, Number(ttlMs) || 0);
      return nextValue;
    },
    clear() {
      hasValue = false;
      value = null;
      expiresAt = 0;
    },
    hasValidValue() {
      if (!hasValue) return false;
      if (nowFn() >= expiresAt) {
        hasValue = false;
        value = null;
        expiresAt = 0;
        return false;
      }
      return true;
    },
  };
}

/**
 * Coordinates non-destructive cache purges (Chromium HTTP/disk cache, renderer
 * webFrame cache, main-process TTL caches, and optional V8 GC) WITHOUT calling
 * EmptyWorkingSet or process.trimWorkingSet().
 */
function createMemoryHygieneController({
  sessionProvider = null,
  getMainWindow = null,
  onTrimMainCaches = null,
  gcFn = null,
  idleDelayMs = 30000,
  settingsCloseDelayMs = 800,
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
} = {}) {
  let idleTimer = null;
  let settingsCloseTimer = null;
  let disposed = false;

  const cancelIdleTimer = () => {
    if (idleTimer !== null) {
      clearTimeoutFn(idleTimer);
      idleTimer = null;
    }
  };

  const cancelSettingsTimer = () => {
    if (settingsCloseTimer !== null) {
      clearTimeoutFn(settingsCloseTimer);
      settingsCloseTimer = null;
    }
  };

  const purgeNow = (reason = 'manual') => {
    if (disposed) return false;
    try {
      const sess = typeof sessionProvider === 'function' ? sessionProvider() : null;
      if (sess && typeof sess.clearCache === 'function') {
        Promise.resolve(sess.clearCache()).catch(() => {});
      }
    } catch {}

    try {
      if (typeof onTrimMainCaches === 'function') {
        onTrimMainCaches(reason);
      }
    } catch {}

    try {
      const win = typeof getMainWindow === 'function' ? getMainWindow() : null;
      if (win && !win.isDestroyed?.() && win.webContents && typeof win.webContents.send === 'function') {
        win.webContents.send('memory:purge-cache', { reason });
      }
    } catch {}

    try {
      if (typeof gcFn === 'function') {
        gcFn();
      }
    } catch {}

    return true;
  };

  const notifyIslandMode = (modeKey) => {
    if (disposed) return;
    if (isRestingCollapsedMode(modeKey)) {
      if (idleTimer !== null) return;
      idleTimer = setTimeoutFn(() => {
        idleTimer = null;
        purgeNow('idle');
      }, Math.max(0, Number(idleDelayMs) || 0));
    } else {
      cancelIdleTimer();
    }
  };

  const notifySettingsClosed = () => {
    if (disposed) return;
    cancelSettingsTimer();
    settingsCloseTimer = setTimeoutFn(() => {
      settingsCloseTimer = null;
      purgeNow('settings-closed');
    }, Math.max(0, Number(settingsCloseDelayMs) || 0));
  };

  const notifyPowerPause = () => {
    if (disposed) return;
    cancelIdleTimer();
    cancelSettingsTimer();
    purgeNow('power-pause');
  };

  const dispose = () => {
    disposed = true;
    cancelIdleTimer();
    cancelSettingsTimer();
  };

  return {
    purgeNow,
    notifyIslandMode,
    notifySettingsClosed,
    notifyPowerPause,
    dispose,
  };
}

/**
 * Collects structured memory diagnostics across main + child Electron processes.
 */
function collectMemoryDiagnostics({ app, processObj = process } = {}) {
  let mainMem = null;
  try {
    if (processObj && typeof processObj.memoryUsage === 'function') {
      const mu = processObj.memoryUsage();
      mainMem = {
        rssMB: Math.round((mu.rss / (1024 * 1024)) * 10) / 10,
        heapUsedMB: Math.round((mu.heapUsed / (1024 * 1024)) * 10) / 10,
        heapTotalMB: Math.round((mu.heapTotal / (1024 * 1024)) * 10) / 10,
        externalMB: Math.round(((mu.external || 0) / (1024 * 1024)) * 10) / 10,
      };
    }
  } catch {}

  const processes = [];
  let totalWorkingSetMB = 0;
  try {
    const metrics = app && typeof app.getAppMetrics === 'function' ? app.getAppMetrics() : [];
    for (const m of metrics) {
      const wsKB = Number(m?.memory?.workingSetSize || 0);
      const peakWsKB = Number(m?.memory?.peakWorkingSetSize || 0);
      const privateKB = Number(m?.memory?.privateBytes || 0);
      const wsMB = Math.round((wsKB / 1024) * 10) / 10;
      totalWorkingSetMB += wsMB;
      processes.push({
        pid: m?.pid || 0,
        type: String(m?.type || 'unknown'),
        name: String(m?.name || ''),
        workingSetMB: wsMB,
        peakWorkingSetMB: Math.round((peakWsKB / 1024) * 10) / 10,
        privateMB: Math.round((privateKB / 1024) * 10) / 10,
      });
    }
  } catch {}

  return {
    timestamp: Date.now(),
    totalWorkingSetMB: Math.round(totalWorkingSetMB * 10) / 10,
    mainMemory: mainMem,
    processes,
  };
}

module.exports = {
  MEMORY_SWITCHES,
  CACHE_LIMITS,
  RESTING_COLLAPSED_MODES,
  isRestingCollapsedMode,
  applyBootMemorySwitches,
  setBoundedMapEntry,
  trimMapToSize,
  createTtlCache,
  createMemoryHygieneController,
  collectMemoryDiagnostics,
};
