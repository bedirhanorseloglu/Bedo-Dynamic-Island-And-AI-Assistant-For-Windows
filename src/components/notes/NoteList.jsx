import React, { useLayoutEffect, useRef } from 'react';
import { Paperclip } from 'lucide-react';
import { noteListEntry, nextNoteIndex } from '../../notes/noteList.mjs';
import { DEFAULT_NOTE_ACCENT } from '../../notes/noteModel.mjs';
import './note-list.css';

export default function NoteList({ notes, index, hidden, onSelect, onDelete, t }) {
  const list = useRef(null);
  useLayoutEffect(() => {
    if (hidden) return;
    const row = list.current.children[index];
    row?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [index, hidden, notes.length]);

  return (
    <div className="note-list" role="tablist" aria-orientation="vertical"
      aria-label={t('notes.list')} ref={list} inert={hidden}
      onKeyDown={event => {
        const next = nextNoteIndex(event.key, index, notes.length);
        if (next === null) return;
        event.preventDefault();
        event.stopPropagation();
        list.current.children[next].focus();
        onSelect(next, false);
      }}>
      {notes.map((note, i) => {
        const { label, detail, hasFiles } = noteListEntry(note, t('notes.noteN', { n: i + 1 }));
        return (
          <button key={note.id} className="note-list-row" type="button" role="tab"
            aria-selected={index === i} tabIndex={index === i ? 0 : -1}
            style={{ '--dot': note.color || DEFAULT_NOTE_ACCENT }}
            title={label} onClick={() => onSelect(i, true)}
            onMouseDown={e => { if (e.button === 1) e.preventDefault(); }}
            onAuxClick={e => {
              if (e.button !== 1) return;
              e.preventDefault();
              e.stopPropagation();
              onDelete(i);
            }}>
            <span className="note-list-copy">
              <strong>{label}</strong>
              {detail && <small>{detail}</small>}
            </span>
            {hasFiles && <Paperclip size={11} />}
          </button>
        );
      })}
    </div>
  );
}
