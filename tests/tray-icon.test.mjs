import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const {
  TRAY_ICON_ICO,
  TRAY_ICON_FILE,
  resolveUnpackedDir,
  resolveTrayIconPath,
  resolveWindowIconPath,
  buildFallbackTrayBitmap,
  createTrayImage,
  resolveTrayIconInput,
} = require('../electron/tray-icon.cjs');

const ROOT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ELECTRON_DIR = path.join(ROOT_DIR, 'electron');

function readIcoSizes(filePath) {
  const buf = fs.readFileSync(filePath);
  const count = buf.readUInt16LE(4);
  const sizes = [];
  for (let i = 0; i < count; i++) {
    const w = buf.readUInt8(6 + i * 16) || 256;
    sizes.push(w);
  }
  return sizes.sort((a, b) => a - b);
}

test('bundled tray icons (.ico, 1x and @2x) ship next to the main process', () => {
  assert.ok(fs.existsSync(path.join(ELECTRON_DIR, TRAY_ICON_ICO)));
  assert.ok(fs.existsSync(path.join(ELECTRON_DIR, TRAY_ICON_FILE)));
  assert.ok(fs.existsSync(path.join(ELECTRON_DIR, 'tray-icon@2x.png')));
  assert.equal(
    resolveTrayIconPath({ dir: ELECTRON_DIR, platform: 'win32' }),
    path.join(ELECTRON_DIR, TRAY_ICON_ICO)
  );
  assert.equal(
    resolveTrayIconPath({ dir: ELECTRON_DIR, platform: 'darwin' }),
    path.join(ELECTRON_DIR, TRAY_ICON_FILE)
  );
  assert.equal(
    resolveTrayIconPath({ dir: ELECTRON_DIR, platform: 'linux' }),
    path.join(ELECTRON_DIR, TRAY_ICON_FILE)
  );
});

test('resolveTrayIconPath falls back to PNG on win32 when .ico is missing', () => {
  const pngPath = path.join(ELECTRON_DIR, TRAY_ICON_FILE);
  assert.equal(
    resolveTrayIconPath({
      dir: ELECTRON_DIR,
      platform: 'win32',
      exists: (p) => p === pngPath,
    }),
    pngPath
  );
});

test('resolveTrayIconPath returns empty string when the asset is missing', () => {
  assert.equal(resolveTrayIconPath({ dir: '/nowhere', exists: () => false }), '');
});

test('fallback bitmap is a 16x16 opaque RGBA buffer with white eyes', () => {
  const { buffer, width, height } = buildFallbackTrayBitmap();
  assert.equal(width, 16);
  assert.equal(height, 16);
  assert.equal(buffer.length, 16 * 16 * 4);
  const eyeIdx = (6 * 16 + 5) * 4;
  assert.deepEqual([...buffer.subarray(eyeIdx, eyeIdx + 4)], [255, 255, 255, 255]);
});

test('createTrayImage prefers the bundled PNG and falls back when empty', () => {
  const calls = [];
  const fakeImage = (empty) => ({ isEmpty: () => empty });
  const nativeImage = {
    createFromPath: (p) => { calls.push(['path', p]); return fakeImage(false); },
    createFromBuffer: () => { calls.push(['buffer']); return fakeImage(false); },
  };
  createTrayImage({ nativeImage, dir: ELECTRON_DIR });
  assert.equal(calls[0][0], 'path');
  assert.equal(calls.length, 1);

  calls.length = 0;
  const emptyNative = {
    createFromPath: () => fakeImage(true),
    createFromBuffer: () => { calls.push(['buffer']); return fakeImage(false); },
  };
  createTrayImage({ nativeImage: emptyNative, dir: ELECTRON_DIR });
  assert.deepEqual(calls, [['buffer']]);
});

test('resolveTrayIconInput returns the .ico path on win32 and a NativeImage fallback otherwise', () => {
  const fakeImage = () => ({ isEmpty: () => false, kind: 'image' });
  const nativeImage = {
    createFromPath: () => fakeImage(),
    createFromBuffer: () => fakeImage(),
  };
  assert.equal(
    resolveTrayIconInput({ nativeImage, dir: ELECTRON_DIR, platform: 'win32' }),
    path.join(ELECTRON_DIR, TRAY_ICON_ICO)
  );
  assert.equal(
    resolveTrayIconInput({ nativeImage, dir: ELECTRON_DIR, platform: 'darwin' }).kind,
    'image'
  );
  const missingIco = resolveTrayIconInput({
    nativeImage,
    dir: ELECTRON_DIR,
    platform: 'win32',
    exists: (p) => p.endsWith('.png'),
  });
  assert.equal(missingIco.kind, 'image');
});

test('tray and app .ico files ship every Windows DPI scale from 100% to 400%', () => {
  assert.deepEqual(
    readIcoSizes(path.join(ELECTRON_DIR, TRAY_ICON_ICO)),
    [16, 20, 24, 28, 32, 36, 40, 48, 64]
  );
  assert.deepEqual(
    readIcoSizes(path.join(ROOT_DIR, 'build', 'icon.ico')),
    [16, 20, 24, 28, 32, 36, 40, 48, 64, 96, 128, 256]
  );
});

test('packaged app.asar resolves tray-icon.ico from app.asar.unpacked and package.json unpacks icons', () => {
  const asarDir = 'C:\\App\\resources\\app.asar\\electron';
  const expectedUnpacked = 'C:\\App\\resources\\app.asar.unpacked\\electron\\tray-icon.ico';
  assert.equal(resolveUnpackedDir(asarDir), 'C:\\App\\resources\\app.asar.unpacked\\electron');
  assert.equal(
    resolveTrayIconInput({
      nativeImage: { createFromPath: () => ({ isEmpty: () => false }), createFromBuffer: () => ({ isEmpty: () => false }) },
      dir: asarDir,
      platform: 'win32',
      exists: (p) => p === expectedUnpacked,
    }),
    expectedUnpacked
  );

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
  assert.ok(pkg.build.asarUnpack.includes('electron/*.ico'));
  assert.ok(pkg.build.asarUnpack.includes('electron/*.png'));
});

test('resolveWindowIconPath prefers unpacked tray-icon.ico on win32 and falls back to build/icon.ico', () => {
  assert.equal(
    resolveWindowIconPath({ dir: ELECTRON_DIR, rootDir: ROOT_DIR, platform: 'win32' }),
    path.join(ELECTRON_DIR, TRAY_ICON_ICO)
  );
  const asarDir = 'C:\\App\\resources\\app.asar\\electron';
  const expectedUnpacked = 'C:\\App\\resources\\app.asar.unpacked\\electron\\tray-icon.ico';
  assert.equal(
    resolveWindowIconPath({
      dir: asarDir,
      rootDir: 'C:\\App',
      platform: 'win32',
      exists: (p) => p === expectedUnpacked,
    }),
    expectedUnpacked
  );
  const buildIco = path.join(ROOT_DIR, 'build', 'icon.ico');
  assert.equal(
    resolveWindowIconPath({
      dir: ELECTRON_DIR,
      rootDir: ROOT_DIR,
      platform: 'win32',
      exists: (p) => p === buildIco,
    }),
    buildIco
  );
});
