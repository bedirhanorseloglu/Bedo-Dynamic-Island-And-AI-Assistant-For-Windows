import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, tvChannelCover } from '../electron/tv-channel-cover.cjs';

const index = buildIndex([
  ['TR', 'tr', 'Kanal D'], ['RO', 'ro', 'Kanal D'],
  ['UK', 'bbc', 'BBC News', 'BBC World News'],
  ['FR', 'fr', 'France 24'], ['DE', 'de', 'ZDF'],
  ['CN', 'cn', 'CCTV-1', '中央电视台综合频道'], ['QA', 'qa', 'Al Jazeera', 'الجزيرة'],
]);
const resolve = (title, region = '', extra = {}) =>
  tvChannelCover({ title, ...extra }, { browser: true, region, index });

test('channel name, aliases and live markers work across languages', () => {
  for (const [title, logo] of [
    ['BBC World News Live HD', 'bbc'], ['UK: BBC News Live', 'bbc'],
    ['France 24 en direct', 'fr'], ['ZDF Livestream', 'de'],
    ['中央电视台综合频道 直播', 'cn'], ['الجزيرة مباشر', 'qa'],
    ['Watch Al Jazeera English Live', 'qa'],
  ]) assert.equal(resolve(title), logo + '#bedo-tv', title);
});

test('explicit broadcast territory precedes device region, ambiguity stays unresolved', () => {
  assert.equal(resolve('Kanal D Canlı Yayın İzle | TV+', 'TR'), 'tr#bedo-tv');
  assert.equal(resolve('Kanal D', 'RO'), 'ro#bedo-tv');
  assert.equal(resolve('TR | Kanal D HD', 'RO'), 'tr#bedo-tv');
  assert.equal(resolve('Kanal D (RO) Live', 'TR'), 'ro#bedo-tv');
  assert.equal(resolve('Kanal D', 'US'), '');
  assert.equal(resolve('Kanal D', ''), '');
});

test('programme metadata can identify a channel but music and movies keep their own artwork', () => {
  assert.equal(resolve('Morning bulletin', '', { artist: 'BBC News' }), 'bbc#bedo-tv');
  assert.equal(resolve('BBC News', '', { duration: 2500 }), '');
  assert.equal(resolve('BBC News Live', '', { sourceApp: 'Spotify' }), '');
  assert.equal(resolve('ZDF | Netflix'), '');
  assert.equal(resolve('France 24 S01E01 | TV+'), '');
  assert.equal(resolve('BBC Newsroom Live'), '');
});

test('packaged local directory resolves stations without a network request', () => {
  for (const title of ['TRT 1 Canlı İzle', 'BBC News Live', 'France 24 en direct', 'NHK World-Japan Live', 'CNN Live', 'Rai 1 in diretta']) {
    assert.match(tvChannelCover({ title }, { browser: true }), /^https:\/\/.+#bedo-tv$/, title);
  }
});
