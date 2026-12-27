import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { createWindowsOsdSuppressor } = require('../electron/win-osd-suppressor.cjs');

function createMockProc() {
  const proc = new EventEmitter();
  proc.stdout = new EventEmitter();
  proc.stderr = new EventEmitter();
  const written = [];
  proc.stdin = {
    on() {},
    write(chunk) {
      written.push(chunk);
    },
    end() {},
  };
  proc.written = written;
  proc.killed = false;
  proc.kill = () => {
    proc.killed = true;
    proc.emit('close', 0);
  };
  return proc;
}

test('createWindowsOsdSuppressor starts, forwards intercepted key actions, and stops cleanly', async () => {
  let proc = null;
  const statuses = [];
  const actions = [];

  const suppressor = createWindowsOsdSuppressor({
    supported: true,
    spawnWorker: () => {
      proc = createMockProc();
      return proc;
    },
    onStatusChange: (status) => statuses.push(status),
    onKeyAction: (action) => actions.push(action),
  });

  assert.deepEqual(suppressor.getStatusSync(), {
    supported: true,
    active: false,
    interceptedCount: 0,
    error: '',
  });

  const started = await suppressor.start();
  assert.equal(started.active, true);
  assert.ok(proc);

  proc.stdout.emit(
    'data',
    Buffer.from('{"ok":true,"active":true,"hooked":true}\n{"action":"volume_up"}\n{"action":"volume_mute"}\n', 'utf8')
  );
  assert.deepEqual(actions, ['volume_up', 'volume_mute']);
  assert.equal(suppressor.getStatusSync().interceptedCount, 2);

  const stopped = await suppressor.stop();
  assert.equal(stopped.active, false);
  assert.deepEqual(proc.written, ['stop\n']);
  assert.ok(statuses.length >= 2);
});

test('createWindowsOsdSuppressor syncWithSettings follows suppressWindowsOsd flag', async () => {
  let spawnCount = 0;
  let lastProc = null;
  const suppressor = createWindowsOsdSuppressor({
    supported: true,
    spawnWorker: () => {
      spawnCount += 1;
      lastProc = createMockProc();
      return lastProc;
    },
  });

  await suppressor.syncWithSettings({ suppressWindowsOsd: false });
  assert.equal(spawnCount, 0);

  await suppressor.syncWithSettings({ suppressWindowsOsd: true });
  assert.equal(spawnCount, 1);
  assert.equal(suppressor.getStatusSync().active, true);

  // Calling start again while active should not spawn a duplicate worker.
  await suppressor.syncWithSettings({ suppressWindowsOsd: true });
  assert.equal(spawnCount, 1);

  await suppressor.syncWithSettings({ suppressWindowsOsd: false });
  assert.equal(suppressor.getStatusSync().active, false);
  assert.deepEqual(lastProc.written, ['stop\n']);
});

test('createWindowsOsdSuppressor is a no-op when unsupported', async () => {
  let spawnCount = 0;
  const suppressor = createWindowsOsdSuppressor({
    supported: false,
    spawnWorker: () => {
      spawnCount += 1;
      return createMockProc();
    },
  });

  const status = await suppressor.start();
  assert.equal(status.supported, false);
  assert.equal(status.active, false);
  assert.equal(spawnCount, 0);
});
