import test from 'node:test';
import assert from 'node:assert/strict';
import { createMicrophoneHud } from '../src/hud/microphoneHud.mjs';

const mic = muted => ({ type: 'mic-mute', muted });
const helper = isMuted => ({ type: 'ghelper', ghelper: { category: 'mic', isMuted } });

test('initial sync and incomplete mic readings stay silent', () => {
  const route = createMicrophoneHud();
  assert.equal(route({ ...mic(false), isInit: true }), null);
  assert.equal(route(mic(undefined)), null);
  assert.equal(route(mic(true)).ghelper.icon, 'mic-mute');
});

test('Windows and G-Helper share a HUD without hiding rapid opposite changes', () => {
  const route = createMicrophoneHud();
  assert.equal(route(mic(false), 0).ghelper.icon, 'mic');
  assert.equal(route(helper(false), 50), null);
  assert.equal(route(helper(true), 80).ghelper.isMuted, true);
  assert.equal(route(mic(true), 200), null);
  assert.equal(route(mic(false), 220).ghelper.isMuted, false);
  assert.equal(route(helper(false), 1100).ghelper.isMuted, false);
  const volume = { type: 'volume', value: 55 };
  assert.equal(route(volume), volume);
});
