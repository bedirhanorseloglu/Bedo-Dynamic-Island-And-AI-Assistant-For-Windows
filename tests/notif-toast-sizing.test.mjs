import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_NOTIF_FONT_FAMILY,
  NOTIF_TITLE_FONT_SIZE_PX,
  NOTIF_TOAST_FIXED_CHROME_PX,
  NOTIF_TOAST_MAX_WIDTH,
  NOTIF_TOAST_MIN_WIDTH,
  NOTIF_TOAST_SAFETY_BUFFER_PX,
  NOTIF_TOAST_STACK_EXTRA_PX,
  NOTIF_TOAST_TRAILING_EXTRA_PX,
  computeNotifToastWidth,
  computeNotifToastHeight,
  measuredToastHeight,
  measureNotificationTextWidth,
  normalizeNotifMeasureText,
  resolveNotificationBodyFont,
} from '../src/notifications/notifToastSizing.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

test('expanded toast fits rendered lines and retains its height limit', () => {
  assert.equal(measuredToastHeight(118.375, 22, 184), 141);
  assert.equal(measuredToastHeight(160, 22, 140), 182);
  assert.equal(measuredToastHeight(240, 22, 184), 220);
  assert.equal(measuredToastHeight(0, 22, 184), 184);
});

function fakeMeasureText(text, fontSpec) {
  const sizeMatch = /([\d.]+)px/.exec(fontSpec);
  const px = sizeMatch ? Number(sizeMatch[1]) : 14;
  return text.length * px * 0.56;
}

test('single WhatsApp DM usernames with short messages leave full room plus safety buffer', () => {
  const cases = [
    { title: 'Ahmet Yılmaz', subtitle: 'Tamam' },
    { title: 'Bedirhan Örseloğlu', subtitle: 'Ok' },
    { title: '+90 555 123 45 67', subtitle: '' },
  ];

  for (const { title, subtitle } of cases) {
    const measuredTitle = measureNotificationTextWidth(title, {
      fontSizePx: NOTIF_TITLE_FONT_SIZE_PX,
      fontWeight: 600,
      fontFamily: DEFAULT_NOTIF_FONT_FAMILY,
      measureText: fakeMeasureText,
    });
    const width = computeNotifToastWidth({
      title,
      subtitle,
      app: 'WhatsApp',
      stackCount: 1,
      measureText: fakeMeasureText,
    });
    const availableForText = width - NOTIF_TOAST_FIXED_CHROME_PX;
    assert.ok(
      availableForText >= measuredTitle,
      `${title}: available ${availableForText} < measuredTitle ${measuredTitle}`
    );
    assert.ok(
      availableForText >= measuredTitle + NOTIF_TOAST_SAFETY_BUFFER_PX,
      `${title}: missing safety buffer (${availableForText} vs ${measuredTitle})`
    );
  }
});

test('stacked WhatsApp notifications keep full username visible alongside peek pill', () => {
  const title = 'Bedirhan Örseloğlu';
  const measuredTitle = measureNotificationTextWidth(title, {
    fontSizePx: NOTIF_TITLE_FONT_SIZE_PX,
    fontWeight: 600,
    fontFamily: DEFAULT_NOTIF_FONT_FAMILY,
    measureText: fakeMeasureText,
  });

  for (const stackCount of [2, 3]) {
    const width = computeNotifToastWidth({
      title,
      subtitle: 'Selam',
      app: 'WhatsApp',
      stackCount,
      measureText: fakeMeasureText,
    });
    const singleWidth = computeNotifToastWidth({
      title,
      subtitle: 'Selam',
      app: 'WhatsApp',
      stackCount: 1,
      measureText: fakeMeasureText,
    });
    assert.equal(width - singleWidth, NOTIF_TOAST_STACK_EXTRA_PX);
    assert.ok(width - (NOTIF_TOAST_FIXED_CHROME_PX + 66) >= measuredTitle);
  }
});

test('emoji usernames reserve at least 1.2x fontSize per emoji grapheme', () => {
  const emojiOnlyMeasure = () => 6;
  const minEmoji = NOTIF_TITLE_FONT_SIZE_PX * 1.2;

  const wHeart = measureNotificationTextWidth('Annem ❤️', {
    fontSizePx: NOTIF_TITLE_FONT_SIZE_PX,
    measureText: emojiOnlyMeasure,
  });
  // 'Annem ' run (6) + heart grapheme (minEmoji)
  assert.ok(wHeart >= 6 + minEmoji, `expected >= ${6 + minEmoji}, got ${wHeart}`);

  const wTwo = measureNotificationTextWidth('Kardeşim 🔥😎', {
    fontSizePx: NOTIF_TITLE_FONT_SIZE_PX,
    measureText: emojiOnlyMeasure,
  });
  assert.ok(wTwo >= 6 + 2 * minEmoji, `expected >= ${6 + 2 * minEmoji}, got ${wTwo}`);
});

test('normalizes WhatsApp invisible BiDi marks and multi-line whitespace', () => {
  assert.equal(normalizeNotifMeasureText('\u200E+90 555 123 45 67\u200E'), '+90 555 123 45 67');
  assert.equal(normalizeNotifMeasureText('\u2068Ahmet\u2069  \n  Yılmaz\uFEFF'), 'Ahmet Yılmaz');

  const clean = computeNotifToastWidth({
    title: 'Ahmet Yılmaz',
    subtitle: 'Ok',
    measureText: fakeMeasureText,
  });
  const dirty = computeNotifToastWidth({
    title: '\u200E\u2068Ahmet   Yılmaz\u2069\u200F',
    subtitle: 'Ok\n',
    measureText: fakeMeasureText,
  });
  assert.equal(dirty, clean);
});

test('ignores duplicate/app subtitles, adds trailing pill budget, and clamps width bounds', () => {
  const base = computeNotifToastWidth({
    title: 'WhatsApp',
    subtitle: '',
    app: 'WhatsApp',
    measureText: fakeMeasureText,
  });
  assert.equal(
    computeNotifToastWidth({
      title: 'WhatsApp',
      subtitle: 'WhatsApp',
      app: 'WhatsApp',
      measureText: fakeMeasureText,
    }),
    base
  );

  const subWithTrailing = computeNotifToastWidth({
    title: 'Odaklanma Tamamlandı',
    subtitle: 'Harika iş',
    hasTrailingPill: true,
    measureText: fakeMeasureText,
  });
  const subNoTrailing = computeNotifToastWidth({
    title: 'Odaklanma Tamamlandı',
    subtitle: 'Harika iş',
    hasTrailingPill: false,
    measureText: fakeMeasureText,
  });
  assert.equal(subWithTrailing - subNoTrailing, NOTIF_TOAST_TRAILING_EXTRA_PX);

  assert.equal(
    computeNotifToastWidth({ title: 'A', subtitle: '', measureText: fakeMeasureText }),
    NOTIF_TOAST_MIN_WIDTH
  );
  assert.equal(
    computeNotifToastWidth({
      title: 'Çok Uzun Bir Grup veya Kullanıcı Adı Olması Durumunda Genişlik Üst Sınırı Testi',
      subtitle: 'Test',
      stackCount: 3,
      measureText: fakeMeasureText,
    }),
    NOTIF_TOAST_MAX_WIDTH
  );
});

test('resolveNotificationBodyFont prefers --font-family-body over --font-family-ui and falls back cleanly', () => {
  const makeStyle = (map) => ({
    getPropertyValue: (key) => map[key] || '',
  });
  assert.equal(
    resolveNotificationBodyFont(
      makeStyle({ '--font-family-body': "'Manrope', sans-serif", '--font-family-ui': "'Inter', sans-serif" })
    ),
    "'Manrope', sans-serif"
  );
  assert.equal(
    resolveNotificationBodyFont(makeStyle({ '--font-family-ui': "'Inter', sans-serif" })),
    "'Inter', sans-serif"
  );
  assert.equal(resolveNotificationBodyFont(makeStyle({})), DEFAULT_NOTIF_FONT_FAMILY);
  assert.equal(resolveNotificationBodyFont(null), DEFAULT_NOTIF_FONT_FAMILY);
});

test('regression guards: main.cjs clamp matches NOTIF_TOAST_MAX_WIDTH and styles.css uses ellipsis without mask fade', () => {
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron', 'main.cjs'), 'utf8');
  const clampMatch = /modeKey === 'notif-toast'[\s\S]{0,160}Math\.min\((\d+),/.exec(mainSrc);
  assert.ok(clampMatch, 'notif-toast Math.min clamp not found in electron/main.cjs');
  assert.equal(Number(clampMatch[1]), NOTIF_TOAST_MAX_WIDTH);

  const readCssWithImports = (entryPath) => {
    const raw = fs.readFileSync(entryPath, 'utf8');
    return raw.replace(/@import\s+['"]([^'"]+)['"]\s*;/g, (_m, rel) =>
      readCssWithImports(path.resolve(path.dirname(entryPath), rel))
    );
  };
  const cssSrc = readCssWithImports(path.join(ROOT, 'src', 'styles.css'));
  const titleBlockMatch = /(?:^|\r?\n)\.notif-kinetic-title\s*\{([^}]*)\}/.exec(cssSrc);
  assert.ok(titleBlockMatch, '.notif-kinetic-title block not found in src/styles.css');
  assert.match(titleBlockMatch[1], /text-overflow\s*:\s*ellipsis/);
  assert.doesNotMatch(titleBlockMatch[1], /mask-image/);

  const subBlockMatch = /(?:^|\r?\n)\.notif-kinetic-sub\s*\{([^}]*)\}/.exec(cssSrc);
  assert.ok(subBlockMatch, '.notif-kinetic-sub block not found in src/styles.css');
  assert.match(subBlockMatch[1], /text-overflow\s*:\s*ellipsis/);
  assert.doesNotMatch(subBlockMatch[1], /mask-image/);
});

test('compact toast leaves room for stack controls within the native limit', () => {
  const options = { title: 'Long title '.repeat(32), preferredWidth: 432, measureText: fakeMeasureText };
  assert.equal(computeNotifToastWidth(options), 432);
  assert.equal(computeNotifToastWidth({ ...options, stackCount: 2 }), 504);
  assert.equal(computeNotifToastWidth({ ...options, stackCount: 2, hasTrailingPill: true }), NOTIF_TOAST_MAX_WIDTH);
});

test('a second subtitle line is revealed on hover', () => {
  const options = { title: 'Bedo', width: 320, measureText: fakeMeasureText };
  assert.equal(computeNotifToastHeight(options).height, 50);
  const message = { ...options, subtitle: 'First line\nSecond line' };
  assert.equal(computeNotifToastHeight(message).height, 60);
  assert.equal(computeNotifToastHeight({ ...message, isHovered: true }).isExpanded, true);
});

test('computeNotifToastHeight stays compact when idle or short, and expands on hover for long/multi-line notifications', () => {
  const shortIdle = computeNotifToastHeight({
    title: 'WhatsApp',
    subtitle: 'Tamam',
    width: 320,
    isHovered: false,
    measureText: fakeMeasureText,
  });
  assert.deepEqual(shortIdle, { height: 60, isExpanded: false });

  const shortHovered = computeNotifToastHeight({
    title: 'WhatsApp',
    subtitle: 'Tamam',
    width: 320,
    isHovered: true,
    measureText: fakeMeasureText,
  });
  assert.deepEqual(shortHovered, { height: 60, isExpanded: false });

  const longIdle = computeNotifToastHeight({
    title: 'PowerToys',
    subtitle: 'Yeni bir PowerToys sürümü yüklendi. Uzantılara tam olarak yeniden yüklenmesi için yeniden başlatın.',
    width: NOTIF_TOAST_MAX_WIDTH,
    isHovered: false,
    measureText: fakeMeasureText,
  });
  assert.deepEqual(longIdle, { height: 60, isExpanded: false });

  const longHovered = computeNotifToastHeight({
    title: 'PowerToys',
    subtitle: 'Yeni bir PowerToys sürümü yüklendi. Uzantılara tam olarak yeniden yüklenmesi için yeniden başlatın.'.repeat(3),
    width: NOTIF_TOAST_MAX_WIDTH,
    isHovered: true,
    measureText: fakeMeasureText,
  });
  assert.equal(longHovered.isExpanded, true);
  assert.ok(longHovered.height > 60, `expected expanded height > 60, got ${longHovered.height}`);
});
