export function getWeekStrip(now, langCode) {
  const date = new Date(now);
  date.setHours(12, 0, 0, 0);
  const offset = (date.getDay() + (langCode === 'tr' ? 6 : 0)) % 7;
  date.setDate(date.getDate() - offset);
  return Array.from({ length: 7 }, (_, index) => {
    const day = date.getDate();
    date.setDate(day + 1);
    return { day, today: index === offset };
  });
}
