'use strict';

const { computeDataUrlSignature } = require('./media-cover-policy.cjs');

// Windows may label an ICO or transparent PNG as JPEG. Inspect the header
// before decoding, and never decode full-size album art just to check alpha.
function looksLikeIcon(src, nativeImage) {
  if (/^data:image\/(?:x-icon|vnd\.microsoft\.icon|ico)[;,]/i.test(src)) return true;
  if (/^https?:/i.test(src)) return /\/(?:favicon(?:-\d+x\d+)?\.(?:png|ico)|[^/?]+\.ico)(?:[?#]|$)/i.test(src);
  if (!src.startsWith('data:image/')) return false;
  const offset = src.indexOf(',') + 1;
  const header = Buffer.from(src.slice(offset, offset + 40), 'base64');
  if (header.length < 26) return false;
  if (header.readUInt32LE(0) === 0x00010000) return true;
  if (header.readUInt32BE(0) !== 0x89504e47) return false;
  const width = header.readUInt32BE(16);
  if (!width || width !== header.readUInt32BE(20) || width > 512) return false;
  if (width <= 48) return true;
  if (![3, 4, 6].includes(header[25])) return false;
  try {
    const image = nativeImage.createFromDataURL(src);
    if (image.isEmpty()) return true;
    const pixels = image.resize({ width: 16, height: 16 }).toBitmap();
    // A circular logo leaves substantial transparent corners, unlike a
    // rectangular cover with a few antialiased pixels around its edges.
    if (pixels.length !== 1024) return false;
    const clear = i => pixels[i * 4 + 3] < 50;
    if (![0, 15, 240, 255].every(clear)) return false;
    let count = 0;
    for (let i = 0; i < 256; i++) if (clear(i)) count++;
    return count >= 28;
  } catch {
    return false;
  }
}

function createBrowserCoverGuard(nativeImage) {
  let lastSignature = '';
  let lastWasIcon = false;
  let candidate = '';
  let candidateAt = 0;
  return function inspect({ src, cached, current, changed, elapsed }) {
    if (!src || typeof src !== 'string') return { thumbnail: '', pending: false };
    const signature = computeDataUrlSignature(src);
    if (!signature || signature !== lastSignature) {
      lastSignature = signature;
      lastWasIcon = looksLikeIcon(src, nativeImage);
    }
    const known = src === cached || (!changed && src === current);
    // A forced refresh supplies a fresh sample. Never publish or cache
    // the first, possibly opaque, placeholder while the track is changing.
    if (known || changed || lastWasIcon) candidate = '';
    let pending = !known && (changed || elapsed < 180);
    // A new image can precede the title update. Keep the good cover until
    // the next sample confirms the replacement on this same timeline.
    if (!changed && current?.startsWith('data:image/') && !known && !lastWasIcon && signature) {
      if (candidate !== signature || elapsed < candidateAt) {
        candidate = signature;
        candidateAt = elapsed;
      }
      pending = elapsed - candidateAt < 180;
    }
    return { thumbnail: lastWasIcon || pending ? '' : src, pending };
  };
}

module.exports = { createBrowserCoverGuard };
