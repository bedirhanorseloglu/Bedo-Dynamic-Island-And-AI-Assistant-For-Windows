import { logoBounds } from '../../notifications/logoBounds.mjs';

export function fitLogo({ currentTarget: image }) {
  if (!image.closest('.is-app-avatar:not(.is-call-avatar)')) return;
  image.style.transform = '';
  image.style.clipPath = '';
  const scale = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  const w = canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  const h = canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  try {
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0, w, h);
    const bounds = logoBounds(ctx.getImageData(0, 0, w, h).data, w, h);
    if (!bounds) return;
    const [x, y, width, height] = bounds;
    // object-fit: contain centers the original image inside a square.
    const side = Math.max(w, h);
    const zoom = side / Math.max(width, height);
    const dx = 50 * (w - width - 2 * x) / side;
    const dy = 50 * (h - height - 2 * y) / side;
    image.style.clipPath = `inset(${50 - dy - 50 * height / side}% ${50 + dx - 50 * width / side}% ${50 + dy - 50 * height / side}% ${50 - dx - 50 * width / side}%)`;
    image.style.transform = `scale(${zoom}) translate(${dx}%, ${dy}%)`;
  } catch {
    // Cross-origin images can still render at the standard size.
  }
}
