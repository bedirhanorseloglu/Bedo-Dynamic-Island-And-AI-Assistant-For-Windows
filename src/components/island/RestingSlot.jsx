import React from 'react';
import PowerCell from '../hud/PowerCell';
import { normalizeLevel } from '../../hud/levelPresentation.mjs';
import './resting-battery.css';
import { Bell } from 'lucide-react';
import { shortSlotDate, unreadSlotCount } from '../../island/restingSlots.mjs';

export default function RestingSlot({
  slotKey, clock, batteryPercent, batteryCharging, batteryChargingSubtext, date, locale, unreadCount = 0,
}) {
  if (!slotKey || slotKey === 'Nothing') return null;
  if (slotKey === 'Time') {
    const { time, suffix } = clock;
    return (
      <span className="idle-slot-badge is-time">
        {time}{suffix ? ` ${suffix}` : ''}
      </span>
    );
  }
  if (slotKey === 'Battery') {
    const percent = normalizeLevel(batteryPercent);
    const percentage = new Intl.NumberFormat(locale, { style: 'percent' }).format(percent / 100);
    const state = batteryCharging ? 'is-charging' : percent <= 20 ? 'is-low' : '';
    const tr = locale.startsWith('tr');
    const detail = batteryCharging && (batteryChargingSubtext || (tr ? 'Şarjda' : 'Charging'));
    const label = [tr ? 'Pil' : 'Battery', percentage, detail].filter(Boolean).join(' ');
    return (
      <span className={`idle-slot-badge is-battery ${state}`} title={label} role="img" aria-label={label}>
        <PowerCell percent={percent} percentage={percentage} showBolt={batteryCharging && percent < 100}/>
      </span>
    );
  }
  if (slotKey === 'Date') {
    return <span className="idle-slot-badge is-date">{shortSlotDate(date, locale)}</span>;
  }
  if (slotKey === 'Unread') {
    const label = locale.startsWith('tr') ? `${unreadCount} okunmamış bildirim` : `${unreadCount} unread notifications`;
    return (
      <span className="idle-slot-badge is-unread" role="img" aria-label={label} title={label}>
        <Bell size={11} strokeWidth={2.2} aria-hidden="true"/>
        {unreadSlotCount(unreadCount)}
      </span>
    );
  }
  return null;
}
