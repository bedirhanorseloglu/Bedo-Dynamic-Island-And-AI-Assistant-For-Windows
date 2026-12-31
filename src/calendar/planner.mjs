import { at, dayKey, shiftDay, pad } from '../../electron/agenda-schedule.mjs';

export function parsePlan(input, today = dayKey(new Date())) {
  let title = input.trim(), date, time;
  const day = /(?:^|\s)(yarın|yarin|bugün|bugun|tomorrow|today)(?=\s|$)/iu;
  const clock = /(?:^|\s)(?:saat\s+|at\s+)?([01]?\d|2[0-3])[:.]([0-5]\d)(?:['’]?(?:da|de|ta|te))?(?=\s|$)/iu;
  title = title.replace(day, (_, word) => {
    date = shiftDay(today, /^(yar|tom)/i.test(word) ? 1 : 0);
    return ' ';
  }).replace(clock, (_, h, m) => {
    time = pad(h)+':'+m;
    return ' ';
  });
  return {title:title.replace(/\s+/g,' ').trim(), date, time};
}

export function timing(e, now, tr) {
  const minutes = Math.ceil((at(e.date,e.time) - now)/60000);
  const duration = Number(e.duration || 30);
  if (e.completed) return {label:tr?'Tamamlandı':'Done'};
  if (!Number.isFinite(minutes)) return {label:''};
  if (minutes <= -duration) return {past:true,label:tr?'Geçti':'Past'};
  if (minutes <= 0) return {progress:-minutes/duration,label:tr?'Şimdi':'Now'};
  const n = minutes < 60 ? minutes : Math.floor(minutes/60);
  const unit = minutes < 60 ? (tr?'dk':'min') : (tr?'sa':'hr');
  return {label:minutes >= 1440 ? new Intl.DateTimeFormat(tr?'tr-TR':'en-US',{month:'short',day:'numeric'}).format(at(e.date,e.time)) : tr ? n+' '+unit+' sonra' : 'In '+n+' '+unit};
}
