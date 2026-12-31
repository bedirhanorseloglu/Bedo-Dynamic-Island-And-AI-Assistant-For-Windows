// Start retries immediately, but only release completed lookups in arrival order.
function createNotificationDelivery({ deliver, lookup, needsRetry, schedule = setTimeout, onError }) {
  let tail = Promise.resolve();

  function resolveMetadata(event, initial) {
    if (!needsRetry(event, initial)) return initial;
    return new Promise(resolve => {
      schedule(() => {
        let metadata = initial;
        try {
          const retry = lookup({ ...event, exactIdOnly: true });
          if (retry?.matchedByExactId) metadata = retry;
        } catch {
          // An unavailable Windows database must not block the rest of the queue.
        }
        resolve(metadata);
      }, 180);
    });
  }

  return function enqueue(event, initial) {
    const metadata = resolveMetadata(event, initial);
    tail = tail.then(() => metadata).then(result => deliver(event, result)).catch(onError);
    return tail;
  };
}

module.exports = { createNotificationDelivery };
