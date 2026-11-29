const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const RUN_REG_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const STARTUP_APPROVED_FOLDER_KEY =
  'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\StartupFolder';
const STARTUP_APPROVED_RUN_KEY =
  'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run';
const STARTUP_SHORTCUT_NAME = 'Bedo.lnk';
const STARTUP_APPROVED_ENABLED_HEX = '020000000000000000000000';

const LEGACY_STARTUP_NAMES = new Set([
  'nl.twocode.assistent',
  'electron.app.twocode',
  'twocode',
  'electron.app.bedo',
  'com.bedo.assistant',
  'bedo',
]);

function defaultExecReg(args) {
  return execFileSync('reg.exe', args, {
    windowsHide: true,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

function getWindowsStartupFolderPath(env = process.env) {
  const appData = env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
}

function getStartupShortcutPath(env = process.env) {
  return path.join(getWindowsStartupFolderPath(env), STARTUP_SHORTCUT_NAME);
}

function findInstalledPackagedBedoExe({ env = process.env, fileExists = fs.existsSync } = {}) {
  const localAppData = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const programFiles = env.ProgramFiles || 'C:\\Program Files';
  const candidates = [
    path.join(localAppData, 'Programs', 'Bedo', 'Bedo.exe'),
    path.join(localAppData, 'Programs', 'bedo', 'Bedo.exe'),
    path.join(programFiles, 'Bedo', 'Bedo.exe'),
  ];
  return candidates.find((p) => p && fileExists(p)) || '';
}

function resolveStartupTarget({
  isPackaged = false,
  execPath = process.execPath,
  appPath = '',
  env = process.env,
  fileExists = fs.existsSync,
} = {}) {
  if (isPackaged) {
    return {
      mode: 'packaged',
      target: execPath,
      args: '',
      cwd: path.dirname(execPath),
      icon: execPath,
      iconIndex: 0,
      description: 'Bedo — Dynamic Island & AI Assistant',
      appUserModelId: 'com.bedo.assistant',
    };
  }

  // If a packaged Bedo.exe is installed on this machine, prefer it as the single canonical startup target
  // so running dev workspace never creates a duplicate or overrides packaged Bedo.
  const installedExe = findInstalledPackagedBedoExe({ env, fileExists });
  if (installedExe) {
    return {
      mode: 'packaged-installed',
      target: installedExe,
      args: '',
      cwd: path.dirname(installedExe),
      icon: installedExe,
      iconIndex: 0,
      description: 'Bedo — Dynamic Island & AI Assistant',
      appUserModelId: 'com.bedo.assistant',
    };
  }

  const resolvedAppPath = appPath || process.cwd();
  const iconCandidate = path.join(resolvedAppPath, 'build', 'icon.ico');
  const bedoDevExeCandidate = path.join(resolvedAppPath, 'node_modules', 'electron', 'dist', 'Bedo.exe');
  const electronExeCandidate = path.join(resolvedAppPath, 'node_modules', 'electron', 'dist', 'electron.exe');
  const targetExe = fileExists(bedoDevExeCandidate)
    ? bedoDevExeCandidate
    : execPath && /(?:electron|bedo)\.exe$/i.test(execPath) && fileExists(execPath)
      ? execPath
      : fileExists(electronExeCandidate)
        ? electronExeCandidate
        : execPath;

  return {
    mode: 'workspace',
    target: targetExe,
    args: `"${resolvedAppPath}"`,
    cwd: resolvedAppPath,
    icon: fileExists(iconCandidate) ? iconCandidate : targetExe,
    iconIndex: 0,
    description: 'Bedo — Dynamic Island & AI Assistant',
    appUserModelId: 'com.bedo.assistant',
  };
}

function extractExecutableFromCommand(commandLine) {
  const raw = String(commandLine || '').trim();
  if (!raw) return '';
  if (raw.startsWith('"')) {
    const endQuote = raw.indexOf('"', 1);
    if (endQuote > 1) return raw.slice(1, endQuote);
  }
  const exeMatch = raw.match(/^([^"]+?\.exe)(?:\s|$)/i);
  return exeMatch ? exeMatch[1].trim() : raw.split(/\s+/)[0] || '';
}

function parseRegQueryRunOutput(stdout) {
  const entries = [];
  if (!stdout) return entries;
  const lines = String(stdout).split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^\s{2,}(.+?)\s{2,}REG_(?:EXPAND_)?SZ\s{2,}(.+)$/);
    if (match) {
      entries.push({
        name: match[1].trim(),
        command: match[2].trim(),
      });
    }
  }
  return entries;
}

function computeStaleRunValueNames(
  entries,
  { appPath = '', removeAllBedoRunKeys = true, isPackaged = false, execPath = '', fileExists = fs.existsSync } = {}
) {
  const toRemove = [];
  const normExec = execPath ? path.normalize(execPath).toLowerCase() : '';
  const normAppPath = appPath ? path.normalize(appPath).toLowerCase() : '';

  for (const entry of entries || []) {
    const nameLower = String(entry.name || '').toLowerCase();
    const cmdLower = String(entry.command || '').toLowerCase();
    const targetExe = extractExecutableFromCommand(entry.command);
    const normTargetExe = targetExe ? path.normalize(targetExe).toLowerCase() : '';

    const isDevElectronEntry =
      nameLower === 'electron.app.electron' &&
      (cmdLower.includes('node_modules\\electron\\dist\\electron.exe') ||
        (normAppPath && cmdLower.includes(normAppPath)));

    if (isDevElectronEntry) {
      toRemove.push(entry.name);
      continue;
    }

    if (LEGACY_STARTUP_NAMES.has(nameLower)) {
      if (removeAllBedoRunKeys) {
        toRemove.push(entry.name);
        continue;
      }
      if (!targetExe || !fileExists(targetExe)) {
        toRemove.push(entry.name);
        continue;
      }
      if (isPackaged && normExec && normTargetExe !== normExec) {
        toRemove.push(entry.name);
      }
    }
  }

  return toRemove;
}

function cleanupStaleWindowsRunEntries({
  isPackaged = false,
  execPath = process.execPath,
  appPath = '',
  removeAllBedoRunKeys = true,
  execReg = defaultExecReg,
  fileExists = fs.existsSync,
} = {}) {
  if (process.platform !== 'win32') return [];
  let stdout = '';
  try {
    stdout = execReg(['query', RUN_REG_KEY]);
  } catch {
    return [];
  }
  const entries = parseRegQueryRunOutput(stdout);
  const staleNames = computeStaleRunValueNames(entries, {
    isPackaged,
    execPath,
    appPath,
    removeAllBedoRunKeys,
    fileExists,
  });
  const removed = [];
  for (const valueName of staleNames) {
    try {
      execReg(['delete', RUN_REG_KEY, '/v', valueName, '/f']);
      removed.push(valueName);
    } catch {}
    try {
      execReg(['delete', STARTUP_APPROVED_RUN_KEY, '/v', valueName, '/f']);
    } catch {}
  }
  return removed;
}

function writeShortcutWithPowerShell(shortcutPath, spec) {
  const ps = `
$ErrorActionPreference = 'Stop'
$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($env:BEDO_SC_PATH)
$sc.TargetPath = $env:BEDO_SC_TARGET
$sc.Arguments = $env:BEDO_SC_ARGS
$sc.WorkingDirectory = $env:BEDO_SC_CWD
$sc.Description = $env:BEDO_SC_DESC
if ($env:BEDO_SC_ICON) { $sc.IconLocation = "$($env:BEDO_SC_ICON),0" }
$sc.Save()
`;
  execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps],
    {
      windowsHide: true,
      stdio: 'ignore',
      env: {
        ...process.env,
        BEDO_SC_PATH: shortcutPath,
        BEDO_SC_TARGET: spec.target || '',
        BEDO_SC_ARGS: spec.args || '',
        BEDO_SC_CWD: spec.cwd || '',
        BEDO_SC_DESC: spec.description || 'Bedo',
        BEDO_SC_ICON: spec.icon || '',
      },
    }
  );
  return true;
}

function writeStartupShortcut(shortcutPath, spec, { shell } = {}) {
  fs.mkdirSync(path.dirname(shortcutPath), { recursive: true });
  if (shell && typeof shell.writeShortcutLink === 'function') {
    const mode = fs.existsSync(shortcutPath) ? 'replace' : 'create';
    const ok = shell.writeShortcutLink(shortcutPath, mode, {
      target: spec.target,
      args: spec.args || '',
      cwd: spec.cwd,
      description: spec.description,
      icon: spec.icon,
      iconIndex: spec.iconIndex ?? 0,
      appUserModelId: spec.appUserModelId || 'com.bedo.assistant',
    });
    if (ok) return true;
  }
  return writeShortcutWithPowerShell(shortcutPath, spec);
}

function ensureStartupApprovedState({ forceEnable = false, execReg = defaultExecReg } = {}) {
  try {
    let existing = '';
    try {
      existing = execReg(['query', STARTUP_APPROVED_FOLDER_KEY, '/v', STARTUP_SHORTCUT_NAME]);
    } catch {
      existing = '';
    }
    const isDisabledInTaskManager = /REG_BINARY\s+0[37]/i.test(existing);
    if (!forceEnable && isDisabledInTaskManager) {
      return false;
    }
    if (forceEnable || !existing) {
      execReg([
        'add',
        STARTUP_APPROVED_FOLDER_KEY,
        '/v',
        STARTUP_SHORTCUT_NAME,
        '/t',
        'REG_BINARY',
        '/d',
        STARTUP_APPROVED_ENABLED_HEX,
        '/f',
      ]);
    }
    return true;
  } catch {
    return false;
  }
}

function removeStartupShortcut(shortcutPath, { execReg = defaultExecReg } = {}) {
  try {
    if (fs.existsSync(shortcutPath)) {
      fs.unlinkSync(shortcutPath);
    }
  } catch {}
  // Also clean up any legacy TwoCode.lnk if present
  try {
    const legacyShortcut = path.join(path.dirname(shortcutPath), 'TwoCode.lnk');
    if (fs.existsSync(legacyShortcut)) {
      fs.unlinkSync(legacyShortcut);
    }
  } catch {}
  try {
    execReg(['delete', STARTUP_APPROVED_FOLDER_KEY, '/v', STARTUP_SHORTCUT_NAME, '/f']);
  } catch {}
}

// Electron reports `app.isPackaged === true` whenever the exe is not named `electron.exe`.
// The dev runtime is renamed to `Bedo.exe` (scripts/brand-dev-electron.cjs), which fools that check
// and produced an argument-less startup shortcut that opened Electron's default welcome window.
function isTrulyPackaged(app, appPath = '', execPath = process.execPath) {
  if (!app?.isPackaged) return false;
  const normApp = String(appPath || '').toLowerCase();
  const normExec = String(execPath || '').toLowerCase();
  if (/node_modules[\\/]electron[\\/]dist[\\/]/.test(normExec)) return false;
  if (normApp && !/app\.asar/.test(normApp)) return false;
  return true;
}

function syncWindowsStartup({
  app,
  shell,
  enabled,
  explicitToggle = false,
  platform = process.platform,
  env = process.env,
  cleanupFn = cleanupStaleWindowsRunEntries,
  writeShortcutFn = writeStartupShortcut,
  removeShortcutFn = removeStartupShortcut,
  approveFn = ensureStartupApprovedState,
  fileExists = fs.existsSync,
} = {}) {
  try {
    const appPath = typeof app?.getAppPath === 'function' ? app.getAppPath() : process.cwd();
    const isPackaged = isTrulyPackaged(app, appPath);
    const shouldEnable = Boolean(enabled);

    if (platform === 'win32') {
      // Remove all duplicate/legacy HKCU\...\Run entries so Startup Folder `Bedo.lnk` is the single canonical entry
      cleanupFn({
        isPackaged,
        execPath: process.execPath,
        appPath,
        removeAllBedoRunKeys: true,
        fileExists,
      });

      const shortcutPath = getStartupShortcutPath(env);
      if (!shouldEnable) {
        removeShortcutFn(shortcutPath);
        return true;
      }

      const spec = resolveStartupTarget({
        isPackaged,
        execPath: process.execPath,
        appPath,
        env,
        fileExists,
      });
      if (!spec.target || !fileExists(spec.target)) {
        return false;
      }

      writeShortcutFn(shortcutPath, spec, { shell });
      approveFn({ forceEnable: Boolean(explicitToggle) });
      return true;
    }

    if (!app || !isPackaged) return false;
    app.setLoginItemSettings({ openAtLogin: shouldEnable, enabled: shouldEnable });
    return true;
  } catch (error) {
    console.warn('Could not update Windows startup setting:', error?.message || error);
    return false;
  }
}

module.exports = {
  RUN_REG_KEY,
  STARTUP_APPROVED_FOLDER_KEY,
  STARTUP_SHORTCUT_NAME,
  getWindowsStartupFolderPath,
  getStartupShortcutPath,
  findInstalledPackagedBedoExe,
  resolveStartupTarget,
  extractExecutableFromCommand,
  parseRegQueryRunOutput,
  computeStaleRunValueNames,
  cleanupStaleWindowsRunEntries,
  syncWindowsStartup,
  isTrulyPackaged,
};
