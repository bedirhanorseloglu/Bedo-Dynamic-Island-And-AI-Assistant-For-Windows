import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUrlPeek } from '../src/peek/urlParser.mjs';
import { buildMinimalSubtitle, computePeekDimensions } from '../src/peek/peekLayout.mjs';

test('invite details stay in the copy action and out of the card', () => {
  const data = parseUrlPeek('https://www.chatgpt.com/accept-invite?inv_ws=private&utm_campaign=x&utm_medium=y&utm_source=z#join');
  assert.equal(data.title, 'chatgpt.com');
  assert.equal(data.subtitle, '3 izleme etiketi kaldırıldı');
  assert.equal(buildMinimalSubtitle(data, false), '3 trackers removed');
  assert.equal(data.actions[0].value, 'https://www.chatgpt.com/accept-invite?inv_ws=private#join');
});

test('link size ignores query length and caps long hosts', () => {
  const link = parseUrlPeek('https://example.com/?gclid=x', { lang: 'en' });
  assert.equal(link.subtitle, '1 tracker removed');
  const long = parseUrlPeek('https://example.com/?utm_source=x&id=' + 'a'.repeat(200));
  assert.deepEqual(computePeekDimensions(link), computePeekDimensions(long));
  const host = parseUrlPeek('https://' + 'x'.repeat(60) + '.example.com/?utm_content=x');
  assert.deepEqual(computePeekDimensions(host), { width: 376, height: 56 });
});
