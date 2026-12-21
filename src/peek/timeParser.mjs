const FIXED_TIMEZONES = {
  EST: { offsetMinutes: -300, label: 'EST (UTC-5)' },
  EDT: { offsetMinutes: -240, label: 'EDT (UTC-4)' },
  PST: { offsetMinutes: -480, label: 'PST (UTC-8)' },
  PDT: { offsetMinutes: -420, label: 'PDT (UTC-7)' },
  CST: { offsetMinutes: -360, label: 'CST (UTC-6)' },
  CDT: { offsetMinutes: -300, label: 'CDT (UTC-5)' },
  MST: { offsetMinutes: -420, label: 'MST (UTC-7)' },
  MDT: { offsetMinutes: -360, label: 'MDT (UTC-6)' },
  UTC: { offsetMinutes: 0, label: 'UTC' },
  GMT: { offsetMinutes: 0, label: 'GMT' },
  TRT: { offsetMinutes: 180, label: 'TRT (UTC+3)' },
  JST: { offsetMinutes: 540, label: 'JST (UTC+9)' },
  KST: { offsetMinutes: 540, label: 'KST (UTC+9)' },
  IST: { offsetMinutes: 330, label: 'IST (UTC+5:30)' },
  CET: { offsetMinutes: 60, label: 'CET (UTC+1)' },
  CEST: { offsetMinutes: 120, label: 'CEST (UTC+2)' },
  EET: { offsetMinutes: 120, label: 'EET (UTC+2)' },
  EEST: { offsetMinutes: 180, label: 'EEST (UTC+3)' },
  BST: { offsetMinutes: 60, label: 'BST (UTC+1)' },
  AEST: { offsetMinutes: 600, label: 'AEST (UTC+10)' },
  AEDT: { offsetMinutes: 660, label: 'AEDT (UTC+11)' },
};

const REGIONAL_IANA_ZONES = {
  ET: { iana: 'America/New_York', label: 'ET' },
  PT: { iana: 'America/Los_Angeles', label: 'PT' },
  CT: { iana: 'America/Chicago', label: 'CT' },
  MT: { iana: 'America/Denver', label: 'MT' },
};

function parseTimezoneToken(rawToken) {
  if (!rawToken) return null;
  const upper = rawToken.trim().toUpperCase().replace(/\s+/g, '');

  const offsetMatch = upper.match(/^(UTC|GMT)([+-])(\d{1,2})(?::?(\d{2}))?$/);
  if (offsetMatch) {
    const sign = offsetMatch[2] === '-' ? -1 : 1;
    const hours = Number(offsetMatch[3]);
    const mins = offsetMatch[4] ? Number(offsetMatch[4]) : 0;
    if (hours > 14 || mins > 59 || (hours === 14 && mins > 0)) return null;
    const offsetMinutes = sign * (hours * 60 + mins);
    return {
      type: 'fixed',
      code: upper,
      offsetMinutes,
      label: upper,
    };
  }

  if (Object.prototype.hasOwnProperty.call(FIXED_TIMEZONES, upper)) {
    const info = FIXED_TIMEZONES[upper];
    return {
      type: 'fixed',
      code: upper,
      offsetMinutes: info.offsetMinutes,
      label: upper,
    };
  }

  if (Object.prototype.hasOwnProperty.call(REGIONAL_IANA_ZONES, upper)) {
    const info = REGIONAL_IANA_ZONES[upper];
    return {
      type: 'iana',
      code: upper,
      iana: info.iana,
      label: upper,
    };
  }

  return null;
}

function getZonedParts(date, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(date);
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
    second: map.second,
  };
}

function getFixedOffsetParts(date, offsetMinutes) {
  const shifted = new Date(date.getTime() + offsetMinutes * 60000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
  };
}

function resolveZonedWallClockToUtcMs(year, month, day, hour, minute, timeZone) {
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const p1 = getZonedParts(new Date(guess), timeZone);
  const actual1 = Date.UTC(p1.year, p1.month - 1, p1.day, p1.hour, p1.minute, 0);
  const t1 = guess + (guess - actual1);

  const p2 = getZonedParts(new Date(t1), timeZone);
  const actual2 = Date.UTC(p2.year, p2.month - 1, p2.day, p2.hour, p2.minute, 0);
  return t1 + (guess - actual2);
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatOffsetLabel(offsetMinutes) {
  if (offsetMinutes === 0) return 'UTC';
  const sign = offsetMinutes > 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `UTC${sign}${h}` : `UTC${sign}${h}:${pad2(m)}`;
}

function getZoneDisplayName(date, timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'short',
    }).formatToParts(date);
    const tzPart = parts.find((p) => p.type === 'timeZoneName');
    return tzPart ? tzPart.value : timeZone;
  } catch {
    return timeZone;
  }
}

function parseTimeExpression(trimmed, options = {}) {
  // Reject bare times without timezone; require a recognized timezone token
  const timeMatch = trimmed.match(
    /^(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\s*,?\s*(?:@|in\s+)?([a-zA-Z]{2,5}(?:\s*[+-]\s*\d{1,2}(?::?\d{2})?)?)(?:\s+(?:to|in|->|kaç|kac)\s+([a-zA-Z]{2,5}(?:\s*[+-]\s*\d{1,2}(?::?\d{2})?)?))?$/i,
  );
  if (!timeMatch) return null;

  const rawHour = Number(timeMatch[1]);
  const hasMinutes = timeMatch[2] !== undefined;
  const rawMinute = hasMinutes ? Number(timeMatch[2]) : 0;
  const meridiemRaw = timeMatch[3] ? timeMatch[3].replace(/\./g, '').toUpperCase() : null;
  const sourceTz = parseTimezoneToken(timeMatch[4]);
  const explicitTargetTz = timeMatch[5] ? parseTimezoneToken(timeMatch[5]) : null;

  if (!sourceTz) return null;
  if (timeMatch[5] && !explicitTargetTz) return null;

  // Without AM/PM, require explicit HH:MM (prevents "3 EST" or "10 UTC" ambiguity)
  if (!meridiemRaw && !hasMinutes) return null;
  if (!Number.isInteger(rawHour) || !Number.isInteger(rawMinute)) return null;
  if (rawMinute < 0 || rawMinute > 59) return null;

  let hour24 = rawHour;
  if (meridiemRaw) {
    if (rawHour < 1 || rawHour > 12) return null;
    if (meridiemRaw === 'AM') {
      hour24 = rawHour === 12 ? 0 : rawHour;
    } else {
      hour24 = rawHour === 12 ? 12 : rawHour + 12;
    }
  } else if (rawHour < 0 || rawHour > 23) {
    return null;
  }

  const now = options.now instanceof Date
    ? options.now
    : new Date(options.now ?? Date.now());
  if (Number.isNaN(now.getTime())) return null;

  let sourceNowParts;
  let targetUtcMs;

  if (sourceTz.type === 'fixed') {
    sourceNowParts = getFixedOffsetParts(now, sourceTz.offsetMinutes);
    targetUtcMs =
      Date.UTC(
        sourceNowParts.year,
        sourceNowParts.month - 1,
        sourceNowParts.day,
        hour24,
        rawMinute,
        0,
      ) -
      sourceTz.offsetMinutes * 60000;
  } else {
    sourceNowParts = getZonedParts(now, sourceTz.iana);
    targetUtcMs = resolveZonedWallClockToUtcMs(
      sourceNowParts.year,
      sourceNowParts.month,
      sourceNowParts.day,
      hour24,
      rawMinute,
      sourceTz.iana,
    );
  }

  const targetDate = new Date(targetUtcMs);
  const localTimeZone =
    options.localTimeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  let localNowParts;
  let targetLocalParts;
  let targetTzLabel;

  if (explicitTargetTz) {
    if (explicitTargetTz.type === 'fixed') {
      localNowParts = getFixedOffsetParts(now, explicitTargetTz.offsetMinutes);
      targetLocalParts = getFixedOffsetParts(targetDate, explicitTargetTz.offsetMinutes);
      targetTzLabel = explicitTargetTz.label;
    } else {
      localNowParts = getZonedParts(now, explicitTargetTz.iana);
      targetLocalParts = getZonedParts(targetDate, explicitTargetTz.iana);
      targetTzLabel = getZoneDisplayName(targetDate, explicitTargetTz.iana);
    }
  } else {
    try {
      localNowParts = getZonedParts(now, localTimeZone);
      targetLocalParts = getZonedParts(targetDate, localTimeZone);
      targetTzLabel = getZoneDisplayName(targetDate, localTimeZone);
    } catch {
      localNowParts = getFixedOffsetParts(now, 0);
      targetLocalParts = getFixedOffsetParts(targetDate, 0);
      targetTzLabel = 'UTC';
    }
  }

  const dayDelta = Math.round(
    (Date.UTC(targetLocalParts.year, targetLocalParts.month - 1, targetLocalParts.day) -
      Date.UTC(localNowParts.year, localNowParts.month - 1, localNowParts.day)) /
      86400000,
  );

  const formattedLocalTime = `${pad2(targetLocalParts.hour)}:${pad2(targetLocalParts.minute)}`;
  const formattedSourceTime = `${pad2(hour24)}:${pad2(rawMinute)}`;
  const lang = options.lang === 'en' ? 'en' : 'tr';

  let dayBadge;
  if (dayDelta > 0) {
    dayBadge = lang === 'en' ? `+${dayDelta}d` : `+${dayDelta} gün`;
  } else if (dayDelta < 0) {
    dayBadge = lang === 'en' ? `${dayDelta}d` : `${dayDelta} gün`;
  }

  const sourceTzDescriptor =
    sourceTz.type === 'fixed'
      ? `${sourceTz.label} (${formatOffsetLabel(sourceTz.offsetMinutes)})`
      : `${sourceTz.label} (${getZoneDisplayName(targetDate, sourceTz.iana)})`;

  return {
    id: `peek_time_${formattedLocalTime}_${dayDelta}_${sourceTz.code}`,
    kind: 'time',
    sourceText: trimmed,
    title: formattedLocalTime,
    subtitle: `${formattedSourceTime} ${sourceTz.label} → ${targetTzLabel}`,
    badge: dayBadge || targetTzLabel,
    actions: [
      {
        id: 'copy',
        labelTr: 'Saati Kopyala',
        labelEn: 'Copy Time',
        value: formattedLocalTime,
      },
    ],
    meta: {
      sourceTime: formattedSourceTime,
      sourceTz: sourceTz.code,
      sourceTzDescriptor,
      localTime: formattedLocalTime,
      localTimeZone: explicitTargetTz ? explicitTargetTz.code : localTimeZone,
      targetTzLabel,
      dayDelta,
      utcIso: targetDate.toISOString(),
    },
  };
}

const DURATION_UNIT_SECONDS = {
  s: 1,
  sn: 1,
  sec: 1,
  secs: 1,
  second: 1,
  seconds: 1,
  saniye: 1,
  m: 60,
  min: 60,
  mins: 60,
  minute: 60,
  minutes: 60,
  dk: 60,
  dakika: 60,
  h: 3600,
  hr: 3600,
  hrs: 3600,
  hour: 3600,
  hours: 3600,
  sa: 3600,
  saat: 3600,
};

const DURATION_MIN_SECONDS = 5;
const DURATION_MAX_SECONDS = 8 * 3600;

function formatDurationLabel(totalSeconds, lang) {
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const parts = [];
  if (hours > 0) parts.push(lang === 'en' ? `${hours}h` : `${hours} sa`);
  if (mins > 0) parts.push(lang === 'en' ? `${mins}m` : `${mins} dk`);
  if (secs > 0) parts.push(lang === 'en' ? `${secs}s` : `${secs} sn`);
  return parts.join(' ');
}

function formatTimerClock(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${pad2(mins)}:${pad2(secs)}`;
}

function parseDurationExpression(trimmed, options = {}) {
  // Match 1 to 3 duration segments covering the entire string
  const segmentRegex = /(\d+(?:[.,]\d+)?)\s*(saat|sa|hours|hour|hrs|hr|h|dakika|dk|minutes|minute|mins|min|m|saniye|saniye|sn|seconds|second|secs|sec|s)\b/gi;

  let totalSeconds = 0;
  let lastIndex = 0;
  let segmentCount = 0;
  let match;

  while ((match = segmentRegex.exec(trimmed)) !== null) {
    const gap = trimmed.slice(lastIndex, match.index);
    if (!/^[\s,]*$/.test(gap)) {
      return null;
    }

    const rawNum = match[1].replace(',', '.');
    const value = Number(rawNum);
    const unitRaw = match[2];
    const unitLower = unitRaw.toLowerCase();

    // Reject ambiguous spaced single-letter "m" (e.g. "10 m") to avoid meter confusion,
    // while allowing "25m" or "1h 30m" or "25 min" or "10 dk".
    if (unitLower === 'm') {
      const fullSegment = match[0];
      if (/^\d+(?:[.,]\d+)?\s+m$/i.test(fullSegment)) {
        return null;
      }
    }

    if (!Number.isFinite(value) || value <= 0) {
      return null;
    }

    const multiplier = DURATION_UNIT_SECONDS[unitLower];
    if (!multiplier) return null;

    totalSeconds += value * multiplier;
    segmentCount += 1;
    lastIndex = segmentRegex.lastIndex;
  }

  if (segmentCount === 0 || lastIndex !== trimmed.length) {
    return null;
  }

  const roundedSeconds = Math.round(totalSeconds);
  if (roundedSeconds < DURATION_MIN_SECONDS || roundedSeconds > DURATION_MAX_SECONDS) {
    return null;
  }

  const lang = options.lang === 'en' ? 'en' : 'tr';
  const title = formatDurationLabel(roundedSeconds, lang);
  const clockText = formatTimerClock(roundedSeconds);

  return {
    id: `peek_duration_${roundedSeconds}`,
    kind: 'duration',
    sourceText: trimmed,
    title,
    subtitle: lang === 'en' ? `Focus timer · ${clockText}` : `Odak sayacı · ${clockText}`,
    badge: clockText,
    actions: [
      {
        id: 'start-focus',
        labelTr: 'Odak Başlat',
        labelEn: 'Start Focus',
        durationSeconds: roundedSeconds,
      },
    ],
    meta: {
      durationSeconds: roundedSeconds,
      minutes: Number((roundedSeconds / 60).toFixed(2)),
      clockText,
    },
  };
}

export function parseTimeOrDurationPeek(text, options = {}) {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 80) return null;

  const durationResult = parseDurationExpression(trimmed, options);
  if (durationResult) return durationResult;

  return parseTimeExpression(trimmed, options);
}
