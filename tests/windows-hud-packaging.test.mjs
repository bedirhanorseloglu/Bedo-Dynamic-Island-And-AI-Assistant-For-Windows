import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { build } = require('../package.json');
const store = require('../scripts/store.cjs');
const { FileMatcher } = require('app-builder-lib/out/fileMatcher.js');
const { AsarPackager } = require('app-builder-lib/out/asar/asarUtil.js');

test('Windows packages expose every native asset and reject incomplete installations', async t => {
  assert.deepEqual(store.asarUnpack, build.asarUnpack);
  assert.deepEqual(store.files, build.files);
  assert.deepEqual(store.extraResources, build.extraResources);
  assert.equal(store.afterPack, build.afterPack);
  const verify = require('../' + build.afterPack);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bedo-hud-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const context = { appOutDir: root, electronPlatformName: 'win32' };
  const resourcePath = path.join(root, 'resources');
  const defaultDestination = path.join(resourcePath, 'app');
  const mapping = build.files.find(entry => entry.to === 'electron');
  const src = path.join(root, mapping.from);
  fs.mkdirSync(src, { recursive: true });
  fs.mkdirSync(resourcePath);
  const source = new URL('../electron/', import.meta.url);
  const assets = fs.readdirSync(source).filter(name => /\.(exe|ps1|psm1|ico|png)$/i.test(name));
  assert.deepEqual([...verify.windowsAssets].sort(), assets.sort());
  const names = [...assets, 'main.cjs'];
  const files = names.map(name => {
    const file = path.join(src, name);
    fs.copyFileSync(new URL(name, source), file);
    return file;
  });
  const matcher = new FileMatcher(root, defaultDestination, x => x, build.asarUnpack);
  const packager = new AsarPackager({ info: { getWorkspaceRoot: () => root } }, {
    resourcePath, defaultDestination, options: {}, unpackPattern: matcher.createFilter(),
  });
  await packager.pack([{
    src, destination: path.join(defaultDestination, mapping.to), files,
    metadata: new Map(files.map(file => [file, fs.statSync(file)])),
  }]);
  const runtime = path.join(resourcePath, build.extraResources.find(e => e.to === 'bedo-runtime').to);
  for (const name of ['bedo_bridge.pyc', 'bridge_ui.pyc', 'main.pyc', 'operator/runner.pyc',
    'core/prompt.txt', 'requirements.txt']) {
    const file = path.join(runtime, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, name);
  }
  verify(context);
  const dir = path.join(resourcePath, 'app.asar.unpacked', 'electron');
  assert.deepEqual(fs.readdirSync(dir).sort(), assets);
  for (const name of assets) {
    const file = path.join(dir, name);
    assert.deepEqual(fs.readFileSync(file), fs.readFileSync(new URL(name, source)));
    fs.renameSync(file, file + '.missing');
    assert.throws(() => verify(context), error => error.message.includes(name));
    fs.renameSync(file + '.missing', file);
  }
  fs.unlinkSync(path.join(runtime, 'operator', 'runner.pyc'));
  assert.throws(() => verify(context), /runner\.pyc/);
  fs.truncateSync(path.join(dir, 'bedo-win-helper.exe'));
  fs.unlinkSync(path.join(dir, 'win-system-watcher.ps1'));
  assert.throws(() => verify(context), /bedo-win-helper\.exe.*win-system-watcher\.ps1/);
});
