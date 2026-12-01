'use strict';

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const VALID_GPU_PREFERENCES = new Set(['integrated', 'discrete', 'default']);
const DEFAULT_GPU_PREFERENCE = 'integrated';
const REG_USER_GPU_PREFS = 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences';

function normalizeGpuPreference(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return VALID_GPU_PREFERENCES.has(normalized) ? normalized : DEFAULT_GPU_PREFERENCE;
}

function normalizeSafeGraphics(value) {
  return value === true;
}

/**
 * Reads persisted GPU startup settings synchronously before `app.whenReady()`
 * so Chromium command-line switches and hardware acceleration flags apply cleanly.
 */
function readEarlyBootGpuSettings({
  appDataDir,
  userDataDir,
  fsMod = fs,
} = {}) {
  const candidates = [];
  if (userDataDir) {
    candidates.push(path.join(userDataDir, 'twocode-settings.json'));
  }
  if (appDataDir) {
    candidates.push(path.join(appDataDir, 'Bedo', 'twocode-settings.json'));
    candidates.push(path.join(appDataDir, 'twocode-island', 'twocode-settings.json'));
  }

  for (const filePath of candidates) {
    try {
      if (filePath && fsMod.existsSync(filePath)) {
        const raw = JSON.parse(fsMod.readFileSync(filePath, 'utf8'));
        return {
          gpuPreference: normalizeGpuPreference(raw?.gpuPreference),
          safeGraphics: normalizeSafeGraphics(raw?.safeGraphics),
        };
      }
    } catch {}
  }

  return {
    gpuPreference: DEFAULT_GPU_PREFERENCE,
    safeGraphics: false,
  };
}

/**
 * Applies Chromium GPU preference & Safe Graphics flags prior to `app.whenReady()`.
 */
function applyBootGpuFlags(app, { gpuPreference = DEFAULT_GPU_PREFERENCE, safeGraphics = false } = {}) {
  const pref = normalizeGpuPreference(gpuPreference);
  const safe = normalizeSafeGraphics(safeGraphics);

  if (safe && typeof app?.disableHardwareAcceleration === 'function') {
    try {
      app.disableHardwareAcceleration();
    } catch {}
    return { appliedPreference: pref, safeGraphics: true, switchAdded: null };
  }

  let switchAdded = null;
  if (pref === 'integrated') {
    switchAdded = 'force_low_power_gpu';
  } else if (pref === 'discrete') {
    switchAdded = 'force_high_performance_gpu';
  }

  if (switchAdded && app?.commandLine?.appendSwitch) {
    try {
      app.commandLine.appendSwitch(switchAdded);
    } catch {}
  }

  return { appliedPreference: pref, safeGraphics: false, switchAdded };
}

/**
 * Maps `gpuPreference` to Windows 11 `HKCU\Software\Microsoft\DirectX\UserGpuPreferences` value:
 * - integrated -> 'GpuPreference=1;' (Power Saving iGPU — prevents DXGI from waking dGPU)
 * - discrete   -> 'GpuPreference=2;' (High Performance dGPU)
 * - default    -> null (remove override; let Windows decide)
 */
function resolveWindowsDirectXGpuValue(gpuPreference) {
  const pref = normalizeGpuPreference(gpuPreference);
  if (pref === 'integrated') return 'GpuPreference=1;';
  if (pref === 'discrete') return 'GpuPreference=2;';
  return null;
}

/**
 * Asynchronously syncs Windows per-executable DirectX GPU preference in HKCU (no elevation needed).
 */
function syncWindowsUserGpuPreference({
  execPath = process.execPath,
  gpuPreference = DEFAULT_GPU_PREFERENCE,
  platform = process.platform,
  execFileFn = execFile,
} = {}) {
  return new Promise((resolve) => {
    if (platform !== 'win32' || !execPath) {
      resolve(false);
      return;
    }

    const regValue = resolveWindowsDirectXGpuValue(gpuPreference);
    const args = regValue
      ? ['add', REG_USER_GPU_PREFS, '/v', execPath, '/t', 'REG_SZ', '/d', regValue, '/f']
      : ['delete', REG_USER_GPU_PREFS, '/v', execPath, '/f'];

    try {
      execFileFn('reg.exe', args, { windowsHide: true, timeout: 4000 }, (err) => {
        resolve(!err || !regValue);
      });
    } catch {
      resolve(false);
    }
  });
}

module.exports = {
  DEFAULT_GPU_PREFERENCE,
  REG_USER_GPU_PREFS,
  normalizeGpuPreference,
  normalizeSafeGraphics,
  readEarlyBootGpuSettings,
  applyBootGpuFlags,
  resolveWindowsDirectXGpuValue,
  syncWindowsUserGpuPreference,
};
