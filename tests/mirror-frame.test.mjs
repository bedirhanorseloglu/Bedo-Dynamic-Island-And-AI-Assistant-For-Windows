import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextCameraId, waitForMirrorFrame } from '../src/mirror/firstFrame.mjs';

function video() {
  return Object.assign(new EventTarget(), { play: async () => {}, readyState: 0 });
}

test('only the first presented frame opens the mirror', () => {
  const el = video();
  let frame, count = 0;
  el.requestVideoFrameCallback = callback => { frame = callback; return 1; };
  waitForMirrorFrame(el, () => count++, assert.fail);
  el.dispatchEvent(new Event('playing'));
  assert.equal(count, 0);
  frame();
  frame();
  assert.equal(count, 1);
});

test('fallback needs image dimensions and current data', () => {
  const el = video();
  let live = false;
  waitForMirrorFrame(el, () => { live = true; }, assert.fail);
  el.dispatchEvent(new Event('loadeddata'));
  assert.equal(live, false);
  Object.assign(el, { readyState: 2, videoWidth: 640, videoHeight: 480 });
  el.dispatchEvent(new Event('playing'));
  assert.equal(live, true);
});

test('closing cancels a pending frame even when its callback is already queued', () => {
  const el = video();
  let frame, cancelled;
  el.requestVideoFrameCallback = callback => { frame = callback; return 7; };
  el.cancelVideoFrameCallback = id => { cancelled = id; };
  const close = waitForMirrorFrame(el, assert.fail, assert.fail);
  close();
  frame();
  assert.equal(cancelled, 7);
});

test('timeout and rejected playback show retry instead of an empty feed', async () => {
  for (const reject of [true, false]) {
    const el = video();
    if (reject) el.play = async () => { throw Error(); };
    await new Promise(resolve => waitForMirrorFrame(el, assert.fail, resolve, 10));
  }
});

test('switch uses the actual device even if the default is not first', () => {
  const devices = [{ deviceId: 'a' }, { deviceId: 'b' }];
  assert.equal(nextCameraId(devices, 'b'), 'a');
  assert.equal(nextCameraId(devices, 'a'), 'b');
  assert.equal(nextCameraId([], null), null);
});
