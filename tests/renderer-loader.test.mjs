import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  DEFAULT_DEV_SERVER_URL,
  buildUrlWithQuery,
  resolveRendererTarget,
  loadWindowRenderer,
  createDistAutoReloader,
} = require('../electron/renderer-loader.cjs');

test('resolveRendererTarget always prefers dist file when packaged', () => {
  const result = resolveRendererTarget({
    isPackaged: true,
    envUrl: 'http://localhost:5173',
    distHtmlPath: '/app/dist/index.html',
    distExists: true,
    isDevServerReachable: true,
  });
  assert.deepEqual(result, { mode: 'file', filePath: '/app/dist/index.html' });
});

test('resolveRendererTarget prefers reachable Vite dev server over stale dist in unpackaged dev mode', () => {
  const result = resolveRendererTarget({
    isPackaged: false,
    envUrl: '',
    distHtmlPath: '/app/dist/index.html',
    distExists: true,
    isDevServerReachable: true,
  });
  assert.deepEqual(result, { mode: 'url', url: DEFAULT_DEV_SERVER_URL });
});

test('resolveRendererTarget falls back to dist file when Vite dev server is not running', () => {
  const result = resolveRendererTarget({
    isPackaged: false,
    envUrl: '',
    distHtmlPath: '/app/dist/index.html',
    distExists: true,
    isDevServerReachable: false,
  });
  assert.deepEqual(result, { mode: 'file', filePath: '/app/dist/index.html' });
});

test('resolveRendererTarget honors explicit VITE_DEV_SERVER_URL in dev mode', () => {
  const result = resolveRendererTarget({
    isPackaged: false,
    envUrl: 'http://localhost:5174',
    distHtmlPath: '/app/dist/index.html',
    distExists: true,
    isDevServerReachable: false,
  });
  assert.deepEqual(result, { mode: 'url', url: 'http://localhost:5174' });
});

test('buildUrlWithQuery appends query params cleanly', () => {
  assert.equal(
    buildUrlWithQuery('http://localhost:5173', { window: 'settings', tab: 'home' }),
    'http://localhost:5173/?window=settings&tab=home'
  );
  assert.equal(buildUrlWithQuery('http://localhost:5173', null), 'http://localhost:5173');
});

test('loadWindowRenderer loads Vite URL with query when dev server is reachable and skips probe when packaged', async () => {
  let probeCalls = 0;
  const loadedUrls = [];
  const loadedFiles = [];
  const mockWin = {
    isDestroyed: () => false,
    loadURL: async (url) => loadedUrls.push(url),
    loadFile: async (filePath, opts) => loadedFiles.push({ filePath, opts }),
  };

  await loadWindowRenderer(mockWin, {
    isPackaged: false,
    envUrl: '',
    distHtmlPath: '/app/dist/index.html',
    query: { window: 'settings', tab: 'ai' },
    existsSyncFn: () => true,
    probeFn: async () => {
      probeCalls += 1;
      return true;
    },
  });
  assert.equal(probeCalls, 1);
  assert.deepEqual(loadedUrls, ['http://localhost:5173/?window=settings&tab=ai']);
  assert.deepEqual(loadedFiles, []);

  await loadWindowRenderer(mockWin, {
    isPackaged: true,
    envUrl: '',
    distHtmlPath: '/app/dist/index.html',
    query: { window: 'settings', tab: 'ai' },
    existsSyncFn: () => true,
    probeFn: async () => {
      probeCalls += 1;
      return true;
    },
  });
  assert.equal(probeCalls, 1);
  assert.deepEqual(loadedFiles, [
    { filePath: '/app/dist/index.html', opts: { query: { window: 'settings', tab: 'ai' } } },
  ]);
});

test('createDistAutoReloader reloads only file:// windows when dist/index.html mtime updates', async () => {
  let watchCallback = null;
  let mtime = 1000;
  let fileWinReloads = 0;
  let viteWinReloads = 0;

  const fileWin = {
    isDestroyed: () => false,
    webContents: {
      isDestroyed: () => false,
      getURL: () => 'file:///C:/app/dist/index.html',
      reloadIgnoringCache: () => {
        fileWinReloads += 1;
      },
    },
  };
  const viteWin = {
    isDestroyed: () => false,
    webContents: {
      isDestroyed: () => false,
      getURL: () => 'http://localhost:5173/',
      reloadIgnoringCache: () => {
        viteWinReloads += 1;
      },
    },
  };

  const reloader = createDistAutoReloader({
    isPackaged: false,
    distHtmlPath: 'dist/index.html',
    getWindows: () => [fileWin, viteWin],
    debounceMs: 20,
    statSyncFn: () => ({ size: 450, mtimeMs: mtime }),
    watchFn: (_dir, cb) => {
      watchCallback = cb;
      return {
        on() {},
        close() {},
      };
    },
  });

  reloader.start();
  assert.equal(reloader.isWatching(), true);

  // Unrelated file change should be ignored
  watchCallback('change', 'assets/app.js');
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(fileWinReloads, 0);

  // dist/index.html updated with new mtime triggers reload on file:// window only
  mtime = 2000;
  watchCallback('change', 'index.html');
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(fileWinReloads, 1);
  assert.equal(viteWinReloads, 0);

  reloader.stop();
  assert.equal(reloader.isWatching(), false);
});

test('missed directory events reload once after index returns', async (t) => {
  let mtimeMs = 10;
  let reloads = 0;
  const loader = createDistAutoReloader({
    distHtmlPath: 'dist/index.html',
    pollMs: 10,
    debounceMs: 5,
    watchFn: () => { throw new Error('watch unavailable'); },
    statSyncFn: () => ({ size: 200, mtimeMs }),
    getWindows: () => [{ webContents: {
      getURL: () => 'file:///dist/index.html',
      reloadIgnoringCache: () => reloads++,
    } }],
  });
  loader.start();
  t.after(() => loader.stop());
  mtimeMs = 0;
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(reloads, 0);
  mtimeMs = 20;
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(reloads, 1);
});
