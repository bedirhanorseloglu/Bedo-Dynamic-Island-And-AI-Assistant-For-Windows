import React from 'react';
import { Bot } from 'lucide-react';
import './operator.css';

function translate(t, key, fallback) {
  if (typeof t === 'function') {
    const resolved = t(key);
    if (resolved && resolved !== key) {
      return resolved;
    }
  }
  return fallback;
}

export default function OperatorAgentToggle({
  enabled = false,
  busy = false,
  t,
  onToggle,
}) {
  const isActive = Boolean(enabled);
  const label = translate(t, 'operator.agentMode', 'Agent');
  const title = isActive
    ? translate(t, 'operator.agentModeOnHint', 'Agent Mode On — Runs desktop tasks')
    : translate(t, 'operator.agentModeOffHint', 'Enable Agent Mode for desktop tasks');

  return (
    <button
      type="button"
      className={`operator-agent-toggle ${isActive ? 'is-enabled' : ''} ${busy ? 'is-busy' : ''}`}
      onClick={() => onToggle?.(!isActive)}
      disabled={Boolean(busy)}
      aria-pressed={isActive}
      aria-label={title}
      title={title}
    >
      <Bot size={13} strokeWidth={2.1} aria-hidden="true" />
      <span className="operator-agent-toggle-label">{label}</span>
    </button>
  );
}
