'use strict';

const { isBrowserMediaSource } = require('./media-cover-fetcher.cjs');

// When the playing browser closes, Windows may select a paused background
// session instead of reporting an empty session. Confirm once across polls.
function createBrowserPlaybackEnd() {
  let waitingFor = '';
  let since = 0;
  let ended = false;
  const key = media => JSON.stringify([media.sourceApp, media.title, media.artist || '']);
  return (current, sample, action, now) => {
    if (action !== 'status' || sample?.isPlaying) {
      waitingFor = '';
      ended = false;
      return 'accept';
    }
    if (!sample?.hasSession) {
      if (current?.isPlaying && isBrowserMediaSource(current.sourceApp)) ended = true;
      return 'accept';
    }
    // Windows can cycle through several paused apps after the foreground
    // player disappears. None of those status reads is a new play intent.
    if (!current?.hasSession && ended && isBrowserMediaSource(sample.sourceApp)) return 'clear';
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
    ended = true;
    return 'clear';
  };
}

module.exports = { createBrowserPlaybackEnd };
