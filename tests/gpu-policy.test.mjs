import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const {
  DEFAULT_GPU_PREFERENCE,
  REG_USER_GPU_PREFS,
  normalizeGpuPreference,
  normalizeSafeGraphics,
  readEarlyBootGpuSettings,
  applyBootGpuFlags,
  resolveWindowsDirectXGpuValue,
  syncWindowsUserGpuPreference,
} = require('../electron/gpu-policy.cjs');

const { PS_PERF_LOOP } = require('../electron/perf-monitor.cjs');

test('gpu-policy defaults to integrated iGPU and normalizes preferences safely', () => {
  assert.equal(DEFAULT_GPU_PREFERENCE, 'integrated');
  assert.equal(normalizeGpuPreference(undefined), 'integrated');
  assert.equal(normalizeGpuPreference('invalid'), 'integrated');
  assert.equal(normalizeGpuPreference('discrete'), 'discrete');
  assert.equal(normalizeGpuPreference('DEFAULT'), 'default');
  assert.equal(normalizeSafeGraphics(undefined), false);
  assert.equal(normalizeSafeGraphics(true), true);
  assert.equal(normalizeSafeGraphics('true'), false);
});

test('readEarlyBootGpuSettings reads persisted GPU and safeGraphics flags before app.whenReady()', () => {
  const files = new Map([
    [
      path.join('C:\\MockUser', 'twocode-settings.json'),
      JSON.stringify({ gpuPreference: 'discrete', safeGraphics: true }),
    ],
  ]);
  const mockFs = {
    existsSync: (p) => files.has(p),
    readFileSync: (p) => files.get(p),
  };

  assert.deepEqual(
    readEarlyBootGpuSettings({ userDataDir: 'C:\\MockUser', fsMod: mockFs }),
    { gpuPreference: 'discrete', safeGraphics: true }
  );

  assert.deepEqual(
    readEarlyBootGpuSettings({ userDataDir: 'C:\\Missing', fsMod: mockFs }),
    { gpuPreference: 'integrated', safeGraphics: false }
  );
});

test('applyBootGpuFlags configures Chromium GPU switches and safeGraphics hardware acceleration toggle', () => {
  const switches = [];
  let hwDisabled = false;
  const mockApp = {
    commandLine: { appendSwitch: (s) => switches.push(s) },
    disableHardwareAcceleration: () => { hwDisabled = true; },
  };

  const r1 = applyBootGpuFlags(mockApp, { gpuPreference: 'integrated', safeGraphics: false });
  assert.equal(r1.switchAdded, 'force_low_power_gpu');
  assert.deepEqual(switches, ['force_low_power_gpu']);
  assert.equal(hwDisabled, false);

  switches.length = 0;
  const r2 = applyBootGpuFlags(mockApp, { gpuPreference: 'discrete', safeGraphics: false });
  assert.equal(r2.switchAdded, 'force_high_performance_gpu');
  assert.deepEqual(switches, ['force_high_performance_gpu']);

  switches.length = 0;
  const r3 = applyBootGpuFlags(mockApp, { gpuPreference: 'default', safeGraphics: false });
  assert.equal(r3.switchAdded, null);
  assert.deepEqual(switches, []);

  const r4 = applyBootGpuFlags(mockApp, { gpuPreference: 'integrated', safeGraphics: true });
  assert.equal(r4.safeGraphics, true);
  assert.equal(hwDisabled, true);
  assert.deepEqual(switches, []);
});

test('syncWindowsUserGpuPreference maps integrated/discrete/default to HKCU DirectX UserGpuPreferences', async () => {
  assert.equal(resolveWindowsDirectXGpuValue('integrated'), 'GpuPreference=1;');
  assert.equal(resolveWindowsDirectXGpuValue('discrete'), 'GpuPreference=2;');
  assert.equal(resolveWindowsDirectXGpuValue('default'), null);

  const calls = [];
  const execFileFn = (cmd, args, _opts, cb) => {
    calls.push({ cmd, args });
    cb(null);
  };

  await syncWindowsUserGpuPreference({
    execPath: 'C:\\Apps\\Bedo\\Bedo.exe',
    gpuPreference: 'integrated',
    platform: 'win32',
    execFileFn,
  });
  assert.equal(calls[0].cmd, 'reg.exe');
  assert.deepEqual(calls[0].args, [
    'add',
    REG_USER_GPU_PREFS,
    '/v',
    'C:\\Apps\\Bedo\\Bedo.exe',
    '/t',
    'REG_SZ',
    '/d',
    'GpuPreference=1;',
    '/f',
  ]);

  await syncWindowsUserGpuPreference({
    execPath: 'C:\\Apps\\Bedo\\Bedo.exe',
    gpuPreference: 'default',
    platform: 'win32',
    execFileFn,
  });
  assert.deepEqual(calls[1].args, [
    'delete',
    REG_USER_GPU_PREFS,
    '/v',
    'C:\\Apps\\Bedo\\Bedo.exe',
    '/f',
  ]);
});

test('DgpuPowerProbe C# helper compiles and queries PCI power state without waking sleeping dGPU', { skip: process.platform !== 'win32' }, () => {
  const csharpMatch = PS_PERF_LOOP.match(/Add-Type\s+-TypeDefinition\s+@'\r?\n([\s\S]*?)\r?\n'@/);
  assert.ok(csharpMatch, 'Expected DgpuPowerProbe C# block in PS_PERF_LOOP');

  const tmpFile = path.join(os.tmpdir(), `bedo-dgpu-probe-${process.pid}-${Date.now()}.ps1`);
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
${csharpMatch[1]}
'@
$missingState = [DgpuPowerProbe]::QueryState('PCI\\VEN_0000&DEV_0000\\FAKE')
$vc = Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'NVIDIA' -and $_.PNPDeviceID } | Select-Object -First 1
$realBefore = if ($vc) { [DgpuPowerProbe]::QueryState([string]$vc.PNPDeviceID) } else { 0 }
$realAfter  = if ($vc) { [DgpuPowerProbe]::QueryState([string]$vc.PNPDeviceID) } else { 0 }
@{ missing = $missingState; before = $realBefore; after = $realAfter } | ConvertTo-Json -Compress
`;
  fs.writeFileSync(tmpFile, script, 'utf8');
  try {
    const out = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', tmpFile],
      { encoding: 'utf8', timeout: 15000, windowsHide: true }
    ).trim();
    const parsed = JSON.parse(out.split(/\r?\n/).pop());
    assert.equal(parsed.missing, 0);
    assert.ok([0, 1, 2].includes(parsed.before), `Unexpected probe state: ${parsed.before}`);
    // If sleeping (2) before probing, probing must NOT wake it to D0 (1)!
    if (parsed.before === 2) {
      assert.equal(parsed.after, 2, 'DgpuPowerProbe must not wake a sleeping dGPU out of D3');
    }
  } finally {
    try { fs.unlinkSync(tmpFile); } catch {}
  }
});
