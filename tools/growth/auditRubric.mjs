import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHANNELS } from './channels.mjs';
import { generateCampaignBundle } from './draftGenerator.mjs';
import { FORBIDDEN_SPARKLE_PATTERN, validateCopyGuardrails } from './templates.mjs';

const DEFAULT_ROOT_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);

const VALID_MECHANISMS = new Set(['api', 'webhook', 'semi_auto']);
const VALID_SPAM_RISKS = new Set(['low', 'medium', 'high']);
const VALID_VOICE_MODES = new Set(['apple_consumer', 'technical_factual']);

function nonEmptyString(val) {
  return typeof val === 'string' && val.trim().length > 0;
}

export function auditChannelsRegistry(channels = CHANNELS) {
  const checks = [];
  const channelIssues = [];

  const isArray = Array.isArray(channels) && channels.length >= 18;
  checks.push({
    id: 'registry.channel_count',
    passed: isArray,
    detail: `Expected >= 18 channels, found ${Array.isArray(channels) ? channels.length : 0}`,
  });

  const seenIds = new Set();
  let allValidMetadata = true;
  let allValidSources = true;
  let allBilingual = true;
  let zeroSparkles = true;

  if (Array.isArray(channels)) {
    for (const ch of channels) {
      const issues = [];
      if (!nonEmptyString(ch?.id) || seenIds.has(ch.id)) {
        issues.push('missing or duplicate id');
      } else {
        seenIds.add(ch.id);
      }
      if (!nonEmptyString(ch?.name)) issues.push('missing name');
      if (!VALID_MECHANISMS.has(ch?.mechanism)) issues.push(`invalid mechanism "${ch?.mechanism}"`);
      if (!VALID_SPAM_RISKS.has(ch?.spamRisk)) issues.push(`invalid spamRisk "${ch?.spamRisk}"`);
      if (!VALID_VOICE_MODES.has(ch?.voiceMode)) issues.push(`invalid voiceMode "${ch?.voiceMode}"`);
      if (!nonEmptyString(ch?.rateLimit?.summary)) issues.push('missing rateLimit.summary');
      if (!Array.isArray(ch?.contentFormats) || ch.contentFormats.length < 1) {
        issues.push('missing contentFormats');
      }
      if (!Array.isArray(ch?.riskMitigation) || ch.riskMitigation.length < 1) {
        issues.push('missing riskMitigation');
      }

      if (issues.length > 0) allValidMetadata = false;

      const hasSources =
        Array.isArray(ch?.sourceUrls) &&
        ch.sourceUrls.length >= 1 &&
        ch.sourceUrls.every((u) => typeof u === 'string' && /^https:\/\/\S+/i.test(u));
      if (!hasSources) {
        allValidSources = false;
        issues.push('missing or non-HTTPS sourceUrls');
      }

      const bilingualOk =
        ch?.audienceLang?.primary === 'en' &&
        Array.isArray(ch?.audienceLang?.secondary) &&
        ch.audienceLang.secondary.includes('tr') &&
        nonEmptyString(ch?.strategy?.en) &&
        nonEmptyString(ch?.strategy?.tr) &&
        nonEmptyString(ch?.bedoFit?.en) &&
        nonEmptyString(ch?.bedoFit?.tr) &&
        nonEmptyString(ch?.audienceProfile?.en) &&
        nonEmptyString(ch?.audienceProfile?.tr);
      if (!bilingualOk) {
        allBilingual = false;
        issues.push('incomplete en primary + tr secondary fields');
      }

      const serialized = JSON.stringify(ch);
      if (FORBIDDEN_SPARKLE_PATTERN.test(serialized)) {
        zeroSparkles = false;
        issues.push('contains forbidden sparkle decoration');
      }

      if (issues.length > 0) {
        channelIssues.push({ channelId: ch?.id || 'unknown', issues });
      }
    }
  }

  checks.push({
    id: 'registry.metadata_complete',
    passed: allValidMetadata,
    detail: allValidMetadata
      ? 'All channels have valid mechanism, rateLimit, spamRisk, contentFormats, and riskMitigation'
      : `Metadata issues in ${channelIssues.length} channel(s)`,
  });
  checks.push({
    id: 'registry.verified_https_sources',
    passed: allValidSources,
    detail: allValidSources
      ? 'Every channel cites >= 1 HTTPS official source URL'
      : 'One or more channels lack valid HTTPS sourceUrls',
  });
  checks.push({
    id: 'registry.bilingual_en_primary_tr_support',
    passed: allBilingual,
    detail: allBilingual
      ? 'Every channel defines English primary audience/strategy and Turkish support'
      : 'One or more channels miss en/tr fields',
  });
  checks.push({
    id: 'registry.zero_sparkles',
    passed: zeroSparkles,
    detail: zeroSparkles
      ? 'Zero sparkle emojis or Sparkles references in registry'
      : 'Forbidden sparkle pattern detected in registry',
  });

  const score = checks.filter((c) => c.passed).length;
  return {
    ok: score === checks.length,
    score,
    maxScore: checks.length,
    checks,
    channelIssues,
  };
}

export function auditCampaignBundle(bundle) {
  const checks = [];
  const draftIssues = [];

  const langOk =
    bundle?.primaryLanguage === 'en' &&
    Array.isArray(bundle?.supportedLanguages) &&
    bundle.supportedLanguages.includes('tr');
  checks.push({
    id: 'bundle.language_contract',
    passed: langOk,
    detail: langOk
      ? 'Bundle primaryLanguage is en and supportedLanguages includes tr'
      : 'Bundle language contract failed (expected primaryLanguage=en, supportedLanguages includes tr)',
  });

  const drafts = Array.isArray(bundle?.drafts) ? bundle.drafts : [];
  const hasDrafts = drafts.length > 0;
  checks.push({
    id: 'bundle.has_drafts',
    passed: hasDrafts,
    detail: `Found ${drafts.length} draft(s)`,
  });

  let allVariantsComplete = hasDrafts;
  let allStartDraftUnapproved = hasDrafts;
  let allGuardrailsPass = hasDrafts;

  for (const d of drafts) {
    const issues = [];
    const variantOk =
      d?.primaryLanguage === 'en' &&
      Array.isArray(d?.supportedLanguages) &&
      d.supportedLanguages.includes('tr') &&
      nonEmptyString(d?.variants?.en?.title) &&
      nonEmptyString(d?.variants?.en?.body) &&
      nonEmptyString(d?.variants?.tr?.title) &&
      nonEmptyString(d?.variants?.tr?.body);
    if (!variantOk) {
      allVariantsComplete = false;
      issues.push('missing en or tr variant title/body');
    }

    const statusOk = d?.status === 'draft' && !d?.approval;
    if (!statusOk) {
      allStartDraftUnapproved = false;
      issues.push(`expected initial status "draft" with null approval, got "${d?.status}"`);
    }

    const voiceMode = d?.voiceMode || 'apple_consumer';
    const combinedCopy = [
      d?.variants?.en?.title,
      d?.variants?.en?.body,
      d?.variants?.en?.cta,
      ...(Array.isArray(d?.variants?.en?.threadParts) ? d.variants.en.threadParts : []),
      d?.variants?.tr?.title,
      d?.variants?.tr?.body,
      d?.variants?.tr?.cta,
      ...(Array.isArray(d?.variants?.tr?.threadParts) ? d.variants.tr.threadParts : []),
    ]
      .filter(Boolean)
      .join('\n');

    const guardrailResult = validateCopyGuardrails(combinedCopy, { voiceMode });
    if (d?.guardrailCheck?.ok !== true || !guardrailResult.ok) {
      allGuardrailsPass = false;
      issues.push(
        `guardrail violations: ${guardrailResult.violations.map((v) => v.match).join(', ') || 'stored check false'}`,
      );
    }

    if (issues.length > 0) {
      draftIssues.push({ channelId: d?.channelId || 'unknown', issues });
    }
  }

  checks.push({
    id: 'bundle.all_variants_en_tr',
    passed: allVariantsComplete,
    detail: allVariantsComplete
      ? 'Every draft includes complete English primary and Turkish support copy'
      : 'One or more drafts lack complete en/tr variants',
  });
  checks.push({
    id: 'bundle.initial_unapproved_draft_state',
    passed: allStartDraftUnapproved,
    detail: allStartDraftUnapproved
      ? 'All generated drafts start in unapproved "draft" status'
      : 'Pre-approved or non-draft status detected in generated bundle',
  });
  checks.push({
    id: 'bundle.brand_and_jargon_guardrails',
    passed: allGuardrailsPass,
    detail: allGuardrailsPass
      ? 'Zero sparkles and zero consumer jargon across all generated drafts'
      : `Guardrail failures in ${draftIssues.length} draft(s)`,
  });

  const score = checks.filter((c) => c.passed).length;
  return {
    ok: score === checks.length,
    score,
    maxScore: checks.length,
    checks,
    draftIssues,
  };
}

export function auditPlanDocument(markdownText, channels = CHANNELS) {
  const text = typeof markdownText === 'string' ? markdownText : '';
  const checks = [];

  const missingChannels = (Array.isArray(channels) ? channels : [])
    .filter((ch) => !text.includes(ch.id))
    .map((ch) => ch.id);
  checks.push({
    id: 'plan.covers_all_channels',
    passed: text.length > 0 && missingChannels.length === 0,
    detail:
      missingChannels.length === 0
        ? `Plan covers all ${channels.length} channel IDs`
        : `Missing channel IDs in plan: ${missingChannels.join(', ')}`,
  });

  const missingSources = (Array.isArray(channels) ? channels : [])
    .filter((ch) => !Array.isArray(ch.sourceUrls) || !ch.sourceUrls.some((url) => text.includes(url)))
    .map((ch) => ch.id);
  checks.push({
    id: 'plan.cites_verified_sources',
    passed: text.length > 0 && missingSources.length === 0,
    detail:
      missingSources.length === 0
        ? 'Plan cites verified official HTTPS URLs for every channel'
        : `Missing source URL citations in plan for: ${missingSources.join(', ')}`,
  });

  const hasApprovalGate =
    /approval/i.test(text) &&
    /assertCanPublishLive/.test(text) &&
    /confirmLive/i.test(text) &&
    /dryRun/i.test(text);
  checks.push({
    id: 'plan.defines_approval_gate',
    passed: hasApprovalGate,
    detail: hasApprovalGate
      ? 'Plan explicitly specifies fail-closed pre-publish approval gate'
      : 'Plan missing explicit pre-publish approval gate specification',
  });

  const hasBilingual =
    /English\s*\(`?en`?\)/i.test(text) &&
    /Turkish\s*\(`?tr`?\)|Türkçe/i.test(text);
  checks.push({
    id: 'plan.defines_en_primary_tr_support',
    passed: hasBilingual,
    detail: hasBilingual
      ? 'Plan defines English primary theme with Turkish support'
      : 'Plan missing explicit English primary + Turkish support definition',
  });

  const hasRepoAndOps =
    /(?:src|tools)\/growth\//.test(text) &&
    /scripts\/growth-studio\.cjs/.test(text) &&
    /releasesData\.mjs/.test(text) &&
    /process\.env/.test(text) &&
    /\.growth-queue\//.test(text);
  checks.push({
    id: 'plan.repo_integration_and_ops',
    passed: hasRepoAndOps,
    detail: hasRepoAndOps
      ? 'Plan specifies repo integration modules, CLI, and env/queue security requirements'
      : 'Plan missing repo integration or operational security details',
  });

  const zeroSparkles = !FORBIDDEN_SPARKLE_PATTERN.test(text);
  checks.push({
    id: 'plan.zero_sparkles',
    passed: zeroSparkles,
    detail: zeroSparkles
      ? 'Plan contains zero sparkle emojis or Sparkles references'
      : 'Forbidden sparkle pattern detected in plan document',
  });

  const score = checks.filter((c) => c.passed).length;
  return {
    ok: score === checks.length,
    score,
    maxScore: checks.length,
    checks,
  };
}

export async function runFullAudit({ rootDir = DEFAULT_ROOT_DIR, planPath } = {}) {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedPlanPath = planPath
    ? path.resolve(planPath)
    : path.join(resolvedRoot, 'docs', 'growth', 'GROWTH_AUTOMATION_PLAN.md');

  const registry = auditChannelsRegistry(CHANNELS);
  const generatedBundle = await generateCampaignBundle({ rootDir: resolvedRoot });
  const bundle = auditCampaignBundle(generatedBundle);

  let planText = '';
  let planFileExists = false;
  try {
    if (fs.existsSync(resolvedPlanPath)) {
      planText = fs.readFileSync(resolvedPlanPath, 'utf8');
      planFileExists = true;
    }
  } catch {
    planFileExists = false;
  }

  const plan = auditPlanDocument(planText, CHANNELS);
  const fileCheck = {
    id: 'plan.file_exists',
    passed: planFileExists,
    detail: planFileExists
      ? `Found plan at ${resolvedPlanPath}`
      : `Plan document not found at ${resolvedPlanPath}`,
  };

  const checks = [
    ...registry.checks,
    ...bundle.checks,
    fileCheck,
    ...plan.checks,
  ];
  const score = checks.filter((c) => c.passed).length;
  const maxScore = checks.length;

  return {
    ok: score === maxScore,
    score,
    maxScore,
    checks,
    registry,
    bundle,
    plan,
  };
}
