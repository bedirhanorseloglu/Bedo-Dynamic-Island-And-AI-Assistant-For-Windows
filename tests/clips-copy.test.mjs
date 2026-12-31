import test from 'node:test';
import assert from 'node:assert/strict';
import { copyClip } from '../src/clips/copyClip.mjs';

test('successful copy writes once', async () => {
  const clip = { text: 'Bedo' };
  const bridge = { copyClip: async value => value === clip, copyText: () => false };
  assert.equal(await copyClip(bridge, clip), true);
});

test('legacy text copy waits for confirmation', async () => {
  const bridge = { copyClip: () => false, copyText: async text => text === 'Bedo' };
  assert.equal(await copyClip(bridge, { text: 'Bedo' }), true);
  assert.equal(await copyClip(bridge, { text: 'other' }), false);
});

test('image failure never copies the caption', async () => {
  const bridge = { copyClip: () => false, copyText: () => true };
  assert.equal(await copyClip(bridge, { kind: 'image', text: 'caption' }), false);
});

test('unavailable or rejected IPC does not show success', async () => {
  assert.equal(await copyClip(null, {}), false);
  assert.equal(await copyClip({ copyClip: async () => { throw Error(); } }, {}), false);
});
