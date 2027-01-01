const fold = value => String(value || '').trim().toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı','i');
const isWA = n => /whatsapp/i.test(n.appId || '') || /^whatsapp(?: beta| desktop)?$/i.test(n.app || '');
const matches = (list, name) => !!name && String(list || '').split(',').some(x => fold(x) === fold(name));

export function whatsappPolicy(n, settings, mode, gaming) {
  if (!isWA(n)) return {};
  const group = n.isGroup || n.groupName || /.+ @ .+/.test(n.title);
  const priority = matches(settings.waPriority, n.sender || n.title);
  return {
    mute: !priority && !n.callKind && (matches(settings.waMuted, n.title) || matches(settings.waMuted,n.sender) || (group && settings.waGroups)),
    private: mode === 'meeting' && settings.waPrivate,
    compact: (gaming || mode === 'game') && settings.waCompact,
    priority
  };
}

export const normalizeWhatsApp = text => text.replace(/\b(?:whats?\s*app|whatss?aoo|[vw]atsap+)\b/i, 'WhatsApp');
export const isWhatsAppCommand = text => /\bwhatsapp\b/.test(fold(normalizeWhatsApp(text))) &&
  /\b(yaz|gonder|yolla|hatirlat|kaydet|send|write|remind|save|taslak|hazirla)\b/.test(fold(text));

export function whatsappQuery(q, history, settings, tr, mode) {
  const query = fold(normalizeWhatsApp(q));
  if (!/\bwhatsapp\b/.test(query) || /\b(gonder|send|hatirlat|remind)\b/.test(query)) return;
  const action = /\b(ozetle|ozet|summari[sz]e|summary)\b/.test(query) ? 'summary'
    : /\b(yanit|cevap|reply|draft)\b/.test(query) ? 'draft'
    : /\b(oku|goster|read|show)\b/.test(query) ? 'read' : null;
  if (!action) return;
  const words = query.replace(/['’](in|un|nin|nun|dan|den|tan|ten|a|e|ya|ye|da|de|daki|deki|taki|teki|ki)\b/g,'').replace(/[^a-z0-9 ]/g,' ').split(/\s+/)
    .filter(w => w && !/^(bedo|whatsapp|son|gelen|mesaj[a-z]*|bildirim[a-z]*|oku|goster|ozetle|ozet|yanit|cevap|yaz|kibar|bir|hazirla|taslak|taslagi|lutfen|the|last|latest|recent|from|on|to|a|polite|reply|draft|read|show|summari[sz]e|summary|messages?|notifications?)$/.test(w)).join(' ');
  return notificationRequest({action,contact:words}, history, settings, tr, mode);
}

export function notificationRequest({action,contact}, history, settings, tr, mode, voice=false) {
  if (!['read','summary','draft'].includes(action) ||
      settings.notifShowText === 'Hide' || mode === 'meeting' || settings.doNotDisturb) {
    return {text: tr ? 'Gizlilik ayarları nedeniyle mesajları gösteremiyorum.' : 'Privacy settings prevent showing messages.'};
  }
  const words = fold(contact);
  const selected = history.filter(n => isWA(n) && n.body && !n.callKind &&
    (!words || fold(n.title) === words || fold(n.sender) === words));
  if (!selected.length) return {text: tr ? 'Eşleşen WhatsApp bildirimi yok. Kişinin tam adını deneyebilirsin.' : 'No matching WhatsApp notification. Try the full name.'};
  const latest = selected[0];
  if (voice) return {action, notifications: selected.slice(0, action === 'summary' ? 8 : 1).reverse()
    .map(n => ({title: String(n.title || '').slice(0,128), body:n.body.slice(0,1000)}))};
  if (action === 'read') return {text: [latest.title,latest.body].join('\n')};
  if (!settings.waAi) return {text: tr ? 'WhatsApp mesajları için Gemini ile özet ve yanıt hazırlama kapalı.' : 'Gemini summaries and replies are off for WhatsApp messages.'};
  return {action, messages: selected.slice(0, action === 'draft' ? 1 : 8).reverse().map(n => [n.title, n.body.slice(0,1000)])};
}
