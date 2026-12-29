import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {
  normalizeMatchText,
  isCoverMetadataMatch,
  isBrowserMediaSource,
  getDataUrlDimensions,
} = require('../electron/media-cover-fetcher.cjs');

test('normalizeMatchText handles Turkish characters and strips brackets/punctuation', () => {
  assert.equal(normalizeMatchText('İstanbul (Official Video) [HD]'), 'istanbul');
  assert.equal(normalizeMatchText('Duman - Senden Daha Güzel'), 'duman senden daha güzel');
});

test('isCoverMetadataMatch matches exact and partial titles with artist validation', () => {
  assert.equal(isCoverMetadataMatch('Blinding Lights', 'The Weeknd', 'Blinding Lights', 'The Weeknd'), true);
  assert.equal(isCoverMetadataMatch('Blinding Lights', 'The Weeknd', 'Blinding Lights', 'Other Artist'), false);
  assert.equal(isCoverMetadataMatch('Blinding Lights', '', 'Blinding Lights (Remix)', 'Anyone'), true);
});

test('isBrowserMediaSource distinguishes browsers from PWA _crx_ apps', () => {
  assert.equal(isBrowserMediaSource('chrome.exe'), true);
  assert.equal(isBrowserMediaSource('msedge.exe'), true);
  assert.equal(isBrowserMediaSource('chrome.exe_crx_abc123'), false);
  assert.equal(isBrowserMediaSource('Spotify.exe'), false);
});

test('getDataUrlDimensions parses PNG IHDR header without nativeImage', () => {
  // Minimal 1x1 PNG header (IHDR width=1, height=1)
  const pngHeader = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(pngHeader, 0);
  pngHeader.writeUInt32BE(320, 16);
  pngHeader.writeUInt32BE(180, 20);
  const dataUrl = `data:image/png;base64,${pngHeader.toString('base64')}`;
  assert.deepEqual(getDataUrlDimensions(dataUrl), { width: 320, height: 180, minSide: 180 });
});
