import React from 'react';
import { X } from 'lucide-react';
import './notification-hud.css';

function Control({ className, label, onPress, children }) {
  return (
    <button
      type="button"
      className={className}
      aria-label={label}
      title={label}
      onPointerDown={event => event.stopPropagation()}
      onMouseDown={event => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={event => {
        event.stopPropagation();
        onPress?.();
      }}
    >
      {children}
    </button>
  );
}

export function NotificationDismiss({ label, onPress }) {
  return (
    <Control className="notif-dismiss-orb" label={label} onPress={onPress}>
      <X size={12} strokeWidth={2.2} aria-hidden="true" />
    </Control>
  );
}

export default function NotificationControls({
  count = 1, icons = [], cycleLabel, dismissLabel, onCycle, onDismiss, children,
}) {
  if (!children && count <= 1 && !onDismiss) return null;
  return (
    <div className="notif-front-controls">
      {children}
      {count > 1 && (
        <Control className="notif-trailing-peek-pill" label={cycleLabel} onPress={onCycle}>
          {icons.length > 0 && (
            <span className="notif-mini-icon-cluster" aria-hidden="true">
              {icons.slice(0, 2).map((icon, index) => (
                <span className="notif-mini-app-icon" key={icon?.key ?? index}>{icon}</span>
              ))}
            </span>
          )}
          <span key={count} className="notif-peek-count">+{count - 1}</span>
        </Control>
      )}
      {onDismiss && <NotificationDismiss label={dismissLabel} onPress={onDismiss} />}
    </div>
  );
}
