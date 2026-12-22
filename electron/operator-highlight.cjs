const HIGHLIGHT_WINDOW_PADDING_DIP = 48;
const MIN_HIGHLIGHT_WIDTH_DIP = 128;
const MIN_HIGHLIGHT_HEIGHT_DIP = 112;

const ROBO_BODY_PALETTE = Object.freeze({
  Cloud: { hex: '#f4f4f5', rgb: '255, 255, 255' },
  Mint: { hex: '#6ee7b7', rgb: '110, 231, 183' },
  Sky: { hex: '#7dd3fc', rgb: '125, 211, 252' },
  Rose: { hex: '#f9a8d4', rgb: '249, 168, 212' },
  Classic: { hex: '#4b5563', rgb: '148, 163, 184' },
  Night: { hex: '#27272a', rgb: '82, 82, 91' },
  Blue: { hex: '#3b82f6', rgb: '59, 130, 246' },
  Purple: { hex: '#8b5cf6', rgb: '139, 92, 246' },
  Pink: { hex: '#ec4899', rgb: '236, 72, 153' },
  Gold: { hex: '#f59e0b', rgb: '245, 158, 11' },
});

const VALID_ROBO_OUTFITS = new Set([
  'None',
  'Crown',
  'Halo',
  'Party hat',
  'Beanie',
  'Sunglasses',
  'Bowtie',
]);

function resolveHighlightAppearance(settings = {}) {
  const rawOutfit = typeof settings?.outfit === 'string' ? settings.outfit.trim() : '';
  const candidateOutfit = !rawOutfit || rawOutfit === 'Best' ? 'None' : rawOutfit;
  const outfit = VALID_ROBO_OUTFITS.has(candidateOutfit) ? candidateOutfit : 'None';
  const bodyColor =
    settings?.bodyColor && Object.prototype.hasOwnProperty.call(ROBO_BODY_PALETTE, settings.bodyColor)
      ? settings.bodyColor
      : 'Night';
  const palette = ROBO_BODY_PALETTE[bodyColor] || ROBO_BODY_PALETTE.Night;
  const rawEye = typeof settings?.eyeColorHex === 'string' ? settings.eyeColorHex.trim() : '';
  const eyeColorHex = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(rawEye)
    ? rawEye
    : '#ffffff';

  return {
    outfit,
    bodyColor,
    bodyHex: palette.hex,
    bodyRgb: palette.rgb,
    eyeColorHex,
  };
}

function convertPhysicalRectToDip(rect, screenApi) {
  const numericRect = {
    x: Number(rect.x),
    y: Number(rect.y),
    width: Math.max(1, Number(rect.width)),
    height: Math.max(1, Number(rect.height)),
  };

  if (screenApi && typeof screenApi.screenToDipRect === 'function') {
    try {
      const converted = screenApi.screenToDipRect.length === 1
        ? screenApi.screenToDipRect(numericRect)
        : screenApi.screenToDipRect(null, numericRect);
      if (
        converted &&
        Number.isFinite(Number(converted.x)) &&
        Number.isFinite(Number(converted.y)) &&
        Number.isFinite(Number(converted.width)) &&
        Number.isFinite(Number(converted.height))
      ) {
        return {
          x: Number(converted.x),
          y: Number(converted.y),
          width: Number(converted.width),
          height: Number(converted.height),
        };
      }
    } catch {}
  }

  if (screenApi && typeof screenApi.screenToDipPoint === 'function') {
    try {
      const topLeft = screenApi.screenToDipPoint({ x: numericRect.x, y: numericRect.y });
      const bottomRight = screenApi.screenToDipPoint({
        x: numericRect.x + numericRect.width,
        y: numericRect.y + numericRect.height,
      });
      if (
        topLeft &&
        bottomRight &&
        Number.isFinite(Number(topLeft.x)) &&
        Number.isFinite(Number(topLeft.y)) &&
        Number.isFinite(Number(bottomRight.x)) &&
        Number.isFinite(Number(bottomRight.y))
      ) {
        return {
          x: Number(topLeft.x),
          y: Number(topLeft.y),
          width: Math.max(1, Number(bottomRight.x) - Number(topLeft.x)),
          height: Math.max(1, Number(bottomRight.y) - Number(topLeft.y)),
        };
      }
    } catch {}
  }

  if (screenApi && typeof screenApi.getDisplayNearestPoint === 'function') {
    try {
      const display = screenApi.getDisplayNearestPoint({ x: numericRect.x, y: numericRect.y });
      const scale = Number(display?.scaleFactor);
      if (Number.isFinite(scale) && scale > 0) {
        return {
          x: numericRect.x / scale,
          y: numericRect.y / scale,
          width: Math.max(1, numericRect.width / scale),
          height: Math.max(1, numericRect.height / scale),
        };
      }
    } catch {}
  }

  return numericRect;
}

function convertPhysicalPointToDip(point, screenApi) {
  const numericPoint = {
    x: Number(point.x),
    y: Number(point.y),
  };

  if (screenApi && typeof screenApi.screenToDipPoint === 'function') {
    try {
      const converted = screenApi.screenToDipPoint(numericPoint);
      if (
        converted &&
        Number.isFinite(Number(converted.x)) &&
        Number.isFinite(Number(converted.y))
      ) {
        return {
          x: Number(converted.x),
          y: Number(converted.y),
        };
      }
    } catch {}
  }

  if (screenApi && typeof screenApi.getDisplayNearestPoint === 'function') {
    try {
      const display = screenApi.getDisplayNearestPoint(numericPoint);
      const scale = Number(display?.scaleFactor);
      if (Number.isFinite(scale) && scale > 0) {
        return {
          x: numericPoint.x / scale,
          y: numericPoint.y / scale,
        };
      }
    } catch {}
  }

  return numericPoint;
}

function computeHighlightDipBounds(highlight, screenApi, padding = 18) {
  if (!highlight || typeof highlight !== 'object') return null;
  const pad = Number.isFinite(Number(padding)) ? Math.max(0, Number(padding)) : 18;
  const rect = highlight.rect;
  const point = highlight.point;

  if (
    rect &&
    typeof rect === 'object' &&
    Number.isFinite(Number(rect.x)) &&
    Number.isFinite(Number(rect.y)) &&
    Number.isFinite(Number(rect.width)) &&
    Number.isFinite(Number(rect.height))
  ) {
    const dipRect = convertPhysicalRectToDip(rect, screenApi);
    return {
      x: Math.round(dipRect.x - pad),
      y: Math.round(dipRect.y - pad),
      width: Math.max(1, Math.round(dipRect.width + pad * 2)),
      height: Math.max(1, Math.round(dipRect.height + pad * 2)),
    };
  }

  if (
    point &&
    typeof point === 'object' &&
    Number.isFinite(Number(point.x)) &&
    Number.isFinite(Number(point.y))
  ) {
    const dipPoint = convertPhysicalPointToDip(point, screenApi);
    const pointBoxHalf = 16;
    return {
      x: Math.round(dipPoint.x - pointBoxHalf - pad),
      y: Math.round(dipPoint.y - pointBoxHalf - pad),
      width: Math.max(1, Math.round(pointBoxHalf * 2 + pad * 2)),
      height: Math.max(1, Math.round(pointBoxHalf * 2 + pad * 2)),
    };
  }

  return null;
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeScriptJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function buildHighlightHtml({ label = '', strategy = 'uia', action = 'click', appearance = null } = {}) {
  const safeLabel = escapeHtml(String(label || '').trim().slice(0, 48));
  const safeStrategy = escapeHtml(String(strategy || 'uia'));
  const safeAction = escapeHtml(String(action || 'click'));
  const resolved = resolveHighlightAppearance(appearance || {});
  const safeOutfit = escapeHtml(resolved.outfit);
  const safeBodyColor = escapeHtml(resolved.bodyColor);
  const safeBodyHex = escapeHtml(resolved.bodyHex);
  const safeBodyRgb = escapeHtml(resolved.bodyRgb);
  const safeEyeHex = escapeHtml(resolved.eyeColorHex);

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body, * {
    pointer-events: none !important;
    user-select: none;
    -webkit-user-select: none;
  }
  html, body, .ring-root {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: transparent !important;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  .ring-root {
    position: relative;
    box-sizing: border-box;
    --bedo-eye: ${safeEyeHex};
    --bedo-body-hex: ${safeBodyHex};
    --bedo-body-rgb: ${safeBodyRgb};
  }
  .ring-frame {
    position: absolute;
    left: 48px;
    top: 48px;
    width: calc(100% - 96px);
    height: calc(100% - 96px);
    box-sizing: border-box;
    border-radius: 12px;
    border: 1.5px solid rgba(255, 255, 255, 0.78);
    background: rgba(var(--bedo-body-rgb, 82, 82, 91), 0.08);
    box-shadow:
      0 0 0 1px rgba(10, 14, 23, 0.36),
      0 0 16px rgba(var(--bedo-body-rgb, 82, 82, 91), 0.28),
      inset 0 0 10px rgba(255, 255, 255, 0.08);
    animation: bedoRingSettle 720ms cubic-bezier(0.22, 1, 0.36, 1) infinite alternate;
  }
  .ring-label {
    position: absolute;
    left: 48px;
    top: 18px;
    max-width: calc(100% - 24px);
    padding: 2px 9px;
    border-radius: 999px;
    background: rgba(12, 15, 22, 0.84);
    border: 1px solid rgba(255, 255, 255, 0.2);
    color: rgba(255, 255, 255, 0.95);
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.015em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
  }
  .ring-label.is-hidden {
    display: none;
  }
  .click-ripple {
    position: absolute;
    left: 0;
    top: 0;
    width: 34px;
    height: 34px;
    margin-left: -17px;
    margin-top: -17px;
    border-radius: 50%;
    border: 2px solid var(--bedo-eye, #ffffff);
    box-shadow: 0 0 10px var(--bedo-eye, #ffffff);
    opacity: 0;
    transform: scale(0.35);
  }
  .click-ripple.is-pulsing {
    animation: bedoClickPulse 440ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }
  .click-ripple.is-pulsing.is-double {
    animation: bedoClickPulse 270ms cubic-bezier(0.22, 1, 0.36, 1) 2 forwards;
  }
  .orb {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 42px;
    height: 28px;
    transform: translate3d(-21px, -14px, 0);
    border-radius: 16px 16px 8px 8px;
    background: linear-gradient(155deg, rgba(24, 28, 38, 0.96) 0%, rgba(10, 12, 19, 0.96) 100%);
    border: 1.5px solid rgba(255, 255, 255, 0.36);
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    will-change: transform;
    overflow: visible;
    box-shadow:
      0 6px 16px rgba(0, 0, 0, 0.45),
      0 0 14px rgba(var(--bedo-body-rgb, 82, 82, 91), 0.3);
    transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .orb[data-body-color]:not([data-body-color="Night"]) {
    background: linear-gradient(160deg, rgba(var(--bedo-body-rgb), 0.92) 0%, rgba(12, 15, 24, 0.95) 72%);
    border-color: rgba(var(--bedo-body-rgb), 0.78);
  }
  .orb-visor {
    position: absolute;
    inset: 4px 5px;
    border-radius: 11px 11px 6px 6px;
    background: rgba(5, 7, 12, 0.56);
    z-index: 1;
  }
  .orb[data-body-color="Night"] .orb-visor {
    background: rgba(4, 6, 10, 0.35);
  }
  .eye {
    position: relative;
    z-index: 2;
    width: 5.5px;
    height: 9px;
    border-radius: 50%;
    background: var(--bedo-eye, #ffffff);
    box-shadow: 0 0 8px var(--bedo-eye, #ffffff);
  }
  .orb-outfit {
    position: absolute;
    display: none;
    z-index: 3;
  }
  .orb[data-outfit="Crown"] .orb-outfit-crown,
  .orb[data-outfit="Halo"] .orb-outfit-halo,
  .orb[data-outfit="Party hat"] .orb-outfit-party,
  .orb[data-outfit="Beanie"] .orb-outfit-beanie,
  .orb[data-outfit="Sunglasses"] .orb-outfit-sunglasses,
  .orb[data-outfit="Bowtie"] .orb-outfit-bowtie {
    display: block;
  }
  .orb-outfit-crown { top: -11px; left: 50%; transform: translateX(-50%); width: 22px; height: 11px; }
  .orb-outfit-halo { top: -10px; left: 50%; transform: translateX(-50%); width: 24px; height: 9px; }
  .orb-outfit-party { top: -12px; left: 50%; transform: translateX(-50%); width: 16px; height: 12px; }
  .orb-outfit-beanie { top: -6px; left: 50%; transform: translateX(-50%); width: 28px; height: 10px; }
  .orb-outfit-sunglasses { top: 7px; left: 50%; transform: translateX(-50%); width: 32px; height: 11px; }
  .orb-outfit-bowtie { bottom: -5px; left: 50%; transform: translateX(-50%); width: 16px; height: 8px; }
  @keyframes bedoRingSettle {
    0% { transform: scale(1.025); opacity: 0.8; }
    100% { transform: scale(1); opacity: 1; }
  }
  @keyframes bedoClickPulse {
    0% { transform: scale(0.35); opacity: 0.92; }
    100% { transform: scale(1.65); opacity: 0; }
  }
</style>
</head>
<body>
  <div class="ring-root" id="ring-root" data-strategy="${safeStrategy}" data-action="${safeAction}">
    <div class="ring-frame" id="ring-frame"></div>
    <div class="click-ripple" id="click-ripple"></div>
    <div class="orb" id="bedo-orb" data-body-color="${safeBodyColor}" data-outfit="${safeOutfit}">
      <span class="orb-visor"></span>
      <svg class="orb-outfit orb-outfit-crown" viewBox="0 0 22 11" fill="none"><polygon points="2,10 2,3 7,7 11,1 15,7 20,3 20,10" fill="#fbbf24" stroke="#fde047" stroke-width="1.2" stroke-linejoin="round"/></svg>
      <svg class="orb-outfit orb-outfit-halo" viewBox="0 0 24 9" fill="none"><ellipse cx="12" cy="4.5" rx="10" ry="2.8" stroke="#fde047" stroke-width="2"/></svg>
      <svg class="orb-outfit orb-outfit-party" viewBox="0 0 16 12" fill="none"><polygon points="2,11 8,1 14,11" fill="#a855f7" stroke="#f472b6" stroke-width="1.2" stroke-linejoin="round"/></svg>
      <svg class="orb-outfit orb-outfit-beanie" viewBox="0 0 28 10" fill="none"><path d="M2 9 C2 1, 26 1, 26 9 Z" fill="#f97316"/></svg>
      <span class="eye"></span>
      <span class="eye"></span>
      <svg class="orb-outfit orb-outfit-sunglasses" viewBox="0 0 32 11" fill="none"><rect x="1" y="1" width="12" height="9" rx="2.5" fill="rgba(10,12,18,0.94)" stroke="#e2e8f0" stroke-width="1.3"/><rect x="19" y="1" width="12" height="9" rx="2.5" fill="rgba(10,12,18,0.94)" stroke="#e2e8f0" stroke-width="1.3"/><line x1="13" y1="5" x2="19" y2="5" stroke="#e2e8f0" stroke-width="1.4"/></svg>
      <svg class="orb-outfit orb-outfit-bowtie" viewBox="0 0 16 8" fill="none"><polygon points="1,1 8,4 1,7" fill="#f43f5e"/><polygon points="15,1 8,4 15,7" fill="#f43f5e"/><circle cx="8" cy="4" r="1.6" fill="#fda4af"/></svg>
    </div>
    <div class="ring-label${safeLabel ? '' : ' is-hidden'}" id="ring-label">${safeLabel}</div>
  </div>
  <script>
    (function () {
      var root = document.getElementById('ring-root');
      var frame = document.getElementById('ring-frame');
      var labelEl = document.getElementById('ring-label');
      var orb = document.getElementById('bedo-orb');
      var ripple = document.getElementById('click-ripple');

      window.__updateBedoHighlight = function (payload) {
        if (!payload || !root) return;
        root.dataset.strategy = String(payload.strategy || 'uia');
        root.dataset.action = String(payload.action || 'click');

        var app = payload.appearance || {};
        if (app.eyeColorHex) root.style.setProperty('--bedo-eye', String(app.eyeColorHex));
        if (app.bodyHex) root.style.setProperty('--bedo-body-hex', String(app.bodyHex));
        if (app.bodyRgb) root.style.setProperty('--bedo-body-rgb', String(app.bodyRgb));
        if (orb) {
          orb.dataset.bodyColor = String(app.bodyColor || 'Night');
          orb.dataset.outfit = String(app.outfit || 'None');
        }

        var f = payload.frame || {};
        var fx = Number.isFinite(f.left) ? f.left : 48;
        var fy = Number.isFinite(f.top) ? f.top : 48;
        var fw = Number.isFinite(f.width) ? Math.max(8, f.width) : 32;
        var fh = Number.isFinite(f.height) ? Math.max(8, f.height) : 32;
        if (frame) {
          frame.style.left = fx + 'px';
          frame.style.top = fy + 'px';
          frame.style.width = fw + 'px';
          frame.style.height = fh + 'px';
        }

        var winW = Number.isFinite(payload.windowWidth) ? payload.windowWidth : window.innerWidth || 128;
        var winH = Number.isFinite(payload.windowHeight) ? payload.windowHeight : window.innerHeight || 112;
        var text = String(payload.label || '').trim().slice(0, 48);
        if (labelEl) {
          if (text) {
            labelEl.textContent = text;
            labelEl.classList.remove('is-hidden');
            var lx = Math.max(8, Math.min(fx, Math.max(8, winW - 104)));
            var ly = fy >= 28 ? (fy - 22) : Math.min(winH - 22, fy + fh + 6);
            labelEl.style.left = lx + 'px';
            labelEl.style.top = Math.max(4, ly) + 'px';
          } else {
            labelEl.textContent = '';
            labelEl.classList.add('is-hidden');
          }
        }

        var pt = payload.point || {};
        var px = Number.isFinite(pt.x) ? pt.x : (fx + fw / 2);
        var py = Number.isFinite(pt.y) ? pt.y : (fy + fh / 2);
        var destX = Math.round(px - 21);
        var destY = Math.round(py - 14);
        if (orb) {
          var startX = destX - 10;
          var startY = destY - 8;
          var prevTransition = orb.style.transition;
          orb.style.left = '0px';
          orb.style.top = '0px';
          orb.style.transition = 'none';
          orb.style.transform = 'translate3d(' + startX + 'px,' + startY + 'px,0)';
          void orb.offsetWidth;
          orb.style.transition = prevTransition || 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
          orb.style.transform = 'translate3d(' + destX + 'px,' + destY + 'px,0)';
        }

        var act = String(payload.action || '').toLowerCase();
        var isClick = act === 'click' || act === 'double_click' || act === 'right_click';
        if (ripple) {
          ripple.classList.remove('is-pulsing', 'is-double');
          if (isClick) {
            ripple.style.left = Math.round(px) + 'px';
            ripple.style.top = Math.round(py) + 'px';
            void ripple.offsetWidth;
            ripple.classList.add('is-pulsing');
            if (act === 'double_click') {
              ripple.classList.add('is-double');
            }
          }
        }
      };
    })();
  </script>
</body>
</html>`;
}

class OperatorHighlightController {
  constructor({ BrowserWindow, screen, getSettingsFn, defaultDurationMs = 950 } = {}) {
    this._BrowserWindow = BrowserWindow || null;
    this._screen = screen || null;
    this._getSettingsFn = getSettingsFn || (() => ({}));
    this._defaultDurationMs = Number.isFinite(Number(defaultDurationMs))
      ? Math.max(100, Number(defaultDurationMs))
      : 950;
    this._win = null;
    this._hideTimer = null;
    this._ready = false;
    this._pendingPayload = null;
  }

  _getSettingsSafe() {
    try {
      return this._getSettingsFn?.() || {};
    } catch {
      return {};
    }
  }

  pruneDestroyed() {
    if (!this._win || this._win.isDestroyed?.()) {
      this._win = null;
      this._ready = false;
      this._pendingPayload = null;
    }
  }

  getNativeHwnd() {
    const win = this._win;
    if (!win || win.isDestroyed?.() || typeof win.getNativeWindowHandle !== 'function') return 0;
    try {
      const buf = win.getNativeWindowHandle();
      if (!buf || buf.length < 4) return 0;
      const val = buf.length >= 8 ? Number(buf.readBigInt64LE(0)) : Number(buf.readInt32LE(0));
      return Number.isFinite(val) && val > 0 ? val : 0;
    } catch {
      return 0;
    }
  }

  _ensureWindow(bounds) {
    if (!this._BrowserWindow) return null;
    if (this._win && !this._win.isDestroyed?.()) {
      return this._win;
    }

    this._ready = false;
    this._pendingPayload = null;

    const win = new this._BrowserWindow({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      transparent: true,
      frame: false,
      resizable: false,
      movable: false,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      show: false,
      alwaysOnTop: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    try { win.setAlwaysOnTop?.(true, 'screen-saver'); } catch {}
    try { win.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true }); } catch {}
    try { win.setIgnoreMouseEvents?.(true); } catch {}
    try { win.setContentProtection?.(true); } catch {}
    win.on?.('closed', () => {
      if (this._win === win) {
        this._win = null;
        this._ready = false;
        this._pendingPayload = null;
      }
    });

    if (win.webContents && typeof win.webContents.once === 'function') {
      win.webContents.once('did-finish-load', () => {
        if (this._win !== win || win.isDestroyed?.()) return;
        this._ready = true;
        if (this._pendingPayload) {
          const pending = this._pendingPayload;
          this._pendingPayload = null;
          this._flushUpdate(win, pending);
        }
      });
    } else if (win.webContents && typeof win.webContents.executeJavaScript === 'function') {
      this._ready = true;
    }

    this._win = win;

    const baseHtml = buildHighlightHtml({ appearance: this._getSettingsSafe() });
    try {
      win.loadURL?.(`data:text/html;charset=utf-8,${encodeURIComponent(baseHtml)}`);
    } catch {}

    return win;
  }

  _flushUpdate(win, payload) {
    if (!win || win.isDestroyed?.()) return;
    const exec = win.webContents?.executeJavaScript;
    if (typeof exec !== 'function') return;
    try {
      const result = exec.call(
        win.webContents,
        `window.__updateBedoHighlight && window.__updateBedoHighlight(${escapeScriptJson(payload)});`,
        true
      );
      if (result && typeof result.catch === 'function') {
        result.catch(() => {});
      }
    } catch {}
  }

  _buildPayload(msg, winBounds) {
    const appearance = resolveHighlightAppearance(this._getSettingsSafe());
    const rect = msg?.rect;
    const point = msg?.point;

    let frameDip;
    if (
      rect &&
      typeof rect === 'object' &&
      Number.isFinite(Number(rect.x)) &&
      Number.isFinite(Number(rect.y)) &&
      Number.isFinite(Number(rect.width)) &&
      Number.isFinite(Number(rect.height))
    ) {
      const converted = convertPhysicalRectToDip(rect, this._screen);
      frameDip = {
        left: Math.round(converted.x - winBounds.x),
        top: Math.round(converted.y - winBounds.y),
        width: Math.max(8, Math.round(converted.width)),
        height: Math.max(8, Math.round(converted.height)),
      };
    } else {
      const convertedPt = (
        point &&
        typeof point === 'object' &&
        Number.isFinite(Number(point.x)) &&
        Number.isFinite(Number(point.y))
      )
        ? convertPhysicalPointToDip(point, this._screen)
        : { x: winBounds.x + winBounds.width / 2, y: winBounds.y + winBounds.height / 2 };
      frameDip = {
        left: Math.round(convertedPt.x - 16 - winBounds.x),
        top: Math.round(convertedPt.y - 16 - winBounds.y),
        width: 32,
        height: 32,
      };
    }

    let pointDip;
    if (
      point &&
      typeof point === 'object' &&
      Number.isFinite(Number(point.x)) &&
      Number.isFinite(Number(point.y))
    ) {
      const convertedPt = convertPhysicalPointToDip(point, this._screen);
      pointDip = {
        x: Math.round(convertedPt.x - winBounds.x),
        y: Math.round(convertedPt.y - winBounds.y),
      };
    } else {
      pointDip = {
        x: Math.round(frameDip.left + frameDip.width / 2),
        y: Math.round(frameDip.top + frameDip.height / 2),
      };
    }

    return {
      label: String(msg?.label || ''),
      strategy: String(msg?.strategy || 'uia'),
      action: String(msg?.action || 'click'),
      appearance,
      frame: frameDip,
      point: pointDip,
      windowWidth: winBounds.width,
      windowHeight: winBounds.height,
    };
  }

  show(msg) {
    const paddedBounds = computeHighlightDipBounds(msg, this._screen, HIGHLIGHT_WINDOW_PADDING_DIP);
    if (!paddedBounds) return null;

    const winBounds = { ...paddedBounds };
    if (winBounds.width < MIN_HIGHLIGHT_WIDTH_DIP) {
      const extraW = MIN_HIGHLIGHT_WIDTH_DIP - winBounds.width;
      winBounds.x -= Math.floor(extraW / 2);
      winBounds.width = MIN_HIGHLIGHT_WIDTH_DIP;
    }
    if (winBounds.height < MIN_HIGHLIGHT_HEIGHT_DIP) {
      const extraH = MIN_HIGHLIGHT_HEIGHT_DIP - winBounds.height;
      winBounds.y -= Math.floor(extraH / 2);
      winBounds.height = MIN_HIGHLIGHT_HEIGHT_DIP;
    }

    if (this._hideTimer) {
      clearTimeout(this._hideTimer);
      this._hideTimer = null;
    }

    const win = this._ensureWindow(winBounds);
    if (win) {
      try { win.setIgnoreMouseEvents?.(true); } catch {}
      try { win.setBounds?.(winBounds); } catch {}

      if (typeof win.webContents?.executeJavaScript === 'function') {
        const payload = this._buildPayload(msg, winBounds);
        if (this._ready) {
          this._pendingPayload = null;
          this._flushUpdate(win, payload);
        } else {
          this._pendingPayload = payload;
        }
      }

      try { win.showInactive?.(); } catch {}

      const durationMs = Number.isFinite(Number(msg.duration_ms ?? msg.durationMs))
        ? Math.max(80, Number(msg.duration_ms ?? msg.durationMs))
        : this._defaultDurationMs;

      this._hideTimer = setTimeout(() => {
        this._hideTimer = null;
        this.hide();
      }, durationMs);
    }

    return winBounds;
  }

  hide() {
    if (this._hideTimer) {
      clearTimeout(this._hideTimer);
      this._hideTimer = null;
    }
    this._pendingPayload = null;
    if (this._win && !this._win.isDestroyed?.()) {
      try { this._win.hide?.(); } catch {}
    }
  }

  destroy() {
    this.hide();
    if (this._win && !this._win.isDestroyed?.()) {
      try { this._win.destroy?.(); } catch {}
    }
    this._win = null;
    this._ready = false;
    this._pendingPayload = null;
  }
}

module.exports = {
  OperatorHighlightController,
  buildHighlightHtml,
  computeHighlightDipBounds,
  convertPhysicalPointToDip,
  convertPhysicalRectToDip,
  resolveHighlightAppearance,
};
