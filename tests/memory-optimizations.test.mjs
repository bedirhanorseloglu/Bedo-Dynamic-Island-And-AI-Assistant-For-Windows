import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');

const {
  MEMORY_SWITCHES,
  CACHE_LIMITS,
  applyBootMemorySwitches,
  setBoundedMapEntry,
  trimMapToSize,
  createTtlCache,
  createMemoryHygieneController,
  collectMemoryDiagnostics,
} = require('../electron/memory-policy.cjs');

const {
  resolveSystemWatcherCommand,
  WATCHER_EXE_NAME,
  WATCHER_SCRIPT_NAME,
} = require('../electron/system-watcher-launcher.cjs');

const {
  EXPANDED_IDLE_HIBERNATE_MS,
  shouldHibernateExpandedLayer,
  shouldMountCollapsedLayer,
} = await import('../src/performance/memoryHygiene.mjs');

test('memory-policy boot switches apply expected Chromium memory budgets', () => {
  const switches = [];
  const fakeApp = {
    commandLine: {
      appendSwitch(name, value) {
        switches.push([name, value]);
      },
    },
  };

  applyBootMemorySwitches(fakeApp);
  const byName = Object.fromEntries(switches);

  assert.equal(byName['force-gpu-mem-available-mb'], '32');
  assert.equal(byName['gpu-rasterization-msaa-sample-count'], '0');
  assert.equal(byName['num-raster-threads'], '1');
  assert.equal(byName['default-tile-width'], '256');
  assert.equal(byName['default-tile-height'], '256');
  assert.ok(Object.prototype.hasOwnProperty.call(byName, 'disable-2d-canvas-image-chromium'));
  assert.equal(byName['js-flags'], '--expose-gc --max-old-space-size=128');
  assert.ok(byName['disable-features'].includes('BackForwardCache'));
  assert.ok(byName['disable-features'].includes('SkiaGraphite'));
  assert.ok(byName['disable-features'].includes('CanvasOopRasterization'));
  assert.ok(byName['disable-features'].includes('AudioServiceOutOfProcess'));
  assert.equal(MEMORY_SWITCHES.forceGpuMemAvailableMb, '32');
  assert.ok(CACHE_LIMITS.appLogoCache <= 64);
  assert.ok(CACHE_LIMITS.trackCoverCache <= 24);
});

test('setBoundedMapEntry and trimMapToSize enforce LRU eviction', () => {
  const map = new Map();
  setBoundedMapEntry(map, 'a', 1, 2);
  setBoundedMapEntry(map, 'b', 2, 2);
  // Touch 'a' so 'b' becomes oldest
  setBoundedMapEntry(map, 'a', 10, 2);
  setBoundedMapEntry(map, 'c', 3, 2);

  assert.equal(map.size, 2);
  assert.equal(map.has('b'), false);
  assert.equal(map.get('a'), 10);
  assert.equal(map.get('c'), 3);

  const removed = trimMapToSize(map, 1);
  assert.equal(removed, 1);
  assert.equal(map.size, 1);
  assert.equal(map.get('c'), 3);
});

test('createTtlCache expires entries after TTL and supports explicit clear', () => {
  let now = 1000;
  const cache = createTtlCache({ ttlMs: 5000, nowFn: () => now });
  assert.equal(cache.get(), null);

  cache.set(['app1', 'app2']);
  assert.deepEqual(cache.get(), ['app1', 'app2']);
  assert.equal(cache.hasValidValue(), true);

  now = 5999;
  assert.deepEqual(cache.get(), ['app1', 'app2']);

  now = 6000;
  assert.equal(cache.get(), null);
  assert.equal(cache.hasValidValue(), false);

  cache.set(['app3']);
  cache.clear();
  assert.equal(cache.get(), null);
});

test('createMemoryHygieneController debounces idle purge, cancels on leave, and purges on settings close & power pause', () => {
  const timers = new Map();
  let nextTimerId = 1;
  const events = [];

  const controller = createMemoryHygieneController({
    sessionProvider: () => ({
      clearCache: () => {
        events.push('session.clearCache');
        return Promise.resolve();
      },
    }),
    getMainWindow: () => ({
      isDestroyed: () => false,
      webContents: {
        send: (channel, payload) => events.push(`${channel}:${payload.reason}`),
      },
    }),
    onTrimMainCaches: (reason) => events.push(`trim:${reason}`),
    gcFn: () => events.push('gc'),
    idleDelayMs: 1000,
    settingsCloseDelayMs: 200,
    setTimeoutFn: (fn, delay) => {
      const id = nextTimerId++;
      timers.set(id, { fn, delay });
      return id;
    },
    clearTimeoutFn: (id) => {
      timers.delete(id);
    },
  });

  // Leaving idle cancels pending idle purge
  controller.notifyIslandMode('idle');
  assert.equal(timers.size, 1);
  controller.notifyIslandMode('expanded');
  assert.equal(timers.size, 0);

  // Returning to idle fires once
  controller.notifyIslandMode('idle');
  controller.notifyIslandMode('idle');
  assert.equal(timers.size, 1);
  const idleEntry = [...timers.values()][0];
  timers.clear();
  idleEntry.fn();
  assert.deepEqual(events, ['session.clearCache', 'trim:idle', 'memory:purge-cache:idle', 'gc']);

  // Settings closed purge
  events.length = 0;
  controller.notifySettingsClosed();
  const settingsEntry = [...timers.values()][0];
  timers.clear();
  settingsEntry.fn();
  assert.deepEqual(events, ['session.clearCache', 'trim:settings-closed', 'memory:purge-cache:settings-closed', 'gc']);

  // Power pause purges immediately
  events.length = 0;
  controller.notifyPowerPause();
  assert.deepEqual(events, ['session.clearCache', 'trim:power-pause', 'memory:purge-cache:power-pause', 'gc']);

  controller.dispose();
  assert.ok(CACHE_LIMITS.coverCache <= 32);
});

test('collectMemoryDiagnostics aggregates main and app metrics cleanly', () => {
  const diag = collectMemoryDiagnostics({
    app: {
      getAppMetrics: () => [
        { pid: 1, type: 'Browser', memory: { workingSetSize: 51200, peakWorkingSetSize: 61440, privateBytes: 30720 } },
        { pid: 2, type: 'GPU', memory: { workingSetSize: 40960, peakWorkingSetSize: 51200, privateBytes: 20480 } },
      ],
    },
    processObj: {
      memoryUsage: () => ({ rss: 64 * 1024 * 1024, heapUsed: 16 * 1024 * 1024, heapTotal: 32 * 1024 * 1024, external: 2 * 1024 * 1024 }),
    },
  });

  assert.equal(diag.processes.length, 2);
  assert.equal(diag.totalWorkingSetMB, 90);
  assert.equal(diag.mainMemory.rssMB, 64);
});

test('memory-policy and renderer hygiene do not call EmptyWorkingSet or process.trimWorkingSet', () => {
  const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const policyCode = stripComments(fs.readFileSync(path.join(ROOT, 'electron', 'memory-policy.cjs'), 'utf8'));
  const mainCode = stripComments(fs.readFileSync(path.join(ROOT, 'electron', 'main.cjs'), 'utf8'));
  const sysWatcherCode = stripComments(fs.readFileSync(path.join(ROOT, 'electron', 'native', 'SystemWatcher.cs'), 'utf8'));
  const frameBudgetCss = fs.readFileSync(path.join(ROOT, 'src', 'components', 'performance', 'frame-budget.css'), 'utf8');

  assert.ok(!policyCode.includes('EmptyWorkingSet'));
  assert.ok(!policyCode.includes('trimWorkingSet'));
  assert.ok(!mainCode.includes('process.trimWorkingSet()'));
  assert.ok(!sysWatcherCode.includes('EmptyWorkingSet'));
  assert.ok(frameBudgetCss.includes('content-visibility: hidden'));
  assert.ok(frameBudgetCss.includes('will-change: auto'));
});

test('system-watcher-launcher prefers native exe on win32 and falls back to ps1 when missing', () => {
  const native = resolveSystemWatcherCommand({
    resolveScriptPath: (name) => `C:\\app\\electron\\${name}`,
    electronPid: 1234,
    overlayHwnd: '5678',
    fsMod: { existsSync: (p) => p.endsWith(WATCHER_EXE_NAME) },
    platform: 'win32',
  });
  assert.equal(native.mode, 'native');
  assert.ok(native.command.endsWith(WATCHER_EXE_NAME));
  assert.deepEqual(native.args, ['-ElectronPid', '1234', '-OverlayHwnd', '5678']);

  const fallback = resolveSystemWatcherCommand({
    resolveScriptPath: (name) => `C:\\app\\electron\\${name}`,
    electronPid: 1234,
    overlayHwnd: '5678',
    fsMod: { existsSync: () => false },
    platform: 'win32',
  });
  assert.equal(fallback.mode, 'powershell');
  assert.equal(fallback.command, 'powershell.exe');
  assert.ok(fallback.args.includes(`C:\\app\\electron\\${WATCHER_SCRIPT_NAME}`));
});

test('renderer memoryHygiene guards idle hibernation and collapsed layer mounting', () => {
  assert.equal(EXPANDED_IDLE_HIBERNATE_MS, 15000);
  assert.equal(shouldHibernateExpandedLayer({ islandMode: 'idle' }), true);
  assert.equal(shouldHibernateExpandedLayer({ islandMode: 'idle-live' }), true);
  assert.equal(shouldHibernateExpandedLayer({ islandMode: 'music-bar' }), true);
  assert.equal(shouldHibernateExpandedLayer({ islandMode: 'expanded' }), false);
  assert.equal(shouldHibernateExpandedLayer({ islandMode: 'idle', hasActiveOverlay: true }), false);
  assert.equal(shouldHibernateExpandedLayer({ islandMode: 'idle', hasActiveTimer: true }), false);
  assert.equal(shouldHibernateExpandedLayer({ islandMode: 'idle', isHovered: true }), false);

  assert.equal(shouldMountCollapsedLayer('peek', 'idle'), false);
  assert.equal(shouldMountCollapsedLayer('peek', 'peek'), true);
  assert.equal(shouldMountCollapsedLayer('focus-bar', 'focus-bar-media', true), true);
});

test('wake_word.py strictly lazy-imports faster_whisper, ctranslate2, numpy, and pyaudio', { skip: process.platform !== 'win32' }, () => {
  const pyCandidates = [
    path.resolve(ROOT, '..', 'JARVIS', 'venv', 'Scripts', 'python.exe'),
    'python',
  ];
  const pyExe = pyCandidates.find((p) => p === 'python' || fs.existsSync(p));
  const runtimeDir = path.join(ROOT, 'electron', 'bedo-runtime');
  const script = [
    'import sys, json',
    `sys.path.insert(0, ${JSON.stringify(runtimeDir)})`,
    'import wake_word',
    'loaded = [m for m in ("faster_whisper", "ctranslate2", "numpy", "pyaudio", "webrtcvad", "vosk", "pyrnnoise") if m in sys.modules]',
    'print(json.dumps({"loaded": loaded}))',
  ].join('; ');
  const out = execFileSync(pyExe, ['-c', script], { encoding: 'utf8', windowsHide: true, timeout: 10000 }).trim();
  const parsed = JSON.parse(out.split(/\r?\n/).pop());
  assert.deepEqual(parsed.loaded, [], `Expected zero heavy ML/audio imports on wake_word import, got: ${parsed.loaded.join(', ')}`);
});

test('win-system-watcher.exe emits valid JSONL, responds to query-audio, stays lightweight, and exits on stdin close', { skip: process.platform !== 'win32' }, async () => {
  const exePath = path.join(ROOT, 'electron', WATCHER_EXE_NAME);
  assert.ok(fs.existsSync(exePath), `Expected compiled native watcher at ${exePath}`);

  const proc = spawn(exePath, ['-ElectronPid', String(process.pid), '-OverlayHwnd', '0'], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  });

  const events = [];
  let buf = '';
  proc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() || '';
    for (const line of lines) {
      const t = line.trim();
      if (t.startsWith('{')) {
        try { events.push(JSON.parse(t)); } catch {}
      }
    }
  });

  await new Promise((resolve) => setTimeout(resolve, 1200));
  proc.stdin.write('query-audio\n');
  await new Promise((resolve) => setTimeout(resolve, 500));

  let privateWsMB = 0;
  try {
    const raw = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `$p = Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object { $_.IDProcess -eq ${proc.pid} } | Select-Object -First 1; if ($p) { [math]::Round($p.WorkingSetPrivate / 1MB, 1) } else { 0 }`,
      ],
      { encoding: 'utf8', windowsHide: true, timeout: 8000 }
    ).trim();
    privateWsMB = parseFloat(raw.replace(',', '.')) || 0;
  } catch {}

  const exited = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      try { proc.kill(); } catch {}
      reject(new Error('win-system-watcher.exe did not exit after stdin close'));
    }, 4000);
    proc.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });

  proc.stdin.end();
  await exited;

  assert.ok(events.some((e) => e.event === 'init-audio' || e.event === 'app-context'), 'Expected init-audio or app-context event');
  assert.ok(privateWsMB < 25, `Expected native watcher Private WS < 25 MB, got ${privateWsMB} MB`);
});
