import test from 'node:test';
import assert from 'node:assert/strict';
import { trayMenuTemplate } from '../electron/tray-menu.cjs';

test('tray labels describe collapse and show only active shortcuts', () => {
  const calls = [];
  const actions = {
    collapse: () => calls.push('collapse'),
    settings: tab => calls.push(tab),
    startup: value => calls.push(value),
  };
  const menu = trayMenuTemplate({ language: 'Türkçe', shortcuts: true }, actions);
  assert.equal(menu.find(i => i.label === 'Adayı aç').accelerator, 'CommandOrControl+Alt+T');
  const collapse = menu.find(i => i.label === 'Adayı küçült');
  assert.equal(collapse.accelerator, undefined);
  collapse.click();
  menu.find(i => i.label === 'Bağlantılar').click();
  menu.find(i => i.id === 'start-with-windows').click({ checked: false });
  assert.deepEqual(calls, ['collapse', 'connections', false]);
  const en = trayMenuTemplate({ language: 'English', shortcuts: false }, actions);
  assert.ok(en.every(i => !i.accelerator && !i.label?.includes('\t')));
});

test('graphics submenu keeps safe mode independent and skips redundant restarts', () => {
  const calls = [];
  const menu = trayMenuTemplate({ language: 'English', gpu: 'integrated', safe: true },
    { graphics: patch => calls.push(patch) });
  const items = menu.find(i => i.submenu).submenu;
  const current = items.filter(i => i.type === 'radio' && i.checked);
  assert.equal(current.length, 1);
  assert.equal(current[0].label, 'Integrated GPU');
  current[0].click();
  items.find(i => i.label === 'Discrete GPU').click();
  const safe = items.find(i => i.type === 'checkbox');
  assert.equal(safe.checked, true);
  safe.click({ checked: false });
  assert.deepEqual(calls, [{ gpuPreference: 'discrete' }, { safeGraphics: false }]);
});
