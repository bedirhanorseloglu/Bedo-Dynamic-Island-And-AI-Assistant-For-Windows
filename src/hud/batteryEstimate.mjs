const minute = 60000;

export function compactBatteryTime(eta, percent, language, t) {
  if (eta?.status !== 'ok' || !Number.isFinite(eta.minutes) || eta.minutes < 1) {
    return language === 'tr' ? `%${percent}` : `${percent}%`;
  }
  const hours = Math.floor(eta.minutes / 60);
  const minutes = eta.minutes % 60;
  const key = !hours ? 'shortMinutes' : !minutes ? 'shortHours' : 'shortHoursMinutes';
  return (eta.source === 'trend' ? '≈' : '') + t('battery.' + key, { hours, minutes });
}

// Only use observed changes within the current power cycle. A single rounded
// percentage step is too sensitive to where in that step the app started.
export function createBatteryEstimate() {
  let samples = [];
  let previousMode;
  let previousTime;
  let limit = 100;
  return function estimate(battery, windows, now = Date.now()) {
    if (windows?.batteryPresent === false) {
      samples = [];
      limit = 100;
      return null;
    }
    const charging = battery.charging;
    const mode = charging ? 'charging' : 'discharging';
    const percent = Math.round(battery.level * 100);
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) return null;
    const max = charging ? 720 : 1440;
    const valid = value => Number.isFinite(value) && value >= 1 && value <= max;
    const sameMode = windows?.mode === mode;
    const configured = windows?.chargeLimit ?? (sameMode && charging ? windows?.targetPercent : null);
    if (configured >= 40 && configured <= 100) limit = configured;
    const targetPercent = charging ? limit : 0;
    const direction = charging ? 1 : -1;
    const last = samples.at(-1);
    if (previousMode !== mode || now < previousTime || now - previousTime > 10 * minute ||
        (last && (percent - last.percent) * direction < 0)) samples = [];
    previousMode = mode;
    previousTime = now;
    samples = samples.filter(s => now - s.time <= 30 * minute);
    if (samples.at(-1)?.percent !== percent) samples.push({ percent, time: now });
    const base = { mode, percent, targetPercent };
    if (charging && percent >= limit) {
      samples = [];
      return { ...base, minutes: 0, status: percent === 100 ? 'full' : 'limit-reached' };
    }
    if (sameMode && windows.status === 'ok' && valid(windows.minutes)) return windows;
    const remaining = Math.abs(targetPercent - percent);
    const adjust = minutes => charging && limit < 100 && valid(minutes)
      ? Math.max(1, Math.round(minutes * remaining / (100 - percent))) : minutes;
    const system = adjust(charging ? windows?.systemChargeMinutes : windows?.systemRemainingMinutes);
    if (valid(system)) return { ...base, status: 'ok', source: 'windows', minutes: system };
    const seconds = charging ? battery.chargingTime : battery.dischargingTime;
    const browser = seconds > 0 ? adjust(Math.max(1, Math.round(seconds / 60))) : null;
    if (valid(browser)) return { ...base, status: 'ok', source: 'browser', minutes: browser };

    const first = samples[0];
    const latest = samples.at(-1);
    const delta = Math.abs(latest.percent - first.percent);
    const elapsed = latest.time - first.time;
    const sinceChange = now - latest.time;
    if (delta >= 2 && elapsed >= minute && sinceChange <= Math.max(3 * minute, 2 * elapsed / delta)) {
      const minutes = Math.round((remaining * elapsed / delta - sinceChange) / minute);
      if (valid(minutes)) return { ...base, status: 'ok', source: 'trend', minutes };
    }
    return { ...base, status: 'unavailable', source: 'none', minutes: null };
  };
}
