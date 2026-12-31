import { MAX_DOCK_SHORTCUTS } from './dockShortcutsPolicy.mjs';

export const presets = [
  { name: 'YouTube', url: 'https://youtube.com', type: 'youtube' },
  { name: 'Spotify', url: 'https://open.spotify.com', type: 'spotify' },
  { name: 'GitHub', url: 'https://github.com', type: 'github' },
  { name: 'WhatsApp', url: 'https://web.whatsapp.com', type: 'whatsapp' },
  { name: 'Gemini', url: 'https://gemini.google.com', type: 'gemini' },
  { name: 'ChatGPT', url: 'https://chatgpt.com', type: 'custom' },
];

export function shortcutTarget(name, address) {
  const label = name.trim();
  const input = address.trim();
  if (!label || !input) return null;
  if (/^[a-z]:[\\/]/i.test(input) || /^\\\\/.test(input) ||
      (!input.includes('://') && /\.(exe|lnk)$/i.test(input))) {
    return { name: label, path: input, url: input, type: 'native-app', iconUrl: '' };
  }
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(input) && !/^https?:/i.test(input)) return null;
  const url = /^https?:\/\//i.test(input) ? input : 'https://' + input;
  let parsed;
  try { parsed = new URL(url); } catch { return null; }
  if (parsed.username || parsed.password) return null;
  const preset = presets.find(item => new URL(item.url).hostname === parsed.hostname);
  const type = preset?.type || (parsed.hostname === 'google.com' ? 'google' : 'custom');
  const iconUrl = type === 'custom'
    ? 'https://www.google.com/s2/favicons?domain=' + parsed.hostname + '&sz=64' : '';
  return { name: label, url, path: '', type, iconUrl };
}

function identity(app) {
  if (app.aumid) return app.aumid.toLowerCase();
  const target = app.path || app.url || '';
  if (/^https?:\/\//i.test(target)) {
    try { return new URL(target).href; } catch { return target; }
  }
  return target.replaceAll('/', '\\').toLowerCase();
}

export function canPin(apps, target) {
  return Boolean(target && apps.length < MAX_DOCK_SHORTCUTS &&
    !apps.some(app => identity(app) === identity(target)));
}

export function moveShortcut(apps, index, direction) {
  const next = index + direction;
  if (!apps[index] || !apps[next]) return apps;
  const list = apps.slice();
  [list[index], list[next]] = [list[next], list[index]];
  return list;
}
