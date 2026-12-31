import React from 'react';
import { Check } from 'lucide-react';
import './guard-prompt.css';

export default function GuardPrompt({ appLabel, secondsLeft, totalSec, leaveMin, langCode, onBack, onContinue }) {
  const tr = langCode === 'tr';
  const waiting = secondsLeft > 0;
  return (
    <div className="guard-prompt">
      <div className="guard-clock" role="timer">
        <svg viewBox="0 0 60 60" aria-hidden="true">
          <circle cx="30" cy="30" r="27" opacity=".16"/>
          <circle cx="30" cy="30" r="27" pathLength="100" strokeDasharray="100"
            strokeDashoffset={waiting ? 100 * (1 - secondsLeft / totalSec) : 0}/>
        </svg>
        {waiting ? secondsLeft : <Check size={24}/>}
      </div>
      <div className="guard-copy">
        <strong title={appLabel}>{appLabel}</strong>
        <span aria-live="polite">{waiting
          ? (tr ? 'Bir an dur, derin bir nefes al.' : 'Pause and take a deep breath.')
          : (tr ? 'Odakta kalmak ister misin?' : 'Would you like to stay focused?')}</span>
      </div>
      <div className="guard-actions">
        <button type="button" onClick={onBack}>{tr ? 'Geri dön' : 'Turn back'}</button>
        <button type="button" disabled={waiting} onClick={onContinue}>
          {tr ? `${leaveMin} dk devam et` : `Continue for ${leaveMin} min`}
        </button>
      </div>
    </div>
  );
}
