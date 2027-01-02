export const TR_MONTH_NAMES = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

export const EN_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function normalizeCalendarLanguage(lang) {
  const s = String(lang || '').trim().toLowerCase();
  if (s === 'tr' || s === 'tr-tr' || s === 'türkçe' || s === 'turkce' || s === 'turkish') {
    return 'tr';
  }
  return 'en';
}

export function parseCalendarDateParts(dateInput, now = new Date()) {
  if (dateInput instanceof Date) {
    if (Number.isNaN(dateInput.getTime())) return null;
    return {
      day: dateInput.getDate(),
      month: dateInput.getMonth() + 1,
      year: dateInput.getFullYear(),
    };
  }

  const raw = String(dateInput ?? '').trim();
  if (!raw || raw === 'Bugün' || raw === 'Today') {
    const ref = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
    return {
      day: ref.getDate(),
      month: ref.getMonth() + 1,
      year: ref.getFullYear(),
    };
  }

  const isoMatch = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
  if (!isoMatch) return null;

  const year = Number(isoMatch[1]);
  const month = Number(isoMatch[2]);
  const day = Number(isoMatch[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const check = new Date(year, month - 1, day, 12, 0, 0);
  if (
    Number.isNaN(check.getTime()) ||
    check.getFullYear() !== year ||
    check.getMonth() !== month - 1 ||
    check.getDate() !== day
  ) {
    return null;
  }

  return { day, month, year };
}

/**
 * Formats a calendar date into "Gün Ay adı Yıl" (e.g. "24 Aralık 2026" / "24 December 2026").
 */
export function formatCalendarDate(dateInput, { lang = 'tr', now = new Date() } = {}) {
  const parts = parseCalendarDateParts(dateInput, now);
  if (!parts) return String(dateInput ?? '').trim();

  const months = normalizeCalendarLanguage(lang) === 'tr' ? TR_MONTH_NAMES : EN_MONTH_NAMES;
  const monthName = months[parts.month - 1];
  if (!monthName) return String(dateInput ?? '').trim();

  return `${parts.day} ${monthName} ${parts.year}`;
}

export function isAgendaAddedNotification(banner) {
  return banner?.appId === 'twocode.calendar' && /^notif_agenda_.+/.test(banner.id);
}

export function isCalendarNotification(banner) {
  if (!banner || typeof banner !== 'object') return false;
  const appId = String(banner.appId || '').trim().toLowerCase();
  if (appId === 'twocode.calendar') return true;
  const app = String(banner.app || '').trim().toLowerCase();
  return app === 'takvim' || app === 'calendar' || app === 'ajanda';
}

export function isInternalVirtualAppId(appId) {
  const clean = String(appId || '').trim().toLowerCase();
  if (!clean) return false;
  return (
    clean.startsWith('twocode.') ||
    clean.startsWith('twocode-agent-') ||
    clean.startsWith('com.bedo.') ||
    clean === 'com.google.gmail'
  );
}

/**
 * Upgrades raw ISO YYYY-MM-DD dates inside calendar notification text to "Gün Ay adı Yıl".
 */
export function formatCalendarNotificationText(text, { lang = 'tr' } = {}) {
  const raw = String(text ?? '');
  if (!raw) return '';
  return raw.replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (isoDate) => {
    const parts = parseCalendarDateParts(isoDate);
    if (!parts) return isoDate;
    return formatCalendarDate(isoDate, { lang });
  });
}

export function buildAgendaAddedNotification(event, { lang = 'tr', now = new Date() } = {}) {
  const isTr = normalizeCalendarLanguage(lang) === 'tr';
  const title = String(event?.title || '').trim();
  const formattedDate = formatCalendarDate(event?.date, { lang, now });
  const time = String(event?.time || '').trim();
  const whenLabel = time ? `${formattedDate} · ${time}` : formattedDate;

  return {
    id: `notif_agenda_${event?.id || Date.now()}`,
    app: isTr ? 'Takvim' : 'Calendar',
    appId: 'twocode.calendar',
    logo: '',
    title: isTr ? `Takvime eklendi: ${title}` : `Added to calendar: ${title}`,
    body: isTr ? `Etkinlik planlandı (${whenLabel})` : `Event scheduled (${whenLabel})`,
  };
}
