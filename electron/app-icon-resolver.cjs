'use strict';

const fs = require('fs');
const path = require('path');

const START_MENU_CACHE_TTL_MS = 5 * 60 * 1000;
const NEGATIVE_CACHE_TTL_MS = 5 * 60 * 1000;

const GENERIC_APP_WORDS = new Set([
  'windows',
  'microsoft',
  'notification',
  'bildirim',
  'sistem',
  'system',
  'app',
  'apps',
  'application',
  'desktop',
  'helper',
  'service',
  'update',
  'updater',
  'launcher',
  'runner',
  'host',
  'client',
  'agent',
  'unknown',
  'exe',
  'com',
  'org',
  'net',
  'www',
]);

const IGNORE_SHORTCUT_PATTERN = /(uninstall|kaldır|kaldir|help|yardım|yardim|readme|release notes|changelog|website|support|troubleshoot)/i;

function expandWindowsEnvVars(rawPath, env = process.env) {
  let str = String(rawPath || '').trim();
  if (!str) return '';
  str = str.replace(/^"(.*)"$/, '$1').trim();
  if (/^file:\/\/\//i.test(str)) {
    try {
      str = decodeURIComponent(str.replace(/^file:\/\/\//i, '')).replace(/\//g, '\\');
    } catch {
      str = str.replace(/^file:\/\/\//i, '').replace(/\//g, '\\');
    }
  }
  str = str.replace(/%([^%]+)%/g, (match, varName) => {
    const direct = env[varName];
    if (direct !== undefined) return direct;
    const foundKey = Object.keys(env).find((k) => k.toLowerCase() === String(varName).toLowerCase());
    return foundKey ? env[foundKey] : match;
  });
  return str.trim();
}

function parseIconLocation(rawIcon, env = process.env) {
  const trimmed = String(rawIcon || '').trim();
  if (!trimmed) return { filePath: '', iconIndex: 0 };

  let filePart = trimmed;
  let iconIndex = 0;

  // Handle quoted path with optional ",index": "C:\Program Files\App\app.exe",0
  const quotedMatch = trimmed.match(/^"([^"]+)"(?:\s*,\s*(-?\d+))?$/);
  if (quotedMatch) {
    filePart = quotedMatch[1];
    iconIndex = quotedMatch[2] ? Number.parseInt(quotedMatch[2], 10) || 0 : 0;
  } else {
    const indexMatch = trimmed.match(/^(.*),\s*(-?\d+)\s*$/);
    if (indexMatch) {
      filePart = indexMatch[1];
      iconIndex = Number.parseInt(indexMatch[2], 10) || 0;
    }
  }

  return {
    filePath: expandWindowsEnvVars(filePart, env),
    iconIndex,
  };
}

function resolveSquirrelShortcutTarget(targetPath, args, fsMod = fs, pathMod = path) {
  const cleanTarget = expandWindowsEnvVars(targetPath);
  if (!cleanTarget) return '';
  const baseName = pathMod.basename(cleanTarget).toLowerCase();
  if (baseName !== 'update.exe' && baseName !== 'squirrel.exe') {
    return '';
  }

  const argStr = String(args || '');
  const processStartMatch = argStr.match(/--processStart(?:\s+|=)(?:"([^"]+)"|([^\s]+))/i);
  const exeName = processStartMatch ? (processStartMatch[1] || processStartMatch[2] || '').trim() : '';
  const rootDir = pathMod.dirname(cleanTarget);

  if (exeName) {
    try {
      const entries = fsMod.readdirSync(rootDir, { withFileTypes: true });
      const appDirs = entries
        .filter((e) => e.isDirectory() && /^app-/i.test(e.name))
        .map((e) => e.name)
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true, sensitivity: 'base' }));

      for (const dirName of appDirs) {
        const candidate = pathMod.join(rootDir, dirName, exeName);
        if (fsMod.existsSync(candidate)) {
          return candidate;
        }
      }
      const directInRoot = pathMod.join(rootDir, exeName);
      if (fsMod.existsSync(directInRoot)) {
        return directInRoot;
      }
    } catch {}
  }

  const fallbackIco = pathMod.join(rootDir, 'app.ico');
  try {
    if (fsMod.existsSync(fallbackIco)) return fallbackIco;
  } catch {}

  return '';
}

function resolveKnownFolderAppIdPath(appId, env = process.env, pathMod = path) {
  const raw = expandWindowsEnvVars(appId, env);
  if (!raw) return '';
  if (/^[a-zA-Z]:[/\\]/.test(raw)) return raw;
  const match = raw.match(/^(\{[0-9a-fA-F-]{36}\})[/\\](.+)$/);
  if (!match) return '';
  const guid = match[1].toUpperCase();
  const rel = match[2];
  const winDir = env.SystemRoot || 'C:\\Windows';
  const knownFolders = {
    '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}': pathMod.join(winDir, 'System32'),
    '{D65231B0-B2F1-4857-A4CE-A8E7C6EA7D27}': pathMod.join(winDir, 'SysWOW64'),
    '{F38BF404-1D43-42F2-9305-67DE0B28FC23}': winDir,
    '{6D809377-6AF0-444B-8957-A3773F02200E}': env.ProgramFiles || 'C:\\Program Files',
    '{905E63B6-C1BF-494E-B29C-65B732D3D21A}': env.ProgramFiles || 'C:\\Program Files',
    '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}': env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
    '{F1B32785-6FBA-4FCF-9D55-7B8E7F157091}': env.LOCALAPPDATA || '',
    '{3EB685DB-65F9-4CF6-A03A-E3EF65729F3D}': env.APPDATA || '',
    '{62AB5D82-FDC1-4DC3-A9DD-070D1D495D97}': env.ProgramData || 'C:\\ProgramData',
  };
  const base = knownFolders[guid];
  return base ? pathMod.join(base, rel) : '';
}

function buildGenericAppCandidates(appName, appId) {
  const candidates = [];
  const seen = new Set();
  const push = (val) => {
    const clean = String(val || '').trim();
    if (!clean || clean.length < 2) return;
    const low = clean.toLowerCase();
    if (GENERIC_APP_WORDS.has(low) || seen.has(low)) return;
    seen.add(low);
    candidates.push(clean);
  };

  const cleanAppName = String(appName || '').trim();
  if (cleanAppName && !GENERIC_APP_WORDS.has(cleanAppName.toLowerCase())) {
    push(cleanAppName);
    const noSpace = cleanAppName.replace(/\s+/g, '');
    push(noSpace);
    const alnum = cleanAppName.replace(/[^a-zA-Z0-9\u00C0-\u024F\u0400-\u04FF]+/g, '');
    push(alnum);

    // Individual distinctive words (e.g. "Visual Studio Code" -> "Visual", "Studio", "Code")
    const words = cleanAppName
      .split(/[\s._\-–—:|/\\()]+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= 4 && !GENERIC_APP_WORDS.has(w.toLowerCase()));
    for (const w of words) push(w);
  }

  const cleanAppId = String(appId || '').trim();
  if (cleanAppId && !/^twocode\./i.test(cleanAppId) && !/^com\.google\.gmail$/i.test(cleanAppId)) {
    const noExt = cleanAppId.replace(/\.exe$/i, '');
    const cleanedPrefix = noExt.replace(/^electron\.app\./i, '');
    if (cleanedPrefix && !cleanedPrefix.includes('!') && !cleanedPrefix.includes('\\') && !cleanedPrefix.includes('/')) {
      push(cleanedPrefix);
    }
    const parts = noExt
      .split(/[!\\/.]+/)
      .map((p) => p.trim())
      .filter((p) => p.length >= 3 && !/^\{[0-9a-f-]{36}\}$/i.test(p) && !/^[0-9a-f]{12,}$/i.test(p));
    if (parts.length > 0) {
      push(parts[parts.length - 1]);
    }
    // Also inspect earlier segments from the end (e.g. "C:/.../PowerToys/PowerToys.PowerLauncher.exe" -> "PowerToys")
    for (let i = parts.length - 2; i >= Math.max(0, parts.length - 4); i -= 1) {
      const seg = parts[i];
      if (seg.length >= 4 && !/^(users|appdata|local|roaming|program files|program files \(x86\)|programdata|windows|system32|bin|winui3apps)$/i.test(seg)) {
        push(seg);
      }
    }
  }

  return candidates;
}

function scoreShortcutMatch(shortcut, { appIdLower = '', candidates = [] } = {}) {
  if (!shortcut) return 0;
  const nameLower = String(shortcut.nameLower || '').trim();
  const scAppIdLower = String(shortcut.appIdLower || '').trim();
  const exeStem = String(shortcut.exeName || '').replace(/\.exe$/i, '').toLowerCase().trim();

  let score = 0;
  if (appIdLower && scAppIdLower && scAppIdLower === appIdLower) {
    score = Math.max(score, 1000);
  }

  for (let i = 0; i < candidates.length; i += 1) {
    const cand = String(candidates[i] || '').toLowerCase().trim();
    if (!cand) continue;
    const priorityBoost = Math.max(0, 30 - i * 5);

    if (nameLower && nameLower === cand) {
      score = Math.max(score, 520 + priorityBoost);
    } else if (exeStem && exeStem === cand) {
      score = Math.max(score, 480 + priorityBoost);
    } else if (cand.length >= 4) {
      if (nameLower && nameLower.startsWith(cand)) {
        score = Math.max(score, 320 + priorityBoost - Math.min(80, nameLower.length - cand.length));
      } else if (nameLower && nameLower.includes(cand)) {
        score = Math.max(score, 220 + priorityBoost - Math.min(80, nameLower.length - cand.length));
      } else if (exeStem && exeStem.includes(cand)) {
        score = Math.max(score, 190 + priorityBoost - Math.min(80, exeStem.length - cand.length));
      } else if (nameLower && nameLower.length >= 4 && cand.includes(nameLower)) {
        score = Math.max(score, 150 + priorityBoost - Math.min(60, cand.length - nameLower.length));
      }
    }
  }

  if (score > 0 && IGNORE_SHORTCUT_PATTERN.test(nameLower)) {
    score -= 400;
  }
  return score;
}

function resolvePowerShellResolverScriptPath(fsMod = fs, pathMod = path) {
  const unpackedDir = __dirname.replace(/app\.asar([\\/]|$)/i, 'app.asar.unpacked$1');
  const unpacked = pathMod.join(unpackedDir, 'resolve-app-logo.ps1');
  if (unpacked !== pathMod.join(__dirname, 'resolve-app-logo.ps1') && fsMod.existsSync(unpacked)) {
    return unpacked;
  }
  return pathMod.join(__dirname, 'resolve-app-logo.ps1');
}

function createAppIconResolver({
  app,
  shell,
  nativeImage,
  execFile,
  extractExecutableNameFromShortcut,
  setBoundedMapEntry,
  cacheLimit = 128,
  fsMod = fs,
  pathMod = path,
  env = process.env,
}) {
  const appLogoCache = new Map();
  const appLogoInFlight = new Map();
  let startMenuLnkCache = null;
  let startMenuLnkCachedAt = 0;

  async function extractNativePathIconDataUri(rawPath) {
    try {
      const parsed = parseIconLocation(rawPath, env);
      const expanded = parsed.filePath;
      if (!expanded || !fsMod.existsSync(expanded)) return null;

      let iconSourcePath = expanded;
      if (/\.lnk$/i.test(expanded)) {
        let resolvedTarget = '';
        try {
          const sl = shell.readShortcutLink(expanded);
          const iconSpec = parseIconLocation(sl?.icon || '', env);
          const targetExpanded = expandWindowsEnvVars(sl?.target || '', env);
          const squirrelTarget = resolveSquirrelShortcutTarget(targetExpanded, sl?.args || '', fsMod, pathMod);

          if (iconSpec.filePath && fsMod.existsSync(iconSpec.filePath) && !/\.(lnk|url)$/i.test(iconSpec.filePath)) {
            resolvedTarget = iconSpec.filePath;
          } else if (squirrelTarget && fsMod.existsSync(squirrelTarget)) {
            resolvedTarget = squirrelTarget;
          } else if (targetExpanded && fsMod.existsSync(targetExpanded) && !/\.(lnk|url)$/i.test(targetExpanded)) {
            resolvedTarget = targetExpanded;
          }
        } catch {}
        // Never call app.getFileIcon directly on .lnk — Windows Shell returns a generic blank sheet icon
        if (!resolvedTarget) return null;
        iconSourcePath = resolvedTarget;
      }

      if (/\.(ico|png|jpe?g|webp|bmp)$/i.test(iconSourcePath)) {
        try {
          const directImg = nativeImage.createFromPath(iconSourcePath);
          if (directImg && !directImg.isEmpty()) {
            return directImg.toDataURL();
          }
        } catch {}
      }

      const icon = await app.getFileIcon(iconSourcePath, { size: 'normal' });
      if (!icon || icon.isEmpty()) return null;
      return icon.toDataURL();
    } catch {
      return null;
    }
  }

  function getStartMenuShortcuts() {
    if (Array.isArray(startMenuLnkCache) && Date.now() - startMenuLnkCachedAt < START_MENU_CACHE_TTL_MS) {
      return startMenuLnkCache;
    }
    const results = [];
    const roots = [
      env.APPDATA ? pathMod.join(env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs') : '',
      env.ProgramData ? pathMod.join(env.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs') : '',
    ].filter(Boolean);

    const walk = (dir, depth) => {
      if (depth > 4) return;
      let entries;
      try {
        entries = fsMod.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const fullPath = pathMod.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(fullPath, depth + 1);
        } else if (entry.isFile() && /\.lnk$/i.test(entry.name)) {
          let appIdLower = '';
          let toastActivatorClsid = '';
          let exeName = '';
          try {
            const sl = shell.readShortcutLink(fullPath);
            appIdLower = String(sl?.appUserModelId || '').trim().toLowerCase();
            toastActivatorClsid = String(sl?.toastActivatorClsid || '').trim();
            exeName = extractExecutableNameFromShortcut
              ? extractExecutableNameFromShortcut({ target: sl?.target, args: sl?.args })
              : '';
          } catch {}
          results.push({
            nameLower: entry.name.replace(/\.lnk$/i, '').toLowerCase(),
            appIdLower,
            toastActivatorClsid,
            exeName,
            path: fullPath,
          });
        }
      }
    };

    for (const root of roots) walk(root, 0);
    startMenuLnkCache = results;
    startMenuLnkCachedAt = Date.now();
    return results;
  }

  function resolveAppLogoViaPowerShell(appName, appId, candidates) {
    return new Promise((resolve) => {
      const scriptPath = resolvePowerShellResolverScriptPath(fsMod, pathMod);
      if (!fsMod.existsSync(scriptPath)) return resolve(null);
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
        {
          timeout: 6500,
          windowsHide: true,
          env: {
            ...env,
            TWOCODE_APP_NAME: appName,
            TWOCODE_APP_ID: appId,
            TWOCODE_APP_CANDIDATES: candidates.join('|'),
          },
        },
        async (err, stdout) => {
          if (err || !stdout) return resolve(null);
          const line = String(stdout)
            .split(/\r?\n/)
            .map((l) => l.trim())
            .find((l) => l.startsWith('PATH:') || l.startsWith('DATA:'));
          if (!line) return resolve(null);
          if (line.startsWith('DATA:')) return resolve(line.slice(5));
          if (line.startsWith('PATH:')) {
            const exePath = line.slice(5);
            const dataUri = await extractNativePathIconDataUri(exePath);
            return resolve(dataUri || null);
          }
          resolve(null);
        }
      );
    });
  }

  async function resolveAppLogo(payload) {
    try {
      const appName = String(payload?.app || '').trim();
      const appId = String(payload?.appId || '').trim();
      if (/^(?:twocode\.|twocode-agent-|com\.bedo\.|com\.google\.gmail$)/i.test(appId)) {
        return null;
      }
      const cacheKey = `${appId}|${appName}`.toLowerCase();
      if (!cacheKey || cacheKey === '|') return null;

      const cached = appLogoCache.get(cacheKey);
      if (cached) {
        if (cached.dataUri) return cached.dataUri;
        if (Date.now() - cached.ts < NEGATIVE_CACHE_TTL_MS) return null;
      }

      if (appLogoInFlight.has(cacheKey)) {
        return await appLogoInFlight.get(cacheKey);
      }

      const promise = (async () => {
        const candidates = buildGenericAppCandidates(appName, appId);
        const lowerAppId = appId.toLowerCase();

        // 1. Fast Start Menu .lnk lookup (ranked by AUMID -> exact name -> exe -> substring)
        const shortcuts = getStartMenuShortcuts();
        let bestLnk = null;
        let bestLnkScore = 0;
        for (const sc of shortcuts) {
          const score = scoreShortcutMatch(sc, { appIdLower: lowerAppId, candidates });
          if (score > bestLnkScore) {
            bestLnkScore = score;
            bestLnk = sc;
          }
        }
        if (bestLnk && bestLnkScore >= 150) {
          const dataUri = await extractNativePathIconDataUri(bestLnk.path);
          if (dataUri) {
            setBoundedMapEntry(appLogoCache, cacheKey, { dataUri, ts: Date.now() }, cacheLimit);
            return dataUri;
          }
        }

        // 2. Direct KnownFolder / Absolute path from AUMID (only if it has a real icon — PowerShell below verifies embedded icons if needed)
        const directExePath = resolveKnownFolderAppIdPath(appId, env, pathMod);
        if (directExePath && fsMod.existsSync(directExePath) && /\.(ico|png|jpe?g|webp|bmp)$/i.test(directExePath)) {
          const dataUri = await extractNativePathIconDataUri(directExePath);
          if (dataUri) {
            setBoundedMapEntry(appLogoCache, cacheKey, { dataUri, ts: Date.now() }, cacheLimit);
            return dataUri;
          }
        }

        if (candidates.length === 0 && !appId) {
          setBoundedMapEntry(appLogoCache, cacheKey, { dataUri: null, ts: Date.now() }, cacheLimit);
          return null;
        }

        // 3. Generic Windows resolver: Registry AppUserModelId -> Ranked Processes (with embedded-icon check & parent/sibling exe) -> Uninstall Registry -> App Paths -> StartApps/AppxManifest
        const psResult = await resolveAppLogoViaPowerShell(appName, appId, candidates);
        if (psResult) {
          setBoundedMapEntry(appLogoCache, cacheKey, { dataUri: psResult, ts: Date.now() }, cacheLimit);
          return psResult;
        }

        // 4. Final fallback: direct KnownFolder exe via Electron if PowerShell returned nothing
        if (directExePath && fsMod.existsSync(directExePath)) {
          const dataUri = await extractNativePathIconDataUri(directExePath);
          if (dataUri) {
            setBoundedMapEntry(appLogoCache, cacheKey, { dataUri, ts: Date.now() }, cacheLimit);
            return dataUri;
          }
        }

        setBoundedMapEntry(appLogoCache, cacheKey, { dataUri: null, ts: Date.now() }, cacheLimit);
        return null;
      })();

      appLogoInFlight.set(cacheKey, promise);
      try {
        return await promise;
      } finally {
        appLogoInFlight.delete(cacheKey);
      }
    } catch {
      return null;
    }
  }

  return {
    extractNativePathIconDataUri,
    getStartMenuShortcuts,
    resolveAppLogo,
  };
}

module.exports = {
  expandWindowsEnvVars,
  parseIconLocation,
  resolveSquirrelShortcutTarget,
  resolveKnownFolderAppIdPath,
  buildGenericAppCandidates,
  scoreShortcutMatch,
  createAppIconResolver,
};
