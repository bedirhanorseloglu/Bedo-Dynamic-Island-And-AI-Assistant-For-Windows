import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isWheelAdjustableHudType,
  resolveHudWheelStep,
} from '../src/hud/hudWheelControl.mjs';

test('isWheelAdjustableHudType accepts only volume and brightness', () => {
  assert.equal(isWheelAdjustableHudType('volume'), true);
  assert.equal(isWheelAdjustableHudType('brightness'), true);
  assert.equal(isWheelAdjustableHudType('ghelper'), false);
  assert.equal(isWheelAdjustableHudType('phone-upload'), false);
  assert.equal(isWheelAdjustableHudType(''), false);
});

test('discrete mouse wheel adjusts volume by 4 and brightness by 5 with clamping', () => {
  const volUp = resolveHudWheelStep({ type: 'volume', currentValue: 46, deltaY: -100 });
  assert.equal(volUp.changed, true);
  assert.equal(volUp.nextValue, 50);
  assert.equal(volUp.nextMuted, false);
  assert.equal(volUp.nextAccumulator, 0);

  const volDown = resolveHudWheelStep({ type: 'volume', currentValue: 46, deltaY: 100 });
  assert.equal(volDown.nextValue, 42);
  assert.equal(volDown.nextMuted, false);

  const volClampHigh = resolveHudWheelStep({ type: 'volume', currentValue: 98, deltaY: -120 });
  assert.equal(volClampHigh.nextValue, 100);

  const briUp = resolveHudWheelStep({ type: 'brightness', currentValue: 60, deltaY: -100 });
  assert.equal(briUp.changed, true);
  assert.equal(briUp.nextValue, 65);
  assert.equal(briUp.nextMuted, false);

  const briClampLow = resolveHudWheelStep({ type: 'brightness', currentValue: 3, deltaY: 100 });
  assert.equal(briClampLow.nextValue, 0);
});

test('volume mutes at 0 and unmutes when scrolling up from muted 0', () => {
  const toMute = resolveHudWheelStep({ type: 'volume', currentValue: 2, muted: false, deltaY: 100 });
  assert.equal(toMute.changed, true);
  assert.equal(toMute.nextValue, 0);
  assert.equal(toMute.nextMuted, true);

  const unmute = resolveHudWheelStep({ type: 'volume', currentValue: 0, muted: true, deltaY: -100 });
  assert.equal(unmute.changed, true);
  assert.equal(unmute.nextValue, 4);
  assert.equal(unmute.nextMuted, false);

  const stayMuted = resolveHudWheelStep({ type: 'volume', currentValue: 0, muted: true, deltaY: 100 });
  assert.equal(stayMuted.changed, false);
});

test('shiftKey enables fine step of 2 for both volume and brightness', () => {
  const volFine = resolveHudWheelStep({ type: 'volume', currentValue: 50, deltaY: -100, shiftKey: true });
  assert.equal(volFine.nextValue, 52);

  const briFine = resolveHudWheelStep({ type: 'brightness', currentValue: 60, deltaY: 100, shiftKey: true });
  assert.equal(briFine.nextValue, 58);
});

test('trackpad micro-deltas accumulate, trigger at 36px, keep remainder, and reset on reversal', () => {
  const d1 = resolveHudWheelStep({ type: 'volume', currentValue: 50, deltaY: -20, accumulator: 0 });
  assert.equal(d1.changed, false);
  assert.equal(d1.nextAccumulator, -20);

  const d2 = resolveHudWheelStep({ type: 'volume', currentValue: 50, deltaY: -22, accumulator: d1.nextAccumulator });
  assert.equal(d2.changed, true);
  assert.equal(d2.nextValue, 54);
  assert.equal(d2.nextAccumulator, -6);

  // Direction reversal discards prior remainder
  const rev = resolveHudWheelStep({ type: 'volume', currentValue: 54, deltaY: 20, accumulator: d2.nextAccumulator });
  assert.equal(rev.changed, false);
  assert.equal(rev.nextAccumulator, 20);
});
