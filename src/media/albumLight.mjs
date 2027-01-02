const neutral = ['#7896b8', '#b1bdcc', '#6683a5'];

export function lightColors(palette) {
  return new Float32Array(palette.flatMap(color => {
    const channels = color.startsWith('#')
      ? color.slice(1).match(/../g).map(hex => parseInt(hex, 16))
      : color.match(/\d+/g).map(Number);
    return channels.map(n => n / 255);
  }));
}

export function lightBudget({ visible, playing, mode, saver, reduced, rhythm }) {
  const active = visible && playing && !saver && !reduced &&
    ['expanded', 'music-bar', 'focus-bar-media', 'mini-progress'].includes(mode);
  return { fps: active ? (mode === 'expanded' ? 30 : 20) : 0, listen: Boolean(active && rhythm) };
}

// Group nearby colors before choosing distinct swatches so complementary
// artwork keeps both hues instead of averaging to grey.
export function albumPalette(pixels) {
  const buckets = new Map();
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const [r, g, b, alpha] = pixels.subarray(i, i + 4);
    const peak = Math.max(r, g, b);
    const chroma = peak - Math.min(r, g, b);
    if (alpha < 128 || peak < 30 || chroma < 18) continue;
    const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
    const bin = buckets.get(key) ?? { sum: [0, 0, 0], count: 0, score: 0 };
    bin.sum[0] += r;
    bin.sum[1] += g;
    bin.sum[2] += b;
    bin.count++;
    bin.score += chroma;
    buckets.set(key, bin);
  }
  const colors = [];
  for (const bin of [...buckets.values()].sort((a, b) => b.score - a.score)) {
    const scale = Math.max(1, 168 * bin.count / Math.max(...bin.sum));
    const rgb = bin.sum.map(value => Math.round(value * scale / bin.count));
    if (colors.every(c => Math.hypot(...rgb.map((v, i) => v - c[i])) > 85)) colors.push(rgb);
    if (colors.length === 3) break;
  }
  if (!colors.length) return neutral;
  const [main, side = main.map(v => Math.round(v * .74)), glint = main.map(v => Math.round(v * .65 + 89))] = colors;
  return [main, side, glint].map(c => 'rgb(' + c.join(' ') + ')');
}

export function albumLightStrength(mode, tab, playing) {
  const expanded = { music: 1, home: .68, robo: .42, notes: .34, cal: .34 };
  const compact = { 'music-bar': .56, 'focus-bar-media': .45, 'mini-progress': .42, idle: .2 };
  const level = mode === 'expanded' ? expanded[tab] ?? .5 : compact[mode] ?? .16;
  return playing ? level : level * .32;
}
