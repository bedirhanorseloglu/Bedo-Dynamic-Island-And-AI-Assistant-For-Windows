import { useEffect, useRef, useState } from 'react';
import { albumPalette } from '../media/albumLight.mjs';

// Extract vibrant dominant RGB color from live album/video thumbnail
// When nothing is playing (no thumbnail), defaults to the cool steel-blue placeholder glow
export function useDominantColor(imageSrc, hasSession = false, trackKey = '') {
  const [accent, setAccent] = useState({
    rgb: '110, 142, 185',
    hex: '#6e8eb9',
    hasColor: true,
    isLiveCover: false,
  });
  const extractedTrackKeyRef = useRef('');

  useEffect(() => {
    if (!imageSrc) {
      if (hasSession) {
        return;
      }
      extractedTrackKeyRef.current = '';
      setAccent({
        rgb: '110, 142, 185',
        hex: '#6e8eb9',
        hasColor: true,
        isLiveCover: false,
      });
      return;
    }
    // Skip re-extraction when the SAME track upgrades from low-res SMTC to HD URL
    // so the shell's bottom ambient glow and inset border do not strobe twice.
    if (trackKey && extractedTrackKeyRef.current === trackKey) {
      return;
    }
    let cancelled = false;
    const fallback = () => {
      if (cancelled || !hasSession) return;
      extractedTrackKeyRef.current = '';
      setAccent({
        rgb: '110, 142, 185', hex: '#6e8eb9', hasColor: true, isLiveCover: false,
        palette: albumPalette(new Uint8ClampedArray()),
      });
    };
    const img = new Image();
    img.onerror = fallback;
    if (/^https?:\/\//i.test(imageSrc)) img.crossOrigin = 'Anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement('canvas');
        const size = 28;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        canvas.width = 0;
        canvas.height = 0;

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let weightSum = 0;

        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 128) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const lum = (max + min) / 2;
          const sat = max === 0 ? 0 : (max - min) / max;

          // Weight colorful, mid-bright pixels heavily over black/grey/white bars
          if (lum < 18 || lum > 246) continue;
          const weight = (0.25 + sat * 2.6) * (lum > 35 && lum < 225 ? 1.4 : 0.4);
          rSum += r * weight;
          gSum += g * weight;
          bSum += b * weight;
          weightSum += weight;
        }

        if (weightSum > 0) {
          let r = Math.round(rSum / weightSum);
          let g = Math.round(gSum / weightSum);
          let b = Math.round(bSum / weightSum);

          // Boost saturation slightly so ambient glow looks vivid
          const avg = (r + g + b) / 3;
          r = Math.min(255, Math.max(0, Math.round(avg + (r - avg) * 1.28)));
          g = Math.min(255, Math.max(0, Math.round(avg + (g - avg) * 1.28)));
          b = Math.min(255, Math.max(0, Math.round(avg + (b - avg) * 1.28)));

          // Ensure enough brightness for dark notch background
          const minBri = 145;
          const peak = Math.max(r, g, b, 1);
          if (peak < minBri) {
            const scale = minBri / peak;
            r = Math.min(255, Math.round(r * scale));
            g = Math.min(255, Math.round(g * scale));
            b = Math.min(255, Math.round(b * scale));
          }

          const toHex = (n) => n.toString(16).padStart(2, '0');
          if (trackKey) {
            extractedTrackKeyRef.current = trackKey;
          }
          setAccent({
            palette: hasSession ? albumPalette(data) : undefined,
            rgb: `${r}, ${g}, ${b}`,
            hex: `#${toHex(r)}${toHex(g)}${toHex(b)}`,
            hasColor: true,
            isLiveCover: true,
          });
        } else {
          fallback();
        }
      } catch {
        fallback();
      } finally {
        img.onload = null;
        img.onerror = null;
        img.src = '';
      }
    };
    img.src = imageSrc;
    return () => {
      cancelled = true;
      img.onload = null;
      img.onerror = null;
      img.src = '';
    };
  }, [imageSrc, hasSession, trackKey]);

  return accent;
}

export function hslToRgb(h, s, l) {
  s /= 100;
  l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}
