import React from 'react';
import { CalendarDays } from 'lucide-react';
import './agenda-peek.css';

export default function AgendaPeek({item, onOpen, lang}) {
  return <button type="button" className="agenda-peek" onClick={event=>{
    event.stopPropagation();
    onOpen(item);
  }}>
    <CalendarDays size={13}/><strong>{item.title}</strong>
    <span>{item.minutes} {lang==='tr'?'dk':'min'}</span>
  </button>;
}
