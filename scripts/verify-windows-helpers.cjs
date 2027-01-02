const fs = require('node:fs');
const path = require('node:path');
const { UNIFIED_EXE_NAME, WATCHER_EXE_NAME, WATCHER_SCRIPT_NAME } =
  require('../electron/system-watcher-launcher.cjs');

// Keep this independent of staging so a missing source file cannot silently
// disappear from both the package and its validation.
const windowsAssets = [
  'album-meter.exe',
  UNIFIED_EXE_NAME, WATCHER_EXE_NAME, WATCHER_SCRIPT_NAME,
  'win-osd-suppressor.exe', 'win-osd-suppressor-worker.ps1',
  'peek-watcher.exe', 'peek-selection-watcher.ps1',
  'win-radio.ps1', 'win-bluetooth.ps1', 'open-taskmgr-perf.ps1',
  'win-media.ps1', 'win-focus-media.ps1', 'win-focus-tab-policy.psm1',
  'win-activate-notification.ps1', 'win-invoke-action-center.ps1', 'win-focus-agent.ps1',
  'install-bridge-task.ps1', 'ghelper-bridge-host.ps1', 'ghelper-notification-bridge.psm1',
  'resolve-app-logo.ps1', 'tray-icon.ico', 'tray-icon.png', 'tray-icon@2x.png',
];

function verifyFiles(dir, names) {
  const missing = names.filter(name => {
    const stat = fs.statSync(path.join(dir, name), { throwIfNoEntry: false });
    return !stat?.isFile() || !stat.size;
  });
  if (missing.length) throw new Error(`Missing or empty files in ${dir}: ${missing.join(', ')}`);
}

module.exports = function verifyWindowsHelpers({ appOutDir, electronPlatformName, packager }) {
  if (electronPlatformName !== 'win32') return;
  const resources = path.join(appOutDir, 'resources');
  // Native processes cannot use Electron's virtual ASAR paths.
  verifyFiles(path.join(resources, 'app.asar.unpacked', 'electron'), windowsAssets);
  verifyFiles(path.join(resources, 'bedo-runtime'), [
    'bedo_bridge.pyc', 'bridge_ui.pyc', 'main.pyc', 'operator/runner.pyc',
    'core/prompt.txt', 'requirements.txt',
  ]);
  // Authenticode changes unpacked executables after this hook.
  if (packager) require('./store-release.cjs').verifyStage(resources, packager.appInfo.version);
};
module.exports.windowsAssets = windowsAssets;
