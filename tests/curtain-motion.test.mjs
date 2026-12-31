import test from 'node:test';
import assert from 'node:assert/strict';
import { curtainMotion, startsNotificationStack } from '../src/notifications/curtainMotion.mjs';

test('only the first notification in the active stack cues Bedo', () => {
  assert.equal(startsNotificationStack('expanded', 1, 0), true);
  assert.equal(startsNotificationStack('expanded', 0, 1), false);
  assert.equal(startsNotificationStack('idle', 0, 1), true);
  assert.equal(startsNotificationStack('notif-toast', 2, 0), false);
});

test('the deck preserves its text width and opens at the requested height', () => {
  for (const height of [50, 61, 72, 162, 194]) {
    const motion = curtainMotion(height, false);
    assert.equal(motion.initial.height, height);
    assert.equal(motion.animate.height, height);
    for (const pose of [motion.initial, motion.animate, motion.exit]) {
      assert.equal('width' in pose, false);
      assert.equal('filter' in pose, false);
    }
  }
});

test('reduced motion fades without translating or scaling the deck', () => {
  const motion = curtainMotion(72, true);
  assert.deepEqual(motion.initial, { opacity: 0, height: 72 });
  assert.deepEqual(motion.animate, { opacity: 1, height: 72 });
  assert.deepEqual(motion.exit, { opacity: 0 });
  assert.equal(motion.transition.height.duration, 0);
});

test('the card returns to its starting point inside Bedo before fading away', () => {
  const { initial, animate, exit, transition } = curtainMotion(50, false);
  assert.equal(initial.clipPath, exit.clipPath);
  assert.notEqual(initial.clipPath, animate.clipPath);
  assert.equal(initial.y, exit.y);
  assert.ok(initial.y < 0 && animate.y === 0);
  assert.ok(transition.clipPath.delay > 0);
  assert.ok(exit.transition.opacity.delay > exit.transition.y.delay);
  assert.ok(exit.transition.opacity.delay + exit.transition.opacity.duration >= exit.transition.clipPath.duration);
});
