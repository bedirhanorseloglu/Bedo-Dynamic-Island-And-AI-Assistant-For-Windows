'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const SELF_COPY_TTL_MS = 2500;
const DEDUP_TTL_MS = 1200;
const WATCHER_EXE_NAME = 'peek-watcher.exe';
const WATCHER_SCRIPT_NAME = 'peek-selection-watcher.ps1';

function normalizePeekText(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/\r\n?/g, '\n').trim();
}

function isCandidatePeekText(text) {
  const norm = normalizePeekText(text);
  if (!norm) return false;

  const isHttpUrl = /^https?:\/\/\S+$/i.test(norm);
  if (isHttpUrl) {
    if (norm.length > 1024) return false;
  } else if (norm.length > 300) {
    return false;
  }

  const lines = norm.split('\n');
  let nonEmptyCount = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim().length > 0) {
      nonEmptyCount++;
      if (nonEmptyCount > 3) return false;
    }
  }
  return nonEmptyCount > 0;
}

function resolvePeekScriptPath(filename = WATCHER_SCRIPT_NAME, baseDir = __dirname) {
  const dir = String(baseDir || __dirname);
  const unpackedDir = dir.replace(/app\.asar([\\/]|$)/i, 'app.asar.unpacked$1');
  const unpackedPath = path.join(unpackedDir, filename);
  const regularPath = path.join(dir, filename);
  if (unpackedPath !== regularPath) {
    if (fs.existsSync(unpackedPath) || !fs.existsSync(regularPath)) {
      return unpackedPath;
    }
  }
  return regularPath;
}

function createPeekWatcher(options = {}) {
  const {
    electronPid = process.pid,
    scriptPath: explicitScriptPath = '',
    resolveScriptPath: resolveScriptPathFn = null,
    spawnImpl = null,
    onTrigger = null,
    onError = null,
    nowFn = () => Date.now(),
    enabled: initialEnabled = true,
    blocked: initialBlocked = false,
    selfCopyTtlMs = SELF_COPY_TTL_MS,
    dedupTtlMs = DEDUP_TTL_MS,
    platform = process.platform,
  } = options;

  const spawner = typeof spawnImpl === 'function' ? spawnImpl : spawn;
  const hasCustomSpawner = typeof spawnImpl === 'function';

  let enabled = Boolean(initialEnabled);
  let blocked = Boolean(initialBlocked);
  let proc = null;
  let stdoutBuffer = '';
  let lastSelfCopy = null;
  let lastTrigger = null;

  function isActive() {
    return enabled && !blocked;
  }

  function isRunning() {
    return Boolean(proc && !proc.killed && (proc.exitCode === null || proc.exitCode === undefined));
  }

  function getResolvedScriptPath() {
    if (typeof explicitScriptPath === 'string' && explicitScriptPath.trim()) {
      return explicitScriptPath.trim();
    }
    if (typeof resolveScriptPathFn === 'function') {
      return resolveScriptPathFn(WATCHER_SCRIPT_NAME);
    }
    return resolvePeekScriptPath(WATCHER_SCRIPT_NAME);
  }

  function markSelfCopy(text) {
    const normalizedText = normalizePeekText(text);
    if (normalizedText.length > 1024 || !isCandidatePeekText(normalizedText)) {
      lastSelfCopy = null;
      return;
    }
    lastSelfCopy = {
      normalizedText: Buffer.from(normalizedText, 'utf16le').toString('utf16le'),
      expiresAt: nowFn() + selfCopyTtlMs,
    };
  }

  function handleWatcherLine(line) {
    if (!isActive()) return null;
    if (typeof line !== 'string') return null;
    const trimmed = line.trim();
    if (!trimmed || trimmed[0] !== '{') return null;

    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return null;
    }

    if (!parsed || parsed.event !== 'peek-text') return null;
    const source = parsed.source === 'selection'
      ? 'selection'
      : parsed.source === 'clipboard'
        ? 'clipboard'
        : null;
    if (!source) return null;

    const normalizedText = normalizePeekText(parsed.text);
    if (!isCandidatePeekText(normalizedText)) return null;

    const now = nowFn();

    if (lastSelfCopy) {
      if (now >= lastSelfCopy.expiresAt) {
        lastSelfCopy = null;
      } else if (source === 'clipboard' && lastSelfCopy.normalizedText === normalizedText) {
        return null;
      }
    }

    if (lastTrigger) {
      if (now >= lastTrigger.expiresAt) {
        lastTrigger = null;
      } else if (lastTrigger.normalizedText === normalizedText) {
        const allowUpgradeToClipboard = source === 'clipboard' && lastTrigger.source === 'selection';
        if (!allowUpgradeToClipboard) {
          return null;
        }
      }
    }

    lastTrigger = {
      normalizedText,
      source,
      expiresAt: now + dedupTtlMs,
    };

    const rawTs = Number(parsed.ts);
    const payload = {
      text: normalizedText,
      source,
      timestamp: Number.isFinite(rawTs) && rawTs > 0 ? rawTs : now,
    };

    if (typeof onTrigger === 'function') {
      try {
        onTrigger(payload);
      } catch (err) {
        if (typeof onError === 'function') onError(err);
      }
    }

    return payload;
  }

  function start() {
    if (!isActive()) return false;
    if (!hasCustomSpawner && platform !== 'win32') return false;
    if (isRunning()) return true;

    const targetScript = getResolvedScriptPath();
    if (!targetScript) return false;

    const useNativeExe = !hasCustomSpawner && !explicitScriptPath && /\.exe$/i.test(targetScript);
    const exePath = useNativeExe ? targetScript : null;
    const resolvedExe = !hasCustomSpawner && !explicitScriptPath && !exePath
      ? resolvePeekScriptPath(WATCHER_EXE_NAME)
      : exePath;
    const launchNative = Boolean(resolvedExe && /\.exe$/i.test(resolvedExe) && fs.existsSync(resolvedExe));

    try {
      const child = launchNative
        ? spawner(
          resolvedExe,
          ['-ElectronPid', String(electronPid || 0)],
          { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }
        )
        : spawner(
          'powershell.exe',
          [
            '-WindowStyle', 'Hidden',
            '-NoProfile',
            '-STA',
            '-ExecutionPolicy', 'Bypass',
            '-File', targetScript,
            '-ElectronPid', String(electronPid || 0),
          ],
          { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }
        );

      proc = child;
      stdoutBuffer = '';

      if (child && child.stdin && typeof child.stdin.on === 'function') {
        child.stdin.on('error', () => {});
      }

      if (child && child.stdout && typeof child.stdout.on === 'function') {
        child.stdout.on('error', () => {});
        child.stdout.setEncoding?.('utf8');
        child.stdout.on('data', (chunk) => {
          stdoutBuffer += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk || '');
          const lines = stdoutBuffer.split(/\r?\n/);
          stdoutBuffer = lines.pop() || '';
          for (let i = 0; i < lines.length; i++) {
            handleWatcherLine(lines[i]);
          }
        });
      }

      if (child && typeof child.on === 'function') {
        child.on('error', (err) => {
          if (proc === child) proc = null;
          if (typeof onError === 'function') onError(err);
        });
        child.on('exit', () => {
          if (proc === child) proc = null;
        });
      }

      return true;
    } catch (err) {
      proc = null;
      if (typeof onError === 'function') onError(err);
      return false;
    }
  }

  function stop() {
    stdoutBuffer = '';
    const current = proc;
    proc = null;
    if (!current) return false;
    try {
      if (current.stdin && typeof current.stdin.end === 'function') {
        current.stdin.end();
      }
    } catch {}
    try {
      if (typeof current.kill === 'function') {
        current.kill();
      }
    } catch {}
    return true;
  }

  function syncActiveState(nextState = {}) {
    if (nextState && nextState.enabled !== undefined) {
      enabled = Boolean(nextState.enabled);
    }
    if (nextState && nextState.blocked !== undefined) {
      blocked = Boolean(nextState.blocked);
    }
    if (nextState && typeof nextState.sendExternalCommand === 'function') {
      stop();
      const active = isActive();
      try {
        nextState.sendExternalCommand(active ? 'peek-start' : 'peek-stop');
      } catch {}
      return active;
    }
    if (isActive()) {
      return start();
    }
    stop();
    return false;
  }

  return {
    start,
    stop,
    syncActiveState,
    markSelfCopy,
    handleWatcherLine,
    isRunning,
  };
}

module.exports = {
  SELF_COPY_TTL_MS,
  DEDUP_TTL_MS,
  normalizePeekText,
  isCandidatePeekText,
  resolvePeekScriptPath,
  createPeekWatcher,
};
