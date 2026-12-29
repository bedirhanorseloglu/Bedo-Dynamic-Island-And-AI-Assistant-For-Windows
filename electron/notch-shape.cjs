'use strict';

function addSingleNotchRects(rects, offsetX, bodyWidth, height, earRadius, bottomRadius) {
  const bW = Math.round(bodyWidth);
  const h = Math.round(height);
  const eR = Math.round(earRadius);
  const bR = Math.round(bottomRadius);
  const totalWidth = bW + eR * 2;
  const rTop = Math.min(eR, Math.floor(h / 2));
  const rBot = Math.min(bR, Math.floor(bW / 2), Math.floor(h / 2));

  for (let y = 0; y < rTop; y++) {
    const dy = rTop - (y + 0.5);
    const leftX = Math.round(Math.sqrt(Math.max(0, rTop * rTop - dy * dy)));
    const rowWidth = Math.max(0, totalWidth - leftX * 2);
    if (rowWidth > 0) {
      rects.push({ x: offsetX + leftX, y, width: rowWidth, height: 1 });
    }
  }

  const midHeight = h - rBot - rTop;
  if (midHeight > 0) {
    rects.push({ x: offsetX + eR, y: rTop, width: bW, height: midHeight });
  }

  for (let dy = 0; dy < rBot; dy++) {
    const y = h - rBot + dy;
    const distY = dy + 0.5;
    const inset = Math.round(rBot - Math.sqrt(Math.max(0, rBot * rBot - distY * distY)));
    const leftX = offsetX + eR + inset;
    const rowWidth = Math.max(0, bW - inset * 2);
    if (rowWidth > 0) {
      rects.push({ x: leftX, y, width: rowWidth, height: 1 });
    }
  }
}

function buildNotchShapeRects(bodyWidth, height, earRadius, bottomRadius, droplet = 0, canvasWidth = 1040) {
  const bW = Math.round(bodyWidth);
  const h = Math.round(height);
  const eR = Math.round(earRadius);
  const bR = Math.round(bottomRadius);
  const totalWidth = bW + eR * 2;
  const offsetX = Math.round((canvasWidth - totalWidth) / 2);
  const rects = [];

  addSingleNotchRects(rects, offsetX, bW, h, eR, bR);

  // Detached top-bezel circular media droplet to the right when Focus timer + Media are both active
  if (droplet > 0.05) {
    const dBW = Math.round(32 * droplet);
    const dH = Math.round(26 * droplet);
    const dER = Math.round(8 * droplet);
    const dBR = Math.round(13 * droplet);
    const dropletOffsetX = offsetX + totalWidth + 8;
    addSingleNotchRects(rects, dropletOffsetX, dBW, dH, dER, dBR);
  }

  return { rects, totalWidth, height: h, offsetX };
}

module.exports = {
  addSingleNotchRects,
  buildNotchShapeRects,
};
