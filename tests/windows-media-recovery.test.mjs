import test from 'node:test';
import assert from 'node:assert/strict';
import { createMediaScheduler } from '../electron/media-recovery.cjs';
import { launchSpotify, isSpotifyHome } from '../electron/spotify-launcher.cjs';

function fixture(overrides = {}) {
  const opened = [];
  const launch = () => launchSpotify({
    env: {}, app: { getApplicationNameForProtocol: () => '' },
    shell: { openExternal: async url => opened.push(url) },
    focus: async () => false, resolveScriptPath: name => name,
    getUwpStartApps: async () => [], ...overrides,
  });
  return { opened, launch };
}

test('route Spotify home shortcuts to desktop without losing deep links', () => {
  for (const suffix of ['/track/123', '/playlist/abc', '/?q=test', '/#saved']) {
    assert.equal(isSpotifyHome(new URL('https://open.spotify.com' + suffix)), false);
  }
  assert.equal(isSpotifyHome(new URL('https://open.spotify.com')), true);
  assert.equal(isSpotifyHome(new URL('https://open.spotify.com.example.org')), false);
});

test('registered Spotify, running window and Store work without classic install', async () => {
  const protocol = fixture({ app: { getApplicationNameForProtocol: () => 'Spotify' } });
  await protocol.launch();
  assert.deepEqual(protocol.opened, ['spotify:']);
  const running = fixture({ focus: async name => name === 'win-focus-media.ps1' });
  assert.equal((await running.launch()).launched, 'app');
  assert.deepEqual(running.opened, []);
  const AppID = 'SpotifyAB.SpotifyMusic_abc123!Spotify';
  const store = fixture({ getUwpStartApps: async () => [{ AppID }] });
  await store.launch();
  assert.deepEqual(store.opened, ['shell:AppsFolder\\' + AppID]);
  const missing = fixture();
  await missing.launch();
  assert.deepEqual(missing.opened, ['https://open.spotify.com']);
});

function scheduler(poll) {
  let active;
  const timers = {
    setTimeout(fn, ms) { return active = { fn, ms }; },
    clearTimeout(timer) { if (timer === active) active = null; },
  };
  const api = createMediaScheduler({ interval: () => 60000, paused: () => false, timers, poll });
  api.schedule(100);
  return { ...api, current: () => active };
}

test('media change during an idle read retains its urgent timer and stop stays stopped', async () => {
  const s = scheduler(() => s.schedule(35));
  await s.current().fn();
  assert.equal(s.current().ms, 35);
  const stopped = scheduler(() => stopped.stop());
  await stopped.current().fn();
  assert.equal(stopped.current(), null);
});

test('failed watcher retries with bounded backoff, then returns to quiet cadence', async () => {
  const s = scheduler(() => {});
  for (const delay of [1500, 3000, 6000, 12000, 15000, 15000]) {
    s.failed();
    await s.current().fn();
    assert.equal(s.current().ms, delay);
  }
  s.healthy();
  await s.current().fn();
  assert.equal(s.current().ms, 60000);
});
