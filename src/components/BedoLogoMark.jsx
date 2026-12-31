import React, { useId } from 'react';
import { resolveRoboAppearance } from '../roboAppearance.mjs';
import brandLogoUrl from '../../build/icon.png';
import { BedoWardrobeAvatar } from './wardrobe/OutfitVector.jsx';

/**
 * Unified Bedo logo mark. Renders the single-source-of-truth `build/icon.png`
 * when `variant="brand"` or using the default Night / White / None appearance;
 * switches to the customizable prism SVG when the user personalizes Bedo's
 * bodyColor, eyeColorHex, or outfit.
 */
export default function BedoLogoMark({
  size = 28,
  appearance,
  className = '',
  variant = 'adaptive',
}) {
  const uid = useId().replace(/:/g, '');
  const resolved = resolveRoboAppearance(appearance);
  if (variant === 'wardrobe') {
    return <BedoWardrobeAvatar size={size} outfit={resolved.outfit} bodyColor={resolved.bodyColor} eyeHex={resolved.eyeColorHex} />;
  }
  const isCustomized =
    variant !== 'brand' &&
    (resolved.outfit !== 'None' ||
      resolved.bodyColor !== 'Night' ||
      resolved.eyeColorHex.toLowerCase() !== '#ffffff');

  if (!isCustomized) {
    return (
      <img
        src={brandLogoUrl}
        alt=""
        width={size}
        height={size}
        draggable={false}
        aria-hidden="true"
        className={`bedo-logo-mark-img ${className}`.trim()}
        style={{
          width: size,
          height: size,
          display: 'block',
          objectFit: 'contain',
          flexShrink: 0,
        }}
      />
    );
  }

  const clipId = `bedoClip_${uid}`;
  const bgGradId = `bedoBg_${uid}`;
  const arcGradId = `bedoArc_${uid}`;
  const outerRimId = `bedoOuterRim_${uid}`;
  const prismRimId = `bedoPrismRim_${uid}`;
  const lensSheenId = `bedoLensSheen_${uid}`;
  const eyeGlowId = `bedoEyeGlow_${uid}`;
  const isNight = resolved.bodyColor === 'Night';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          <rect x="2" y="2" width="60" height="60" rx="15" />
        </clipPath>
        <linearGradient id={bgGradId} x1="10" y1="2" x2="54" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={isNight ? '#0b0f18' : resolved.bodyHex} stopOpacity={isNight ? '1' : '0.45'} />
          <stop offset="48%" stopColor="#05070c" />
          <stop offset="100%" stopColor="#020306" />
        </linearGradient>
        <radialGradient id={arcGradId} cx="46%" cy="56%" r="58%">
          <stop offset="0%" stopColor="#94b8ee" stopOpacity="0.20" />
          <stop offset="65%" stopColor="#94b8ee" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#94b8ee" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={outerRimId} x1="32" y1="2" x2="32" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="rgba(255,255,255,0.30)" />
          <stop offset="48%" stopColor="rgba(255,255,255,0.06)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0.14)" />
        </linearGradient>
        <linearGradient id={prismRimId} x1="12" y1="13" x2="52" y2="51" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="rgba(226,240,255,0.72)" />
          <stop offset="50%" stopColor="rgba(124,179,255,0.34)" />
          <stop offset="100%" stopColor="rgba(190,218,255,0.42)" />
        </linearGradient>
        <linearGradient id={lensSheenId} x1="32" y1="15" x2="32" y2="23" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.26" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <filter id={eyeGlowId} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="1.6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <g clipPath={`url(#${clipId})`}>
        {/* Deep midnight-obsidian substrate (subtly tinted by custom body color) */}
        <rect x="2" y="2" width="60" height="60" rx="15" fill="#020306" />
        <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#${bgGradId})`} />

        {/* Sweeping curved optical lens horizon behind the center prism */}
        <path
          d="M 2 41 Q 34 48 62 24 L 62 62 L 2 62 Z"
          fill={`url(#${arcGradId})`}
        />
        <path
          d="M 2 41 Q 34 48 62 24"
          stroke="rgba(180,212,255,0.22)"
          strokeWidth="0.9"
          fill="none"
        />

        {/* Optional headwear outfit accent seated neatly atop the crystal prism */}
        {resolved.outfit === 'Crown' && (
          <polygon
            points="22,13 22,7 27,10.5 32,5.5 37,10.5 42,7 42,13"
            fill="#fbbf24"
            stroke="#fde047"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
        )}
        {resolved.outfit === 'Halo' && (
          <ellipse cx="32" cy="8.5" rx="10.5" ry="2.6" fill="none" stroke="#fde047" strokeWidth="1.9" />
        )}
        {resolved.outfit === 'Party hat' && (
          <polygon points="25,13 32,4.5 39,13" fill="#a855f7" stroke="#f472b6" strokeWidth="1.2" strokeLinejoin="round" />
        )}
        {resolved.outfit === 'Beanie' && (
          <path d="M21 13.5 C21 6.5, 43 6.5, 43 13.5 Z" fill="#f97316" />
        )}

        {/* Centered optical laminated crystal lens block */}
        <rect
          x="12"
          y="13"
          width="40"
          height="38"
          rx="13"
          fill="#030407"
          stroke={`url(#${prismRimId})`}
          strokeWidth="2.2"
        />
        <rect
          x="14.2"
          y="15.2"
          width="35.6"
          height="33.6"
          rx="11"
          fill="none"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="0.9"
        />

        {/* Top curved specular glass reflection inside the crystal lens */}
        <path
          d="M 18 17.5 C 24 14.8, 40 14.8, 46 17.5 C 44 21.5, 20 21.5, 18 17.5 Z"
          fill={`url(#${lensSheenId})`}
        />

        {/* User's personalized eye color */}
        <g filter={`url(#${eyeGlowId})`}>
          <rect x="22.8" y="25.5" width="5.4" height="12.5" rx="2.7" fill={resolved.eyeColorHex} />
          <rect x="35.8" y="25.5" width="5.4" height="12.5" rx="2.7" fill={resolved.eyeColorHex} />
        </g>

        {resolved.outfit === 'Sunglasses' && (
          <g>
            <rect x="19" y="26" width="11.5" height="8" rx="2.5" fill="rgba(10,12,18,0.92)" stroke="#e2e8f0" strokeWidth="1.35" />
            <rect x="33.5" y="26" width="11.5" height="8" rx="2.5" fill="rgba(10,12,18,0.92)" stroke="#e2e8f0" strokeWidth="1.35" />
            <line x1="30.5" y1="29.5" x2="33.5" y2="29.5" stroke="#e2e8f0" strokeWidth="1.4" />
          </g>
        )}
        {resolved.outfit === 'Bowtie' && (
          <g>
            <polygon points="25,48 32,51 25,54" fill="#f43f5e" />
            <polygon points="39,48 32,51 39,54" fill="#f43f5e" />
            <circle cx="32" cy="51" r="2" fill="#fda4af" />
          </g>
        )}
      </g>

      {/* Outer optical glass rim */}
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="14.25"
        stroke={`url(#${outerRimId})`}
        strokeWidth="1.25"
      />
    </svg>
  );
}
