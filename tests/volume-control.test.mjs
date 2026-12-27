import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampVolumePercent,
  resolveVolumePercentFromPointer,
  resolveVolumeIconLevel,
  resolveMuteToggle,
  resolveVolumeKeyboardStep,
  createVolumeCommitScheduler,
} from '../src/volume/volumeControl.mjs';

test('clampVolumePercent clamps, rounds, and sanitizes non-finite inputs', () => {
  assert.equal(clampVolumePercent(42.6), 43);
  assert.equal(clampVolumePercent(-12), 0);
  assert.equal(clampVolumePercent(140), 100);
  assert.equal(clampVolumePercent(NaN), 0);
  assert.equal(clampVolumePercent(undefined), 0);
  assert.equal(clampVolumePercent('65'), 65);
});

test('resolveVolumePercentFromPointer maps pointer X accurately and guards invalid widths', () => {
  assert.equal(resolveVolumePercentFromPointer({ clientX: 100, rectLeft: 100, rectWidth: 200 }), 0);
  assert.equal(resolveVolumePercentFromPointer({ clientX: 200, rectLeft: 100, rectWidth: 200 }), 50);
  assert.equal(resolveVolumePercentFromPointer({ clientX: 350, rectLeft: 100, rectWidth: 200 }), 100);
  assert.equal(resolveVolumePercentFromPointer({ clientX: 50, rectLeft: 100, rectWidth: 200 }), 0);
  assert.equal(resolveVolumePercentFromPointer({ clientX: 150, rectLeft: 100, rectWidth: 0 }), 0);
  assert.equal(resolveVolumePercentFromPointer({ clientX: 150, rectLeft: 100, rectWidth: -10 }), 0);
});

test('resolveVolumeIconLevel picks muted, low, and high states', () => {
  assert.equal(resolveVolumeIconLevel({ volumePercent: 0, isMuted: false }), 'muted');
  assert.equal(resolveVolumeIconLevel({ volumePercent: 75, isMuted: true }), 'muted');
  assert.equal(resolveVolumeIconLevel({ volumePercent: 1, isMuted: false }), 'low');
  assert.equal(resolveVolumeIconLevel({ volumePercent: 49, isMuted: false }), 'low');
  assert.equal(resolveVolumeIconLevel({ volumePercent: 50, isMuted: false }), 'high');
  assert.equal(resolveVolumeIconLevel({ volumePercent: 100, isMuted: false }), 'high');
});

test('resolveMuteToggle mutes, unmutes, and restores last non-zero or fallback volume from zero', () => {
  assert.deepEqual(
    resolveMuteToggle({ volumePercent: 64, isMuted: false, lastNonZeroVolume: 40 }),
    { nextMuted: true, nextVolume: 64, nextLastNonZeroVolume: 64, action: 'mute' }
  );

  assert.deepEqual(
    resolveMuteToggle({ volumePercent: 64, isMuted: true, lastNonZeroVolume: 40 }),
    { nextMuted: false, nextVolume: 64, nextLastNonZeroVolume: 64, action: 'unmute' }
  );

  assert.deepEqual(
    resolveMuteToggle({ volumePercent: 0, isMuted: true, lastNonZeroVolume: 52 }),
    { nextMuted: false, nextVolume: 52, nextLastNonZeroVolume: 52, action: 'set-volume' }
  );

  assert.deepEqual(
    resolveMuteToggle({ volumePercent: 0, isMuted: false, lastNonZeroVolume: 0, fallbackVolume: 30 }),
    { nextMuted: false, nextVolume: 30, nextLastNonZeroVolume: 30, action: 'set-volume' }
  );
});

test('resolveVolumeKeyboardStep handles arrows, fine steps, Home/End, and mute keys', () => {
  assert.deepEqual(
    resolveVolumeKeyboardStep({ key: 'ArrowRight', volumePercent: 50, isMuted: false }),
    { handled: true, mode: 'volume', nextVolume: 55, nextMuted: false }
  );
  assert.deepEqual(
    resolveVolumeKeyboardStep({ key: 'ArrowUp', volumePercent: 0, isMuted: true, shiftKey: true }),
    { handled: true, mode: 'volume', nextVolume: 2, nextMuted: false }
  );
  assert.deepEqual(
    resolveVolumeKeyboardStep({ key: 'ArrowLeft', volumePercent: 3, isMuted: false }),
    { handled: true, mode: 'volume', nextVolume: 0, nextMuted: true }
  );
  assert.deepEqual(
    resolveVolumeKeyboardStep({ key: 'ArrowDown', volumePercent: 40, isMuted: false, shiftKey: true }),
    { handled: true, mode: 'volume', nextVolume: 38, nextMuted: false }
  );
  assert.deepEqual(
    resolveVolumeKeyboardStep({ key: 'Home', volumePercent: 40, isMuted: false }),
    { handled: true, mode: 'volume', nextVolume: 0, nextMuted: true }
  );
  assert.deepEqual(
    resolveVolumeKeyboardStep({ key: 'End', volumePercent: 40, isMuted: true }),
    { handled: true, mode: 'volume', nextVolume: 100, nextMuted: false }
  );

  const muteKey = resolveVolumeKeyboardStep({ key: 'm', volumePercent: 72, isMuted: false, lastNonZeroVolume: 72 });
  assert.equal(muteKey.handled, true);
  assert.equal(muteKey.mode, 'toggle-mute');
  assert.equal(muteKey.nextMuted, true);
  assert.equal(muteKey.action, 'mute');

  assert.deepEqual(
    resolveVolumeKeyboardStep({ key: 'x', volumePercent: 50, isMuted: false }),
    { handled: false }
  );
});

test('createVolumeCommitScheduler coalesces leading/trailing drags, deduplicates, flushes, and cancels', () => {
  let t = 1000;
  let nextTimerId = 1;
  const timers = new Map();
  const committed = [];

  const scheduler = createVolumeCommitScheduler({
    commit: (v) => committed.push(v),
    intervalMs: 28,
    now: () => t,
    setTimer: (fn, delay) => {
      const id = nextTimerId++;
      timers.set(id, { fn, runAt: t + delay });
      return id;
    },
    clearTimer: (id) => {
      timers.delete(id);
    },
  });

  // Leading commit fires immediately
  scheduler.schedule(10);
  assert.deepEqual(committed, [10]);

  // Rapid drag events inside 28ms coalesce to the latest value
  t = 1005;
  scheduler.schedule(20);
  t = 1012;
  scheduler.schedule(30);
  t = 1020;
  scheduler.schedule(40);
  assert.deepEqual(committed, [10]);
  assert.equal(timers.size, 1);

  // Trailing timer fires with latest value (40)
  t = 1028;
  const [[, timer]] = [...timers.entries()];
  timers.clear();
  timer.fn();
  assert.deepEqual(committed, [10, 40]);

  // Deduplicating consecutive identical values
  t = 1100;
  scheduler.schedule(40);
  assert.deepEqual(committed, [10, 40]);

  // Flush emits pending value immediately and clears timer
  scheduler.schedule(55);
  t = 1110;
  scheduler.schedule(70);
  assert.deepEqual(committed, [10, 40, 55]);
  assert.equal(timers.size, 1);
  scheduler.flush();
  assert.deepEqual(committed, [10, 40, 55, 70]);
  assert.equal(timers.size, 0);

  // Cancel drops pending value and clears timer
  t = 1120;
  scheduler.schedule(90);
  assert.equal(timers.size, 1);
  scheduler.cancel();
  assert.equal(timers.size, 0);
  assert.deepEqual(committed, [10, 40, 55, 70]);
});
