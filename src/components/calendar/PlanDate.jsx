import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {CalendarDays, ChevronLeft, ChevronRight, ChevronDown} from 'lucide-react';
import {useI18n} from '../../i18n';
import {at, dayKey, shiftDay} from '../../../electron/agenda-schedule.mjs';
import {monthCells, moveMonth} from '../../calendar/datePicker.mjs';
import './plan-date.css';

export default function PlanDate({value, onChange}) {
  const {locale,t} = useI18n();
  const tr = locale.startsWith('tr');
  const trigger = useRef(null);
  const panel = useRef(null);
  const [cursor, setCursor] = useState(null);
  const [months, setMonths] = useState(false);
  const today = dayKey(new Date());
  const focus = at(cursor || today, '12:00');
  const label = tr ? 'Tarih' : 'Date';
  const close = () => {
    setCursor(null);
    trigger.current.focus({preventScroll:true});
  };
  const choose = key => { onChange(key); close(); };

  const open = Boolean(cursor);
  useEffect(() => {
    if (!open) return;
    const outside = e => {
      if (!panel.current?.contains(e.target) && !trigger.current?.contains(e.target)) setCursor(null);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);

  useLayoutEffect(() => {
    panel.current?.querySelector('[data-cursor]')?.focus({preventScroll:true});
  }, [cursor, months]);

  const navigate = e => {
    const step = {ArrowLeft:-1, ArrowRight:1, ArrowUp:months?-3:-7, ArrowDown:months?3:7}[e.key];
    if (e.key === 'Enter') e.target.closest('button')?.click();
    else if (step) setCursor(months ? moveMonth(cursor, step) : shiftDay(cursor, step));
    else if (e.key === 'PageUp' || e.key === 'PageDown')
      setCursor(moveMonth(cursor,(e.key==='PageUp'?-1:1)*(months?12:1)));
    else if (e.key === 'Escape') close();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const cells = cursor && (months
    ? Array.from({length:12},(_,i)=>new Date(focus.getFullYear(),i,1,12))
    : monthCells(cursor));
  const arrow = direction => <button type="button"
    aria-label={t(direction<0?'agenda.prevPeriod':'agenda.nextPeriod')}
    onClick={()=>setCursor(moveMonth(cursor, direction*(months?12:1)))}>
    {direction<0?<ChevronLeft size={14}/>:<ChevronRight size={14}/>}
  </button>;

  return <>
    <button type="button" className="plan-menu-trigger plan-date-trigger" ref={trigger}
      aria-label={label+' '+(value||'')} aria-haspopup="dialog" aria-expanded={!!cursor}
      onClick={()=>{setMonths(false);setCursor(cursor?null:value||today)}}>
      <span>{value ? at(value,'12:00').toLocaleDateString(locale,{day:'2-digit',month:'2-digit',year:'numeric'}) : label}</span>
      <CalendarDays size={13}/>
    </button>
    {cursor && createPortal(
      <div className="plan-date" ref={panel} role="dialog" aria-label={label} onKeyDown={navigate}>
        <div className="plan-date-head">
          <button type="button" onClick={()=>setMonths(!months)}>
            {months ? focus.getFullYear() : focus.toLocaleDateString(locale,{month:'long',year:'numeric'})}
            <ChevronDown size={12}/>
          </button>
          {arrow(-1)}{arrow(1)}
        </div>
        {!months && <div className="plan-weekdays">{t('agenda.weekdays').map((day,i)=><span key={i}>{day}</span>)}</div>}
        <div className={'plan-days'+(months?' months':'')} key={months?'year':cursor.slice(0,7)}>
          {cells.map(date=>{
            const key = dayKey(date);
            const current = months ? focus.getMonth()===date.getMonth() : key===cursor;
            return <button key={key} type="button" tabIndex={current?0:-1}
              data-cursor={current?'':undefined} data-outside={!months && date.getMonth()!==focus.getMonth()?'':undefined}
              aria-current={!months && key===today?'date':undefined}
              aria-pressed={months?key.slice(0,7)===value.slice(0,7):key===value}
              aria-label={date.toLocaleDateString(locale,months?{month:'long',year:'numeric'}:{dateStyle:'full'})}
              onClick={()=>{
                if(!months) return choose(key);
                setCursor(moveMonth(cursor,date.getMonth()-focus.getMonth()));
                setMonths(false);
              }}>
              {months?date.toLocaleDateString(locale,{month:'short'}):date.getDate()}
            </button>;
          })}
        </div>
        <div className="plan-date-actions">
          <button type="button" onClick={()=>choose('')}>{tr?'Temizle':'Clear'}</button>
          <button type="button" onClick={()=>choose(today)}>{t('agenda.today')}</button>
        </div>
      </div>, trigger.current.closest('.planner'))}
  </>;
}
