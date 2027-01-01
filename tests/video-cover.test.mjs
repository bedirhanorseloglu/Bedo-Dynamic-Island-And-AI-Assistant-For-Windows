import test from 'node:test';
import assert from 'node:assert/strict';
import { identifyVideo, fetchVideoCover } from '../electron/video-cover.cjs';

test('episode detection works across providers and languages', () => {
  for (const [title, name] of [
    ['Prens S03 B03 İzle', 'Prens'],
    ['Stranger Things S01E01: Chapter One | Netflix', 'Stranger Things'],
    ['Severance 1. Sezon 2. Bölüm - Apple TV+', 'Severance'],
    ['Fallout 1x02 | Prime Video', 'Fallout'],
    ['Watch The Bear Season 3 Episode 2 | Disney+', 'The Bear'],
  ]) {
    const result = identifyVideo({ title });
    assert.equal(result.name, name);
    assert.equal(result.series, true);
  }
  assert.equal(identifyVideo({ title: 'Episode 6', album: 'Dark' }).name, 'Dark');
});

test('film metadata can come from service, app, or long browser session', () => {
  assert.equal(identifyVideo({ title: 'Roma', artist: 'Netflix' }).name, 'Roma');
  assert.equal(identifyVideo({ title: 'Soul', sourceApp: 'DisneyPlus.App' }).name, 'Soul');
  assert.equal(identifyVideo({ title: 'Arrival', duration: 7000 }, true).tentative, true);
  assert.equal(identifyVideo({ title: 'Track', artist: 'Band' }, true), null);
  assert.equal(identifyVideo({ title: 'Track S02E03', sourceApp: 'Spotify' }), null);
  assert.equal(identifyVideo({ title: 'https://example.org/S01E01' }), null);
});

const poster = n => 'https://images.metahub.space/poster/small/tt' + n + '/img';
const response = data => ({ ok: true, json: async () => data });

test('match release year and prevent unrelated or untrusted artwork', async () => {
  const film = identifyVideo({ title: 'Dune (2021) | Max' });
  const request = async () => response({ metas: [
    { name: 'Dune', type: 'movie', releaseInfo: '1984', poster: poster(1) },
    { name: 'Dune', type: 'movie', releaseInfo: '2021', poster: 'https://example.org/image' },
    { name: 'Dune', type: 'movie', releaseInfo: '2021', poster: poster(2) },
  ] });
  assert.equal(await fetchVideoCover(film, request), poster(2));
  assert.equal(await fetchVideoCover({ ...film, year: '2000' }, request), '');
});

test('translated films require corroborating runtime and fail quietly offline', async () => {
  const film = identifyVideo({ title: 'Yıldızlararası | Netflix', duration: 10140 });
  const request = async url => response(url.includes('/meta/') ? { meta: { runtime: '169 min' } } :
    { metas: [{ name: 'Interstellar', type: 'movie', poster: poster(3) }] });
  assert.equal(await fetchVideoCover(film, request), poster(3));
  assert.equal(await fetchVideoCover({ ...film, duration: 8400 }, request), '');
  assert.equal(await fetchVideoCover(film, async () => { throw Error('offline'); }), '');
});

test('series searches exclude service, episode and artist metadata', async () => {
  const urls = [];
  const video = identifyVideo({ title: 'Dark S02E02 - Netflix', artist: 'private' });
  assert.equal(await fetchVideoCover(video, async url => {
    urls.push(url);
    return response({ metas: [{ name: 'Dark', type: 'series', poster: poster(4) }] });
  }), poster(4));
  assert.deepEqual(urls, ['https://v3-cinemeta.strem.io/catalog/series/top/search=Dark.json']);
});
