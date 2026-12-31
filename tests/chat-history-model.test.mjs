import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bucketSessionsByDate,
  filterChatSessions,
  filterSessionMessages,
  formatRelativeSessionTime,
  getQuickPrompts,
  getWelcomeGreeting,
  groupChatSessions,
  resolveAvailableProviders,
} from '../src/chat/chatHistoryModel.mjs';

test('groupChatSessions groups entries by sessionId and orders newest first', () => {
  const entries = [
    { id: '1', sessionId: 's1', userText: 'İlk soru', assistantText: 'İlk cevap', timestamp: 1000, source: 'text' },
    { id: '2', sessionId: 's2', userText: 'Sesli soru', assistantText: 'Sesli cevap', timestamp: 3000, source: 'voice' },
    { id: '3', sessionId: 's1', userText: 'Devam sorusu', assistantText: '**Bold** cevap', timestamp: 5000, source: 'vision' },
  ];

  const sessions = groupChatSessions(entries, 'tr');
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0].id, 's1');
  assert.equal(sessions[0].title, 'İlk soru');
  assert.equal(sessions[0].messageCount, 2);
  assert.equal(sessions[0].preview, 'Bold cevap');
  assert.deepEqual(sessions[0].sources.sort(), ['text', 'vision']);
  assert.equal(sessions[1].id, 's2');
});

test('filterChatSessions filters by source and search query', () => {
  const sessions = groupChatSessions([
    { id: '1', sessionId: 's1', userText: 'Hava durumu', assistantText: 'Güneşli', timestamp: 2000, source: 'voice' },
    { id: '2', sessionId: 's2', userText: 'Kod analizi', assistantText: 'React bileşeni', timestamp: 1000, source: 'vision' },
  ], 'tr');

  assert.equal(filterChatSessions(sessions, { filter: 'voice' }).length, 1);
  assert.equal(filterChatSessions(sessions, { query: 'react' })[0].id, 's2');
  assert.equal(filterChatSessions(sessions, { query: 'react', filter: 'voice' }).length, 0);
});

test('filterSessionMessages filters within an active session', () => {
  const [sess] = groupChatSessions([
    { id: '1', sessionId: 's1', userText: 'Alpha', assistantText: 'One', timestamp: 1000, source: 'text' },
    { id: '2', sessionId: 's1', userText: 'Beta', assistantText: 'Two', timestamp: 2000, source: 'voice' },
  ], 'en');

  assert.equal(filterSessionMessages(sess, { filter: 'voice' }).length, 1);
  assert.equal(filterSessionMessages(sess, { query: 'alpha' }).length, 1);
});

test('bucketSessionsByDate groups into today, yesterday, week, and older', () => {
  const now = new Date(2026, 11, 30, 16, 0, 0).getTime();
  const day = 86_400_000;
  const sessions = [
    { id: 'a', lastTs: now - 1000 },
    { id: 'b', lastTs: now - day },
    { id: 'c', lastTs: now - 4 * day },
    { id: 'd', lastTs: now - 20 * day },
  ];

  const buckets = bucketSessionsByDate(sessions, 'tr', now);
  assert.deepEqual(buckets.map((b) => b.id), ['today', 'yesterday', 'week', 'older']);
  assert.equal(buckets[0].label, 'Bugün');
  assert.equal(buckets[1].label, 'Dün');
});

test('formatRelativeSessionTime formats same-day and yesterday cleanly', () => {
  const now = new Date(2026, 11, 30, 16, 0, 0).getTime();
  const yesterday = now - 86_400_000;

  assert.equal(formatRelativeSessionTime(yesterday, 'tr-TR', now), 'Dün');
  assert.equal(formatRelativeSessionTime(yesterday, 'en-US', now), 'Yesterday');
  assert.ok(formatRelativeSessionTime(now - 60_000, 'tr-TR', now).includes(':'));
});

test('resolveAvailableProviders picks configured providers and respects preference', () => {
  const res = resolveAvailableProviders(
    { geminiApiKey: 'g-key', claudeApiKey: 'c-key' },
    'Claude'
  );
  assert.equal(res.available.length, 2);
  assert.equal(res.effectiveProvider, 'Claude');
  assert.equal(res.effectiveLabel, 'Claude');
});

test('getWelcomeGreeting and getQuickPrompts return clean Apple-voice copy without semicolons', () => {
  const morningTr = getWelcomeGreeting('Bedirhan Örseloğlu', 'tr', 9);
  assert.equal(morningTr, 'Günaydın Bedirhan');
  const eveningEn = getWelcomeGreeting('Bedirhan', 'en', 20);
  assert.equal(eveningEn, 'Good evening, Bedirhan');

  const promptsTr = getQuickPrompts('tr');
  assert.equal(promptsTr.length, 3);
  for (const p of promptsTr) {
    assert.ok(!p.label.includes(';'));
    assert.ok(!p.prompt.includes(';'));
  }
});
test('source and text must match the same exchange without trimming the original session', () => {
  const sessions = groupChatSessions([
    { sessionId: 'mixed', source: 'voice', userText: 'İstanbul turu', timestamp: 1 },
    { sessionId: 'mixed', assistantText: 'Işık ayarı', timestamp: 2 },
  ]);
  assert.deepEqual(filterChatSessions(sessions, { query: 'istanbul', filter: 'text' }), []);
  const result = filterChatSessions(sessions, { query: ' istanbul ', filter: 'voice' });
  assert.equal(result[0].items.length, 2);
  assert.equal(filterSessionMessages(result[0], { query: 'IŞIK' }).length, 1);
  assert.equal(filterChatSessions(sessions, { query: 'İSTANBUL' }).length, 1);
});
