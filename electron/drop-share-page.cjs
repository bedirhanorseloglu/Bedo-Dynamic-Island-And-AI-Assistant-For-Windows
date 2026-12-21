const { normalizeLanguage } = require('./i18n.cjs');

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function resolveEyeColorHex(appearance) {
  const raw = typeof appearance?.eyeColorHex === 'string' ? appearance.eyeColorHex.trim() : '';
  return HEX_COLOR_RE.test(raw) ? raw : '#ffffff';
}

function safeJsonForScript(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function getMobileLabels(lang) {
  const isTr = normalizeLanguage(lang) === 'tr';
  if (isTr) {
    return {
      langAttr: 'tr',
      fileUnit: 'dosya',
      sendToPc: "+ PC'ye Gönder",
      sendHint: 'Fotoğraf, video veya dosya seç',
      emptyTitle: 'Henüz dosya yok',
      emptySub: 'PC’de dosya sürükle veya aşağıdan gönder.',
      open: 'Aç',
      download: 'İndir',
      sending: 'Gönderiliyor',
      sent: 'Gönderildi',
      errorPrefix: 'Hata: ',
      uploadFailed: 'Yüklenemedi',
      failedCount: '{count} dosya gönderilemedi',
      retry: 'Tekrar dene',
      liveConnected: 'Canlı bağlı',
      reconnecting: 'Yeniden bağlanıyor…',
    };
  }
  return {
    langAttr: 'en',
    fileUnit: 'files',
    sendToPc: '+ Send to PC',
    sendHint: 'Choose photos, videos, or files',
    emptyTitle: 'No files yet',
    emptySub: 'Drop a file on PC or send one below.',
    open: 'Open',
    download: 'Download',
    sending: 'Sending',
    sent: 'Sent',
    errorPrefix: 'Error: ',
    uploadFailed: 'Upload failed',
    failedCount: '{count} file(s) failed',
    retry: 'Retry',
    liveConnected: 'Live',
    reconnecting: 'Reconnecting…',
  };
}

function renderMobileHtml(token, initialFiles = [], lang = 'tr', appearance = {}) {
  const labels = getMobileLabels(lang);
  const eyeColorHex = resolveEyeColorHex(appearance);
  const safeInitial = initialFiles.map(({ id, name, size, ext, isImage, source, addedAt }) => ({
    id,
    name,
    size,
    ext,
    isImage,
    source,
    addedAt,
  }));

  return `<!doctype html>
<html lang="${labels.langAttr}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <meta name="theme-color" content="#05070c" />
  <title>Bedo Drop</title>
  <style>
    :root {
      color-scheme: dark;
      --eye-color: ${eyeColorHex};
      --accent: #49daca;
      --surface: linear-gradient(145deg, rgba(255,255,255,0.11) 0%, rgba(255,255,255,0.03) 50%, rgba(255,255,255,0.06) 100%);
      --border: rgba(255,255,255,0.16);
      --border-strong: rgba(255,255,255,0.24);
    }
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    @keyframes fadeSlide {
      from { opacity: 0; transform: translateY(8px) scale(0.985); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    @keyframes roboBlink {
      0%, 92%, 100% { transform: scaleY(1); }
      96% { transform: scaleY(0.08); }
    }
    @keyframes roboFloat {
      0%, 100% { transform: translateY(0); }
      50% { transform: translateY(-1.5px); }
    }
    @keyframes pulseDot {
      0%, 100% { opacity: 0.65; transform: scale(1); }
      50% { opacity: 1; transform: scale(1.2); }
    }
    html, body {
      margin: 0;
      min-height: 100dvh;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI", Roboto, sans-serif;
      background:
        radial-gradient(62% 45% at 15% 8%, rgba(56, 189, 248, 0.20), transparent 65%),
        radial-gradient(58% 42% at 88% 18%, rgba(73, 218, 202, 0.18), transparent 62%),
        radial-gradient(65% 50% at 50% 96%, rgba(129, 140, 248, 0.14), transparent 65%),
        #05070c;
      color: #f4f7fb;
      overflow-x: hidden;
      -webkit-font-smoothing: antialiased;
    }
    body {
      padding:
        calc(14px + env(safe-area-inset-top, 0px))
        calc(16px + env(safe-area-inset-right, 0px))
        calc(124px + env(safe-area-inset-bottom, 0px))
        calc(16px + env(safe-area-inset-left, 0px));
    }
    .wrap { max-width: 480px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
    .hdr {
      display: flex; align-items: center; justify-content: space-between;
      padding: 10px 14px;
      border-radius: 22px;
      background: var(--surface);
      backdrop-filter: blur(20px) saturate(170%);
      -webkit-backdrop-filter: blur(20px) saturate(170%);
      border: 1px solid var(--border-strong);
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.28), 0 12px 30px rgba(0,0,0,0.34);
      animation: fadeSlide 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
    }
    .hdr-left { display: flex; align-items: center; gap: 11px; min-width: 0; }
    .robo-eyes {
      display: inline-flex; align-items: center; gap: 6px; padding: 7px 11px;
      border-radius: 999px;
      background: linear-gradient(160deg, rgba(255,255,255,0.12), rgba(255,255,255,0.03));
      border: 1px solid rgba(255,255,255,0.2);
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.24);
      animation: roboFloat 3.4s ease-in-out infinite;
      flex-shrink: 0;
    }
    .robo-eye {
      width: 6.5px; height: 13px; border-radius: 99px;
      background: var(--eye-color);
      box-shadow: 0 0 8px color-mix(in srgb, var(--eye-color) 65%, transparent);
      animation: roboBlink 4.8s ease-in-out infinite;
      transition: height 0.2s ease, background 0.2s ease, box-shadow 0.2s ease;
    }
    .robo-eyes.is-happy .robo-eye {
      height: 5.5px;
      background: var(--accent);
      box-shadow: 0 0 12px rgba(73, 218, 202, 0.85);
    }
    .hdr-title-group { min-width: 0; }
    .hdr-title { font-size: 16.5px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.15; }
    .hdr-sub {
      display: flex; align-items: center; gap: 5px;
      font-size: 11px; color: rgba(255,255,255,0.58); margin-top: 2px;
    }
    .live-dot {
      width: 6px; height: 6px; border-radius: 50%;
      background: var(--accent);
      box-shadow: 0 0 8px rgba(73, 218, 202, 0.8);
      animation: pulseDot 2.2s ease-in-out infinite;
    }
    .live-dot.is-offline { background: #fbbf24; box-shadow: none; animation: none; }
    .count-pill {
      font-size: 11.5px; font-weight: 600; padding: 5px 11px; border-radius: 999px;
      background: linear-gradient(160deg, rgba(255,255,255,0.12), rgba(255,255,255,0.03));
      border: 1px solid var(--border);
      color: rgba(255,255,255,0.88);
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }
    .list { display: flex; flex-direction: column; gap: 11px; }
    .file-card {
      background: var(--surface);
      backdrop-filter: blur(20px) saturate(165%);
      -webkit-backdrop-filter: blur(20px) saturate(165%);
      border: 1px solid var(--border);
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.22), 0 12px 28px rgba(0,0,0,0.36);
      border-radius: 20px;
      overflow: hidden;
      content-visibility: auto;
      contain-intrinsic-size: auto 76px;
      animation: fadeSlide 0.24s cubic-bezier(0.22, 1, 0.36, 1) both;
    }
    .preview-wrap {
      width: 100%; max-height: 260px; overflow: hidden;
      background: rgba(0,0,0,0.28);
      border-bottom: 1px solid rgba(255,255,255,0.08);
      display: flex; align-items: center; justify-content: center;
    }
    .preview-wrap img { width: 100%; max-height: 260px; object-fit: contain; display: block; }
    .file-body { display: flex; align-items: center; gap: 11px; padding: 12px 13px; }
    .file-icon {
      width: 38px; height: 38px; border-radius: 12px; flex-shrink: 0;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      background: rgba(255,255,255,0.07);
      border: 1px solid rgba(255,255,255,0.12);
      color: rgba(255,255,255,0.82);
      font-size: 9px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase;
    }
    .file-icon svg { width: 17px; height: 17px; stroke: currentColor; fill: none; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
    .meta { min-width: 0; flex: 1; }
    .name { font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; letter-spacing: -0.01em; }
    .sub { font-size: 11.5px; color: rgba(255,255,255,0.55); margin-top: 2px; font-variant-numeric: tabular-nums; }
    .actions { display: flex; align-items: center; gap: 7px; flex-shrink: 0; }
    .btn {
      text-decoration: none; font-size: 12.5px; font-weight: 600;
      padding: 8px 13px; border-radius: 999px;
      border: none; cursor: pointer; font-family: inherit;
      transition: transform 0.14s ease, opacity 0.14s ease, background 0.16s ease;
    }
    .btn:active { transform: scale(0.95); }
    .btn-ghost {
      background: linear-gradient(160deg, rgba(255,255,255,0.14), rgba(255,255,255,0.05));
      border: 1px solid rgba(255,255,255,0.18);
      color: #ffffff;
    }
    .btn-primary {
      background: linear-gradient(180deg, #ffffff 0%, #e5edf7 100%);
      border: 1px solid rgba(255,255,255,0.6);
      box-shadow: 0 4px 12px rgba(0,0,0,0.22);
      color: #06090f;
    }
    .empty {
      text-align: center; padding: 44px 20px;
      background: linear-gradient(145deg, rgba(255,255,255,0.07), rgba(255,255,255,0.02));
      border-radius: 22px;
      border: 1px solid rgba(255,255,255,0.11);
      color: rgba(255,255,255,0.78);
    }
    .empty-title { font-size: 15px; font-weight: 600; letter-spacing: -0.01em; }
    .empty-sub { font-size: 12.5px; color: rgba(255,255,255,0.5); margin-top: 5px; }
    .dock {
      position: fixed;
      left: 0; right: 0; bottom: 0;
      padding:
        12px
        calc(16px + env(safe-area-inset-right, 0px))
        calc(14px + env(safe-area-inset-bottom, 0px))
        calc(16px + env(safe-area-inset-left, 0px));
      background: linear-gradient(180deg, rgba(5,7,12,0) 0%, rgba(5,7,12,0.78) 38%, rgba(5,7,12,0.92) 100%);
      pointer-events: none;
    }
    .dock-inner { max-width: 480px; margin: 0 auto; pointer-events: auto; }
    .upload-card {
      position: relative;
      display: block;
      width: 100%;
      overflow: hidden;
      background: linear-gradient(145deg, rgba(73, 218, 202, 0.18) 0%, rgba(255, 255, 255, 0.06) 55%, rgba(56, 189, 248, 0.14) 100%);
      backdrop-filter: blur(22px) saturate(180%);
      -webkit-backdrop-filter: blur(22px) saturate(180%);
      border: 1px solid rgba(126, 234, 224, 0.36);
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.32), 0 14px 34px rgba(0,0,0,0.48);
      border-radius: 22px;
      padding: 14px 16px;
      text-align: center;
      cursor: pointer;
      transition: transform 0.14s ease, border-color 0.18s ease, background 0.18s ease;
    }
    .upload-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .upload-card:active { transform: scale(0.985); border-color: rgba(126, 234, 224, 0.65); }
    .upload-label { font-size: 15px; font-weight: 700; color: #b7f7f0; letter-spacing: -0.01em; }
    .upload-hint { font-size: 11.5px; color: rgba(255,255,255,0.62); margin-top: 2px; }
    .status {
      font-size: 12px; color: rgba(255,255,255,0.82); margin-top: 6px;
      font-variant-numeric: tabular-nums;
      display: none;
    }
    .status.is-visible { display: block; }
    .status.is-error { color: #fca5a5; }
    .progress-track {
      height: 3px; width: 100%; border-radius: 999px;
      background: rgba(255,255,255,0.14);
      margin-top: 8px; overflow: hidden; display: none;
    }
    .progress-track.is-visible { display: block; }
    .progress-fill {
      height: 100%; width: 0%;
      border-radius: 999px;
      background: linear-gradient(90deg, #49daca, #38bdf8);
      transition: width 0.12s linear;
    }
    .retry-btn {
      margin-top: 8px;
      padding: 6px 12px;
      font-size: 12px;
      font-weight: 600;
      border-radius: 999px;
      border: 1px solid rgba(252,165,165,0.45);
      background: rgba(239,68,68,0.18);
      color: #fee2e2;
      display: none;
    }
    .retry-btn.is-visible { display: inline-block; }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
      }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="hdr">
      <div class="hdr-left">
        <div id="roboEyes" class="robo-eyes" aria-hidden="true">
          <span class="robo-eye"></span>
          <span class="robo-eye"></span>
        </div>
        <div class="hdr-title-group">
          <div class="hdr-title">Bedo Drop</div>
          <div class="hdr-sub">
            <span id="liveDot" class="live-dot" aria-hidden="true"></span>
            <span id="liveLabel">${labels.liveConnected}</span>
          </div>
        </div>
      </div>
      <span id="countPill" class="count-pill">${safeInitial.length} ${labels.fileUnit}</span>
    </header>

    <main id="list" class="list"></main>
  </div>

  <div class="dock">
    <div class="dock-inner">
      <label class="upload-card" role="button" tabindex="0" id="uploadTrigger">
        <input id="fileInput" type="file" multiple hidden />
        <div class="upload-label">${labels.sendToPc}</div>
        <div id="uploadHint" class="upload-hint">${labels.sendHint}</div>
        <div id="status" class="status" aria-live="polite"></div>
        <div id="progressTrack" class="progress-track" aria-hidden="true">
          <div id="progressFill" class="progress-fill"></div>
        </div>
        <button id="retryBtn" class="retry-btn" type="button">${labels.retry}</button>
      </label>
    </div>
  </div>

  <script>
    const TOKEN = ${safeJsonForScript(token)};
    const INITIAL_FILES = ${safeJsonForScript(safeInitial)};
    const UI = ${safeJsonForScript(labels)};
    const listEl = document.getElementById('list');
    const countEl = document.getElementById('countPill');
    const statusEl = document.getElementById('status');
    const hintEl = document.getElementById('uploadHint');
    const progressTrackEl = document.getElementById('progressTrack');
    const progressFillEl = document.getElementById('progressFill');
    const retryBtn = document.getElementById('retryBtn');
    const inputEl = document.getElementById('fileInput');
    const triggerEl = document.getElementById('uploadTrigger');
    const liveDotEl = document.getElementById('liveDot');
    const liveLabelEl = document.getElementById('liveLabel');
    let failedQueue = [];
    let pollTimer = null;
    let isUploading = false;

    function fmt(b) {
      const n = Number(b) || 0;
      if (n < 1024) return n + ' B';
      if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
      if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
      return (n / 1073741824).toFixed(2) + ' GB';
    }

    function esc(s) {
      return String(s || '').replace(/[&<>"]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
    }

    function canPreviewInline(ext) {
      return ['.pdf', '.txt', '.md', '.json', '.csv', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.mp4', '.mp3'].includes((ext || '').toLowerCase());
    }

    function fileIconSvg(ext) {
      const e = (ext || '').toLowerCase();
      if (['.mp4', '.mov', '.webm', '.mkv'].includes(e)) {
        return '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/></svg>';
      }
      if (['.mp3', '.wav', '.m4a', '.flac', '.ogg'].includes(e)) {
        return '<svg viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
      }
      if (['.zip', '.rar', '.7z', '.tar', '.gz'].includes(e)) {
        return '<svg viewBox="0 0 24 24"><path d="M4 7h16v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7z"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M12 11v4"/></svg>';
      }
      return '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>';
    }

    function createCardElement(f) {
      const card = document.createElement('article');
      card.className = 'file-card';
      card.dataset.id = f.id;
      card.dataset.sig = f.id + ':' + f.size + ':' + f.name;
      const inlineUrl = '/s/' + TOKEN + '/f/' + encodeURIComponent(f.id) + '?inline=1';
      const dlUrl = '/s/' + TOKEN + '/f/' + encodeURIComponent(f.id);
      const preview = f.isImage
        ? '<a class="preview-wrap" href="' + inlineUrl + '" target="_blank" rel="noopener"><img src="' + inlineUrl + '" alt="" loading="lazy" /></a>'
        : '';
      const icon = f.isImage
        ? ''
        : '<div class="file-icon" aria-hidden="true">' + fileIconSvg(f.ext) + '</div>';
      const viewBtn = canPreviewInline(f.ext)
        ? '<a class="btn btn-ghost" href="' + inlineUrl + '" target="_blank" rel="noopener">' + UI.open + '</a>'
        : '';
      const extLabel = f.ext ? esc(f.ext.replace('.', '').toUpperCase()) + ' · ' : '';
      card.innerHTML =
        preview +
        '<div class="file-body">' +
          icon +
          '<div class="meta"><div class="name">' + esc(f.name) + '</div><div class="sub">' + extLabel + fmt(f.size) + '</div></div>' +
          '<div class="actions">' + viewBtn + '<a class="btn btn-primary" href="' + dlUrl + '">' + UI.download + '</a></div>' +
        '</div>';
      return card;
    }

    function renderFiles(items) {
      const list = Array.isArray(items) ? items : [];
      countEl.textContent = list.length + ' ' + UI.fileUnit;

      if (!list.length) {
        listEl.innerHTML = '<div class="empty"><div class="empty-title">' + esc(UI.emptyTitle) + '</div><div class="empty-sub">' + esc(UI.emptySub) + '</div></div>';
        return;
      }

      const emptyNode = listEl.querySelector('.empty');
      if (emptyNode) emptyNode.remove();

      const existing = new Map();
      Array.from(listEl.children).forEach((el) => {
        if (el.dataset && el.dataset.id) existing.set(el.dataset.id, el);
      });

      const keepIds = new Set();
      list.forEach((f, idx) => {
        keepIds.add(f.id);
        const sig = f.id + ':' + f.size + ':' + f.name;
        let card = existing.get(f.id);
        if (!card || card.dataset.sig !== sig) {
          const nextCard = createCardElement(f);
          if (card) {
            listEl.replaceChild(nextCard, card);
          } else {
            listEl.insertBefore(nextCard, listEl.children[idx] || null);
          }
          card = nextCard;
        } else if (listEl.children[idx] !== card) {
          listEl.insertBefore(card, listEl.children[idx] || null);
        }
      });

      existing.forEach((el, id) => {
        if (!keepIds.has(id)) el.remove();
      });
    }

    function setConnectionState(online) {
      liveDotEl.classList.toggle('is-offline', !online);
      liveLabelEl.textContent = online ? UI.liveConnected : UI.reconnecting;
    }

    async function refresh() {
      if (document.hidden) return;
      try {
        const res = await fetch('/s/' + TOKEN + '/list');
        if (!res.ok) {
          setConnectionState(false);
          return;
        }
        const data = await res.json();
        setConnectionState(true);
        renderFiles(data.files || []);
      } catch {
        setConnectionState(false);
      }
    }

    function startPollingFallback() {
      if (pollTimer) return;
      pollTimer = setInterval(refresh, 3000);
    }

    function stopPollingFallback() {
      if (!pollTimer) return;
      clearInterval(pollTimer);
      pollTimer = null;
    }

    function connectEvents() {
      if (typeof EventSource === 'undefined') {
        startPollingFallback();
        return;
      }
      const es = new EventSource('/s/' + TOKEN + '/events');
      es.addEventListener('files', (ev) => {
        try {
          const data = JSON.parse(ev.data);
          setConnectionState(true);
          stopPollingFallback();
          renderFiles(data.files || []);
        } catch {}
      });
      es.onopen = () => {
        setConnectionState(true);
        stopPollingFallback();
      };
      es.onerror = () => {
        setConnectionState(false);
        startPollingFallback();
      };
    }

    function setStatus(text, opts = {}) {
      statusEl.textContent = text || '';
      statusEl.classList.toggle('is-visible', Boolean(text));
      statusEl.classList.toggle('is-error', Boolean(opts.error));
      hintEl.style.display = text ? 'none' : '';
      retryBtn.classList.toggle('is-visible', Boolean(opts.showRetry));
    }

    function setProgress(pct, visible) {
      progressTrackEl.classList.toggle('is-visible', Boolean(visible));
      progressFillEl.style.width = Math.max(0, Math.min(100, pct)) + '%';
    }

    function uploadFileWithProgress(file, onProgress) {
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/s/' + TOKEN + '/upload');
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');
        xhr.setRequestHeader('X-Filename', encodeURIComponent(file.name));
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && typeof onProgress === 'function') {
            onProgress(ev.loaded, ev.total);
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve();
          } else {
            reject(new Error('HTTP ' + xhr.status));
          }
        };
        xhr.onerror = () => reject(new Error(UI.uploadFailed));
        xhr.onabort = () => reject(new Error(UI.uploadFailed));
        xhr.send(file);
      });
    }

    async function uploadBatch(files) {
      if (isUploading || !files.length) return;
      isUploading = true;
      failedQueue = [];
      let succeeded = 0;

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setProgress(0, true);
        setStatus(UI.sending + ' (' + (i + 1) + '/' + files.length + ') · 0%');
        try {
          await uploadFileWithProgress(file, (loaded, total) => {
            const pct = total > 0 ? Math.round((loaded / total) * 100) : 0;
            setProgress(pct, true);
            setStatus(UI.sending + ' (' + (i + 1) + '/' + files.length + ') · ' + pct + '%');
          });
          succeeded += 1;
        } catch {
          failedQueue.push(file);
        }
      }

      isUploading = false;
      setProgress(100, false);

      if (failedQueue.length > 0) {
        setStatus(UI.failedCount.replace('{count}', String(failedQueue.length)), {
          error: true,
          showRetry: true,
        });
      } else if (succeeded > 0) {
        setStatus(UI.sent);
        const eyes = document.getElementById('roboEyes');
        if (eyes) {
          eyes.classList.add('is-happy');
          setTimeout(() => eyes.classList.remove('is-happy'), 1200);
        }
        setTimeout(() => {
          if (!isUploading && failedQueue.length === 0) setStatus('');
        }, 2200);
      }
      refresh();
    }

    inputEl.addEventListener('change', () => {
      const files = Array.from(inputEl.files || []);
      inputEl.value = '';
      uploadBatch(files);
    });

    retryBtn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const retryFiles = failedQueue.slice();
      uploadBatch(retryFiles);
    });

    triggerEl.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        inputEl.click();
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refresh();
    });

    renderFiles(INITIAL_FILES);
    connectEvents();
  </script>
</body>
</html>`;
}

module.exports = {
  renderMobileHtml,
  resolveEyeColorHex,
  getMobileLabels,
};
