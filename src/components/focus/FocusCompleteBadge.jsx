import React from 'react';
import './focus-complete.css';

export default function FocusCompleteBadge({ compact = false }) {
  const size = compact ? 22 : 36;
  const strokeWidth = compact ? 2.4 : 2.1;

  return (
    <div
      className={`focus-complete-emblem ${compact ? 'is-compact' : ''}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {!compact && <span className="focus-complete-halo" />}
      <svg
        className="focus-complete-svg"
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
      >
        <defs>
          <linearGradient id="bedoFocusRingGrad" x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E9D5FF" />
            <stop offset="52%" stopColor="#B085F5" />
            <stop offset="100%" stopColor="#8B5CF6" />
          </linearGradient>
        </defs>
        <circle
          cx="18"
          cy="18"
          r="13.5"
          stroke="rgba(176, 133, 245, 0.2)"
          strokeWidth={strokeWidth}
        />
        <circle
          className="focus-complete-ring"
          cx="18"
          cy="18"
          r="13.5"
          stroke="url(#bedoFocusRingGrad)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          transform="rotate(-90 18 18)"
        />
        <path
          className="focus-complete-check"
          d="M12.6 18.4L16.2 22L23.6 14.4"
          stroke="#FFFFFF"
          strokeWidth={compact ? 2.6 : 2.25}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
