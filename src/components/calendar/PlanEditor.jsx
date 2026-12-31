import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { useI18n } from '../../i18n';
import { parsePlan } from '../../calendar/planner.mjs';
import PlanDate from './PlanDate';
import PlanMenu from './PlanMenu';
import TimePicker from './TimePicker';

export default function PlanEditor({ initial, onSave, onClose, onRemoveSeries }) {
  const { t, locale } = useI18n();
  const tr = locale.startsWith('tr');
  const [confirm, ask] = useState(false);
  const [draft, set] = useState(initial);
  const change = fields => set(old => ({...old,...fields}));
  const parsed = initial.id != null ? {title:draft.title.trim()} : parsePlan(draft.title);
  const date = parsed.date || draft.date;
  const time = parsed.time || draft.time;
  const options = (name,label,values) => (
    <PlanMenu label={label} values={values} value={draft[name]} onChange={value=>change({[name]:value})}/>
  );
  return <form className="plan-editor" onKeyDown={e=>{
    if(e.key==='Escape' && !e.currentTarget.querySelector('.agenda-time-popover')) onClose();
  }} onSubmit={e=>{
    e.preventDefault();
    if(parsed.title && date) onSave({...draft,title:parsed.title,date,time});
  }}>
    <div className="agenda-quick-add">
      <input autoFocus aria-label={t('agenda.eventNamePlaceholder')} value={draft.title}
        placeholder={tr?'Yarın 14.30’da dişçi randevusu':'Tomorrow at 14:30 dentist'}
        onChange={e=>change({title:e.target.value})}/>
      <TimePicker eventTime={time} setEventTime={value=>change({
        time:typeof value==='function'?value(time):value,
        ...(parsed.time?{title:parsed.title,date}:{}),
      })}/>
      <button className="agenda-submit-btn" disabled={!parsed.title || !date}>
        <Check size={14}/>{initial.id?(tr?'Kaydet':'Save'):t('agenda.add')}
      </button>
    </div>
    <div className="plan-fields">
      <PlanDate value={date} onChange={date=>change({date,...(parsed.date?{title:parsed.title,time}:{})})}/>
      {options('duration',tr?'Süre':'Duration',[15,30,45,60,90].map(n=>[n,n+(tr?' dk':' min')]))}
      {options('category',tr?'Kategori':'Category',[['personal',tr?'Kişisel':'Personal'],['work',tr?'İş':'Work'],['health',tr?'Sağlık':'Health']])}
      {options('repeat',tr?'Tekrar':'Repeat',[['none',tr?'Bir kez':'Once'],['daily',tr?'Her gün':'Daily'],['weekly',tr?'Her hafta':'Weekly']])}
      {options('reminder',tr?'Hatırlatma':'Reminder',[[-1,tr?'Uyarı yok':'Off'],[0,tr?'Başlarken':'At start'],...[5,10,15,30,60].map(n=>[n,n+(tr?' dk önce':' min before')])])}
    </div>
    {initial.id && ['daily','weekly'].includes(initial.repeat) && <div className="plan-series">
      <small>{tr?'Düzenleme tüm seriye uygulanır.':'Edits apply to the whole series.'}</small>
      <button type="button" onClick={()=>confirm?onRemoveSeries():ask(true)}>
        {confirm?(tr?'Tümünü silmeyi onayla':'Confirm deletion'):(tr?'Seriyi sil':'Delete series')}
      </button>
    </div>}
  </form>;
}
