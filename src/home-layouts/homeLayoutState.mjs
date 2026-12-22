export const HOME_LAYOUTS = [
  { id: 'clock', name: 'Clock' },
  { id: 'grid', name: 'Grid' },
  { id: 'dial', name: 'Dial' },
  { id: 'minimal', name: 'Minimal' },
];

export const HOME_LAYOUT_STORAGE_KEY = 'twocode-home-layout-id';

export function wrapHomeLayoutIndex(index, length = HOME_LAYOUTS.length) {
  if (!Number.isFinite(length) || length <= 0) return 0;
  const n = Number.isFinite(index) ? Math.trunc(index) : 0;
  return ((n % length) + length) % length;
}

export function getNeighborLayoutIndices(activeIndex, length = HOME_LAYOUTS.length) {
  const active = wrapHomeLayoutIndex(activeIndex, length);
  return {
    prev: wrapHomeLayoutIndex(active - 1, length),
    active,
    next: wrapHomeLayoutIndex(active + 1, length),
  };
}

export function layoutIndexFromId(id) {
  if (!id || typeof id !== 'string') return 0;
  const idx = HOME_LAYOUTS.findIndex((layout) => layout.id === id);
  return idx >= 0 ? idx : 0;
}

export function readSavedHomeLayoutIndex(storage = globalThis?.localStorage) {
  try {
    const saved = storage?.getItem?.(HOME_LAYOUT_STORAGE_KEY);
    return layoutIndexFromId(saved);
  } catch {
    return 0;
  }
}

export function saveHomeLayoutIndex(index, storage = globalThis?.localStorage) {
  try {
    const safeIndex = wrapHomeLayoutIndex(index);
    const id = HOME_LAYOUTS[safeIndex]?.id || 'clock';
    storage?.setItem?.(HOME_LAYOUT_STORAGE_KEY, id);
    return id;
  } catch {
    return HOME_LAYOUTS[wrapHomeLayoutIndex(index)]?.id || 'clock';
  }
}

export function formatClockTimer(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getAnalogHandAngles(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput || Date.now());
  const seconds = date.getSeconds();
  const minutes = date.getMinutes() + seconds / 60;
  const hours = (date.getHours() % 12) + minutes / 60;
  return {
    hourDeg: hours * 30,
    minuteDeg: minutes * 6,
    secondDeg: seconds * 6,
  };
}

export function getDayProgressRatio(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput || Date.now());
  const elapsedSeconds = date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds();
  return Math.max(0, Math.min(1, elapsedSeconds / 86400));
}

function toIsoDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function extractFirstLine(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean) || '';
}

/**
 * Smart 4th Bento widget: picks the next incomplete agenda event (today or upcoming),
 * otherwise falls back to the most recent non-empty note, otherwise empty agenda prompt.
 */
export function resolveSmartGridCard({ agendaItems = [], notesList = [], now = new Date() } = {}) {
  const todayKey = toIsoDateKey(now);
  const incompleteEvents = (Array.isArray(agendaItems) ? agendaItems : [])
    .filter((item) => item && !item.completed && String(item.title || '').trim())
    .map((item) => {
      const rawDate = String(item.date || '').trim();
      const isTodayWord = rawDate === 'Bugün' || rawDate === 'Today' || rawDate === '';
      const dateKey = isTodayWord ? todayKey : rawDate;
      return {
        ...item,
        _dateKey: dateKey,
        _timeKey: String(item.time || '23:59'),
      };
    })
    .filter((item) => item._dateKey >= todayKey)
    .sort((a, b) => {
      const dateCmp = a._dateKey.localeCompare(b._dateKey);
      if (dateCmp !== 0) return dateCmp;
      return a._timeKey.localeCompare(b._timeKey);
    });

  if (incompleteEvents.length > 0) {
    const next = incompleteEvents[0];
    return {
      kind: 'agenda',
      title: String(next.title).trim(),
      subtitle: next.time ? String(next.time) : (next._dateKey === todayKey ? 'today' : next._dateKey),
      isToday: next._dateKey === todayKey,
      event: next,
    };
  }

  const notes = Array.isArray(notesList) ? notesList : [];
  for (let i = notes.length - 1; i >= 0; i -= 1) {
    const note = notes[i];
    const line = extractFirstLine(note?.text);
    if (line) {
      return {
        kind: 'note',
        title: line,
        color: note.color || '#38BDF8',
        noteId: note.id || null,
      };
    }
  }

  return {
    kind: 'agenda-empty',
    title: '',
    subtitle: '',
  };
}

/**
 * Smart Dial right ring: Active Focus -> Playing Media -> Ready Focus Launcher (actionable).
 */
export function resolveDialRingState({
  timerRunning = false,
  timerSeconds = 25 * 60,
  focusMinutes = 25,
  currentMedia = null,
} = {}) {
  const totalFocusSeconds = Math.max(60, (Number(focusMinutes) || 25) * 60);
  const clampedTimer = Math.max(0, Number(timerSeconds) || 0);
  const focusHasProgress = timerRunning || (clampedTimer > 0 && clampedTimer < totalFocusSeconds);

  if (focusHasProgress) {
    const remainingRatio = Math.max(0, Math.min(1, clampedTimer / totalFocusSeconds));
    return {
      mode: 'focus',
      progress: 1 - remainingRatio,
      valueText: formatClockTimer(clampedTimer),
      isActive: Boolean(timerRunning),
      isIdle: false,
      targetTab: 'timer',
    };
  }

  if (currentMedia?.hasSession && currentMedia?.isPlaying) {
    const duration = Math.max(0, Number(currentMedia.duration) || 0);
    const position = Math.max(0, Number(currentMedia.position) || 0);
    const progress = duration > 0 ? Math.max(0, Math.min(1, position / duration)) : 0.35;
    return {
      mode: 'media',
      progress,
      valueText: String(currentMedia.title || '').trim(),
      subText: String(currentMedia.artist || '').trim(),
      isActive: true,
      isIdle: false,
      targetTab: 'music',
    };
  }

  return {
    mode: 'focus',
    progress: 0,
    valueText: formatClockTimer(clampedTimer || totalFocusSeconds),
    isActive: false,
    isIdle: true,
    targetTab: 'timer',
  };
}

/**
 * Minimal layout optional single subtle status line: Focus -> Playing Media -> null.
 */
export function resolveMinimalStatusLine({
  timerRunning = false,
  timerSeconds = 25 * 60,
  currentMedia = null,
} = {}) {
  if (timerRunning) {
    return {
      kind: 'focus',
      primary: formatClockTimer(timerSeconds),
      targetTab: 'timer',
    };
  }

  if (currentMedia?.hasSession && currentMedia?.isPlaying && String(currentMedia.title || '').trim()) {
    const title = String(currentMedia.title).trim();
    const artist = String(currentMedia.artist || '').trim();
    return {
      kind: 'media',
      primary: artist ? `${title} — ${artist}` : title,
      targetTab: 'music',
    };
  }

  return null;
}

export function resolveBedoStatusLabel(bedoStatus = {}, settings = {}, lang = 'tr') {
  const isTr = lang === 'tr';
  const hasGem = Boolean(settings.geminiApiKey?.trim());
  const hasOai = Boolean((settings.codexApiKey || settings.openaiApiKey)?.trim());
  const hasCl = Boolean(settings.claudeApiKey?.trim());

  if (!hasGem && !hasOai && !hasCl && !bedoStatus.running) {
    return isTr ? 'API Gerekli' : 'API Needed';
  }
  if (!bedoStatus.running && hasGem) {
    return isTr ? 'Gemini · Metin' : 'Gemini · Text';
  }
  if (!bedoStatus.running && !hasGem) {
    if (hasOai) return isTr ? 'GPT · Metin' : 'GPT · Text';
    if (hasCl) return isTr ? 'Claude · Metin' : 'Claude · Text';
  }
  if (bedoStatus.paused) return isTr ? 'Uyku Modu' : 'Sleep Mode';
  if (!bedoStatus.running) return isTr ? 'Çevrimdışı' : 'Offline';
  if (bedoStatus.jarvisState === 'SPEAKING') return isTr ? 'Konuşuyor' : 'Speaking';
  if (bedoStatus.jarvisState === 'THINKING') return isTr ? 'Düşünüyor' : 'Thinking';
  return isTr ? 'Dinliyor' : 'Listening';
}
