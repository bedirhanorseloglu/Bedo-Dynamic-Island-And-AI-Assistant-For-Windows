import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MIRROR_PREFS,
  MIRROR_LOOKS,
  MIRROR_RING_LIGHTS,
  MIRROR_ZOOM_STEPS,
  buildMirrorVideoFilter,
  buildMirrorVideoTransform,
  classifyCameraError,
  formatZoomLabel,
  getMirrorLook,
  getMirrorRingLight,
  getMirrorZoomScale,
  getNextMirrorLookId,
  getNextRingLightId,
  getNextZoomIndex,
  sanitizeMirrorPrefs,
} from '../src/mirror/mirrorState.mjs';

test('look profiles cycle cleanly and fall back to natural', () => {
  assert.equal(getMirrorLook('unknown').id, 'natural');
  assert.equal(getNextMirrorLookId('natural'), 'studio');
  assert.equal(getNextMirrorLookId('studio'), 'warm');
  assert.equal(getNextMirrorLookId('warm'), 'mono');
  assert.equal(getNextMirrorLookId('mono'), 'natural');
  assert.equal(MIRROR_LOOKS.length, 4);
});

test('ring light presets cycle cleanly and fall back to off', () => {
  assert.equal(getMirrorRingLight('nope').id, 'off');
  assert.equal(getNextRingLightId('off'), 'warm');
  assert.equal(getNextRingLightId('warm'), 'daylight');
  assert.equal(getNextRingLightId('daylight'), 'cool');
  assert.equal(getNextRingLightId('cool'), 'off');
  assert.equal(MIRROR_RING_LIGHTS.length, 4);
});

test('zoom steps scale and format with optical labels', () => {
  assert.equal(getMirrorZoomScale(0), 1);
  assert.equal(getMirrorZoomScale(1), 1.35);
  assert.equal(getMirrorZoomScale(2), 1.75);
  assert.equal(getMirrorZoomScale(99), 1);
  assert.equal(getNextZoomIndex(0), 1);
  assert.equal(getNextZoomIndex(MIRROR_ZOOM_STEPS.length - 1), 0);
  assert.equal(formatZoomLabel(0), '1×');
  assert.equal(formatZoomLabel(1), '1.4×');
  assert.equal(formatZoomLabel(2), '1.8×');
});

test('buildMirrorVideoFilter combines look filter and ring light exposure lift', () => {
  assert.equal(buildMirrorVideoFilter({ lookId: 'natural', ringLightId: 'off' }), 'none');
  assert.equal(
    buildMirrorVideoFilter({ lookId: 'natural', ringLightId: 'daylight' }),
    'brightness(1.1)',
  );
  assert.match(
    buildMirrorVideoFilter({ lookId: 'mono', ringLightId: 'warm' }),
    /grayscale\(1\).*brightness\(1\.07\)/,
  );
});

test('buildMirrorVideoTransform applies mirror flip and zoom scale', () => {
  assert.equal(buildMirrorVideoTransform({ mirrored: true, zoomIndex: 0 }), 'scale(-1, 1)');
  assert.equal(buildMirrorVideoTransform({ mirrored: false, zoomIndex: 0 }), 'scale(1, 1)');
  assert.equal(buildMirrorVideoTransform({ mirrored: true, zoomIndex: 1 }), 'scale(-1.35, 1.35)');
  assert.equal(buildMirrorVideoTransform({ mirrored: false, zoomIndex: 2 }), 'scale(1.75, 1.75)');
});

test('classifyCameraError maps MediaDevices error names accurately', () => {
  assert.equal(classifyCameraError({ name: 'NotAllowedError' }), 'permission-denied');
  assert.equal(classifyCameraError({ name: 'NotFoundError' }), 'no-device');
  assert.equal(classifyCameraError({ name: 'NotReadableError' }), 'in-use');
  assert.equal(classifyCameraError({ name: 'OverconstrainedError' }), 'overconstrained');
  assert.equal(classifyCameraError({ name: 'AbortError' }), 'unavailable');
});

test('sanitizeMirrorPrefs validates corrupted or partial preference objects', () => {
  assert.deepEqual(sanitizeMirrorPrefs(null), DEFAULT_MIRROR_PREFS);
  assert.deepEqual(
    sanitizeMirrorPrefs({
      lookId: 'invalid',
      ringLightId: 'cool',
      zoomIndex: 5,
      mirrored: false,
      showGrid: 'yes',
    }),
    {
      lookId: 'natural',
      ringLightId: 'cool',
      zoomIndex: 0,
      mirrored: false,
      showGrid: false,
    },
  );
});
