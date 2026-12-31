const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');

const DEFAULT_DEV_SERVER_URL = 'http://localhost:5173';

function probeDevServer(devServerUrl = DEFAULT_DEV_SERVER_URL, timeoutMs = 250) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      resolve(Boolean(ok));
    };

    try {
      const parsed = new URL(devServerUrl);
      const client = parsed.protocol === 'https:' ? https : http;
      const req = client.get(
        {
          hostname: parsed.hostname,
          port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
          path: parsed.pathname || '/',
          timeout: timeoutMs,
        },
        (res) => {
          res.resume();
          finish(res.statusCode >= 200 && res.statusCode < 500);
        }
      );
      req.on('timeout', () => {
        req.destroy();
        finish(false);
      });
      req.on('error', () => finish(false));
    } catch {
      finish(false);
    }
  });
}

function buildUrlWithQuery(baseUrl, query) {
  if (!query || typeof query !== 'object') return baseUrl;
  const entries = Object.entries(query).filter(([, value]) => value !== undefined && value !== null);
  if (entries.length === 0) return baseUrl;
  const parsed = new URL(baseUrl);
  for (const [key, value] of entries) {
    parsed.searchParams.set(key, String(value));
  }
  return parsed.toString();
}

function resolveRendererTarget({
  isPackaged = false,
  envUrl = '',
  distHtmlPath = '',
  devServerUrl = DEFAULT_DEV_SERVER_URL,
  distExists = false,
  isDevServerReachable = false,
} = {}) {
  if (isPackaged) {
    return { mode: 'file', filePath: distHtmlPath };
  }
  const trimmedEnvUrl = String(envUrl || '').trim();
  if (trimmedEnvUrl) {
    return { mode: 'url', url: trimmedEnvUrl };
  }
  if (isDevServerReachable) {
    return { mode: 'url', url: devServerUrl };
  }
  if (distExists) {
    return { mode: 'file', filePath: distHtmlPath };
  }
  return { mode: 'url', url: devServerUrl };
}

async function loadWindowRenderer(
  win,
  {
    isPackaged = false,
    envUrl = process.env.VITE_DEV_SERVER_URL,
    distHtmlPath,
    query = null,
    devServerUrl = DEFAULT_DEV_SERVER_URL,
    probeTimeoutMs = 250,
    probeFn = probeDevServer,
    existsSyncFn = fs.existsSync,
  } = {}
) {
  if (!win || win.isDestroyed?.()) {
    return { mode: 'skipped' };
  }

  let isDevServerReachable = false;
  if (!isPackaged && !String(envUrl || '').trim()) {
    isDevServerReachable = await probeFn(devServerUrl, probeTimeoutMs);
  }

  const distExists = Boolean(distHtmlPath && existsSyncFn(distHtmlPath));
  const target = resolveRendererTarget({
    isPackaged,
    envUrl,
    distHtmlPath,
    devServerUrl,
    distExists,
    isDevServerReachable,
  });

  if (win.isDestroyed?.()) {
    return { mode: 'skipped' };
  }

  if (target.mode === 'url') {
    const finalUrl = buildUrlWithQuery(target.url, query);
    await win.loadURL(finalUrl);
    return { mode: 'url', url: finalUrl };
  }

  const fileOptions = query && Object.keys(query).length > 0 ? { query } : undefined;
  await win.loadFile(target.filePath, fileOptions);
  return { mode: 'file', filePath: target.filePath };
}

function createDistAutoReloader({
  isPackaged = false,
  distHtmlPath,
  getWindows = () => [],
  debounceMs = 250,
  pollMs = 3000,
  watchFn = fs.watch,
  statSyncFn = fs.statSync,
  onReload = null,
} = {}) {
  if (isPackaged || !distHtmlPath) {
    return {
      start() {},
      stop() {},
      isWatching() {
        return false;
      },
    };
  }

  const distDir = path.dirname(distHtmlPath);
  const targetFilename = path.basename(distHtmlPath).toLowerCase();
  let watcher = null;
  let pollTimer = null;
  let debounceTimer = null;
  let lastMtimeMs = 0;

  const readMtime = () => {
    try {
      const stat = statSyncFn(distHtmlPath);
      if (!stat || !stat.size) return 0;
      return Number(stat.mtimeMs || 0);
    } catch {
      return 0;
    }
  };

  const triggerReload = () => {
    debounceTimer = null;
    const nextMtime = readMtime();
    if (!nextMtime || nextMtime === lastMtimeMs) return;
    lastMtimeMs = nextMtime;

    const windows = getWindows() || [];
    let reloadedCount = 0;
    for (const win of windows) {
      if (!win || win.isDestroyed?.()) continue;
      const wc = win.webContents;
      if (!wc || wc.isDestroyed?.()) continue;
      const currentUrl = String(wc.getURL?.() || '');
      if (!currentUrl.startsWith('file://')) continue;
      try {
        wc.reloadIgnoringCache();
        reloadedCount += 1;
      } catch {}
    }
    if (reloadedCount > 0) {
      onReload?.(reloadedCount);
    }
  };

  return {
    start() {
      if (pollTimer) return;
      lastMtimeMs = readMtime();
      // Directory events can be lost while Vite replaces a large dist tree.
      pollTimer = setInterval(() => {
        if (!debounceTimer && readMtime() !== lastMtimeMs) {
          debounceTimer = setTimeout(triggerReload, debounceMs);
        }
      }, pollMs);
      pollTimer.unref();
      try {
        if (!fs.existsSync(distDir)) return;
        watcher = watchFn(distDir, (_eventType, filename) => {
          if (filename && String(filename).toLowerCase() !== targetFilename) {
            return;
          }
          if (debounceTimer) clearTimeout(debounceTimer);
          debounceTimer = setTimeout(triggerReload, debounceMs);
        });
        watcher?.on?.('error', () => {});
      } catch {
        watcher = null;
      }
    },
    stop() {
      clearInterval(pollTimer);
      pollTimer = null;
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      if (watcher) {
        try {
          watcher.close();
        } catch {}
        watcher = null;
      }
    },
    isWatching() {
      return Boolean(pollTimer);
    },
  };
}

module.exports = {
  DEFAULT_DEV_SERVER_URL,
  probeDevServer,
  buildUrlWithQuery,
  resolveRendererTarget,
  loadWindowRenderer,
  createDistAutoReloader,
};
