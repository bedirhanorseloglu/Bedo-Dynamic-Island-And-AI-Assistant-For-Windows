import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');

const {
  extractExecutableFromCommand,
  parseRegQueryRunOutput,
  computeStaleRunValueNames,
  resolveStartupTarget,
  syncWindowsStartup,
} = require('../electron/startup-policy.cjs');

test('extractExecutableFromCommand handles quoted and unquoted paths with spaces', () => {
  assert.equal(
    extractExecutableFromCommand('"C:\\Users\\Bedirhan Orseloglu\\AppData\\Local\\Programs\\TwoCode\\TwoCode.exe" --flag'),
    'C:\\Users\\Bedirhan Orseloglu\\AppData\\Local\\Programs\\TwoCode\\TwoCode.exe'
  );
  assert.equal(
    extractExecutableFromCommand(
      'C:\\Users\\Bedirhan Orseloglu\\OneDrive\\Masaüstü\\deneme\\node_modules\\electron\\dist\\electron.exe "C:\\Users\\Bedirhan Orseloglu\\OneDrive\\Masaüstü\\deneme"'
    ),
    'C:\\Users\\Bedirhan Orseloglu\\OneDrive\\Masaüstü\\deneme\\node_modules\\electron\\dist\\electron.exe'
  );
});

test('computeStaleRunValueNames removes all duplicate HKCU Run entries while preserving unrelated apps', () => {
  const regOutput = [
    '',
    'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
    '    Steam    REG_SZ    "C:\\Program Files (x86)\\Steam\\steam.exe" -silent',
    '    nl.twocode.assistent    REG_SZ    "C:\\Users\\Test\\AppData\\Local\\Programs\\TwoCode\\TwoCode.exe"',
    '    electron.app.Electron    REG_SZ    C:\\Users\\Test\\Masaüstü\\deneme\\node_modules\\electron\\dist\\electron.exe "C:\\Users\\Test\\Masaüstü\\deneme"',
    '    com.bedo.assistant    REG_SZ    "C:\\Users\\Test\\AppData\\Local\\Programs\\Bedo\\Bedo.exe"',
    '',
  ].join('\r\n');

  const entries = parseRegQueryRunOutput(regOutput);
  assert.equal(entries.length, 4);

  const stale = computeStaleRunValueNames(entries, {
    appPath: 'C:\\Users\\Test\\Masaüstü\\deneme',
    removeAllBedoRunKeys: true,
  });

  assert.deepEqual(stale, ['nl.twocode.assistent', 'electron.app.Electron', 'com.bedo.assistant']);
});

test('syncWindowsStartup manages a single canonical Bedo.lnk in Startup folder without duplicates', () => {
  let writtenShortcuts = [];
  let removedShortcuts = [];
  let approvals = [];
  let cleanupCalls = 0;

  // 1. Workspace mode when no packaged Bedo.exe is installed -> creates Bedo.lnk with build/icon.ico
  const workspaceSpec = resolveStartupTarget({
    isPackaged: false,
    execPath: 'C:\\Workspace\\deneme\\node_modules\\electron\\dist\\electron.exe',
    appPath: 'C:\\Workspace\\deneme',
    env: { LOCALAPPDATA: 'C:\\EmptyLocal', ProgramFiles: 'C:\\EmptyProg' },
    fileExists: (p) => p.endsWith('electron.exe') || p.endsWith('icon.ico'),
  });
  assert.equal(workspaceSpec.mode, 'workspace');
  assert.equal(workspaceSpec.args, '"C:\\Workspace\\deneme"');
  assert.equal(workspaceSpec.icon, 'C:\\Workspace\\deneme\\build\\icon.ico');

  // 2. Workspace mode when packaged Bedo.exe IS installed -> prefers packaged Bedo.exe (no duplicate!)
  const installedSpec = resolveStartupTarget({
    isPackaged: false,
    execPath: 'C:\\Workspace\\deneme\\node_modules\\electron\\dist\\electron.exe',
    appPath: 'C:\\Workspace\\deneme',
    env: { LOCALAPPDATA: 'C:\\Users\\Test\\AppData\\Local', ProgramFiles: 'C:\\Program Files' },
    fileExists: (p) => p === 'C:\\Users\\Test\\AppData\\Local\\Programs\\Bedo\\Bedo.exe',
  });
  assert.equal(installedSpec.mode, 'packaged-installed');
  assert.equal(installedSpec.target, 'C:\\Users\\Test\\AppData\\Local\\Programs\\Bedo\\Bedo.exe');
  assert.equal(installedSpec.args, '');

  // 3. Enabling writes Bedo.lnk and marks StartupApproved
  const enableOk = syncWindowsStartup({
    app: { isPackaged: false, getAppPath: () => ROOT },
    enabled: true,
    explicitToggle: true,
    platform: 'win32',
    env: { APPDATA: 'C:\\Users\\Test\\AppData\\Roaming', LOCALAPPDATA: 'C:\\Empty' },
    fileExists: () => true,
    cleanupFn: () => { cleanupCalls += 1; return []; },
    writeShortcutFn: (scPath, spec) => { writtenShortcuts.push({ scPath, spec }); return true; },
    removeShortcutFn: (scPath) => { removedShortcuts.push(scPath); },
    approveFn: (opts) => { approvals.push(opts); return true; },
  });
  assert.equal(enableOk, true);
  assert.equal(cleanupCalls, 1);
  assert.equal(writtenShortcuts.length, 1);
  assert.ok(writtenShortcuts[0].scPath.endsWith('\\Startup\\Bedo.lnk'));
  assert.equal(approvals[0].forceEnable, true);

  // 4. Disabling removes Bedo.lnk cleanly
  const disableOk = syncWindowsStartup({
    app: { isPackaged: false, getAppPath: () => ROOT },
    enabled: false,
    explicitToggle: true,
    platform: 'win32',
    env: { APPDATA: 'C:\\Users\\Test\\AppData\\Roaming', LOCALAPPDATA: 'C:\\Empty' },
    fileExists: () => true,
    cleanupFn: () => { cleanupCalls += 1; return []; },
    writeShortcutFn: (scPath, spec) => { writtenShortcuts.push({ scPath, spec }); return true; },
    removeShortcutFn: (scPath) => { removedShortcuts.push(scPath); },
    approveFn: (opts) => { approvals.push(opts); return true; },
  });
  assert.equal(disableOk, true);
  assert.equal(removedShortcuts.length, 1);
  assert.ok(removedShortcuts[0].endsWith('\\Startup\\Bedo.lnk'));
});

test('main.cjs, styles.css, and watcher scripts enforce CPU/GPU optimization invariants', () => {
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron', 'main.cjs'), 'utf8');
  const watcherSrc = fs.readFileSync(path.join(ROOT, 'electron', 'win-system-watcher.ps1'), 'utf8');
  const bridgeHostSrc = fs.readFileSync(path.join(ROOT, 'electron', 'ghelper-bridge-host.ps1'), 'utf8');
  const bridgeModSrc = fs.readFileSync(path.join(ROOT, 'electron', 'ghelper-notification-bridge.psm1'), 'utf8');
  const readCssWithImports = (entryPath) => {
    const raw = fs.readFileSync(entryPath, 'utf8');
    return raw.replace(/@import\s+['"]([^'"]+)['"]\s*;/g, (_m, rel) =>
      readCssWithImports(path.resolve(path.dirname(entryPath), rel))
    );
  };
  const cssSrc = readCssWithImports(path.join(ROOT, 'src', 'styles.css'));

  // 1. Native occlusion must NOT be disabled
  assert.ok(!mainSrc.includes('CalculateNativeWinOcclusion'), 'CalculateNativeWinOcclusion must remain enabled');

  // 2. setIgnoreMouseEvents must NOT enable 100Hz Win32 cursor forwarding
  assert.ok(!/setIgnoreMouseEvents\(\s*true\s*,\s*\{\s*forward:\s*true\s*\}/.test(mainSrc));

  // 3. Working set eviction (EmptyWorkingSet / process.trimWorkingSet) must NOT run periodically,
  //    while iGPU shared-RAM texture hoarding is bounded cleanly via Chromium GPU memory budget flags
  assert.ok(!watcherSrc.includes('EmptyWorkingSet'), 'win-system-watcher.ps1 must not call EmptyWorkingSet');
  assert.ok(!watcherSrc.includes('TrimMemory'), 'win-system-watcher.ps1 must not call TrimMemory');
  assert.ok(!mainSrc.includes('process.trimWorkingSet()'), 'main.cjs must not force process.trimWorkingSet()');
  assert.ok(!mainSrc.includes("'force-gpu-mem-available-mb'"), 'let Chromium choose the GPU budget');

  // 4. Mic endpoint must be cached in WinAudioHelper and brightness must be event-driven
  assert.ok(watcherSrc.includes('captureEndpoint'), 'WinAudioHelper must cache captureEndpoint');
  assert.ok(watcherSrc.includes('EnsureCaptureEndpoint'), 'GetMicMuted must reuse EnsureCaptureEndpoint');
  assert.ok(watcherSrc.includes('ManagementEventWatcher'), 'WinBrightnessHelper must use ManagementEventWatcher');
  assert.ok(!watcherSrc.includes('Register-WmiEvent'), 'PowerShell job-based Register-WmiEvent should be replaced by C# ManagementEventWatcher');

  // 5. No Process.GetProcessById snapshots in hot watcher/hook paths
  assert.ok(!watcherSrc.includes('GetProcessById'), 'WinWindowHelper must use QueryFullProcessImageName instead of Process.GetProcessById');
  assert.ok(!bridgeHostSrc.includes('GetProcessById'), 'GHelperOsdBridge must use QueryFullProcessImageName instead of Process.GetProcessById');
  assert.ok(!bridgeModSrc.includes('GetProcessById'), 'GHelperWindowHook must use QueryFullProcessImageName instead of Process.GetProcessById');

  // 6. GHelper bridge host must block on signal/timeout instead of 30ms spin loop
  assert.ok(!bridgeHostSrc.includes('Pump(30)'), 'ghelper-bridge-host.ps1 must not spin at 30ms');
  assert.ok(bridgeHostSrc.includes('Pump(4000)'), 'ghelper-bridge-host.ps1 must wait up to 4000ms in native C# MsgWaitForMultipleObjects');

  // 7. CSS animations must use compositor-only properties (no filter: brightness in eye pulses, no height in eqBar)
  const eqBarMatch = cssSrc.match(/@keyframes\s+eqBar\s*\{[\s\S]*?\n\}/);
  assert.ok(eqBarMatch && !eqBarMatch[0].includes('height:'), 'eqBar must animate transform: scaleY instead of layout height');
  const eyeGlowMatch = cssSrc.match(/@keyframes\s+roboEyeGlow\s*\{[\s\S]*?\n\}/);
  assert.ok(eyeGlowMatch && !eyeGlowMatch[0].includes('filter:'), 'roboEyeGlow must use compositor opacity instead of filter');

  // 8. Frameless DWM overlay invariants (prevents intermittent white Win32 caption bar / 1px DWM border flash)
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(!indexHtml.includes('Bedo Dynamic Island'), 'index.html must keep empty <title></title> so Win32 never paints caption text');
  const createWindowBlock = mainSrc.match(/function createWindow\(\)\s*\{[\s\S]*?new BrowserWindow\(\{([\s\S]*?)\}\);/);
  assert.ok(createWindowBlock, 'Expected createWindow BrowserWindow options in main.cjs');
  assert.ok(!createWindowBlock[1].includes('thickFrame: false'), 'mainWindow must NOT set thickFrame: false (disables Chromium DWM lParam=-1 NC handler and causes white bar flash)');
  assert.ok(!createWindowBlock[1].includes("type: 'toolbar'"), 'mainWindow must NOT set type: toolbar (causes classic Win32 toolwindow non-client paint)');
  assert.ok(mainSrc.includes('requestOverlayFramelessEnforcement'), 'main.cjs must enforce DWM borderless attributes on mainWindow');
  assert.ok(
    watcherSrc.includes('DWMWA_BORDER_COLOR') &&
      watcherSrc.includes('DWMWA_CAPTION_COLOR') &&
      watcherSrc.includes('DWMWA_COLOR_NONE'),
    'WinWindowHelper must suppress Windows 11 DWM border & caption via DWMWA_COLOR_NONE'
  );
  const electronPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules', 'electron', 'package.json'), 'utf8'));
  const [eMajor, eMinor, ePatch] = String(electronPkg.version || '0.0.0').split('.').map(Number);
  assert.ok(
    eMajor > 36 || (eMajor === 36 && (eMinor > 9 || (eMinor === 9 && ePatch >= 5))),
    `Electron must be >= 36.9.5 to include PR #47386 (fixes Electron 35 WM_ACTIVATEAPP white titlebar bug), got ${electronPkg.version}`
  );
  const distVersionPath = path.join(ROOT, 'node_modules', 'electron', 'dist', 'version');
  assert.ok(fs.existsSync(distVersionPath), 'node_modules/electron/dist/version binary must be installed');
  const distVer = fs.readFileSync(distVersionPath, 'utf8').trim().replace(/^v/, '');
  assert.equal(distVer, electronPkg.version, 'Installed electron.exe binary version must match package.json');
  if (process.platform === 'win32') {
    const bedoDevExePath = path.join(ROOT, 'node_modules', 'electron', 'dist', 'Bedo.exe');
    const pathTxt = fs.readFileSync(path.join(ROOT, 'node_modules', 'electron', 'path.txt'), 'utf8').trim();
    assert.equal(pathTxt, 'Bedo.exe', 'node_modules/electron/path.txt must point to branded Bedo.exe');
    assert.ok(fs.existsSync(bedoDevExePath), 'Branded dev Bedo.exe must exist');
    const viJson = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $vi = (Get-Item -LiteralPath $env:BEDO_CHECK_EXE).VersionInfo; @{ desc = [string]$vi.FileDescription; company = [string]$vi.CompanyName } | ConvertTo-Json -Compress',
      ],
      { windowsHide: true, encoding: 'utf8', env: { ...process.env, BEDO_CHECK_EXE: bedoDevExePath } }
    ).trim();
    const vi = JSON.parse(viJson);
    assert.equal(vi.desc, 'Bedo', 'Dev Bedo.exe PE FileDescription must be branded as "Bedo" for Windows Task Manager');
    assert.equal(vi.company, 'Bedirhan Örseloğlu', 'Dev Bedo.exe PE CompanyName must be "Bedirhan Örseloğlu"');
  }
});

test('PowerShell C# helpers in win-system-watcher.ps1 and ghelper-bridge-host.ps1 compile and execute cleanly', { skip: process.platform !== 'win32' }, () => {
  const watcherSrc = fs.readFileSync(path.join(ROOT, 'electron', 'win-system-watcher.ps1'), 'utf8');
  const addTypeBlocks = [...watcherSrc.matchAll(/Add-Type\s+(?:-ReferencedAssemblies\s+System\.Management\s+)?-TypeDefinition\s+@'\r?\n([\s\S]*?)\r?\n'@/g)];
  const audio = addTypeBlocks.find(([, source]) => source.includes('class WinAudioHelper '));
  const brightness = addTypeBlocks.find(([, source]) => source.includes('class WinBrightnessHelper '));
  assert.ok(audio && brightness, 'Expected WinAudioHelper/WinWindowHelper and WinBrightnessHelper C# blocks');

  const psVerifyScript = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
${audio[1]}
'@
Add-Type -ReferencedAssemblies System.Management -TypeDefinition @'
${brightness[1]}
'@
$alive = [WinWindowHelper]::IsParentProcessAlive($PID)
$fgApp = ''
$fgCat = ''
[WinWindowHelper]::GetForegroundAppContext(0, [ref]$fgApp, [ref]$fgCat)
$m1 = $false
$v1 = [WinAudioHelper]::GetVolume([ref]$m1)
$m2 = $false
$v2 = [WinAudioHelper]::GetVolume([ref]$m2)
$mic1 = $false
$r1 = [WinAudioHelper]::GetMicMuted([ref]$mic1)
$mic2 = $false
$r2 = [WinAudioHelper]::GetMicMuted([ref]$mic2)
[WinAudioHelper]::InvalidateAudioEndpoint()
$briEvent = [WinBrightnessHelper]::ConsumeBrightnessEvent()
[WinBrightnessHelper]::Reset()

Add-Type -AssemblyName System.Windows.Forms
$dummyForm = New-Object System.Windows.Forms.Form
$dummyForm.Text = 'Bedo Dynamic Island'
$dummyHwnd = $dummyForm.Handle.ToInt64()
$enforced = [WinWindowHelper]::EnforceFramelessOverlay($dummyHwnd, $true)
$enforcedCached = [WinWindowHelper]::EnforceFramelessOverlay($dummyHwnd, $false)
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; using System.Text; public class HwndCheck { [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int m); }'
$titleSb = New-Object System.Text.StringBuilder 64
[void][HwndCheck]::GetWindowText([IntPtr]::new($dummyHwnd), $titleSb, 64)
$dummyForm.Dispose()

@{
  alive = $alive
  volConsistent = ($v1 -eq $v2)
  micConsistent = ($r1 -eq $r2 -and $mic1 -eq $mic2)
  briEventDefault = $briEvent
  enforced = ($enforced -and $enforcedCached)
  clearedTitle = $titleSb.ToString()
} | ConvertTo-Json -Compress
`;

  const runPsScriptFile = (scriptContent) => {
    const tmpFile = path.join(os.tmpdir(), `bedo-perf-test-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.ps1`);
    fs.writeFileSync(tmpFile, scriptContent, 'utf8');
    try {
      return execFileSync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', tmpFile],
        { encoding: 'utf8', timeout: 20000, windowsHide: true }
      ).trim();
    } finally {
      try { fs.unlinkSync(tmpFile); } catch {}
    }
  };

  const out = runPsScriptFile(psVerifyScript);

  const parsed = JSON.parse(out.split(/\r?\n/).pop());
  assert.equal(parsed.alive, true);
  assert.equal(parsed.volConsistent, true);
  assert.equal(parsed.micConsistent, true);
  assert.equal(parsed.briEventDefault, -1);
  assert.equal(parsed.enforced, true);
  assert.equal(parsed.clearedTitle, '');

  // Also verify GHelperOsdBridge and GHelperWindowHook C# blocks compile cleanly
  const bridgeHostSrc = fs.readFileSync(path.join(ROOT, 'electron', 'ghelper-bridge-host.ps1'), 'utf8');
  const bridgeHostBlock = bridgeHostSrc.match(/Add-Type\s+-TypeDefinition\s+@'\r?\n([\s\S]*?)\r?\n'@/);
  assert.ok(bridgeHostBlock, 'Expected GHelperOsdBridge C# block');

  const bridgeModSrc = fs.readFileSync(path.join(ROOT, 'electron', 'ghelper-notification-bridge.psm1'), 'utf8');
  const bridgeModBlock = bridgeModSrc.match(/Add-Type\s+-TypeDefinition\s+@'\r?\n([\s\S]*?)\r?\n'@/);
  assert.ok(bridgeModBlock, 'Expected GHelperWindowHook C# block');

  const psBridgeVerify = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
${bridgeHostBlock[1]}
'@
Add-Type -TypeDefinition @'
${bridgeModBlock[1]}
'@
$isGh = [GHelperWindowHook]::IsGHelperProcess([uint32]$PID)
[GHelperOsdBridge]::Pump(15)
[GHelperOsdBridge]::Stop()
@{ ok = $true; selfIsGHelper = $isGh } | ConvertTo-Json -Compress
`;
  const outBridge = runPsScriptFile(psBridgeVerify);
  const parsedBridge = JSON.parse(outBridge.split(/\r?\n/).pop());
  assert.equal(parsedBridge.ok, true);
  assert.equal(parsedBridge.selfIsGHelper, false);
});
