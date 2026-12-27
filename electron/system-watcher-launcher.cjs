'use strict';

const fs = require('fs');
const path = require('path');

const WATCHER_EXE_NAME = 'win-system-watcher.exe';
const WATCHER_SCRIPT_NAME = 'win-system-watcher.ps1';

function defaultResolveScriptPath(filename, baseDir = __dirname) {
  const dir = String(baseDir || __dirname);
  const unpackedDir = dir.replace(/app\.asar([\\/]|$)/i, 'app.asar.unpacked$1');
  const unpacked = path.join(unpackedDir, filename);
  const regular = path.join(dir, filename);
  if (unpacked !== regular) {
    if (fs.existsSync(unpacked) || !fs.existsSync(regular)) {
      return unpacked;
    }
  }
  return regular;
}

/**
 * Resolves the launch command & args for Bedo's system watcher.
 * Prefers the compiled native C# binary (`win-system-watcher.exe`, ~5-12 MB RAM)
 * on Windows and falls back cleanly to PowerShell (`win-system-watcher.ps1`).
 */
function resolveSystemWatcherCommand({
  resolveScriptPath = defaultResolveScriptPath,
  electronPid = process.pid,
  overlayHwnd = '0',
  fsMod = fs,
  platform = process.platform,
  preferPowerShell = false,
} = {}) {
  const pidArg = String(electronPid || 0);
  const hwndArg = String(overlayHwnd || '0');

  if (!preferPowerShell && platform === 'win32') {
    const exePath = resolveScriptPath(WATCHER_EXE_NAME);
    if (exePath && /\.exe$/i.test(exePath)) {
      let exeExists = false;
      try {
        exeExists = Boolean(fsMod.existsSync(exePath));
      } catch {
        exeExists = false;
      }
      if (exeExists) {
        return {
          mode: 'native',
          command: exePath,
          args: ['-ElectronPid', pidArg, '-OverlayHwnd', hwndArg],
          executablePath: exePath,
        };
      }
    }
  }

  const scriptPath = resolveScriptPath(WATCHER_SCRIPT_NAME);
  return {
    mode: 'powershell',
    command: 'powershell.exe',
    args: [
      '-WindowStyle', 'Hidden',
      '-NoProfile',
      '-STA',
      '-ExecutionPolicy', 'Bypass',
      '-File', scriptPath,
      '-ElectronPid', pidArg,
      '-OverlayHwnd', hwndArg,
    ],
    executablePath: scriptPath,
  };
}

module.exports = {
  WATCHER_EXE_NAME,
  WATCHER_SCRIPT_NAME,
  resolveSystemWatcherCommand,
};
