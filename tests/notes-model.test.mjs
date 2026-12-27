import assert from 'node:assert/strict';
import test from 'node:test';
import {
  splitNoteContent,
  joinNoteContent,
  extractNotePreviewLabel,
  countNoteWords,
  canShowSummarize,
  extractNoteSummaryLines,
  hexToRgba,
} from '../src/notes/noteModel.mjs';

test('splitNoteContent handles empty, single-line, and multi-line text', () => {
  assert.deepEqual(splitNoteContent(''), { title: '', body: '' });
  assert.deepEqual(splitNoteContent('Market listesi'), { title: 'Market listesi', body: '' });
  assert.deepEqual(splitNoteContent('Başlık\nSatır 1\nSatır 2'), {
    title: 'Başlık',
    body: 'Satır 1\nSatır 2',
  });
  assert.deepEqual(splitNoteContent('\nSadece gövde'), {
    title: '',
    body: 'Sadece gövde',
  });
});

test('joinNoteContent round-trips cleanly and strips newlines from title', () => {
  assert.equal(joinNoteContent('', ''), '');
  assert.equal(joinNoteContent('Başlık', ''), 'Başlık');
  assert.equal(joinNoteContent('Başlık', 'Gövde'), 'Başlık\nGövde');
  assert.equal(joinNoteContent('Satır1\nSatır2', 'Gövde'), 'Satır1 Satır2\nGövde');
  assert.equal(joinNoteContent('', 'Gövde'), '\nGövde');
});

test('extractNotePreviewLabel truncates gracefully and falls back when empty', () => {
  assert.equal(extractNotePreviewLabel('', 'Note 1'), 'Note 1');
  assert.equal(extractNotePreviewLabel('   \n  ', 'Not 2'), 'Not 2');
  assert.equal(extractNotePreviewLabel('Toplantı\nDetaylar', 'Note 1'), 'Toplantı');
  assert.equal(
    extractNotePreviewLabel('Çok uzun bir not başlığı örneği burada', 'Note 1', 16),
    'Çok uzun bir no…',
  );
});

test('countNoteWords counts whitespace-separated words accurately', () => {
  assert.equal(countNoteWords(''), 0);
  assert.equal(countNoteWords('   \n\t '), 0);
  assert.equal(countNoteWords('Bir iki   üç\ndört'), 4);
});

test('canShowSummarize follows progressive disclosure thresholds', () => {
  assert.equal(canShowSummarize(''), false);
  assert.equal(canShowSummarize('Kısa not'), false);
  assert.equal(canShowSummarize('bir iki üç dört beş altı yedi sekiz'), true);
  assert.equal(canShowSummarize('Satır 1\nSatır 2\nSatır 3'), true);
  assert.equal(canShowSummarize('a'.repeat(48)), true);
});

test('extractNoteSummaryLines removes bullets and caps at limit', () => {
  const input = '- İlk madde\n• İkinci madde\n* Üçüncü madde\n\nDördüncü\nBeşinci\nAltıncı';
  assert.deepEqual(extractNoteSummaryLines(input), [
    'İlk madde',
    'İkinci madde',
    'Üçüncü madde',
    'Dördüncü',
    'Beşinci',
  ]);
  assert.deepEqual(extractNoteSummaryLines('   '), []);
});

test('hexToRgba converts 6-digit, 3-digit, and invalid hex safely', () => {
  assert.equal(hexToRgba('#fb7185', 0.2), 'rgba(251, 113, 133, 0.2)');
  assert.equal(hexToRgba('#fff', 0.5), 'rgba(255, 255, 255, 0.5)');
  assert.equal(hexToRgba('invalid', 0.3), 'rgba(251, 113, 133, 0.3)');
});
