export const SAMPLE_COUNT = 22;

export function appendReading(previous, stats) {
  const history = {};
  for (const key of ['cpu', 'ram', 'igpu', 'dgpu']) {
    const value = stats[key + 'Pct'];
    const available = Number.isFinite(value) && (key !== 'dgpu' || stats.dgpuActive);
    history[key] = available
      ? [...(previous?.history[key] ?? []).slice(1 - SAMPLE_COUNT), Math.max(0, Math.min(100, value))]
      : [];
  }
  return { stats, history };
}

// Keep a fixed time scale and start at the first measurement, even after wake.
export function trendPath(samples) {
  if (!samples?.length) return null;
  const start = (SAMPLE_COUNT - samples.length) * 5;
  const y = value => 25 - value * 0.22;
  let line = `M${start} ${y(samples[0])}`;
  // Degenerate segments keep SVG commands compatible for CSS interpolation.
  const first = start + ' ' + y(samples[0]);
  line += (' C' + first + ' ' + first + ' ' + first).repeat(SAMPLE_COUNT - samples.length);
  for (let i = 1; i < samples.length; i++) {
    const x = start + i * 5;
    const mid = x - 2.5;
    line += ` C${mid} ${y(samples[i - 1])} ${mid} ${y(samples[i])} ${x} ${y(samples[i])}`;
  }
  return { line, area: `${line} V28 H${start} Z`, start, end: y(samples.at(-1)) };
}

// Align each retained sample with its new position one interval to the left.
// A zero-length curve opens on the right while the oldest one closes on the left.
export function trendFrames(previous, next) {
  if (!previous || !next || previous.line === next.line) return null;
  const last = '105 ' + previous.end;
  const first = next.line.slice(1, next.line.indexOf(' C'));
  const from = previous.line + ` C${last} ${last} ${last}`;
  const to = `M${first} C${first} ${first} ${first}` + next.line.slice(next.line.indexOf(' C'));
  return {
    line: [from, to],
    area: [`${from} V28 H${previous.start} Z`, `${to} V28 H${next.start} Z`],
  };
}
