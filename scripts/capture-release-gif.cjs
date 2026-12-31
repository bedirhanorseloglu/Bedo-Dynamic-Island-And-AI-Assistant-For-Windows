/**
 * Captures a 1:1 real-app showcase GIF directly from the built Bedo React UI
 * using Electron's native Chromium compositor + gifski (cross-frame palette
 * optimizer, with automatic ffmpeg two-pass palettegen fallback).
 *
 * Usage:
 *   npx electron scripts/capture-release-gif.cjs <version> [outputPath] [--preview-dir <dir>]
 */
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { app, BrowserWindow } = require('electron');

const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');

const rawArgs = process.argv.slice(2);
let previewDir = null;
let lang = 'en';
let appearance = {};
const positional = [];
for (let i = 0; i < rawArgs.length; i++) {
  if (rawArgs[i] === '--preview-dir' && rawArgs[i + 1]) {
    previewDir = path.resolve(rawArgs[++i]);
  } else if (rawArgs[i] === '--lang') {
    lang = rawArgs[++i];
    if (!['tr', 'en'].includes(lang)) throw new Error('Expected --lang tr or en');
  } else if (rawArgs[i] === '--appearance') {
    const settings = JSON.parse(fs.readFileSync(rawArgs[++i], 'utf8'));
    for (const key of ['outfit', 'seasonalOutfits', 'bodyColor', 'eyeColorHex']) {
      if (settings[key] != null) appearance[key] = settings[key];
    }
  } else if (!rawArgs[i].startsWith('--')) {
    positional.push(rawArgs[i]);
  }
}

const VERSION = (positional[0] || require('../package.json').version).replace(/^v/, '');
const OUT_GIF = path.resolve(
  ROOT,
  positional[1] || path.join('release', `bedo-${VERSION}-showcase.gif`)
);

const WIDTH = 880;
const HEIGHT = 480;
const TARGET_FPS = 12;
const SLIDE_DURATION_MS = 4500; // Calm Apple-keynote pacing: 4.5s per slide
const FRAMES_PER_SLIDE = Math.round((SLIDE_DURATION_MS / 1000) * TARGET_FPS); // 54 frames/slide

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      const rel = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
      const fullPath = path.join(rootDir, rel);
      if (!fullPath.startsWith(rootDir) || !fs.existsSync(fullPath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

function resolveGifskiCliPath() {
  try {
    const found = execFileSync('where.exe', ['gifski'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find((s) => s && fs.existsSync(s));
    if (!found) return null;
    // Verify it is the CLI binary (not the Windows GUI app) by checking --version quickly
    const ver = execFileSync(found, ['--version'], {
      encoding: 'utf8',
      timeout: 2500,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return /^gifski\s+\d/i.test(ver) ? found : null;
  } catch {
    return null;
  }
}

function resolveFfmpegPath() {
  if (process.env.FFMPEG_PATH) return path.resolve(process.env.FFMPEG_PATH);
  const out = execFileSync(
    'python',
    ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'],
    { encoding: 'utf8' }
  ).trim();
  if (!out || !fs.existsSync(out)) {
    throw new Error('imageio-ffmpeg binary not found');
  }
  return out;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

app.disableHardwareAcceleration();
// Keep the encoder alive after closing the offscreen renderer.
app.on('window-all-closed', () => {});
app.commandLine.appendSwitch('force-device-scale-factor', '1');

app.whenReady().then(async () => {
  let server = null;
  let win = null;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bedo-gif-'));
  try {
    const started = await startStaticServer(DIST_DIR);
    server = started.server;
    const query = new URLSearchParams({ window: "showcase", version: VERSION, lang, ...appearance });
    if (rawArgs.includes('--readme')) query.set('display', 'desktop');
    const url = `http://127.0.0.1:${started.port}/?${query}`;

    win = new BrowserWindow({
      width: WIDTH,
      height: HEIGHT,
      useContentSize: true,
      show: false,
      frame: false,
      backgroundColor: '#07080b',
      webPreferences: {
        offscreen: true,
        contextIsolation: true,
        backgroundThrottling: false,
      },
    });

    await win.loadURL(url);
    await win.webContents.executeJavaScript('document.fonts ? document.fonts.ready : Promise.resolve()');
    await sleep(500);

    if (previewDir) {
      fs.mkdirSync(previewDir, { recursive: true });
    }

    const { RELEASES } = await import('../src/releases/releasesData.mjs');
    const { getPreviewSlides } = await import('../src/releases/previewCatalog.mjs');
    const expected = getPreviewSlides(RELEASES, VERSION).map(item => item.preset);
    const manifest = await win.webContents.executeJavaScript('window.__SHOWCASE__');
    if (manifest?.version !== VERSION || manifest.langCode !== lang ||
        JSON.stringify(manifest.presets) !== JSON.stringify(expected)) {
      throw new Error('Showcase mismatch. Rebuild dist before capture.');
    }
    const framePaths = [];
    const frameIntervalMs = 1000 / TARGET_FPS;
    let frameIndex = 0;
    const captureStartMs = Date.now();

    for (let slide = 0; slide < expected.length; slide++) {
      await win.webContents.executeJavaScript(`window.__SET_SHOWCASE_SLIDE__(${slide});`);
      await sleep(240);
      const preset = await win.webContents.executeJavaScript("document.querySelector('.wn-player:has(.ris-stage)')?.dataset.preset");
      if (preset !== expected[slide]) throw new Error('Missing scene ' + expected[slide]);
      for (let f = 0; f < FRAMES_PER_SLIDE; f++) {
        const frameStart = Date.now();
        const img = await win.webContents.capturePage();
        const pngBuf = img.toPNG();
        const framePath = path.join(tmpDir, `frame_${String(frameIndex).padStart(4, '0')}.png`);
        fs.writeFileSync(framePath, pngBuf);
        framePaths.push(framePath);
        if (previewDir && f === 12) {
          fs.writeFileSync(path.join(previewDir, `slide_${slide + 1}.png`), pngBuf);
        }
        frameIndex += 1;
        const elapsed = Date.now() - frameStart;
        const remaining = Math.round(frameIntervalMs - elapsed);
        if (remaining > 0) {
          await sleep(remaining);
        }
      }
    }

    // Match playback framerate to actual wall-clock capture rate so playback is 1.0x real-time
    const totalElapsedSec = Math.max(1, (Date.now() - captureStartMs) / 1000);
    win.webContents.stopPainting();
    await new Promise(resolve => {
      win.once('closed', resolve);
      win.close();
    });
    win = null;
    await sleep(250);
    const effectiveFps = Math.max(6, Math.min(TARGET_FPS, +(frameIndex / totalElapsedSec).toFixed(2)));
    const gifskiFps = Math.max(6, Math.round(effectiveFps));

    fs.mkdirSync(path.dirname(OUT_GIF), { recursive: true });
    const gifski = resolveGifskiCliPath();

    if (gifski) {
      execFileSync(
        gifski,
        [
          '--quiet',
          '--fps',
          String(gifskiFps),
          '--width',
          String(WIDTH),
          '--quality',
          '92',
          '--repeat',
          '0',
          '-o',
          OUT_GIF,
          ...framePaths,
        ],
        { stdio: 'inherit' }
      );
      const sizeKb = Math.round(fs.statSync(OUT_GIF).size / 1024);
      console.log(
        `[capture-release-gif] Saved 1:1 gifski showcase GIF -> ${OUT_GIF} (${sizeKb} KB, ${frameIndex} frames @ ${gifskiFps} fps, ${totalElapsedSec.toFixed(1)}s)`
      );
    } else {
      const ffmpeg = resolveFfmpegPath();
      const palettePath = path.join(tmpDir, 'palette.png');
      const inputPattern = path.join(tmpDir, 'frame_%04d.png');

      execFileSync(
        ffmpeg,
        [
          '-y',
          '-framerate',
          String(effectiveFps),
          '-i',
          inputPattern,
          '-vf',
          `scale=${WIDTH}:-1:flags=lanczos,palettegen=max_colors=256:stats_mode=diff`,
          palettePath,
        ],
        { stdio: 'pipe' }
      );

      execFileSync(
        ffmpeg,
        [
          '-y',
          '-framerate',
          String(effectiveFps),
          '-i',
          inputPattern,
          '-i',
          palettePath,
          '-lavfi',
          `scale=${WIDTH}:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=sierra2_4a:diff_mode=rectangle`,
          '-loop',
          '0',
          OUT_GIF,
        ],
        { stdio: 'pipe' }
      );

      const sizeKb = Math.round(fs.statSync(OUT_GIF).size / 1024);
      console.log(
        `[capture-release-gif] Saved 1:1 ffmpeg showcase GIF -> ${OUT_GIF} (${sizeKb} KB, ${frameIndex} frames @ ${effectiveFps} fps, ${totalElapsedSec.toFixed(1)}s)`
      );
    }
  } finally {
    try { win?.destroy(); } catch {}
    try { server?.close(); } catch {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
  setImmediate(() => app.quit());
}).catch((err) => {
  console.error('[capture-release-gif] FAILED:', err);
  app.exit(1);
});
