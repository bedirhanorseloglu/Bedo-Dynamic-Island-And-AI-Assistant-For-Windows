import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ghelperPresentation } from '../src/hud/ghelperPresentation.mjs';

const { GHelperBridgeClient, resolveGHelperToast } = createRequire(import.meta.url)('../electron/ghelper-service.cjs');

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000000 });
  const toasts = [];
  const client = new GHelperBridgeClient({ onToast: toast => toasts.push(toast) });
  client.getAuraConfig = () => ({ color1: client.cachedAuraColor || '#123456', color2: '#ffffff' });
  return { client, toasts, tick: ms => t.mock.timers.tick(ms) };
}

test('effect notifications keep one AURA layout regardless of source and name length', () => {
  const widths = new Set();
  for (const [name, effect] of [
    ['Sabit', 'static'], ['Nefes', 'breathe'], ['Color Cycle', 'colorcycle'],
    ['Renk Döngüsü', 'colorcycle'], ['Gökkuşağı', 'rainbow'], ['Audio Spectrum', 'audiospectrum'],
    ['GPU Mode', 'gpumode'], ['AURA: Ambient', 'ambient'], ['AURA: Long unknown name', 'static'],
  ]) {
    const toast = resolveGHelperToast(name);
    assert.equal(toast.category, 'aura', name);
    assert.equal(toast.effectType, effect, name);
    widths.add(ghelperPresentation(toast, () => 'AURA').width);
  }
  assert.equal(widths.size, 1);
  assert.equal(resolveGHelperToast('GPU Mode: Eco').category, 'gpu');
  assert.equal(resolveGHelperToast('Klavye Işığı: Orta').level, 2);
  assert.equal(resolveGHelperToast('Düşük').category, 'backlight');
});

test('Key and WMI mode pair shows each effect once, ignoring a stale OSD', t => {
  const { client, toasts, tick } = setup(t);
  client.handleLogLine('Key: 179');
  client.queueAuraToast('Flaş');
  client.handleLogLine('AuraMode: AuraStrobe');
  tick(90);
  client.handleLogLine('WMI event 179');
  client.handleLogLine('AuraMode: HEATMAP');
  tick(100);
  assert.equal(toasts.length, 1);
  tick(50);
  client.queueAuraToast('Flaş');
  tick(250);
  tick(350);
  assert.deepEqual(toasts.map(x => x.effectType), ['flash', 'heatmap']);
  client.queueAuraToast('Rainbow');
  tick(160);
  assert.equal(toasts[2].valueText, 'Gökkuşağı');
});

test('a mode waits for the RGB packet, then a separate key press updates it', t => {
  const { client, toasts, tick } = setup(t);
  client.handleLogLine('Key: 179');
  client.handleLogLine('AuraMode: AuraStatic');
  tick(45);
  client.handleLogLine('Aura 19B6: 5D-B3-00-00-AF-10-24-EB');
  tick(110);
  assert.equal(toasts[0].color, '#af1024');
  client.handleLogLine('Key: 179');
  client.handleLogLine('AuraMode: AuraRainbow');
  tick(250);
  assert.deepEqual(toasts.map(x => x.valueText), ['Sabit', 'Gökkuşağı']);
});

test('continuous mode changes preserve every step', t => {
  const { client, toasts, tick } = setup(t);
  client.handleLogLine('Key: 179');
  for (const mode of ['AuraStatic', 'AuraStrobe', 'AUDIO']) {
    client.handleLogLine('AuraMode: ' + mode);
    tick(90);
  }
  tick(250);
  tick(250);
  assert.deepEqual(toasts.map(x => x.auraMode), ['AuraStatic', 'AuraStrobe', 'AUDIO']);
});

test('a single log batch retains RGB per step and merges duplicate aliases', t => {
  const { client, toasts, tick } = setup(t);
  for (const line of [
    'Key: 179', 'AuraMode: AuraStatic', 'Aura 19B6: 5D-B3-00-00-AF-10-24-EB',
    'WMI event 179', 'AuraMode: AuraBreathe', 'AuraMode: Nefes',
    'Aura 19B6: 5D-B3-00-00-12-34-AB-EB',
  ]) client.handleLogLine(line);
  tick(150);
  assert.deepEqual(toasts.map(x => x.color), ['#af1024']);
  tick(250);
  tick(500);
  assert.deepEqual(toasts.map(x => x.valueText), ['Sabit', 'Nefes']);
  assert.equal(toasts[1].color, '#1234ab');
});

test('startup, a newer brightness HUD and shutdown cannot leak pending effects', t => {
  const { client, toasts, tick } = setup(t);
  client.handleLogLine('AuraMode: AuraStatic');
  tick(200);
  client.handleLogLine('Key: 179');
  client.handleLogLine('AuraMode: AUDIO');
  client.handleLogLine('Key: 197');
  tick(200);
  client.handleLogLine('AuraMode: AuraBreathe');
  client.stop();
  tick(200);
  assert.deepEqual(toasts.map(x => x.category), ['backlight']);
});
