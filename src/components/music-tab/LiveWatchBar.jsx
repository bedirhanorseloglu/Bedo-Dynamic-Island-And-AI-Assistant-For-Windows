import React, { useEffect, useState } from 'react';

export default function LiveWatchBar({ watch, active, t, formatTime }) {
  const { elapsedMs, playingSince } = watch;
  const [, refresh] = useState(0);
  const playing = playingSince !== null;

  useEffect(() => {
    if (!active || !playing) return;
    const timer = setInterval(() => refresh(n => n + 1), 1000);
    return () => clearInterval(timer);
  }, [active, playing, playingSince]);

  const total = elapsedMs + (playing ? Math.max(0, Date.now() - playingSince) : 0);
  return (
    <div className="music-progress-row am-scrubber">
      <div className="music-scrubber-track is-disabled" aria-hidden="true">
        <div className="music-scrubber-rail" />
      </div>
      <div className="music-am-time-row">
        <span role="timer" className="music-time-label" aria-label={t('music.watchTime')}>
          {formatTime(total / 1000)}
        </span>
        <span className="music-time-label">{t(playing ? 'music.liveBroadcast' : 'music.livePaused')}</span>
      </div>
    </div>
  );
}
