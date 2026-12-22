import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HOME_LAYOUTS,
  HOME_LAYOUT_STORAGE_KEY,
  formatClockTimer,
  getAnalogHandAngles,
  getDayProgressRatio,
  getNeighborLayoutIndices,
  layoutIndexFromId,
  readSavedHomeLayoutIndex,
  resolveBedoStatusLabel,
  resolveDialRingState,
  resolveMinimalStatusLine,
  resolveSmartGridCard,
  saveHomeLayoutIndex,
  wrapHomeLayoutIndex,
} from '../src/home-layouts/homeLayoutState.mjs';

test('wrapHomeLayoutIndex and neighbor indices cycle cleanly across 4 layouts', () => {
  assert.equal(wrapHomeLayoutIndex(-1), 3);
  assert.equal(wrapHomeLayoutIndex(4), 0);
  assert.equal(wrapHomeLayoutIndex(5), 1);

  assert.deepEqual(getNeighborLayoutIndices(0), { prev: 3, active: 0, next: 1 });
  assert.deepEqual(getNeighborLayoutIndices(2), { prev: 1, active: 2, next: 3 });
  assert.deepEqual(getNeighborLayoutIndices(3), { prev: 2, active: 3, next: 0 });
  assert.equal(HOME_LAYOUTS.length, 4);
});

test('layout persistence reads and writes layout id safely', () => {
  const store = new Map();
  const mockStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  };

  assert.equal(readSavedHomeLayoutIndex(mockStorage), 0);
  assert.equal(saveHomeLayoutIndex(2, mockStorage), 'dial');
  assert.equal(store.get(HOME_LAYOUT_STORAGE_KEY), 'dial');
  assert.equal(readSavedHomeLayoutIndex(mockStorage), 2);
  assert.equal(layoutIndexFromId('minimal'), 3);
  assert.equal(layoutIndexFromId('unknown'), 0);
});

test('formatClockTimer formats seconds to MM:SS', () => {
  assert.equal(formatClockTimer(1500), '25:00');
  assert.equal(formatClockTimer(65), '01:05');
  assert.equal(formatClockTimer(-10), '00:00');
});

test('analog hand angles and day progress ratio are accurate', () => {
  const noon = new Date(2026, 11, 21, 12, 0, 0);
  assert.deepEqual(getAnalogHandAngles(noon), {
    hourDeg: 0,
    minuteDeg: 0,
    secondDeg: 0,
  });
  assert.equal(getDayProgressRatio(noon), 0.5);

  const quarterPastThree = new Date(2026, 11, 21, 15, 15, 30);
  const angles = getAnalogHandAngles(quarterPastThree);
  assert.equal(angles.secondDeg, 180);
  assert.equal(angles.minuteDeg, 93);
  assert.ok(angles.hourDeg > 97 && angles.hourDeg < 98);
});

test('resolveSmartGridCard prioritizes upcoming agenda, then latest note, then empty', () => {
  const now = new Date(2026, 11, 21, 10, 0, 0);

  const withAgenda = resolveSmartGridCard({
    now,
    agendaItems: [
      { id: '1', title: 'Done item', date: '2026-12-21', time: '09:00', completed: true },
      { id: '2', title: 'Past item', date: '2026-12-20', time: '14:00', completed: false },
      { id: '3', title: 'Design review', date: '2026-12-21', time: '15:30', completed: false },
    ],
    notesList: [{ id: 'n1', text: 'Buy coffee', color: '#fbbf24' }],
  });
  assert.equal(withAgenda.kind, 'agenda');
  assert.equal(withAgenda.title, 'Design review');
  assert.equal(withAgenda.isToday, true);

  const withNoteFallback = resolveSmartGridCard({
    now,
    agendaItems: [],
    notesList: [
      { id: 'n1', text: 'Old note', color: '#38bdf8' },
      { id: 'n2', text: '\nLatest idea\nSecond line', color: '#34d399' },
      { id: 'n3', text: '   ', color: '#fb7185' },
    ],
  });
  assert.equal(withNoteFallback.kind, 'note');
  assert.equal(withNoteFallback.title, 'Latest idea');
  assert.equal(withNoteFallback.color, '#34d399');

  const empty = resolveSmartGridCard({ now, agendaItems: [], notesList: [] });
  assert.equal(empty.kind, 'agenda-empty');
});

test('resolveDialRingState follows Focus -> Media -> Day priority', () => {
  const now = new Date(2026, 11, 21, 12, 0, 0);

  const focusRing = resolveDialRingState({
    timerRunning: true,
    timerSeconds: 15 * 60,
    focusMinutes: 30,
    currentMedia: { hasSession: true, isPlaying: true, title: 'Track', position: 30, duration: 120 },
    now,
  });
  assert.equal(focusRing.mode, 'focus');
  assert.equal(focusRing.progress, 0.5);
  assert.equal(focusRing.targetTab, 'timer');

  const mediaRing = resolveDialRingState({
    timerRunning: false,
    timerSeconds: 25 * 60,
    focusMinutes: 25,
    currentMedia: { hasSession: true, isPlaying: true, title: 'Midnight', artist: 'Artist', position: 45, duration: 180 },
    now,
  });
  assert.equal(mediaRing.mode, 'media');
  assert.equal(mediaRing.progress, 0.25);
  assert.equal(mediaRing.targetTab, 'music');

  const idleRing = resolveDialRingState({
    timerRunning: false,
    timerSeconds: 25 * 60,
    focusMinutes: 25,
    currentMedia: { hasSession: false, isPlaying: false },
    now,
  });
  assert.equal(idleRing.mode, 'focus');
  assert.equal(idleRing.isIdle, true);
  assert.equal(idleRing.valueText, '25:00');
});

test('resolveMinimalStatusLine returns focus, media, or null', () => {
  assert.equal(resolveMinimalStatusLine({ timerRunning: false, currentMedia: { hasSession: false } }), null);

  assert.deepEqual(
    resolveMinimalStatusLine({ timerRunning: true, timerSeconds: 90 }),
    { kind: 'focus', primary: '01:30', targetTab: 'timer' }
  );

  assert.deepEqual(
    resolveMinimalStatusLine({
      timerRunning: false,
      currentMedia: { hasSession: true, isPlaying: true, title: 'Song', artist: 'Band' },
    }),
    { kind: 'media', primary: 'Song — Band', targetTab: 'music' }
  );
});

test('resolveBedoStatusLabel handles offline, text, sleep, and live states', () => {
  assert.equal(resolveBedoStatusLabel({ running: false }, {}, 'tr'), 'API Gerekli');
  assert.equal(resolveBedoStatusLabel({ running: false }, { geminiApiKey: 'key' }, 'tr'), 'Gemini · Metin');
  assert.equal(resolveBedoStatusLabel({ running: true, paused: true }, {}, 'en'), 'Sleep Mode');
  assert.equal(resolveBedoStatusLabel({ running: true, jarvisState: 'THINKING' }, {}, 'tr'), 'Düşünüyor');
});
