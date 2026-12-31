// Persisted Settings values, shared by the panel and the clock.
const FORMAT_24 = '24-hour · 18:30';
const FORMAT_12 = '12-hour · 6:30 PM';

export function uses24HourClock(format, preference = true) {
  if (format === FORMAT_24) return true;
  if (format === FORMAT_12) return false;
  return preference;
}

export function clockFormatPatch(format, next24Hour) {
  if (format !== FORMAT_24 && format !== FORMAT_12) return null;
  const clockFormat = next24Hour ? FORMAT_24 : FORMAT_12;
  return format === clockFormat ? null : { clockFormat };
}

export function formatIslandClock(d, clockFormat, clock24Hour = true) {
  const hour = d.getHours();
  const use24Hour = uses24HourClock(clockFormat, clock24Hour);
  const displayHour = use24Hour ? hour : hour % 12 || 12;
  const time = `${String(displayHour).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return { time, suffix: use24Hour ? '' : hour < 12 ? 'AM' : 'PM' };
}
