import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserCoverGuard } from '../electron/browser-cover-guard.cjs';
import { evaluateIncomingTrackCover } from '../electron/media-cover-policy.cjs';

function png(size, type = 6) {
  const header = Buffer.alloc(32);
  header.writeUInt32BE(0x89504e47);
  header.writeUInt32BE(size, 16);
  header.writeUInt32BE(size, 20);
  header[25] = type;
  return 'data:image/png;base64,' + header.toString('base64');
}

test('browser transition does not publish or cache a temporary opaque image', () => {
  const inspect = createBrowserCoverGuard();
  const first = inspect({ src: png(128, 2), changed: true, elapsed: 0 });
  assert.deepEqual(first, { thumbnail: '', pending: true });
  const decision = evaluateIncomingTrackCover({
    incoming: first, titleChanged: true, isBrowserSource: true,
  });
  assert.equal(decision.thumbnail, '');
  assert.equal(decision.shouldCacheForTrack, false);
  assert.equal(decision.shouldForceThumbRepoll, true);
  assert.equal(inspect({ src: png(128, 2), elapsed: 90 }).pending, true);
  assert.equal(inspect({ src: png(600), elapsed: 300 }).thumbnail, png(600));
});

test('an image arriving before its title cannot displace the current cover in one poll', () => {
  const inspect = createBrowserCoverGuard();
  const current = png(600);
  const src = png(800);
  assert.equal(inspect({ src, current, elapsed: 6000 }).pending, true);
  assert.equal(inspect({ src, current, elapsed: 6080 }).thumbnail, '');
  assert.equal(inspect({ src, current, elapsed: 6300 }).thumbnail, src);
  assert.equal(inspect({ src, current, changed: true, elapsed: 0 }).thumbnail, '');
});

test('known artwork appears immediately, even on rapid skips', () => {
  const inspect = createBrowserCoverGuard();
  const cached = png(900);
  assert.equal(inspect({ src: cached, cached, changed: true, elapsed: 0 }).thumbnail, cached);
  for (const src of [png(128), png(192), png(256)]) {
    assert.equal(inspect({ src, changed: true, elapsed: 0 }).thumbnail, '');
  }
  const incoming = inspect({ src: png(32), elapsed: 700 });
  const result = evaluateIncomingTrackCover({ incoming, currentCachedThumbnail: cached, isBrowserSource: true });
  assert.equal(result.thumbnail, cached);
});

test('persistent favicons and transparent logos are rejected without repeated image decoding', () => {
  const pixels = Buffer.alloc(1024, 255);
  for (let i = 0; i < 256; i++) {
    if (Math.hypot(i % 16 - 7.5, Math.floor(i / 16) - 7.5) > 8) pixels[i * 4 + 3] = 0;
  }
  let calls = 0;
  const inspect = createBrowserCoverGuard({ createFromDataURL() {
    calls++;
    return { isEmpty: () => false, resize: () => ({ toBitmap: () => pixels }) };
  } });
  for (const src of ['https://example.org/favicon.ico', 'data:image/x-icon;base64,AAAA', png(32), png(256), png(256)]) {
    assert.equal(inspect({ src, elapsed: 4000 }).thumbnail, '');
  }
  assert.equal(calls, 1);
  pixels.fill(255);
  assert.equal(inspect({ src: png(160), elapsed: 300 }).thumbnail, png(160));
  assert.equal(inspect({ src: png(1024), elapsed: 300 }).thumbnail, png(1024));
  assert.equal(calls, 2);
});
