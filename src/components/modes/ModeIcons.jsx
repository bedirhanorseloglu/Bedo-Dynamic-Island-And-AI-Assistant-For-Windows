import React from 'react';

function BaseModeIcon({ size = 14, strokeWidth = 1.9, className, children, ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

/**
 * Optical equilibrium daylight mark — clean circle, 4 cardinal rays,
 * and 4 crisp filled diagonal pinpoints (zero spiky clutter at 14px).
 */
export function NormalModeIcon(props) {
  return (
    <BaseModeIcon {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3.2v2.1" />
      <path d="M12 18.7v2.1" />
      <path d="M3.2 12h2.1" />
      <path d="M18.7 12h2.1" />
      <circle cx="6.1" cy="6.1" r="1" fill="currentColor" stroke="none" />
      <circle cx="17.9" cy="6.1" r="1" fill="currentColor" stroke="none" />
      <circle cx="6.1" cy="17.9" r="1" fill="currentColor" stroke="none" />
      <circle cx="17.9" cy="17.9" r="1" fill="currentColor" stroke="none" />
    </BaseModeIcon>
  );
}

/**
 * Minimal optical viewfinder — 4 rounded corner brackets with a solid focal point.
 */
export function FocusModeIcon(props) {
  return (
    <BaseModeIcon {...props}>
      <path d="M4.5 9V6.8A2.3 2.3 0 0 1 6.8 4.5H9" />
      <path d="M15 4.5h2.2a2.3 2.3 0 0 1 2.3 2.3V9" />
      <path d="M19.5 15v2.2a2.3 2.3 0 0 1-2.3 2.3H15" />
      <path d="M9 19.5H6.8a2.3 2.3 0 0 1-2.3-2.3V15" />
      <circle cx="12" cy="12" r="2.25" fill="currentColor" stroke="none" />
    </BaseModeIcon>
  );
}

/**
 * Refined FaceTime-inspired rounded camera silhouette.
 */
export function MeetingModeIcon(props) {
  return (
    <BaseModeIcon {...props}>
      <rect x="2.75" y="6.25" width="12.5" height="11.5" rx="3" />
      <path d="M15.25 10.25 19.6 7.8a1.1 1.1 0 0 1 1.65.95v6.5a1.1 1.1 0 0 1-1.65.95l-4.35-2.45" />
    </BaseModeIcon>
  );
}

/**
 * Clean minimal rounded controller silhouette with crisp d-pad cross and action dots.
 */
export function GameModeIcon(props) {
  return (
    <BaseModeIcon {...props}>
      <path d="M6.5 7.5h11a4 4 0 0 1 3.92 3.22l.53 2.84a2.85 2.85 0 0 1-4.82 2.55l-1.48-1.46a1.5 1.5 0 0 0-1.06-.44H9.41a1.5 1.5 0 0 0-1.06.44l-1.48 1.46a2.85 2.85 0 0 1-4.82-2.55l.53-2.84A4 4 0 0 1 6.5 7.5Z" />
      <path d="M7.8 10.3v2.8M6.4 11.7h2.8" />
      <circle cx="15.1" cy="12.4" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="17.1" cy="10.8" r="0.9" fill="currentColor" stroke="none" />
    </BaseModeIcon>
  );
}

/**
 * Apple Control Center inspired double-toggle mark (switch.2),
 * optically tuned for 14px dock rendering at strokeWidth 2.
 */
export function ModesDockIcon(props) {
  return (
    <BaseModeIcon {...props}>
      <rect x="3" y="2.75" width="18" height="7.25" rx="3.625" />
      <circle cx="17.25" cy="6.375" r="1.75" fill="currentColor" stroke="none" />
      <rect x="3" y="14" width="18" height="7.25" rx="3.625" />
      <circle cx="6.75" cy="17.625" r="1.75" fill="currentColor" stroke="none" />
    </BaseModeIcon>
  );
}
