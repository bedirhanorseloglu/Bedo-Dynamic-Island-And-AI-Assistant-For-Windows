import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const SCRIPT_PATH = path.resolve(process.cwd(), 'electron/win-focus-media.ps1');
const POLICY_PATH = path.resolve(process.cwd(), 'electron/win-focus-tab-policy.psm1');

function runPolicyPs(body) {
  const escapedPath = POLICY_PATH.replace(/'/g, "''");
  const script = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Import-Module '${escapedPath}' -Force
${body}
`;
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const stdout = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    { encoding: 'utf8', windowsHide: true, timeout: 15000 }
  );
  return JSON.parse(stdout.trim().split(/\r?\n/).pop());
}

test('win-focus-media.ps1 preserves maximized state without double SW_RESTORE', () => {
  const source = fs.readFileSync(SCRIPT_PATH, 'utf8');

  assert.match(source, /\bGetWindowPlacement\b/);
  assert.match(source, /\bWPF_RESTORETOMAXIMIZED\b/);
  assert.match(source, /\bSW_SHOWMAXIMIZED\b/);
  assert.equal(/\bShowWindowAsync\s*\(\s*hWnd\s*,\s*9\s*\)/.test(source), false);
});

test('win-focus-media.ps1 enables Comet tab traversal while guarding SelectionItemPattern.Select()', () => {
  const source = fs.readFileSync(SCRIPT_PATH, 'utf8');

  // Must not skip UIA tab walk for Comet
  assert.equal(/\$skipUiaTabWalk\s*=[^\n]*comet/i.test(source), false);
  assert.match(source, /\$skipUiaTabWalk\s*=\s*\[bool\]\$FocusOnly/);

  // Must guard Path A (.Select / .Invoke) with if (-not $isComet)
  assert.match(source, /if\s*\(\s*-not\s*\$isComet\s*\)\s*\{[\s\S]*?\.Select\(\)/);

  // Must set per-monitor DPI awareness and check occlusion before clicking
  assert.match(source, /\bSetProcessDpiAwarenessContext\b/);
  assert.match(source, /\bWindowFromPoint\b/);
});

test('win-focus-media.ps1 compiles cleanly and returns valid JSON under -CheckOnly', () => {
  const stdout = execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy', 'Bypass',
      '-File', SCRIPT_PATH,
      '-CheckOnly',
      '-SourceApp', '__bedo_compile_check__',
    ],
    { encoding: 'utf8', windowsHide: true, timeout: 15000 }
  );

  const lastLine = stdout.trim().split(/\r?\n/).pop();
  const parsed = JSON.parse(lastLine);
  assert.deepEqual(parsed, { exists: false, reason: 'no-window' });
});

test('win-focus-tab-policy handles Turkish case folding and base-title matching', () => {
  const result = runPolicyPs(`
@{
  turkishTitle = Test-NormalizedPartMatch 'Erzurum Sokak Lezzetleri! - YouTube - Bellek kullanımı' 'ERZURUM SOKAK LEZZETLERİ!'
  turkishI = Test-NormalizedPartMatch 'İSTANBUL' 'istanbul'
  dotlessI = Test-NormalizedPartMatch 'IŞIK' 'ışık'
  baseTitle = Test-NormalizedPartMatch 'In The End - Linkin Park - YouTube' 'In The End (Official Music Video)'
  shortBaseOnly = Test-NormalizedPartMatch 'Numb - Linkin Park - YouTube' 'Numb (Official Music Video)'
  mismatch = Test-NormalizedPartMatch 'GitHub Release Notes' 'ERZURUM SOKAK LEZZETLERİ!'
} | ConvertTo-Json -Compress
`);

  assert.equal(result.turkishTitle, true);
  assert.equal(result.turkishI, true);
  assert.equal(result.dotlessI, true);
  assert.equal(result.baseTitle, true);
  assert.equal(result.shortBaseOnly, false);
  assert.equal(result.mismatch, false);
});

test('win-focus-tab-policy Select-BestTabCandidate ranks matches accurately', () => {
  const result = runPolicyPs(`
$tabs = @(
  [pscustomobject]@{ Name = 'Kafalar - Kanal'; IsSelected = $true; IsMainTabStrip = $true; IndexInContainer = 0 },
  [pscustomobject]@{ Name = 'Erzurum Sokak Lezzetleri! - YouTube'; IsSelected = $false; IsMainTabStrip = $true; IndexInContainer = 1 },
  [pscustomobject]@{ Name = 'Spotify - Web Player'; IsSelected = $false; IsMainTabStrip = $true; IndexInContainer = 2 },
  [pscustomobject]@{ Name = 'Unknown Stream - Ses çalıyor'; IsSelected = $false; IsMainTabStrip = $true; IndexInContainer = 3 },
  [pscustomobject]@{ Name = 'Inbox - Gmail'; IsSelected = $false; IsMainTabStrip = $true; IndexInContainer = 4 },
  [pscustomobject]@{ Name = 'Numb - Linkin Park - YouTube'; IsSelected = $false; IsMainTabStrip = $true; IndexInContainer = 5 }
)
$titleVsArtist = Select-BestTabCandidate -Tabs $tabs -Title 'ERZURUM SOKAK LEZZETLERİ!' -Artist 'Kafalar' -NotificationMode $false -IsPlaying $true
$shortBaseWithArtist = Select-BestTabCandidate -Tabs @($tabs[2], $tabs[5]) -Title 'Numb (Official Music Video)' -Artist 'Linkin Park' -NotificationMode $false -IsPlaying $false
$audioVsService = Select-BestTabCandidate -Tabs @($tabs[2], $tabs[3]) -Title 'Nonexistent Track' -Artist 'NoSuchArtist' -NotificationMode $false -IsPlaying $true
$notifSiteHint = Select-BestTabCandidate -Tabs @($tabs[2], $tabs[4]) -Title 'New email' -Artist 'Sender' -SiteHint 'Gmail' -NotificationMode $true -IsPlaying $false
$notifNoHijack = Select-BestTabCandidate -Tabs @($tabs[2]) -Title 'Random Notification' -Artist 'NoMatch' -SiteHint 'Slack' -NotificationMode $true -IsPlaying $false

@{
  titleIdx = if ($titleVsArtist) { $titleVsArtist.Entry.IndexInContainer } else { -1 }
  titleMethod = if ($titleVsArtist) { $titleVsArtist.Method } else { '' }
  shortBaseIdx = if ($shortBaseWithArtist) { $shortBaseWithArtist.Entry.IndexInContainer } else { -1 }
  shortBaseMethod = if ($shortBaseWithArtist) { $shortBaseWithArtist.Method } else { '' }
  audioIdx = if ($audioVsService) { $audioVsService.Entry.IndexInContainer } else { -1 }
  audioMethod = if ($audioVsService) { $audioVsService.Method } else { '' }
  notifIdx = if ($notifSiteHint) { $notifSiteHint.Entry.IndexInContainer } else { -1 }
  notifMethod = if ($notifSiteHint) { $notifSiteHint.Method } else { '' }
  notifNoHijack = ($null -eq $notifNoHijack)
} | ConvertTo-Json -Compress
`);

  assert.equal(result.titleIdx, 1);
  assert.equal(result.titleMethod, 'uia-tab');
  assert.equal(result.shortBaseIdx, 5);
  assert.equal(result.shortBaseMethod, 'uia-tab');
  assert.equal(result.audioIdx, 3);
  assert.equal(result.audioMethod, 'uia-tab-audio');
  assert.equal(result.notifIdx, 4);
  assert.equal(result.notifMethod, 'uia-tab-site-hint');
  assert.equal(result.notifNoHijack, true);
});

test('win-focus-tab-policy Get-TabSwitchShortcut maps main strip shortcuts properly', () => {
  const result = runPolicyPs(`
@{
  first = Get-TabSwitchShortcut 0 5 $true
  eighth = Get-TabSwitchShortcut 7 10 $true
  lastOf12 = Get-TabSwitchShortcut 11 12 $true
  middleOf12 = Get-TabSwitchShortcut 8 12 $true
  nonMain = Get-TabSwitchShortcut 0 5 $false
  invalid = Get-TabSwitchShortcut -1 5 $true
} | ConvertTo-Json -Compress
`);

  assert.equal(result.first, 0x31);
  assert.equal(result.eighth, 0x38);
  assert.equal(result.lastOf12, 0x39);
  assert.equal(result.middleOf12, 0);
  assert.equal(result.nonMain, 0);
  assert.equal(result.invalid, 0);
});

test('win-focus-tab-policy Get-SafeTabClickPoints avoids edges and handles tiny rects', () => {
  const result = runPolicyPs(`
$wide = Get-SafeTabClickPoints 100 10 200 40
$narrow = Get-SafeTabClickPoints 100 10 40 30
$tiny = Get-SafeTabClickPoints 100 10 8 30
@{
  wideCount = $wide.Count
  wide = $wide
  narrowCount = $narrow.Count
  narrow = $narrow
  tinyCount = $tiny.Count
} | ConvertTo-Json -Compress
`);

  assert.equal(result.wideCount, 3);
  for (const pt of result.wide) {
    assert.ok(pt.X >= 120 && pt.X <= 280, `wide click X out of safe bounds: ${pt.X}`);
    assert.equal(pt.Y, 30);
  }
  assert.equal(result.narrowCount, 1);
  assert.ok(result.narrow[0].X > 100 && result.narrow[0].X < 140);
  assert.equal(result.tinyCount, 0);
});
