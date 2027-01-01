// Windows live positions may be stream timestamps, not time spent watching.
function liveSessionKey(media) {
  if (!media?.hasSession || !media.title) return '';
  const { sourceApp = '', title, artist = '', duration, position, liveChannel } = media;
  const seconds = Number(duration);
  const unbounded = !(seconds > 0) || seconds > 7 * 86400;
  const live = liveChannel || media.isLive || (unbounded && (
    Number(position) > 86400 ||
    /(?:\blive(?:stream)?\b|canl[ıi](?: yay[ıi]n)?|en direct|en vivo|ao vivo|in diretta|直播|مباشر|прямой эфир|twitch|iptv)/iu.test(
      [title, artist, sourceApp].join(' ')
    ) || (!artist && !/spotify|applemusic|deezer|tidal/i.test(sourceApp))
  ));
  return live ? JSON.stringify([sourceApp, liveChannel || title]) : '';
}

function createLiveWatch() {
  let key = '';
  let elapsedMs = 0;
  let playingSince = null;
  return (media, now = Date.now()) => {
    const next = liveSessionKey(media);
    if (next !== key) {
      key = next;
      elapsedMs = 0;
      playingSince = null;
    }
    if (!key) return null;
    if (media.isPlaying) {
      playingSince ??= now;
    } else if (playingSince !== null) {
      elapsedMs += Math.max(0, now - playingSince);
      playingSince = null;
    }
    return { elapsedMs, playingSince };
  };
}

module.exports = { createLiveWatch, liveSessionKey };
