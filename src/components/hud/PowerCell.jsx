import React from 'react';
import { Zap } from 'lucide-react';
import './battery-alert.css';

export default function PowerCell({ percent, percentage, showBolt = false }) {
  const content = <>
    {showBolt && <Zap size={9} strokeWidth={2} fill="currentColor" aria-hidden="true"/>}
    {percentage}
  </>;
  return (
    <span className="power-cell" style={{ '--power-level': `${percent}%` }}>
      <span className="power-percent">{content}</span>
      <span className="power-percent power-cell-fill" aria-hidden="true">{content}</span>
    </span>
  );
}
