import { reviewPlayer } from './review-player.mjs';
import { RELEASES } from '../src/releases/releasesData.mjs';
import { getPreview } from '../src/releases/previewCatalog.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { transform as esbuildTransform } from 'esbuild';
import { parseAst } from 'rollup/parseAst';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const SRC_ROOT = path.join(REPO_ROOT, 'src');
const DIST_HTML = path.join(REPO_ROOT, 'dist', 'index.html');

// ============================================================================
// 1. Static AST TDZ Scanner across src/**/*.{js,jsx,mjs}
// ============================================================================

function collectSrcFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectSrcFiles(full, out);
    } else if (/\.(js|jsx|mjs)$/i.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function lineNumberAt(code, offset) {
  let line = 1;
  for (let i = 0; i < offset && i < code.length; i += 1) {
    if (code.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function collectPatternNames(pattern, out = []) {
  if (!pattern) return out;
  switch (pattern.type) {
    case 'Identifier':
      out.push(pattern.name);
      break;
    case 'AssignmentPattern':
      collectPatternNames(pattern.left, out);
      break;
    case 'RestElement':
      collectPatternNames(pattern.argument, out);
      break;
    case 'ArrayPattern':
      for (const el of pattern.elements) {
        if (el) collectPatternNames(el, out);
      }
      break;
    case 'ObjectPattern':
      for (const prop of pattern.properties) {
        if (prop.type === 'RestElement') collectPatternNames(prop.argument, out);
        else collectPatternNames(prop.value, out);
      }
      break;
    default:
      break;
  }
  return out;
}

function unwrapCallee(node) {
  let curr = node;
  while (curr) {
    if (curr.type === 'ParenthesizedExpression' || curr.type === 'ChainExpression') {
      curr = curr.expression;
    } else {
      break;
    }
  }
  return curr;
}

function isSyncFunctionNode(node) {
  return (
    node &&
    (node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') &&
    !node.async &&
    !node.generator
  );
}

function createScope(kind, parent = null) {
  return { kind, parent, bindings: new Map() };
}

function findVarScope(scope) {
  let curr = scope;
  while (curr && curr.kind !== 'function' && curr.kind !== 'module') {
    curr = curr.parent;
  }
  return curr || scope;
}

function resolveBinding(scope, name) {
  let curr = scope;
  while (curr) {
    if (curr.bindings.has(name)) return curr.bindings.get(name);
    curr = curr.parent;
  }
  return null;
}

function precollectBlockDeclarations(statements, blockScope) {
  if (!Array.isArray(statements)) return;
  const varScope = findVarScope(blockScope);

  for (const stmt of statements) {
    if (!stmt) continue;
    if (stmt.type === 'ExportNamedDeclaration' || stmt.type === 'ExportDefaultDeclaration') {
      const decl = stmt.declaration;
      if (decl) precollectSingleDecl(decl, blockScope, varScope);
      continue;
    }
    precollectSingleDecl(stmt, blockScope, varScope);
  }
}

function precollectSingleDecl(stmt, blockScope, varScope) {
  if (!stmt) return;
  if (stmt.type === 'ImportDeclaration') {
    for (const spec of stmt.specifiers || []) {
      if (spec.local?.name) {
        blockScope.bindings.set(spec.local.name, { kind: 'import', initialized: true });
      }
    }
  } else if (stmt.type === 'FunctionDeclaration') {
    if (stmt.id?.name) {
      // Honor FunctionDeclaration hoisting within its enclosing block/function/module
      blockScope.bindings.set(stmt.id.name, { kind: 'function', initialized: true });
    }
  } else if (stmt.type === 'ClassDeclaration') {
    if (stmt.id?.name) {
      blockScope.bindings.set(stmt.id.name, { kind: 'class', initialized: false });
    }
  } else if (stmt.type === 'VariableDeclaration') {
    const names = [];
    for (const d of stmt.declarations || []) collectPatternNames(d.id, names);
    if (stmt.kind === 'var') {
      for (const n of names) {
        if (!varScope.bindings.has(n)) {
          varScope.bindings.set(n, { kind: 'var', initialized: true });
        }
      }
    } else {
      for (const n of names) {
        blockScope.bindings.set(n, { kind: stmt.kind, initialized: false });
      }
    }
  }
}

/**
 * Snapshot all currently reachable lexical bindings as initialized=true so deferred
 * closures (useEffect callbacks, event handlers, helper functions) are checked
 * strictly for TDZ bugs in their own scope & inner blocks without false-positiving
 * on outer `const`/`let` initialized after the closure definition.
 */
function snapshotOuterInitializedScope(scope) {
  const flat = new Map();
  const chain = [];
  let curr = scope;
  while (curr) {
    chain.push(curr);
    curr = curr.parent;
  }
  for (let i = chain.length - 1; i >= 0; i -= 1) {
    for (const [name, info] of chain[i].bindings.entries()) {
      flat.set(name, { kind: info.kind === 'const' || info.kind === 'let' || info.kind === 'class' ? 'outer' : info.kind, initialized: true });
    }
  }
  return { kind: 'module', parent: null, bindings: flat };
}

function scanAstForTdz(ast, filePath, code) {
  const violations = [];
  const deferredQueue = [];

  function recordIfTdz(name, node, scope) {
    const binding = resolveBinding(scope, name);
    if (binding && binding.initialized === false) {
      violations.push({
        file: path.relative(REPO_ROOT, filePath),
        name,
        kind: binding.kind,
        line: lineNumberAt(code, node.start ?? 0),
      });
    }
  }

  function walkPatternDefaultsAndKeys(pattern, scope) {
    if (!pattern) return;
    switch (pattern.type) {
      case 'AssignmentPattern':
        walkNode(pattern.right, scope);
        walkPatternDefaultsAndKeys(pattern.left, scope);
        break;
      case 'RestElement':
        walkPatternDefaultsAndKeys(pattern.argument, scope);
        break;
      case 'ArrayPattern':
        for (const el of pattern.elements) {
          if (el) walkPatternDefaultsAndKeys(el, scope);
        }
        break;
      case 'ObjectPattern':
        for (const prop of pattern.properties) {
          if (prop.type === 'RestElement') {
            walkPatternDefaultsAndKeys(prop.argument, scope);
          } else {
            if (prop.computed) walkNode(prop.key, scope);
            walkPatternDefaultsAndKeys(prop.value, scope);
          }
        }
        break;
      default:
        break;
    }
  }

  function walkAssignmentTarget(target, scope) {
    if (!target) return;
    switch (target.type) {
      case 'Identifier':
        recordIfTdz(target.name, target, scope);
        break;
      case 'MemberExpression':
        walkNode(target.object, scope);
        if (target.computed) walkNode(target.property, scope);
        break;
      case 'AssignmentPattern':
        walkNode(target.right, scope);
        walkAssignmentTarget(target.left, scope);
        break;
      case 'RestElement':
        walkAssignmentTarget(target.argument, scope);
        break;
      case 'ArrayPattern':
        for (const el of target.elements) {
          if (el) walkAssignmentTarget(el, scope);
        }
        break;
      case 'ObjectPattern':
        for (const prop of target.properties) {
          if (prop.type === 'RestElement') {
            walkAssignmentTarget(prop.argument, scope);
          } else {
            if (prop.computed) walkNode(prop.key, scope);
            walkAssignmentTarget(prop.value, scope);
          }
        }
        break;
      default:
        break;
    }
  }

  function runFunctionSynchronously(fnNode, outerScope) {
    const fnScope = createScope('function', outerScope);
    if (fnNode.id?.name && fnNode.type === 'FunctionExpression') {
      fnScope.bindings.set(fnNode.id.name, { kind: 'function', initialized: true });
    }
    for (const p of fnNode.params || []) {
      walkPatternDefaultsAndKeys(p, fnScope);
      for (const n of collectPatternNames(p)) {
        fnScope.bindings.set(n, { kind: 'param', initialized: true });
      }
    }
    if (fnNode.body?.type === 'BlockStatement') {
      precollectBlockDeclarations(fnNode.body.body, fnScope);
      for (const stmt of fnNode.body.body) {
        walkNode(stmt, fnScope);
      }
    } else if (fnNode.body) {
      walkNode(fnNode.body, fnScope);
    }
  }

  function enqueueDeferredFunction(fnNode, outerScope) {
    deferredQueue.push({
      fnNode,
      outerSnapshot: snapshotOuterInitializedScope(outerScope),
    });
  }

  function walkStatementsInScope(statements, scope) {
    precollectBlockDeclarations(statements, scope);
    for (const stmt of statements) {
      walkNode(stmt, scope);
    }
  }

  function walkNode(node, scope) {
    if (!node || typeof node !== 'object') return;

    switch (node.type) {
      case 'Program': {
        const modScope = createScope('module', null);
        walkStatementsInScope(node.body, modScope);
        break;
      }

      case 'BlockStatement': {
        const blkScope = createScope('block', scope);
        walkStatementsInScope(node.body, blkScope);
        break;
      }

      case 'ExpressionStatement':
        walkNode(node.expression, scope);
        break;

      case 'Identifier':
        recordIfTdz(node.name, node, scope);
        break;

      case 'Literal':
      case 'ThisExpression':
      case 'Super':
      case 'MetaProperty':
      case 'ImportExpression':
      case 'DebuggerStatement':
      case 'EmptyStatement':
      case 'BreakStatement':
      case 'ContinueStatement':
      case 'ImportDeclaration':
      case 'ExportAllDeclaration':
        if (node.type === 'ImportExpression') walkNode(node.source, scope);
        break;

      case 'VariableDeclaration': {
        for (const decl of node.declarations || []) {
          if (decl.init) walkNode(decl.init, scope);
          walkPatternDefaultsAndKeys(decl.id, scope);
          if (node.kind === 'const' || node.kind === 'let') {
            for (const name of collectPatternNames(decl.id)) {
              const binding = scope.bindings.get(name);
              if (binding) binding.initialized = true;
            }
          }
        }
        break;
      }

      case 'FunctionDeclaration': {
        enqueueDeferredFunction(node, scope);
        break;
      }

      case 'FunctionExpression':
      case 'ArrowFunctionExpression': {
        enqueueDeferredFunction(node, scope);
        break;
      }

      case 'ClassDeclaration':
      case 'ClassExpression': {
        const classScope =
          node.type === 'ClassExpression' && node.id?.name
            ? (() => {
                const s = createScope('block', scope);
                s.bindings.set(node.id.name, { kind: 'class', initialized: true });
                return s;
              })()
            : scope;
        if (node.superClass) walkNode(node.superClass, scope);
        for (const el of node.body?.body || []) {
          if (el.computed && el.key) walkNode(el.key, classScope);
          if (el.type === 'StaticBlock') {
            const sbScope = createScope('block', classScope);
            walkStatementsInScope(el.body, sbScope);
          } else if (el.type === 'PropertyDefinition') {
            if (el.value) {
              if (el.static) walkNode(el.value, classScope);
              else if (isSyncFunctionNode(el.value) || el.value.type === 'ArrowFunctionExpression' || el.value.type === 'FunctionExpression') {
                enqueueDeferredFunction(el.value, classScope);
              }
            }
          } else if (el.type === 'MethodDefinition' && el.value) {
            enqueueDeferredFunction(el.value, classScope);
          }
        }
        if (node.type === 'ClassDeclaration' && node.id?.name) {
          const binding = scope.bindings.get(node.id.name);
          if (binding) binding.initialized = true;
        }
        break;
      }

      case 'CallExpression':
      case 'NewExpression': {
        const rawCallee = node.type === 'CallExpression' ? unwrapCallee(node.callee) : null;
        if (node.type === 'CallExpression' && isSyncFunctionNode(rawCallee)) {
          for (const arg of node.arguments || []) walkNode(arg, scope);
          runFunctionSynchronously(rawCallee, scope);
        } else {
          walkNode(node.callee, scope);
          for (const arg of node.arguments || []) walkNode(arg, scope);
        }
        break;
      }

      case 'ChainExpression':
        walkNode(node.expression, scope);
        break;

      case 'MemberExpression':
        walkNode(node.object, scope);
        if (node.computed) walkNode(node.property, scope);
        break;

      case 'ArrayExpression':
        for (const el of node.elements || []) {
          if (el) walkNode(el, scope);
        }
        break;

      case 'ObjectExpression':
        for (const prop of node.properties || []) {
          if (prop.type === 'SpreadElement') {
            walkNode(prop.argument, scope);
          } else {
            if (prop.computed) walkNode(prop.key, scope);
            walkNode(prop.value, scope);
          }
        }
        break;

      case 'SpreadElement':
      case 'AwaitExpression':
      case 'YieldExpression':
      case 'UnaryExpression':
      case 'ThrowStatement':
      case 'ReturnStatement':
      case 'ParenthesizedExpression':
        if (node.argument) walkNode(node.argument, scope);
        if (node.expression) walkNode(node.expression, scope);
        break;

      case 'UpdateExpression':
        walkAssignmentTarget(node.argument, scope);
        break;

      case 'AssignmentExpression':
        walkNode(node.right, scope);
        walkAssignmentTarget(node.left, scope);
        break;

      case 'BinaryExpression':
      case 'LogicalExpression':
        walkNode(node.left, scope);
        walkNode(node.right, scope);
        break;

      case 'ConditionalExpression':
      case 'IfStatement':
        walkNode(node.test, scope);
        walkNode(node.consequent, scope);
        if (node.alternate) walkNode(node.alternate, scope);
        break;

      case 'SequenceExpression':
        for (const ex of node.expressions || []) walkNode(ex, scope);
        break;

      case 'TemplateLiteral':
        for (const ex of node.expressions || []) walkNode(ex, scope);
        break;

      case 'TaggedTemplateExpression':
        walkNode(node.tag, scope);
        walkNode(node.quasi, scope);
        break;

      case 'WhileStatement':
        walkNode(node.test, scope);
        walkNode(node.body, scope);
        break;

      case 'DoWhileStatement':
        walkNode(node.body, scope);
        walkNode(node.test, scope);
        break;

      case 'ForStatement': {
        const forScope = createScope('for', scope);
        if (node.init) {
          if (node.init.type === 'VariableDeclaration') {
            precollectSingleDecl(node.init, forScope, findVarScope(forScope));
          }
          walkNode(node.init, forScope);
        }
        if (node.test) walkNode(node.test, forScope);
        if (node.update) walkNode(node.update, forScope);
        walkNode(node.body, forScope);
        break;
      }

      case 'ForInStatement':
      case 'ForOfStatement': {
        const forScope = createScope('for', scope);
        walkNode(node.right, scope);
        if (node.left?.type === 'VariableDeclaration') {
          precollectSingleDecl(node.left, forScope, findVarScope(forScope));
          for (const d of node.left.declarations || []) {
            walkPatternDefaultsAndKeys(d.id, forScope);
            if (node.left.kind === 'const' || node.left.kind === 'let') {
              for (const n of collectPatternNames(d.id)) {
                const b = forScope.bindings.get(n);
                if (b) b.initialized = true;
              }
            }
          }
        } else {
          walkAssignmentTarget(node.left, forScope);
        }
        walkNode(node.body, forScope);
        break;
      }

      case 'SwitchStatement': {
        walkNode(node.discriminant, scope);
        const swScope = createScope('block', scope);
        const allStmts = [];
        for (const c of node.cases || []) {
          for (const s of c.consequent || []) allStmts.push(s);
        }
        precollectBlockDeclarations(allStmts, swScope);
        for (const c of node.cases || []) {
          if (c.test) walkNode(c.test, swScope);
          for (const s of c.consequent || []) walkNode(s, swScope);
        }
        break;
      }

      case 'TryStatement':
        walkNode(node.block, scope);
        if (node.handler) walkNode(node.handler, scope);
        if (node.finalizer) walkNode(node.finalizer, scope);
        break;

      case 'CatchClause': {
        const catchScope = createScope('catch', scope);
        if (node.param) {
          walkPatternDefaultsAndKeys(node.param, catchScope);
          for (const n of collectPatternNames(node.param)) {
            catchScope.bindings.set(n, { kind: 'catch', initialized: true });
          }
        }
        if (node.body?.type === 'BlockStatement') {
          walkStatementsInScope(node.body.body, catchScope);
        }
        break;
      }

      case 'LabeledStatement':
        walkNode(node.body, scope);
        break;

      case 'WithStatement':
        walkNode(node.object, scope);
        walkNode(node.body, scope);
        break;

      case 'ExportDefaultDeclaration':
        if (node.declaration) walkNode(node.declaration, scope);
        break;

      case 'ExportNamedDeclaration':
        if (node.declaration) {
          walkNode(node.declaration, scope);
        } else if (!node.source) {
          for (const spec of node.specifiers || []) {
            if (spec.local?.name) recordIfTdz(spec.local.name, spec.local, scope);
          }
        }
        break;

      default:
        break;
    }
  }

  walkNode(ast, null);

  while (deferredQueue.length > 0) {
    const { fnNode, outerSnapshot } = deferredQueue.shift();
    runFunctionSynchronously(fnNode, outerSnapshot);
  }

  return violations;
}

test('Static AST TDZ scan reports zero forward const/let references across all src/**/*.{js,jsx,mjs}', async () => {
  const files = collectSrcFiles(SRC_ROOT);
  assert.ok(files.length >= 40, `Expected >=40 files in src/, found ${files.length}`);

  const allViolations = [];
  for (const filePath of files) {
    const raw = fs.readFileSync(filePath, 'utf8');
    const ext = path.extname(filePath).toLowerCase();
    const transformed = await esbuildTransform(raw, {
      loader: ext === '.jsx' ? 'jsx' : 'js',
      jsx: 'automatic',
      format: 'esm',
      sourcemap: false,
      sourcefile: filePath,
    });
    const ast = parseAst(transformed.code);
    const hits = scanAstForTdz(ast, filePath, transformed.code);
    allViolations.push(...hits);
  }

  assert.deepEqual(
    allViolations,
    [],
    `Found Temporal Dead Zone (TDZ) forward reference(s): ${JSON.stringify(allViolations, null, 2)}`
  );
});

// ============================================================================
// 2. Real Built-Bundle Runtime Render Verification in Headless Electron
// ============================================================================

function ensureBuiltDist() {
  if (!fs.existsSync(DIST_HTML)) {
    assert.fail(`Built bundle missing at ${DIST_HTML}. Run "npm run build" before running render tests.`);
  }
}

function buildMockPreloadSource({ partialMock = false, startTaskError = null, settings = {} } = {}) {
  return `
const { contextBridge, ipcRenderer } = require('electron');

const listeners = new Map();
function addListener(channel, cb) {
  if (!listeners.has(channel)) listeners.set(channel, new Set());
  listeners.get(channel).add(cb);
  return () => listeners.get(channel)?.delete(cb);
}
function emitChannel(channel, payload) {
  const set = listeners.get(channel);
  if (!set) return;
  for (const cb of [...set]) {
    try { cb(payload); } catch (err) { console.error('[MOCK IPC LISTENER ERROR]', channel, err); }
  }
}

const calls = {
  setIslandMode: [],
  operatorResolveApproval: [],
  operatorStopTask: [],
  operatorStartTask: [],
};

window.addEventListener('__mock_ipc__', (ev) => {
  const { channel, payload } = ev.detail || {};
  if (channel) emitChannel(channel, payload);
});
window.__mockOperatorCalls = calls;

const mockSettings = {
  language: 'tr',
  theme: 'dark',
  onboardingCompleted: true,
  islandStyle: 'Attached',
  islandSize: 'Normal',
  islandSeeThrough: 4,
  soundEffects: false,
  geminiApiKey: 'AIzaSyTestMockKey123456',
  bodyColor: 'Cobalt',
  eyeColorName: 'Cyan',
  eyeColorHex: '#22d3ee',
  outfit: 'Crown',
  ...${JSON.stringify(settings)},
};

const api = {
  setIgnoreMouseEvents: () => {},
  setContextMenuOpen: () => {},
  hideIsland: () => {},
  setExpanded: () => {},
  setIslandMode: (mode, customWidth, customHeight, hasDroplet) => {
    calls.setIslandMode.push({ mode, customWidth, customHeight, hasDroplet });
    ipcRenderer.send('test:island-mode', { mode, customWidth, customHeight, hasDroplet });
  },
  onNotchHoverChange: (cb) => addListener('notch-hover-change', cb),
  onIslandYieldChange: (cb) => addListener('island-yield-change', cb),
  onIslandTuckedChange: (cb) => addListener('island-tucked-change', cb),
  onGameModeChange: (cb) => addListener('game-mode-change', cb),
  isGameModeActive: () => Promise.resolve(false),
  openSettingsWindow: () => Promise.resolve(),
  settingsWindowControl: () => {},
  getSettings: () => Promise.resolve(mockSettings),
  saveSettings: (next) => Promise.resolve({ ...mockSettings, ...(next || {}) }),
  onSettingsUpdated: (cb) => addListener('settings-updated', cb),
  onNavigateSettingsTab: (cb) => addListener('navigate-settings-tab', cb),
  pickProgramFile: () => Promise.resolve(null),
  getInstalledApps: () => Promise.resolve([]),
  triggerIslandEmotion: () => {},
  onIslandEmotion: (cb) => addListener('island-emotion', cb),
  onIslandShortcutAction: (cb) => addListener('island-shortcut-action', cb),
  triggerTestNotification: () => {},
  getAiHistory: () => Promise.resolve([]),
  getAgentIntegrationStatus: () => Promise.resolve({}),
  connectAgentIntegrations: () => Promise.resolve({}),
  testAgentIntegration: () => Promise.resolve({ ok: true }),
  getGHelperBridgeStatus: () => Promise.resolve({ connected: false }),
  getWindowsBannerStatus: () => Promise.resolve({ supported: false, enabled: false }),
  setWindowsBannerSuppression: () => Promise.resolve({ ok: false }),
  openWindowsNotificationSettings: () => Promise.resolve(),
  onWindowsBannerStatusUpdate: (cb) => addListener('windows-banner-status-update', cb),
  installGHelperBridge: () => Promise.resolve({ ok: false }),
  startGHelperBridge: () => Promise.resolve({ ok: false }),
  testGHelperHud: () => Promise.resolve({ ok: false }),
  getGHelperStatus: () => Promise.resolve({}),
  onGHelperStatusUpdate: (cb) => addListener('ghelper-status-update', cb),
  onAiHistoryUpdate: (cb) => addListener('ai-history-update', cb),
  mediaControl: () => Promise.resolve(),
  openGHelper: () => Promise.resolve(),
  launchMusicService: () => Promise.resolve(),
  getMediaStatus: () => Promise.resolve(null),
  focusMediaSource: () => Promise.resolve(),
  onMediaUpdate: (cb) => addListener('media-update', cb),
  onClipboardUpdate: (cb) => addListener('clipboard-update', cb),
  copyText: () => Promise.resolve(true),
  copyClip: () => Promise.resolve(true),
  clearClips: () => Promise.resolve(),
  getPathForFile: () => '',
  transcribeAudio: () => Promise.resolve({ ok: false }),
  openNoteAttachment: () => Promise.resolve(),
  copyNoteAttachment: () => Promise.resolve(),
  openExternal: () => Promise.resolve(),
  openApp: () => Promise.resolve(),
  openNotificationTarget: () => Promise.resolve(),
  captureScreen: () => Promise.resolve(null),
  getSystemStats: () => Promise.resolve({ cpu: 12, ram: 42 }),
  getPerfMetrics: () => Promise.resolve(null),
  getBatteryChargeEta: () => Promise.resolve(null),
  openTaskMgrPerf: () => Promise.resolve(),
  focusAgentWindow: () => Promise.resolve(),
  getDroppedFilePaths: () => [],
  getDropShelf: () => Promise.resolve([]),
  addDropFiles: () => Promise.resolve([]),
  pickDropFiles: () => Promise.resolve([]),
  removeDropFile: () => Promise.resolve([]),
  clearDropShelf: () => Promise.resolve([]),
  getDropShareStatus: () => Promise.resolve({ running: false }),
  toggleDropShareServer: () => Promise.resolve({ running: false }),
  openDropFile: () => Promise.resolve(),
  saveAllDropFiles: () => Promise.resolve(),
  startDropDrag: () => {},
  onDropShelfUpdate: (cb) => addListener('drop-shelf-update', cb),
  onAgentEvent: (cb) => addListener('agent-event', cb),
  resolveAgentApproval: () => Promise.resolve({ ok: true }),
  simulateAgentTask: () => Promise.resolve({ ok: true }),
  adjustVolume: () => Promise.resolve(),
  setVolume: () => Promise.resolve(),
  getSystemMicMuted: () => Promise.resolve(false),
  setSystemMicMuted: () => Promise.resolve(false),
  onSystemHud: (cb) => addListener('system-hud', cb),
  onWindowsNotification: (cb) => addListener('windows-notification', cb),
  getNetworkInfo: () => Promise.resolve({ connected: true }),
  getRadioStates: () => Promise.resolve({}),
  toggleRadio: () => Promise.resolve({}),
  scanWifiNetworks: () => Promise.resolve([]),
  scanBluetoothDevices: () => Promise.resolve([]),
  pairBluetoothDevice: () => Promise.resolve({ ok: false }),
  addAgendaEvent: () => Promise.resolve([]),
  getAgendaEvents: () => Promise.resolve([]),
  deleteAgendaEvent: () => Promise.resolve([]),
  toggleAgendaEvent: () => Promise.resolve([]),
  onAgendaEventsUpdate: (cb) => addListener('local-agenda-update', cb),
  getFileIcon: () => Promise.resolve(null),
  resolveAppLogo: () => Promise.resolve(null),
  testMailNotif: () => Promise.resolve(),
  testAgendaNotif: () => Promise.resolve(),
  connectGoogle: () => Promise.resolve({ connected: false }),
  disconnectGoogle: () => Promise.resolve({ connected: false }),
  getGoogleData: () => Promise.resolve({ connected: false }),
  onGoogleDataUpdate: (cb) => addListener('google-data-update', cb),
  askRobo: () => Promise.resolve({ ok: true, text: 'Mock reply' }),
  bedoStart: () => Promise.resolve({ ok: true }),
  bedoStop: () => Promise.resolve({ ok: true }),
  bedoGetStatus: () => Promise.resolve({ running: false, available: false, paused: true }),
  getPythonBootstrapStatus: () => Promise.resolve({ state: 'ready' }),
  onPythonBootstrapStatus: (cb) => addListener('python-bootstrap-status', cb),
  bedoSendText: () => Promise.resolve({ ok: true }),
  getBedoChatHistory: () => Promise.resolve([]),
  deleteBedoChatEntry: () => Promise.resolve([]),
  clearBedoChatHistory: () => Promise.resolve([]),
  newBedoChatSession: () => Promise.resolve({ ok: true }),
  selectBedoChatSession: () => Promise.resolve({ ok: true }),
  deleteBedoChatSession: () => Promise.resolve({ ok: true }),
  onBedoChatHistoryUpdate: (cb) => addListener('bedo-chat-history-update', cb),
  onBedoChatSessionReset: (cb) => addListener('bedo-chat-session-reset', cb),
  onBedoChatSync: (cb) => addListener('bedo-chat-sync', cb),
  bedoSetMuted: () => Promise.resolve(),
  bedoSetSpeakerVolume: () => Promise.resolve(),
  bedoSetSpeakerMuted: () => Promise.resolve(),
  bedoSetSystemMicMuted: () => Promise.resolve(),
  bedoSetPaused: () => Promise.resolve(),
  bedoSetWebcam: () => Promise.resolve(),
  bedoSyncIslandState: () => Promise.resolve(),
  bedoPreviewVoice: () => Promise.resolve(),
  startBedoBuddy: () => Promise.resolve(),
  askRoboVision: () => Promise.resolve({ ok: true, text: 'Mock vision' }),
  onBedoBuddyCaptured: (cb) => addListener('buddy-captured', cb),
  onBedoEvent: (cb) => addListener('bedo-event', cb),
  onBedoStatus: (cb) => addListener('bedo-status', cb),
  onAppContext: (cb) => addListener('app-context', cb),
  onLiveActivity: (cb) => addListener('live-activity', cb),
  getAppVersion: () => Promise.resolve('1.0.13'),
  validateApiKey: () => Promise.resolve({ ok: true }),
  checkForUpdates: () => Promise.resolve({ available: false }),
  installUpdate: () => Promise.resolve(),
  onUpdateStatus: (cb) => addListener('update-status', cb),
  onIslandRevealed: (cb) => addListener('island-revealed', cb),
  operatorStartTask: (opts) => {
    calls.operatorStartTask.push(opts);
    ${
      startTaskError
        ? `return Promise.resolve({ ok: false, error: ${JSON.stringify(startTaskError)} });`
        : `return Promise.resolve({ ok: true, taskId: opts?.taskId || 'task-render-1' });`
    }
  },
  operatorStopTask: (source) => {
    calls.operatorStopTask.push(source);
    return Promise.resolve({ ok: true });
  },
  operatorResolveApproval: (payload) => {
    calls.operatorResolveApproval.push(payload);
    return Promise.resolve({ ok: true });
  },
  ${
    partialMock
      ? ''
      : `operatorGetStatus: () => Promise.resolve({ state: 'idle', agentModeEnabled: false }),`
  }
  operatorSetAgentMode: (enabled) => Promise.resolve({ ok: true, agentModeEnabled: Boolean(enabled) }),
  onOperatorEvent: (cb) => addListener('operator-event', cb),
  onOperatorStatus: (cb) => addListener('operator-status', cb),
  quitApp: () => {},
  __emitMockIpc: (channel, payload) => emitChannel(channel, payload),
  __hasMockListener: channel => Boolean(listeners.get(channel)?.size),
  __getMockCalls: () => JSON.parse(JSON.stringify(calls)),
};

contextBridge.exposeInMainWorld('twocode', api);
`;
}

async function runElectronScenario({ scenarioName, targetUrl, preloadCode, runnerBodySource, offscreen = false, timeoutMs = 20000, reducedMotion = false }) {
  ensureBuiltDist();
  const electronBinary = require('electron');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bedo-op-render-'));
  const userDataDir = path.join(tmpDir, 'userData');
  fs.mkdirSync(userDataDir, { recursive: true });
  const preloadPath = path.join(tmpDir, 'preload.cjs');
  const runnerPath = path.join(tmpDir, 'runner.cjs');

  fs.writeFileSync(preloadPath, preloadCode, 'utf8');

  const runnerSource = `
const { app, BrowserWindow, ipcMain } = require('electron');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
if (${reducedMotion}) app.commandLine.appendSwitch('force-prefers-reduced-motion');
app.setPath('userData', ${JSON.stringify(userDataDir)});

const consoleMessages = [];
const islandModeCalls = [];
let didFailLoad = null;
let renderProcessGone = null;

ipcMain.on('test:island-mode', (_ev, payload) => {
  islandModeCalls.push(payload);
});

async function waitFor(win, fnExpr, timeout = 9000, interval = 50) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const val = await win.webContents.executeJavaScript(fnExpr, true);
    if (val) return val;
    await new Promise((r) => setTimeout(r, interval));
  }
  return null;
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 540,
    height: 440,
    show: false,
    webPreferences: {
      offscreen: ${offscreen},
      backgroundThrottling: ${!offscreen},
      preload: ${JSON.stringify(preloadPath)},
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.webContents.on('did-fail-load', (_ev, errorCode, errorDescription, validatedURL) => {
    didFailLoad = { errorCode, errorDescription, validatedURL };
  });

  win.webContents.on('render-process-gone', (_ev, details) => {
    renderProcessGone = details || { reason: 'unknown' };
  });

  win.webContents.on('console-message', (details, legacyLevel, legacyMessage, legacyLine, legacySourceId) => {
    const numericLevel = typeof legacyLevel === 'number'
      ? legacyLevel
      : details?.level === 'error'
        ? 3
        : details?.level === 'warning'
          ? 2
          : details?.level === 'info'
            ? 1
            : 0;
    const msg = typeof legacyMessage === 'string' ? legacyMessage : String(details?.message || '');
    const line = typeof legacyLine === 'number' ? legacyLine : Number(details?.lineNumber || 0);
    const sourceId = typeof legacySourceId === 'string' ? legacySourceId : String(details?.sourceId || '');
    consoleMessages.push({ level: numericLevel, message: msg, line, sourceId });
  });

  try {
    await win.loadURL(${JSON.stringify(targetUrl)});
    ${runnerBodySource}
    process.stdout.write(JSON.stringify({
      ok: true,
      scenario: ${JSON.stringify(scenarioName)},
      didFailLoad,
      renderProcessGone,
      consoleMessages,
      islandModeCalls,
      result,
    }) + '\\n');
    app.exit(0);
  } catch (err) {
    process.stdout.write(JSON.stringify({
      ok: false,
      scenario: ${JSON.stringify(scenarioName)},
      error: String(err?.stack || err?.message || err),
      didFailLoad,
      renderProcessGone,
      consoleMessages,
      islandModeCalls,
    }) + '\\n');
    app.exit(1);
  }
});
`;
  fs.writeFileSync(runnerPath, runnerSource, 'utf8');

  const childEnv = { ...process.env };
  delete childEnv.ELECTRON_RUN_AS_NODE;

  let proc = null;
  let timer = null;
  try {
    const outcome = await new Promise((resolve, reject) => {
      proc = spawn(electronBinary, [runnerPath], {
        env: childEnv,
        cwd: REPO_ROOT,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      proc.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
      proc.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });

      timer = setTimeout(() => {
        try { proc.kill(); } catch {}
        reject(new Error(`Electron scenario "${scenarioName}" timed out after ${timeoutMs}ms.\nstdout:\n${stdout}\nstderr:\n${stderr}`));
      }, timeoutMs);

      proc.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });

      proc.on('exit', (code) => {
        clearTimeout(timer);
        const lines = stdout.trim().split('\n').map((l) => l.trim()).filter(Boolean);
        const jsonLine = [...lines].reverse().find((l) => l.startsWith('{') && l.endsWith('}'));
        if (!jsonLine) {
          reject(new Error(`Electron scenario "${scenarioName}" exited with code ${code} without JSON output.\nstdout:\n${stdout}\nstderr:\n${stderr}`));
          return;
        }
        try {
          const parsed = JSON.parse(jsonLine);
          parsed.exitCode = code;
          parsed.stderr = stderr;
          resolve(parsed);
        } catch (parseErr) {
          reject(new Error(`Failed to parse Electron output (${parseErr.message}):\n${stdout}\nstderr:\n${stderr}`));
        }
      });
    });

    return outcome;
  } finally {
    if (timer) clearTimeout(timer);
    if (proc && !proc.killed) {
      try { proc.kill(); } catch {}
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Best-effort cleanup on Windows
    }
  }
}

function assertCleanConsoleAndHost(outcome) {
  assert.equal(outcome.ok, true, `Electron scenario failed: ${outcome.error || outcome.stderr}`);
  assert.equal(outcome.didFailLoad, null, `did-fail-load fired: ${JSON.stringify(outcome.didFailLoad)}`);
  assert.equal(outcome.renderProcessGone, null, `render-process-gone fired: ${JSON.stringify(outcome.renderProcessGone)}`);
  const severeLogs = (outcome.consoleMessages || []).filter((m) => m.level >= 2);
  assert.deepEqual(
    severeLogs,
    [],
    `Unexpected console warnings/errors (level >= 2): ${JSON.stringify(severeLogs, null, 2)}`
  );
  const allMsgs = (outcome.consoleMessages || []).map((m) => m.message).join('\n');
  assert.equal(/\bReferenceError\b|\bTypeError\b/.test(allMsgs), false, `Found ReferenceError/TypeError in logs:\n${allMsgs}`);
}

test('Built bundle Main Island (dist/index.html) renders without GlobalErrorBoundary or console errors', async () => {
  const targetUrl = pathToFileURL(DIST_HTML).toString();
  const outcome = await runElectronScenario({
    scenarioName: 'main-island',
    targetUrl,
    preloadCode: buildMockPreloadSource(),
    runnerBodySource: `
      const mounted = await waitFor(win, \`(() => {
        const text = document.body?.innerText || '';
        if (text.includes('Dynamic Island Render Hatası') || text.includes('Dynamic Island Render Error')) {
          return { errorBoundary: true, text };
        }
        const notch = document.querySelector('.notch-morph-shell');
        if (!notch) return null;
        return {
          errorBoundary: false,
          hasNotch: true,
          hasOperatorLayer: Boolean(document.querySelector('.layer-operator-live')),
          notchClass: notch.className,
        };
      })()\`);
      const result = mounted || { errorBoundary: false, hasNotch: false, hasOperatorLayer: false, bodyHtml: await win.webContents.executeJavaScript('document.body.innerHTML.slice(0, 400)', true) };
    `,
  });

  assertCleanConsoleAndHost(outcome);
  assert.equal(outcome.result.errorBoundary, false, `GlobalErrorBoundary rendered: ${outcome.result.text}`);
  assert.equal(outcome.result.hasNotch, true, 'Expected .notch-morph-shell to mount');
  assert.equal(outcome.result.hasOperatorLayer, true, 'Expected .layer-operator-live to exist in DOM');
});

test('Home battery switches between remaining time, charge time and percentage', async () => {
  const outcome = await runElectronScenario({
    scenarioName: 'battery-time',
    targetUrl: pathToFileURL(DIST_HTML).toString(),
    preloadCode: buildMockPreloadSource() + `
      contextBridge.executeInMainWorld({ func: () => {
        window.testBattery = Object.assign(new EventTarget(), {
          level: 0.54, charging: false, dischargingTime: 4500, chargingTime: Infinity
        });
        Object.defineProperty(navigator, 'getBattery', {value: async () => window.testBattery});
      } });
    `,
    offscreen: true,
    runnerBodySource: `
      await waitFor(win, "window.twocode.__hasMockListener('notch-hover-change')");
      await win.webContents.executeJavaScript("window.twocode.__emitMockIpc('notch-hover-change', true)");
      const label = "document.querySelector('.state-expanded .topbar-charge-pct')?.textContent";
      const result = [await waitFor(win, label)];
      await win.webContents.executeJavaScript("testBattery.charging = true; testBattery.chargingTime = 1800; testBattery.dispatchEvent(new Event('chargingchange'))");
      await waitFor(win, label + " === '30 dk'");
      result.push(await win.webContents.executeJavaScript(label));
      await win.webContents.executeJavaScript("testBattery.chargingTime = Infinity; testBattery.dispatchEvent(new Event('chargingtimechange'))");
      await waitFor(win, label + " === '%54'");
      result.push(await win.webContents.executeJavaScript(label));
    `,
  });
  assert.deepEqual(outcome.result, ['1 sa 15 dk', '30 dk', '%54']);
});

test('Compact media bar follows live glass settings without fading its cover', async () => {
  const outcome = await runElectronScenario({
    scenarioName: 'media-glass',
    targetUrl: pathToFileURL(DIST_HTML).toString(),
    preloadCode: buildMockPreloadSource({ settings: { islandSeeThrough: 0 } }),
    offscreen: true,
    runnerBodySource: `
      await waitFor(win, "window.twocode.__hasMockListener('media-update')");
      await win.webContents.executeJavaScript("window.twocode.__emitMockIpc('media-update', {hasSession:true,isPlaying:true,title:'Example',duration:3600,thumbnail:'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E'})");
      const result = [];
      for (const value of [0, 100]) {
        await win.webContents.executeJavaScript("window.twocode.__emitMockIpc('settings-updated', {theme:'dark',islandSeeThrough:" + value + "})");
        await waitFor(win, "Boolean(document.querySelector('.state-music-bar .compact-album-thumb'))");
        await new Promise(resolve => setTimeout(resolve, 450));
        result.push(await waitFor(win, "(() => { const bar = document.querySelector('.state-music-bar'); const cover = bar?.querySelector('.compact-album-thumb'); return cover && [getComputedStyle(bar).backgroundImage, getComputedStyle(cover).opacity]; })()"));
      }
    `,
  });
  assertCleanConsoleAndHost(outcome);
  assert.match(outcome.result[0][0], /rgb\(5, 7, 11\)/);
  assert.match(outcome.result[1][0], /rgba\(5, 7, 11, 0\)/);
  assert.deepEqual(outcome.result.map(item => item[1]), ['1', '1']);
});

test('Live broadcast bar shows watch time instead of a stream timestamp', async () => {
  const outcome = await runElectronScenario({
    scenarioName: 'live-watch-bar',
    targetUrl: pathToFileURL(DIST_HTML).toString(),
    preloadCode: buildMockPreloadSource(),
    offscreen: true,
    runnerBodySource: `
      await waitFor(win, "window.twocode.__hasMockListener('media-update')");
      await win.webContents.executeJavaScript("window.twocode.__emitMockIpc('media-update', {hasSession:true,isPlaying:true,title:'News',position:12349446,duration:0,liveWatch:{elapsedMs:720000,playingSince:Date.now()}})");
      await win.webContents.executeJavaScript("window.twocode.__emitMockIpc('notch-hover-change', true)");
      await waitFor(win, "document.querySelector('.state-expanded .dock-liquid-bubble.is-visible')?.offsetWidth > 0");
      await win.webContents.executeJavaScript("Array.from(document.querySelectorAll('.dock-tab-btn')).find(b => b.title === 'MÜZİK').click()");
      const result = await waitFor(win, "document.querySelector('.music-am-time-row [role=timer]')?.parentElement.textContent");
    `,
  });
  assertCleanConsoleAndHost(outcome);
  assert.match(outcome.result, /^12:0\dCanlı yayın$/);
});

test('Expanded dock settles on the latest tab when navigation reverses', async () => {
  const outcome = await runElectronScenario({
    scenarioName: 'dock-travel',
    targetUrl: pathToFileURL(DIST_HTML).toString(),
    preloadCode: buildMockPreloadSource({ settings: { lastSeenReleaseVersion: '1.0.13' } }),
    offscreen: true,
    runnerBodySource: `
      await waitFor(win, "window.twocode.__hasMockListener('notch-hover-change')");
      await win.webContents.executeJavaScript("window.twocode.__emitMockIpc('notch-hover-change', true)");
      await waitFor(win, "document.querySelector('.state-expanded .dock-liquid-bubble.is-visible')?.offsetWidth > 0");
      for (const name of ['ODAK', 'ANA', 'MÜZİK']) {
        await win.webContents.executeJavaScript("document.querySelector('.dock-tab-btn[title=\\\"" + name + "\\\"]').click()");
        await new Promise(resolve => setTimeout(resolve, 65));
      }
      const result = await waitFor(win, \`(() => {
        const nav = document.querySelector('.state-expanded .dock-tabs');
        const selected = nav?.querySelector('button[aria-pressed=true]');
        const marker = nav?.querySelector('.dock-liquid-bubble.is-visible');
        if (!selected || !marker || marker.getAnimations().length) return null;
        return {
          label: selected.title,
          aligned: Math.abs(selected.getBoundingClientRect().left - marker.getBoundingClientRect().left) < 1,
          widthMatches: selected.offsetWidth === marker.offsetWidth,
          count: nav.querySelectorAll('button[aria-pressed=true]').length,
        };
      })()\`);
    `,
  });
  assertCleanConsoleAndHost(outcome);
  assert.deepEqual(outcome.result, { label: 'MÜZİK', aligned: true, widthMatches: true, count: 1 });
});

test('Floating idle island reserves the full height of Bedo’s hat', async () => {
  const outcome = await runElectronScenario({
    scenarioName: 'floating-hat',
    targetUrl: pathToFileURL(DIST_HTML).toString(),
    preloadCode: buildMockPreloadSource({ settings: {
      islandStyle: 'Floating', outfit: 'Santa', seasonalOutfits: false, lastSeenReleaseVersion: '1.0.13',
    } }),
    offscreen: true,
    runnerBodySource: `
      const result = await waitFor(win, \`(() => {
        const shell = document.querySelector('.style-floating.state-idle');
        const layer = shell?.querySelector('.layer-idle.is-visible');
        if (!layer?.querySelector('.idle-outfit-tall .robo-unified-overlay') || shell.offsetHeight !== 28) return null;
        return {
          shell: shell.offsetHeight,
          layer: layer.offsetHeight,
          face: layer.querySelector('.idle-eyes-center').offsetHeight,
          rounded: parseFloat(getComputedStyle(shell).borderTopLeftRadius) >= 14,
        };
      })()\`);
    `,
  });
  assertCleanConsoleAndHost(outcome);
  assert.deepEqual(outcome.result, { shell: 28, layer: 28, face: 28, rounded: true });
});

test('Built bundle keeps the expanded notification readable during a burst', async () => {
  const outcome = await runElectronScenario({
    scenarioName: 'expanded-notifications',
    targetUrl: pathToFileURL(DIST_HTML).toString(),
    preloadCode: buildMockPreloadSource({ settings: { lastSeenReleaseVersion: '1.0.13' } }),
    offscreen: true,
    runnerBodySource: `
      await waitFor(win, "window.twocode.__hasMockListener('windows-notification')");
      await win.webContents.executeJavaScript("window.twocode.__emitMockIpc('notch-hover-change', true)");
      await waitFor(win, "Boolean(document.querySelector('.state-expanded .topbar-center'))");
      const result = [];
      for (const title of ['Bir', 'İki', 'Üç']) {
        const message = JSON.stringify({ id: title, title, app: 'Notes', body: 'Hatırlatma' });
        await win.webContents.executeJavaScript("window.twocode.__emitMockIpc('windows-notification'," + message + ")");
        const snapshot = await waitFor(win, "(() => {" +
          "const deck = document.querySelector('.expanded-notif-deck');" +
          "if (!deck || deck.querySelectorAll('.expanded-notif-card').length !== " + (result.length + 1) + ") return null;" +
          "return {width: deck.offsetWidth, title: deck.querySelector('.is-front .expanded-notif-curtain-title').textContent," +
          "count: deck.querySelector('.is-front .notif-peek-count')?.textContent || ''," +
          "watching: !!document.querySelector('.topbar-center.is-viewing-notif .robo-eyes-wrap')};})()", 1800);
        if (!snapshot) throw new Error('Missing notification ' + title);
        result.push(snapshot);
      }
      await win.webContents.executeJavaScript("document.querySelector('.expanded-notif-card.is-front .notif-dismiss-orb').click()");
      const promoted = await waitFor(win, "document.querySelector('.expanded-notif-card.is-front .expanded-notif-curtain-title')?.textContent === 'İki'", 1500);
      if (!promoted) throw new Error('Second notification did not advance');
    `,
  });
  assertCleanConsoleAndHost(outcome);
  assert.deepEqual(outcome.result.map(item => item.count), ['', '+1', '+2']);
  for (const item of outcome.result) {
    assert.equal(item.watching, true);
    assert.equal(item.title, 'Bir');
    assert.ok(item.width > 250 && item.width <= 520);
    assert.equal(item.width, outcome.result[0].width);
  }
});

test('Built bundle displays live Windows mic changes in the island', async () => {
  const outcome = await runElectronScenario({
    scenarioName: 'mic-hud',
    targetUrl: pathToFileURL(DIST_HTML).toString(),
    preloadCode: buildMockPreloadSource({ settings: { lastSeenReleaseVersion: '1.0.13' } }),
    offscreen: true,
    runnerBodySource: `
      await waitFor(win, "window.twocode.__hasMockListener('system-hud')");
      const result = [];
      for (const muted of [true, false]) {
        const payload = JSON.stringify({ type: 'mic-mute', muted, isInit: false });
        await win.webContents.executeJavaScript("window.twocode.__emitMockIpc('system-hud', " + payload + ")");
        const selector = '.state-hud .layer-hud.is-visible .cat-mic' + (muted ? ':has(.is-mic-muted)' : ':not(:has(.is-mic-muted))');
        const title = await waitFor(win, "document.querySelector('" + selector + "')?.title", 1800);
        result.push(title);
      }
    `,
  });
  assertCleanConsoleAndHost(outcome);
  assert.deepEqual(outcome.result, ['Mikrofon · Sessiz', 'Mikrofon · Açık']);
});

for (const theme of ['dark', 'light']) {
  test(`Built bundle AURA keeps its anchors and fits effect names in ${theme} mode`, async () => {
    const { resolveGHelperToast } = require('../electron/ghelper-service.cjs');
    const effects = ['Sabit', 'Audio Spectrum', 'Gökkuşağı'].map(resolveGHelperToast);
    function measure(value) {
      const shell = document.querySelector('.notch-morph-shell.state-hud');
      const hud = shell?.querySelector('.layer-hud.is-visible .cat-aura');
      const text = hud?.querySelector('.gh-value');
      const strip = hud?.querySelector('.gh-spectrum');
      if (!text || text.textContent !== value || strip?.childElementCount !== 1) return null;
      if (shell.offsetWidth !== parseInt(shell.style.getPropertyValue('--dynamic-hud-w'), 10)) return null;
      if (getComputedStyle(strip.firstElementChild).opacity !== '1') return null;
      return {
        theme: document.documentElement.dataset.theme,
        anchors: [shell.offsetWidth, hud.querySelector('.gh-symbol').offsetLeft, text.offsetLeft, strip.offsetLeft],
        fits: text.clientWidth > 0 && text.scrollWidth <= text.clientWidth,
        paint: getComputedStyle(strip.firstElementChild).backgroundImage,
        animation: getComputedStyle(strip.firstElementChild).animationName,
        reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      };
    }
    const outcome = await runElectronScenario({
      scenarioName: 'aura-' + theme,
      targetUrl: pathToFileURL(DIST_HTML).toString(),
      preloadCode: buildMockPreloadSource({ settings: { theme, lastSeenReleaseVersion: '1.0.13' } }),
      offscreen: true,
      runnerBodySource: `
        await waitFor(win, "window.twocode.__hasMockListener('system-hud')");
        await win.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
        const result = [];
        for (const ghelper of ${JSON.stringify(effects)}) {
          const payload = JSON.stringify({ type: 'ghelper', ghelper });
          await win.webContents.executeJavaScript("window.twocode.__emitMockIpc('system-hud', " + payload + ")");
          const snap = await waitFor(win, ${JSON.stringify('(' + measure.toString() + ')(')} + JSON.stringify(ghelper.valueText) + ")", 1800);
          if (!snap) throw new Error('AURA failed to settle for ' + ghelper.valueText);
          result.push(snap);
        }
      `,
    });
    assertCleanConsoleAndHost(outcome);
    for (const snap of outcome.result) {
      assert.equal(snap.theme, theme);
      assert.equal(snap.fits, true);
      assert.deepEqual(snap.anchors, outcome.result[0].anchors);
    }
    assert.equal(new Set(outcome.result.map(snap => snap.paint)).size, effects.length);
    assert.deepEqual(outcome.result.map(snap => snap.animation), outcome.result[0].reduced
      ? ['none', 'none', 'none'] : ['none', 'gh-breathe', 'gh-flow']);
  });
}

test('Built bundle Operator Live Flow switches states, renders personalized Bedo & approval controls, and survives partial/failing mocks', async () => {
  const targetUrl = pathToFileURL(DIST_HTML).toString();

  // Part A: Full Operator Live Flow (task_started -> step_update -> approval_request -> approve -> task_completed)
  const liveOutcome = await runElectronScenario({
    scenarioName: 'operator-live-flow',
    offscreen: true,
    targetUrl,
    preloadCode: buildMockPreloadSource(),
    runnerBodySource: `
      const ready = await waitFor(win, \`Boolean(document.querySelector('.notch-morph-shell') && document.querySelector('.layer-operator-live'))\`);
      if (!ready) throw new Error('Main island failed to mount before Operator flow');

      await win.webContents.executeJavaScript(\`window.twocode.__emitMockIpc('operator-event', {
        type: 'task_started',
        taskId: 'task-render-1',
        goal: 'Not defterini aç',
        provider: 'gemini',
        maxSteps: 12,
      });\`, true);

      const runningSnap = await waitFor(win, \`(() => {
        const notch = document.querySelector('.notch-morph-shell.state-operator-live');
        const layer = document.querySelector('.layer-operator-live.is-visible');
        const strip = document.querySelector('.operator-live-strip.is-running');
        const avatarSvg = document.querySelector('.operator-live-avatar svg');
        if (!notch || !layer || !strip || !avatarSvg) return null;
        return {
          notchClass: notch.className,
          label: document.querySelector('.operator-live-label')?.textContent || '',
          avatarHtml: avatarSvg.outerHTML,
          stripStyle: strip.getAttribute('style') || '',
          liveDotCount: document.querySelectorAll('.operator-live-dot').length,
          hasStopBtn: Boolean(document.querySelector('.operator-live-btn.is-stop')),
        };
      })()\`);
      if (!runningSnap) throw new Error('Operator live running state did not mount');

      const cssAudit = await win.webContents.executeJavaScript(\`(() => {
        const texts = [];
        for (const sheet of Array.from(document.styleSheets || [])) {
          try {
            for (const rule of Array.from(sheet.cssRules || [])) {
              if (rule.cssText) texts.push(rule.cssText);
            }
          } catch {}
        }
        const hasRule = (needle) => texts.some((t) => t.includes(needle));
        const hasLightRule = (cls) => texts.some((t) => t.includes('data-theme') && t.includes('light') && t.includes(cls));
        return {
          hasDarkLiveShell: hasRule('.notch-morph-shell.state-operator-live'),
          hasLightLiveShell: hasLightRule('.notch-morph-shell.state-operator-live'),
          hasDarkAgentToggle: hasRule('.operator-agent-toggle'),
          hasLightAgentToggle: hasLightRule('.operator-agent-toggle'),
          hasNoLiveDotRule: !hasRule('.operator-live-dot'),
          hasNoToggleDotRule: !hasRule('.operator-agent-toggle-dot'),
        };
      })()\`, true);

      await win.webContents.executeJavaScript(\`window.twocode.__emitMockIpc('operator-event', {
        type: 'step_update',
        taskId: 'task-render-1',
        stepIndex: 2,
        maxSteps: 12,
        phase: 'locating',
        label: 'Pencere odaklanıyor',
        strategy: 'uia',
      });\`, true);

      const stepSnap = await waitFor(win, \`(() => {
        const txt = document.querySelector('.operator-live-label')?.textContent || '';
        return txt.includes('Pencere odaklanıyor') ? { label: txt } : null;
      })()\`);
      if (!stepSnap) throw new Error('Step update label did not render');
      const snapshot = async name => {
        if (!process.env.BEDO_OPERATOR_REVIEW) return;
        await new Promise(resolve => setTimeout(resolve, 450));
        const shot = await win.webContents.capturePage({ x: 0, y: 0, width: 520, height: 145 });
        require('node:fs').writeFileSync(require('node:path').join(process.env.BEDO_OPERATOR_REVIEW, name + '.png'), shot.toPNG());
      };
      await snapshot('running');
      await win.webContents.executeJavaScript("document.querySelector('.operator-live-body').click()");
      const steering = await waitFor(win, "Boolean(document.querySelector('.operator-live-steer-input'))");
      if (!steering) throw new Error('Missing steering field');
      await snapshot('steering');
      const field = await win.webContents.executeJavaScript("document.querySelector('.operator-live-steer-input').getAttribute('aria-label')");
      if (!field) throw new Error('Missing steering label');
      await win.webContents.executeJavaScript("document.querySelector('.operator-live-steer-form .is-icon').click()");
      if (process.env.BEDO_OPERATOR_REVIEW) {
        await win.webContents.executeJavaScript("window.twocode.__emitMockIpc('settings-updated', {theme:'light',islandStyle:'Floating'})");
        await snapshot('light');
      }

      await win.webContents.executeJavaScript(\`window.twocode.__emitMockIpc('operator-event', {
        type: 'approval_request',
        taskId: 'task-render-1',
        approval: {
          approvalId: 'appr-99',
          actionType: 'delete_file',
          riskLevel: 'critical',
          summary: 'Dosyayı sil',
          detail: 'C:/tmp/test.txt',
        },
      });\`, true);

      const approvalSnap = await waitFor(win, \`(() => {
        const strip = document.querySelector('.operator-live-strip.is-approval');
        const approveBtn = document.querySelector('.operator-live-btn.is-approve');
        const rejectBtn = document.querySelector('.operator-live-btn.is-reject');
        const stopBtn = document.querySelector('.operator-live-btn.is-stop');
        if (!strip || !approveBtn || !rejectBtn || !stopBtn) return null;
        return {
          detail: strip.querySelector('.operator-live-detail')?.textContent,
          approveText: approveBtn.textContent?.trim() || '',
          rejectText: rejectBtn.textContent?.trim() || '',
          label: document.querySelector('.operator-live-label')?.textContent || '',
        };
      })()\`);
      if (!approvalSnap) throw new Error('Approval controls did not render');
      await snapshot('approval');
      if (process.env.BEDO_OPERATOR_REVIEW) {
        await win.webContents.executeJavaScript("window.twocode.__emitMockIpc('settings-updated', {theme:'dark',islandStyle:'Attached'})");
        await snapshot('dark-approval');
      }

      await win.webContents.executeJavaScript(\`document.querySelector('.operator-live-btn.is-approve').click();\`, true);

      await win.webContents.executeJavaScript(\`window.twocode.__emitMockIpc('operator-event', {
        type: 'task_completed',
        taskId: 'task-render-1',
        goal: 'Not defterini aç',
        summary: 'Görev tamamlandı.',
        stepsExecuted: 2,
      });\`, true);

      await snapshot('completed');
      const returnedIdle = await waitFor(win, \`(() => {
        const notch = document.querySelector('.notch-morph-shell');
        if (!notch || notch.classList.contains('state-operator-live')) return null;
        return { notchClass: notch.className };
      })()\`);
      if (!returnedIdle) throw new Error('Island did not exit state-operator-live after task_completed');
      if (process.env.BEDO_OPERATOR_REVIEW) {
        const emit = async data => win.webContents.executeJavaScript("window.twocode.__emitMockIpc('operator-event'," + JSON.stringify(data) + ")");
        await win.webContents.executeJavaScript("window.twocode.__emitMockIpc('settings-updated', {language:'en',theme:'light',islandStyle:'Floating'})");
        await emit({ type:'task_started', taskId:'long', goal:'Organize my documents' });
        await emit({ type:'approval_request', taskId:'long', approval: {
          approvalId:'long-file', actionType:'delete_file', summary:'Delete the selected document',
          detail:'C:/Users/Bedo/Documents/Projects/Design/2027/January/Meeting summaries/Archive/Notes for the new interface.txt'
        }});
        await snapshot('english');
        await emit({ type:'task_error', taskId:'long', error:'The window closed before the file could be opened.' });
        await snapshot('error');
      }

      const mockCalls = await win.webContents.executeJavaScript('window.twocode.__getMockCalls()', true);
      const result = { runningSnap, stepSnap, approvalSnap, returnedIdle, mockCalls, cssAudit };
    `,
  });

  assertCleanConsoleAndHost(liveOutcome);
  assert.match(liveOutcome.result.runningSnap.avatarHtml, /#22d3ee/i, 'Expected personalized eyeColorHex on BedoLogoMark');
  assert.match(liveOutcome.result.runningSnap.avatarHtml, /<polygon\b/i, 'Expected Crown outfit polygon on BedoLogoMark');
  assert.match(liveOutcome.result.runningSnap.stripStyle, /--operator-eye-accent:\s*#22d3ee/i);
  assert.equal(liveOutcome.result.runningSnap.liveDotCount, 0, 'Expected zero .operator-live-dot elements');
  assert.equal(liveOutcome.result.runningSnap.hasStopBtn, true);
  assert.doesNotMatch(liveOutcome.result.runningSnap.label, /\d+\/\d+/);
  assert.match(liveOutcome.result.stepSnap.label, /Pencere odaklanıyor/);
  assert.doesNotMatch(liveOutcome.result.stepSnap.label, /\d+\/\d+/);
  assert.equal(liveOutcome.result.approvalSnap.detail, 'C:/tmp/test.txt');
  for (const [width, height] of [[344, 56], [468, 56], [440, 124], [344, 64]]) {
    assert.ok(liveOutcome.islandModeCalls.some(c => c.mode === 'operator-live' && c.customWidth === width && c.customHeight === height));
  }
  assert.equal(liveOutcome.result.approvalSnap.approveText, 'Onayla');
  assert.equal(liveOutcome.result.approvalSnap.rejectText, 'Reddet');
  assert.equal(liveOutcome.result.cssAudit.hasDarkLiveShell, true, 'Expected dark theme .state-operator-live CSS');
  assert.equal(liveOutcome.result.cssAudit.hasLightLiveShell, true, 'Expected light theme .state-operator-live CSS');
  assert.equal(liveOutcome.result.cssAudit.hasDarkAgentToggle, true, 'Expected dark theme .operator-agent-toggle CSS');
  assert.equal(liveOutcome.result.cssAudit.hasLightAgentToggle, true, 'Expected light theme .operator-agent-toggle CSS');
  assert.equal(liveOutcome.result.cssAudit.hasNoLiveDotRule, true, 'Expected zero .operator-live-dot CSS rules');
  assert.equal(liveOutcome.result.cssAudit.hasNoToggleDotRule, true, 'Expected zero .operator-agent-toggle-dot CSS rules');
  assert.ok(
    liveOutcome.islandModeCalls.some((c) => c.mode === 'operator-live' && c.customWidth === 344),
    `Expected setIslandMode('operator-live', 344), got ${JSON.stringify(liveOutcome.islandModeCalls)}`
  );
  assert.ok(
    liveOutcome.islandModeCalls.some((c) => c.mode === 'operator-live' && c.customWidth === 440),
    `Expected setIslandMode('operator-live', 440) on approval, got ${JSON.stringify(liveOutcome.islandModeCalls)}`
  );
  assert.deepEqual(liveOutcome.result.mockCalls.operatorResolveApproval, [
    { taskId: 'task-render-1', approvalId: 'appr-99', approved: true },
  ]);

  // Part B: Partial window.twocode mock (missing operatorGetStatus) + failed operatorStartTask
  const failSafeOutcome = await runElectronScenario({
    scenarioName: 'operator-partial-and-failed-start',
    targetUrl,
    preloadCode: buildMockPreloadSource({
      partialMock: true,
      settings: { lastSeenReleaseVersion: '1.0.13' },
      startTaskError: 'Simulated bridge unavailable',
    }),
    runnerBodySource: `
      await waitFor(win, "window.twocode.__hasMockListener('notch-hover-change')");
      await win.webContents.executeJavaScript("window.twocode.__emitMockIpc('notch-hover-change', true)");
      const mounted = await waitFor(win, \`Boolean(document.querySelector('.notch-morph-shell') && document.querySelector('button.dock-tab-btn[title="Bedo"]'))\`);
      if (!mounted) throw new Error('Main island did not mount with partial mock');

      await win.webContents.executeJavaScript(\`(() => {
        document.querySelector('button.dock-tab-btn[title="Bedo"]').click();
      })()\`, true);

      const inputReady = await waitFor(win, \`Boolean(document.querySelector('.bedo-v2-input-wrap input[aria-label="Mesaj"]') && document.querySelector('.operator-agent-toggle'))\`);
      if (!inputReady) throw new Error('Bedo command input or OperatorAgentToggle did not mount');

      const toggleCheck = await win.webContents.executeJavaScript(\`(() => ({
        hasToggle: Boolean(document.querySelector('.operator-agent-toggle')),
        toggleDotCount: document.querySelectorAll('.operator-agent-toggle-dot').length,
        hasSvgIcon: Boolean(document.querySelector('.operator-agent-toggle svg')),
      }))()\`, true);

      await win.webContents.executeJavaScript(\`(() => {
        const input = document.querySelector('.bedo-v2-input-wrap input[aria-label="Mesaj"]');
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(input, "Chrome'u aç ve tıkla");
        input.dispatchEvent(new Event('input', { bubbles: true }));
      })()\`, true);

      const sendReady = await waitFor(win, \`(() => {
        const btn = document.querySelector('button[aria-label="Gönder"]');
        return btn && !btn.disabled ? true : null;
      })()\`);
      if (!sendReady) throw new Error('Bedo send button remained disabled');

      await win.webContents.executeJavaScript(\`document.querySelector('button[aria-label="Gönder"]').click();\`, true);

      const recovered = await waitFor(win, \`(() => {
        const calls = window.twocode.__getMockCalls();
        if (!calls.operatorStartTask.length) return null;
        const notch = document.querySelector('.notch-morph-shell');
        if (!notch || notch.classList.contains('state-operator-live')) return null;
        return {
          startCalls: calls.operatorStartTask.length,
          notchClass: notch.className,
          text: document.body?.innerText || '',
        };
      })()\`);
      if (!recovered) throw new Error('Island stayed trapped in state-operator-live after failed operatorStartTask');
      const result = { ...recovered, toggleCheck };
    `,
  });

  assertCleanConsoleAndHost(failSafeOutcome);
  assert.equal(failSafeOutcome.result.startCalls, 1);
  assert.equal(failSafeOutcome.result.notchClass.includes('state-operator-live'), false);
  assert.equal(failSafeOutcome.result.toggleCheck.hasToggle, true);
  assert.equal(failSafeOutcome.result.toggleCheck.toggleDotCount, 0);
  assert.equal(failSafeOutcome.result.toggleCheck.hasSvgIcon, true);
});

test('Built bundle Settings Window (dist/index.html?window=settings) mounts cleanly with zero errors', async () => {
  const targetUrl = `${pathToFileURL(DIST_HTML).toString()}?window=settings`;
  const outcome = await runElectronScenario({
    scenarioName: 'settings-window',
    targetUrl,
    preloadCode: buildMockPreloadSource(),
    runnerBodySource: `
      const mounted = await waitFor(win, \`(() => {
        const text = document.body?.innerText || '';
        if (text.includes('Dynamic Island Render Hatası') || text.includes('Dynamic Island Render Error')) {
          return { errorBoundary: true, text };
        }
        const rootEl = document.querySelector('.twocode-settings-window');
        if (!rootEl) return null;
        return {
          errorBoundary: false,
          hasSettingsWindow: true,
          className: rootEl.className,
        };
      })()\`);
      const result = mounted || { errorBoundary: false, hasSettingsWindow: false };
    `,
  });

  assertCleanConsoleAndHost(outcome);
  assert.equal(outcome.result.errorBoundary, false, `GlobalErrorBoundary rendered in Settings: ${outcome.result.text}`);
  assert.equal(outcome.result.hasSettingsWindow, true, 'Expected .twocode-settings-window to mount');
});

if (process.env.BEDO_REVIEW_HTML) {
  for (const standalone of [true,false]) for (const lang of ['tr','en']) {
    test('Release walkthrough '+(standalone?'offline ':'settings ')+lang,async()=>{
      const reviewPreset = process.env.BEDO_REVIEW_PRESET;
      const release = reviewPreset ? RELEASES.find(r => r.highlights.some(h => h.preset === reviewPreset)) : RELEASES[0];
      const slides=release.highlights.filter(h => !reviewPreset || h.preset === reviewPreset).map(({preset,title})=>({
        version:release.version,
        preset,title:title[lang],steps:getPreview(preset).steps.map(s=>s[lang]),
      }));
      const script='('+reviewPlayer.toString()+')('+JSON.stringify(slides)+',"'+lang+'",'+standalone+')';
      const outcome=await runElectronScenario({
        scenarioName:'release-'+lang+'-'+standalone,
        targetUrl:standalone?pathToFileURL(process.env.BEDO_REVIEW_HTML).href:pathToFileURL(DIST_HTML).href+'?window=settings&tab=news',
        preloadCode:buildMockPreloadSource({settings:{language:lang,theme:lang==='en'?'light':'dark',lastSeenReleaseVersion:RELEASES[0].version}}),
        offscreen:true,timeoutMs:45000,reducedMotion:lang==='en',
        runnerBodySource:'win.setSize(1160,880); const result=await win.webContents.executeJavaScript('+JSON.stringify(script)+');',
      });
      assertCleanConsoleAndHost(outcome);
      assert.equal(outcome.result,slides.length);
    });
  }
}

test('First island expansion reaches the next frame with the home controls mounted', async () => {
  const outcome = await runElectronScenario({
    scenarioName: 'first-expansion',
    targetUrl: pathToFileURL(DIST_HTML).toString(),
    preloadCode: buildMockPreloadSource({ settings: { lastSeenReleaseVersion: '1.0.13' } }),
    offscreen: true,
    runnerBodySource: `
      await waitFor(win, "window.twocode.__hasMockListener('notch-hover-change')");
      await new Promise(resolve => setTimeout(resolve, 900));
      const result = await win.webContents.executeJavaScript(\`new Promise(resolve => {
        const header = () => document.querySelector('.layer-expanded .topbar-center');
        const prepared = header();
        requestAnimationFrame(() => {
          const start = performance.now();
          window.twocode.__emitMockIpc('notch-hover-change', true);
          const check = () => {
            if (!document.querySelector('.state-expanded') || !header()) return requestAnimationFrame(check);
            resolve({ reused: prepared === header(), elapsed: performance.now() - start });
          };
          requestAnimationFrame(check);
        });
      })\`);
    `,
  });
  assertCleanConsoleAndHost(outcome);
  console.log('First expansion', outcome.result);
  assert.equal(outcome.result.reused, true);
});
