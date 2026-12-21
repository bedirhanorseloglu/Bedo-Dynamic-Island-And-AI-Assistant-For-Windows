import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const {
  createPeekWatcher,
  normalizePeekText,
  isCandidatePeekText,
  resolvePeekScriptPath,
} = require('../electron/peek-watcher.cjs');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

function createMockSpawn() {
  const spawns = [];
  const spawnImpl = (cmd, args, opts) => {
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.pid = 10000 + spawns.length + 1;
    child.killed = false;
    child.kill = () => {
      if (!child.killed) {
        child.killed = true;
        child.emit('exit', 0, null);
        child.emit('close', 0, null);
      }
      return true;
    };
    spawns.push({ cmd, args, opts, child });
    return child;
  };
  return { spawns, spawnImpl };
}

function emitStdoutEvent(child, payload) {
  child.stdout.write(`${JSON.stringify(payload)}\n`);
}

test('normalizePeekText and isCandidatePeekText enforce length, URL, and line limits', () => {
  assert.equal(normalizePeekText('  100 USD\r\n  '), '100 USD');
  assert.equal(normalizePeekText('a\r\nb\r\nc'), 'a\nb\nc');

  assert.equal(isCandidatePeekText('100 USD'), true);
  assert.equal(isCandidatePeekText(''), false);
  assert.equal(isCandidatePeekText('   \r\n '), false);
  assert.equal(isCandidatePeekText('a'.repeat(301)), false);
  assert.equal(isCandidatePeekText('https://example.com/?utm_source=' + 'x'.repeat(450)), true);
  assert.equal(isCandidatePeekText('https://example.com/?utm_source=' + 'x'.repeat(1050)), false);
  assert.equal(isCandidatePeekText('line1\nline2\nline3'), true);
  assert.equal(isCandidatePeekText('line1\nline2\nline3\nline4'), false);
});

test('createPeekWatcher emits clipboard and selection triggers when enabled and unblocked', async () => {
  const { spawns, spawnImpl } = createMockSpawn();
  const triggers = [];
  let now = 1_000_000;

  const watcher = createPeekWatcher({
    scriptPath: 'C:\\mock\\peek-selection-watcher.ps1',
    spawnImpl,
    nowFn: () => now,
    onTrigger: (evt) => triggers.push(evt),
  });

  watcher.syncActiveState({ enabled: true, blocked: false });
  assert.equal(spawns.length, 1);

  const child = spawns[0].child;
  emitStdoutEvent(child, { event: 'peek-text', source: 'selection', text: '100 USD', ts: now });
  now += 2000;
  emitStdoutEvent(child, { event: 'peek-text', source: 'clipboard', text: '#0A84FF', ts: now });

  await new Promise((r) => setTimeout(r, 10));
  assert.equal(triggers.length, 2);
  assert.equal(triggers[0].text, '100 USD');
  assert.equal(triggers[0].source, 'selection');
  assert.equal(triggers[1].text, '#0A84FF');
  assert.equal(triggers[1].source, 'clipboard');

  watcher.stop();
  assert.equal(child.killed, true);
});

test('createPeekWatcher suppresses self-copied text within TTL and allows after TTL', async () => {
  const { spawns, spawnImpl } = createMockSpawn();
  const triggers = [];
  let now = 2_000_000;

  const watcher = createPeekWatcher({
    scriptPath: 'C:\\mock\\peek-selection-watcher.ps1',
    spawnImpl,
    nowFn: () => now,
    onTrigger: (evt) => triggers.push(evt),
  });

  watcher.syncActiveState({ enabled: true, blocked: false });
  const child = spawns[0].child;

  watcher.markSelfCopy('100 USD\r\n');
  emitStdoutEvent(child, { event: 'peek-text', source: 'clipboard', text: '100 USD', ts: now });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(triggers.length, 0);

  // After 2500ms TTL expires, a new clipboard copy of the same text passes through
  now += 3000;
  emitStdoutEvent(child, { event: 'peek-text', source: 'clipboard', text: '100 USD', ts: now });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(triggers.length, 1);

  watcher.stop();
});

test('createPeekWatcher deduplicates repeated selection events within 1200ms while allowing clipboard upgrade', async () => {
  const { spawns, spawnImpl } = createMockSpawn();
  const triggers = [];
  let now = 3_000_000;

  const watcher = createPeekWatcher({
    scriptPath: 'C:\\mock\\peek-selection-watcher.ps1',
    spawnImpl,
    nowFn: () => now,
    onTrigger: (evt) => triggers.push(evt),
  });

  watcher.syncActiveState({ enabled: true, blocked: false });
  const child = spawns[0].child;

  emitStdoutEvent(child, { event: 'peek-text', source: 'selection', text: '25m', ts: now });
  now += 400;
  emitStdoutEvent(child, { event: 'peek-text', source: 'selection', text: '25m', ts: now });
  now += 200;
  // Clipboard upgrade for the same normalized text within 1200ms is allowed
  emitStdoutEvent(child, { event: 'peek-text', source: 'clipboard', text: '25m', ts: now });
  // Duplicate clipboard within 1200ms is suppressed
  now += 200;
  emitStdoutEvent(child, { event: 'peek-text', source: 'clipboard', text: '25m', ts: now });

  await new Promise((r) => setTimeout(r, 10));
  assert.equal(triggers.length, 2);
  assert.equal(triggers[0].source, 'selection');
  assert.equal(triggers[1].source, 'clipboard');

  watcher.stop();
});

test('createPeekWatcher filters non-candidates, stops when disabled or blocked, and rewrites app.asar path', async () => {
  const { spawns, spawnImpl } = createMockSpawn();
  const triggers = [];
  let now = 4_000_000;

  const asarBaseDir = 'C:\\Program Files\\Bedo\\resources\\app.asar\\electron';
  const asarResolved = resolvePeekScriptPath('peek-selection-watcher.ps1', asarBaseDir);
  assert.ok(asarResolved.includes('app.asar.unpacked'), `expected app.asar.unpacked in ${asarResolved}`);
  assert.equal(asarResolved.includes('app.asar\\electron'), false);

  const watcher = createPeekWatcher({
    resolveScriptPath: (filename) => resolvePeekScriptPath(filename, asarBaseDir),
    spawnImpl,
    nowFn: () => now,
    onTrigger: (evt) => triggers.push(evt),
  });

  watcher.syncActiveState({ enabled: true, blocked: false });
  assert.equal(spawns.length, 1);
  assert.ok(
    spawns[0].args.some((a) => String(a).includes('app.asar.unpacked')),
    'expected spawned powershell args to use unpacked script path'
  );

  const child = spawns[0].child;
  // Non-candidate inputs dropped before reaching onTrigger
  emitStdoutEvent(child, { event: 'peek-text', source: 'selection', text: 'a'.repeat(305), ts: now });
  emitStdoutEvent(child, { event: 'peek-text', source: 'selection', text: '1\n2\n3\n4', ts: now });
  emitStdoutEvent(child, { event: 'peek-text', source: 'selection', text: '   ', ts: now });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(triggers.length, 0);

  // Disabling or blocking kills watcher and suppresses events
  watcher.syncActiveState({ enabled: false, blocked: false });
  assert.equal(child.killed, true);

  watcher.syncActiveState({ enabled: true, blocked: true });
  assert.equal(spawns.length, 1, 'must not spawn while blocked');

  watcher.syncActiveState({ enabled: true, blocked: false });
  assert.equal(spawns.length, 2, 'resumes once enabled and unblocked');
  watcher.stop();
});

test('Static guardrail: Contextual Peek modules contain zero Sparkles imports or sparkle emojis', () => {
  const forbiddenWord = 'Spark' + 'les';
  const forbiddenEmoji = '\u2728';
  const targetFiles = [];

  for (const relDir of ['src/peek', 'src/components/peek']) {
    const absDir = path.join(ROOT_DIR, relDir);
    if (fs.existsSync(absDir)) {
      for (const entry of fs.readdirSync(absDir)) {
        const full = path.join(absDir, entry);
        if (fs.statSync(full).isFile()) targetFiles.push(full);
      }
    }
  }

  const electronDir = path.join(ROOT_DIR, 'electron');
  if (fs.existsSync(electronDir)) {
    for (const entry of fs.readdirSync(electronDir)) {
      if (entry.startsWith('peek-')) {
        const full = path.join(electronDir, entry);
        if (fs.statSync(full).isFile()) targetFiles.push(full);
      }
    }
  }

  for (const file of targetFiles) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(content.includes(forbiddenWord), false, `Found forbidden icon in ${file}`);
    assert.equal(content.includes(forbiddenEmoji), false, `Found forbidden emoji in ${file}`);
  }
});
