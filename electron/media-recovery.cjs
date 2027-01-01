'use strict';

// An in-flight status read can schedule its own follow-up (or be interrupted by
// a track change). Never replace that timer with the long idle interval.
function createMediaScheduler({ poll, interval, paused, timers = globalThis }) {
  let timer = null;
  let failures = 0;
  function stop() {
    timers.clearTimeout(timer);
    timer = null;
  }
  function schedule(delay) {
    if (paused()) return;
    stop();
    const retry = failures ? Math.min(15000, 1500 * 2 ** (failures - 1)) : Infinity;
    const current = timer = timers.setTimeout(async () => {
      try { await poll(); } catch { failed(); }
      if (timer === current) schedule();
    }, delay ?? Math.min(interval(), retry));
  }
  function failed() {
    failures = Math.min(5, failures + 1);
  }
  return { schedule, stop, failed, healthy() { failures = 0; } };
}

module.exports = { createMediaScheduler };
