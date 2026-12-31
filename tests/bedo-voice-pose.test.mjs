import test from 'node:test';
import assert from 'node:assert/strict';
import { voicePose, shouldWakeFace } from '../src/bedo/voicePose.mjs';

const listening = { active: true, mode: 'listening', micLive: true, micLevel: .5 };

test('listening ignores background noise and clamps input peaks', () => {
  const strength = micLevel => voicePose({ ...listening, micLevel }).strength;
  for (const value of [-1, 0, .06, undefined, NaN, Infinity]) assert.equal(strength(value), 0);
  assert.ok(strength(.2) < strength(.8));
  assert.equal(strength(4), 1);
});

test('mic input cannot animate other states, hidden faces or reactions', () => {
  for (const mode of ['thinking', 'speaking', 'initialising', 'sleeping', 'error']) {
    assert.equal(voicePose({ ...listening, mode }).strength, 0);
  }
  for (const patch of [{ active: false }, { reducedMotion: true }, { micLive: false }, { reaction: {} }]) {
    assert.equal(voicePose({ ...listening, ...patch }).strength, 0);
  }
  assert.equal(voicePose({ ...listening, mode: 'sleeping' }).asleep, true);
});

test('waking plays only once on the transition to listening', () => {
  assert.equal(shouldWakeFace('sleeping', 'listening', true), true);
  assert.equal(shouldWakeFace('initialising', 'listening', true), true);
  assert.equal(shouldWakeFace('sleeping', 'listening', false), false);
  for (const prev of ['thinking', 'speaking', 'listening']) {
    assert.equal(shouldWakeFace(prev, 'listening', true), false);
  }
});
