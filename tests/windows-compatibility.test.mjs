import test from 'node:test';
import assert from 'node:assert/strict';
import { islandPosition, settingsLayout, alignWindows } from '../electron/display-layout.cjs';
import { createBannerAvailability } from '../electron/banner-availability.cjs';
import { crossedLowBattery } from '../src/hud/batteryThreshold.mjs';

test('low battery fires once on a downward crossing even when 20 percent is skipped', () => {
  for (const pair of [[21, 20], [21, 19], [52, 9]]) assert.equal(crossedLowBattery(...pair), true);
  for (const pair of [[null, 15], [19, 17], [20, 19], [16, 24], [255, 0], [50, -1]]) {
    assert.equal(crossedLowBattery(...pair), false);
  }
});

test('island follows the primary monitor origin and centers in logical pixels', () => {
  assert.deepEqual(islandPosition({ bounds: { x: -1920, y: -80, width: 1920 } }, 780), { x: -1350, y: -80 });
  assert.deepEqual(islandPosition({ bounds: { x: 0, y: 0, width: 1366 } }, 780), { x: 293, y: 0 });
});

test('settings stay inside the work area at high DPI, in portrait and after undocking', () => {
  for (const [width, height] of [[640, 440], [768, 1024], [1093, 574], [1280, 680], [3840, 2112]]) {
    const workArea = { x: -width, y: 40, width, height };
    for (const previous of [undefined, { x: 1900, y: -220, width: 1800, height: 900 }]) {
      const rect = settingsLayout({ workArea }, previous);
      assert.ok(rect.width >= rect.minWidth && rect.height >= rect.minHeight);
      assert.ok(rect.x >= workArea.x && rect.y >= workArea.y);
      assert.ok(rect.x + rect.width <= workArea.x + width);
      assert.ok(rect.y + rect.height <= workArea.y + height);
    }
  }
});

test('display events do not reposition windows already aligned or destroyed', () => {
  const display = { bounds: { x: 0, y: 0, width: 1920 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
  const screen = { getPrimaryDisplay: () => display, getDisplayMatching: () => display };
  const island = { isDestroyed: () => false, getPosition: () => [570, 0], setPosition: assert.fail };
  const settings = { isDestroyed: () => false, isMinimized: () => false, isMaximized: () => false,
    getBounds: () => ({ x: 300, y: 150, width: 1050, height: 700 }), setMinimumSize() {}, setBounds: assert.fail };
  alignWindows(screen, island, settings, 780);
  alignWindows(screen, null, { isDestroyed: () => true }, 780);
});

test('banners remain available until a successful read and are restored on permission loss or quit', () => {
  const saved = { suppressWindowsBanners: true, windowsNotifications: true };
  const history = [];
  let expiry;
  const gate = createBannerAvailability({
    sync: () => history.push(gate.effective(saved, false).suppressWindowsBanners),
    timers: { setTimeout(fn) { expiry = fn; return fn; }, clearTimeout() { expiry = null; } },
  });
  assert.equal(gate.effective(saved, true).suppressWindowsBanners, false);
  gate.report(true);
  gate.report(true);
  assert.equal(gate.effective({ suppressWindowsBanners: false }, false).suppressWindowsBanners, false);
  gate.report(false);
  gate.report(true);
  expiry();
  gate.report(true);
  gate.close();
  gate.report(true);
  assert.equal(expiry, null);
  assert.deepEqual(history, [true, false, true, false, true, false]);
  assert.equal(saved.suppressWindowsBanners, true);
});
