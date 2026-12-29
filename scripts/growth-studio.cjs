#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT_DIR = path.resolve(__dirname, '..');

async function loadGrowthModules() {
  const base = path.join(ROOT_DIR, 'tools', 'growth');
  const [draftGenerator, approvalGate, publishers, auditRubric] = await Promise.all([
    import(pathToFileURL(path.resolve(base, 'draftGenerator.mjs')).href),
    import(pathToFileURL(path.resolve(base, 'approvalGate.mjs')).href),
    import(pathToFileURL(path.resolve(base, 'publishers.mjs')).href),
    import(pathToFileURL(path.resolve(base, 'auditRubric.mjs')).href),
  ]);
  return { draftGenerator, approvalGate, publishers, auditRubric };
}

const VALUE_FLAGS = new Set([
  'version',
  'channels',
  'goal',
  'out',
  'by',
  'notes',
  'channel',
  'target',
  'publish-language',
  'privacy-status',
  'privacy-level',
  'reason',
  'plan',
]);

function parseCliArgs(argv) {
  const [command = 'help', ...rest] = argv;
  const flags = {};
  const positional = [];

  for (let i = 0; i < rest.length; i += 1) {
    const token = rest[i];
    if (!token.startsWith('--')) {
      positional.push(token);
      continue;
    }
    const eqIdx = token.indexOf('=');
    if (eqIdx !== -1) {
      const key = token.slice(2, eqIdx);
      const val = token.slice(eqIdx + 1);
      if (VALUE_FLAGS.has(key) && val.trim().length === 0) {
        const err = new Error(`Flag --${key} requires a non-empty value`);
        err.code = 'INVALID_FLAGS';
        throw err;
      }
      flags[key] = val;
      continue;
    }
    const key = token.slice(2);
    const next = rest[i + 1];
    if (VALUE_FLAGS.has(key)) {
      if (next === undefined || next.startsWith('--') || next.trim().length === 0) {
        const err = new Error(`Flag --${key} requires a value`);
        err.code = 'INVALID_FLAGS';
        throw err;
      }
      flags[key] = next;
      i += 1;
      continue;
    }
    if (next !== undefined && !next.startsWith('--')) {
      flags[key] = next;
      i += 1;
    } else {
      flags[key] = true;
    }
  }

  return { command, flags, positional };
}

function extractExplicitDispatchOptions(flags) {
  const opts = {};
  let hasAny = false;
  if (flags['publish-language'] !== undefined) {
    opts.publishLanguage = String(flags['publish-language']);
    hasAny = true;
  }
  if (flags.published !== undefined) {
    opts.published = flags.published === true || flags.published === 'true';
    hasAny = true;
  }
  if (flags['allow-undraft'] !== undefined) {
    opts.allowUndraft = flags['allow-undraft'] === true || flags['allow-undraft'] === 'true';
    hasAny = true;
  }
  if (flags['privacy-status'] !== undefined) {
    opts.privacyStatus = String(flags['privacy-status']);
    hasAny = true;
  }
  if (flags['privacy-level'] !== undefined) {
    opts.privacyLevel = String(flags['privacy-level']);
    hasAny = true;
  }
  return hasAny ? opts : undefined;
}

function resolveOutDir(flags) {
  const raw = typeof flags.out === 'string' && flags.out.trim() ? flags.out.trim() : '.growth-queue';
  return path.resolve(raw);
}

function failWith(code, message) {
  console.error(`[${code}] ${message}`);
  process.exit(1);
}

async function handleDraft(flags, { draftGenerator, approvalGate }) {
  const outDir = resolveOutDir(flags);
  const channelIds =
    typeof flags.channels === 'string' && flags.channels.trim()
      ? flags.channels
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;

  const bundle = await draftGenerator.generateCampaignBundle({
    rootDir: ROOT_DIR,
    version: typeof flags.version === 'string' ? flags.version : undefined,
    channelIds,
    campaignGoal: typeof flags.goal === 'string' ? flags.goal : '',
  });

  const ledger = approvalGate.createApprovalLedger(bundle);
  const ledgerPath = path.join(outDir, 'ledger.json');
  const previewPath = path.join(outDir, 'preview.md');

  approvalGate.saveLedger(ledgerPath, ledger);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(previewPath, draftGenerator.renderPreviewMarkdown(bundle), 'utf8');

  console.log(
    `Drafted ${bundle.drafts.length} channel(s) for Bedo v${bundle.version} (${bundle.primaryLanguage} primary + tr support).`,
  );
  console.log(`Ledger:  ${ledgerPath}`);
  console.log(`Preview: ${previewPath}`);
}

async function handleReview(flags, { approvalGate }) {
  const outDir = resolveOutDir(flags);
  const ledgerPath = path.join(outDir, 'ledger.json');
  const ledger = approvalGate.loadLedger(ledgerPath);
  const by = typeof flags.by === 'string' ? flags.by.trim() : '';
  if (!by) {
    failWith('INVALID_FLAGS', 'review requires --by <name>');
  }
  const channelArg = typeof flags.channel === 'string' ? flags.channel.trim() : 'all';
  const notes = typeof flags.notes === 'string' ? flags.notes : '';

  let count = 0;
  ledger.drafts = ledger.drafts.map((d) => {
    if (channelArg === 'all' || d.channelId === channelArg) {
      if (d.status === 'draft' || d.status === 'reviewed') {
        count += 1;
        return approvalGate.markReviewed(d, { reviewedBy: by, notes });
      }
    }
    return d;
  });

  if (count === 0) {
    failWith('NOT_FOUND', `No reviewable draft matched channel "${channelArg}"`);
  }
  approvalGate.saveLedger(ledgerPath, ledger);
  console.log(`Marked ${count} draft(s) as reviewed by ${by}.`);
}

async function handleApprove(flags, { approvalGate }) {
  const outDir = resolveOutDir(flags);
  const ledgerPath = path.join(outDir, 'ledger.json');
  const channelArg = typeof flags.channel === 'string' ? flags.channel.trim() : '';
  const by = typeof flags.by === 'string' ? flags.by.trim() : '';
  const hasTargetFlag = typeof flags.target === 'string' && flags.target.trim().length > 0;

  if (!channelArg) {
    failWith('INVALID_FLAGS', 'approve requires --channel <id|all>');
  }
  if (!by) {
    failWith('INVALID_FLAGS', 'approve requires --by <name>');
  }
  if (channelArg === 'all' && hasTargetFlag) {
    failWith(
      'INVALID_FLAGS',
      'Cannot bind --target together with --channel all; specify an explicit --channel <id>.',
    );
  }

  const ledger = approvalGate.loadLedger(ledgerPath);
  const target = hasTargetFlag ? flags.target.trim() : null;
  const dispatchOptions = extractExplicitDispatchOptions(flags);
  const notes = typeof flags.notes === 'string' ? flags.notes : '';

  let approvedCount = 0;
  ledger.drafts = ledger.drafts.map((d) => {
    if (channelArg === 'all' || d.channelId === channelArg) {
      approvedCount += 1;
      return approvalGate.approveDraft(d, {
        approvedBy: by,
        target,
        dispatchOptions,
        notes,
      });
    }
    return d;
  });

  if (approvedCount === 0) {
    failWith('NOT_FOUND', `Channel "${channelArg}" not found in ${ledgerPath}`);
  }

  approvalGate.saveLedger(ledgerPath, ledger);
  console.log(`Approved ${approvedCount} draft(s) by ${by}.`);
}

async function handleReject(flags, { approvalGate }) {
  const outDir = resolveOutDir(flags);
  const ledgerPath = path.join(outDir, 'ledger.json');
  const channelArg = typeof flags.channel === 'string' ? flags.channel.trim() : '';
  const by = typeof flags.by === 'string' ? flags.by.trim() : '';
  const reason = typeof flags.reason === 'string' ? flags.reason : '';

  if (!channelArg || channelArg === 'all') {
    failWith('INVALID_FLAGS', 'reject requires a specific --channel <id>');
  }
  if (!by) {
    failWith('INVALID_FLAGS', 'reject requires --by <name>');
  }

  const ledger = approvalGate.loadLedger(ledgerPath);
  let matched = false;
  ledger.drafts = ledger.drafts.map((d) => {
    if (d.channelId === channelArg) {
      matched = true;
      return approvalGate.rejectDraft(d, { rejectedBy: by, reason });
    }
    return d;
  });

  if (!matched) {
    failWith('NOT_FOUND', `Channel "${channelArg}" not found in ${ledgerPath}`);
  }

  approvalGate.saveLedger(ledgerPath, ledger);
  console.log(`Rejected draft "${channelArg}" by ${by}.`);
}

async function handlePublish(flags, { approvalGate, publishers }) {
  const outDir = resolveOutDir(flags);
  const ledgerPath = path.join(outDir, 'ledger.json');
  const channelArg = typeof flags.channel === 'string' ? flags.channel.trim() : '';
  if (!channelArg) {
    failWith('INVALID_FLAGS', 'publish requires --channel <id>');
  }

  const hasDryRun = flags['dry-run'] === true || flags['dry-run'] === 'true';
  const hasLive = flags.live === true || flags.live === 'true';
  const hasConfirmLive = flags['confirm-live'] === true || flags['confirm-live'] === 'true';

  if (hasDryRun && hasLive) {
    failWith('CONFLICTING_FLAGS', 'Cannot specify both --dry-run and --live.');
  }

  if (hasLive && !hasConfirmLive) {
    const err = new approvalGate.ApprovalRequiredError(
      'Live publish blocked: --live requires explicit --confirm-live flag',
      { reason: 'confirm_live_missing', channelId: channelArg },
    );
    failWith(err.code, err.message);
  }

  const dryRun = !hasLive;
  const confirmLive = hasLive && hasConfirmLive;

  const ledger = approvalGate.loadLedger(ledgerPath);
  const idx = ledger.drafts.findIndex((d) => d.channelId === channelArg);
  if (idx === -1) {
    failWith('NOT_FOUND', `Channel "${channelArg}" not found in ${ledgerPath}`);
  }

  const draft = ledger.drafts[idx];
  const target = typeof flags.target === 'string' ? flags.target.trim() : undefined;
  const dispatchOptions = extractExplicitDispatchOptions(flags);

  const result = await publishers.publishDraft({
    draft,
    dryRun,
    confirmLive,
    target,
    dispatchOptions,
    outDir,
  });

  if (result.mode === 'dry_run') {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (result.mode === 'semi_auto_pack') {
    ledger.drafts[idx] = approvalGate.recordHandoffExported(draft, {
      receipt: {
        channelId: draft.channelId,
        mode: result.mode,
        files: result.files || null,
      },
    });
    approvalGate.saveLedger(ledgerPath, ledger);
    console.log(
      `Exported semi-auto handoff pack for "${channelArg}" -> ${result.files?.markdownPath || 'in-memory'}`,
    );
    return;
  }

  ledger.drafts[idx] = approvalGate.recordDispatched(draft, {
    receipt: result.receipt,
  });
  approvalGate.saveLedger(ledgerPath, ledger);
  console.log(`Dispatched "${channelArg}" successfully (${result.receipt?.url || result.receipt?.providerId || 'ok'}).`);
}

async function handleAudit(flags, { auditRubric }) {
  const planPath =
    typeof flags.plan === 'string' && flags.plan.trim()
      ? path.resolve(flags.plan.trim())
      : undefined;

  const report = await auditRubric.runFullAudit({
    rootDir: ROOT_DIR,
    planPath,
  });

  console.log(`Bedo Growth Audit: ${report.score}/${report.maxScore} checks passed`);
  for (const check of report.checks) {
    const badge = check.passed ? 'PASS' : 'FAIL';
    console.log(`  [${badge}] ${check.id}: ${check.detail}`);
  }

  if (!report.ok) {
    process.exit(1);
  }
}

function printHelp() {
  console.log(`Bedo Growth Studio CLI

Commands:
  draft    [--version 1.0.14] [--channels x,bluesky] [--out .growth-queue]
  review   --by <name> [--channel <id|all>] [--out .growth-queue]
  approve  --channel <id|all> --by <name> [--target <target>] [--publish-language en|tr] [--out .growth-queue]
  reject   --channel <id> --by <name> [--reason "..."] [--out .growth-queue]
  publish  --channel <id> [--dry-run | --live --confirm-live] [--target <target>] [--out .growth-queue]
  audit    [--plan docs/growth/GROWTH_AUTOMATION_PLAN.md]
`);
}

async function main() {
  const { command, flags } = parseCliArgs(process.argv.slice(2));
  if (command === 'help' || command === '--help' || command === '-h') {
    printHelp();
    return;
  }

  const mods = await loadGrowthModules();

  switch (command) {
    case 'draft':
      await handleDraft(flags, mods);
      break;
    case 'review':
      await handleReview(flags, mods);
      break;
    case 'approve':
      await handleApprove(flags, mods);
      break;
    case 'reject':
      await handleReject(flags, mods);
      break;
    case 'publish':
      await handlePublish(flags, mods);
      break;
    case 'audit':
      await handleAudit(flags, mods);
      break;
    default:
      failWith('UNKNOWN_COMMAND', `Unknown command "${command}". Run with --help for usage.`);
  }
}

main().catch((err) => {
  const code = err?.code || 'ERROR';
  console.error(`[${code}] ${err?.message || err}`);
  process.exit(1);
});
