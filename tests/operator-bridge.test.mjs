import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import {
  shouldTriggerOperator,
  shouldRouteImageToOperator,
} from '../src/operator/intentClassifier.mjs';
import {
  createInitialOperatorStatus,
  getDynamicOperatorWidth,
  isOperatorActive,
  reduceOperatorStatus,
} from '../src/operator/operatorState.mjs';

const require = createRequire(import.meta.url);
const {
  OperatorBridge,
  computeHighlightDipBounds,
  normalizeOperatorProvider,
  resolveOperatorPaths,
  buildHighlightHtml,
} = require('../electron/operator-bridge.cjs');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function createFakeProcess() {
  const proc = new EventEmitter();
  proc.killed = false;
  proc.stdout = new EventEmitter();
  proc.stderr = new EventEmitter();
  proc.written = [];
  proc.stdin = new EventEmitter();
  proc.stdin.destroyed = false;
  proc.stdin.write = (chunk) => {
    for (const line of String(chunk).split('\n')) {
      const clean = line.trim();
      if (clean) {
        const msg = JSON.parse(clean);
        proc.written.push(msg);
        if (msg.cmd === 'shutdown') {
          queueMicrotask(() => {
            if (!proc.killed) {
              proc.killed = true;
              proc.emit('exit', 0, null);
            }
          });
        }
      }
    }
    return true;
  };
  proc.kill = () => {
    proc.killed = true;
    proc.emit('exit', 0, 'SIGTERM');
  };
  proc.emitJson = (obj) => {
    proc.stdout.emit('data', Buffer.from(`${JSON.stringify(obj)}\n`, 'utf8'));
  };
  return proc;
}

test('Operator keeps local tasks, updates and pending approvals isolated', async () => {
  const proc = createFakeProcess();
  const bridge = new OperatorBridge({
    spawn: (_exe, _args, { env }) => {
      assert.equal(Object.keys(env).some(key => /^(BEDO_)?(OPENAI|GEMINI|ANTHROPIC)_API_KEY$/i.test(key)), false);
      return proc;
    },
    getSettingsFn: () => ({ claudeEnabled: false, geminiEnabled: false, codexEnabled: false }),
    resolvePathsFn: () => ({
      projectDir: REPO_ROOT, pythonExe: process.execPath, runnerScript: __filename, available: true,
    }),
  });
  try {
    const { taskId } = bridge.startTask({ goal: 'Open display settings' });
    assert.ok(taskId);
    assert.equal(proc.written[0].provider, 'local');
    proc.emitJson({ type: 'task_completed', task_id: 'old' });
    assert.equal(bridge.getStatus().taskId, taskId);
    assert.equal(bridge.steerTask({ taskId: 'old', text: 'stop' }).ok, false);
    bridge.steerTask({ taskId, text: 'Instead open sound settings' });
    proc.emitJson({ type: 'task_steered', task_id: taskId, text: 'Instead open sound settings' });
    assert.equal(bridge.getStatus().goal, 'Open display settings  Instead open sound settings');
    proc.emitJson({ type: 'approval_request', task_id: taskId, approval_id: 'a' });
    const request = { taskId, approvalId: 'a' };
    assert.equal(bridge.resolveApproval({ ...request, approved: 'false' }).ok, false);
    proc.stdin.destroyed = true;
    assert.equal(bridge.resolveApproval({ ...request, approved: true }).ok, false);
    assert.equal(bridge.getStatus().pendingApproval.approvalId, 'a');
    proc.stdin.destroyed = false;
    assert.equal(bridge.resolveApproval({ ...request, approved: true }).ok, true);
    proc.emitJson({ type: 'task_completed', task_id: taskId });
    proc.emitJson({ type: 'task_started', task_id: taskId });
    assert.equal(bridge.getStatus().taskId, null);
  } finally {
    await bridge.stop();
  }
});

function createFakeScreen(scaleByPoint) {
  return {
    screenToDipRect(_win, rect) {
      const scale = scaleByPoint ? scaleByPoint(rect.x, rect.y) : 1;
      return {
        x: rect.x / scale,
        y: rect.y / scale,
        width: rect.width / scale,
        height: rect.height / scale,
      };
    },
    screenToDipPoint(pt) {
      const scale = scaleByPoint ? scaleByPoint(pt.x, pt.y) : 1;
      return { x: pt.x / scale, y: pt.y / scale };
    },
  };
}

function createFakeBrowserWindowRegistry() {
  const created = [];
  class FakeBrowserWindow extends EventEmitter {
    constructor(opts) {
      super();
      this.opts = opts;
      this.bounds = { x: opts.x, y: opts.y, width: opts.width, height: opts.height };
      this.ignoreMouseCalls = [];
      this.alwaysOnTopCalls = [];
      this.loadedUrls = [];
      this.shownInactive = 0;
      this.hidden = 0;
      this.destroyed = false;
      created.push(this);
    }
    isDestroyed() { return this.destroyed; }
    setAlwaysOnTop(...args) { this.alwaysOnTopCalls.push(args); }
    setVisibleOnAllWorkspaces() {}
    setIgnoreMouseEvents(flag) { this.ignoreMouseCalls.push(flag); }
    setBounds(b) { this.bounds = { ...b }; }
    loadURL(url) { this.loadedUrls.push(url); }
    showInactive() { this.shownInactive += 1; }
    hide() { this.hidden += 1; }
    destroy() { this.destroyed = true; this.emit('closed'); }
  }
  return { FakeBrowserWindow, created };
}

test('OperatorBridge enforces bootstrap guard, provider normalization, busy lock, and JSONL event lifecycle', async () => {
  // 1. Bootstrap state guard (downloading-python / installing-deps / error)
  const bootstrappingBridge = new OperatorBridge({
    getBootstrapStateFn: () => ({ state: 'downloading-python', detail: 'Downloading...' }),
    getSettingsFn: () => ({ geminiApiKey: 'g-key', language: 'en' }),
    resolvePathsFn: () => ({ projectDir: REPO_ROOT, pythonExe: process.execPath, runnerScript: __filename, available: true }),
  });
  const bootRes = bootstrappingBridge.startTask({ goal: 'Open Notepad', language: 'en' });
  assert.equal(bootRes.ok, false);
  assert.equal(bootRes.bootstrapping, true);
  assert.equal(bootstrappingBridge.getStatus().state, 'idle');

  const installingBridge = new OperatorBridge({
    getBootstrapStateFn: () => ({ state: 'installing-deps', detail: 'Installing...' }),
    getSettingsFn: () => ({ geminiApiKey: 'g-key', language: 'tr' }),
    resolvePathsFn: () => ({ projectDir: REPO_ROOT, pythonExe: process.execPath, runnerScript: __filename, available: true }),
  });
  const installRes = installingBridge.startTask({ goal: 'Not defterini aç', language: 'tr' });
  assert.equal(installRes.ok, false);
  assert.equal(installRes.bootstrapping, true);

  const errorBootBridge = new OperatorBridge({
    getBootstrapStateFn: () => ({ state: 'error', detail: 'Network failed' }),
    getSettingsFn: () => ({ geminiApiKey: 'g-key', language: 'en' }),
    resolvePathsFn: () => ({ projectDir: REPO_ROOT, pythonExe: '', runnerScript: '', available: false }),
  });
  const bootErrRes = errorBootBridge.startTask({ goal: 'Open Notepad', language: 'en' });
  assert.equal(bootErrRes.ok, false);
  assert.match(bootErrRes.error, /Network failed/);

  // 2. Provider normalization
  assert.equal(normalizeOperatorProvider('claude'), 'anthropic');
  assert.equal(normalizeOperatorProvider('Anthropic'), 'anthropic');
  assert.equal(normalizeOperatorProvider('codex'), 'openai');
  assert.equal(normalizeOperatorProvider('gpt'), 'openai');
  assert.equal(normalizeOperatorProvider('gemini'), 'gemini');

  // 3. Full mock worker flow + single-task busy guard
  let fakeProc = null;
  let revealCount = 0;
  const { FakeBrowserWindow, created } = createFakeBrowserWindowRegistry();
  const bridge = new OperatorBridge({
    spawn: () => {
      fakeProc = createFakeProcess();
      return fakeProc;
    },
    BrowserWindow: FakeBrowserWindow,
    screen: createFakeScreen(() => 1.5),
    getBootstrapStateFn: () => ({ state: 'ready' }),
    getSettingsFn: () => ({
      language: 'tr',
      anthropicApiKey: 'ant-key',
      openaiApiKey: 'oai-key',
      geminiApiKey: 'gem-key',
    }),
    resolvePathsFn: () => ({
      projectDir: path.join(REPO_ROOT, 'electron', 'bedo-runtime'),
      pythonExe: process.execPath,
      runnerScript: __filename,
      available: true,
    }),
    onRevealIslandFn: () => { revealCount += 1; },
  });

  const events = [];
  bridge.on('event', (e) => events.push(e));

  const startRes = bridge.startTask({ goal: 'Dosyayı sil', provider: 'claude', language: 'tr' });
  assert.equal(startRes.ok, true);
  assert.equal(startRes.provider, 'anthropic');
  assert.equal(revealCount, 1);
  assert.ok(fakeProc);
  assert.equal(fakeProc.written[0].cmd, 'start_task');
  assert.equal(fakeProc.written[0].provider, 'anthropic');

  // Busy rejection while active
  const busyRes = bridge.startTask({ goal: 'Başka görev', language: 'tr' });
  assert.equal(busyRes.ok, false);
  assert.equal(busyRes.busy, true);

  // Worker emits ready, step_update, target_highlight, approval_request, task_completed
  fakeProc.emitJson({ type: 'ready', version: '1.0' });
  fakeProc.emitJson({
    type: 'step_update',
    task_id: startRes.taskId,
    step_index: 1,
    max_steps: 18,
    phase: 'locating',
    label: 'Buton bulunuyor',
    strategy: 'uia',
  });
  fakeProc.emitJson({
    type: 'target_highlight',
    task_id: startRes.taskId,
    action: 'click',
    rect: { x: 300, y: 150, width: 150, height: 60 },
    strategy: 'uia',
    label: 'Sil',
    duration_ms: 400,
  });
  assert.equal(created.length, 1);
  assert.equal(created[0].opts.transparent, true);
  assert.equal(created[0].opts.focusable, false);
  assert.deepEqual(created[0].ignoreMouseCalls, [true, true]);

  fakeProc.emitJson({
    type: 'approval_request',
    task_id: startRes.taskId,
    approval_id: 'appr-1',
    action_type: 'delete_file',
    risk_level: 'critical',
    summary: 'Dosya silinecek',
    detail: 'C:/tmp/demo.txt',
  });
  assert.equal(bridge.getStatus().state, 'awaiting_approval');
  assert.equal(bridge.getStatus().pendingApproval.approvalId, 'appr-1');
  assert.equal(revealCount, 2);

  const approveRes = bridge.resolveApproval({ taskId: startRes.taskId, approvalId: 'appr-1', approved: true });
  assert.equal(approveRes.ok, true);
  assert.equal(fakeProc.written.at(-1).cmd, 'approval_response');
  assert.equal(fakeProc.written.at(-1).approved, true);

  fakeProc.emitJson({
    type: 'task_completed',
    task_id: startRes.taskId,
    summary: 'Tamamlandı',
    steps_executed: 1,
  });
  assert.equal(bridge.getStatus().state, 'completed');
  assert.ok(events.some((e) => e.type === 'step_update'));
  assert.ok(events.some((e) => e.type === 'approval_request'));
  assert.ok(events.some((e) => e.type === 'task_completed'));

  await bridge.stop();
});

test('resolveOperatorPaths falls back to runner.pyc when runner.py is absent', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bedo-op-pyc-'));
  try {
    const opDir = path.join(tmpDir, 'operator');
    fs.mkdirSync(opDir, { recursive: true });
    const pycPath = path.join(opDir, 'runner.pyc');
    fs.writeFileSync(pycPath, 'pyc-stub');

    const resolved = resolveOperatorPaths({
      customProjectDir: tmpDir,
      resolvePythonFn: () => process.execPath,
    });
    assert.equal(resolved.runnerScript, pycPath);
    assert.equal(resolved.available, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Global Escape shortcut lifecycle: registers only when active, re-arms, handles register=false, unregisters on stop/power pause', async () => {
  const registered = new Map();
  let returnFalseOnRegister = false;
  const fakeGs = {
    register(accel, cb) {
      if (returnFalseOnRegister) return false;
      registered.set(accel, cb);
      return true;
    },
    unregister(accel) {
      registered.delete(accel);
    },
  };

  let fakeProc = null;
  const bridge = new OperatorBridge({
    globalShortcut: fakeGs,
    spawn: () => {
      fakeProc = createFakeProcess();
      return fakeProc;
    },
    getBootstrapStateFn: () => ({ state: 'ready' }),
    getSettingsFn: () => ({ geminiApiKey: 'gem-key', language: 'en' }),
    resolvePathsFn: () => ({
      projectDir: REPO_ROOT,
      pythonExe: process.execPath,
      runnerScript: __filename,
      available: true,
    }),
  });

  // Idle -> not registered
  assert.equal(bridge.syncEscapeShortcut(), false);
  assert.equal(registered.has('Escape'), false);

  // Start task -> Escape registered
  const res = bridge.startTask({ goal: 'Focus Chrome', language: 'en' });
  assert.equal(res.ok, true);
  assert.equal(registered.has('Escape'), true);

  // Simulate main.cjs globalShortcut.unregisterAll() followed by syncEscapeShortcut()
  registered.clear();
  assert.equal(bridge.syncEscapeShortcut(), true);
  assert.equal(registered.has('Escape'), true);

  // Pressing registered Escape callback triggers stopTask('esc_shortcut') and unregisters
  registered.get('Escape')();
  assert.equal(registered.has('Escape'), false);
  assert.equal(fakeProc.written.at(-1).cmd, 'abort');
  assert.equal(fakeProc.written.at(-1).source, 'esc_shortcut');
  fakeProc.emitJson({ type: 'task_stopped', task_id: res.taskId, source: 'esc_shortcut', reason: 'Esc' });
  assert.equal(bridge.getStatus().state, 'stopped');

  // If register() returns false, bridge does not throw
  returnFalseOnRegister = true;
  const res2 = bridge.startTask({ goal: 'Another task', language: 'en' });
  assert.equal(res2.ok, true);
  assert.equal(registered.has('Escape'), false);

  // Re-enable register() and test abortOnPowerPause
  returnFalseOnRegister = false;
  assert.equal(bridge.syncEscapeShortcut(), true);
  assert.equal(registered.has('Escape'), true);
  bridge.abortOnPowerPause();
  assert.equal(registered.has('Escape'), false);
  assert.equal(fakeProc.written.at(-1).source, 'power_pause');

  await bridge.stop();
});

test('computeHighlightDipBounds and highlight HTML enforce click-through, mixed DPI, negative secondary monitor, and integer >=1 bounds', () => {
  // Secondary left monitor at negative X (-1920..-1) with 125% scaling
  const screenApi = createFakeScreen((x) => (x < 0 ? 1.25 : 2.0));
  const dipLeft = computeHighlightDipBounds(
    { rect: { x: -1250, y: 250, width: 100, height: 50 } },
    screenApi,
    18
  );
  // -1250/1.25 = -1000; 250/1.25 = 200; 100/1.25 = 80; 50/1.25 = 40; padded by 18
  assert.deepEqual(dipLeft, {
    x: -1018,
    y: 182,
    width: 116,
    height: 76,
  });

  // Tiny zero-area rect on 200% display -> clamped to integer width >= 1, height >= 1
  const dipTiny = computeHighlightDipBounds(
    { rect: { x: 400, y: 400, width: 0, height: 0 } },
    screenApi,
    0
  );
  assert.ok(Number.isInteger(dipTiny.width) && dipTiny.width >= 1);
  assert.ok(Number.isInteger(dipTiny.height) && dipTiny.height >= 1);

  const html = buildHighlightHtml({ label: 'Search', strategy: 'vision', action: 'click' });
  assert.match(html, /pointer-events:\s*none\s*!important/i);
});

test('intentClassifier and operatorState handle TR/EN intents, Agent Mode, Buddy exclusion, and state transitions', () => {
  // TR + EN desktop automation intents (including Turkish uppercase 'İ' and inflected terminal)
  assert.equal(shouldTriggerOperator({ text: "Chrome'u aç ve hava durumunu ara" }).trigger, true);
  assert.equal(shouldTriggerOperator({ text: 'Click the submit button on my screen' }).trigger, true);
  assert.equal(shouldTriggerOperator({ text: 'Open Notepad and type hello' }).trigger, true);
  assert.equal(shouldTriggerOperator({ text: 'Masaüstündeki dosyayı taşı' }).trigger, true);
  assert.equal(shouldTriggerOperator({ text: 'İndir ve masaüstüne kaydet' }).trigger, true);
  assert.equal(shouldTriggerOperator({ text: 'BUTONA TİKLA' }).trigger, true);
  assert.equal(shouldTriggerOperator({ text: 'MASAÜSTÜNDEKİ DOSYAYI SİL' }).trigger, true);
  assert.equal(shouldTriggerOperator({ text: 'RAPORU İNDİR VE AÇ' }).trigger, true);
  assert.equal(shouldTriggerOperator({ text: 'Terminalde dir komutunu çalıştır' }).trigger, true);

  // Normal chat & negative/interrogative guards stay in chat when Agent Mode is OFF
  assert.equal(shouldTriggerOperator({ text: 'Hava durumu nasıl?' }).trigger, false);
  assert.equal(shouldTriggerOperator({ text: 'Pil durumu nedir?' }).trigger, false);
  assert.equal(shouldTriggerOperator({ text: 'Saat kaç?' }).trigger, false);
  assert.equal(shouldTriggerOperator({ text: 'Translate: merhaba dünya' }).trigger, false);
  assert.equal(shouldTriggerOperator({ text: 'ÇEVİR: Open Notepad and click Save' }).trigger, false);
  assert.equal(shouldTriggerOperator({ text: 'React nedir?' }).trigger, false);
  assert.equal(shouldTriggerOperator({ text: 'What is on my screen?' }).trigger, false);
  assert.equal(shouldTriggerOperator({ text: 'Explain what is on the screen' }).trigger, false);
  assert.equal(shouldTriggerOperator({ text: 'Why is this error on my screen?' }).trigger, false);
  assert.equal(shouldTriggerOperator({ text: 'What does delete the file mean?' }).trigger, false);
  assert.equal(shouldTriggerOperator({ text: 'How does PowerShell work?' }).trigger, false);
  assert.equal(shouldTriggerOperator({ text: 'Bana kurumsal bir mail yaz' }).trigger, false);
  assert.equal(shouldTriggerOperator({ text: "Python'da dosya okuma kodu yaz" }).trigger, false);
  assert.equal(shouldTriggerOperator({ text: 'React buton bileşeni yaz' }).trigger, false);
  assert.equal(shouldTriggerOperator({ text: 'Write an email to my manager' }).trigger, false);
  assert.equal(shouldTriggerOperator({ text: 'Write Python code to read a file' }).trigger, false);

  // Agent Mode forces trigger when non-empty
  const agentRes = shouldTriggerOperator({ text: 'React nedir?', agentModeEnabled: true });
  assert.equal(agentRes.trigger, true);
  assert.equal(agentRes.reason, 'agent_mode');

  // Pending Bedo Buddy screenshot always stays in Buddy vision Q&A
  const buddyRes = shouldTriggerOperator({
    text: "Chrome'u aç ve tıkla",
    agentModeEnabled: true,
    hasPendingBuddyImage: true,
  });
  assert.equal(buddyRes.trigger, false);
  assert.equal(buddyRes.reason, 'vision_buddy');

  // State reducer & dynamic width (344 idle/running, 440 approval)
  let st = createInitialOperatorStatus();
  assert.equal(isOperatorActive(st), false);
  assert.equal(getDynamicOperatorWidth(st), 344);

  st = reduceOperatorStatus(st, { type: 'task_started', taskId: 't1', goal: 'Test' });
  assert.equal(st.state, 'running');
  assert.equal(isOperatorActive(st), true);
  assert.equal(getDynamicOperatorWidth(st), 344);

  st = reduceOperatorStatus(st, {
    type: 'approval_request',
    taskId: 't1',
    approval: { approvalId: 'a1', actionType: 'delete_file', summary: 'Delete', detail: 'a.txt' },
  });
  assert.equal(st.state, 'awaiting_approval');
  assert.equal(getDynamicOperatorWidth(st), 440);

  st = reduceOperatorStatus(st, { type: 'task_completed', summary: 'Done', stepsExecuted: 2 });
  assert.equal(st.state, 'completed');
  assert.equal(isOperatorActive(st), false);
  assert.equal(getDynamicOperatorWidth(st), 344);
});

test('Static guardrails: no Sparkles/emoji, no stdlib operator shadowing, personalized Bedo, and zero new dock tabs', () => {
  const forbiddenIcon = 'Spar' + 'kles';
  const forbiddenEmoji = '\u2728';

  const operatorFiles = [
    path.join(REPO_ROOT, 'electron', 'operator-bridge.cjs'),
    path.join(REPO_ROOT, 'electron', 'operator-paths.cjs'),
    path.join(REPO_ROOT, 'electron', 'operator-highlight.cjs'),
    path.join(REPO_ROOT, 'electron', 'robo-vision.cjs'),
    path.join(REPO_ROOT, 'src', 'operator', 'intentClassifier.mjs'),
    path.join(REPO_ROOT, 'src', 'operator', 'imageAttachment.mjs'),
    path.join(REPO_ROOT, 'src', 'operator', 'operatorState.mjs'),
    path.join(REPO_ROOT, 'src', 'components', 'operator', 'OperatorLiveStrip.jsx'),
    path.join(REPO_ROOT, 'src', 'components', 'operator', 'OperatorAgentToggle.jsx'),
    path.join(REPO_ROOT, 'src', 'components', 'operator', 'useOperatorController.js'),
    path.join(REPO_ROOT, 'src', 'components', 'operator', 'operator.css'),
    path.join(REPO_ROOT, 'electron', 'bedo-runtime', 'operator', 'runner.py'),
    ...fs.readdirSync(path.join(REPO_ROOT, 'electron', 'bedo-runtime', 'operator', 'operator_core'))
      .filter((f) => f.endsWith('.py'))
      .map((f) => path.join(REPO_ROOT, 'electron', 'bedo-runtime', 'operator', 'operator_core', f)),
  ];

  for (const filePath of operatorFiles) {
    assert.equal(fs.existsSync(filePath), true, `Missing operator file: ${filePath}`);
    const content = fs.readFileSync(filePath, 'utf8');
    assert.equal(content.includes(forbiddenIcon), false, `Found forbidden icon in ${filePath}`);
    assert.equal(content.includes(forbiddenEmoji), false, `Found forbidden emoji in ${filePath}`);
    assert.equal(content.includes('operator-live-dot'), false, `Found forbidden operator-live-dot in ${filePath}`);
    assert.equal(content.includes('operator-agent-toggle-dot'), false, `Found forbidden operator-agent-toggle-dot in ${filePath}`);
  }

  // No operator/__init__.py shadowing Python stdlib operator
  assert.equal(
    fs.existsSync(path.join(REPO_ROOT, 'electron', 'bedo-runtime', 'operator', '__init__.py')),
    false
  );

  // Personalized Bedo rendering in OperatorLiveStrip.jsx
  const liveStripSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'components', 'operator', 'OperatorLiveStrip.jsx'),
    'utf8'
  );
  assert.match(liveStripSrc, /<BedoLogoMark[^>]*appearance=\{settings\}/);
  assert.match(liveStripSrc, /resolveRoboAppearance\(settings\)/);

  // The dock registry lives in the shared DockTabs component.
  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'src', 'App.jsx'), 'utf8');
  assert.match(appSrc, /<DockTabs\b/);
  const dock = fs.readFileSync(path.join(REPO_ROOT, 'src/components/island/DockTabs.jsx'), 'utf8');
  const navMatch = dock.match(/const\s+tabs\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(navMatch, 'Could not locate tabs in DockTabs.jsx');
  const activeNavIds = [...navMatch[1].matchAll(/^\s*\['([^']+)'/gm)].map(m => m[1]);
  assert.deepEqual(activeNavIds, ['home', 'music', 'drop', 'robo', 'timer', 'sleep', 'notes', 'cal', 'perf']);
});

test('buildHighlightHtml renders personalized Bedo Buddy Orb cursor with outfit, eyeColorHex, bodyColor, and click-through', () => {
  const html = buildHighlightHtml({
    label: 'Submit',
    strategy: 'vision',
    action: 'click',
    appearance: {
      bodyColor: 'Blue',
      eyeColorHex: '#22d3ee',
      outfit: 'Crown',
    },
  });

  assert.match(html, /pointer-events:\s*none\s*!important/i);
  assert.match(html, /\.orb\s*\{/);
  assert.match(html, /\.eye\s*\{/);
  assert.match(html, /#22d3ee/i);
  assert.match(html, /data-body-color="Blue"/);
  assert.match(html, /data-outfit="Crown"/);
  assert.match(html, /orb-outfit-crown/);
  assert.match(html, /<polygon\b/i);
  assert.match(html, /59,\s*130,\s*246/);
});

test('Pre-warmed highlight window loads once, queues/flushes via did-finish-load + executeJavaScript, and enforces >=128x112 DIP clip-free bounds', async () => {
  const created = [];
  class FakeOrbBrowserWindow extends EventEmitter {
    constructor(opts) {
      super();
      this.opts = opts;
      this.bounds = { x: opts.x, y: opts.y, width: opts.width, height: opts.height };
      this.ignoreMouseCalls = [];
      this.loadedUrls = [];
      this.shownInactive = 0;
      this.destroyed = false;
      this.webContents = new EventEmitter();
      this.webContents.executed = [];
      this.webContents.executeJavaScript = (script) => {
        this.webContents.executed.push(script);
        return Promise.resolve();
      };
      created.push(this);
    }
    isDestroyed() { return this.destroyed; }
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    setIgnoreMouseEvents(flag) { this.ignoreMouseCalls.push(flag); }
    setBounds(b) { this.bounds = { ...b }; }
    loadURL(url) { this.loadedUrls.push(url); }
    showInactive() { this.shownInactive += 1; }
    hide() {}
    destroy() { this.destroyed = true; this.emit('closed'); }
  }

  let fakeProc = null;
  const bridge = new OperatorBridge({
    spawn: () => {
      fakeProc = createFakeProcess();
      return fakeProc;
    },
    BrowserWindow: FakeOrbBrowserWindow,
    screen: createFakeScreen(() => 1.0),
    getBootstrapStateFn: () => ({ state: 'ready' }),
    getSettingsFn: () => ({
      language: 'en',
      geminiApiKey: 'gem-key',
      bodyColor: 'Mint',
      eyeColorHex: '#34d399',
      outfit: 'Halo',
    }),
    resolvePathsFn: () => ({
      projectDir: REPO_ROOT,
      pythonExe: process.execPath,
      runnerScript: __filename,
      available: true,
    }),
  });

  const startRes = bridge.startTask({ goal: 'Click tiny icon', language: 'en' });
  assert.equal(startRes.ok, true);

  // First target_highlight before did-finish-load: queued, loadURL called once, >= 128x112 DIP
  fakeProc.emitJson({
    type: 'target_highlight',
    task_id: startRes.taskId,
    action: 'click',
    rect: { x: 100, y: 100, width: 12, height: 10 },
    strategy: 'uia',
    label: 'Tiny',
    duration_ms: 500,
  });

  assert.equal(created.length, 1);
  const win = created[0];
  assert.equal(win.loadedUrls.length, 1);
  assert.deepEqual(win.ignoreMouseCalls, [true, true]);
  assert.ok(win.bounds.width >= 128, `Expected width >= 128, got ${win.bounds.width}`);
  assert.ok(win.bounds.height >= 112, `Expected height >= 112, got ${win.bounds.height}`);
  assert.equal(win.webContents.executed.length, 0);

  // Flush queued highlight update on did-finish-load
  win.webContents.emit('did-finish-load');
  assert.equal(win.webContents.executed.length, 1);
  assert.match(win.webContents.executed[0], /__updateBedoHighlight/);
  assert.match(win.webContents.executed[0], /"outfit":"Halo"/);
  assert.match(win.webContents.executed[0], /"eyeColorHex":"#34d399"/);

  // Second target_highlight reuses pre-warmed window without calling loadURL again
  fakeProc.emitJson({
    type: 'target_highlight',
    task_id: startRes.taskId,
    action: 'double_click',
    point: { x: 500, y: 400 },
    strategy: 'vision',
    label: 'Next',
    duration_ms: 500,
  });
  assert.equal(created.length, 1);
  assert.equal(win.loadedUrls.length, 1);
  assert.equal(win.webContents.executed.length, 2);
  assert.deepEqual(win.ignoreMouseCalls, [true, true, true]);
  assert.match(win.webContents.executed[1], /"action":"double_click"/);

  await bridge.stop();
});

test('OperatorBridge recovers cleanly after _abortTimeoutMs force-kill and isolates stale worker exit', async () => {
  const procs = [];
  const bridge = new OperatorBridge({
    abortTimeoutMs: 60,
    spawn: () => {
      const p = createFakeProcess();
      // First worker ignores abort and delays exit on kill() so we can test stale exit isolation
      if (procs.length === 0) {
        p.kill = () => {
          p.killed = true;
          // Do NOT emit exit synchronously; simulate delayed OS reaping
        };
      }
      procs.push(p);
      return p;
    },
    getBootstrapStateFn: () => ({ state: 'ready' }),
    getSettingsFn: () => ({ geminiApiKey: 'gem-key', language: 'en' }),
    resolvePathsFn: () => ({
      projectDir: REPO_ROOT,
      pythonExe: process.execPath,
      runnerScript: __filename,
      available: true,
    }),
  });

  const events = [];
  bridge.on('event', (e) => events.push(e));

  const res1 = bridge.startTask({ taskId: 't-hang', goal: 'Hung task', language: 'en' });
  assert.equal(res1.ok, true);
  assert.equal(procs.length, 1);

  bridge.stopTask('stop_button');
  assert.equal(bridge.getStatus().state, 'stopping');

  // Wait past _abortTimeoutMs (60ms) so bridge force-kills and resets to stopped
  await new Promise((r) => setTimeout(r, 110));
  assert.equal(procs[0].killed, true);
  assert.equal(bridge.getStatus().state, 'stopped');
  assert.equal(bridge.getStatus().taskId, null);
  assert.ok(events.some((e) => e.type === 'task_stopped' && e.taskId === 't-hang'));

  // Start second task immediately -> spawns fresh worker #2
  const res2 = bridge.startTask({ taskId: 't-recover', goal: 'Recovered task', language: 'en' });
  assert.equal(res2.ok, true);
  assert.equal(procs.length, 2);
  assert.equal(bridge.getStatus().state, 'running');
  assert.equal(bridge.getStatus().taskId, 't-recover');

  // Stale exit from old proc #1 must NOT clobber running task #2
  procs[0].emit('exit', 1, 'SIGKILL');
  assert.equal(bridge.getStatus().state, 'running');
  assert.equal(bridge.getStatus().taskId, 't-recover');

  procs[1].emitJson({ type: 'task_completed', task_id: 't-recover', summary: 'Recovered ok', steps_executed: 1 });
  assert.equal(bridge.getStatus().state, 'completed');

  await bridge.stop();
});

test('OperatorBridge respects provider enabled flags, hides highlight on observing, and forwards ignored_hwnds', async () => {
  let fakeProc = null;
  let hiddenCount = 0;
  let contentProtected = false;
  let currentSettings = {
    language: 'Türkçe',
    geminiApiKey: 'disabled-gem-key',
    geminiEnabled: false,
    codexApiKey: 'active-openai-key',
    codexEnabled: true,
  };

  class CaptureSafeHighlightWindow extends EventEmitter {
    constructor(opts) {
      super();
      this.bounds = { ...opts };
      this.destroyed = false;
      this.webContents = new EventEmitter();
      this.webContents.executeJavaScript = () => Promise.resolve();
    }
    isDestroyed() { return this.destroyed; }
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    setIgnoreMouseEvents() {}
    setContentProtection(flag) { contentProtected = Boolean(flag); }
    setBounds(b) { this.bounds = { ...b }; }
    loadURL() {}
    showInactive() {}
    hide() { hiddenCount += 1; }
    destroy() { this.destroyed = true; this.emit('closed'); }
  }

  const bridge = new OperatorBridge({
    spawn: () => {
      fakeProc = createFakeProcess();
      return fakeProc;
    },
    BrowserWindow: CaptureSafeHighlightWindow,
    screen: createFakeScreen(() => 1.0),
    getBootstrapStateFn: () => ({ state: 'ready' }),
    getSettingsFn: () => currentSettings,
    onPrepareDesktopTaskFn: () => ({ mainHwnd: 424242 }),
    resolvePathsFn: () => ({
      projectDir: REPO_ROOT,
      pythonExe: process.execPath,
      runnerScript: __filename,
      available: true,
    }),
  });

  // geminiEnabled=false must skip geminiApiKey and select openai
  const res = bridge.startTask({ goal: 'Chrome sekmesini değiştir', provider: 'Bedo' });
  assert.equal(res.ok, true);
  assert.equal(res.provider, 'openai');
  assert.deepEqual(fakeProc.written[0].ignored_hwnds, [424242]);

  fakeProc.emitJson({
    type: 'target_highlight',
    task_id: res.taskId,
    action: 'click',
    point: { x: 200, y: 200 },
    duration_ms: 950,
  });
  assert.equal(contentProtected, true);

  // Entering next step's observing phase must hide highlight immediately so screenshot is clean
  const beforeHide = hiddenCount;
  fakeProc.emitJson({
    type: 'step_update',
    task_id: res.taskId,
    step_index: 2,
    max_steps: 18,
    phase: 'observing',
    label: 'Ekran inceleniyor...',
  });
  assert.equal(hiddenCount, beforeHide + 1);

  // Dynamic key sync sends update_keys to live worker
  currentSettings = { ...currentSettings, geminiEnabled: true, geminiApiKey: 'fresh-gem' };
  assert.equal(bridge.updateApiKeys(), true);
  assert.equal(fakeProc.written.at(-1).cmd, 'update_keys');
  assert.equal(fakeProc.written.at(-1).gemini_api_key, 'fresh-gem');

  await bridge.stop();
});

test('Live mid-task steering, screenshot multimodal routing, and multi-provider robo-vision', async () => {
  const { analyzeScreenImage } = require('../electron/robo-vision.cjs');

  // 1) shouldRouteImageToOperator distinguishes Vision Q&A vs Desktop Action vs Live Steering
  assert.equal(shouldRouteImageToOperator({ text: '', agentModeEnabled: false }).trigger, false);
  assert.equal(shouldRouteImageToOperator({ text: 'Bu hatayı açıkla', agentModeEnabled: true }).trigger, false);
  assert.equal(shouldRouteImageToOperator({ text: 'Bu ne anlama geliyor?', agentModeEnabled: true }).trigger, false);
  assert.equal(shouldRouteImageToOperator({ text: 'Bu butona tıkla', agentModeEnabled: false }).trigger, true);
  assert.equal(shouldRouteImageToOperator({ text: 'Bu görseldekileri not defterine yaz', agentModeEnabled: false }).trigger, true);
  assert.equal(shouldRouteImageToOperator({ text: 'Formu doldur', agentModeEnabled: true }).trigger, true);
  const busySteer = shouldRouteImageToOperator({ text: 'Bu ne?', agentModeEnabled: false, operatorBusy: true });
  assert.equal(busySteer.trigger, true);
  assert.equal(busySteer.mode, 'steer');

  // 2) Expanded app/target recognition in shouldTriggerOperator
  assert.equal(shouldTriggerOperator({ text: "Spotify'da Tarkan çal" }).trigger, true);
  assert.equal(shouldTriggerOperator({ text: "YouTube'da müzik aç" }).trigger, true);
  assert.equal(shouldTriggerOperator({ text: 'Bu pencereyi kapat' }).trigger, true);

  // 3) Steering state width (468 when steeringOpen, 344 default, 440 approval)
  let st = createInitialOperatorStatus();
  st = reduceOperatorStatus(st, { type: 'task_started', taskId: 't-s1', goal: 'İlk görev' });
  st = reduceOperatorStatus(st, { type: 'set_steering_open', open: true });
  assert.equal(st.steeringOpen, true);
  assert.equal(getDynamicOperatorWidth(st), 468);
  st = reduceOperatorStatus(st, { type: 'task_steered', taskId: 't-s1', text: 'Sağdakine bas', label: 'Yönlendirildi' });
  assert.equal(st.steeringOpen, false);
  assert.equal(getDynamicOperatorWidth(st), 344);

  // 4) OperatorBridge.steerTask sends steer_task + reference_image live, and pure 'dur' stops task
  let fakeProc = null;
  const bridge = new OperatorBridge({
    spawn: () => {
      fakeProc = createFakeProcess();
      return fakeProc;
    },
    getBootstrapStateFn: () => ({ state: 'ready' }),
    getSettingsFn: () => ({ geminiApiKey: 'gem-k', language: 'Türkçe' }),
    resolvePathsFn: () => ({
      projectDir: REPO_ROOT,
      pythonExe: process.execPath,
      runnerScript: __filename,
      available: true,
    }),
  });

  const started = bridge.startTask({
    goal: 'Tarayıcıyı aç',
    referenceImageDataUrl: 'data:image/png;base64,AAAA',
  });
  assert.equal(started.ok, true);
  assert.equal(fakeProc.written[0].reference_image, 'data:image/png;base64,AAAA');

  const steered = bridge.steerTask({
    text: 'Hayır sağ üstteki butona bas',
    referenceImageDataUrl: 'data:image/jpeg;base64,BBBB',
  });
  assert.equal(steered.ok, true);
  assert.equal(steered.steered, true);
  const steerCmd = fakeProc.written.at(-1);
  assert.equal(steerCmd.cmd, 'steer_task');
  assert.equal(steerCmd.text, 'Hayır sağ üstteki butona bas');
  assert.equal(steerCmd.reference_image, 'data:image/jpeg;base64,BBBB');

  // Pure stop steer ('dur') triggers abort
  const stopRes = bridge.steerTask({ text: 'dur' });
  assert.equal(stopRes.ok, true);
  assert.equal(fakeProc.written.at(-1).cmd, 'abort');
  await bridge.stop();

  // 5) analyzeScreenImage filters thought parts and falls back to OpenAI when Gemini key is absent
  let gemResp = await analyzeScreenImage({
    payload: { imageDataUrl: 'data:image/png;base64,AAAA', question: 'Bu nedir?' },
    userSettings: { geminiApiKey: 'g-1', geminiEnabled: true },
    isTr: true,
    resolveGeminiModelsFn: async () => ['gemini-3.5-flash-lite'],
    fetchFn: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                { thought: true, text: 'Internal chain of thought...' },
                { thought: false, text: 'Bu bir ayar penceresidir.' },
              ],
            },
          },
        ],
      }),
    }),
  });
  assert.equal(gemResp.ok, true);
  assert.equal(gemResp.text, 'Bu bir ayar penceresidir.');

  let oaiResp = await analyzeScreenImage({
    payload: { imageDataUrl: 'data:image/png;base64,AAAA', question: 'Explain' },
    userSettings: { geminiApiKey: '', openaiApiKey: 'sk-test', codexEnabled: true },
    isTr: false,
    fetchFn: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: 'It is a dialog box.' } }],
      }),
    }),
  });
  assert.equal(oaiResp.ok, true);
  assert.equal(oaiResp.provider, 'OpenAI Vision');
  assert.equal(oaiResp.text, 'It is a dialog box.');

  // 6) Natural TR/EN approval & rejection steering + idempotent double-click resolveApproval + local file intent routing
  const apprProc = createFakeProcess();
  const apprEvents = [];
  const apprBridge = new OperatorBridge({
    spawn: () => apprProc,
    resolvePathsFn: () => ({
      projectDir: REPO_ROOT,
      pythonExe: process.execPath,
      runnerScript: __filename,
      available: true,
    }),
    getBootstrapStateFn: () => ({ state: 'ready' }),
    getSettingsFn: () => ({ geminiApiKey: 'g-key', geminiEnabled: true, language: 'tr' }),
  });
  apprBridge.on('event', (ev) => apprEvents.push(ev));
  const tStart = apprBridge.startTask({ goal: 'Dosyayı sil', language: 'tr' });
  apprProc.emitJson({
    type: 'approval_request',
    task_id: tStart.taskId,
    approval_id: 'appr-natural-1',
    action_type: 'delete_file',
    summary: 'Dosyayı Sil',
    detail: 'C:/tmp/eski.txt',
  });
  assert.equal(apprBridge.getStatus().state, 'awaiting_approval');

  // Natural 'tamam yap' approves instead of sending steer_task
  const natApprove = apprBridge.steerTask({ text: 'tamam yap' });
  assert.equal(natApprove.ok, true);
  assert.equal(apprProc.written.at(-1).cmd, 'approval_response');
  assert.equal(apprProc.written.at(-1).approved, true);
  assert.equal(apprBridge.getStatus().state, 'running');
  assert.equal(apprBridge.getStatus().pendingApproval, null);
  assert.equal(apprEvents.some((e) => e.type === 'approval_resolved' && e.approved === true), true);

  // Rapid duplicate click on the same approvalId returns ok + alreadyResolved=true
  const dupApprove = apprBridge.resolveApproval({
    taskId: tStart.taskId,
    approvalId: 'appr-natural-1',
    approved: true,
  });
  assert.equal(dupApprove.ok, true);
  assert.equal(dupApprove.alreadyResolved, true);

  // Natural 'hayır' rejects when awaiting_approval
  apprProc.emitJson({
    type: 'approval_request',
    task_id: tStart.taskId,
    approval_id: 'appr-natural-2',
    action_type: 'shell_command',
    summary: 'Komut çalıştır',
    detail: 'del /f *',
  });
  const natReject = apprBridge.steerTask({ text: 'hayır' });
  assert.equal(natReject.ok, true);
  assert.equal(apprProc.written.at(-1).cmd, 'approval_response');
  assert.equal(apprProc.written.at(-1).approved, false);
  await apprBridge.stop();

  // Local file discovery intents trigger Operator
  assert.equal(
    shouldTriggerOperator({ text: 'Bilgisayarımda rapor.pdf dosyasını bul ve aç' }).trigger,
    true
  );
  assert.equal(
    shouldTriggerOperator({ text: 'Belgelerdeki notlar.txt dosyasını düzenle' }).trigger,
    true
  );
});
