'use strict';
const { randomUUID } = require('node:crypto');
const { dayKey, at, shiftDay, occurrence, eventFields } = require('./agenda-schedule.mjs');

const labels = { timer: 'Zamanlayıcı', alarm: 'Alarm', reminder: 'Hatırlatıcı', event: 'Etkinlik' };
const clean = value => String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, 240);
const fold = value => clean(value).toLocaleLowerCase('tr-TR');
const clock = date => date.toTimeString().slice(0, 5);
const when = item => +at(item.date, item.time) + (item.second || 0) * 1000;
const describe = item => item.title + ' (' + item.date + ' ' + item.time +
  (item.second ? ':' + String(item.second).padStart(2, '0') : '') + ')';

function resolveTime(args, now) {
  if (args.delay_seconds != null) {
    const seconds = Number(args.delay_seconds);
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > 366 * 86400) return null;
    return new Date(Math.ceil((+now + seconds * 1000) / 1000) * 1000);
  }
  const raw = clean(args.due_iso || args.start_iso);
  const timeOnly = /^([01]\d|2[0-3]):[0-5]\d$/.test(raw);
  const iso = timeOnly ? dayKey(now) + 'T' + raw : raw.replace(' ', 'T');
  if (!/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?(Z|[+-]\d\d:\d\d)?$/.test(iso)) return null;
  if (dayKey(at(iso.slice(0, 10), '12:00')) !== iso.slice(0, 10)) return null;
  const date = new Date(iso);
  if (timeOnly && date <= now) date.setDate(date.getDate() + 1);
  return date > now ? date : null;
}

function list(items, args, kind, now) {
  const today = dayKey(now);
  const query = fold(args.query || (kind === 'event' ? 'today' : 'upcoming'));
  const tomorrow = ['tomorrow', 'yarın'].includes(query);
  const single = tomorrow || ['today', 'bugün'].includes(query) || /^\d{4}-\d\d-\d\d$/.test(query);
  const first = tomorrow ? shiftDay(today, 1) : single && query.includes('-') ? query : today;
  const days = single ? 1 : ['week', 'hafta'].includes(query) ? 7 : 366;
  const limit = query === 'next' ? 1 : Math.min(20, Math.max(1, Number(args.limit) || 8));
  const results = [];
  const scoped = items.filter(e => kind === 'event' || e.voiceKind === kind);
  for (let i = 0; i < days && results.length < limit; i++) {
    const date = shiftDay(first, i);
    const matches = scoped.map(e => occurrence(e, date, today))
      .filter(e => e && !e.completed && (single || when(e) > now))
      .sort((a, b) => when(a) - when(b));
    results.push(...matches);
  }
  return results.slice(0, limit).map(e => {
    const remaining = Math.ceil((when(e) - now) / 1000);
    return describe(e) + (e.voiceKind === 'timer' && remaining > 0 ? ' kalan saniye ' + remaining : '');
  }).join('\n') || 'Bu aralıkta eşleşen kayıt yok.';
}

function plan(items, tool, args, now = new Date()) {
  if (!['get_calendar_events', 'add_calendar_event', 'delete_calendar_event',
    'get_reminders', 'add_reminder', 'manage_schedule'].includes(tool)) return { result: 'Geçersiz işlem.' };
  const kind = tool.includes('calendar') ? 'event' : tool.includes('reminder') ? 'reminder' : args.kind;
  if (!Object.hasOwn(labels, kind)) return { result: 'Geçersiz kayıt türü.' };
  const action = tool === 'manage_schedule' ? args.action :
    tool.startsWith('get_') ? 'list' : tool.startsWith('delete_') ? 'cancel' : 'add';
  if (action === 'list') return { result: list(items, args, kind, now) };
  const title = clean(args.title);
  let old;
  if (action === 'cancel' || action === 'snooze') {
    if (kind === 'event' && !title) return { result: 'Hangi etkinliği kastediyorsun?' };
    const matches = items.filter(e => (e.voiceKind || 'event') === kind && !e.completed &&
      (!title || fold(e.title) === fold(title)) &&
      (!args.start_iso || when(e) === +new Date(args.start_iso)) &&
      (when(e) > now || ['daily', 'weekly'].includes(e.repeat) ||
       (action === 'snooze' && now - when(e) <= 3600000)));
    if (!matches.length) return { result: 'Eşleşen bir kayıt bulamadım.' };
    if (matches.length > 1) return { result: 'Hangisi? ' + matches.slice(0, 5).map(describe).join(', ') };
    old = matches[0];
    if (old.repeat && old.repeat !== 'none' && action === 'snooze')
      return { result: 'Tekrarlanan kaydı Takvim’den ertele.' };
    if (old.repeat && old.repeat !== 'none' && args.entire_series !== true)
      return { result: 'Bu kayıt tekrarlanıyor. Tüm tekrarları iptal etmek istiyor musun?' };
    if (action === 'cancel') return {
      items: items.filter(e => e.id !== old.id), result: describe(old) + ' iptal edildi.',
    };
  } else if (action !== 'add') return { result: 'Geçersiz işlem.' };
  const date = resolveTime(args, old && args.delay_seconds && when(old) > now ? new Date(when(old)) : now);
  if (!date) return { result: 'Kayıt yapılmadı. Gelecekteki bir saat veya süre belirt.' };
  if (kind === 'event' && !title) return { result: 'Etkinliğin adı ne olsun?' };
  const duration = args.end_iso ? (+new Date(args.end_iso) - date) / 60000 : 30;
  if (kind === 'event' && ![15, 30, 45, 60, 90].includes(duration))
    return { result: 'Etkinlik eklenmedi. Desteklenen süreler 15, 30, 45, 60 ve 90 dakika.' };
  const fields = eventFields({ title: old?.title || title || labels[kind], date: dayKey(date),
    time: clock(date), duration, repeat: kind === 'timer' ? 'none' : args.repeat, reminder: 0 });
  if (!fields) return { result: 'Geçersiz tarih veya saat.' };
  const item = { ...fields, id: old?.id || randomUUID(), voiceKind: kind, second: date.getSeconds(),
    completed: false, notified: false, notes: clean(args.notes || old?.notes), location: clean(args.location || old?.location) };
  if (!old && items.some(e => !e.completed && e.voiceKind === kind && fold(e.title) === fold(item.title) && when(e) === when(item)))
    return { result: describe(item) + ' zaten kayıtlı.' };
  return { items: old ? items.map(e => e === old ? item : e) : [...items, item],
    result: describe(item) + (old ? ' ertelendi.' : ' kaydedildi.') };
}

function createAssistantAgenda({ read, save, notify, now = () => new Date(), schedule = setTimeout }) {
  let timer;
  function arm() {
    clearTimeout(timer);
    try {
      checkDue();
    } catch (error) {
      console.warn('[Bedo] Agenda delivery failed', error.code || error.name);
      timer = schedule(arm, 30000);
      timer?.unref?.();
    }
  }
  function checkDue() {
    const current = now();
    const active = read().filter(e => e.voiceKind && e.repeat === 'none' && !e.completed &&
      !e.notified && e.reminder === 0 && when(e) >= current - 86400000);
    if (!active.length) return;
    const due = active.filter(e => when(e) <= current);
    if (due.length) {
      const sent = due.filter(e => notify(e, labels[e.voiceKind]));
      if (sent.length) {
        const ids = new Set(sent.map(e => e.id));
        save(read().map(e => ids.has(e.id) ? { ...e, notified: true } : e));
      }
    }
    const next = Math.min(...active.filter(e => when(e) > current).map(when));
    if (Number.isFinite(next) || due.length) {
      timer = schedule(arm, Math.max(1, Math.min(next - current, due.length ? 5000 : 60000)));
      timer?.unref?.();
    }
  }
  function handle(message, send) {
    let result;
    try {
      const change = plan(read(), message.tool, message.args || {}, now());
      if (change.items) {
        save(change.items);
        arm();
      }
      result = change.result;
    } catch {
      result = 'Takvim işlemi doğrulanamadı. Başarı bildirme.';
    }
    send({ cmd: 'agenda_result', token: message.token, result });
  }
  return { arm, handle };
}

module.exports = { plan, createAssistantAgenda, resolveTime };
