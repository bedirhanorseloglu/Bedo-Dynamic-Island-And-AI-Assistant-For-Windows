import React, { useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { useI18n } from './i18n';
import { useSelectionMotion } from './components/island/useSelectionMotion';

import { dayKey as toLocalDateKey, occurrence } from '../electron/agenda-schedule.mjs';
import PlanEditor from './components/calendar/PlanEditor';
import PlanCards, { Markers, recurring } from './components/calendar/PlanCards';
import './components/calendar/calendar.css';

function makeDefaultEventTime() {
  const soon = new Date(Date.now() + 15 * 60 * 1000);
  return `${String(soon.getHours()).padStart(2, '0')}:${String(soon.getMinutes()).padStart(2, '0')}`;
}

export default function AgendaCalendar({ events = [], onAddEvent, onDeleteEvent, onToggleEvent, onUpdateEvent, target, now = new Date(), onCelebrate }) {
  const { t, locale } = useI18n();
  const [viewMode, setViewMode] = useState('Day');
  const [selectedDate, setSelectedDate] = useState(() => target?.date || toLocalDateKey(now));
  const eventsRef = useSelectionMotion(viewMode === 'Day' ? selectedDate : null);
  const [navDir, setNavDir] = useState('');
  const [draft, setDraft] = useState(null);
  const dragged = useRef(null);
  const isAdding = Boolean(draft);
  const todayKey = toLocalDateKey(now);
  const startEditor = (event = {}) => {
    setViewMode('Day');
    setDraft({date:selectedDate,time:makeDefaultEventTime(),title:'',duration:30,category:'personal',repeat:'none',reminder:0,...event});
  };
  const isTodaySelected = selectedDate === todayKey;
  const selectedDateObject = new Date(`${selectedDate}T12:00:00`);
  const monthTitle = selectedDateObject.toLocaleDateString(locale, { month: 'long' });
  const monthYear = selectedDateObject.getFullYear();

  const weekDays = useMemo(() => {
    const start = new Date(selectedDateObject);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(start);
      date.setDate(date.getDate() + index);
      return date;
    });
  }, [selectedDate]);

  const monthDays = useMemo(() => {
    const monthStart = new Date(selectedDateObject.getFullYear(), selectedDateObject.getMonth(), 1, 12);
    const offset = (monthStart.getDay() + 6) % 7;
    const daysInMonth = new Date(selectedDateObject.getFullYear(), selectedDateObject.getMonth() + 1, 0).getDate();
    const cellCount = Math.ceil((offset + daysInMonth) / 7) * 7;
    return Array.from({ length: cellCount }, (_, index) => {
      const date = new Date(monthStart);
      date.setDate(1 - offset + index);
      return date;
    });
  }, [selectedDate]);

  const itemsOn = key => events.map(e => occurrence(e,key,todayKey)).filter(Boolean);
  const eventsForDate = itemsOn(selectedDate).sort((a,b)=>String(a.time).localeCompare(String(b.time)));
  const original = item => events.find(e=>e.id===item.id);
  const toggle = item => {
    if (!item.completed && eventsForDate.every(e=>e.id===item.id || e.completed)) onCelebrate?.();
    if (recurring(item)) onUpdateEvent(item.id,{action:'toggle'},item.date);
    else onToggleEvent(item.id);
  };
  const save = item => {
    if (item.id != null) onUpdateEvent(item.id,item);
    else onAddEvent(item);
    if (item.date !== draft.date || !recurring(item)) setSelectedDate(item.date);
    setDraft(null);
  };

  const moveDate = (amount) => {
    setNavDir(amount > 0 ? 'next' : 'prev');
    const next = new Date(selectedDateObject);
    if (viewMode === 'Month') next.setMonth(next.getMonth() + amount, 1);
    else next.setDate(next.getDate() + amount * 7);
    setSelectedDate(toLocalDateKey(next));
  };

  const weekKey = weekDays.length ? toLocalDateKey(weekDays[0]) : selectedDate;
  const monthKey = `${selectedDateObject.getFullYear()}-${selectedDateObject.getMonth()}`;

  const selectDay = key => {
    setSelectedDate(key);
    setViewMode('Day');
    setNavDir('');
  };
  const navigateDays = event => {
    const delta = { ArrowLeft:-1, ArrowRight:1, ArrowUp:-7, ArrowDown:7 }[event.key];
    if (!delta) return;
    event.preventDefault();
    event.stopPropagation();
    const next = new Date(selectedDateObject);
    next.setDate(next.getDate()+delta);
    setNavDir(delta > 0 ? 'next' : 'prev');
    setSelectedDate(toLocalDateKey(next));
    requestAnimationFrame(()=>document.querySelector('.planner .selected')?.focus());
  };
  const drop = (event,key) => {
    const item = dragged.current;
    if (!item) return;
    event.preventDefault();
    event.stopPropagation();
    dragged.current = null;
    if (item.date === key) return;
    onUpdateEvent(item.id,{...item,date:key},recurring(item)?item.date:undefined);
    selectDay(key);
  };

  return (
    <div className="agenda-tab-view planner">
      <div className="agenda-top-row">
        <div className="agenda-title-group" hidden={isAdding}>

          <div className="agenda-month-heading">
            <h2>{monthTitle} <span className="clock-number-text">{monthYear}</span></h2>
            <div className="agenda-nav-stepper" role="group">
              <button type="button" className="agenda-nav-btn" onClick={() => moveDate(-1)} aria-label={t('agenda.prevPeriod')}><ChevronLeft size={14} /></button>
              <button type="button" className="agenda-nav-btn" onClick={() => moveDate(1)} aria-label={t('agenda.nextPeriod')}><ChevronRight size={14} /></button>
            </div>
            <button
              type="button"
              className={`agenda-today-btn ${isTodaySelected ? 'is-today-selected' : ''}`}
              onClick={() => {
                setNavDir(todayKey > selectedDate ? 'next' : todayKey < selectedDate ? 'prev' : '');
                setSelectedDate(todayKey);
              }}
              disabled={isTodaySelected}
              aria-current={isTodaySelected ? 'date' : undefined}
            >
              {t('agenda.today')}
            </button>
          </div>
        </div>

        {isAdding && <strong>{draft.id ? (locale==='tr-TR'?'Etkinliği düzenle':'Edit event') : t('agenda.addEvent')}</strong>}
        <div className="agenda-controls-right">
          <div className="agenda-day-month-pill" hidden={isAdding}>
            <button type="button" className={`dm-btn ${viewMode === 'Day' ? 'active' : ''}`} onClick={() => setViewMode('Day')} aria-pressed={viewMode === 'Day'}>{t('agenda.day')}</button>
            <button type="button" className={`dm-btn ${viewMode === 'Month' ? 'active' : ''}`} onClick={() => { setNavDir(''); setViewMode('Month'); }} aria-pressed={viewMode === 'Month'}>{t('agenda.month')}</button>
          </div>
          <button
            type="button"
            className="agenda-plus-circle"
            onClick={() => isAdding ? setDraft(null) : startEditor()}
            title={isAdding ? (locale==='tr-TR'?'Kapat':'Close') : t('agenda.addEvent')}
            aria-label={isAdding ? (locale==='tr-TR'?'Kapat':'Close') : t('agenda.addEvent')}
          >
            {isAdding ? <X size={15} /> : <Plus size={16} strokeWidth={2.5} />}
          </button>
        </div>
      </div>

      {isAdding ? <PlanEditor initial={draft} onRemoveSeries={()=>{onDeleteEvent(draft.id); setDraft(null)}} onSave={save} onClose={()=>setDraft(null)}/> : viewMode === 'Day' ? (
        <>
          <div
            key={weekKey} style={{'--day':weekDays.findIndex(d=>toLocalDateKey(d)===selectedDate)}}
            className={`agenda-week-strip ${navDir ? `is-slide-${navDir}` : ''}`}
          >
            {weekDays.map((date) => {
              const key = toLocalDateKey(date);
              return (
                <button key={key} type="button" className={`agenda-date-cell ${key === selectedDate ? 'selected' : ''} ${key === todayKey ? 'today' : ''}`} onKeyDown={navigateDays} tabIndex={key===selectedDate?0:-1} onClick={() => selectDay(key)} aria-label={date.toLocaleDateString(locale,{dateStyle:'full'})}
                  onDragOver={e=>{if(dragged.current){e.preventDefault();e.stopPropagation()}}} onDrop={e=>drop(e,key)} aria-pressed={key === selectedDate}>
                  <span>{date.toLocaleDateString(locale, { weekday: 'short' }).replace('.', '')}</span>
                  <strong>{date.getDate()}</strong>
                  <Markers items={itemsOn(key)}/>
                </button>
              );
            })}
          </div>
          <div className="agenda-event-list" ref={eventsRef} key={`events-${selectedDate}`}>
            {eventsForDate.length ? (
              <PlanCards items={eventsForDate} now={now} openId={target?.id} onToggle={toggle}
                onEdit={item=>startEditor(recurring(item)?original(item):item)}
                onDrag={item=>{dragged.current=item}}
                onRemove={item=>recurring(item)?onUpdateEvent(item.id,{action:'remove'},item.date):onDeleteEvent(item.id)}/>
            ) : (
              <div className="agenda-empty-state">
                <span className="agenda-empty-icon"><Calendar size={18} strokeWidth={1.4} /></span>
                <span>{t('agenda.noEvents')}</span>
                {!isAdding && (
                  <button
                    type="button"
                    className="agenda-empty-action"
                    onClick={() => startEditor()}
                  >
                    <Plus size={12} strokeWidth={2.4} /> {t('agenda.addEvent')}
                  </button>
                )}
              </div>
            )}
          </div>
        </>
      ) : (
        <div
          key={monthKey}
          className={`agenda-month-grid ${navDir ? `is-slide-${navDir}` : ''}`}
          style={{ gridTemplateRows: `14px repeat(${monthDays.length / 7}, minmax(0, 1fr))` }}
        >
          {t('agenda.weekdays').map((day, index) => <span className="agenda-weekday-label" key={`${day}-${index}`}>{day}</span>)}
          {monthDays.map((date) => {
            const key = toLocalDateKey(date);
            return (
              <button key={key} type="button" className={`agenda-month-day ${date.getMonth() !== selectedDateObject.getMonth() ? 'outside' : ''} ${key === selectedDate ? 'selected' : ''} ${key === todayKey ? 'today' : ''}`} onKeyDown={navigateDays} tabIndex={key===selectedDate?0:-1} onClick={() => selectDay(key)} aria-label={date.toLocaleDateString(locale,{dateStyle:'full'})}
                  onDragOver={e=>{if(dragged.current){e.preventDefault();e.stopPropagation()}}} onDrop={e=>drop(e,key)} aria-pressed={key === selectedDate}>
                {date.getDate()}<Markers items={itemsOn(key)}/>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
