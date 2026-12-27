import React, { useEffect, useRef } from 'react';
import './appleMusic.css';

const CANVAS_WIDTH = 64;
const CANVAS_HEIGHT = 32;
const CROSSFADE_DURATION_MS = 460;

function drawCoverBlurred(ctx, img, isLightTheme) {
  const cw = CANVAS_WIDTH;
  const ch = CANVAS_HEIGHT;
  ctx.clearRect(0, 0, cw, ch);

  const iw = img.naturalWidth || img.width || cw;
  const ih = img.naturalHeight || img.height || ch;
  if (iw <= 0 || ih <= 0) return;

  // Overscan slightly so edge blur never shows transparent borders.
  const overscan = 1.24;
  const scale = Math.max(cw / iw, ch / ih) * overscan;
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = (cw - dw) * 0.5;
  // Anchor toward bottom to match the bottom-up ambient glow feel.
  const dy = ch - dh + (dh - ch) * 0.22;

  ctx.save();
  if ('filter' in ctx) {
    ctx.filter = isLightTheme
      ? 'blur(6px) saturate(1.55) brightness(1.06)'
      : 'blur(6px) saturate(1.85) brightness(0.92)';
  }
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

/**
 * Renders a translucent, bottom-up ambient album-art glow using a single
 * low-res offscreen-blurred <canvas> (zero CSS blur render passes, zero VRAM
 * churn under 32MB GPU tile budgets, 0 FPS at rest). Smoothly crossfades
 * between tracks at constant luminance with zero flash or shell invalidation.
 */
export default function MusicAmbientDock({ active, thumbnail, isPlaying, trackKey = '' }) {
  const canvasRef = useRef(null);
  const prevCanvasRef = useRef(null);
  const nextCanvasRef = useRef(null);
  const rafRef = useRef(0);
  const hasDrawnRef = useRef(false);
  const currentThumbRef = useRef('');
  const currentTrackKeyRef = useRef('');

  const ensureBuffers = () => {
    if (!prevCanvasRef.current && typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = CANVAS_WIDTH;
      c.height = CANVAS_HEIGHT;
      prevCanvasRef.current = c;
    }
    if (!nextCanvasRef.current && typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = CANVAS_WIDTH;
      c.height = CANVAS_HEIGHT;
      nextCanvasRef.current = c;
    }
    return { prevCanvas: prevCanvasRef.current, nextCanvas: nextCanvasRef.current };
  };

  const cancelFade = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  };

  useEffect(() => {
    return () => {
      cancelFade();
    };
  }, []);

  useEffect(() => {
    if (!active) {
      cancelFade();
      hasDrawnRef.current = false;
      currentThumbRef.current = '';
      currentTrackKeyRef.current = '';
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      }
      return undefined;
    }

    const nextThumb = typeof thumbnail === 'string' ? thumbnail : '';
    const nextTrackKey = typeof trackKey === 'string' ? trackKey : '';
    // Hold the existing ambient glow during brief mid-skip empty thumbnail snapshots.
    if (!nextThumb) {
      return undefined;
    }

    if (nextThumb === currentThumbRef.current && hasDrawnRef.current) {
      if (nextTrackKey) {
        currentTrackKeyRef.current = nextTrackKey;
      }
      return undefined;
    }

    let cancelled = false;
    const loader = new Image();
    // Do NOT set crossOrigin: we only call drawImage() (never getImageData),
    // so omitting crossOrigin avoids breaking hosts without CORS headers.
    loader.onload = () => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { prevCanvas, nextCanvas } = ensureBuffers();
      if (!prevCanvas || !nextCanvas) return;
      const nextCtx = nextCanvas.getContext('2d');
      const prevCtx = prevCanvas.getContext('2d');
      if (!nextCtx || !prevCtx) return;

      const isLightTheme =
        typeof document !== 'undefined' &&
        document.documentElement?.getAttribute('data-theme') === 'light';

      drawCoverBlurred(nextCtx, loader, isLightTheme);

      const isSameTrackUpgrade = Boolean(
        nextTrackKey &&
          currentTrackKeyRef.current &&
          nextTrackKey === currentTrackKeyRef.current
      );

      cancelFade();
      currentThumbRef.current = nextThumb;
      currentTrackKeyRef.current = nextTrackKey;

      if (!hasDrawnRef.current || isSameTrackUpgrade) {
        ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        ctx.globalAlpha = 1;
        ctx.drawImage(nextCanvas, 0, 0);
        hasDrawnRef.current = true;
        return;
      }

      // Copy the current displayed frame into prevCanvas for a constant-luminance crossfade.
      prevCtx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      prevCtx.drawImage(canvas, 0, 0);

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (prefersReducedMotion) {
        ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        ctx.globalAlpha = 1;
        ctx.drawImage(nextCanvas, 0, 0);
        hasDrawnRef.current = true;
        return;
      }

      const startAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const step = (now) => {
        if (cancelled) {
          rafRef.current = 0;
          return;
        }
        const elapsed = Math.max(0, (Number.isFinite(now) ? now : Date.now()) - startAt);
        const rawT = Math.min(1, elapsed / CROSSFADE_DURATION_MS);
        const eased = 1 - (1 - rawT) * (1 - rawT) * (1 - rawT);

        ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        ctx.globalAlpha = 1;
        ctx.drawImage(prevCanvas, 0, 0);
        ctx.globalAlpha = eased;
        ctx.drawImage(nextCanvas, 0, 0);
        ctx.globalAlpha = 1;

        if (rawT < 1) {
          rafRef.current = requestAnimationFrame(step);
        } else {
          rafRef.current = 0;
          hasDrawnRef.current = true;
        }
      };

      rafRef.current = requestAnimationFrame(step);
    };
    loader.onerror = () => {
      // Preserve the currently displayed ambient glow if a remote image fails.
    };
    loader.src = nextThumb;

    return () => {
      cancelled = true;
    };
  }, [active, thumbnail, trackKey]);

  return (
    <div
      className={`music-ambient-dock ${isPlaying ? 'is-playing' : 'is-paused'} ${
        active ? '' : 'is-hidden'
      }`}
      style={active ? undefined : { opacity: 0 }}
      aria-hidden="true"
    >
      <canvas
        ref={canvasRef}
        width={CANVAS_WIDTH}
        height={CANVAS_HEIGHT}
        className="music-ambient-dock-canvas"
      />
      <div className="music-ambient-dock-tint" />
    </div>
  );
}
