import React, { useId } from 'react';

export default function SiteLogo({ brand }) {
  const gradient = useId();
  if (brand === 'youtube') {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="#FF0000" />
        <polygon points="9.5,7.5 16.5,12 9.5,16.5" fill="#FFFFFF" />
      </svg>
    );
  }
  if (brand === 'instagram') {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill={`url(#${gradient})`} />
        <defs>
          <linearGradient id={gradient} x1="0" y1="24" x2="24" y2="0" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FCB045" />
            <stop offset="0.5" stopColor="#FD1D1D" />
            <stop offset="1" stopColor="#833AB4" />
          </linearGradient>
        </defs>
        <rect x="5.5" y="5.5" width="13" height="13" rx="3.5" stroke="#FFFFFF" strokeWidth="1.8" />
        <circle cx="12" cy="12" r="3" stroke="#FFFFFF" strokeWidth="1.8" />
        <circle cx="15.5" cy="8.5" r="0.9" fill="#FFFFFF" />
      </svg>
    );
  }
  if (brand === 'x') {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="#000000" />
        <path
          d="M16.5 5.5h2.1l-4.6 5.3 5.4 7.2h-4.3l-3.3-4.4-3.8 4.4H5.9l4.9-5.6L5.5 5.5h4.4l3 4 3.6-4zm-.7 11.2h1.2L8.3 6.7H7L15.8 16.7z"
          fill="#FFFFFF"
        />
      </svg>
    );
  }
  if (brand === 'facebook') {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="#0866FF" />
        <path d="M13 18v-5.5h2l.3-2.3H13V8.8c0-.7.2-1.1 1.2-1.1h1.1V5.7c-.2 0-.9-.1-1.8-.1-1.8 0-3 1.1-3 3.1v1.5H8.5v2.3H10.5V18H13z" fill="#FFFFFF" />
      </svg>
    );
  }
  if (brand === 'tiktok') {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="#000000" />
        <path d="M16.5 8.5c-1-.2-1.9-.9-2.2-1.8h-2.1v9c0 1.2-1 2.2-2.2 2.2s-2.2-1-2.2-2.2 1-2.2 2.2-2.2c.3 0 .5 0 .8.1v-2.2c-.3 0-.5-.1-.8-.1-2.4 0-4.3 1.9-4.3 4.4s1.9 4.4 4.3 4.4 4.3-1.9 4.3-4.4v-4.8c1.1.8 2.4 1.2 3.8 1.2V10.2c-1.3 0-2.4-.7-2.9-1.7h1.6V8.5z" fill="#25F4EE" />
        <path d="M15.5 7.5c-1-.2-1.9-.9-2.2-1.8h-2.1v9c0 1.2-1 2.2-2.2 2.2s-2.2-1-2.2-2.2 1-2.2 2.2-2.2c.3 0 .5 0 .8.1v-2.2c-.3 0-.5-.1-.8-.1-2.4 0-4.3 1.9-4.3 4.4s1.9 4.4 4.3 4.4 4.3-1.9 4.3-4.4v-4.8c1.1.8 2.4 1.2 3.8 1.2V9.2c-1.3 0-2.4-.7-2.9-1.7h1.6V7.5z" fill="#FE2C55" opacity="0.8" />
      </svg>
    );
  }
  if (brand === 'discord') {
    return (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="#5865F2" />
        <path
          d="M17.4 6.8c-.9-.4-1.9-.7-2.9-.9-.1.3-.3.6-.4.9-1.1-.2-2.2-.2-3.3 0-.1-.3-.3-.6-.4-.9-1 .2-2 .5-2.9.9-1.8 2.7-2.3 5.4-2.1 8.1 1.2.9 2.4 1.5 3.6 1.8.3-.4.6-.8.8-1.3-.4-.2-.8-.4-1.2-.6.1-.1.2-.2.3-.2 2.3 1.1 4.8 1.1 7.1 0 .1.1.2.2.3.2-.4.2-.8.4-1.2.6.2.4.5.9.8 1.3 1.2-.4 2.4-.9 3.6-1.8.3-3.1-.5-5.7-2.2-8.1zm-7.2 6.4c-.7 0-1.3-.6-1.3-1.4 0-.8.6-1.4 1.3-1.4.7 0 1.3.6 1.3 1.4 0 .8-.6 1.4-1.3 1.4zm3.6 0c-.7 0-1.3-.6-1.3-1.4 0-.8.6-1.4 1.3-1.4.7 0 1.3.6 1.3 1.4 0 .8-.6 1.4-1.3 1.4z"
          fill="#FFFFFF"
        />
      </svg>
    );
  }
  if (brand === 'netflix') {
    return (
      <svg viewBox="0 0 24 24">
        <rect width="24" height="24" rx="6" fill="#101011"/>
        <path fill="#b20710" d="M7 4h3v15.5l-3 .5zM14 4h3v16l-3-.5z"/>
        <path fill="#e50914" d="M7 4h3l7 16-3-.5z"/>
      </svg>
    );
  }
  if (brand === 'twitch') {
    return (
      <svg viewBox="0 0 24 24">
        <rect width="24" height="24" rx="6" fill="#9146ff"/>
        <path fill="white" fillRule="evenodd" d="M4 7l3-3h13v9l-5 5h-4l-3 3v-3H4zM8 5.5v9h3v2.4l2.4-2.4H16l2.5-2.5V5.5z"/>
        <path stroke="white" strokeWidth="1.5" d="M12 8v4m4-4v4"/>
      </svg>
    );
  }
  if (brand === 'reddit') {
    return (
      <svg viewBox="0 0 24 24">
        <rect width="24" height="24" rx="6" fill="#ff4500"/>
        <g fill="white">
          <path d="M12 10l1.1-5 4 .9" stroke="white" strokeWidth="1.2" fill="none"/>
          <circle cx="17.6" cy="6" r="1.5"/>
          <circle cx="5.5" cy="12" r="2.1"/><circle cx="18.5" cy="12" r="2.1"/>
          <ellipse cx="12" cy="14" rx="7.6" ry="5.3"/>
        </g>
        <g fill="#ff4500"><circle cx="9.1" cy="13.4" r="1.2"/><circle cx="14.9" cy="13.4" r="1.2"/></g>
        <path d="M9 16q3 2.2 6 0" fill="none" stroke="#ff4500" strokeWidth="1" strokeLinecap="round"/>
      </svg>
    );
  }
  return null;
}
