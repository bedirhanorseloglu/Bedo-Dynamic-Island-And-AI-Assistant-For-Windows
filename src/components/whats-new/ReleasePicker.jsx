import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export default function ReleasePicker({ label, value, options, selected, onSelect, alignEnd }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);

  useEffect(() => {
    if (!open) return;
    const dismiss = e => {
      if (!root.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  const close = () => {
    setOpen(false);
    trigger.current.focus({ preventScroll: true });
  };

  return (
    <div className={'wnp-picker' + (alignEnd ? ' is-end' : '')} ref={root}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
      onKeyDown={e => {
        if (open && e.key === 'Escape') { e.stopPropagation(); close(); }
      }}>
      <button ref={trigger} type="button" aria-label={label + ' ' + value} aria-expanded={open}
        onClick={() => setOpen(!open)}>
        {value}<ChevronDown size={13} />
      </button>
      {open && (
        <div className="wnp-options" role="group" aria-label={label}>
          {options.map((option, i) => (
            <button type="button" key={option.id} aria-current={selected === i}
              onClick={() => { close(); onSelect(i); }}>
              <span>{option.text}</span>
              {selected === i && <Check size={15} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
