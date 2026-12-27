const path = require('path');
const fs = require('fs');

const TRAY_ICON_ICO = 'tray-icon.ico';
const TRAY_ICON_FILE = 'tray-icon.png';
const FALLBACK_SIZE = 16;

/** Maps `.../app.asar/...` to `.../app.asar.unpacked/...` so native Win32 APIs read real files. */
function resolveUnpackedDir(dir) {
  return String(dir || '').replace(/app\.asar([\\/]|$)/i, 'app.asar.unpacked$1');
}

function getCandidateDirs(dir) {
  const unpacked = resolveUnpackedDir(dir);
  return unpacked && unpacked !== dir ? [unpacked, dir] : [dir];
}

/**
 * Resolves the bundled tray icon. On Windows, prefers the unpacked multi-DPI `.ico`
 * (16..64px covering 100%-400% scaling) so DPI scaling stays native and razor-sharp;
 * elsewhere prefers `tray-icon.png` (with sibling `tray-icon@2x.png` on HiDPI).
 */
function resolveTrayIconPath({
  dir = __dirname,
  exists = fs.existsSync,
  platform = process.platform,
} = {}) {
  const order =
    platform === 'win32'
      ? [TRAY_ICON_ICO, TRAY_ICON_FILE]
      : [TRAY_ICON_FILE, TRAY_ICON_ICO];
  const dirs = getCandidateDirs(dir);
  for (const name of order) {
    for (const candidateDir of dirs) {
      const candidate = path.join(candidateDir, name);
      if (exists(candidate)) return candidate;
    }
  }
  return '';
}

/** Minimal procedural Bedo face used only if the bundled PNG is missing. */
function buildFallbackTrayBitmap(size = FALLBACK_SIZE) {
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const isEye = y >= 5 && y <= 10 && ((x >= 4 && x <= 6) || (x >= 9 && x <= 11));
      const value = isEye ? 255 : 15;
      buf[idx] = value;
      buf[idx + 1] = value;
      buf[idx + 2] = isEye ? 255 : 18;
      buf[idx + 3] = 255;
    }
  }
  return { buffer: buf, width: size, height: size };
}

function createTrayImage({
  nativeImage,
  dir = __dirname,
  exists = fs.existsSync,
  platform = process.platform,
} = {}) {
  const iconPath = resolveTrayIconPath({ dir, exists, platform });
  if (iconPath) {
    const img = nativeImage.createFromPath(iconPath);
    if (img && !img.isEmpty()) return img;
  }
  const { buffer, width, height } = buildFallbackTrayBitmap();
  return nativeImage.createFromBuffer(buffer, { width, height });
}

function resolveTrayIconInput({
  nativeImage,
  dir = __dirname,
  exists = fs.existsSync,
  platform = process.platform,
} = {}) {
  if (platform === 'win32') {
    for (const candidateDir of getCandidateDirs(dir)) {
      const icoPath = path.join(candidateDir, TRAY_ICON_ICO);
      if (exists(icoPath)) return icoPath;
    }
  }
  return createTrayImage({ nativeImage, dir, exists, platform });
}

function resolveWindowIconPath({
  dir = __dirname,
  rootDir = path.resolve(__dirname, '..'),
  exists = fs.existsSync,
  platform = process.platform,
} = {}) {
  if (platform === 'win32') {
    for (const candidateDir of getCandidateDirs(dir)) {
      const icoPath = path.join(candidateDir, TRAY_ICON_ICO);
      if (exists(icoPath)) return icoPath;
    }
  }
  const fallbacks = [
    path.join(rootDir, 'build', 'icon.ico'),
    path.join(rootDir, 'build', 'icon.png'),
    path.join(rootDir, 'assets', 'icon.ico'),
    path.join(rootDir, 'assets', 'icon.png'),
  ];
  const found = fallbacks.find((p) => exists(p));
  return found || resolveTrayIconPath({ dir, exists, platform }) || undefined;
}

module.exports = {
  TRAY_ICON_ICO,
  TRAY_ICON_FILE,
  resolveUnpackedDir,
  resolveTrayIconPath,
  resolveWindowIconPath,
  buildFallbackTrayBitmap,
  createTrayImage,
  resolveTrayIconInput,
};
