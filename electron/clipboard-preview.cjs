'use strict';

// A V8 substring can retain the backing store of the entire clipboard string.
function clipboardPreview(text) {
  if (!text) return '';
  return Buffer.from(text.slice(0, 400), 'utf16le').toString('utf16le');
}

function resizeWithin(image, size, limit) {
  if (Math.max(size.width, size.height) <= limit) return image;
  const edge = size.width >= size.height ? 'width' : 'height';
  return image.resize({ [edge]: limit, quality: 'good' });
}

function imageKey(image, size) {
  const sample = resizeWithin(image, size, 24).toBitmap();
  return `${size.width}x${size.height}:${sample.toString('base64')}`;
}

module.exports = { clipboardPreview, resizeWithin, imageKey };
