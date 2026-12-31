import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generalMatcher, generalShortcuts } from '../src/settings/generalShortcuts.mjs';

test('General lists the registered Island keyboard shortcuts in both languages', () => {
  const main = readFileSync(new URL('../electron/main.cjs', import.meta.url), 'utf8');
  const registered = [...main.matchAll(/'CommandOrControl\+Alt\+((?:Shift\+)?(?:Space|[TH1-6]))'/g)]
    .map(([, keys]) => 'Ctrl+Alt+' + keys);
  for (const lang of ['tr', 'en']) {
    const rows = generalShortcuts(lang);
    assert.equal(new Set(rows.map(row => row.label)).size, 9);
    assert.deepEqual(rows.map(row => row.keys.join('+')), registered);
  }
});

test('changing language preserves bindings and uses English as fallback', () => {
  assert.equal(generalShortcuts('tr')[2].label, 'Bedo ile konuş');
  assert.equal(generalShortcuts('en')[2].label, 'Talk to Bedo');
  assert.deepEqual(generalShortcuts(), generalShortcuts('en'));
});


test('search handles Turkish characters, spaces and key combinations', () => {
  assert.ok(generalMatcher('KISAYOL')('Klavye kısayolları'));
  assert.ok(generalMatcher(' acik ')('Açık'));
  assert.ok(generalMatcher('Ctrl + ALT + Space')('Ctrl', 'Alt', 'Space'));
  assert.ok(!generalMatcher('ctrl + h')('Ctrl', 'Alt', 'Space'));
  assert.ok(!generalMatcher('ctrl + t')('Keyboard shortcuts', 'Ctrl', 'Alt', 'Space'));
  assert.ok(!generalMatcher('Ctrl + T')('Sound effects', undefined));
  assert.ok(generalMatcher('')('General'));
});
