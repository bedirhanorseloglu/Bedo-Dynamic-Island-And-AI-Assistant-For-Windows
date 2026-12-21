/**
 * Modular Windows Toast Notification Payload Parser & Deep-Link Resolver.
 *
 * Supports all Windows notification sources:
 * - Direct protocol deep-link URIs (`antigravity-ide://`, `vscode://`, `tg://`, `discord://`, `https://`, etc.)
 * - Safe local document paths (`C:\...\file.pdf`, `.ppt`, images, etc.)
 * - Packaged MSIX / WinUI3 COM Toast Activators (`WhatsApp`, `Teams`, `Outlook`, `Edge`, etc.)
 * - Chromium / Firefox browser COM `notification_helper` activation (including profile & PWA sub-AUMIDs)
 * - Win32 `CustomActivator` COM servers & UWP `IApplicationActivationManager`
 * - Bedo internal notifications (`twocode.calendar`, `com.google.gmail`, `release-whats-new`)
 * - Smart window / browser-tab focus hints when no launch payload exists
 */
'use strict';

const BLOCKED_URI_SCHEMES = new Set([
  'file:',
  'javascript:',
  'vbscript:',
  'data:',
  'blob:',
  'about:',
  'cmd:',
  'powershell:',
  'ms-msdt:',
  'search-ms:',
  'shell:',
  'hcp:',
  'ms-its:',
  'mhtml:',
  'mk:',
  'res:',
]);

const BLOCKED_LOCAL_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.com',
  '.msi',
  '.msp',
  '.ps1',
  '.psm1',
  '.vbs',
  '.vbe',
  '.js',
  '.jse',
  '.wsf',
  '.wsh',
  '.scr',
  '.hta',
  '.reg',
  '.pif',
  '.lnk',
  '.cpl',
  '.dll',
  '.sys',
]);

const BROWSER_FAMILY_PATTERNS = [
  { key: 'chrome', re: /^chrome(?:\.|$)/i },
  { key: 'msedge', re: /^(?:msedge|microsoftedge|microsoft\.microsoftedge)/i },
  { key: 'comet', re: /^comet(?:\.|$)/i },
  { key: 'brave', re: /^brave(?:\.|$)/i },
  { key: 'firefox', re: /^(?:firefox|308046b0af4a39cb|0d797b6d)/i },
  { key: 'opera', re: /^opera(?:\.|$)/i },
  { key: 'vivaldi', re: /^vivaldi(?:\.|$)/i },
  { key: 'arc', re: /^(?:arc|thebrowsercompany\.arc)/i },
  { key: 'zen', re: /^zen(?:\.|$)/i },
];

const WELL_KNOWN_WEB_ALIASES = new Map([
  ['mail.google.com', 'Gmail'],
  ['calendar.google.com', 'Calendar'],
  ['x.com', 'X'],
  ['twitter.com', 'X'],
  ['t.me', 'Telegram'],
  ['youtu.be', 'YouTube'],
  ['chat.openai.com', 'ChatGPT'],
]);

function extractExecutableNameFromShortcut({ target = '', args = '' } = {}) {
  const cleanTarget = String(target || '').trim().replace(/^"(.*)"$/, '$1');
  const cleanArgs = String(args || '').trim();

  // Squirrel apps (Discord, Slack, etc.) point their Start Menu shortcut to Update.exe --processStart App.exe
  if (/(?:^|[\\/])update\.exe$/i.test(cleanTarget) && cleanArgs) {
    const startMatch = /--processStart(?:=|\s+)(?:"([^"]+)"|'([^']+)'|([^\s]+))/i.exec(cleanArgs);
    const rawExe = startMatch ? (startMatch[1] || startMatch[2] || startMatch[3] || '') : '';
    if (rawExe) {
      const base = rawExe.split(/[\\/]/).pop().replace(/\.exe$/i, '').trim();
      if (base && base.length >= 2) return base;
    }
  }

  if (cleanTarget && /\.exe$/i.test(cleanTarget)) {
    const base = cleanTarget.split(/[\\/]/).pop().replace(/\.exe$/i, '').trim();
    if (base && base.length >= 2 && !/^update$/i.test(base)) return base;
  }

  return '';
}

function resolveShortcutExecutableName(appId, appName = '', shortcuts = []) {
  if (!Array.isArray(shortcuts) || shortcuts.length === 0) return '';
  const lowerId = String(appId || '').trim().toLowerCase();
  const lowerName = String(appName || '').trim().toLowerCase();

  if (lowerId) {
    const exact = shortcuts.find((s) => s?.appIdLower === lowerId && s?.exeName);
    if (exact) return String(exact.exeName).trim();

    const prefixMatches = shortcuts
      .filter((s) => {
        const cand = String(s?.appIdLower || '').trim();
        if (!cand || !s?.exeName) return false;
        return lowerId.startsWith(`${cand}.`) || lowerId.startsWith(`${cand}!`) || lowerId.startsWith(`${cand}_`);
      })
      .sort((a, b) => b.appIdLower.length - a.appIdLower.length);
    if (prefixMatches.length > 0) return String(prefixMatches[0].exeName).trim();
  }

  if (lowerName && lowerName.length >= 2) {
    const byName = shortcuts.find((s) => s?.nameLower === lowerName && s?.exeName);
    if (byName) return String(byName.exeName).trim();
  }

  return '';
}

function decodeXmlAttrEntities(raw) {
  if (!raw) return '';
  return String(raw)
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function isSafeLocalDocumentPath(raw) {
  const clean = String(raw || '').trim();
  if (!clean || /[\r\n\0"<>|]/.test(clean)) return false;
  if (!/^[a-zA-Z]:\\/.test(clean)) return false;
  const dotIdx = clean.lastIndexOf('.');
  if (dotIdx <= clean.lastIndexOf('\\')) return false;
  const ext = clean.slice(dotIdx).toLowerCase();
  if (BLOCKED_LOCAL_EXTENSIONS.has(ext)) return false;
  return true;
}

function isSafeLaunchUri(raw) {
  const clean = String(raw || '').trim();
  if (!clean || /[\r\n\0]/.test(clean)) return false;
  if (/^[a-zA-Z]:\\/.test(clean)) return false;
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]{1,31}):/.exec(clean);
  if (!schemeMatch) return false;
  const scheme = `${schemeMatch[1].toLowerCase()}:`;
  if (BLOCKED_URI_SCHEMES.has(scheme)) return false;
  try {
    const parsed = new URL(clean);
    if (BLOCKED_URI_SCHEMES.has(parsed.protocol.toLowerCase())) return false;
    return true;
  } catch {
    return false;
  }
}

function isPackagedAumid(appId) {
  const clean = String(appId || '').trim();
  return Boolean(clean && clean.includes('!') && !/[\r\n\0"<>|&^;]/.test(clean));
}

function extractEmbeddedWebUrl(text) {
  const raw = String(text || '');
  if (!raw) return '';
  const match = /https?:\/\/[^\s"'<>|]+/i.exec(raw);
  if (!match) return '';
  const candidate = match[0].replace(/[),.;]+$/, '');
  return isSafeLaunchUri(candidate) ? candidate : '';
}

function extractGmailEntryLink(entryXml) {
  if (!entryXml || typeof entryXml !== 'string') return '';
  const linkRe = /<link\b([^>]*)\/?>/gi;
  let m;
  while ((m = linkRe.exec(entryXml)) !== null) {
    const attrs = m[1];
    const hrefMatch = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    if (!hrefMatch) continue;
    const href = decodeXmlAttrEntities(hrefMatch[1] !== undefined ? hrefMatch[1] : hrefMatch[2]).trim();
    if (href && /^https:\/\/mail\.google\.com\//i.test(href) && isSafeLaunchUri(href)) {
      return href;
    }
  }
  return '';
}

function resolveShortcutToastClsid(appId, shortcuts = []) {
  const lower = String(appId || '').trim().toLowerCase();
  if (!lower || !Array.isArray(shortcuts) || shortcuts.length === 0) return '';

  // 1. Exact AUMID match
  const exact = shortcuts.find((s) => s?.appIdLower === lower && s?.toastActivatorClsid);
  if (exact) return String(exact.toastActivatorClsid).trim();

  // 2. Prefix / profile / PWA sub-AUMID match (e.g. Chrome.UserData.Profile1 -> Chrome,
  //    Comet.IDIAWIINZMID6CWUJC6566RNZA.Profile1 -> Comet.IDIAWIINZMID6CWUJC6566RNZA,
  //    MSEdge._crx_abc -> MSEdge)
  const prefixMatches = shortcuts
    .filter((s) => {
      const candidate = String(s?.appIdLower || '').trim();
      if (!candidate || !s?.toastActivatorClsid) return false;
      if (lower.startsWith(`${candidate}.`) || lower.startsWith(`${candidate}!`) || lower.startsWith(`${candidate}_`)) {
        return true;
      }
      return false;
    })
    .sort((a, b) => b.appIdLower.length - a.appIdLower.length);
  if (prefixMatches.length > 0) {
    return String(prefixMatches[0].toastActivatorClsid).trim();
  }

  // 3. Browser family match (e.g. Microsoft.MicrosoftEdge.Stable_... -> MSEdge if shortcut exists)
  const family = BROWSER_FAMILY_PATTERNS.find((f) => f.re.test(lower));
  if (family) {
    const famMatch = shortcuts.find(
      (s) => s?.toastActivatorClsid && s?.appIdLower && family.re.test(s.appIdLower)
    );
    if (famMatch) return String(famMatch.toastActivatorClsid).trim();
  }

  return '';
}

function extractSiteHints({ url = '', appId = '', app = '', title = '', body = '', toastLaunch = '' } = {}) {
  const webUrl = extractEmbeddedWebUrl(`${url} ${toastLaunch} ${body} ${title}`);
  if (webUrl) {
    try {
      const host = new URL(webUrl).hostname.toLowerCase().replace(/^www\./, '');
      if (WELL_KNOWN_WEB_ALIASES.has(host)) {
        return WELL_KNOWN_WEB_ALIASES.get(host);
      }
      const parts = host.split('.').filter(Boolean);
      const stripped = parts.length >= 3 && /^(web|app|m|mobile|mail|chat|my|portal)$/i.test(parts[0])
        ? parts[1]
        : parts[0];
      if (stripped && stripped.length >= 2) return stripped;
    } catch {}
  }

  // Fallback: extract bare domain mentions like "github.com/org/repo" or "example.io" from title/body
  const bareDomainMatch = /\b([a-z0-9-]+)\.(?:com|org|net|io|ai|app|dev|co|tv|so|me|gg)\b/i.exec(
    `${title} ${body}`
  );
  if (bareDomainMatch) {
    const fullDomain = bareDomainMatch[0].toLowerCase();
    if (WELL_KNOWN_WEB_ALIASES.has(fullDomain)) return WELL_KNOWN_WEB_ALIASES.get(fullDomain);
    if (bareDomainMatch[1].length >= 2) return bareDomainMatch[1];
  }

  return '';
}

function parseToastPayloadXml(xmlText) {
  if (!xmlText || typeof xmlText !== 'string') {
    return { launch: '', activationType: '', protocolUrl: '', localFilePath: '', fallbackUrl: '' };
  }

  const toastTagMatch = /<toast\b([^>]*)>/i.exec(xmlText);
  const toastAttrs = toastTagMatch ? toastTagMatch[1] : '';

  const pickAttr = (attrStr, name) => {
    const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
    const m = re.exec(attrStr);
    if (!m) return '';
    return decodeXmlAttrEntities(m[1] !== undefined ? m[1] : m[2]).trim();
  };

  let launch = pickAttr(toastAttrs, 'launch');
  let activationType = pickAttr(toastAttrs, 'activationType').toLowerCase();
  let protocolUrl = '';
  let localFilePath = '';

  if (launch && (activationType === 'protocol' || isSafeLaunchUri(launch))) {
    if (isSafeLaunchUri(launch)) {
      protocolUrl = launch;
      if (!activationType) activationType = 'protocol';
    } else if (activationType === 'protocol' && isSafeLocalDocumentPath(launch)) {
      localFilePath = launch;
    }
  } else if (launch && isSafeLocalDocumentPath(launch)) {
    localFilePath = launch;
  }

  // Some apps put the deep-link inside the primary <action activationType="protocol" arguments="..."/>
  if (!protocolUrl && !localFilePath) {
    const actionRe = /<action\b([^>]*)>/gi;
    let actMatch;
    while ((actMatch = actionRe.exec(xmlText)) !== null) {
      const attrs = actMatch[1];
      const actType = pickAttr(attrs, 'activationType').toLowerCase();
      const actArgs = pickAttr(attrs, 'arguments');
      if (actType === 'protocol' && isSafeLaunchUri(actArgs)) {
        protocolUrl = actArgs;
        if (!launch) {
          launch = actArgs;
          activationType = 'protocol';
        }
        break;
      }
      if (actType === 'protocol' && isSafeLocalDocumentPath(actArgs)) {
        localFilePath = actArgs;
        if (!launch) {
          launch = actArgs;
          activationType = 'protocol';
        }
        break;
      }
    }
  }

  const fallbackUrl =
    (protocolUrl && /^https?:\/\//i.test(protocolUrl) ? protocolUrl : '') ||
    extractEmbeddedWebUrl(launch);

  return {
    launch,
    activationType,
    protocolUrl,
    localFilePath,
    fallbackUrl,
  };
}

function toastXmlMatchesNotification(xmlText, { title = '', body = '' } = {}) {
  const xmlLower = String(xmlText || '').toLowerCase();
  if (!xmlLower) return false;
  const cleanTitle = String(title || '').trim().toLowerCase();
  const cleanBody = String(body || '').trim().toLowerCase();
  if (!cleanTitle && !cleanBody) return true;
  if (cleanTitle.length >= 3 && xmlLower.includes(cleanTitle)) return true;
  if (cleanBody.length >= 4) {
    const bodySnippet = cleanBody.split(/\r?\n/)[0].trim().slice(0, 48);
    if (bodySnippet.length >= 4 && xmlLower.includes(bodySnippet)) return true;
  }
  return false;
}

function resolveNotificationActivationPlan({
  url = '',
  appId = '',
  app = '',
  title = '',
  toastLaunch = '',
  toastActivationType = '',
  body = '',
  xmlPayload = null,
} = {}) {
  const cleanAppId = String(appId || '').trim();
  const lowerAppId = cleanAppId.toLowerCase();

  // Internal Bedo notifications
  if (lowerAppId === 'twocode.calendar') {
    return {
      strategy: 'internal-calendar',
      protocolUrl: '',
      localFilePath: '',
      invokedArgs: '',
      fallbackUrl: '',
      siteHint: '',
      isPackaged: false,
    };
  }

  const directUrl = String(url || '').trim();
  if (directUrl && isSafeLaunchUri(directUrl)) {
    return {
      strategy: 'protocol',
      protocolUrl: directUrl,
      localFilePath: '',
      invokedArgs: '',
      fallbackUrl: /^https?:\/\//i.test(directUrl) ? directUrl : '',
      siteHint: extractSiteHints({ url: directUrl, appId: cleanAppId, app, title, body }),
      isPackaged: isPackagedAumid(cleanAppId),
    };
  }

  if (lowerAppId === 'com.google.gmail') {
    return {
      strategy: 'protocol',
      protocolUrl: 'https://mail.google.com/',
      localFilePath: '',
      invokedArgs: '',
      fallbackUrl: 'https://mail.google.com/',
      siteHint: 'Gmail',
      isPackaged: false,
    };
  }

  const fromXml = xmlPayload || {
    launch: '',
    activationType: '',
    protocolUrl: '',
    localFilePath: '',
    fallbackUrl: '',
  };
  const launch = String(toastLaunch || fromXml.launch || '').trim();
  const activationType = String(toastActivationType || fromXml.activationType || '').trim().toLowerCase();
  const siteHint = extractSiteHints({ url: directUrl, appId: cleanAppId, app, title, body, toastLaunch: launch });

  const protocolUrl =
    (launch && (activationType === 'protocol' || isSafeLaunchUri(launch)) && isSafeLaunchUri(launch)
      ? launch
      : '') ||
    (fromXml.protocolUrl && isSafeLaunchUri(fromXml.protocolUrl) ? fromXml.protocolUrl : '');

  if (protocolUrl) {
    return {
      strategy: 'protocol',
      protocolUrl,
      localFilePath: '',
      invokedArgs: launch,
      fallbackUrl: extractEmbeddedWebUrl(protocolUrl) || fromXml.fallbackUrl || '',
      siteHint,
      isPackaged: isPackagedAumid(cleanAppId),
    };
  }

  const localFilePath =
    (launch && isSafeLocalDocumentPath(launch) ? launch : '') ||
    (fromXml.localFilePath && isSafeLocalDocumentPath(fromXml.localFilePath) ? fromXml.localFilePath : '');

  if (localFilePath) {
    return {
      strategy: 'local-file',
      protocolUrl: '',
      localFilePath,
      invokedArgs: launch,
      fallbackUrl: '',
      siteHint,
      isPackaged: isPackagedAumid(cleanAppId),
    };
  }

  const fallbackUrl =
    fromXml.fallbackUrl || extractEmbeddedWebUrl(launch) || extractEmbeddedWebUrl(body);

  return {
    strategy: isPackagedAumid(cleanAppId) ? 'uwp-aumid' : 'com-or-focus',
    protocolUrl: '',
    localFilePath: '',
    invokedArgs: launch,
    fallbackUrl,
    siteHint,
    isPackaged: isPackagedAumid(cleanAppId),
  };
}

module.exports = {
  decodeXmlAttrEntities,
  isSafeLaunchUri,
  isSafeLocalDocumentPath,
  isPackagedAumid,
  extractEmbeddedWebUrl,
  extractGmailEntryLink,
  extractExecutableNameFromShortcut,
  resolveShortcutExecutableName,
  resolveShortcutToastClsid,
  extractSiteHints,
  parseToastPayloadXml,
  toastXmlMatchesNotification,
  resolveNotificationActivationPlan,
};
