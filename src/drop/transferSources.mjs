const windowMs = 120000;
const clean = value => String(value || '').normalize('NFC').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
const key = value => clean(value).toLowerCase();

function label(value) {
  const text = clean(value).replace(/\s*\(WhatsApp\)$/i, '');
  return /^(?:whatsapp(?: desktop| beta)?|windows|yeni (?:mesaj|bildirim)|new (?:message|notification)|\d+ (?:new messages?|yeni mesaj))$/i.test(text)
    ? '' : text;
}

function attachment(notification) {
  if (!/whatsapp/i.test(notification.appId || '') && !/^whatsapp(?: desktop| beta)?$/i.test(notification.app || '')) return;
  if (notification.callKind || !Number.isFinite(notification.timestamp)) return;
  const body = clean(notification.body);
  // A Windows file name cannot contain a colon. Group notifications may prefix the author.
  const match = body.match(/^(?:([^:\n]{1,80}):\s*)?(?:📄\s*)?([^:\n]+)$/u);
  if (!match) return;
  const name = key(match[2]);
  const title = label(notification.groupName) || label(notification.title);
  const sender = label(notification.sender) || label(match[1]);
  const source = title && sender && key(title) !== key(sender) && !key(title).startsWith(key(sender)+' @ ')
    ? sender+' / '+title : title || sender;
  return {name, source: key(source) === name ? '' : source, time:notification.timestamp};
}

// Derive labels from visible notification history only. Never persist a second contact index.
export function withTransferSources(rows, notifications) {
  if (!rows?.length || !notifications?.length) return rows;
  const files = new Map();
  for (const row of rows) {
    const name = key(row.name);
    if (!files.has(name)) files.set(name, []);
    files.get(name).push(row);
  }
  const sources = new Map();
  for (const notification of notifications) {
    const item = attachment(notification);
    if (!item) continue;
    const candidates = files.get(item.name)?.filter(row => Math.abs(row.time-item.time) <= windowMs);
    if (!candidates?.length) continue;
    for (const row of candidates) {
      const source = candidates.length === 1 ? item.source : '';
      if (!sources.has(row)) sources.set(row, source);
      else if (sources.get(row) !== source) sources.set(row, '');
    }
  }
  return rows.map(row => sources.get(row) ? {...row,sourceLabel:sources.get(row)} : row);
}
