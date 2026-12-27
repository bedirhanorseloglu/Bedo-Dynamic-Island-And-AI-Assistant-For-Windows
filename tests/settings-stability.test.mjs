import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');

const {
  DEFAULT_REVEAL_FALLBACK_MS,
  buildSettingsWindowOptions,
  attachSettingsWindowReveal,
} = require('../electron/settings-window-policy.cjs');

test('buildSettingsWindowOptions configures flicker-safe transparent frameless window', () => {
  const opts = buildSettingsWindowOptions({
    width: 1180,
    height: 780,
    x: 100,
    y: 60,
    minWidth: 940,
    minHeight: 620,
    icon: 'mock-icon',
    preloadPath: '/tmp/preload.cjs',
    devTools: false,
  });

  assert.equal(opts.show, false);
  assert.equal(opts.paintWhenInitiallyHidden, true);
  assert.equal(opts.frame, false);
  assert.equal(opts.transparent, true);
  assert.equal(opts.hasShadow, false);
  assert.equal(opts.backgroundColor, '#00000000');
  assert.equal(opts.webPreferences.preload, '/tmp/preload.cjs');
  assert.equal(opts.webPreferences.contextIsolation, true);
  assert.equal(opts.webPreferences.nodeIntegration, false);
});

test('attachSettingsWindowReveal reveals once on ready-to-show and clears fallback timer', () => {
  const listeners = new Map();
  let showCount = 0;
  let focusCount = 0;
  let clearedId = null;

  const fakeWin = {
    once(event, cb) {
      listeners.set(event, cb);
    },
    isDestroyed: () => false,
    show: () => { showCount += 1; },
    focus: () => { focusCount += 1; },
  };

  attachSettingsWindowReveal(fakeWin, {
    fallbackDelayMs: DEFAULT_REVEAL_FALLBACK_MS,
    setTimeoutFn: () => 42,
    clearTimeoutFn: (id) => { clearedId = id; },
  });

  assert.equal(showCount, 0);
  listeners.get('ready-to-show')();
  listeners.get('ready-to-show')();

  assert.equal(showCount, 1);
  assert.equal(focusCount, 1);
  assert.equal(clearedId, 42);
});

test('attachSettingsWindowReveal falls back to timer if ready-to-show is delayed', () => {
  let scheduledCb = null;
  let showCount = 0;
  const fakeWin = {
    once() {},
    isDestroyed: () => false,
    show: () => { showCount += 1; },
    focus: () => {},
  };

  attachSettingsWindowReveal(fakeWin, {
    fallbackDelayMs: 300,
    setTimeoutFn: (cb) => {
      scheduledCb = cb;
      return 7;
    },
    clearTimeoutFn: () => {},
  });

  assert.equal(typeof scheduledCb, 'function');
  scheduledCb();
  assert.equal(showCount, 1);
});

test('settings-compositor-stability.css neutralizes nested backdrop-filter and hover jitter and is wired into SettingsApp', () => {
  const cssPath = path.join(ROOT, 'src', 'components', 'settings-stability', 'settings-compositor-stability.css');
  const css = fs.readFileSync(cssPath, 'utf8');
  const settingsApp = fs.readFileSync(path.join(ROOT, 'src', 'SettingsApp.jsx'), 'utf8');

  assert.ok(css.includes('backdrop-filter: none !important;'));
  assert.ok(css.includes('-webkit-backdrop-filter: none !important;'));
  assert.ok(css.includes('scrollbar-gutter: stable;'));
  assert.ok(css.includes('.sidebar-nav-btn:hover'));
  assert.ok(settingsApp.includes("import './components/settings-stability/settings-compositor-stability.css';"));
});
