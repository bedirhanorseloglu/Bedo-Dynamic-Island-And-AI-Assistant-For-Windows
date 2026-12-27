import React, { useEffect, useRef, useState } from 'react';

function isRemoteUrl(src) {
  return typeof src === 'string' && /^https?:\/\//i.test(src);
}

function resolveInitialReadySrc(src) {
  const clean = typeof src === 'string' ? src : '';
  if (!clean) return '';
  if (!isRemoteUrl(clean)) return clean;
  if (typeof Image !== 'undefined') {
    const probe = new Image();
    probe.src = clean;
    if (probe.complete && probe.naturalWidth > 0) {
      return clean;
    }
  }
  return '';
}

/**
 * Displays album art without blank flashes during HD URL upgrades or track
 * transition completion. Remote URLs are preloaded & decoded off-screen before
 * swapping; network errors leave the currently displayed artwork intact.
 */
export default function SmoothCoverImage({
  src = '',
  alt = '',
  animateFirstLoad = true,
  placeholder = null,
}) {
  const [displayedSrc, setDisplayedSrc] = useState(() => resolveInitialReadySrc(src));
  const [revealFirstLoad, setRevealFirstLoad] = useState(false);
  const hadImageOnMountRef = useRef(Boolean(displayedSrc));
  const displayedSrcRef = useRef(displayedSrc);
  displayedSrcRef.current = displayedSrc;

  useEffect(() => {
    const nextSrc = typeof src === 'string' ? src : '';
    if (!nextSrc) {
      setDisplayedSrc('');
      setRevealFirstLoad(false);
      return undefined;
    }

    if (nextSrc === displayedSrcRef.current) {
      return undefined;
    }

    const shouldReveal =
      Boolean(animateFirstLoad) &&
      !hadImageOnMountRef.current &&
      !displayedSrcRef.current;

    const commitSrc = () => {
      if (shouldReveal) {
        hadImageOnMountRef.current = true;
        setRevealFirstLoad(true);
      }
      setDisplayedSrc(nextSrc);
    };

    if (!isRemoteUrl(nextSrc)) {
      commitSrc();
      return undefined;
    }

    // Synchronous cache hit avoids any frame delay for already-loaded artwork.
    const probe = new Image();
    probe.src = nextSrc;
    if (probe.complete && probe.naturalWidth > 0) {
      commitSrc();
      return undefined;
    }

    let cancelled = false;
    const loader = new Image();
    loader.onload = () => {
      if (cancelled) return;
      const done = () => {
        if (!cancelled) commitSrc();
      };
      if (typeof loader.decode === 'function') {
        loader.decode().then(done).catch(done);
      } else {
        done();
      }
    };
    loader.onerror = () => {
      // Keep previous working cover art intact when a remote URL fails to load.
    };
    loader.src = nextSrc;

    return () => {
      cancelled = true;
    };
  }, [src, animateFirstLoad]);

  if (!displayedSrc) {
    return placeholder;
  }

  return (
    <img
      src={displayedSrc}
      alt={alt}
      className={revealFirstLoad ? 'music-cover-img-reveal' : undefined}
    />
  );
}
