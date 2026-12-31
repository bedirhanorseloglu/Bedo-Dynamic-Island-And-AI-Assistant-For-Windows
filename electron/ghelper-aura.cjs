// G-Helper's notification dictionary groups lighting effects and brightness
// levels together. Only match complete effect names, never GPU Mode: Eco etc.
const names = new Map();
for (const [display, ...aliases] of [
  ['Sabit', 'AuraStatic', 'Static', 'Statik'],
  ['Nefes', 'AuraBreathe', 'Breathe', 'Nefes Alma'],
  ['Renk Döngüsü', 'AuraColorCycle', 'ColorCycle', 'Color Cycle'],
  ['Gökkuşağı', 'AuraRainbow', 'Rainbow'],
  ['Flaş', 'Flash', 'AuraStrobe', 'Strobe'],
  ['Heatmap'], ['GPU Mode', 'GPUMODE'], ['Ambient'], ['Battery'],
  ['Audio Spectrum', 'AUDIO', 'AUDIOSPECTRUM'], ['Audio Pulse', 'AUDIOPULSE'],
  ['Gradient', 'Gradyan'], ['Zone Test', 'ZONETEST'], ['Custom'],
  ['Yıldız', 'Star'], ['Yağmur', 'Rain'], ['Vurgu', 'Highlight'],
  ['Lazer', 'Laser'], ['Dalgalanma', 'Ripple'], ['Kuyruklu Yıldız', 'Comet'],
]) {
  for (const name of [display, ...aliases]) names.set(name.toUpperCase(), display);
}

function auraDisplayName(mode) {
  return names.get(mode.normalize('NFC').toUpperCase());
}

// Key 179 and WMI can apply distinct effects in the same log read.
function createAuraTransition(publish, clock = globalThis, snapshot = mode => mode) {
  const pending = [];
  let timer = null;
  let lastLogAt = -Infinity;
  let lastShownAt = -Infinity;
  let lastName;

  function cancel() {
    if (timer !== null) clock.clearTimeout(timer);
    timer = null;
    pending.length = 0;
    lastName = undefined;
    lastShownAt = -Infinity;
  }

  function schedule() {
    if (timer !== null || !pending.length) return;
    const now = clock.Date.now();
    // Shorten the dwell during fast cycling, keeping each step visible.
    const dwell = Math.max(80, 240 / Math.max(1, pending.length));
    const due = Math.max(pending[0].readyAt, lastShownAt + dwell);
    timer = clock.setTimeout(() => {
      timer = null;
      const entry = pending.shift();
      lastShownAt = clock.Date.now();
      lastName = entry.name;
      publish(entry.value ?? snapshot(entry.mode));
      schedule();
    }, Math.max(0, due - now));
  }

  function enqueue(mode, fromLog) {
    const now = clock.Date.now();
    if (fromLog) {
      lastLogAt = now;
      // The OSD is a fallback for machines without log events.
      if (pending[0]?.fallback) cancel();
    } else if (now - lastLogAt < 500 || pending.some(entry => !entry.fallback)) return;

    const name = auraDisplayName(mode) || mode;
    const previous = pending.at(-1);
    if (previous ? previous.name === name : lastName === name && now - lastShownAt < 500) return;
    // Freeze the preceding RGB packet before the next effect overwrites it.
    if (previous) previous.value = snapshot(previous.mode);
    pending.push({ mode, name, fallback: !fromLog, readyAt: now + 140 });
    schedule();
  }

  return { enqueue, cancel };
}

module.exports = { auraDisplayName, createAuraTransition };
