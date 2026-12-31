import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { menuPosition } from '../../calendar/menuPosition.mjs';
import './plan-menu.css';

export default function PlanMenu({label, values, value, onChange}) {
  const id = useId();
  const trigger = useRef(null);
  const menu = useRef(null);
  const [cursor, setCursor] = useState(null);
  const open = cursor !== null;
  const selected = Math.max(0, values.findIndex(([key]) => key === value));
  const count = values.length;

  useLayoutEffect(() => {
    if (!open) return;
    const button = trigger.current;
    const host = button.closest('.planner');
    const place = () => {
      const rect = button.getBoundingClientRect();
      const box = host.getBoundingClientRect();
      const scale = box.width / host.offsetWidth || 1;
      const style = menuPosition({
        width:host.clientWidth, height:host.clientHeight,
        right:(rect.right-box.left)/scale,
        center:(rect.top+rect.height/2-box.top)/scale, selected, count,
      });
      Object.assign(menu.current.style, {
        top:style.top+'px', right:style.right+'px', maxHeight:style.maxHeight+'px',
      });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(host);
    return () => observer.disconnect();
  }, [open, selected, count]);

  useLayoutEffect(() => {
    if (!open) return;
    const list = menu.current;
    const row = list.children[cursor];
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  }, [open, cursor]);

  useEffect(() => {
    if (!open) return;
    const dismiss = e => {
      if (!trigger.current?.contains(e.target) && !menu.current?.contains(e.target)) setCursor(null);
    };
    document.addEventListener('pointerdown', dismiss, true);
    return () => document.removeEventListener('pointerdown', dismiss, true);
  }, [open]);

  const choose = index => {
    onChange(values[index][0]);
    setCursor(null);
    trigger.current.focus({preventScroll:true});
  };
  const handleKey = e => {
    if (e.key === 'Tab') { setCursor(null); return; }
    if (!open && e.key === 'Escape') return;
    if (e.key === 'Escape') setCursor(null);
    else if (e.key === 'Enter' || e.key === ' ') open ? choose(cursor) : setCursor(selected);
    else if (e.key === 'Home') setCursor(0);
    else if (e.key === 'End') setCursor(count-1);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp')
      setCursor(open ? (cursor + (e.key === 'ArrowDown' ? 1 : -1) + count) % count : selected);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return <>
    <button type="button" className="plan-menu-trigger" ref={trigger}
      role="combobox" title={label} aria-label={label} aria-expanded={open}
      aria-controls={open ? id : undefined} aria-activedescendant={open ? id+'-'+cursor : undefined}
      onKeyDown={handleKey} onBlur={()=>setCursor(null)} onClick={()=>setCursor(open ? null : selected)}>
      <span>{values[selected][1]}</span><ChevronDown size={12}/>
    </button>
    {open && <div className="plan-menu" ref={menu} id={id} role="listbox" aria-label={label}
      onMouseDown={e=>e.preventDefault()} onWheel={e=>e.stopPropagation()}>
      {values.map(([key,text],index)=><div key={key} role="option" id={id+'-'+index}
        aria-selected={index===selected} className={cursor===index?'is-current':''}
        onPointerMove={()=>setCursor(index)} onClick={()=>choose(index)}>
        {index===selected && <Check size={13} strokeWidth={2.5}/>}{text}
      </div>)}
    </div>}
  </>;
}
