import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  createIslandTopmostGuard,
  DEFAULT_TOPMOST_LEVEL,
} = require('../electron/island-topmost-guard.cjs');

function createFakeWindow({
  destroyed = false,
  visible = true,
  minimized = false,
  alwaysOnTop = true,
} = {}) {
  const calls = [];
  return {
    calls,
    isDestroyed: () => destroyed,
    isVisible: () => visible,
    isMinimized: () => minimized,
    isAlwaysOnTop: () => alwaysOnTop,
    restore: () => calls.push(['restore']),
    showInactive: () => {
      visible = true;
      calls.push(['showInactive']);
    },
    setAlwaysOnTop: (flag, level) => {
      alwaysOnTop = Boolean(flag);
      calls.push(['setAlwaysOnTop', flag, level]);
    },
    moveTop: () => calls.push(['moveTop']),
  };
}

function createFakeTimers() {
  let nextId = 1;
  const intervals = new Map();
  const timeouts = new Map();

  return {
    intervals,
    timeouts,
    setIntervalFn: (fn, ms) => {
      const id = nextId++;
      intervals.set(id, { fn, ms });
      return id;
    },
    clearIntervalFn: (id) => {
      intervals.delete(id);
    },
    setTimeoutFn: (fn, ms) => {
      const id = nextId++;
      timeouts.set(id, { fn, ms });
      return id;
    },
    clearTimeoutFn: (id) => {
      timeouts.delete(id);
    },
    runAllTimeouts: () => {
      const entries = [...timeouts.entries()];
      timeouts.clear();
      for (const [, entry] of entries) entry.fn();
    },
    runIntervals: () => {
      for (const [, entry] of intervals.entries()) entry.fn();
    },
  };
}

test('force-reasserts setAlwaysOnTop even when isAlwaysOnTop already reports true', () => {
  const win = createFakeWindow({ alwaysOnTop: true, visible: true });
  const guard = createIslandTopmostGuard({
    getWindow: () => win,
    shouldKeepOnTop: () => true,
  });

  const result = guard.assertOnTop();
  assert.equal(result, true);
  assert.deepEqual(win.calls, [
    ['setAlwaysOnTop', true, DEFAULT_TOPMOST_LEVEL],
    ['moveTop'],
  ]);
});

test('does not touch window when shouldKeepOnTop returns false (game mode / tucked / locked)', () => {
  const win = createFakeWindow({ alwaysOnTop: false, visible: true });
  const guard = createIslandTopmostGuard({
    getWindow: () => win,
    shouldKeepOnTop: () => false,
  });

  assert.equal(guard.assertOnTop(), false);
  assert.deepEqual(win.calls, []);
});

test('does not re-show a hidden window unless revealIfHidden is requested', () => {
  const win = createFakeWindow({ visible: false, minimized: false });
  const guard = createIslandTopmostGuard({
    getWindow: () => win,
    shouldKeepOnTop: () => true,
  });

  assert.equal(guard.assertOnTop(), false);
  assert.deepEqual(win.calls, []);

  assert.equal(guard.assertOnTop({ revealIfHidden: true }), true);
  assert.deepEqual(win.calls, [
    ['showInactive'],
    ['setAlwaysOnTop', true, DEFAULT_TOPMOST_LEVEL],
    ['moveTop'],
  ]);
});

test('restores minimized window when revealIfHidden is true', () => {
  const win = createFakeWindow({ visible: false, minimized: true });
  const guard = createIslandTopmostGuard({
    getWindow: () => win,
    shouldKeepOnTop: () => true,
  });

  assert.equal(guard.assertOnTop({ revealIfHidden: true }), true);
  assert.deepEqual(win.calls, [
    ['restore'],
    ['showInactive'],
    ['setAlwaysOnTop', true, DEFAULT_TOPMOST_LEVEL],
    ['moveTop'],
  ]);
});

test('ignores null or destroyed windows safely', () => {
  const destroyedWin = createFakeWindow({ destroyed: true });
  const guardNull = createIslandTopmostGuard({ getWindow: () => null });
  const guardDestroyed = createIslandTopmostGuard({ getWindow: () => destroyedWin });

  assert.equal(guardNull.assertOnTop(), false);
  assert.equal(guardDestroyed.assertOnTop(), false);
  assert.deepEqual(destroyedWin.calls, []);
});

test('scheduleReassert runs immediate 0ms pass and replaces previous burst timers', () => {
  const win = createFakeWindow();
  const timers = createFakeTimers();
  const guard = createIslandTopmostGuard({
    getWindow: () => win,
    setTimeoutFn: timers.setTimeoutFn,
    clearTimeoutFn: timers.clearTimeoutFn,
    setIntervalFn: timers.setIntervalFn,
    clearIntervalFn: timers.clearIntervalFn,
  });

  guard.scheduleReassert([0, 60, 220]);
  assert.equal(win.calls.length, 2); // immediate setAlwaysOnTop + moveTop
  assert.equal(timers.timeouts.size, 2);

  // Calling again cancels old pending timers and schedules fresh ones
  guard.scheduleReassert([120]);
  assert.equal(timers.timeouts.size, 1);

  timers.runAllTimeouts();
  assert.equal(win.calls.length, 4);
  assert.equal(timers.timeouts.size, 0);
});

test('start/stop/dispose manage periodic guard interval cleanly', () => {
  const win = createFakeWindow();
  const timers = createFakeTimers();
  const guard = createIslandTopmostGuard({
    getWindow: () => win,
    intervalMs: 2000,
    setTimeoutFn: timers.setTimeoutFn,
    clearTimeoutFn: timers.clearTimeoutFn,
    setIntervalFn: timers.setIntervalFn,
    clearIntervalFn: timers.clearIntervalFn,
  });

  assert.equal(guard.isRunning(), false);
  assert.equal(guard.start(), true);
  assert.equal(guard.isRunning(), true);
  assert.equal(guard.start(), false); // idempotent

  timers.runIntervals();
  assert.deepEqual(win.calls, [
    ['setAlwaysOnTop', true, DEFAULT_TOPMOST_LEVEL],
    ['moveTop'],
  ]);

  guard.scheduleReassert([100]);
  assert.equal(timers.timeouts.size, 1);

  guard.dispose();
  assert.equal(guard.isRunning(), false);
  assert.equal(timers.intervals.size, 0);
  assert.equal(timers.timeouts.size, 0);
});

test('forceReassert=false skips setAlwaysOnTop when already topmost', () => {
  const win = createFakeWindow({ alwaysOnTop: true, visible: true });
  const guard = createIslandTopmostGuard({ getWindow: () => win });

  assert.equal(guard.assertOnTop({ forceReassert: false }), true);
  assert.deepEqual(win.calls, [['moveTop']]);
});
