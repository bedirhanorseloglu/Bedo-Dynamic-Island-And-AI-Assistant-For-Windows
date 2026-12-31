import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ghelperPresentation } from '../src/hud/ghelperPresentation.mjs';

const { resolveGHelperToast } = createRequire(import.meta.url)('../electron/ghelper-service.cjs');
const t = key => key;
test('GPU mode and keyboard OSD labels are not repeated in the value', () => {
  const gpu = resolveGHelperToast('GPU Mode: Ultimate');
  assert.equal(gpu.category, 'gpu');
  assert.equal(gpu.gpuIndex, 2);
  assert.equal(gpu.valueText, 'Ultimate');
  assert.equal(resolveGHelperToast('Klavye Işığı: Yüksek').level, 3);
  assert.equal(resolveGHelperToast('AURA: Rainbow').valueText, 'Rainbow');
});
test('G-Helper microphone HUD distinguishes explicit open and muted messages', () => {
  for (const message of ['Microphone muted', 'Mikrofon kapalı', 'Mic off', 'Mikrofon Susturuldu']) {
    const toast = resolveGHelperToast(message);
    assert.equal(toast.isMuted, true, message);
    assert.equal(ghelperPresentation(toast, t).value, 'hud.muted');
  }
  for (const message of ['Microphone unmuted', 'Mic on', 'Mikrofon açık']) {
    assert.equal(resolveGHelperToast(message).isMuted, false, message);
  }
});
test('backlight renders three bounded steps only for explicit levels', () => {
  const view = level => ghelperPresentation({ category: 'backlight', level, valueText: 'Özel' }, t);
  assert.equal(view(-1).level, 0);
  assert.equal(view(2).value, 'hud.gh.level2');
  assert.equal(view(9).level, 3);
  assert.equal(view(null).value, 'Özel');
  assert.equal(view(null).level, null);
});
test('known profiles translate while user profiles and long fallback values survive intact', () => {
  const view = valueText => ghelperPresentation({ category: 'mode', modeIndex: 2, valueText }, t);
  assert.equal(view('Silent').value, 'ghelper.perf.2');
  assert.equal(view('Stüdyo').value, 'Stüdyo');
  assert.equal(view('A'.repeat(100)).width, 340);
  assert.equal(ghelperPresentation({ category: 'gpu', gpuIndex: 1, valueText: 'Standart' }, t).value, 'ghelper.gpu.1');
});
