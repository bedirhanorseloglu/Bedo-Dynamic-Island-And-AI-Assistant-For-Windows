import test from 'node:test';
import assert from 'node:assert/strict';
import { shellMotion } from '../src/island/shellMotion.mjs';

test('Bedo follows only the direct path between idle and expanded', () => {
  assert.equal(shellMotion('idle', 'expanded'), 'unfold');
  assert.equal(shellMotion('expanded', 'idle'), 'fold');
  assert.equal(shellMotion('music-bar', 'expanded'), 'open');
  assert.equal(shellMotion('hud', 'expanded'), 'open');
});

test('compact modes settle once and preserve overlay-specific reactions', () => {
  for (const mode of ['focus-bar', 'music-bar', 'idle-live', 'focus-bar-media']) {
    assert.equal(shellMotion('expanded', mode), 'compact');
    assert.equal(shellMotion(mode, 'idle'), 'return');
    assert.equal(shellMotion(mode, mode), null);
  }
  for (const mode of ['battery', 'hud', 'peek', 'bedo-live']) {
    assert.equal(shellMotion(mode, 'idle'), null);
    assert.equal(shellMotion('idle', mode), null);
  }
});

test('notifications morph in place and return to the current resting mode', () => {
  for (const mode of ['idle', 'music-bar', 'focus-bar', 'mini-progress']) {
    assert.equal(shellMotion(mode, 'notif-toast'), 'toast-in');
    assert.equal(shellMotion('notif-toast', mode), 'toast-out');
    assert.equal(shellMotion(mode, 'notif-toast', true), null);
    assert.equal(shellMotion('notif-toast', mode, true), null);
  }
  assert.equal(shellMotion('notif-toast', 'notif-toast'), null);
  assert.equal(shellMotion('notif-toast', 'expanded'), 'open');
});

test('first mount and reduced motion skip movement', () => {
  assert.equal(shellMotion(undefined, 'idle'), null);
  assert.equal(shellMotion('idle', 'expanded', true), null);
  assert.equal(shellMotion('expanded', 'idle', true), null);
});
