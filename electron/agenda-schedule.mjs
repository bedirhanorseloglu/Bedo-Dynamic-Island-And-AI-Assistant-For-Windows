export const pad = n => String(n).padStart(2, '0');
export const dayKey = d => [d.getFullYear(), pad(d.getMonth()+1), pad(d.getDate())].join('-');
export const at = (date, time) => new Date(date + 'T' + time + ':00');
export function shiftDay(date, delta) {
  const d = at(date, '12:00');
  d.setDate(d.getDate()+delta);
  return dayKey(d);
}

export function occurrence(item, date, today) {
  if (!item) return null;
  const start = /^\d{4}-\d\d-\d\d/.test(item.date) ? item.date.slice(0,10) : today;
  if (date < start || item.excluded?.includes(date)) return null;
  if (date !== start && item.repeat !== 'daily' &&
      !(item.repeat === 'weekly' && at(start,'12:00').getDay() === at(date,'12:00').getDay())) return null;
  return { ...item, date, completed: item.repeat && item.repeat !== 'none'
    ? Boolean(item.doneDates?.includes(date)) : Boolean(item.completed) };
}

export function nextAgenda(items, now) {
  const today = dayKey(now);
  const dates = [today];
  if (now.getHours() === 23) dates.push(shiftDay(today, 1));
  return dates.flatMap(date => items.map(e => occurrence(e,date,today)))
    .filter(e => e && !e.completed && e.reminder !== -1)
    .map(e => ({...e, minutes: Math.ceil((at(e.date,e.time)-now)/60000)}))
    .filter(e => e.minutes > 0 && e.minutes <= 10)
    .sort((a,b)=>a.minutes-b.minutes)[0];
}

export function dueReminders(items, now) {
  const today = dayKey(now);
  return items.flatMap(item => {
    if (!item) return [];
    const lead = Number(item.reminder ?? 0);
    if (lead < 0) return [];
    const date = dayKey(new Date(+now + lead*60000));
    const e = occurrence(item,date,today);
    if (!e || e.completed) return [];
    const elapsed = now - at(date,e.time) + lead*60000;
    return elapsed >= 0 && elapsed < 60000 ? [{...e, lead}] : [];
  });
}

export function updateAgenda(items, id, patch, singleDate, newId) {
  const old = items.find(e => String(e.id) === String(id));
  if (!old) return items;
  const recurring = ['daily','weekly'].includes(old.repeat);
  if (singleDate && recurring) {
    if (!occurrence(old,singleDate,singleDate)) return items;
    if (patch.action === 'toggle') {
      const done = new Set(old.doneDates);
      if (!done.delete(singleDate)) done.add(singleDate);
      return items.map(e => e === old ? {...old,doneDates:[...done]} : e);
    }
    const remaining = items.map(e => e === old ? {...old,excluded:[...(old.excluded || []),singleDate]} : e);
    if (patch.action === 'remove') return remaining;
    return [...remaining,{...patch,id:newId,repeat:'none',completed:Boolean(old.doneDates?.includes(singleDate))}];
  }
  return items.map(e => e === old ? {...old,...patch,id:old.id,notified:false} : e);
}

export function eventFields(input) {
  const {date,time,category,repeat} = input;
  const title = String(input.title || '').trim();
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
      dayKey(at(date,time)) !== date) return null;
  return {title,date,time,category:['work','personal','health'].includes(category)?category:'personal',
    repeat:['daily','weekly'].includes(repeat)?repeat:'none',
    duration:[15,30,45,60,90].includes(input.duration)?input.duration:30,
    reminder:[-1,0,5,10,15,30,60].includes(input.reminder)?input.reminder:0};
}

// Project each series into the next visible home card, skipping exceptions.
export function nextOccurrence(item, today) {
  if (!item || !['daily','weekly'].includes(item.repeat)) return item;
  let date = item.date > today ? item.date : today;
  const limit = 7 * (1 + (item.excluded?.length || 0) + (item.doneDates?.length || 0));
  for (let i=0; i<=limit; i++) {
    const current = occurrence(item,date,today);
    if (current && !current.completed) return current;
    date = shiftDay(date,1);
  }
  return null;
}
