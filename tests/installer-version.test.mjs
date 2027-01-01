import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

function compiler() {
  if (process.env.MAKENSIS) return process.env.MAKENSIS;
  const cache = path.join(process.env.LOCALAPPDATA || '', 'electron-builder', 'Cache');
  if (!fs.existsSync(cache)) return;
  for (const name of fs.readdirSync(cache).filter(n => /^nsis-\d/.test(n))) {
    const dir = path.join(cache, name);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const sub of fs.readdirSync(dir)) {
      const exe = path.join(dir, sub, 'makensis.exe');
      if (fs.existsSync(exe)) return exe;
    }
  }
}

const nsis = process.platform === 'win32' && compiler();
const include = fileURLToPath(new URL('../build/installer.nsh', import.meta.url));

test('Windows setup compares installed file versions before touching the application', {
  skip: !nsis && 'Requires the Windows electron-builder NSIS compiler',
}, t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'Bedo version '));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  fs.mkdirSync(path.join(dir, 'resources'));
  const archive = path.join(dir, 'resources', 'app.asar');
  const options = {cwd: dir, windowsHide: true, encoding: 'utf8', timeout: 15000};
  // The probe reads its own version. Exit 42 means setup would have continued.
  for (const [version, installed, expected] of [
    ['1.2.0', false, 42], ['1.2.0', true, 1638], ['1.10.0', true, 0],
    ['1.10.1', true, 42], ['2.0.0', true, 42],
  ]) {
    fs.writeFileSync(path.join(dir, 'probe.nsi'), `\uFEFFUnicode true
RequestExecutionLevel user
SilentInstall silent
Name "Bedo Version Test"
OutFile probe.exe
VIProductVersion "1.10.0.7"
VIAddVersionKey FileVersion "1.10.0"
!define VERSION "${version}"
!define APP_EXECUTABLE_FILENAME "${installed ? 'probe.exe' : 'missing.exe'}"
!include "${include}"
Function .onInit
  StrCpy $INSTDIR $EXEDIR
  !insertmacro bedoCheckInstalled
FunctionEnd
Section
  SetErrorLevel 42
SectionEnd`);
    const build = spawnSync(nsis, ['/V2', 'probe.nsi'], options);
    assert.equal(build.status, 0, build.stdout + build.stderr);
    const run = () => spawnSync(path.join(dir, 'probe.exe'), [], options).status;
    if (version === '1.10.0') {
      assert.equal(run(), 42, 'repair missing archive');
      fs.writeFileSync(archive, 'fixture');
    }
    assert.equal(run(), expected, version);
  }
});
