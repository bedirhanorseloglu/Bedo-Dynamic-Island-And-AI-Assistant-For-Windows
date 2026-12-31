import { at, dayKey } from '../../electron/agenda-schedule.mjs';

export function moveMonth(key, delta) {
  const date = at(key, '12:00');
  const day = date.getDate();
  date.setMonth(date.getMonth() + delta, 1);
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  date.setDate(Math.min(day, end.getDate()));
  return dayKey(date);
}

export function monthCells(key) {
  const date = at(key, '12:00');
  date.setDate(1);
  const offset = (date.getDay() + 6) % 7;
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  const length = Math.ceil((offset + end.getDate()) / 7) * 7;
  return Array.from({length}, (_, i) => {
    const cell = new Date(date);
    cell.setDate(1 - offset + i);
    return cell;
  });
}
