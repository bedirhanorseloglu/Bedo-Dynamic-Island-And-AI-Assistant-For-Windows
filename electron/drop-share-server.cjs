const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');

const MIME_MAP = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.zip': 'application/zip',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp']);

function getMimeType(filePath) {
  const ext = path.extname(String(filePath || '')).toLowerCase();
  return MIME_MAP[ext] || 'application/octet-stream';
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function sanitizeFilename(rawName) {
  const base = path.basename(String(rawName || '').trim() || 'upload.bin');
  const cleaned = base
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/^\.+/, '')
    .trim();
  const safe = cleaned || `upload_${Date.now()}.bin`;
  return safe.length > 140 ? safe.slice(0, 140) : safe;
}

function detectLanIp() {
  const interfaces = os.networkInterfaces();
  const candidates = [];
  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!Array.isArray(addrs)) continue;
    const isVirtual = /vethernet|wsl|hyper-v|vmware|virtualbox|loopback|docker/i.test(name);
    for (const addr of addrs) {
      if (!addr || addr.family !== 'IPv4' || addr.internal) continue;
      let score = 0;
      if (!isVirtual) score += 100;
      if (/wi-fi|wlan|wireless|ethernet/i.test(name)) score += 30;
      if (addr.address.startsWith('192.168.')) score += 20;
      else if (addr.address.startsWith('10.')) score += 15;
      else if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(addr.address)) score += 10;
      candidates.push({ address: addr.address, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.address || '127.0.0.1';
}

const { renderMobileHtml } = require('./drop-share-page.cjs');

class DropShareServer extends EventEmitter {
  constructor(options = {}) {
    super();
    this.uploadDir = options.uploadDir || path.join(os.tmpdir(), 'bedo-drop');
    this.preferredPort = options.port ?? 4343;
    this.maxFiles = options.maxFiles || 20;
    this.maxUploadBytes = options.maxUploadBytes || 200 * 1024 * 1024;
    this.getLanguage = typeof options.getLanguage === 'function' ? options.getLanguage : () => options.language || 'tr';
    this.getAppearance = typeof options.getAppearance === 'function' ? options.getAppearance : () => options.appearance || {};
    this.token = crypto.randomBytes(3).toString('hex');
    this.files = [];
    this.server = null;
    this.port = 0;
    this._sseClients = new Set();
    this._sseHeartbeat = null;
  }

  _serializePublicFiles() {
    return this.getFiles().map(({ id, name, size, ext, isImage, source, addedAt }) => ({
      id,
      name,
      size,
      ext,
      isImage,
      source,
      addedAt,
    }));
  }

  _broadcastFiles() {
    if (!this._sseClients.size) return;
    const payload = `event: files\ndata: ${JSON.stringify({ files: this._serializePublicFiles() })}\n\n`;
    for (const clientRes of this._sseClients) {
      try {
        clientRes.write(payload);
      } catch {
        this._sseClients.delete(clientRes);
      }
    }
  }

  emit(eventName, ...args) {
    const result = super.emit(eventName, ...args);
    if (eventName === 'change') {
      this._broadcastFiles();
    }
    return result;
  }

  getFiles() {
    return this.files.filter((item) => fs.existsSync(item.path));
  }

  addFile(filePath, source = 'pc') {
    if (!filePath || typeof filePath !== 'string') return null;
    const resolved = path.resolve(filePath);
    let stat;
    try {
      stat = fs.statSync(resolved);
    } catch {
      return null;
    }
    if (!stat.isFile()) return null;

    const existing = this.files.find((f) => f.path === resolved);
    if (existing) {
      existing.size = stat.size;
      existing.addedAt = Date.now();
      this.emit('change', this.getFiles());
      return existing;
    }

    const ext = path.extname(resolved).toLowerCase();
    const entry = {
      id: crypto.randomBytes(4).toString('hex'),
      name: path.basename(resolved),
      path: resolved,
      size: stat.size,
      ext,
      mime: getMimeType(resolved),
      isImage: IMAGE_EXTS.has(ext),
      addedAt: Date.now(),
      source,
    };

    this.files = [entry, ...this.files].slice(0, this.maxFiles);
    this.emit('change', this.getFiles());
    return entry;
  }

  addFiles(paths = [], source = 'pc') {
    const added = [];
    for (const p of paths) {
      const item = this.addFile(p, source);
      if (item) added.push(item);
    }
    return added;
  }

  removeFile(id) {
    const prevLen = this.files.length;
    this.files = this.files.filter((f) => f.id !== id);
    if (this.files.length !== prevLen) {
      this.emit('change', this.getFiles());
      return true;
    }
    return false;
  }

  clearFiles() {
    this.files = [];
    this.emit('change', []);
  }

  getStatus() {
    const running = Boolean(this.server && this.server.listening);
    const lanIp = detectLanIp();
    return {
      running,
      lanIp,
      port: this.port,
      token: this.token,
      url: running ? `http://${lanIp}:${this.port}/s/${this.token}` : '',
    };
  }

  _uniqueUploadPath(safeName) {
    fs.mkdirSync(this.uploadDir, { recursive: true });
    const ext = path.extname(safeName);
    const stem = ext ? safeName.slice(0, -ext.length) : safeName;
    let candidate = path.join(this.uploadDir, safeName);
    let idx = 1;
    while (fs.existsSync(candidate)) {
      candidate = path.join(this.uploadDir, `${stem}-${idx}${ext}`);
      idx += 1;
    }
    return candidate;
  }

  _handleRequest(req, res) {
    const reqUrl = String(req.url || '/').split('?')[0];
    const prefix = `/s/${this.token}`;

    if (reqUrl !== prefix && !reqUrl.startsWith(`${prefix}/`)) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: 'Forbidden' }));
    }

    const subPath = reqUrl.slice(prefix.length) || '/';

    if (req.method === 'GET' && subPath === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(renderMobileHtml(this.token, this.getFiles(), this.getLanguage(), this.getAppearance()));
    }

    if (req.method === 'GET' && subPath === '/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write(`event: files\ndata: ${JSON.stringify({ files: this._serializePublicFiles() })}\n\n`);
      this._sseClients.add(res);
      const cleanup = () => this._sseClients.delete(res);
      req.on('close', cleanup);
      res.on('error', cleanup);
      return;
    }

    if (req.method === 'GET' && subPath === '/list') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ ok: true, files: this._serializePublicFiles() }));
    }

    if (req.method === 'GET' && subPath.startsWith('/f/')) {
      const fileId = decodeURIComponent(subPath.slice(3));
      const item = this.getFiles().find((f) => f.id === fileId);
      if (!item) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'Not found' }));
      }
      const stat = fs.statSync(item.path);
      const encodedName = encodeURIComponent(item.name).replace(/'/g, '%27');
      const isInline = /[?&]inline=1(?:&|$)/.test(String(req.url || ''));
      const disposition = isInline ? 'inline' : 'attachment';
      res.writeHead(200, {
        'Content-Type': item.mime || 'application/octet-stream',
        'Content-Length': stat.size,
        'Content-Disposition': `${disposition}; filename*=UTF-8''${encodedName}`,
      });
      const stream = fs.createReadStream(item.path);
      stream.on('error', () => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
      return stream.pipe(res);
    }

    if (req.method === 'POST' && subPath === '/upload') {
      const contentLength = Number(req.headers['content-length'] || 0);
      if (contentLength > this.maxUploadBytes) {
        res.writeHead(413, { 'Content-Type': 'application/json', Connection: 'close' });
        return res.end(JSON.stringify({ ok: false, error: 'File too large' }), () => {
          try { req.destroy(); } catch {}
        });
      }
      let rawHeaderName = req.headers['x-filename'] || 'upload.bin';
      try {
        rawHeaderName = decodeURIComponent(String(rawHeaderName));
      } catch {}
      const safeName = sanitizeFilename(rawHeaderName);
      const destPath = this._uniqueUploadPath(safeName);
      this.emit('phone-upload-start', {
        name: safeName,
        size: contentLength > 0 ? contentLength : 0,
        ext: path.extname(safeName).toLowerCase(),
      });
      const out = fs.createWriteStream(destPath);
      let received = 0;
      let aborted = false;

      const unlinkAsyncSafe = () => {
        try { if (fs.existsSync(destPath)) fs.unlinkSync(destPath); } catch {}
      };

      const failAndCleanup = (code, msg) => {
        if (aborted) return;
        aborted = true;
        out.once('close', unlinkAsyncSafe);
        out.destroy();
        if (!res.headersSent) {
          res.writeHead(code, { 'Content-Type': 'application/json', Connection: 'close' });
          res.end(JSON.stringify({ ok: false, error: msg }), () => {
            try { req.destroy(); } catch {}
          });
        }
      };

      req.on('data', (chunk) => {
        if (aborted) return;
        received += chunk.length;
        if (received > this.maxUploadBytes) {
          req.pause();
          failAndCleanup(413, 'File too large');
          return;
        }
        out.write(chunk);
      });

      req.on('end', () => {
        if (aborted) return;
        out.end(() => {
          const entry = this.addFile(destPath, 'phone');
          if (entry) {
            this.emit('phone-upload', entry);
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, file: entry }));
        });
      });

      req.on('error', () => failAndCleanup(400, 'Upload aborted'));
      out.on('error', () => failAndCleanup(500, 'Write failed'));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Not found' }));
  }

  async start() {
    if (this.server && this.server.listening) {
      return this.getStatus();
    }
    const tryListen = (portToTry) =>
      new Promise((resolve, reject) => {
        const srv = http.createServer((req, res) => this._handleRequest(req, res));
        srv.once('error', (err) => {
          reject(err);
        });
        srv.listen(portToTry, '0.0.0.0', () => {
          this.server = srv;
          const addr = srv.address();
          this.port = typeof addr === 'object' && addr ? addr.port : portToTry;
          if (!this._sseHeartbeat) {
            this._sseHeartbeat = setInterval(() => {
              for (const clientRes of this._sseClients) {
                try {
                  clientRes.write(': ping\n\n');
                } catch {
                  this._sseClients.delete(clientRes);
                }
              }
            }, 25000);
            this._sseHeartbeat.unref?.();
          }
          resolve(this.getStatus());
        });
      });

    try {
      return await tryListen(this.preferredPort);
    } catch {
      return await tryListen(0);
    }
  }

  async stop() {
    if (this._sseHeartbeat) {
      clearInterval(this._sseHeartbeat);
      this._sseHeartbeat = null;
    }
    for (const clientRes of this._sseClients) {
      try { clientRes.end(); } catch {}
    }
    this._sseClients.clear();
    if (!this.server) return this.getStatus();
    const srv = this.server;
    this.server = null;
    this.port = 0;
    return new Promise((resolve) => {
      try {
        srv.closeAllConnections?.();
        srv.close(() => resolve(this.getStatus()));
      } catch {
        resolve(this.getStatus());
      }
    });
  }
}

module.exports = {
  DropShareServer,
  detectLanIp,
  sanitizeFilename,
  formatBytes,
  getMimeType,
};
