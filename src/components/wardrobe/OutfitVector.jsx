import React, { useId } from 'react';
import { ROBO_BODY_PALETTE } from '../../roboAppearance.mjs';

/**
 * Returns a refined ambient spotlight color for the live Wardrobe Studio stage
 * matching the selected or hovered outfit's material palette.
 */
export function getOutfitStageGlow(outfit = 'None', fallbackHex = '#27272a') {
  switch (outfit) {
    case 'TrFlag':
      return 'rgba(190, 18, 60, 0.34)';
    case 'TrRibbon':
      return 'rgba(161, 161, 170, 0.22)';
    case 'Santa':
      return 'rgba(185, 28, 28, 0.30)';
    case 'Witch':
      return 'rgba(109, 40, 217, 0.34)';
    case 'Sakura':
      return 'rgba(244, 114, 182, 0.32)';
    case 'HeartBand':
      return 'rgba(244, 63, 94, 0.28)';
    case 'StarCap':
      return 'rgba(37, 99, 235, 0.30)';
    case 'FrBeret':
      return 'rgba(59, 130, 246, 0.26)';
    case 'DeRibbon':
      return 'rgba(234, 179, 8, 0.24)';
    case 'Crown':
      return 'rgba(217, 119, 6, 0.28)';
    case 'Sprout':
      return 'rgba(34, 197, 94, 0.26)';
    case 'Headphones':
      return 'rgba(148, 163, 184, 0.26)';
    case 'Party hat':
      return 'rgba(168, 85, 247, 0.28)';
    case 'Halo':
      return 'rgba(253, 224, 71, 0.26)';
    case 'Beanie':
      return 'rgba(194, 65, 12, 0.26)';
    default:
      return `${fallbackHex}44`;
  }
}

export function doesOutfitHideAntenna(outfit = 'None') {
  return (
    outfit === 'Beanie' ||
    outfit === 'Party hat' ||
    outfit === 'Santa' ||
    outfit === 'Witch' ||
    outfit === 'Sprout' ||
    outfit === 'StarCap' ||
    outfit === 'FrBeret'
  );
}

const TALL_OUTFITS = new Set([
  'Crown',
  'Party hat',
  'Beanie',
  'Santa',
  'Witch',
  'Sprout',
  'HeartBand',
  'StarCap',
  'FrBeret',
  'Sakura',
  'Halo',
  'Headphones',
]);

const COLLAR_OUTFITS = new Set(['Bowtie', 'TrRibbon']);

/**
 * Returns the compact idle notch height mode for an outfit so tall hats get
 * full headroom, collar accessories get bottom clearance, and minimal outfits
 * stay sleek.
 */
export function getOutfitIdleHeightMode(outfit = 'None') {
  if (TALL_OUTFITS.has(outfit)) return 'tall';
  if (COLLAR_OUTFITS.has(outfit)) return 'collar';
  return 'standard';
}

/**
 * Shared 1:1 coordinate space (viewBox="0 0 120 84") calibrated directly to
 * Bedo's real Dynamic Island pill-dome proportions (dome x: 22..98, y: 34..74).
 *
 * Used identically by:
 *   1. Wardrobe Studio Preview (BedoWardrobeAvatar)
 *   2. Wardrobe Gallery Tiles (OutfitIcon)
 *   3. Live Dynamic Island (RoboIslandAccessory inside RoboEyes.jsx)
 */
function BedoAccessoryDefs({ uid }) {
  return (
    <>
      {/* Brushed Champagne Gold */}
      <linearGradient id={`champagne_${uid}`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#fef3c7" />
        <stop offset="45%" stopColor="#e5b869" />
        <stop offset="100%" stopColor="#9a6b24" />
      </linearGradient>
      {/* Satin Deep Ruby (TR & Festive) */}
      <linearGradient id={`ruby_${uid}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#e11d48" />
        <stop offset="55%" stopColor="#9f1239" />
        <stop offset="100%" stopColor="#4c0519" />
      </linearGradient>
      {/* Brushed Titanium */}
      <linearGradient id={`titanium_${uid}`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#94a3b8" />
        <stop offset="35%" stopColor="#f1f5f9" />
        <stop offset="68%" stopColor="#64748b" />
        <stop offset="100%" stopColor="#cbd5e1" />
      </linearGradient>
      {/* Smoked Obsidian Visor Glass */}
      <linearGradient id={`smoked_${uid}`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#1e293b" stopOpacity="0.92" />
        <stop offset="50%" stopColor="#090b10" stopOpacity="0.96" />
        <stop offset="100%" stopColor="#1e1b4b" stopOpacity="0.94" />
      </linearGradient>
      {/* Cashmere Terracotta Beanie */}
      <linearGradient id={`terracotta_${uid}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#d97757" />
        <stop offset="60%" stopColor="#9a3412" />
        <stop offset="100%" stopColor="#5c1d0c" />
      </linearGradient>
      {/* Nordic Velvet Winter Cap */}
      <linearGradient id={`nordic_${uid}`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#dc2626" />
        <stop offset="55%" stopColor="#991b1b" />
        <stop offset="100%" stopColor="#450a0a" />
      </linearGradient>
      {/* Soft Cream Shearling */}
      <linearGradient id={`cream_${uid}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#ffffff" />
        <stop offset="100%" stopColor="#cbd5e1" />
      </linearGradient>
      {/* Midnight Velvet Witch */}
      <linearGradient id={`velvet_${uid}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#5b21b6" />
        <stop offset="58%" stopColor="#2e1065" />
        <stop offset="100%" stopColor="#14072b" />
      </linearGradient>
      {/* Midnight Navy Varsity / Beret */}
      <radialGradient id={`midnight_${uid}`} cx="36%" cy="28%" r="74%">
        <stop offset="0%" stopColor="#334e8c" />
        <stop offset="60%" stopColor="#172554" />
        <stop offset="100%" stopColor="#090f24" />
      </radialGradient>
      {/* Translucent Botanical Leaf */}
      <linearGradient id={`botanical_${uid}`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#86efac" />
        <stop offset="52%" stopColor="#22c55e" />
        <stop offset="100%" stopColor="#14532d" />
      </linearGradient>
      {/* Rose Gold */}
      <linearGradient id={`rosegold_${uid}`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#ffe4e6" />
        <stop offset="50%" stopColor="#fb7185" />
        <stop offset="100%" stopColor="#9f1239" />
      </linearGradient>
      {/* Frosted Prism Party Cone */}
      <linearGradient id={`prism_${uid}`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#e9d5ff" stopOpacity="0.92" />
        <stop offset="50%" stopColor="#a855f7" stopOpacity="0.88" />
        <stop offset="100%" stopColor="#4c1d95" stopOpacity="0.94" />
      </linearGradient>
    </>
  );
}

/**
 * Pure accessory layer aligned to dome x: 22..98, y: 34..74, eyes y: 49..65.
 * Renders cleanly both on the Studio Bedo dome and as a 1:1 live overlay on
 * the Dynamic Island Bedo.
 */
function BedoAccessoryLayer({ outfit = 'None', uid }) {
  switch (outfit) {
    case 'Crown':
      return (
        <g>
          {/* Low-profile machined champagne-gold architectural crown seated flush on dome */}
          <path
            d="M 34 38 L 32 23 L 46 30 L 60 17 L 74 30 L 88 23 L 86 38 C 72 34.5, 48 34.5, 34 38 Z"
            fill={`url(#champagne_${uid})`}
            stroke="rgba(254,243,199,0.65)"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          <path
            d="M 35 37.5 C 48 34, 72 34, 85 37.5"
            stroke="#78350f"
            strokeWidth="1.2"
            fill="none"
            opacity="0.55"
          />
          <circle cx="60" cy="29.5" r="2.6" fill="#be123c" stroke="#fef3c7" strokeWidth="0.7" />
        </g>
      );

    case 'Headphones':
      return (
        <g>
          {/* AirPods Max inspired anodized titanium arch concentric with dome */}
          <path
            d="M 19 56 C 19 20, 101 20, 101 56"
            fill="none"
            stroke={`url(#titanium_${uid})`}
            strokeWidth="5.2"
            strokeLinecap="round"
          />
          {/* Left sculpted aluminum ear cup */}
          <rect x="13" y="45" width="11.5" height="23" rx="5.75" fill="#111318" stroke={`url(#titanium_${uid})`} strokeWidth="1.5" />
          <rect x="16.2" y="50" width="2.6" height="13" rx="1.3" fill="rgba(255,255,255,0.28)" />
          {/* Right sculpted aluminum ear cup */}
          <rect x="95.5" y="45" width="11.5" height="23" rx="5.75" fill="#111318" stroke={`url(#titanium_${uid})`} strokeWidth="1.5" />
          <rect x="101.2" y="50" width="2.6" height="13" rx="1.3" fill="rgba(255,255,255,0.28)" />
        </g>
      );

    case 'Sunglasses':
      return (
        <g>
          {/* One-piece wrap-around Apple Vision / obsidian titanium visor shades */}
          <path
            d="M 27 52 C 27 47, 32 46, 40 46 L 80 46 C 88 46, 93 47, 93 52 L 91 59 C 90 63.5, 84 65, 76 65 L 66.5 65 C 63 65, 62 61.5, 60 61.5 C 58 61.5, 57 65, 53.5 65 L 44 65 C 36 65, 30 63.5, 29 59 Z"
            fill={`url(#smoked_${uid})`}
            stroke={`url(#titanium_${uid})`}
            strokeWidth="1.4"
          />
          {/* Subtle diagonal glass reflection */}
          <path
            d="M 35 49 L 47 49 L 39 62 L 32 62 Z"
            fill="rgba(255,255,255,0.12)"
          />
          <path
            d="M 52 49 L 56 49 L 48 62 L 44 62 Z"
            fill="rgba(255,255,255,0.06)"
          />
        </g>
      );

    case 'RoundGlasses':
      return (
        <g>
          {/* Ultra-thin brushed titanium optical frames centered over eyes */}
          <circle cx="46" cy="57" r="10.2" fill="rgba(186,230,253,0.07)" stroke={`url(#titanium_${uid})`} strokeWidth="1.5" />
          <circle cx="74" cy="57" r="10.2" fill="rgba(186,230,253,0.07)" stroke={`url(#titanium_${uid})`} strokeWidth="1.5" />
          <path d="M 56.2 56.5 C 58 54, 62 54, 63.8 56.5" stroke={`url(#titanium_${uid})`} strokeWidth="1.4" fill="none" />
          <path d="M 41 51.5 A 6 6 0 0 1 46.5 50" stroke="rgba(255,255,255,0.45)" strokeWidth="1.1" strokeLinecap="round" fill="none" />
          <path d="M 69 51.5 A 6 6 0 0 1 74.5 50" stroke="rgba(255,255,255,0.45)" strokeWidth="1.1" strokeLinecap="round" fill="none" />
        </g>
      );

    case 'Beanie':
      return (
        <g>
          {/* Sculpted cashmere rib-knit cuff beanie hugging Bedo's exact top arc */}
          <path
            d="M 24 41 C 25 14, 95 14, 96 41 Z"
            fill={`url(#terracotta_${uid})`}
          />
          <path
            d="M 38 22 L 35 39 M 50 18 L 49 38 M 60 17 L 60 38 M 70 18 L 71 38 M 82 22 L 85 39"
            stroke="rgba(255,237,213,0.18)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M 21 40 C 40 34.5, 80 34.5, 99 40 C 99.4 43.8, 97.4 46, 94.5 45.6 C 78 40.8, 42 40.8, 25.5 45.6 C 22.6 46, 20.6 43.8, 21 40 Z"
            fill="#7c2d12"
            stroke="rgba(253,186,116,0.38)"
            strokeWidth="0.9"
          />
          <circle cx="60" cy="17.5" r="5.2" fill="#fed7aa" stroke="rgba(154,52,18,0.4)" strokeWidth="0.9" />
        </g>
      );

    case 'Party hat':
      return (
        <g transform="rotate(-11 58 34)">
          {/* Frosted glass-prism celebration cone */}
          <polygon
            points="43,38 58,8 73,38"
            fill={`url(#prism_${uid})`}
            stroke="rgba(245,208,254,0.65)"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <path d="M 47 29 L 69 25" stroke={`url(#champagne_${uid})`} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M 51 20 L 65 17.5" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" strokeLinecap="round" />
          <ellipse cx="58" cy="38" rx="15" ry="2.6" fill="rgba(232,121,249,0.75)" />
          <circle cx="58" cy="8" r="3.8" fill={`url(#champagne_${uid})`} />
        </g>
      );

    case 'Halo':
      return (
        <g>
          {/* Floating luminous frosted-gold aura ring */}
          <ellipse cx="60" cy="18" rx="25" ry="5.2" fill="none" stroke="rgba(253,224,71,0.22)" strokeWidth="6" />
          <ellipse cx="60" cy="18" rx="25" ry="5.2" fill="none" stroke={`url(#champagne_${uid})`} strokeWidth="2.4" />
        </g>
      );

    case 'Bowtie':
      return (
        <g>
          {/* Tailored satin tuxedo bow nestled cleanly at lower collar */}
          <path
            d="M 45 69 C 51 70.5, 55.5 72, 58.2 74 C 55.5 76, 51 77.5, 45 79 C 43.2 76, 43.2 72, 45 69 Z"
            fill={`url(#ruby_${uid})`}
            stroke="rgba(255,255,255,0.18)"
            strokeWidth="0.7"
          />
          <path
            d="M 75 69 C 69 70.5, 64.5 72, 61.8 74 C 64.5 76, 69 77.5, 75 79 C 76.8 76, 76.8 72, 75 69 Z"
            fill={`url(#ruby_${uid})`}
            stroke="rgba(255,255,255,0.18)"
            strokeWidth="0.7"
          />
          <rect x="57.2" y="70.8" width="5.6" height="6.4" rx="2.2" fill="#fda4af" stroke="#4c0519" strokeWidth="0.8" />
        </g>
      );

    case 'Sprout':
      return (
        <g>
          {/* Organic botanical stem growing cleanly out of Bedo's antenna socket */}
          <path d="M 60 36 C 60 26, 61 19, 60 13" stroke="#22c55e" strokeWidth="3.2" strokeLinecap="round" fill="none" />
          <path d="M 60 22 C 45 20, 36 11, 41 3 C 52 3, 60 11, 60 22 Z" fill={`url(#botanical_${uid})`} />
          <path d="M 45 8 C 50 13, 55 17, 59 20.5" stroke="rgba(255,255,255,0.38)" strokeWidth="1" fill="none" strokeLinecap="round" />
          <path d="M 60 18 C 73 16, 81 9, 78 1.5 C 68 2.5, 60 10, 60 18 Z" fill="#4ade80" />
          <path d="M 74 5.5 C 69.5 10, 65 13.5, 61 16.5" stroke="rgba(255,255,255,0.4)" strokeWidth="1" fill="none" strokeLinecap="round" />
        </g>
      );

    case 'TrFlag':
      return (
        <g>
          {/* Sculptural crimson-gold silk band conforming to Bedo's upper brow + gold-rimmed crescent-star pin */}
          <path
            d="M 24 41 C 42 35.5, 78 35.5, 96 41 L 94.5 46 C 77 41, 43 41, 25.5 46 Z"
            fill={`url(#ruby_${uid})`}
          />
          <path
            d="M 24 41 C 42 35.5, 78 35.5, 96 41"
            stroke={`url(#champagne_${uid})`}
            strokeWidth="1.1"
            fill="none"
          />
          <path
            d="M 25.5 46 C 43 41, 77 41, 94.5 46"
            stroke={`url(#champagne_${uid})`}
            strokeWidth="0.9"
            fill="none"
            opacity="0.85"
          />
          {/* Minimalist embossed crescent & star medallion resting at upper right brow */}
          <g transform="translate(80, 34) rotate(10)">
            <circle cx="0" cy="0" r="9.2" fill={`url(#ruby_${uid})`} stroke={`url(#champagne_${uid})`} strokeWidth="1.4" />
            <circle cx="-1.2" cy="0" r="4.4" fill="#ffffff" />
            <circle cx="0.2" cy="0" r="3.5" fill="#9f1239" />
            <polygon
              points="4.6,-1.9 5.2,-0.3 6.9,-0.2 5.5,0.9 5.9,2.5 4.6,1.5 3.3,2.5 3.7,0.9 2.3,-0.2 4,-0.3"
              fill="#ffffff"
            />
          </g>
        </g>
      );

    case 'TrRibbon':
      return (
        <g>
          {/* Dignified 10 Kasım matte obsidian satin memorial ribbon + crimson carnation bud */}
          <g transform="translate(86, 63) rotate(8)">
            <path
              d="M 0 -6 C -6.5 -14.5, -11.5 -10, -4.5 -1 L -6.5 9.5 L 0 2.5 L 6.5 9.5 L 4.5 -1 C 11.5 -10, 6.5 -14.5, 0 -6 Z"
              fill="#141417"
              stroke="#71717a"
              strokeWidth="1"
              strokeLinejoin="round"
            />
            <circle cx="0" cy="-5.8" r="3.2" fill="#be123c" stroke="#fda4af" strokeWidth="0.7" />
            <circle cx="0" cy="-5.8" r="1.1" fill="#ffe4e6" />
          </g>
        </g>
      );

    case 'Santa':
      return (
        <g>
          {/* Nordic tailored velvet winter cap with smooth sculpted cream shearling cuff (zero bumpy clipart!) */}
          <path
            d="M 24 41 C 29 12, 74 8, 94 31 C 98 36, 97 42, 91 44 L 87 40 Z"
            fill={`url(#nordic_${uid})`}
          />
          <path
            d="M 36 33 C 42 18, 60 15, 76 23"
            stroke="rgba(255,255,255,0.18)"
            strokeWidth="2.4"
            strokeLinecap="round"
            fill="none"
          />
          {/* Smooth curved shearling trim hugging the exact forehead arc */}
          <path
            d="M 20 40.5 C 40 33.5, 80 33.5, 98 40.5 C 99.5 43.8, 97.5 46.8, 94 46.2 C 76 40.2, 44 40.2, 24 46.2 C 20.5 46.8, 18.5 43.8, 20 40.5 Z"
            fill={`url(#cream_${uid})`}
          />
          <circle cx="96" cy="39" r="5.6" fill={`url(#cream_${uid})`} stroke="rgba(148,163,184,0.28)" strokeWidth="0.8" />
        </g>
      );

    case 'Witch':
      return (
        <g>
          {/* Sculpted midnight velvet hat with sleek gold clasp */}
          <path
            d="M 32 40 L 49 12 C 54 3, 70 2, 79 10 C 68 10, 64 16, 66 22 L 88 40 Z"
            fill={`url(#velvet_${uid})`}
            stroke="rgba(167,139,250,0.45)"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <path
            d="M 14 41 C 36 33, 84 33, 106 41 C 103 45.5, 82 47.5, 60 47.5 C 38 47.5, 17 45.5, 14 41 Z"
            fill="#1e0b3d"
            stroke="rgba(139,92,246,0.45)"
            strokeWidth="1"
          />
          <path
            d="M 33 35.5 C 48 32, 72 32, 87 35.5 L 88 40.2 C 72 36.8, 48 36.8, 32 40.2 Z"
            fill="#92400e"
          />
          <rect x="54.5" y="33.2" width="11" height="7.6" rx="1.8" fill="#14072b" stroke={`url(#champagne_${uid})`} strokeWidth="1.4" />
        </g>
      );

    case 'HeartBand':
      return (
        <g>
          {/* Minimalist rose-gold arched wire with a floating glass-coral heart */}
          <path d="M 27 42 C 31 18, 89 18, 93 42" fill="none" stroke={`url(#rosegold_${uid})`} strokeWidth="2.2" strokeLinecap="round" />
          <path
            d="M 60 31 C 60 31 47 22.5 47 14.8 C 47 10.6 50.4 8 53.9 8 C 56.1 8 58.2 9.2 60 11.2 C 61.8 9.2 63.9 8 66.1 8 C 69.6 8 73 10.6 73 14.8 C 73 22.5 60 31 60 31 Z"
            fill={`url(#rosegold_${uid})`}
            stroke="rgba(255,228,230,0.65)"
            strokeWidth="0.9"
          />
        </g>
      );

    case 'StarCap':
      return (
        <g>
          {/* Refined midnight-navy varsity cap with muted crimson edge & champagne star */}
          <path d="M 24 41 C 26 14, 94 14, 96 41 Z" fill={`url(#midnight_${uid})`} />
          <path
            d="M 20 40.5 C 40 34, 80 34, 100 40.5 C 100.4 44.2, 97.6 46.2, 94 45.6 C 76 41, 44 41, 26 45.6 C 22.4 46.2, 19.6 44.2, 20 40.5 Z"
            fill={`url(#ruby_${uid})`}
            stroke="rgba(254,205,211,0.35)"
            strokeWidth="0.9"
          />
          <polygon
            points="60,20 62.1,25 67.5,25.3 63.4,28.8 64.7,34 60,31.2 55.3,34 56.6,28.8 52.5,25.3 57.9,25"
            fill={`url(#champagne_${uid})`}
          />
        </g>
      );

    case 'FrBeret':
      return (
        <g transform="rotate(-10 58 34)">
          {/* Parisian midnight wool beret with subtle enamel tricolore pin */}
          <ellipse cx="58" cy="34" rx="39" ry="13.5" fill={`url(#midnight_${uid})`} stroke="rgba(147,197,253,0.28)" strokeWidth="1.1" />
          <rect x="56.2" y="15.5" width="3.6" height="6.8" rx="1.8" fill="#172554" />
          <circle cx="34" cy="34.5" r="5.2" fill="#be123c" stroke="rgba(255,255,255,0.6)" strokeWidth="0.8" />
          <circle cx="34" cy="34.5" r="3.2" fill="#f8fafc" />
          <circle cx="34" cy="34.5" r="1.5" fill="#1d4ed8" />
        </g>
      );

    case 'DeRibbon':
      return (
        <g>
          {/* Bauhaus matte-charcoal architectural band inlaid with woven onyx/crimson/gold stripe */}
          <path
            d="M 24 41 C 42 35.5, 78 35.5, 96 41 L 94.5 47 C 77 42, 43 42, 25.5 47 Z"
            fill="#18181b"
          />
          <path d="M 25 41.8 C 43 36.8, 77 36.8, 95 41.8" stroke="#09090b" strokeWidth="1.7" fill="none" />
          <path d="M 25.3 43.8 C 43 38.8, 77 38.8, 94.7 43.8" stroke="#dc2626" strokeWidth="1.7" fill="none" />
          <path d="M 25.6 45.8 C 43 40.8, 77 40.8, 94.4 45.8" stroke="#eab308" strokeWidth="1.7" fill="none" />
          <circle cx="88" cy="43.5" r="3.4" fill={`url(#champagne_${uid})`} stroke="#fef3c7" strokeWidth="0.7" />
        </g>
      );

    case 'Sakura':
      return (
        <g>
          {/* Delicate arched cherry branch hugging Bedo's upper curve with dual pastel blossoms */}
          <path d="M 26 44 C 38 25, 82 25, 94 44" fill="none" stroke="#57311a" strokeWidth="2.6" strokeLinecap="round" />
          <g transform="translate(82, 34)">
            <g fill="#fbcfe8" stroke="rgba(244,114,182,0.55)" strokeWidth="0.7">
              <ellipse cx="0" cy="-7.2" rx="3.8" ry="5.8" />
              <ellipse cx="6.8" cy="-2.2" rx="3.8" ry="5.8" transform="rotate(72 6.8 -2.2)" />
              <ellipse cx="4.2" cy="5.8" rx="3.8" ry="5.8" transform="rotate(144 4.2 5.8)" />
              <ellipse cx="-4.2" cy="5.8" rx="3.8" ry="5.8" transform="rotate(216 -4.2 5.8)" />
              <ellipse cx="-6.8" cy="-2.2" rx="3.8" ry="5.8" transform="rotate(288 -6.8 -2.2)" />
            </g>
            <circle cx="0" cy="0" r="2.6" fill={`url(#champagne_${uid})`} />
          </g>
          <g transform="translate(40, 36) scale(0.68)">
            <g fill="#f9a8d4" stroke="rgba(255,255,255,0.45)" strokeWidth="0.7">
              <ellipse cx="0" cy="-7.2" rx="3.8" ry="5.8" />
              <ellipse cx="6.8" cy="-2.2" rx="3.8" ry="5.8" transform="rotate(72 6.8 -2.2)" />
              <ellipse cx="4.2" cy="5.8" rx="3.8" ry="5.8" transform="rotate(144 4.2 5.8)" />
              <ellipse cx="-4.2" cy="5.8" rx="3.8" ry="5.8" transform="rotate(216 -4.2 5.8)" />
              <ellipse cx="-6.8" cy="-2.2" rx="3.8" ry="5.8" transform="rotate(288 -6.8 -2.2)" />
            </g>
            <circle cx="0" cy="0" r="2.6" fill="#fde047" />
          </g>
        </g>
      );

    default:
      return null;
  }
}

/**
 * Full Bedo dome + unified accessory rendered in the exact 2:1 Dynamic Island
 * silhouette so Studio Preview, Gallery Tiles, and the Live Island match 1:1.
 */
function SculptedBedoScene({
  outfit = 'None',
  eyeHex = '#ffffff',
  bodyColor = 'Night',
  uid,
  compact = false,
}) {
  const palette = ROBO_BODY_PALETTE[bodyColor] || ROBO_BODY_PALETTE.Night;
  const isNight = bodyColor === 'Night';
  const bodyTop = isNight ? '#3f3f46' : palette.hex;
  const bodyBottom = isNight ? '#111216' : '#18181b';
  const hidesAntenna = doesOutfitHideAntenna(outfit);

  return (
    <svg viewBox="0 0 120 84" width="100%" height="100%" aria-hidden="true">
      <defs>
        <radialGradient id={`dome_${uid}`} cx="38%" cy="24%" r="78%">
          <stop offset="0%" stopColor={bodyTop} />
          <stop offset="56%" stopColor={isNight ? '#22242b' : palette.hex} stopOpacity="0.94" />
          <stop offset="100%" stopColor={bodyBottom} />
        </radialGradient>
        <linearGradient id={`rim_${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(255,255,255,0.34)" />
          <stop offset="60%" stopColor="rgba(255,255,255,0.06)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0.02)" />
        </linearGradient>
        {!compact && (
          <filter id={`eyeGlow_${uid}`} x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="2.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        )}
        <BedoAccessoryDefs uid={uid} />
      </defs>

      {/* Signature Antenna */}
      {!hidesAntenna && (
        <g>
          <path
            d="M 60 35 L 60 22"
            stroke={isNight ? '#52525b' : palette.hex}
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <circle cx="60" cy="20" r="4.4" fill={isNight ? '#71717a' : palette.hex} />
          <circle cx="58.7" cy="18.7" r="1.4" fill="rgba(255,255,255,0.65)" />
        </g>
      )}

      {/* Exact 2:1 Pill Dome matching Dynamic Island .robo-body-dome */}
      <path
        d="M 22 66 C 22 34, 98 34, 98 66 L 98 68 C 98 72, 95 74, 91 74 L 29 74 C 25 74, 22 72, 22 68 Z"
        fill={`url(#dome_${uid})`}
        stroke={`url(#rim_${uid})`}
        strokeWidth="1.3"
      />

      {/* Inner Dark Obsidian Glass Visor */}
      <rect
        x="31"
        y="46"
        width="58"
        height="22"
        rx="11"
        fill="#050609"
        stroke="rgba(255,255,255,0.1)"
        strokeWidth="0.9"
      />

      {/* Glowing Expressive Eyes */}
      <g filter={compact ? undefined : `url(#eyeGlow_${uid})`}>
        <rect x="44" y="51" width="7" height="12" rx="3.5" fill={eyeHex} />
        <rect x="69" y="51" width="7" height="12" rx="3.5" fill={eyeHex} />
      </g>

      {/* Subtle Visor Glass Specular Highlight */}
      <path
        d="M 39 48.5 C 49 47, 71 47, 81 48.5"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1"
        strokeLinecap="round"
        fill="none"
      />

      {/* Unified Accessory Layer */}
      <BedoAccessoryLayer outfit={outfit} uid={uid} />
    </svg>
  );
}

/**
 * Exact 1:1 sculpted SVG dome, recessed obsidian glass visor, specular streak,
 * and signature antenna rendered inside RoboEyes.jsx so the Dynamic Island
 * Bedo is visually identical to the Wardrobe Studio preview.
 */
export function RoboIslandDome({ hidesAntenna = false }) {
  const uid = useId().replace(/:/g, '');
  return (
    <svg
      className="robo-unified-dome"
      viewBox="0 0 120 84"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`idome_${uid}`} cx="38%" cy="24%" r="78%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.22)" />
          <stop offset="56%" stopColor="var(--robo-body-hex, #27272a)" stopOpacity="0.94" />
          <stop offset="100%" stopColor="#111216" />
        </radialGradient>
        <linearGradient id={`irim_${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(255,255,255,0.34)" />
          <stop offset="60%" stopColor="rgba(255,255,255,0.06)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0.02)" />
        </linearGradient>
      </defs>

      {/* Signature Antenna */}
      {!hidesAntenna && (
        <g>
          <path
            d="M 60 35 L 60 22"
            stroke="var(--robo-body-hex, #52525b)"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <circle cx="60" cy="20" r="4.4" fill="var(--robo-body-hex, #71717a)" />
          <circle cx="58.7" cy="18.7" r="1.4" fill="rgba(255,255,255,0.65)" />
        </g>
      )}

      {/* Exact 2:1 Pill Dome matching SculptedBedoScene */}
      <path
        d="M 22 66 C 22 34, 98 34, 98 66 L 98 68 C 98 72, 95 74, 91 74 L 29 74 C 25 74, 22 72, 22 68 Z"
        fill={`url(#idome_${uid})`}
        stroke={`url(#irim_${uid})`}
        strokeWidth="1.3"
      />

      {/* Inner Dark Obsidian Glass Visor */}
      <rect
        x="31"
        y="46"
        width="58"
        height="22"
        rx="11"
        fill="#050609"
        stroke="rgba(255,255,255,0.1)"
        strokeWidth="0.9"
      />

      {/* Subtle Visor Glass Specular Highlight */}
      <path
        d="M 39 48.5 C 49 47, 71 47, 81 48.5"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

/**
 * 1:1 Dynamic Island overlay rendered inside RoboEyes.jsx directly over
 * .robo-unified-dome so every outfit looks IDENTICAL to Wardrobe Studio.
 */
export function RoboIslandAccessory({ outfit = 'None', isFocus = false }) {
  const uid = useId().replace(/:/g, '');
  if (!outfit || outfit === 'None' || outfit === 'Best') return null;
  if (isFocus && (outfit === 'Sunglasses' || outfit === 'RoundGlasses')) return null;

  return (
    <svg
      className="robo-unified-overlay"
      viewBox="0 0 120 84"
      aria-hidden="true"
    >
      <defs>
        <BedoAccessoryDefs uid={uid} />
      </defs>
      <BedoAccessoryLayer outfit={outfit} uid={uid} />
    </svg>
  );
}

/**
 * Miniature tile preview showing the actual outfit worn on Bedo's silhouette.
 */
export function OutfitIcon({ outfit = 'None', size = 62, bodyColor = 'Night', eyeHex = '#ffffff' }) {
  const uid = useId().replace(/:/g, '');
  return (
    <div style={{ width: size, height: Math.round(size * 0.72), display: 'block', flexShrink: 0 }}>
      <SculptedBedoScene
        outfit={outfit}
        eyeHex={eyeHex}
        bodyColor={bodyColor}
        uid={uid}
        compact={true}
      />
    </div>
  );
}

/**
 * Full-size live Bedo avatar rendered inside the Wardrobe studio spotlight card.
 */
export function BedoWardrobeAvatar({
  outfit = 'None',
  size = 196,
  eyeHex = '#ffffff',
  bodyColor = 'Night',
}) {
  const uid = useId().replace(/:/g, '');
  return (
    <div
      className="robo-stage-avatar"
      style={{ width: size, height: Math.round(size * 0.72) }}
    >
      <SculptedBedoScene
        outfit={outfit}
        eyeHex={eyeHex}
        bodyColor={bodyColor}
        uid={uid}
        compact={false}
      />
    </div>
  );
}
