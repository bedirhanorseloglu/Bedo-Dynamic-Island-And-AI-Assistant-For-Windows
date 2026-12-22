import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const SCRIPT_PATH = path.resolve(process.cwd(), 'electron/win-focus-media.ps1');

test('win-focus-media.ps1 preserves maximized state without double SW_RESTORE', () => {
  const source = fs.readFileSync(SCRIPT_PATH, 'utf8');

  assert.match(source, /\bGetWindowPlacement\b/);
  assert.match(source, /\bWPF_RESTORETOMAXIMIZED\b/);
  assert.match(source, /\bSW_SHOWMAXIMIZED\b/);
  assert.equal(/\bShowWindowAsync\s*\(\s*hWnd\s*,\s*9\s*\)/.test(source), false);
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
