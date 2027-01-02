import React, { useId } from 'react';

export default function AgendaAddedIcon() {
  const id = useId();
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="7" y1="5" x2="23" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#80ceff" />
          <stop offset=".45" stopColor="#438aff" />
          <stop offset="1" stopColor="#2450d7" />
        </linearGradient>
        <linearGradient id={id + '-page'} x2=".3" y2="1">
          <stop stopColor="white" />
          <stop offset="1" stopColor="#d8e9ff" />
        </linearGradient>
      </defs>
      <rect x="3" y="5" width="26" height="25" rx="6" fill={`url(#${id})`} />
      <rect x="3.5" y="5.5" width="25" height="24" rx="5.5" stroke="white" strokeOpacity=".32" />
      <path d="M4 12h24v10a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6Z" fill={`url(#${id}-page)`} />
      <g strokeLinecap="round">
        <path d="M10 6v2m12-2v2" stroke="#1c52b6" strokeWidth="4.5" opacity=".55" />
        <path d="M10 3.5v4m12-4v4" stroke="white" strokeWidth="2.8" />
        <path d="m11.2 19.7 3.2 3.2 6.5-6.5" stroke="#215ade" strokeWidth="2.9" strokeLinejoin="round" />
      </g>
    </svg>
  );
}
