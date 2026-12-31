const mobileStyles = require('./drop-share-styles.cjs');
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
      fileUnit: 'dosya', files: 'Dosyalar', phone: 'Telefon', pc: 'Bilgisayar',
      sendToPc: "+ PC'ye Gönder",
      sendHint: 'Fotoğraf, video veya dosya seç',
      emptyTitle: 'Henüz dosya yok',
      emptySub: 'Bilgisayarında adaya bir dosya bırak veya telefonundan gönder.',
      open: 'Aç',
      download: 'İndir',
      sending: 'Gönderiliyor',
      sent: 'Gönderildi',
      errorPrefix: 'Hata: ',
      uploadFailed: 'Yüklenemedi',
      failedCount: '{count} dosya gönderilemedi',
      retry: 'Tekrar dene',
      liveConnected: 'Bağlandı',
      reconnecting: 'Yeniden bağlanıyor…',
    };
  }
  return {
    langAttr: 'en',
    fileUnit: 'files', files: 'Files', phone: 'Phone', pc: 'Computer',
    sendToPc: '+ Send to PC',
    sendHint: 'Choose photos, videos, or files',
    emptyTitle: 'No files yet',
    emptySub: 'Drop a file onto the island on your computer or send one from your phone.',
    open: 'Open',
    download: 'Download',
    sending: 'Sending',
    sent: 'Sent',
    errorPrefix: 'Error: ',
    uploadFailed: 'Upload failed',
    failedCount: '{count} file(s) failed',
    retry: 'Retry',
    liveConnected: 'Connected',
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
  <meta name="theme-color" media="(prefers-color-scheme: light)" content="#f2f4f8" />
  <meta name="theme-color" content="#101216" />
  <title>Bedo Drop</title>
  <style>:root { --eye-color: ${eyeColorHex}; }
${mobileStyles}</style>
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
    </header>
    <div class="section-title"><h1>${labels.files}</h1>
      <span id="countPill" class="count-pill">${safeInitial.length}</span>
    </div>

    <main id="list" class="list"></main>
  </div>

  <div class="dock">
    <div class="dock-inner">
      <input id="fileInput" type="file" multiple hidden />
      <button class="upload-card" type="button" id="uploadTrigger">
        <span class="upload-label">${labels.sendToPc}</span>
      </button>
      <div id="uploadHint" class="upload-hint">${labels.sendHint}</div>
      <div id="status" class="status" aria-live="polite"></div>
      <div id="progressTrack" class="progress-track" aria-hidden="true">
        <div id="progressFill" class="progress-fill"></div>
      </div>
      <button id="retryBtn" class="retry-btn" type="button">${labels.retry}</button>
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
    let statusTimer, eyesTimer;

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
      const previewable = f.isImage || canPreviewInline(f.ext);
      const icon = f.isImage
        ? '<img src="' + inlineUrl + '" alt="" loading="lazy" />'
        : fileIconSvg(f.ext);
      const source = f.source === 'phone' ? UI.phone : UI.pc;
      const body = '<span class="file-icon" aria-hidden="true">' + icon + '</span>' +
        '<span class="meta"><b class="name" dir="auto">' + esc(f.name) + '</b>' +
        '<span class="sub">' + fmt(f.size) + ' · ' + source + '</span></span>';
      const title = esc(f.name);
      card.innerHTML = (previewable
        ? '<a class="file-body" aria-label="' + UI.open + ' ' + title + '" href="' + inlineUrl + '" target="_blank" rel="noopener">' + body + '</a>'
        : '<div class="file-body">' + body + '</div>') +
        '<a class="download" href="' + dlUrl + '" aria-label="' + UI.download + ' ' + title + '" title="' + UI.download + '">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg></a>';
      return card;
    }

    function renderFiles(items) {
      const list = Array.isArray(items) ? items : [];
      countEl.textContent = String(list.length);

      if (!list.length) {
        if (listEl.querySelector('.empty')) return;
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
      clearTimeout(statusTimer);
      clearTimeout(eyesTimer);
      document.getElementById('roboEyes').classList.remove('is-happy');
      triggerEl.disabled = true;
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
      triggerEl.disabled = false;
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
          eyesTimer = setTimeout(() => eyes.classList.remove('is-happy'), 1200);
        }
        statusTimer = setTimeout(() => {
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

    triggerEl.addEventListener('click', () => inputEl.click());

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
