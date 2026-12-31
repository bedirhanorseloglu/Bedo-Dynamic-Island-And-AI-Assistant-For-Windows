import assert from 'node:assert/strict';
import test from 'node:test';
import { canPin, moveShortcut, shortcutTarget } from '../src/dock/shortcutEditor.mjs';
import { MAX_DOCK_SHORTCUTS } from '../src/dock/dockShortcutsPolicy.mjs';

test('normalize manual shortcuts without treating web downloads as local programs', () => {
  assert.equal(shortcutTarget(' GitHub ', 'github.com').type, 'github');
  assert.equal(shortcutTarget('Site', 'https://example.org/a.exe').path, '');
  assert.equal(shortcutTarget('App', 'C:\\Test\\app.exe').type, 'native-app');
  assert.equal(shortcutTarget('', 'example.org'), null);
  assert.equal(shortcutTarget('App', 'not a URL'), null);
});

test('prevent duplicate targets and respect dock capacity', () => {
  assert.equal(canPin([{ url: 'https://GITHUB.com/' }], shortcutTarget('Git', 'github.com')), false);
  assert.equal(canPin([{ path: 'C:\\Apps\\app.exe' }], shortcutTarget('New', 'c:/apps/App.exe')), false);
  assert.equal(canPin(Array(MAX_DOCK_SHORTCUTS).fill({}), shortcutTarget('Git', 'github.com')), false);
  assert.equal(canPin([], null), false);
});

test('move within the list without mutating the saved order', () => {
  const apps = ['one', 'two'];
  assert.deepEqual(moveShortcut(apps, 0, 1), ['two', 'one']);
  assert.equal(moveShortcut(apps, 0, -1), apps);
  assert.deepEqual(apps, ['one', 'two']);
});
