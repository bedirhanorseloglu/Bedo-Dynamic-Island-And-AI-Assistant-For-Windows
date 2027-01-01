'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { execFile } = require('node:child_process');

function focusSpotify(script) {
  return new Promise(resolve => {
    execFile('powershell.exe', [
      '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script,
      '-SourceApp', 'Spotify.exe', '-ProcessHint', 'Spotify', '-FocusOnly',
    ], { windowsHide: true, timeout: 4000 }, (err, stdout) => {
      try { resolve(!err && JSON.parse(stdout.trim().split(/\r?\n/).pop()).ok === true); }
      catch { resolve(false); }
    });
  });
}

function isSpotifyHome(url) {
  return url.hostname === 'open.spotify.com' && url.pathname === '/' && !url.search && !url.hash;
}

async function launchSpotify({ app, shell, resolveScriptPath, env = process.env,
  exists = fs.existsSync, focus = focusSpotify, getUwpStartApps }) {
  const desktop = { launched: 'app', service: 'spotify' };
  try {
    if (app.getApplicationNameForProtocol('spotify:')) {
      await shell.openExternal('spotify:');
      return desktop;
    }
  } catch {}
  const candidates = [
    [env.APPDATA, 'Spotify', 'Spotify.exe'],
    [env.LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'Spotify.exe'],
    [env.LOCALAPPDATA, 'Spotify', 'Spotify.exe'],
    [env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Spotify.lnk'],
    [env.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Spotify.lnk'],
  ];
  for (const parts of candidates) {
    if (!parts[0]) continue;
    const file = path.join(...parts);
    try {
      if (exists(file) && !(await shell.openPath(file))) return desktop;
    } catch {}
  }
  if (await focus(resolveScriptPath('win-focus-media.ps1'))) return desktop;
  const store = (await getUwpStartApps()).find(item =>
    /^SpotifyAB\.SpotifyMusic_[a-z0-9]+![a-z0-9._-]+$/i.test(item.AppID));
  if (store) {
    try {
      await shell.openExternal('shell:AppsFolder\\' + store.AppID);
      return desktop;
    } catch {}
  }
  await shell.openExternal('https://open.spotify.com');
  return { launched: 'web', service: 'spotify' };
}

module.exports = { launchSpotify, isSpotifyHome };
