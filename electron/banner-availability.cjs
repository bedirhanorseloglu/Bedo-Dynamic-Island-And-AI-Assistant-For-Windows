'use strict';

// Only hide the Windows fallback once the watcher has actually read a toast list.
function createBannerAvailability({ sync, timers = globalThis, expiryMs = 30000 }) {
  let available = null;
  let timer;
  let closing = false;
  function report(ready) {
    if (closing) return;
    timers.clearTimeout(timer);
    if (ready) timer = timers.setTimeout(() => report(false), expiryMs);
    if (available === ready) return;
    available = ready;
    return sync();
  }
  function effective(settings, override) {
    if (closing || !available) return { ...settings, suppressWindowsBanners: false };
    return override ? { ...settings, suppressWindowsBanners: true, windowsNotifications: true } : settings;
  }
  function close() {
    closing = true;
    timers.clearTimeout(timer);
    return sync();
  }
  return { report, effective, close, get available() { return available; } };
}

module.exports = { createBannerAvailability };
