import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { CHANNELS, getChannel, listChannels } from '../tools/growth/channels.mjs';
import { generateCampaignBundle, loadReleaseContext } from '../tools/growth/draftGenerator.mjs';
import { CONSUMER_JARGON_TERMS, FORBIDDEN_SPARKLE_PATTERN, validateCopyGuardrails } from '../tools/growth/templates.mjs';
import { runFullAudit } from '../tools/growth/auditRubric.mjs';
import { getReleaseByVersion } from '../src/releases/releasesData.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI_PATH = path.join(ROOT_DIR, 'scripts', 'growth-studio.cjs');
const PLAN_PATH = path.join(ROOT_DIR, 'docs', 'growth', 'GROWTH_AUTOMATION_PLAN.md');

const EXPECTED_CHANNEL_IDS = [
  'github_releases',
  'github_discussions',
  'winget',
  'reddit',
  'hacker_news',
  'product_hunt',
  'discord',
  'bluesky',
  'mastodon',
  'x',
  'linkedin',
  'devto',
  'hashnode',
  'youtube_shorts',
  'tiktok',
  'instagram_reels',
  'alternativeto',
  'softpedia',
];

function countGraphemes(text) {
  const seg = new Intl.Segmenter('en', { granularity: 'grapheme' });
  let count = 0;
  for (const _ of seg.segment(text)) count += 1;
  return count;
}

test('CHANNELS contains all 18 verified channels with valid metadata, HTTPS sources, and en-primary + tr-support audience/strategy', () => {
  assert.equal(CHANNELS.length, 18);
  assert.deepEqual(
    CHANNELS.map((c) => c.id),
    EXPECTED_CHANNEL_IDS,
  );

  for (const ch of CHANNELS) {
    assert.ok(['api', 'webhook', 'semi_auto'].includes(ch.mechanism), `invalid mechanism on ${ch.id}`);
    assert.ok(['low', 'medium', 'high'].includes(ch.spamRisk), `invalid spamRisk on ${ch.id}`);
    assert.ok(Array.isArray(ch.sourceUrls) && ch.sourceUrls.length >= 1, `missing sourceUrls on ${ch.id}`);
    for (const url of ch.sourceUrls) {
      assert.match(url, /^https:\/\/\S+/i, `non-HTTPS sourceUrl on ${ch.id}: ${url}`);
    }
    assert.ok(typeof ch.rateLimit?.summary === 'string' && ch.rateLimit.summary.length > 0);
    assert.ok(typeof ch.strategy?.en === 'string' && ch.strategy.en.length > 0);
    assert.ok(typeof ch.strategy?.tr === 'string' && ch.strategy.tr.length > 0);
    assert.ok(typeof ch.bedoFit?.en === 'string' && ch.bedoFit.en.length > 0);
    assert.ok(typeof ch.bedoFit?.tr === 'string' && ch.bedoFit.tr.length > 0);
    assert.ok(Array.isArray(ch.contentFormats) && ch.contentFormats.length >= 1);
    assert.ok(Array.isArray(ch.riskMitigation) && ch.riskMitigation.length >= 1);
    assert.equal(ch.audienceLang?.primary, 'en');
    assert.ok(Array.isArray(ch.audienceLang?.secondary) && ch.audienceLang.secondary.includes('tr'));
  }

  assert.equal(getChannel('bluesky')?.mechanism, 'api');
  assert.equal(getChannel('nonexistent'), null);
  assert.equal(listChannels({ mechanism: 'semi_auto' }).length, 6);
  assert.equal(listChannels({ liveOnly: true }).length, 12);
});

test('generateCampaignBundle reads real v1.0.14 release data and generates bilingual drafts starting in draft status', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
  const rel1014 = getReleaseByVersion('1.0.14');
  assert.ok(rel1014, 'Expected v1.0.14 in src/releases/releasesData.mjs');

  const ctx = await loadReleaseContext({ rootDir: ROOT_DIR, version: '1.0.14' });
  assert.equal(ctx.version, '1.0.14');
  assert.equal(ctx.productName, pkg.productName || 'Bedo');
  assert.equal(ctx.releaseFoundInData, true);

  const bundle = await generateCampaignBundle({
    rootDir: ROOT_DIR,
    version: '1.0.14',
    nowIso: '2026-12-27T12:00:00.000Z',
  });

  assert.equal(bundle.version, '1.0.14');
  assert.equal(bundle.primaryLanguage, 'en');
  assert.deepEqual(bundle.supportedLanguages, ['en', 'tr']);
  assert.equal(bundle.drafts.length, 18);

  for (const draft of bundle.drafts) {
    assert.equal(draft.status, 'draft');
    assert.equal(draft.approval, null);
    assert.equal(draft.primaryLanguage, 'en');
    assert.ok(draft.supportedLanguages.includes('tr'));
    assert.ok(draft.variants?.en?.title && draft.variants?.en?.body);
    assert.ok(draft.variants?.tr?.title && draft.variants?.tr?.body);
    assert.equal(draft.guardrailCheck?.ok, true, `Guardrail failed for ${draft.channelId}`);

    const ch = getChannel(draft.channelId);
    if (ch?.constraints?.maxChars) {
      assert.ok(
        countGraphemes(draft.variants.en.body) <= ch.constraints.maxChars,
        `${draft.channelId} en.body exceeds maxChars (${ch.constraints.maxChars})`,
      );
      assert.ok(
        countGraphemes(draft.variants.tr.body) <= ch.constraints.maxChars,
        `${draft.channelId} tr.body exceeds maxChars (${ch.constraints.maxChars})`,
      );
    }
    if (ch?.constraints?.maxTitleChars) {
      assert.ok(
        countGraphemes(draft.variants.en.title) <= ch.constraints.maxTitleChars,
        `${draft.channelId} en.title exceeds maxTitleChars (${ch.constraints.maxTitleChars})`,
      );
      assert.ok(
        countGraphemes(draft.variants.tr.title) <= ch.constraints.maxTitleChars,
        `${draft.channelId} tr.title exceeds maxTitleChars (${ch.constraints.maxTitleChars})`,
      );
    }
  }
});

test('validateCopyGuardrails enforces zero sparkles across repo deliverables and jargon rules by voiceMode', async () => {
  // 1. Forbidden sparkles fail regardless of voiceMode
  for (const bad of ['New release ✨', 'Icon \u2728', '<Sparkles />', 'Sparkles effect']) {
    const res = validateCopyGuardrails(bad, { voiceMode: 'technical_factual' });
    assert.equal(res.ok, false);
    assert.equal(res.violations[0].code, 'FORBIDDEN_SPARKLE');
  }

  // 2. Consumer jargon fails in apple_consumer mode, allowed in technical_factual mode
  for (const term of ['API', 'webhook', 'protocol', 'UIA', 'OCR', 'RRF', 'SSE', 'UTF-8', 'DPI', 'IPC', 'SQLite', 'Electron', 'PowerShell', 'fallback chain']) {
    const consumerCheck = validateCopyGuardrails(`Bedo uses ${term} under the hood.`, {
      voiceMode: 'apple_consumer',
    });
    assert.equal(consumerCheck.ok, false, `Expected jargon rejection for "${term}"`);
    assert.ok(consumerCheck.violations.some((v) => v.code === 'CONSUMER_JARGON'));

    const techCheck = validateCopyGuardrails(`Bedo uses ${term} under the hood.`, {
      voiceMode: 'technical_factual',
    });
    assert.equal(techCheck.ok, true, `Expected technical_factual allowance for "${term}"`);
  }
  assert.ok(CONSUMER_JARGON_TERMS.includes('UIA'));

  // 3. Zero sparkles in plan doc, generated drafts, and growth modules
  const planText = fs.readFileSync(PLAN_PATH, 'utf8');
  assert.equal(FORBIDDEN_SPARKLE_PATTERN.test(planText), false);

  const bundle = await generateCampaignBundle({ rootDir: ROOT_DIR, version: '1.0.14' });
  for (const draft of bundle.drafts) {
    assert.equal(FORBIDDEN_SPARKLE_PATTERN.test(JSON.stringify(draft.variants)), false, `Sparkle in ${draft.channelId} variants`);
    assert.equal(FORBIDDEN_SPARKLE_PATTERN.test(JSON.stringify(draft.operatorChecklist)), false, `Sparkle in ${draft.channelId} checklist`);
  }

  const growthDir = path.join(ROOT_DIR, 'tools', 'growth');
  for (const file of fs.readdirSync(growthDir).filter((f) => f.endsWith('.mjs'))) {
    const content = fs.readFileSync(path.join(growthDir, file), 'utf8');
    if (file === 'templates.mjs') {
      // templates.mjs defines the forbidden sparkle detector/sanitizer regexes themselves; ensure no JSX <Sparkles or prose emoji outside regexes
      assert.equal(/<Sparkles\b/.test(content.replace(/FORBIDDEN_SPARKLE_PATTERN[\s\S]*?;/, '')), false);
    } else if (file === 'auditRubric.mjs') {
      // auditRubric.mjs mentions "Sparkles" in audit diagnostic strings; ensure zero emoji/JSX Sparkles
      assert.equal(/(?:✨|\u2728|<Sparkles\b)/.test(content), false, `Sparkle emoji/component found in ${file}`);
    } else {
      assert.equal(FORBIDDEN_SPARKLE_PATTERN.test(content), false, `Sparkle found in ${file}`);
    }
  }
});

test('runFullAudit passes 100% against real repository deliverables', async () => {
  const report = await runFullAudit({ rootDir: ROOT_DIR, planPath: PLAN_PATH });
  assert.equal(report.ok, true, JSON.stringify(report.checks.filter((c) => !c.passed), null, 2));
  assert.equal(report.score, report.maxScore);
  assert.ok(report.maxScore >= 10);
});

test('CLI end-to-end smoke test (draft, review, approve, publish --dry-run, semi_auto --live --confirm-live, audit) in isolated tmpdir', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bedo-growth-e2e-'));

  const exec = (args) =>
    execFileSync(process.execPath, [CLI_PATH, ...args], {
      cwd: ROOT_DIR,
      encoding: 'utf8',
    });

  try {
    const draftOut = exec(['draft', '--version', '1.0.14', '--channels', 'reddit,bluesky', '--out', tmpDir]);
    assert.match(draftOut, /Drafted 2 channel\(s\) for Bedo v1\.0\.14/);
    assert.equal(fs.existsSync(path.join(tmpDir, 'ledger.json')), true);
    assert.equal(fs.existsSync(path.join(tmpDir, 'preview.md')), true);

    const reviewOut = exec(['review', '--by', 'Tester', '--channel', 'all', '--out', tmpDir]);
    assert.match(reviewOut, /Marked 2 draft\(s\) as reviewed/);

    const approveOut = exec([
      'approve',
      '--channel',
      'reddit',
      '--by',
      'Tester',
      '--publish-language',
      'en',
      '--out',
      tmpDir,
    ]);
    assert.match(approveOut, /Approved 1 draft\(s\)/);

    const dryRunOut = exec(['publish', '--channel', 'reddit', '--dry-run', '--out', tmpDir]);
    const dryJson = JSON.parse(dryRunOut);
    assert.equal(dryJson.ok, true);
    assert.equal(dryJson.mode, 'dry_run');
    assert.equal(dryJson.channelId, 'reddit');

    const handoffOut = exec([
      'publish',
      '--channel',
      'reddit',
      '--live',
      '--confirm-live',
      '--out',
      tmpDir,
    ]);
    assert.match(handoffOut, /Exported semi-auto handoff pack for "reddit"/);
    assert.equal(fs.existsSync(path.join(tmpDir, 'handoff', 'reddit.md')), true);
    assert.equal(fs.existsSync(path.join(tmpDir, 'handoff', 'reddit.json')), true);

    const ledger = JSON.parse(fs.readFileSync(path.join(tmpDir, 'ledger.json'), 'utf8'));
    const redditRecord = ledger.drafts.find((d) => d.channelId === 'reddit');
    const blueskyRecord = ledger.drafts.find((d) => d.channelId === 'bluesky');
    assert.equal(redditRecord.status, 'handoff_exported');
    assert.equal(blueskyRecord.status, 'reviewed');

    const auditOut = exec(['audit', '--plan', PLAN_PATH]);
    assert.match(auditOut, /checks passed/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
