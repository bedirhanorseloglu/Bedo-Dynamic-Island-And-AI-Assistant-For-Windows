export function restingSlot(value) {
  return ['Time', 'Battery', 'Date', 'Unread'].includes(value) ? value : 'Nothing';
}

export function shortSlotDate(date, locale) {
  return date.toLocaleDateString(locale, { day: 'numeric', month: 'short' }).replace(/\.$/, '');
}

export function unreadSlotCount(count) {
  return count > 99 ? '99+' : String(count);
}
