import React, {useEffect, useRef} from 'react';
import { Check, Pencil, Trash2, Repeat2 } from 'lucide-react';
import { useI18n } from '../../i18n';
import { timing } from '../../calendar/planner.mjs';

export const recurring = e => ['daily','weekly'].includes(e.repeat);
const colors = {work:'#689fff',health:'#47c997',personal:'#ffa857'};
export function Markers({items}) {
  const dots = [...new Set(items.filter(e=>!e.completed).map(e=>e.category || 'personal'))];
  return <span className="plan-dots" aria-hidden>{dots.map(c=><b key={c} style={{background:colors[c]}}/>)}</span>;
}

export default function PlanCards({items, now, openId, onToggle, onEdit, onRemove, onDrag}) {
  const target = useRef(null);
  useEffect(()=>{target.current?.scrollIntoView({block:'nearest'})},[openId]);
  const {t,locale} = useI18n();
  const tr = locale.startsWith('tr');
  return items.map(e=>{
    const {label,past,progress} = timing(e,now,tr);
    const remove = recurring(e)?(tr?'Bu tekrarı sil':'Delete occurrence'):t('agenda.deleteEvent');
    return <div key={e.id} draggable onDragEnd={()=>onDrag(null)}
      onDragStart={ev=>{ev.dataTransfer.effectAllowed='move';ev.dataTransfer.setData('application/x-bedo-event',String(e.id));onDrag(e)}}
      ref={e.id===openId ? target : null}
      className={'agenda-event-card plan-card'+(e.completed?' is-completed':'')+(past?' past':'')+(e.id===openId?' targeted':'')}>
      <button type="button" className={'agenda-event-check'+(e.completed?' is-checked':'')} aria-pressed={!!e.completed}
        aria-label={t(e.completed?'agenda.markIncomplete':'agenda.markComplete',{title:e.title})} onClick={()=>onToggle(e)}>
        {e.completed && <Check size={11}/>}
      </button>
      <span className="agenda-event-time">{e.time}</span>
      <i className="agenda-event-accent" style={{background:colors[e.category]||colors.personal}}/>
      <button type="button" className="plan-title" title={e.title} onClick={()=>onEdit(e)}>
        <strong>{e.title}</strong><small>{recurring(e)&&<Repeat2 size={11}/>} {label}</small>
        <Pencil size={13}/>
      </button>
      <button type="button" className="agenda-event-delete" title={remove} aria-label={remove+' '+e.title} onClick={()=>onRemove(e)}><Trash2 size={14}/></button>
      {progress != null && <span className="plan-progress" style={{width:progress*100+'%'}}/>}
    </div>;
  });
}
