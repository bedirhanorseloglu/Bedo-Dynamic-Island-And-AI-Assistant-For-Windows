import React from 'react';

export default function WhatsAppSettings({settings, updateSetting, tr, only}) {
  const toggle = (key, title, hint) => (!only || only === key) && (
    <div className="settings-row">
      <div className="row-text-col"><strong id={key}>{title}</strong>{hint && <span>{hint}</span>}</div>
      <button type="button" role="switch" aria-labelledby={key} aria-checked={!!settings[key]}
        className={`settings-switch ${settings[key] ? 'on' : ''}`}
        onClick={() => updateSetting({[key]: !settings[key]})}><i /></button>
    </div>
  );
  return <section className="settings-card">
    {toggle('waAi', tr ? 'Gemini ile özet ve taslak' : 'Gemini summaries and drafts', tr ? '“WhatsApp mesajlarını özetle” veya “Son WhatsApp mesajına cevap hazırla” yaz. İstediğinde en fazla 8 bildirim başlığı ve içeriği Gemini’ye gönderilir.' : 'Ask to summarize WhatsApp messages or draft a reply. Up to 8 notification titles and messages go to Gemini on request.')}
    {toggle('waGroups', tr ? 'Tanınan grupları sessize al' : 'Mute detected groups')}
    {toggle('waPrivate', tr ? 'Toplantı modunda kimliği ve mesajı gizle' : 'Hide names and messages in Meeting mode')}
    {toggle('waCompact', tr ? 'Oyun modunda yalnızca adı göster' : 'Show names only in Game mode')}
    {['waPriority','waMuted'].map((key,i) => (!only || only === key) && <label className="settings-row" key={key}>
      <div className="row-text-col"><strong>{(tr ? ['Öncelikli kişiler','Sessiz kişiler ve gruplar'] : ['Priority contacts','Muted contacts and groups'])[i]}</strong>
      <span>{tr ? 'Bildirimdeki tam adları virgülle ayır.' : 'Separate exact notification names with commas.'}</span></div>
      <input className="settings-input" value={settings[key] || ''} onChange={e => updateSetting({[key]: e.target.value})} />
    </label>)}
  </section>;
}

