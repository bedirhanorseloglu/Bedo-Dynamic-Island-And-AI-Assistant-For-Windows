'use strict';

// Windows can select any paused session after the foreground player closes.
function createMediaPlaybackEnd() {
  let waitingFor = '';
  let since = 0;
  let ended = false;
  const key = media => JSON.stringify([media.sourceApp, media.title, media.artist || '']);
  return (current, sample, action, now) => {
    if (action !== 'status' || (sample?.hasSession && sample.isPlaying)) {
      waitingFor = '';
      ended = false;
      return 'accept';
    }
    if (!current?.hasSession) return ended && sample?.hasSession ? 'clear' : 'accept';
    // Windows can cycle through several paused apps after the foreground
    // player disappears. None of those status reads is a new play intent.
    const sameSource = !current.sourceApp || !sample?.sourceApp || current.sourceApp === sample.sourceApp;
    const sameTrack = sample?.hasSession && sameSource && current.title === sample.title &&
      (!sample.artist || !current.artist || current.artist === sample.artist);
    if (!current.isPlaying || (sameTrack && sample.playbackStatus !== 'Changing')) {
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

module.exports = { createMediaPlaybackEnd };
