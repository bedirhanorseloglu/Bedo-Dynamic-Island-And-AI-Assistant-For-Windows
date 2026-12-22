const TR_MONTH_NAMES = [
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

const EN_MONTH_NAMES = [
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

function normalizeCalendarLanguage(lang) {
  const s = String(lang || '').trim().toLowerCase();
  if (s === 'tr' || s === 'tr-tr' || s === 'türkçe' || s === 'turkce' || s === 'turkish') {
    return 'tr';
  }
  return 'en';
}

function parseCalendarDateParts(dateInput, now = new Date()) {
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

function formatCalendarDate(dateInput, { lang = 'tr', now = new Date() } = {}) {
  const parts = parseCalendarDateParts(dateInput, now);
  if (!parts) return String(dateInput ?? '').trim();

  const months = normalizeCalendarLanguage(lang) === 'tr' ? TR_MONTH_NAMES : EN_MONTH_NAMES;
  const monthName = months[parts.month - 1];
  if (!monthName) return String(dateInput ?? '').trim();

  return `${parts.day} ${monthName} ${parts.year}`;
}

function buildAgendaAddedNotification(event, { lang = 'tr', now = new Date() } = {}) {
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

module.exports = {
  TR_MONTH_NAMES,
  EN_MONTH_NAMES,
  normalizeCalendarLanguage,
  parseCalendarDateParts,
  formatCalendarDate,
  buildAgendaAddedNotification,
};
