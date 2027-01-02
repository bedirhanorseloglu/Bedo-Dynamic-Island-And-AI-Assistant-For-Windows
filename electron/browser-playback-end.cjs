'use strict';

const { isBrowserMediaSource } = require('./media-cover-fetcher.cjs');

// When the playing browser closes, Windows may select a paused background
// session instead of reporting an empty session. Confirm once across polls.
function createBrowserPlaybackEnd() {
  let waitingFor = '';
  let since = 0;
  let ignored = '';
  const key = media => JSON.stringify([media.sourceApp, media.title, media.artist || '']);
  return (current, sample, action, now) => {
    if (action !== 'status' || sample?.isPlaying || !sample?.hasSession) {
      waitingFor = '';
      if (action !== 'status' || sample?.isPlaying) ignored = '';
      return 'accept';
    }
    const incoming = key(sample);
    if (!current?.hasSession && ignored === incoming) return 'clear';
    if (!current?.isPlaying || !isBrowserMediaSource(current.sourceApp) ||
        (current.sourceApp === sample.sourceApp && current.title === sample.title)) {
      waitingFor = '';
      return 'accept';
    }
    const playing = key(current);
    if (waitingFor !== playing) {
      waitingFor = playing;
      since = now;
    }
    if (now - since < 1200) return 'retry';
    waitingFor = '';
    ignored = incoming;
    return 'clear';
  };
}

module.exports = { createBrowserPlaybackEnd };
