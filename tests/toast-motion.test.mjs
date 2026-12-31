import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canGlanceAfterToast,
  shouldGlanceAfterToast,
  toastSlotMotion,
  toastExitMotion,
} from '../src/notifications/toastMotion.mjs';

test('Bedo reacts only on a direct return from a toast to idle', () => {
  assert.equal(shouldGlanceAfterToast('notif-toast', 'idle', true), true);
  assert.equal(shouldGlanceAfterToast('notif-toast', 'idle', false), false);
  for (const mode of ['idle', 'music-bar', 'expanded', 'hud', 'peek', 'focus-bar']) {
    assert.equal(shouldGlanceAfterToast(mode, 'idle', true), false);
    assert.equal(shouldGlanceAfterToast('notif-toast', mode, true), mode === 'idle');
  }
  assert.equal(shouldGlanceAfterToast('notif-toast', 'notif-toast', true), false);
});

test('sleep, focus, read reactions, previews and reduced motion take priority', () => {
  const normal = { visible: true, mood: 'normal' };
  assert.equal(canGlanceAfterToast(normal), true);
  assert.equal(canGlanceAfterToast({ ...normal, mood: 'surprised', reaction: 'notification' }), true);
  for (const override of [
    { visible: false }, { preview: true }, { reducedMotion: true },
    { mood: 'dnd-sleep' }, { mood: 'focus-arc' }, { mood: 'thinking' },
    { reaction: 'notif-read' }, { reaction: 'focus-complete' },
  ]) {
    assert.equal(canGlanceAfterToast({ ...normal, ...override }), false);
  }
});

test('promotions and wheel navigation follow the direction of the stack', () => {
  const next = toastSlotMotion('cycle-next', false).initial.y;
  assert.ok(next > 0);
  assert.equal(toastSlotMotion('promote-up', false).initial.y, next);
  assert.equal(toastSlotMotion('cycle-prev', false).initial.y, -next);
  assert.deepEqual(toastSlotMotion('arrive', false).initial, { opacity: 0 });
});

test('reduced motion crossfades without movement', () => {
  const motion = toastSlotMotion('promote-up', true);
  assert.deepEqual(motion.initial, { opacity: 0 });
  assert.deepEqual(motion.animate, { opacity: 1 });
  assert.equal(toastExitMotion(true, true).x, undefined);
});

test('only an individually dismissed card slides away', () => {
  assert.ok(toastExitMotion(true, false).x > 0);
  assert.equal(toastExitMotion(false, false).x, undefined);
  assert.equal(toastSlotMotion('dismiss-front', false).initial.y, undefined);
});
