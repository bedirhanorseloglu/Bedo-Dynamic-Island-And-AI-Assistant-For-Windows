/**
 * Pure domain logic and view-model helpers for the Bedo Chat History Studio.
 * Zero DOM/Electron dependencies so every helper can be unit-tested in Node.
 */

export const CHAT_FILTER_OPTIONS = ['all', 'text', 'voice', 'vision'];

export function getFilterLabel(filterId, langCode = 'tr') {
  const isTr = langCode === 'tr';
  switch (filterId) {
    case 'text':
      return isTr ? 'Metin' : 'Text';
    case 'voice':
      return isTr ? 'Sesli' : 'Voice';
    case 'vision':
      return isTr ? 'Ekran' : 'Screen';
    case 'all':
    default:
      return isTr ? 'Tümü' : 'All';
  }
}

/**
 * Groups flat chat history entries into ordered sessions (newest first).
 */
export function groupChatSessions(entries = [], langCode = 'tr') {
  const isTr = langCode === 'tr';
  const sessionMap = new Map();

  const chronoAll = (Array.isArray(entries) ? entries : [])
    .filter((item) => item && (item.userText || item.assistantText))
    .sort((a, b) => (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0));

  for (const entry of chronoAll) {
    const sid = entry.sessionId || 'sess_default';
    const ts = Number(entry.timestamp) || 0;
    const source = entry.source || 'text';

    if (!sessionMap.has(sid)) {
      sessionMap.set(sid, {
        id: sid,
        title: '',
        preview: '',
        items: [],
        sources: new Set(),
        lastTs: ts,
        firstTs: ts,
      });
    }

    const sess = sessionMap.get(sid);
    sess.items.push(entry);
    sess.sources.add(source);
    if (ts > sess.lastTs) sess.lastTs = ts;
    if (!sess.firstTs || (ts > 0 && ts < sess.firstTs)) sess.firstTs = ts;
    if (!sess.title && entry.userText) {
      sess.title = String(entry.userText).trim();
    }
    const latestSnippet = String(entry.assistantText || entry.userText || '')
      .replace(/[#*`>_~[\]]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (latestSnippet) {
      sess.preview = latestSnippet;
    }
  }

  return Array.from(sessionMap.values())
    .map((s) => ({
      id: s.id,
      title: s.title || (isTr ? 'Yeni sohbet' : 'New chat'),
      preview: s.preview,
      items: s.items,
      messageCount: s.items.length,
      sources: Array.from(s.sources),
      lastTs: s.lastTs,
      firstTs: s.firstTs,
    }))
    .sort((a, b) => b.lastTs - a.lastTs);
}

/**
 * Filters grouped sessions by source and search query.
 */
function searchKey(value) {
  return String(value ?? '').toLowerCase().replace(/i\u0307|ı/g, 'i');
}

function matchesExchange(item, query, filter) {
  if (filter !== 'all' && (item.source || 'text') !== filter) return false;
  return !query || searchKey(item.userText).includes(query) || searchKey(item.assistantText).includes(query);
}

export function filterChatSessions(sessions = [], { query = '', filter = 'all' } = {}) {
  const key = searchKey(query).trim();
  return sessions.filter(session => session.items.some(item => matchesExchange(item, key, filter)));
}

/**
 * Filters messages within an active session.
 */
export function filterSessionMessages(session, { query = '', filter = 'all' } = {}) {
  if (!session || !Array.isArray(session.items)) return [];
  const key = searchKey(query).trim();
  return session.items.filter(item => matchesExchange(item, key, filter));
}

/**
 * Buckets sessions into Apple-style temporal groups: Today, Yesterday, Previous 7 Days, Older.
 */
export function bucketSessionsByDate(sessions = [], langCode = 'tr', nowTs = Date.now()) {
  const isTr = langCode === 'tr';
  const now = new Date(nowTs);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86_400_000;
  const startOfWeek = startOfToday - 7 * 86_400_000;

  const definitions = [
    { id: 'today', label: isTr ? 'Bugün' : 'Today', sessions: [] },
    { id: 'yesterday', label: isTr ? 'Dün' : 'Yesterday', sessions: [] },
    { id: 'week', label: isTr ? 'Son 7 Gün' : 'Previous 7 Days', sessions: [] },
    { id: 'older', label: isTr ? 'Daha Eski' : 'Older', sessions: [] },
  ];

  for (const sess of sessions) {
    const ts = Number(sess.lastTs) || 0;
    if (ts >= startOfToday) {
      definitions[0].sessions.push(sess);
    } else if (ts >= startOfYesterday) {
      definitions[1].sessions.push(sess);
    } else if (ts >= startOfWeek) {
      definitions[2].sessions.push(sess);
    } else {
      definitions[3].sessions.push(sess);
    }
  }

  return definitions.filter((bucket) => bucket.sessions.length > 0);
}

/**
 * Formats a session timestamp compactly like macOS Messages / Notes.
 */
export function formatRelativeSessionTime(ts, locale = 'tr-TR', nowTs = Date.now()) {
  const numTs = Number(ts);
  if (!numTs || Number.isNaN(numTs)) return '';
  try {
    const date = new Date(numTs);
    const now = new Date(nowTs);
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 86_400_000;
    const startOfWeek = startOfToday - 6 * 86_400_000;
    const isTr = String(locale || '').toLowerCase().startsWith('tr');

    if (numTs >= startOfToday) {
      return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    }
    if (numTs >= startOfYesterday) {
      return isTr ? 'Dün' : 'Yesterday';
    }
    if (numTs >= startOfWeek) {
      return date.toLocaleDateString(locale, { weekday: 'short' });
    }
    return date.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  } catch {
    return '';
  }
}

export function formatMessageTime(ts, locale = 'tr-TR') {
  const numTs = Number(ts);
  if (!numTs || Number.isNaN(numTs)) return '';
  try {
    return new Date(numTs).toLocaleTimeString(locale, {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

/**
 * Resolves available AI providers and the active provider label from settings.
 */
export function resolveAvailableProviders(settings = {}, preferredChoice = 'auto') {
  const available = [
    settings?.geminiApiKey?.trim() ? { id: 'Gemini', label: 'Gemini' } : null,
    (settings?.codexApiKey || settings?.openaiApiKey)?.trim() ? { id: 'OpenAI', label: 'GPT' } : null,
    settings?.claudeApiKey?.trim() ? { id: 'Claude', label: 'Claude' } : null,
  ].filter(Boolean);

  const effectiveProvider =
    preferredChoice !== 'auto' && available.some((p) => p.id === preferredChoice)
      ? preferredChoice
      : available[0]?.id || 'Gemini';

  const effectiveLabel =
    available.find((p) => p.id === effectiveProvider)?.label || effectiveProvider;

  return {
    available,
    effectiveProvider,
    effectiveLabel,
  };
}

/**
 * Returns a calm, human-first Apple-style greeting.
 */
export function getWelcomeGreeting(userName = '', langCode = 'tr', hour = new Date().getHours()) {
  const isTr = langCode === 'tr';
  const cleanName = String(userName || '').trim();
  const firstName = cleanName ? cleanName.split(/\s+/)[0] : '';

  if (isTr) {
    if (firstName) {
      if (hour >= 5 && hour < 12) return `Günaydın ${firstName}`;
      if (hour >= 18 || hour < 5) return `İyi akşamlar ${firstName}`;
      return `Merhaba ${firstName}`;
    }
    return 'Bugün neyi halledelim?';
  }

  if (firstName) {
    if (hour >= 5 && hour < 12) return `Good morning, ${firstName}`;
    if (hour >= 18 || hour < 5) return `Good evening, ${firstName}`;
    return `Hello, ${firstName}`;
  }
  return 'What can we work on?';
}

/**
 * Concise, natural quick-start prompts for the welcome stage.
 */
export function getQuickPrompts(langCode = 'tr') {
  if (langCode === 'tr') {
    return [
      {
        id: 'summarize',
        label: 'Bugünü planla',
        prompt: 'Bugünkü işlerimi öncelik sırasına göre kısa ve net bir plana dökmeme yardım et.',
      },
      {
        id: 'draft',
        label: 'Metni sadeleştir',
        prompt: 'Birazdan paylaşacağım metni daha akıcı, sade ve doğal hale getir.',
      },
      {
        id: 'explain',
        label: 'Hızlı özet çıkar',
        prompt: 'Karmaşık bir konuyu birkaç net maddeyle özetlemeni isteyeceğim.',
      },
    ];
  }
  return [
    {
      id: 'summarize',
      label: 'Plan my day',
      prompt: 'Help me organize my tasks for today into a clear, prioritized plan.',
    },
    {
      id: 'draft',
      label: 'Refine writing',
      prompt: 'Help me make the text I share next clearer, calmer, and more concise.',
    },
    {
      id: 'explain',
      label: 'Quick summary',
      prompt: 'I will share a topic and need a crisp summary in a few clear points.',
    },
  ];
}
