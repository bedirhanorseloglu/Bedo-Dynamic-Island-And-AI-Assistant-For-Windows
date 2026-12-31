import React, { useId } from 'react';

export function AntigravityLogo({ size }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={id + "Top"} x1="12" y1="2" x2="12" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F59E0B" />
          <stop offset="28%" stopColor="#EF4444" />
          <stop offset="56%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id={id + "Left"} x1="4" y1="16" x2="13" y2="5" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1D4ED8" />
          <stop offset="55%" stopColor="#22C55E" />
          <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d="M12 2.4C14.3 2.4 16.05 6.25 18.2 12.1C19.6 15.9 21.15 18.95 21.65 20.15C22.05 21.1 21.25 22 20.15 21.7C18.05 21.1 16.4 18.75 15.1 15.85C14.1 13.65 13.15 12.5 12 12.5C10.85 12.5 9.9 13.65 8.9 15.85C7.6 18.75 5.95 21.1 3.85 21.7C2.75 22 1.95 21.1 2.35 20.15C2.85 18.95 4.4 15.9 5.8 12.1C7.95 6.25 9.7 2.4 12 2.4Z"
        fill={`url(#${id}Top)`}
      />
      <path
        d="M12 2.4C9.7 2.4 7.95 6.25 5.8 12.1C4.4 15.9 2.85 18.95 2.35 20.15C1.95 21.1 2.75 22 3.85 21.7C5.95 21.1 7.6 18.75 8.9 15.85C9.9 13.65 10.85 12.5 12 12.5V2.4Z"
        fill={`url(#${id}Left)`}
        opacity="0.78"
      />
    </svg>
  );
}

export default function InstalledAppLogo({ name, icon, fallback = null, size = 20 }) {
  const key = name.trim().toLowerCase().replace(/\.exe$/, '');
  if (/^(?:google )?antigravity(?:\s*ide)?$/.test(key)) {
    return <AntigravityLogo size={size}/>;
  }
  if (key === 'framer') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <rect width="24" height="24" rx="5.5" fill="#121212"/>
        <path fill="#fff" d="M6 3h12v6h-6zm0 6h6l6 6h-6v6l-6-6z"/>
      </svg>
    );
  }
  return icon ? <img src={icon} alt=""/> : fallback;
}
