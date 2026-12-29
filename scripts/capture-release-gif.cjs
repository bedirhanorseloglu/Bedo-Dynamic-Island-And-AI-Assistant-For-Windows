/**
 * Captures a 1:1 real-app showcase GIF directly from the built Bedo React UI
 * using Electron's native Chromium compositor + ffmpeg two-pass palettegen.
 *
 * Usage: npx electron scripts/capture-release-gif.cjs <version> [outputPath]
 */
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { app, BrowserWindow } = require('electron');

const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const VERSION = process.argv[2] || '1.0.15';
const OUT_GIF = path.resolve(
  ROOT,
  process.argv[3] || path.join('release', `bedo-${VERSION}-showcase.gif`)
);

const WIDTH = 760;
const HEIGHT = 420;
const FPS = 16;
const SLIDE_COUNT = 4;
const FRAMES_PER_SLIDE = 44; // ~2.75s per slide -> ~11s smooth showcase loop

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

function resolveFfmpegPath() {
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

app.whenReady().then(async () => {
  let server = null;
  let win = null;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bedo-gif-'));
  try {
    const started = await startStaticServer(DIST_DIR);
    server = started.server;
    const url = `http://127.0.0.1:${started.port}/?window=showcase`;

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
    await sleep(450);

    let frameIndex = 0;
    for (let slide = 0; slide < SLIDE_COUNT; slide++) {
      await win.webContents.executeJavaScript(`window.__SET_SHOWCASE_SLIDE__(${slide});`);
      for (let f = 0; f < FRAMES_PER_SLIDE; f++) {
        await sleep(Math.round(1000 / FPS));
        const img = await win.webContents.capturePage();
        const framePath = path.join(tmpDir, `frame_${String(frameIndex).padStart(4, '0')}.png`);
        fs.writeFileSync(framePath, img.toPNG());
        frameIndex += 1;
      }
    }

    fs.mkdirSync(path.dirname(OUT_GIF), { recursive: true });
    const ffmpeg = resolveFfmpegPath();
    const palettePath = path.join(tmpDir, 'palette.png');
    const inputPattern = path.join(tmpDir, 'frame_%04d.png');

    execFileSync(
      ffmpeg,
      [
        '-y',
        '-framerate',
        String(FPS),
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
        String(FPS),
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
    console.log(`[capture-release-gif] Saved 1:1 showcase GIF -> ${OUT_GIF} (${sizeKb} KB, ${frameIndex} frames)`);
  } finally {
    try { win?.destroy(); } catch {}
    try { server?.close(); } catch {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    app.exit(0);
  }
}).catch((err) => {
  console.error('[capture-release-gif] FAILED:', err);
  app.exit(1);
});
