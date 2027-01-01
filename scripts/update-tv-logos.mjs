// Refresh the local metadata index with node scripts/update-tv-logos.mjs.
// Source: https://github.com/iptv-org/api (Unlicense). No streams or image bytes.
import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

async function load(key) {
  if (process.argv.includes('--local')) return JSON.parse(await readFile('output/tv-' + key + '.json', 'utf8'));
  const response = await fetch('https://iptv-org.github.io/api/' + key + '.json', { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error(key + ': ' + response.status);
  return response.json();
}

const [channels, logos] = await Promise.all(['channels', 'logos'].map(load));
const hosts = new Set(['i.imgur.com', 'upload.wikimedia.org', 'images.pluto.tv', 'jiotvimages.cdn.jio.com',
  'static.wikia.nocookie.net', 'xstreamcp-assets-msp.streamready.in', 'i.ibb.co', 'dtil.tmsimg.com',
  'ltsk-cdn.s3.eu-west-1.amazonaws.com', 'imgx.fubo.tv']);
const best = new Map();
for (const logo of logos) {
  if (!logo.in_use || !logo.url.startsWith('https://')) continue;
  const url = new URL(logo.url);
  if (!hosts.has(url.host) || url.username || url.password) continue;
  const score = (logo.feed ? 0 : 8) + (logo.tags.includes('horizontal') ? 0 : 2)
    + (url.hostname === 'upload.wikimedia.org' ? 1 : 0);
  if ((best.get(logo.channel)?.score ?? -1) < score) best.set(logo.channel, { score, url: url.href });
}

const rows = [];
for (const channel of channels) {
  const logo = best.get(channel.id);
  if (!logo || channel.closed || channel.is_nsfw || channel.replaced_by) continue;
  rows.push([channel.country, logo.url, channel.name, ...channel.alt_names]);
}
if (rows.length < 10000) throw Error('Incomplete TV logo index');
const data = gzipSync(JSON.stringify(rows), { level: 9 });
await writeFile(new URL('../electron/tv-logos.json.gz', import.meta.url), data);
console.log(rows.length, 'channels,', new Set(rows.map(row => row[0])).size, 'countries and territories,', data.length, 'bytes');
