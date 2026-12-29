import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getChannel } from './channels.mjs';
import { validateCopyGuardrails } from './templates.mjs';

export const DEFAULT_APPROVAL_TTL_MS = 72 * 60 * 60 * 1000;

export const VALID_STATUSES = Object.freeze([
  'draft',
  'reviewed',
  'approved',
  'rejected',
  'handoff_exported',
  'dispatched',
]);

export const DISPATCH_OPTION_KEYS = Object.freeze([
  'publishLanguage',
  'published',
  'allowUndraft',
  'privacyStatus',
  'privacyLevel',
  'tiktokInboxDraft',
]);

export const DEFAULT_DISPATCH_OPTIONS = Object.freeze({
  publishLanguage: 'en',
  published: false,
  allowUndraft: false,
  privacyStatus: 'private',
  privacyLevel: 'SELF_ONLY',
  tiktokInboxDraft: false,
});

export class ApprovalRequiredError extends Error {
  constructor(message, { reason = 'approval_required', channelId = null, draftId = null } = {}) {
    super(message);
    this.name = 'ApprovalRequiredError';
    this.code = 'APPROVAL_REQUIRED';
    this.reason = reason;
    this.channelId = channelId;
    this.draftId = draftId;
  }
}

function canonicalizeValue(value) {
  if (value === undefined) {
    return undefined;
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => {
      const normalized = canonicalizeValue(item);
      return normalized === undefined ? null : normalized;
    });
  }
  const sorted = {};
  const keys = Object.keys(value).sort();
  for (const key of keys) {
    const normalized = canonicalizeValue(value[key]);
    if (normalized !== undefined) {
      Object.defineProperty(sorted, key, {
        value: normalized,
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
  }
  return sorted;
}

export function normalizeTarget(target) {
  if (target === undefined || target === null) return null;
  if (typeof target === 'string') {
    const trimmed = target.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return target;
}

function ownProp(obj, key) {
  if (!obj || typeof obj !== 'object') return undefined;
  return Object.hasOwn(obj, key) ? obj[key] : undefined;
}

export function normalizeDispatchOptions(options = {}, fallback = DEFAULT_DISPATCH_OPTIONS) {
  const base = fallback && typeof fallback === 'object' ? fallback : DEFAULT_DISPATCH_OPTIONS;
  const input = options && typeof options === 'object' ? options : {};
  const pick = (key, defaultVal) => {
    const inVal = ownProp(input, key);
    if (inVal !== undefined) return inVal;
    const baseVal = ownProp(base, key);
    if (baseVal !== undefined) return baseVal;
    return defaultVal;
  };
  return {
    publishLanguage: pick('publishLanguage', 'en'),
    published: Boolean(pick('published', false)),
    allowUndraft: Boolean(pick('allowUndraft', false)),
    privacyStatus: pick('privacyStatus', 'private'),
    privacyLevel: pick('privacyLevel', 'SELF_ONLY'),
    tiktokInboxDraft: Boolean(pick('tiktokInboxDraft', false)),
  };
}

export function computeContentHash(draftPayload) {
  if (!draftPayload || typeof draftPayload !== 'object') {
    throw new TypeError('computeContentHash requires a draft payload object');
  }
  const canonicalPayload = canonicalizeValue({
    channelId: draftPayload.channelId ?? null,
    mechanism: draftPayload.mechanism ?? null,
    primaryLanguage: draftPayload.primaryLanguage ?? 'en',
    supportedLanguages: Array.isArray(draftPayload.supportedLanguages)
      ? draftPayload.supportedLanguages
      : ['en', 'tr'],
    variants: draftPayload.variants ?? {},
    mediaAssets: Array.isArray(draftPayload.mediaAssets) ? draftPayload.mediaAssets : [],
    mediaUrl: draftPayload.mediaUrl ?? null,
    videoFilePath: draftPayload.videoFilePath ?? null,
    mediaMetadata: draftPayload.mediaMetadata ?? null,
    target: normalizeTarget(draftPayload.target),
    dispatchOptions: normalizeDispatchOptions(draftPayload.dispatchOptions),
  });
  const json = JSON.stringify(canonicalPayload);
  return crypto.createHash('sha256').update(json, 'utf8').digest('hex');
}

function evaluateDraftGuardrails(draft) {
  const channelId = draft?.channelId ?? null;
  const draftId = draft?.draftId ?? null;

  if (draft?.guardrailCheck && draft.guardrailCheck.ok === false) {
    throw new ApprovalRequiredError(
      `Copy guardrail check failed for "${channelId}"`,
      { reason: 'guardrail_failed', channelId, draftId },
    );
  }

  const voiceMode = getChannel(channelId)?.voiceMode || draft?.voiceMode || 'apple_consumer';
  const texts = [];
  for (const lang of ['en', 'tr']) {
    const variant = draft?.variants?.[lang];
    if (!variant || typeof variant !== 'object') continue;
    texts.push(variant.title || '');
    texts.push(variant.body || '');
    texts.push(variant.cta || '');
    if (Array.isArray(variant.hashtags)) {
      texts.push(variant.hashtags.join(' '));
    }
    if (Array.isArray(variant.threadParts)) {
      texts.push(variant.threadParts.join('\n'));
    }
    texts.push(variant.mediaPrompt || '');
  }
  if (Array.isArray(draft?.operatorChecklist)) {
    texts.push(draft.operatorChecklist.join('\n'));
  }

  const check = validateCopyGuardrails(texts.filter(Boolean).join('\n'), { voiceMode });
  if (!check.ok) {
    throw new ApprovalRequiredError(
      `Copy guardrail violation for "${channelId}": ${check.violations.map((v) => v.match).join(', ')}`,
      { reason: 'guardrail_failed', channelId, draftId },
    );
  }
  return check;
}

function toIso(nowMs) {
  const ms = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  return new Date(ms).toISOString();
}

const SECRET_KEY_PATTERN = /^(token|secret|password|apikey|api_key|webhookurl|webhook_url|authorization|auth|credentials?|access_token|refresh_token)$/i;

function stripSecretsForPersistence(value, keyName = '') {
  if (keyName && SECRET_KEY_PATTERN.test(keyName)) {
    return undefined;
  }
  if (value === undefined || value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripSecretsForPersistence(item));
  }
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SECRET_KEY_PATTERN.test(k)) continue;
    const cleaned = stripSecretsForPersistence(v, k);
    if (cleaned !== undefined) {
      out[k] = cleaned;
    }
  }
  return out;
}

export function createApprovalLedger(initial = {}) {
  const source = initial && typeof initial === 'object' ? initial : {};
  let drafts = [];
  if (Array.isArray(source.drafts)) {
    drafts = source.drafts.map((d) => structuredClone(d));
  } else if (source.drafts && typeof source.drafts === 'object') {
    drafts = Object.values(source.drafts).map((d) => structuredClone(d));
  }

  return stripSecretsForPersistence({
    schemaVersion: source.schemaVersion ?? 1,
    campaignId: source.campaignId ?? null,
    version: source.version ?? null,
    primaryLanguage: source.primaryLanguage ?? 'en',
    supportedLanguages: Array.isArray(source.supportedLanguages)
      ? [...source.supportedLanguages]
      : ['en', 'tr'],
    generatedAt: source.generatedAt ?? new Date().toISOString(),
    updatedAt: source.updatedAt ?? new Date().toISOString(),
    release: source.release ? structuredClone(source.release) : null,
    drafts,
  });
}

export function loadLedger(filePath) {
  if (!filePath) {
    throw new TypeError('loadLedger requires a filePath');
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed = JSON.parse(raw);
  return createApprovalLedger(parsed);
}

export function saveLedger(filePath, ledger) {
  if (!filePath) {
    throw new TypeError('saveLedger requires a filePath');
  }
  const resolved = path.resolve(filePath);
  const dir = path.dirname(resolved);
  fs.mkdirSync(dir, { recursive: true });

  const sanitized = stripSecretsForPersistence({
    ...createApprovalLedger(ledger),
    updatedAt: new Date().toISOString(),
  });
  const payload = JSON.stringify(sanitized, null, 2) + '\n';
  const tempPath = path.join(
    dir,
    `.${path.basename(resolved)}.${process.pid}.${crypto.randomUUID()}.tmp`,
  );

  try {
    fs.writeFileSync(tempPath, payload, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tempPath, resolved);
  } catch (err) {
    try {
      fs.rmSync(tempPath, { force: true });
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
  return sanitized;
}

export function markReviewed(record, { reviewedBy, notes = '', nowMs = Date.now() } = {}) {
  if (!record || typeof record !== 'object') {
    throw new TypeError('markReviewed requires a draft record');
  }
  const reviewer = typeof reviewedBy === 'string' ? reviewedBy.trim() : '';
  if (!reviewer) {
    throw new Error('reviewedBy must be a non-empty string');
  }
  if (record.status === 'dispatched' || record.status === 'handoff_exported') {
    throw new Error(`Cannot mark record as reviewed from terminal status "${record.status}"`);
  }
  if (record.status === 'rejected') {
    throw new Error('Cannot mark a rejected draft as reviewed');
  }
  const updated = structuredClone(record);
  updated.status = 'reviewed';
  updated.review = {
    reviewedBy: reviewer,
    reviewedAt: toIso(nowMs),
    notes: typeof notes === 'string' ? notes.trim() : '',
  };
  return updated;
}

export function approveDraft(
  record,
  {
    approvedBy,
    target = null,
    dispatchOptions,
    ttlMs = DEFAULT_APPROVAL_TTL_MS,
    notes = '',
    nowMs = Date.now(),
  } = {},
) {
  if (!record || typeof record !== 'object') {
    throw new TypeError('approveDraft requires a draft record');
  }
  const approver = typeof approvedBy === 'string' ? approvedBy.trim() : '';
  if (!approver) {
    throw new Error('approvedBy must be a non-empty string');
  }
  if (record.status === 'rejected') {
    throw new Error('Cannot approve a rejected draft');
  }
  const guardrailResult = evaluateDraftGuardrails(record);
  if (typeof ttlMs !== 'number' || !Number.isFinite(ttlMs) || ttlMs <= 0) {
    throw new RangeError('ttlMs must be a positive finite number');
  }
  if (typeof nowMs !== 'number' || !Number.isFinite(nowMs)) {
    throw new RangeError('nowMs must be a finite epoch timestamp');
  }

  const normalizedTarget = normalizeTarget(
    target !== undefined ? target : record.target ?? null,
  );
  const mergedDispatchOptions = normalizeDispatchOptions(
    dispatchOptions,
    record.dispatchOptions ?? DEFAULT_DISPATCH_OPTIONS,
  );

  const updated = structuredClone(record);
  updated.target = normalizedTarget;
  updated.dispatchOptions = mergedDispatchOptions;
  updated.guardrailCheck = guardrailResult;

  const contentHash = computeContentHash(updated);
  const approvedAtMs = nowMs;
  const expiresAtMs = approvedAtMs + ttlMs;

  updated.status = 'approved';
  updated.contentHash = contentHash;
  updated.approval = {
    approvedBy: approver,
    approvedAt: new Date(approvedAtMs).toISOString(),
    expiresAt: new Date(expiresAtMs).toISOString(),
    contentHash,
    target: normalizedTarget,
    dispatchOptions: structuredClone(mergedDispatchOptions),
    notes: typeof notes === 'string' ? notes.trim() : '',
  };

  return updated;
}

export function rejectDraft(record, { rejectedBy, reason = '', nowMs = Date.now() } = {}) {
  if (!record || typeof record !== 'object') {
    throw new TypeError('rejectDraft requires a draft record');
  }
  const actor = typeof rejectedBy === 'string' ? rejectedBy.trim() : '';
  if (!actor) {
    throw new Error('rejectedBy must be a non-empty string');
  }
  if (record.status === 'dispatched') {
    throw new Error('Cannot reject an already dispatched draft');
  }

  const updated = structuredClone(record);
  updated.status = 'rejected';
  updated.approval = null;
  updated.rejection = {
    rejectedBy: actor,
    rejectedAt: toIso(nowMs),
    reason: typeof reason === 'string' ? reason.trim() : '',
  };
  return updated;
}

export function recordHandoffExported(record, { receipt = null, nowMs = Date.now() } = {}) {
  if (!record || typeof record !== 'object') {
    throw new TypeError('recordHandoffExported requires a draft record');
  }
  if (record.status !== 'approved') {
    throw new ApprovalRequiredError(
      'Cannot record handoff_exported without an approved draft',
      {
        reason: 'not_approved',
        channelId: record.channelId ?? null,
        draftId: record.draftId ?? null,
      },
    );
  }
  const updated = structuredClone(record);
  updated.status = 'handoff_exported';
  updated.handoffExportedAt = toIso(nowMs);
  updated.receipt = stripSecretsForPersistence(receipt);
  return updated;
}

export function recordDispatched(record, { receipt = null, nowMs = Date.now() } = {}) {
  if (!record || typeof record !== 'object') {
    throw new TypeError('recordDispatched requires a draft record');
  }
  if (record.status !== 'approved') {
    throw new ApprovalRequiredError(
      'Cannot record dispatched without an approved draft',
      {
        reason: 'not_approved',
        channelId: record.channelId ?? null,
        draftId: record.draftId ?? null,
      },
    );
  }
  const updated = structuredClone(record);
  updated.status = 'dispatched';
  updated.dispatchedAt = toIso(nowMs);
  updated.receipt = stripSecretsForPersistence(receipt);
  return updated;
}

export function assertCanPublishLive({
  draft,
  dryRun = true,
  confirmLive = false,
  nowMs = Date.now(),
  target,
  dispatchOptions,
} = {}) {
  const channelId = draft?.channelId ?? null;
  const draftId = draft?.draftId ?? null;

  if (dryRun !== false) {
    throw new ApprovalRequiredError(
      'Live publish blocked: dryRun must be explicitly false',
      { reason: 'dry_run_enabled', channelId, draftId },
    );
  }

  if (confirmLive !== true) {
    throw new ApprovalRequiredError(
      'Live publish blocked: explicit confirmLive: true is required',
      { reason: 'confirm_live_missing', channelId, draftId },
    );
  }

  if (typeof nowMs !== 'number' || !Number.isFinite(nowMs)) {
    throw new ApprovalRequiredError(
      'Live publish blocked: nowMs must be a finite epoch timestamp',
      { reason: 'invalid_now_ms', channelId, draftId },
    );
  }

  if (!draft || typeof draft !== 'object') {
    throw new ApprovalRequiredError(
      'Live publish blocked: missing draft payload',
      { reason: 'missing_draft', channelId, draftId },
    );
  }

  if (draft.status !== 'approved') {
    throw new ApprovalRequiredError(
      `Live publish blocked for "${channelId}": status is "${draft.status}", expected "approved"`,
      { reason: `invalid_status_${draft.status || 'unknown'}`, channelId, draftId },
    );
  }

  const approval = draft.approval;
  if (!approval || typeof approval !== 'object' || !approval.approvedBy || !approval.contentHash) {
    throw new ApprovalRequiredError(
      `Live publish blocked for "${channelId}": incomplete approval metadata`,
      { reason: 'missing_approval_metadata', channelId, draftId },
    );
  }

  if (!approval.expiresAt || typeof approval.expiresAt !== 'string') {
    throw new ApprovalRequiredError(
      `Live publish blocked for "${channelId}": missing approval expiration`,
      { reason: 'missing_expiration', channelId, draftId },
    );
  }
  const expiresMs = Date.parse(approval.expiresAt);
  if (!Number.isFinite(expiresMs) || nowMs > expiresMs) {
    throw new ApprovalRequiredError(
      `Live publish blocked for "${channelId}": approval expired at ${approval.expiresAt}`,
      { reason: 'approval_expired', channelId, draftId },
    );
  }

  // Fail-closed target verification:
  // 1) If approval bound a non-empty target, caller MUST pass the exact same target.
  // 2) If caller passes a non-empty target while approval.target is null/empty, reject.
  const approvedTarget = normalizeTarget(approval.target);
  const runtimeTargetProvided = target !== undefined;
  const normalizedRuntimeTarget = normalizeTarget(target);

  if (approvedTarget !== null) {
    if (!runtimeTargetProvided || normalizedRuntimeTarget !== approvedTarget) {
      throw new ApprovalRequiredError(
        `Live publish blocked for "${channelId}": target mismatch (expected "${approvedTarget}", got "${normalizedRuntimeTarget}")`,
        { reason: 'target_mismatch', channelId, draftId },
      );
    }
  } else if (normalizedRuntimeTarget !== null) {
    throw new ApprovalRequiredError(
      `Live publish blocked for "${channelId}": runtime target "${normalizedRuntimeTarget}" was not bound at approval`,
      { reason: 'target_mismatch', channelId, draftId },
    );
  }

  // Fail-closed dispatchOptions verification
  const approvedDispatchOptions = normalizeDispatchOptions(
    approval.dispatchOptions ?? draft.dispatchOptions,
  );
  if (dispatchOptions !== undefined) {
    if (!dispatchOptions || typeof dispatchOptions !== 'object') {
      throw new ApprovalRequiredError(
        `Live publish blocked for "${channelId}": invalid dispatchOptions`,
        { reason: 'dispatch_options_mismatch', channelId, draftId },
      );
    }
    for (const key of Object.keys(dispatchOptions)) {
      if (dispatchOptions[key] === undefined) continue;
      const approvedVal = Object.hasOwn(approvedDispatchOptions, key)
        ? approvedDispatchOptions[key]
        : undefined;
      if (dispatchOptions[key] !== approvedVal) {
        throw new ApprovalRequiredError(
          `Live publish blocked for "${channelId}": dispatchOptions.${key} mismatch (approved=${String(
            approvedVal,
          )}, requested=${String(dispatchOptions[key])})`,
          { reason: 'dispatch_options_mismatch', channelId, draftId },
        );
      }
    }
  }

  const currentHash = computeContentHash(draft);
  if (currentHash !== approval.contentHash) {
    throw new ApprovalRequiredError(
      `Live publish blocked for "${channelId}": contentHash mismatch after approval`,
      { reason: 'content_hash_mismatch', channelId, draftId },
    );
  }

  evaluateDraftGuardrails(draft);

  return {
    allowed: true,
    contentHash: currentHash,
    approvedBy: approval.approvedBy,
    target: approvedTarget,
    dispatchOptions: approvedDispatchOptions,
  };
}
