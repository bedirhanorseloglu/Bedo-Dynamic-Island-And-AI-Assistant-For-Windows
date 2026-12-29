#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT_DIR = path.resolve(__dirname, '..');
const QUEUE_DIR = path.resolve(ROOT_DIR, '.growth-queue');
const LEDGER_PATH = path.join(QUEUE_DIR, 'ledger.json');
const PREVIEW_PATH = path.join(QUEUE_DIR, 'preview.md');
const PORT = Number(process.env.GROWTH_UI_PORT) || 4173;

let cachedModules = null;

async function loadGrowthModules() {
  if (cachedModules) return cachedModules;
  const base = path.join(ROOT_DIR, 'tools', 'growth');
  const [channels, draftGenerator, approvalGate, publishers, auditRubric] = await Promise.all([
    import(pathToFileURL(path.resolve(base, 'channels.mjs')).href),
    import(pathToFileURL(path.resolve(base, 'draftGenerator.mjs')).href),
    import(pathToFileURL(path.resolve(base, 'approvalGate.mjs')).href),
    import(pathToFileURL(path.resolve(base, 'publishers.mjs')).href),
    import(pathToFileURL(path.resolve(base, 'auditRubric.mjs')).href),
  ]);
  cachedModules = { channels, draftGenerator, approvalGate, publishers, auditRubric };
  return cachedModules;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error('Request body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readLedgerSafe() {
  if (!fs.existsSync(LEDGER_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf8'));
  } catch {
    return null;
  }
}

function saveLedger(ledger) {
  fs.mkdirSync(QUEUE_DIR, { recursive: true });
  fs.writeFileSync(LEDGER_PATH, JSON.stringify(ledger, null, 2), 'utf8');
}

function mergeChannelMeta(ledger, channelList) {
  const byId = new Map(channelList.map((ch) => [ch.id, ch]));
  if (!ledger || !Array.isArray(ledger.drafts)) {
    return {
      version: null,
      campaignId: null,
      generatedAt: null,
      drafts: [],
      channels: channelList,
    };
  }
  const drafts = ledger.drafts.map((d) => ({
    ...d,
    channelMeta: byId.get(d.channelId) || null,
  }));
  return {
    version: ledger.version || null,
    campaignId: ledger.campaignId || null,
    generatedAt: ledger.generatedAt || null,
    primaryLanguage: ledger.primaryLanguage || 'en',
    supportedLanguages: ledger.supportedLanguages || ['en', 'tr'],
    drafts,
    channels: channelList,
  };
}

const HTML_PAGE = `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Bedo Growth Studio</title>
  <style>
    :root {
      --bg: #0b0d10;
      --surface: #14171d;
      --surface-2: #1c2129;
      --border: #262c36;
      --text: #f3f5f8;
      --muted: #9aa3b2;
      --accent: #3b82f6;
      --accent-hover: #2563eb;
      --green: #22c55e;
      --amber: #f59e0b;
      --red: #ef4444;
      --radius: 14px;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    .container {
      max-width: 1200px;
      margin: 0 auto;
      padding: 28px 20px 64px;
    }
    header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      margin-bottom: 24px;
      padding-bottom: 20px;
      border-bottom: 1px solid var(--border);
    }
    .brand h1 {
      margin: 0;
      font-size: 24px;
      letter-spacing: -0.02em;
    }
    .brand p {
      margin: 4px 0 0;
      color: var(--muted);
      font-size: 14px;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
    }
    input.reviewer {
      background: var(--surface);
      border: 1px solid var(--border);
      color: var(--text);
      border-radius: 10px;
      padding: 9px 12px;
      font-size: 13px;
      width: 150px;
    }
    button {
      border: 1px solid var(--border);
      background: var(--surface-2);
      color: var(--text);
      border-radius: 10px;
      padding: 9px 14px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.15s, border-color 0.15s, opacity 0.15s;
    }
    button:hover:not(:disabled) {
      background: #252c38;
      border-color: #364050;
    }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    button.primary {
      background: var(--accent);
      border-color: var(--accent);
      color: #fff;
    }
    button.primary:hover:not(:disabled) { background: var(--accent-hover); }
    button.approve {
      background: rgba(34, 197, 94, 0.14);
      border-color: rgba(34, 197, 94, 0.38);
      color: #86efac;
    }
    button.approve:hover:not(:disabled) { background: rgba(34, 197, 94, 0.24); }
    button.reject {
      background: rgba(239, 68, 68, 0.12);
      border-color: rgba(239, 68, 68, 0.35);
      color: #fca5a5;
    }
    button.reject:hover:not(:disabled) { background: rgba(239, 68, 68, 0.22); }
    .stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
      gap: 12px;
      margin-bottom: 20px;
    }
    .stat {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 14px 16px;
    }
    .stat .label { font-size: 12px; color: var(--muted); }
    .stat .value { font-size: 24px; font-weight: 600; margin-top: 2px; }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-bottom: 18px;
    }
    .filters { display: flex; flex-wrap: wrap; gap: 8px; }
    .filter-btn {
      padding: 7px 12px;
      font-size: 12px;
      border-radius: 999px;
      background: var(--surface);
    }
    .filter-btn.active {
      background: var(--text);
      color: var(--bg);
      border-color: var(--text);
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
      gap: 16px;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .card-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
    }
    .card-title { margin: 0; font-size: 16px; font-weight: 600; }
    .card-sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
    .badges { display: flex; flex-wrap: wrap; gap: 6px; }
    .badge {
      font-size: 11px;
      font-weight: 600;
      padding: 3px 8px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--surface-2);
      color: var(--muted);
    }
    .badge.status-draft { color: #cbd5e1; }
    .badge.status-approved { color: #86efac; border-color: rgba(34,197,94,0.4); background: rgba(34,197,94,0.12); }
    .badge.status-rejected { color: #fca5a5; border-color: rgba(239,68,68,0.4); background: rgba(239,68,68,0.12); }
    .badge.status-dispatched, .badge.status-handoff_exported { color: #93c5fd; border-color: rgba(59,130,246,0.4); background: rgba(59,130,246,0.12); }
    .badge.risk-low { color: #86efac; }
    .badge.risk-medium { color: #fcd34d; }
    .badge.risk-high { color: #fca5a5; }
    .tabs {
      display: flex;
      gap: 6px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 8px;
    }
    .tab {
      font-size: 12px;
      padding: 4px 10px;
      border-radius: 8px;
      background: transparent;
      border-color: transparent;
      color: var(--muted);
    }
    .tab.active {
      background: var(--surface-2);
      border-color: var(--border);
      color: var(--text);
    }
    .preview-box {
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px;
      font-size: 12.5px;
      white-space: pre-wrap;
      max-height: 220px;
      overflow-y: auto;
      color: #dbe2ec;
    }
    .preview-title {
      font-weight: 600;
      font-size: 13px;
      color: #fff;
      margin-bottom: 4px;
    }
    .card-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: auto;
    }
    .toast {
      position: fixed;
      bottom: 20px;
      right: 20px;
      background: #1e2430;
      border: 1px solid #364050;
      color: var(--text);
      padding: 12px 16px;
      border-radius: 12px;
      font-size: 13px;
      box-shadow: 0 12px 30px rgba(0,0,0,0.45);
      max-width: 420px;
      display: none;
      z-index: 100;
    }
    .audit-panel {
      display: none;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 16px;
      margin-bottom: 20px;
      font-size: 13px;
    }
    .audit-row {
      display: flex;
      gap: 10px;
      padding: 4px 0;
      border-bottom: 1px solid rgba(255,255,255,0.04);
    }
    .audit-row:last-child { border-bottom: none; }
    .ok { color: var(--green); font-weight: 600; }
    .fail { color: var(--red); font-weight: 600; }
    .empty {
      grid-column: 1 / -1;
      text-align: center;
      padding: 48px 20px;
      background: var(--surface);
      border: 1px dashed var(--border);
      border-radius: var(--radius);
      color: var(--muted);
    }
    .notice {
      font-size: 12px;
      color: var(--muted);
      background: rgba(59, 130, 246, 0.08);
      border: 1px solid rgba(59, 130, 246, 0.25);
      padding: 10px 14px;
      border-radius: 10px;
      margin-bottom: 18px;
    }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div class="brand">
        <h1>Bedo Growth Studio</h1>
        <p id="subtitle">18 kanal • İngilizce ana tema + Türkçe destek • Yayın öncesi onay kapısı aktif</p>
      </div>
      <div class="actions">
        <input id="reviewerName" class="reviewer" type="text" value="Bedirhan" placeholder="Onaylayan adı" />
        <button id="auditBtn">Denetim Çalıştır</button>
        <button id="draftBtn" class="primary">Taslakları Yenile</button>
      </div>
    </header>

    <div class="notice">
      Güvenli mod aktif: Bu panel hiçbir içeriği onayınız olmadan dışarı göndermez. Yayınla butonu varsayılan olarak <strong>dry-run</strong> (simülasyon) çalışır; yarı otomatik kanallarda metni tek tıkla kopyalayabilirsiniz.
    </div>

    <div id="auditPanel" class="audit-panel"></div>

    <div class="stats">
      <div class="stat"><div class="label">Toplam Kanal</div><div class="value" id="statTotal">0</div></div>
      <div class="stat"><div class="label">Onay Bekleyen</div><div class="value" id="statDraft">0</div></div>
      <div class="stat"><div class="label">Onaylanan</div><div class="value" id="statApproved">0</div></div>
      <div class="stat"><div class="label">Reddedilen</div><div class="value" id="statRejected">0</div></div>
      <div class="stat"><div class="label">Aktif Sürüm</div><div class="value" id="statVersion">-</div></div>
    </div>

    <div class="toolbar">
      <div class="filters" id="filters">
        <button class="filter-btn active" data-filter="all">Tümü</button>
        <button class="filter-btn" data-filter="draft">Onay Bekleyen</button>
        <button class="filter-btn" data-filter="approved">Onaylanan</button>
        <button class="filter-btn" data-filter="rejected">Reddedilen</button>
        <button class="filter-btn" data-filter="semi_auto">Yarı Otomatik</button>
        <button class="filter-btn" data-filter="api">API / Webhook</button>
      </div>
    </div>

    <div class="grid" id="grid"></div>
  </div>

  <div class="toast" id="toast"></div>

  <script>
    let state = { drafts: [], version: null };
    let activeFilter = 'all';
    const langByChannel = new Map();

    function showToast(msg, isError = false) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.style.borderColor = isError ? 'rgba(239,68,68,0.55)' : '#364050';
      el.style.display = 'block';
      clearTimeout(showToast._t);
      showToast._t = setTimeout(() => { el.style.display = 'none'; }, 3500);
    }

    function escapeHtml(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function getVariant(draft, lang) {
      const v = draft.variants && draft.variants[lang];
      if (!v) return { title: draft.title || '', body: draft.body || '' };
      return v;
    }

    async function api(url, options) {
      const res = await fetch(url, {
        headers: { 'Content-Type': 'application/json' },
        ...options,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'İşlem başarısız');
      return data;
    }

    async function loadState() {
      state = await api('/api/state');
      render();
    }

    function filterDrafts(drafts) {
      if (activeFilter === 'all') return drafts;
      if (activeFilter === 'semi_auto') return drafts.filter(d => (d.channelMeta?.mechanism || d.mechanism) === 'semi_auto');
      if (activeFilter === 'api') return drafts.filter(d => ['api', 'webhook'].includes(d.channelMeta?.mechanism || d.mechanism));
      return drafts.filter(d => d.status === activeFilter);
    }

    function render() {
      const drafts = state.drafts || [];
      document.getElementById('statTotal').textContent = drafts.length;
      document.getElementById('statDraft').textContent = drafts.filter(d => d.status === 'draft' || d.status === 'reviewed').length;
      document.getElementById('statApproved').textContent = drafts.filter(d => d.status === 'approved').length;
      document.getElementById('statRejected').textContent = drafts.filter(d => d.status === 'rejected').length;
      document.getElementById('statVersion').textContent = state.version ? 'v' + state.version : '-';

      const filtered = filterDrafts(drafts);
      const grid = document.getElementById('grid');

      if (!drafts.length) {
        grid.innerHTML = '<div class="empty">Henüz taslak yok. Sağ üstteki <strong>Taslakları Yenile</strong> butonuna tıklayarak 18 kanal için taslak oluşturabilirsin.</div>';
        return;
      }
      if (!filtered.length) {
        grid.innerHTML = '<div class="empty">Bu filtreye uyan kanal yok.</div>';
        return;
      }

      grid.innerHTML = filtered.map((d) => {
        const lang = langByChannel.get(d.channelId) || 'en';
        const variant = getVariant(d, lang);
        const mech = d.channelMeta?.mechanism || d.mechanism || 'semi_auto';
        const risk = d.channelMeta?.spamRisk || 'low';
        const name = d.channelMeta?.name || d.channelId;
        const statusLabel = {
          draft: 'Onay Bekliyor',
          reviewed: 'İncelendi',
          approved: 'Onaylandı',
          rejected: 'Reddedildi',
          dispatched: 'Gönderildi',
          handoff_exported: 'Dışa Aktarıldı',
        }[d.status] || d.status;

        return \`
          <article class="card" data-channel="\${escapeHtml(d.channelId)}">
            <div class="card-head">
              <div>
                <h3 class="card-title">\${escapeHtml(name)}</h3>
                <div class="card-sub">\${escapeHtml(d.channelId)} • \${escapeHtml(mech)}</div>
              </div>
              <div class="badges">
                <span class="badge status-\${escapeHtml(d.status)}">\${escapeHtml(statusLabel)}</span>
                <span class="badge risk-\${escapeHtml(risk)}">Risk: \${escapeHtml(risk)}</span>
              </div>
            </div>

            <div class="tabs">
              <button class="tab \${lang === 'en' ? 'active' : ''}" onclick="setLang('\${escapeHtml(d.channelId)}', 'en')">English (Ana)</button>
              <button class="tab \${lang === 'tr' ? 'active' : ''}" onclick="setLang('\${escapeHtml(d.channelId)}', 'tr')">Türkçe (Destek)</button>
            </div>

            <div>
              \${variant.title ? \`<div class="preview-title">\${escapeHtml(variant.title)}</div>\` : ''}
              <div class="preview-box">\${escapeHtml(variant.body || '')}</div>
            </div>

            <div class="card-actions">
              <button class="approve" onclick="approveChannel('\${escapeHtml(d.channelId)}')" \${d.status === 'approved' ? 'disabled' : ''}>Onayla</button>
              <button class="reject" onclick="rejectChannel('\${escapeHtml(d.channelId)}')" \${d.status === 'rejected' ? 'disabled' : ''}>Reddet</button>
              <button onclick="copyChannel('\${escapeHtml(d.channelId)}')">Metni Kopyala</button>
              <button onclick="dryRunPublish('\${escapeHtml(d.channelId)}')" \${d.status !== 'approved' ? 'disabled' : ''}>Dry-Run Yayınla</button>
            </div>
          </article>
        \`;
      }).join('');
    }

    window.setLang = (channelId, lang) => {
      langByChannel.set(channelId, lang);
      render();
    };

    window.approveChannel = async (channelId) => {
      try {
        const by = document.getElementById('reviewerName').value.trim() || 'Bedirhan';
        await api('/api/approve', { method: 'POST', body: JSON.stringify({ channelId, by }) });
        showToast(channelId + ' onaylandı (' + by + ').');
        await loadState();
      } catch (err) { showToast(err.message, true); }
    };

    window.rejectChannel = async (channelId) => {
      try {
        await api('/api/reject', { method: 'POST', body: JSON.stringify({ channelId, reason: 'Kullanıcı tarafından panelden reddedildi' }) });
        showToast(channelId + ' reddedildi.');
        await loadState();
      } catch (err) { showToast(err.message, true); }
    };

    window.copyChannel = async (channelId) => {
      const draft = (state.drafts || []).find(d => d.channelId === channelId);
      if (!draft) return;
      const lang = langByChannel.get(channelId) || 'en';
      const v = getVariant(draft, lang);
      const text = (v.title ? v.title + '\\n\\n' : '') + (v.body || '');
      try {
        await navigator.clipboard.writeText(text);
        showToast(channelId + ' (' + lang.toUpperCase() + ') metni panoya kopyalandı.');
      } catch {
        showToast('Panoya kopyalanamadı.', true);
      }
    };

    window.dryRunPublish = async (channelId) => {
      try {
        const res = await api('/api/publish', { method: 'POST', body: JSON.stringify({ channelId }) });
        showToast(channelId + ' dry-run tamamlandı: ' + (res.result?.mode || res.result?.status || 'OK'));
      } catch (err) { showToast(err.message, true); }
    };

    document.getElementById('draftBtn').addEventListener('click', async () => {
      const btn = document.getElementById('draftBtn');
      btn.disabled = true;
      btn.textContent = 'Üretiliyor...';
      try {
        const res = await api('/api/draft', { method: 'POST' });
        showToast(res.count + ' kanal için taslaklar yenilendi (v' + res.version + ').');
        await loadState();
      } catch (err) {
        showToast(err.message, true);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Taslakları Yenile';
      }
    });

    document.getElementById('auditBtn').addEventListener('click', async () => {
      try {
        const res = await api('/api/audit');
        const panel = document.getElementById('auditPanel');
        panel.style.display = 'block';
        panel.innerHTML = '<strong>Denetim Sonucu: ' + res.passed + '/' + res.total + ' geçti</strong>' +
          res.checks.map(c => '<div class="audit-row"><span class="' + (c.passed ? 'ok' : 'fail') + '">' + (c.passed ? 'PASS' : 'FAIL') + '</span><span>' + escapeHtml(c.id) + ': ' + escapeHtml(c.detail) + '</span></div>').join('');
        showToast('Denetim tamamlandı: ' + res.passed + '/' + res.total);
      } catch (err) {
        showToast(err.message, true);
      }
    });

    document.querySelectorAll('.filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        activeFilter = btn.dataset.filter;
        render();
      });
    });

    loadState().catch(err => showToast(err.message, true));
  </script>
</body>
</html>`;

async function handleRequest(req, res) {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const mods = await loadGrowthModules();

  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(HTML_PAGE);
  }

  if (req.method === 'GET' && url.pathname === '/api/state') {
    const ledger = readLedgerSafe();
    const channelList = Array.isArray(mods.channels.CHANNELS) ? mods.channels.CHANNELS : [];
    return sendJson(res, 200, mergeChannelMeta(ledger, channelList));
  }

  if (req.method === 'POST' && url.pathname === '/api/draft') {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
    const bundle = await mods.draftGenerator.generateCampaignDrafts({ version: pkg.version });
    const ledger = {
      ...bundle,
      drafts: bundle.drafts.map((d) => ({
        ...d,
        status: d.status || 'draft',
        contentHash: mods.approvalGate.computeDraftHash(d),
      })),
    };
    saveLedger(ledger);
    if (typeof mods.draftGenerator.renderCampaignPreviewMarkdown === 'function') {
      fs.writeFileSync(PREVIEW_PATH, mods.draftGenerator.renderCampaignPreviewMarkdown(ledger), 'utf8');
    }
    return sendJson(res, 200, { ok: true, count: ledger.drafts.length, version: ledger.version });
  }

  if (req.method === 'POST' && url.pathname === '/api/approve') {
    const body = await readJsonBody(req);
    const ledger = readLedgerSafe();
    if (!ledger) return sendJson(res, 404, { error: 'Taslak kuyruğu bulunamadı. Önce taslak oluşturun.' });
    const idx = ledger.drafts.findIndex((d) => d.channelId === body.channelId);
    if (idx === -1) return sendJson(res, 404, { error: 'Kanal bulunamadı: ' + body.channelId });
    const approved = mods.approvalGate.approveDraft(ledger.drafts[idx], {
      approvedBy: String(body.by || 'Bedirhan').trim() || 'Bedirhan',
    });
    ledger.drafts[idx] = approved;
    saveLedger(ledger);
    return sendJson(res, 200, { ok: true, draft: approved });
  }

  if (req.method === 'POST' && url.pathname === '/api/reject') {
    const body = await readJsonBody(req);
    const ledger = readLedgerSafe();
    if (!ledger) return sendJson(res, 404, { error: 'Taslak kuyruğu bulunamadı.' });
    const idx = ledger.drafts.findIndex((d) => d.channelId === body.channelId);
    if (idx === -1) return sendJson(res, 404, { error: 'Kanal bulunamadı: ' + body.channelId });
    const rejected = mods.approvalGate.rejectDraft(ledger.drafts[idx], {
      rejectedBy: String(body.by || 'Bedirhan').trim() || 'Bedirhan',
      reason: String(body.reason || 'Rejected from Growth Studio UI'),
    });
    ledger.drafts[idx] = rejected;
    saveLedger(ledger);
    return sendJson(res, 200, { ok: true, draft: rejected });
  }

  if (req.method === 'POST' && url.pathname === '/api/publish') {
    const body = await readJsonBody(req);
    const ledger = readLedgerSafe();
    if (!ledger) return sendJson(res, 404, { error: 'Taslak kuyruğu bulunamadı.' });
    const draft = ledger.drafts.find((d) => d.channelId === body.channelId);
    if (!draft) return sendJson(res, 404, { error: 'Kanal bulunamadı: ' + body.channelId });
    const result = await mods.publishers.publishDraft(draft, { dryRun: true, confirmLive: false });
    return sendJson(res, 200, { ok: true, result });
  }

  if (req.method === 'GET' && url.pathname === '/api/audit') {
    const report = await mods.auditRubric.runFullAudit({
      planPath: path.join(ROOT_DIR, 'docs', 'growth', 'GROWTH_AUTOMATION_PLAN.md'),
    });
    const checks = report.checks || [];
    const passed = checks.filter((c) => c.passed).length;
    return sendJson(res, 200, { passed, total: checks.length, checks });
  }

  sendJson(res, 404, { error: 'Not found' });
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    sendJson(res, 500, { error: err.message || 'Internal server error' });
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Bedo Growth Studio UI running at http://127.0.0.1:${PORT}`);
});
