import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDockAppFromInstalled,
  filterInstalledApps,
  isInstalledAppPinned,
} from '../src/dock/installedAppsCatalog.mjs';

test('filterInstalledApps returns all detected apps without a 24-item cap', () => {
  const apps = Array.from({ length: 125 }, (_, i) => ({
    id: `app-${i + 1}`,
    name: `App ${i + 1}`,
  }));

  const result = filterInstalledApps(apps, '');
  assert.equal(result.length, 125);
  assert.equal(result[124].name, 'App 125');
});

test('filterInstalledApps matches case-insensitively and trims whitespace', () => {
  const apps = [
    { id: '1', name: 'Visual Studio Code' },
    { id: '2', name: 'Spotify' },
    { id: '3', name: 'Discord' },
  ];

  const result = filterInstalledApps(apps, '  code  ');
  assert.equal(result.length, 1);
  assert.equal(result[0].name, 'Visual Studio Code');
});

test('filterInstalledApps handles empty or invalid input safely', () => {
  assert.deepEqual(filterInstalledApps(null, 'test'), []);
  assert.deepEqual(filterInstalledApps([], 'test'), []);
});

test('isInstalledAppPinned detects matches by name, path, or aumid', () => {
  const pinned = [
    { name: 'ChatGPT', path: '', aumid: 'OpenAI.ChatGPT_123' },
    { name: 'Bedo', path: 'C:\\Apps\\Bedo.exe', aumid: '' },
  ];

  assert.equal(isInstalledAppPinned({ name: 'chatgpt' }, pinned), true);
  assert.equal(isInstalledAppPinned({ name: 'Other', path: 'C:\\Apps\\Bedo.exe' }, pinned), true);
  assert.equal(isInstalledAppPinned({ name: 'Other', aumid: 'OpenAI.ChatGPT_123' }, pinned), true);
  assert.equal(isInstalledAppPinned({ name: 'Slack', path: 'C:\\Apps\\Slack.exe' }, pinned), false);
});

test('createDockAppFromInstalled maps installed app fields into dock shortcut', () => {
  const shortcut = createDockAppFromInstalled(
    {
      name: 'Spotify',
      path: 'C:\\Users\\Test\\Spotify.exe',
      aumid: '',
      type: 'local',
      iconDataUrl: 'data:image/png;base64,abc',
    },
    () => 'fixed-id'
  );

  assert.deepEqual(shortcut, {
    id: 'fixed-id',
    name: 'Spotify',
    url: 'C:\\Users\\Test\\Spotify.exe',
    path: 'C:\\Users\\Test\\Spotify.exe',
    aumid: '',
    type: 'local',
    iconUrl: 'data:image/png;base64,abc',
  });
});
