const taskNote = 'bedo_voice_tasks';

export function isDailyCommand(text) {
  const value = String(text).toLocaleLowerCase('tr-TR').replace(/ı/g, 'i');
  return /(?:^|[^\p{L}])(?:aç(?!\p{L})|kapat(?!\p{L})|sesi|ses\s+seviye|parlakli[kğ]|alarm|hatirlat|zamanlayici|sayaç|sayaci|ekran\s+görüntüsü|kamerayi|open\s+|launch\s+|close\s+|volume|brightness|remind me|set a timer|pause music|resume music|not al|not ekle|görev ekle|görevlerim|takvim|randevu|ajanda|odak (?:başlat|sayaci|modu)|müzi[kğ]i? (?:durdur|duraklat|devam|başlat|kapat)|şarkiyi|sonraki parça|önceki parça)/u.test(value);
}

export function addTask(notes, text) {
  const task = String(text || '').replace(/\s+/g, ' ').trim();
  if (!task) return notes;
  const line = '[ ] ' + task;
  if (!notes.some(note => note.id === taskNote)) {
    return [...notes, { id: taskNote, color: '#38BDF8', text: line, attachments: [] }];
  }
  return notes.map(note => note.id === taskNote
    ? { ...note, text: [note.text, line].filter(Boolean).join('\n') } : note);
}

export function pendingTasks(notes) {
  const text = notes.find(note => note.id === taskNote)?.text || '';
  return text.split('\n').filter(line => /^\[ \]\s+\S/.test(line))
    .map(line => ({ text: line.slice(3).trim(), done: false })).slice(0, 100);
}

export function focusDuration(value) {
  const minutes = Number(value);
  return Number.isInteger(minutes) && minutes >= 1 && minutes <= 60 ? minutes : null;
}
