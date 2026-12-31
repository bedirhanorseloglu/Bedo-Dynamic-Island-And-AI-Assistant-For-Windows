import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  expandWindowsEnvVars,
  parseIconLocation,
  resolveSquirrelShortcutTarget,
  resolveKnownFolderAppIdPath,
  buildGenericAppCandidates,
  scoreShortcutMatch,
} = require('../electron/app-icon-resolver.cjs');

test('expandWindowsEnvVars expands Windows env variables and file:/// URIs', () => {
  const env = {
    LOCALAPPDATA: 'C:\\Users\\Test\\AppData\\Local',
    ProgramFiles: 'C:\\Program Files',
  };
  assert.equal(
    expandWindowsEnvVars('"%LOCALAPPDATA%\\MyApp\\app.exe"', env),
    'C:\\Users\\Test\\AppData\\Local\\MyApp\\app.exe'
  );
  assert.equal(
    expandWindowsEnvVars('file:///C:/Users/Test%20User/App/logo.png', env),
    'C:\\Users\\Test User\\App\\logo.png'
  );
});

test('parseIconLocation extracts path and optional negative or positive icon index', () => {
  const env = { ProgramFiles: 'C:\\Program Files' };
  assert.deepEqual(parseIconLocation('"%ProgramFiles%\\Foo\\Foo.exe",0', env), {
    filePath: 'C:\\Program Files\\Foo\\Foo.exe',
    iconIndex: 0,
  });
  assert.deepEqual(parseIconLocation('C:\\Apps\\Tool\\res.dll,-104', env), {
    filePath: 'C:\\Apps\\Tool\\res.dll',
    iconIndex: -104,
  });
  assert.deepEqual(parseIconLocation('C:\\Apps\\Tool\\icon.png', env), {
    filePath: 'C:\\Apps\\Tool\\icon.png',
    iconIndex: 0,
  });
});

test('resolveSquirrelShortcutTarget locates latest app-* executable from Update.exe --processStart', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bedo-squirrel-'));
  try {
    const updateExe = path.join(tmpRoot, 'Update.exe');
    fs.writeFileSync(updateExe, '');
    fs.mkdirSync(path.join(tmpRoot, 'app-1.0.2'), { recursive: true });
    fs.mkdirSync(path.join(tmpRoot, 'app-1.0.10'), { recursive: true });
    const oldExe = path.join(tmpRoot, 'app-1.0.2', 'BrandNewApp.exe');
    const newExe = path.join(tmpRoot, 'app-1.0.10', 'BrandNewApp.exe');
    fs.writeFileSync(oldExe, '');
    fs.writeFileSync(newExe, '');

    const resolved = resolveSquirrelShortcutTarget(updateExe, '--processStart BrandNewApp.exe');
    assert.equal(resolved, newExe);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('resolveKnownFolderAppIdPath resolves KnownFolder GUIDs generically', () => {
  const env = {
    ProgramFiles: 'C:\\Program Files',
    LOCALAPPDATA: 'C:\\Users\\Test\\AppData\\Local',
  };
  assert.equal(
    resolveKnownFolderAppIdPath('{6D809377-6AF0-444B-8957-A3773F02200E}\\SomeVendor\\SomeApp.exe', env),
    'C:\\Program Files\\SomeVendor\\SomeApp.exe'
  );
  assert.equal(
    resolveKnownFolderAppIdPath('{F1B32785-6FBA-4FCF-9D55-7B8E7F157091}\\CustomApp\\CustomApp.exe', env),
    'C:\\Users\\Test\\AppData\\Local\\CustomApp\\CustomApp.exe'
  );
});

test('buildGenericAppCandidates tokenizes arbitrary newly-installed apps without hardcoded aliases', () => {
  const cands = buildGenericAppCandidates(
    'PowerToys',
    'C:/Users/Test/AppData/Local/PowerToys/PowerToys.PowerLauncher.exe'
  );
  assert.ok(cands.some((c) => c.toLowerCase() === 'powertoys'));
  assert.ok(cands.some((c) => c.toLowerCase() === 'powerlauncher'));

  const brandNew = buildGenericAppCandidates(
    'Acme Studio Pro',
    'com.acme.studio.pro'
  );
  assert.ok(brandNew.some((c) => c.toLowerCase() === 'acme studio pro'));
  assert.ok(brandNew.some((c) => c.toLowerCase() === 'acmestudiopro'));
  assert.ok(brandNew.some((c) => c.toLowerCase() === 'studio'));
});

test('scoreShortcutMatch prefers exact app match over helper/uninstall shortcuts', () => {
  const candidates = buildGenericAppCandidates('PowerToys', 'PowerToys');
  const mainScore = scoreShortcutMatch(
    { nameLower: 'powertoys (preview)', appIdLower: '', exeName: 'powertoys.exe' },
    { appIdLower: 'powertoys', candidates }
  );
  const uninstallScore = scoreShortcutMatch(
    { nameLower: 'uninstall powertoys', appIdLower: '', exeName: 'unins000.exe' },
    { appIdLower: 'powertoys', candidates }
  );
  const exactScore = scoreShortcutMatch(
    { nameLower: 'powertoys', appIdLower: '', exeName: 'powertoys.exe' },
    { appIdLower: 'powertoys', candidates }
  );
  assert.ok(exactScore > mainScore);
  assert.ok(mainScore > uninstallScore);
});
