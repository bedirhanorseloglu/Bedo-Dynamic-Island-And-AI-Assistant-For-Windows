'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');

async function firstExisting(files, access) {
  for (const file of files) {
    if (!file) continue;
    try {
      await access(file);
      return file;
    } catch { /* A missing or inaccessible candidate is not installed. */ }
  }
  return '';
}

// Limit concurrency to one outstanding probe per integration.
function createAgentDiscovery({ env = process.env, home = require('node:os').homedir(), access = fs.access } = {}) {
  const local = env.LOCALAPPDATA || '';
  const pending = new Map();
  async function scan(idePath) {
    const dirs = [...new Set((env.PATH || env.Path || '').split(path.delimiter).map(d => d.trim()).filter(Boolean))];
    const find = (known, names) => firstExisting([
      ...known,
      ...dirs.flatMap(dir => names.map(name => path.join(dir, name))),
    ], access);
    const detectedIde = await firstExisting([
      idePath,
      path.join(local, 'Programs', 'Antigravity', 'Antigravity.exe'),
      path.join(local, 'Programs', 'Google', 'Antigravity', 'Antigravity.exe'),
      path.join(env.ProgramFiles || 'C:\\Program Files', 'Antigravity', 'Antigravity.exe'),
    ], access);
    const [codex, agy, claude] = await Promise.all([
      find([
        path.join(env.APPDATA || '', 'npm', 'codex.cmd'),
        path.join(local, 'Programs', 'Codex', 'Codex.exe'),
        path.join(home, '.codex', 'config.toml'),
        path.join(home, '.codex', 'auth.json'),
      ], ['codex.exe', 'codex.cmd', 'codex.ps1']),
      detectedIde || find([path.join(home, '.gemini', 'antigravity')],
        ['agy.exe', 'agy.cmd', 'antigravity.exe', 'antigravity.cmd']),
      find([
        path.join(env.APPDATA || '', 'npm', 'claude.cmd'),
        path.join(home, '.local', 'bin', 'claude.exe'),
        path.join(local, 'Programs', 'claude-code', 'claude.exe'),
        path.join(home, '.claude.json'),
      ], ['claude.exe', 'claude.cmd', 'claude.ps1']),
    ]);
    return { codexInstalled: !!codex, antigravityInstalled: !!agy, claudeInstalled: !!claude, detectedIde };
  }
  return (idePath = '') => {
    if (!pending.has(idePath)) {
      pending.set(idePath, scan(idePath).finally(() => pending.delete(idePath)));
    }
    return pending.get(idePath);
  };
}

module.exports = { createAgentDiscovery };
