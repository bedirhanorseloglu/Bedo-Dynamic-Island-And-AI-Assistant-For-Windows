const { EventEmitter } = require('events');
const { spawn: defaultSpawn } = require('child_process');
const { randomUUID } = require('crypto');
const fs = require('fs');
const path = require('path');
const { getAvailablePythonExe, getPythonBootstrapStatus } = require('./python-bootstrap.cjs');
const { resolveBedoPaths } = require('./bedo-service.cjs');

const ACTIVE_STATES = new Set(['running', 'awaiting_approval', 'stopping']);
const PURE_STOP_COMMAND_RE = /^\s*(?:lütfen\s+|please\s+)?(?:dur|durdur|iptal|iptal\s+et|vazgeç|vazgec|bırak|birak|kes|stop|cancel|abort|halt)[.!?]*\s*$/i;
const PURE_APPROVE_COMMAND_RE = /^\s*(?:lütfen\s+|please\s+)?(?:onayla|evet|devam|devam\s+et|approve|confirm|yes|proceed)[.!?]*\s*$/i;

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

const DEFAULT_OPERATOR_STATUS = Object.freeze({
  available: true,
  state: 'idle',
  taskId: null,
  goal: '',
  stepIndex: 0,
  maxSteps: 18,
  stepLabel: '',
  strategy: null,
  pendingApproval: null,
  agentModeEnabled: false,
  lastSummary: '',
  lastError: null,
});

function normalizeOperatorProvider(provider) {
  const raw = String(provider || '').trim().toLowerCase();
  if (raw === 'claude' || raw === 'anthropic') return 'anthropic';
  if (raw === 'codex' || raw === 'gpt' || raw === 'openai') return 'openai';
  return 'gemini';
}

function resolveOperatorPaths({ customProjectDir, userDataDir, resolvePythonFn, resolvePathsFn } = {}) {
  if (typeof resolvePathsFn === 'function') {
    const custom = resolvePathsFn(customProjectDir);
    if (custom && typeof custom === 'object') {
      const projectDir = custom.projectDir || customProjectDir || path.join(__dirname, 'bedo-runtime');
      let pythonExe = custom.pythonExe || '';
      if (!pythonExe && typeof resolvePythonFn === 'function') {
        pythonExe = resolvePythonFn(userDataDir) || '';
      }
      const pyRunner = path.join(projectDir, 'operator', 'runner.py');
      const pycRunner = path.join(projectDir, 'operator', 'runner.pyc');
      const runnerScript = custom.runnerScript || (fs.existsSync(pyRunner) ? pyRunner : pycRunner);
      const available = custom.available !== undefined
        ? Boolean(custom.available)
        : Boolean(pythonExe && fs.existsSync(pythonExe) && runnerScript && fs.existsSync(runnerScript));
      return {
        projectDir,
        pythonExe,
        runnerScript,
        available,
      };
    }
  }

  const hasOperatorRunner = (dir) => Boolean(
    dir && (
      fs.existsSync(path.join(dir, 'operator', 'runner.py')) ||
      fs.existsSync(path.join(dir, 'operator', 'runner.pyc'))
    )
  );

  const bedoPaths = resolveBedoPaths(customProjectDir);
  const projectDir = hasOperatorRunner(customProjectDir)
    ? customProjectDir
    : (bedoPaths.projectDir || customProjectDir || path.join(__dirname, 'bedo-runtime'));
  const bootstrapPython = typeof resolvePythonFn === 'function'
    ? resolvePythonFn(userDataDir)
    : getAvailablePythonExe(userDataDir);

  const customVenvPython = projectDir ? path.join(projectDir, 'venv', 'Scripts', 'python.exe') : '';
  const pythonExe = (bootstrapPython && fs.existsSync(bootstrapPython))
    ? bootstrapPython
    : (customVenvPython && fs.existsSync(customVenvPython))
      ? customVenvPython
      : (bedoPaths.pythonExe || '');

  const pyRunner = path.join(projectDir, 'operator', 'runner.py');
  const pycRunner = path.join(projectDir, 'operator', 'runner.pyc');
  const runnerScript = fs.existsSync(pyRunner) ? pyRunner : pycRunner;

  return {
    projectDir,
    pythonExe,
    runnerScript,
    available: Boolean(pythonExe && fs.existsSync(pythonExe) && fs.existsSync(runnerScript)),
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
  .orb-outfit-crown {
    top: -11px;
    left: 50%;
    transform: translateX(-50%);
    width: 22px;
    height: 11px;
  }
  .orb-outfit-halo {
    top: -10px;
    left: 50%;
    transform: translateX(-50%);
    width: 24px;
    height: 9px;
  }
  .orb-outfit-party {
    top: -12px;
    left: 50%;
    transform: translateX(-50%);
    width: 16px;
    height: 12px;
  }
  .orb-outfit-beanie {
    top: -6px;
    left: 50%;
    transform: translateX(-50%);
    width: 28px;
    height: 10px;
  }
  .orb-outfit-sunglasses {
    top: 7px;
    left: 50%;
    transform: translateX(-50%);
    width: 32px;
    height: 11px;
  }
  .orb-outfit-bowtie {
    bottom: -5px;
    left: 50%;
    transform: translateX(-50%);
    width: 16px;
    height: 8px;
  }
  @keyframes bedoRingSettle {
    0% {
      transform: scale(1.025);
      opacity: 0.8;
    }
    100% {
      transform: scale(1);
      opacity: 1;
    }
  }
  @keyframes bedoClickPulse {
    0% {
      transform: scale(0.35);
      opacity: 0.92;
    }
    100% {
      transform: scale(1.65);
      opacity: 0;
    }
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

class OperatorBridge extends EventEmitter {
  constructor(options = {}) {
    super();
    this._electronApp = options.electronApp || null;
    this._BrowserWindow = options.BrowserWindow || null;
    this._globalShortcut = options.globalShortcut || null;
    this._screen = options.screen || null;
    this._spawn = options.spawn || options.spawnFn || defaultSpawn;
    this._resolvePythonFn = options.resolvePythonFn || getAvailablePythonExe;
    this._resolvePathsFn = options.resolvePathsFn || null;
    this._getBootstrapStateFn = options.getBootstrapStateFn || getPythonBootstrapStatus;
    this._getSettingsFn = options.getSettingsFn || (() => ({}));
    this._onRevealIslandFn = options.onRevealIslandFn || null;
    this._onPrepareDesktopTaskFn = options.onPrepareDesktopTaskFn || null;
    this._customUserDataDir = options.userDataDir || '';
    this._customProjectDir = options.projectDir || null;
    this._abortTimeoutMs = Number.isFinite(Number(options.abortTimeoutMs))
      ? Math.max(50, Number(options.abortTimeoutMs))
      : 1200;
    this._highlightDefaultDurationMs = Number.isFinite(Number(options.highlightDefaultDurationMs))
      ? Math.max(100, Number(options.highlightDefaultDurationMs))
      : 950;
    this._maxSteps = Number.isFinite(Number(options.maxSteps))
      ? Math.max(1, Number(options.maxSteps))
      : 18;

    this._proc = null;
    this._stdoutBuffer = '';
    this._workerReady = false;
    this._stoppingWorker = false;
    this._escapeRegistered = false;
    this._abortTimer = null;
    this._highlightWin = null;
    this._highlightHideTimer = null;
    this._highlightReady = false;
    this._pendingHighlightPayload = null;

    this._state = {
      ...DEFAULT_OPERATOR_STATUS,
      maxSteps: this._maxSteps,
    };
  }

  _getUserDataDir() {
    if (this._customUserDataDir) return this._customUserDataDir;
    try {
      return this._electronApp?.getPath?.('userData') || '';
    } catch {
      return '';
    }
  }

  _getSettingsSafe() {
    try {
      return this._getSettingsFn?.() || {};
    } catch {
      return {};
    }
  }

  _localize(language, trText, enText) {
    const norm = String(language || '').trim().toLowerCase();
    return norm === 'en' || norm === 'english' ? enText : trText;
  }

  _resolveLanguage(explicitLanguage) {
    const settings = this._getSettingsSafe();
    const raw = String(explicitLanguage || settings.language || 'tr').trim().toLowerCase();
    if (raw === 'en' || raw === 'english') return 'en';
    return 'tr';
  }

  _collectApiKeys() {
    const settings = this._getSettingsSafe();
    const geminiAllowed = settings.geminiEnabled !== false;
    const openaiAllowed = settings.codexEnabled !== false && settings.openaiEnabled !== false;
    const anthropicAllowed = settings.claudeEnabled !== false && settings.anthropicEnabled !== false;
    return {
      gemini: geminiAllowed
        ? String(settings.geminiApiKey || process.env.BEDO_GEMINI_API_KEY || process.env.GEMINI_API_KEY || '').trim()
        : '',
      openai: openaiAllowed
        ? String(settings.openaiApiKey || settings.codexApiKey || process.env.BEDO_OPENAI_API_KEY || process.env.OPENAI_API_KEY || '').trim()
        : '',
      anthropic: anthropicAllowed
        ? String(settings.anthropicApiKey || settings.claudeApiKey || process.env.BEDO_ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY || '').trim()
        : '',
    };
  }

  updateApiKeys() {
    const isAlive = Boolean(
      this._proc &&
      !this._proc.killed &&
      (this._proc.exitCode === null || this._proc.exitCode === undefined)
    );
    if (!isAlive) return false;
    const keys = this._collectApiKeys();
    return this._writeToWorker({
      cmd: 'update_keys',
      gemini_api_key: keys.gemini,
      openai_api_key: keys.openai,
      anthropic_api_key: keys.anthropic,
    });
  }

  _extractWindowHwnd(win) {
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

  _selectProviderAndKeys(requestedProvider) {
    const normalized = normalizeOperatorProvider(requestedProvider);
    const keys = this._collectApiKeys();

    if (keys[normalized]) {
      return { provider: normalized, keys, ok: true };
    }

    const fallbackOrder = ['gemini', 'openai', 'anthropic'];
    const fallback = fallbackOrder.find((p) => Boolean(keys[p]));
    if (fallback) {
      return { provider: fallback, keys, ok: true };
    }

    return { provider: normalized, keys, ok: false };
  }

  getBootstrapState() {
    try {
      const st = this._getBootstrapStateFn?.();
      return st && typeof st === 'object' ? st : { state: 'idle' };
    } catch {
      return { state: 'idle' };
    }
  }

  resolvePaths() {
    return resolveOperatorPaths({
      customProjectDir: this._customProjectDir,
      userDataDir: this._getUserDataDir(),
      resolvePythonFn: this._resolvePythonFn,
      resolvePathsFn: this._resolvePathsFn,
    });
  }

  getStatus() {
    const paths = this.resolvePaths();
    return {
      ...this._state,
      available: paths.available,
      pendingApproval: this._state.pendingApproval
        ? { ...this._state.pendingApproval }
        : null,
    };
  }

  _emitStatus() {
    const snapshot = this.getStatus();
    this.emit('status', snapshot);
    return snapshot;
  }

  _emitNormalizedEvent(event) {
    this.emit('event', {
      ...event,
      timestamp: event.timestamp || Date.now(),
    });
  }

  _clearAbortTimer() {
    if (this._abortTimer) {
      clearTimeout(this._abortTimer);
      this._abortTimer = null;
    }
  }

  _writeToWorker(payload) {
    if (!this._proc || !this._proc.stdin || this._proc.stdin.destroyed) {
      return false;
    }
    try {
      this._proc.stdin.write(JSON.stringify(payload) + '\n', 'utf8');
      return true;
    } catch {
      return false;
    }
  }

  syncEscapeShortcut() {
    const shouldBeArmed = this._state.state === 'running' || this._state.state === 'awaiting_approval';
    const gs = this._globalShortcut;

    if (shouldBeArmed) {
      if (!gs || typeof gs.register !== 'function') return false;
      try {
        const ok = gs.register('Escape', () => {
          this.stopTask('esc_shortcut');
        });
        if (!ok) {
          console.warn('[OperatorBridge] Could not register global Escape emergency stop shortcut.');
          this._escapeRegistered = false;
          return false;
        }
        this._escapeRegistered = true;
        return true;
      } catch (err) {
        console.warn('[OperatorBridge] Error registering Escape shortcut:', err?.message || err);
        this._escapeRegistered = false;
        return false;
      }
    }

    if (this._escapeRegistered) {
      this._escapeRegistered = false;
      try {
        gs?.unregister?.('Escape');
      } catch {}
    }
    return false;
  }

  _forceUnregisterEscape() {
    if (this._escapeRegistered) {
      this._escapeRegistered = false;
      try {
        this._globalShortcut?.unregister?.('Escape');
      } catch {}
    }
  }

  _ensureHighlightWindow(bounds) {
    if (!this._BrowserWindow) return null;
    if (this._highlightWin && !this._highlightWin.isDestroyed?.()) {
      return this._highlightWin;
    }

    this._highlightReady = false;
    this._pendingHighlightPayload = null;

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
    // Exclude highlight ring window from Win32 screen captures (WDA_EXCLUDEFROMCAPTURE)
    try { win.setContentProtection?.(true); } catch {}
    win.on?.('closed', () => {
      if (this._highlightWin === win) {
        this._highlightWin = null;
        this._highlightReady = false;
        this._pendingHighlightPayload = null;
      }
    });

    if (win.webContents && typeof win.webContents.once === 'function') {
      win.webContents.once('did-finish-load', () => {
        if (this._highlightWin !== win || win.isDestroyed?.()) return;
        this._highlightReady = true;
        if (this._pendingHighlightPayload) {
          const pending = this._pendingHighlightPayload;
          this._pendingHighlightPayload = null;
          this._flushHighlightUpdate(win, pending);
        }
      });
    } else if (win.webContents && typeof win.webContents.executeJavaScript === 'function') {
      this._highlightReady = true;
    }

    this._highlightWin = win;

    const baseHtml = buildHighlightHtml({
      appearance: this._getSettingsSafe(),
    });
    try {
      win.loadURL?.(`data:text/html;charset=utf-8,${encodeURIComponent(baseHtml)}`);
    } catch {}

    return win;
  }

  _flushHighlightUpdate(win, payload) {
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

  _buildHighlightPayload(msg, winBounds) {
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

  _showTargetHighlight(msg) {
    const paddedBounds = computeHighlightDipBounds(msg, this._screen, HIGHLIGHT_WINDOW_PADDING_DIP);
    if (!paddedBounds) return null;

    let winBounds = { ...paddedBounds };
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

    if (this._highlightHideTimer) {
      clearTimeout(this._highlightHideTimer);
      this._highlightHideTimer = null;
    }

    const win = this._ensureHighlightWindow(winBounds);
    if (win) {
      try {
        win.setIgnoreMouseEvents?.(true);
      } catch {}
      try {
        win.setBounds?.(winBounds);
      } catch {}

      if (typeof win.webContents?.executeJavaScript === 'function') {
        const payload = this._buildHighlightPayload(msg, winBounds);
        if (this._highlightReady) {
          this._pendingHighlightPayload = null;
          this._flushHighlightUpdate(win, payload);
        } else {
          this._pendingHighlightPayload = payload;
        }
      }

      try {
        win.showInactive?.();
      } catch {}

      const durationMs = Number.isFinite(Number(msg.duration_ms ?? msg.durationMs))
        ? Math.max(80, Number(msg.duration_ms ?? msg.durationMs))
        : this._highlightDefaultDurationMs;

      this._highlightHideTimer = setTimeout(() => {
        this._highlightHideTimer = null;
        this.hideHighlight();
      }, durationMs);
    }

    return winBounds;
  }

  hideHighlight() {
    if (this._highlightHideTimer) {
      clearTimeout(this._highlightHideTimer);
      this._highlightHideTimer = null;
    }
    this._pendingHighlightPayload = null;
    if (this._highlightWin && !this._highlightWin.isDestroyed?.()) {
      try {
        this._highlightWin.hide?.();
      } catch {}
    }
  }

  _destroyHighlightWindow() {
    this.hideHighlight();
    if (this._highlightWin && !this._highlightWin.isDestroyed?.()) {
      try {
        this._highlightWin.destroy?.();
      } catch {}
    }
    this._highlightWin = null;
    this._highlightReady = false;
    this._pendingHighlightPayload = null;
  }

  _ensureWorker(paths, keys) {
    const isAlive = Boolean(
      this._proc &&
      !this._proc.killed &&
      (this._proc.exitCode === null || this._proc.exitCode === undefined)
    );
    if (isAlive) {
      this._writeToWorker({
        cmd: 'update_keys',
        gemini_api_key: keys.gemini,
        openai_api_key: keys.openai,
        anthropic_api_key: keys.anthropic,
      });
      return this._proc;
    }
    this._proc = null;

    const env = {
      ...process.env,
      PYTHONIOENCODING: 'utf-8',
      PYTHONUNBUFFERED: '1',
    };
    if (keys.gemini) env.BEDO_GEMINI_API_KEY = keys.gemini;
    if (keys.openai) env.BEDO_OPENAI_API_KEY = keys.openai;
    if (keys.anthropic) env.BEDO_ANTHROPIC_API_KEY = keys.anthropic;

    this._stdoutBuffer = '';
    this._workerReady = false;
    this._stoppingWorker = false;

    const proc = this._spawn(paths.pythonExe, ['-u', paths.runnerScript], {
      cwd: paths.projectDir,
      env,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this._proc = proc;

    try { proc.stdin?.on?.('error', () => {}); } catch {}
    try { proc.stdout?.on?.('error', () => {}); } catch {}
    try { proc.stderr?.on?.('error', () => {}); } catch {}

    proc.stdout?.on?.('data', (chunk) => this._handleStdoutChunk(chunk));
    proc.stderr?.on?.('data', (chunk) => {
      const text = chunk.toString('utf8').trim();
      if (text) {
        this.emit('stderr', text);
      }
    });

    proc.on?.('error', (err) => {
      if (this._proc !== proc) return;
      this._clearAbortTimer();
      const wasActive = ACTIVE_STATES.has(this._state.state);
      const activeTaskId = this._state.taskId;
      this._proc = null;
      this._workerReady = false;
      this._stoppingWorker = false;
      this.hideHighlight();
      if (wasActive) {
        this._state = {
          ...this._state,
          state: 'error',
          taskId: null,
          pendingApproval: null,
          lastError: err?.message || 'Operator worker error',
        };
        this.syncEscapeShortcut();
        this._emitNormalizedEvent({
          type: 'task_error',
          taskId: activeTaskId,
          error: this._state.lastError,
        });
        this._emitStatus();
      }
      this.emit('error', err);
    });

    proc.on?.('exit', (code, signal) => {
      const isCurrentProc = this._proc === proc;
      if (!isCurrentProc) {
        this.emit('exit', { code, signal, graceful: true });
        return;
      }
      this._clearAbortTimer();
      const wasStoppingWorker = this._stoppingWorker;
      const prevState = this._state.state;
      const activeTaskId = this._state.taskId;
      this._proc = null;
      this._workerReady = false;
      this._stoppingWorker = false;
      this.hideHighlight();

      if (prevState === 'stopping') {
        this._state = {
          ...this._state,
          state: 'stopped',
          taskId: null,
          pendingApproval: null,
        };
        this.syncEscapeShortcut();
        this._emitNormalizedEvent({
          type: 'task_stopped',
          taskId: activeTaskId,
          source: 'stop_button',
          reason: 'Worker terminated',
        });
        this._emitStatus();
      } else if (!wasStoppingWorker && (prevState === 'running' || prevState === 'awaiting_approval')) {
        const errMsg = `Operator worker exited unexpectedly (code: ${code})`;
        this._state = {
          ...this._state,
          state: 'error',
          taskId: null,
          pendingApproval: null,
          lastError: errMsg,
        };
        this.syncEscapeShortcut();
        this._emitNormalizedEvent({
          type: 'task_error',
          taskId: activeTaskId,
          error: errMsg,
        });
        this._emitStatus();
      } else {
        this.syncEscapeShortcut();
      }

      this.emit('exit', { code, signal, graceful: wasStoppingWorker });
    });

    return proc;
  }

  _handleStdoutChunk(chunk) {
    this._stdoutBuffer += chunk.toString('utf8');
    let idx;
    while ((idx = this._stdoutBuffer.indexOf('\n')) !== -1) {
      const line = this._stdoutBuffer.slice(0, idx).trim();
      this._stdoutBuffer = this._stdoutBuffer.slice(idx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        this._applyWorkerMessage(msg);
      } catch (err) {
        this.emit('parse-error', { line, error: err?.message || String(err) });
      }
    }
  }

  _applyWorkerMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    const taskId = msg.task_id || msg.taskId || this._state.taskId || null;

    switch (msg.type) {
      case 'ready': {
        this._workerReady = true;
        this.emit('ready', msg);
        break;
      }

      case 'pong': {
        this.emit('pong', msg);
        break;
      }

      case 'task_started': {
        this._state = {
          ...this._state,
          state: 'running',
          taskId,
          goal: String(msg.goal ?? this._state.goal ?? ''),
          pendingApproval: null,
          lastError: null,
        };
        this.syncEscapeShortcut();
        this._emitNormalizedEvent({
          type: 'task_started',
          taskId,
          goal: this._state.goal,
        });
        this._emitStatus();
        break;
      }

      case 'task_steered': {
        const steerText = String(msg.text || '').trim();
        const label = String(msg.label || steerText || this._state.stepLabel || '');
        const nextGoal = steerText
          ? (this._state.goal ? `${this._state.goal} · ${steerText}` : steerText)
          : this._state.goal;

        this._state = {
          ...this._state,
          state: this._state.state === 'stopping' ? 'stopping' : 'running',
          taskId,
          goal: nextGoal,
          pendingApproval: null,
          stepLabel: label,
          lastError: null,
        };
        this.syncEscapeShortcut();
        this._emitNormalizedEvent({
          type: 'task_steered',
          taskId,
          text: steerText,
          hasImage: Boolean(msg.has_image ?? msg.hasImage),
          label,
          goal: nextGoal,
        });
        this._emitStatus();
        break;
      }

      case 'step_update': {
        const stepIndex = Number.isFinite(Number(msg.step_index ?? msg.stepIndex))
          ? Number(msg.step_index ?? msg.stepIndex)
          : this._state.stepIndex;
        const maxSteps = Number.isFinite(Number(msg.max_steps ?? msg.maxSteps))
          ? Number(msg.max_steps ?? msg.maxSteps)
          : this._state.maxSteps;
        const label = String(msg.label || '');
        const strategy = msg.strategy !== undefined ? msg.strategy : this._state.strategy;
        const phase = String(msg.phase || '');

        if (phase === 'observing') {
          this.hideHighlight();
        }

        this._state = {
          ...this._state,
          state: this._state.state === 'stopping' ? 'stopping' : 'running',
          taskId,
          stepIndex,
          maxSteps,
          stepLabel: label,
          strategy,
        };
        this._emitNormalizedEvent({
          type: 'step_update',
          taskId,
          stepIndex,
          maxSteps,
          phase,
          label,
          strategy,
        });
        this._emitStatus();
        break;
      }

      case 'target_highlight': {
        const dipBounds = this._showTargetHighlight(msg);
        this._emitNormalizedEvent({
          type: 'target_highlight',
          taskId,
          action: msg.action || 'click',
          rect: msg.rect || null,
          point: msg.point || null,
          dipBounds,
          strategy: msg.strategy || 'uia',
          label: String(msg.label || ''),
          durationMs: Number(msg.duration_ms ?? msg.durationMs ?? this._highlightDefaultDurationMs),
        });
        break;
      }

      case 'approval_request': {
        const approval = {
          approvalId: String(msg.approval_id || msg.approvalId || ''),
          actionType: String(msg.action_type || msg.actionType || 'unknown_destructive'),
          riskLevel: String(msg.risk_level || msg.riskLevel || 'critical'),
          summary: String(msg.summary || ''),
          detail: String(msg.detail || ''),
          targetRect: msg.target_rect ?? msg.targetRect ?? null,
        };
        this._state = {
          ...this._state,
          state: 'awaiting_approval',
          taskId,
          pendingApproval: {
            approvalId: approval.approvalId,
            actionType: approval.actionType,
            summary: approval.summary,
            detail: approval.detail,
          },
          stepLabel: approval.summary || this._state.stepLabel,
        };
        this.syncEscapeShortcut();
        try { this._onRevealIslandFn?.({ reason: 'approval_request', taskId, approval }); } catch {}
        this._emitNormalizedEvent({
          type: 'approval_request',
          taskId,
          approval,
        });
        this._emitStatus();
        break;
      }

      case 'task_completed': {
        this._clearAbortTimer();
        this.hideHighlight();
        const summary = String(msg.summary || '');
        const stepsExecuted = Number.isFinite(Number(msg.steps_executed ?? msg.stepsExecuted))
          ? Number(msg.steps_executed ?? msg.stepsExecuted)
          : this._state.stepIndex;

        this._state = {
          ...this._state,
          state: 'completed',
          taskId: null,
          stepIndex: stepsExecuted,
          pendingApproval: null,
          lastSummary: summary,
          lastError: null,
        };
        this.syncEscapeShortcut();
        this._emitNormalizedEvent({
          type: 'task_completed',
          taskId,
          summary,
          stepsExecuted,
          goal: this._state.goal,
        });
        this._emitStatus();
        break;
      }

      case 'task_stopped': {
        this._clearAbortTimer();
        this.hideHighlight();
        const source = String(msg.source || 'stop_button');
        const reason = String(msg.reason || '');

        this._state = {
          ...this._state,
          state: 'stopped',
          taskId: null,
          pendingApproval: null,
          lastSummary: reason,
          lastError: null,
        };
        this.syncEscapeShortcut();
        this._emitNormalizedEvent({
          type: 'task_stopped',
          taskId,
          source,
          reason,
          goal: this._state.goal,
        });
        this._emitStatus();
        break;
      }

      case 'task_error': {
        this._clearAbortTimer();
        this.hideHighlight();
        const error = String(msg.error || 'Operator task failed');

        this._state = {
          ...this._state,
          state: 'error',
          taskId: null,
          pendingApproval: null,
          lastError: error,
        };
        this.syncEscapeShortcut();
        this._emitNormalizedEvent({
          type: 'task_error',
          taskId,
          error,
          goal: this._state.goal,
        });
        this._emitStatus();
        break;
      }

      default:
        this._emitNormalizedEvent({ ...msg, taskId });
        break;
    }
  }

  startTask(opts = {}) {
    const language = this._resolveLanguage(opts.language);

    if (ACTIVE_STATES.has(this._state.state)) {
      return {
        ok: false,
        busy: true,
        error: this._localize(
          language,
          'Bedo Operator şu anda başka bir görev yürütüyor. Önce mevcut görevi tamamlayın veya durdurun.',
          'Bedo Operator is already running a task. Finish or stop the current task first.'
        ),
        status: this.getStatus(),
      };
    }

    const referenceImage = String(opts.referenceImageDataUrl || opts.referenceImage || '').trim();
    let goal = String(opts.goal || '').trim();
    if (!goal && referenceImage) {
      goal = this._localize(
        language,
        'Eklenen ekran görüntüsüne göre masaüstü işlemini yürüt.',
        'Execute the desktop task based on the attached screenshot.'
      );
    }
    if (!goal) {
      return {
        ok: false,
        error: this._localize(
          language,
          'Başlatılacak görev açıklaması boş olamaz.',
          'Task goal cannot be empty.'
        ),
        status: this.getStatus(),
      };
    }

    const providerSelection = this._selectProviderAndKeys(opts.provider);
    if (!providerSelection.ok) {
      const missingErr = this._localize(
        language,
        'Bedo Operator için geçerli bir Gemini, OpenAI veya Claude API anahtarı bulunamadı.',
        'No configured Gemini, OpenAI, or Claude API key was found for Bedo Operator.'
      );
      this._state = {
        ...this._state,
        state: 'error',
        lastError: missingErr,
      };
      this._emitStatus();
      return {
        ok: false,
        error: missingErr,
        status: this.getStatus(),
      };
    }

    const bootstrapState = this.getBootstrapState();
    if (bootstrapState.state === 'downloading-python' || bootstrapState.state === 'installing-deps') {
      return {
        ok: false,
        bootstrapping: true,
        bootstrapState,
        error: this._localize(
          language,
          'Bedo çalışma ortamı şu anda kuruluyor. Kurulum tamamlandıktan sonra tekrar deneyin.',
          'Bedo Python runtime is currently installing. Please try again once setup finishes.'
        ),
        status: this.getStatus(),
      };
    }

    const paths = this.resolvePaths();
    if (!paths.available) {
      const detail = bootstrapState.state === 'error' && bootstrapState.detail
        ? ` (${bootstrapState.detail})`
        : '';
      const missingPathErr = this._localize(
        language,
        `Bedo Operator çalışma ortamı bulunamadı: ${paths.runnerScript || paths.pythonExe || 'python'}${detail}`,
        `Bedo Operator runtime not found: ${paths.runnerScript || paths.pythonExe || 'python'}${detail}`
      );
      this._state = {
        ...this._state,
        state: 'error',
        lastError: missingPathErr,
      };
      this._emitStatus();
      return {
        ok: false,
        error: missingPathErr,
        status: this.getStatus(),
      };
    }

    const taskId = String(opts.taskId || randomUUID());
    const maxSteps = Number.isFinite(Number(opts.maxSteps))
      ? Math.max(1, Number(opts.maxSteps))
      : this._maxSteps;

    this._clearAbortTimer();
    this._stoppingWorker = false;
    if (this._proc && (this._proc.killed || (this._proc.exitCode !== null && this._proc.exitCode !== undefined))) {
      this._proc = null;
      this._workerReady = false;
    }
    if (!this._highlightWin || this._highlightWin.isDestroyed?.()) {
      this._highlightWin = null;
      this._highlightReady = false;
      this._pendingHighlightPayload = null;
    }

    this._state = {
      ...this._state,
      available: true,
      state: 'running',
      taskId,
      goal,
      stepIndex: 0,
      maxSteps,
      stepLabel: this._localize(language, 'Görev başlatılıyor...', 'Starting task...'),
      strategy: null,
      pendingApproval: null,
      lastSummary: '',
      lastError: null,
    };

    try {
      this._ensureWorker(paths, providerSelection.keys);
    } catch (err) {
      this._state = {
        ...this._state,
        state: 'error',
        taskId: null,
        lastError: err?.message || String(err),
      };
      this.syncEscapeShortcut();
      this._emitStatus();
      return {
        ok: false,
        error: this._state.lastError,
        status: this.getStatus(),
      };
    }

    let prepContext = null;
    try {
      prepContext = this._onPrepareDesktopTaskFn?.({ taskId, goal, source: opts.source }) || null;
    } catch {}

    const ignoredHwnds = [];
    if (prepContext && Number(prepContext.mainHwnd) > 0) {
      ignoredHwnds.push(Number(prepContext.mainHwnd));
    }
    const highlightHwnd = this._extractWindowHwnd(this._highlightWin);
    if (highlightHwnd > 0 && !ignoredHwnds.includes(highlightHwnd)) {
      ignoredHwnds.push(highlightHwnd);
    }
    const targetHwnd = prepContext && Number(prepContext.targetHwnd) > 0
      ? Number(prepContext.targetHwnd)
      : 0;

    const startPayload = {
      cmd: 'start_task',
      task_id: taskId,
      goal,
      provider: providerSelection.provider,
      language,
      max_steps: maxSteps,
    };
    if (ignoredHwnds.length > 0) {
      startPayload.ignored_hwnds = ignoredHwnds;
    }
    if (targetHwnd > 0) {
      startPayload.target_hwnd = targetHwnd;
    }
    if (referenceImage) {
      startPayload.reference_image = referenceImage;
    }

    const sent = this._writeToWorker(startPayload);

    if (!sent) {
      this._state = {
        ...this._state,
        state: 'error',
        taskId: null,
        lastError: this._localize(
          language,
          'Bedo Operator işçi sürecine komut gönderilemedi.',
          'Failed to send start_task command to Bedo Operator worker.'
        ),
      };
      this.syncEscapeShortcut();
      this._emitStatus();
      return {
        ok: false,
        error: this._state.lastError,
        status: this.getStatus(),
      };
    }

    this.syncEscapeShortcut();
    try { this._onRevealIslandFn?.({ reason: 'task_started', taskId, goal }); } catch {}
    const status = this._emitStatus();

    return {
      ok: true,
      taskId,
      provider: providerSelection.provider,
      status,
    };
  }

  steerTask(opts = {}) {
    const language = this._resolveLanguage(opts.language);
    const steerText = String(opts.text ?? opts.goal ?? '').trim();
    const referenceImage = String(opts.referenceImageDataUrl || opts.referenceImage || '').trim();

    if (!steerText && !referenceImage) {
      return {
        ok: false,
        error: this._localize(
          language,
          'Yönlendirme mesajı veya ekran görüntüsü boş olamaz.',
          'Steering instruction or screenshot cannot be empty.'
        ),
        status: this.getStatus(),
      };
    }

    const activeState = this._state.state;
    const activeTaskId = this._state.taskId;
    const canSteerLive =
      (activeState === 'running' || activeState === 'awaiting_approval') &&
      Boolean(activeTaskId);

    if (canSteerLive) {
      if (steerText && !referenceImage && PURE_STOP_COMMAND_RE.test(steerText)) {
        return this.stopTask(opts.source || 'user_steer_stop');
      }
      if (
        activeState === 'awaiting_approval' &&
        steerText &&
        !referenceImage &&
        PURE_APPROVE_COMMAND_RE.test(steerText)
      ) {
        return this.resolveApproval({
          taskId: activeTaskId,
          approved: true,
        });
      }

      try {
        this._onPrepareDesktopTaskFn?.({
          taskId: activeTaskId,
          goal: steerText || this._state.goal,
          source: opts.source || 'steer',
        });
      } catch {}

      const sent = this._writeToWorker({
        cmd: 'steer_task',
        task_id: activeTaskId,
        text: steerText,
        ...(referenceImage ? { reference_image: referenceImage } : {}),
      });

      if (!sent) {
        return {
          ok: false,
          error: this._localize(
            language,
            'Çalışan ajana yönlendirme iletilemedi.',
            'Could not send steering instruction to active agent.'
          ),
          status: this.getStatus(),
        };
      }

      const preview = steerText.length > 48 ? `${steerText.slice(0, 45)}...` : steerText;
      const steerLabel = preview
        ? this._localize(language, `Yönlendirildi: ${preview}`, `Updated: ${preview}`)
        : this._localize(language, 'Ekran görüntüsü alındı...', 'Screenshot received...');
      const nextGoal = steerText
        ? (this._state.goal ? `${this._state.goal} · ${steerText}` : steerText)
        : this._state.goal;

      this._state = {
        ...this._state,
        state: 'running',
        goal: nextGoal,
        pendingApproval: null,
        stepLabel: steerLabel,
      };
      this.syncEscapeShortcut();
      const status = this._emitStatus();
      return {
        ok: true,
        steered: true,
        taskId: activeTaskId,
        status,
      };
    }

    if (activeState === 'stopping') {
      return {
        ok: false,
        busy: true,
        error: this._localize(
          language,
          'Mevcut görev durduruluyor, bir saniye sonra tekrar gönderin.',
          'Current task is stopping, please resend in a moment.'
        ),
        status: this.getStatus(),
      };
    }

    // No task currently active: seamlessly launch a fresh task with the user's message/screenshot
    if (steerText && !referenceImage && PURE_STOP_COMMAND_RE.test(steerText)) {
      return {
        ok: true,
        stopped: true,
        status: this.getStatus(),
      };
    }
    return this.startTask({
      goal: steerText,
      referenceImageDataUrl: referenceImage,
      provider: opts.provider,
      language,
      source: opts.source || 'steer_followup',
    });
  }

  resolveApproval({ taskId, approvalId, approved, reason } = {}) {
    const activeTaskId = this._state.taskId;
    const pending = this._state.pendingApproval;

    if (!activeTaskId || !pending) {
      return {
        ok: false,
        error: 'No pending approval request.',
        status: this.getStatus(),
      };
    }
    if (taskId && taskId !== activeTaskId) {
      return {
        ok: false,
        error: 'Task ID mismatch for pending approval.',
        status: this.getStatus(),
      };
    }
    if (approvalId && approvalId !== pending.approvalId) {
      return {
        ok: false,
        error: 'Approval ID mismatch.',
        status: this.getStatus(),
      };
    }

    const isApproved = Boolean(approved);
    const resolvedApprovalId = approvalId || pending.approvalId;

    this._writeToWorker({
      cmd: 'approval_response',
      task_id: activeTaskId,
      approval_id: resolvedApprovalId,
      approved: isApproved,
      ...(reason ? { reason: String(reason) } : {}),
    });

    this._state = {
      ...this._state,
      state: isApproved ? 'running' : 'stopping',
      pendingApproval: null,
    };
    this.syncEscapeShortcut();
    const status = this._emitStatus();

    return {
      ok: true,
      status,
    };
  }

  stopTask(source = 'stop_button') {
    this._clearAbortTimer();
    this.hideHighlight();

    const activeTaskId = this._state.taskId;
    const isActive = ACTIVE_STATES.has(this._state.state);

    if (!isActive || !activeTaskId) {
      this._forceUnregisterEscape();
      return {
        ok: true,
        status: this.getStatus(),
      };
    }

    this._state = {
      ...this._state,
      state: 'stopping',
      pendingApproval: null,
    };
    this._forceUnregisterEscape();
    this._emitStatus();

    const sent = this._writeToWorker({
      cmd: 'abort',
      task_id: activeTaskId,
      source: String(source || 'stop_button'),
    });

    const proc = this._proc;
    if (!sent && proc) {
      this._proc = null;
      this._workerReady = false;
      this._stoppingWorker = false;
      this._state = {
        ...this._state,
        state: 'stopped',
        taskId: null,
        pendingApproval: null,
        lastSummary: String(source || 'stop_button'),
      };
      try { proc.kill?.(); } catch {}
      this._emitNormalizedEvent({
        type: 'task_stopped',
        taskId: activeTaskId,
        source: String(source || 'stop_button'),
        reason: 'Worker aborted',
      });
      return {
        ok: true,
        status: this._emitStatus(),
      };
    }

    if (proc) {
      this._abortTimer = setTimeout(() => {
        this._abortTimer = null;
        if (this._state.state === 'stopping' && this._state.taskId === activeTaskId) {
          this._proc = null;
          this._workerReady = false;
          this._stoppingWorker = false;
          this._state = {
            ...this._state,
            state: 'stopped',
            taskId: null,
            pendingApproval: null,
            lastSummary: 'Force stopped after abort timeout',
          };
          this._forceUnregisterEscape();
          try { proc.kill?.(); } catch {}
          this._emitNormalizedEvent({
            type: 'task_stopped',
            taskId: activeTaskId,
            source: String(source || 'stop_button'),
            reason: 'Abort timeout fallback kill',
          });
          this._emitStatus();
        }
      }, this._abortTimeoutMs);
    }

    return {
      ok: true,
      status: this.getStatus(),
    };
  }

  abortOnPowerPause() {
    this._forceUnregisterEscape();
    this.hideHighlight();
    if (ACTIVE_STATES.has(this._state.state)) {
      return this.stopTask('power_pause');
    }
    return {
      ok: true,
      status: this.getStatus(),
    };
  }

  setAgentMode(enabled) {
    this._state = {
      ...this._state,
      agentModeEnabled: Boolean(enabled),
    };
    this._emitStatus();
    return {
      ok: true,
      agentModeEnabled: this._state.agentModeEnabled,
    };
  }

  ping() {
    return this._writeToWorker({ cmd: 'ping' });
  }

  stop() {
    this._stoppingWorker = true;
    this._clearAbortTimer();
    this._forceUnregisterEscape();
    this._destroyHighlightWindow();

    if (!this._proc) {
      this._stoppingWorker = false;
      if (ACTIVE_STATES.has(this._state.state)) {
        this._state = {
          ...this._state,
          state: 'stopped',
          taskId: null,
          pendingApproval: null,
        };
        this._emitStatus();
      }
      return Promise.resolve(true);
    }

    const proc = this._proc;
    const activeTaskId = this._state.taskId;

    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        this._proc = null;
        this._workerReady = false;
        this._stoppingWorker = false;
        resolve(true);
      };

      const timer = setTimeout(() => {
        try { proc.kill?.(); } catch {}
        finish();
      }, this._abortTimeoutMs);

      proc.once?.('exit', () => {
        clearTimeout(timer);
        finish();
      });

      if (activeTaskId) {
        this._writeToWorker({ cmd: 'abort', task_id: activeTaskId, source: 'app_quit' });
      }
      const sent = this._writeToWorker({ cmd: 'shutdown' });
      if (!sent) {
        clearTimeout(timer);
        try { proc.kill?.(); } catch {}
        finish();
      }
    });
  }
}

module.exports = {
  OperatorBridge,
  computeHighlightDipBounds,
  normalizeOperatorProvider,
  resolveOperatorPaths,
  resolveHighlightAppearance,
  buildHighlightHtml,
  DEFAULT_OPERATOR_STATUS,
};
