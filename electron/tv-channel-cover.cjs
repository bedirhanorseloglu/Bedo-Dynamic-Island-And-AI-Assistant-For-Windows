const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { gunzipSync } = require('node:zlib');

const live = /(?:(?<!\p{L})(?:live(?:stream)?|on air|en direct|en vivo|ao vivo|en directo|in diretta|direkt|canl[ıi](?: yay[ıi]n)?|прямой эфир|مباشر)(?!\p{L})|直播|生放送|실시간)/iu;
const allLiveMarkers = new RegExp(live, 'giu');
const station = /\b(?:tv|news|haber|sport[s]?|channel|iptv|television|canal|kanal)\b/i;
const player = /vlc|iptv|kodi|tvplus|tivimate|mediaplayer|mpv|potplayer/i;
const key = text => text.normalize('NFKD').toLowerCase().replace(/ı/g, 'i')
  .replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}\p{M}+]/gu, '');

function buildIndex(rows) {
  const names = new Map();
  for (const [country, url, ...aliases] of rows) {
    const channel = { country: country === 'UK' ? 'GB' : country, url };
    for (const alias of new Set(aliases.map(key))) {
      if (!alias || /^\d+$/.test(alias)) continue;
      if (!names.has(alias)) names.set(alias, []);
      names.get(alias).push(channel);
    }
  }
  return names;
}

let catalog;
function getIndex() {
  if (!catalog) {
    try {
      catalog = buildIndex(JSON.parse(gunzipSync(readFileSync(join(__dirname, 'tv-logos.json.gz')))));
    } catch {
      catalog = new Map();
    }
  }
  return catalog;
}

function matchName(text, region, index) {
  let name = text.trim();
  const prefix = name.match(/^\[?([a-z]{2})\]?\s*[:|]\s*|^\[([a-z]{2})\]\s*/i);
  if (prefix) name = name.slice(prefix[0].length);
  const suffix = name.match(/\s*[(\[]([a-z]{2})[)\]]$/i);
  if (suffix) name = name.slice(0, -suffix[0].length);
  const code = (prefix?.[1] || prefix?.[2] || suffix?.[1] || '').toUpperCase();
  const country = code === 'UK' ? 'GB' : code;
  const exact = index.get(key(name));
  const matches = exact || index.get(key(name.replace(/\s+(?:english|arabic|français|español|deutsch)$/i, '')));
  if (!matches) return '';
  const candidates = (country || matches.length > 1)
    ? matches.filter(c => c.country === (country || region)) : matches;
  return candidates.length === 1 ? candidates[0].url + '#bedo-tv' : '';
}

function tvChannelCover(data, { browser = false, region = '', index } = {}) {
  const title = String(data.title || '').trim();
  const source = data.sourceApp || '';
  if (!title || /spotify|applemusic|deezer|tidal|winamp|foobar/i.test(source)) return '';
  const fields = [title, data.artist, data.album].filter(Boolean);
  const context = fields.join(' ');
  if (/netflix|disney\+|prime video|s\d+\s*[be]\d+|https?:\/\//i.test(context)) return '';
  const explicit = live.test(context) || /iptv|tvplus|tv\+|tivimate/i.test(context + ' ' + source);
  if (!explicit && !(browser || player.test(source))) return '';
  if (!explicit && (Number(data.duration) > 0 || (data.artist && !station.test(context)))) return '';

  const names = index || getIndex();
  const territory = /tvplus\.com\.tr/i.test(context) ? 'TR' : region.toUpperCase();
  for (const field of fields) {
    const cleaned = field.replace(allLiveMarkers, ' ')
      .replace(/(?:^|\s)(?:watch|izle|İzle|uhd|fhd|hd|sd|4k|1080p|720p)(?=\s|$)/gi, ' ')
      .replace(/^[\s🔴:|–—-]+|[\s:|–—-]+$/gu, '');
    const parts = cleaned.split(/\s*[|–—]\s*|\s+-\s+/);
    if (/^[a-z]{2}$/i.test(parts[0]) && parts.length > 1 && !names.has(key(parts[0]))) {
      parts.splice(0, 2, parts[0] + ':' + parts[1]);
    }
    for (const part of new Set([cleaned, ...parts])) {
      if (/^(?:tv\+|tvplus(?:\.com\.tr)?|youtube|live|tv|news|hd)$/i.test(part.trim())) continue;
      const url = matchName(part, territory, names);
      if (url) return url;
    }
  }
  return '';
}

module.exports = { buildIndex, tvChannelCover };
