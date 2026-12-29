import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  ApprovalRequiredError,
  DEFAULT_APPROVAL_TTL_MS,
  approveDraft,
  assertCanPublishLive,
  computeContentHash,
  createApprovalLedger,
  loadLedger,
  markReviewed,
  recordDispatched,
  recordHandoffExported,
  rejectDraft,
  saveLedger,
} from '../tools/growth/approvalGate.mjs';
import { generateCampaignBundle } from '../tools/growth/draftGenerator.mjs';
import * as publishersNamespace from '../tools/growth/publishers.mjs';
import { publishDraft, renderSemiAutoHandoff } from '../tools/growth/publishers.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI_PATH = path.join(ROOT_DIR, 'scripts', 'growth-studio.cjs');

function makeTempDir(prefix = 'bedo-growth-gate-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function runCli(args) {
  try {
    const stdout = execFileSync(process.execPath, [CLI_PATH, ...args], {
      cwd: ROOT_DIR,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { status: 0, stdout, stderr: '' };
  } catch (err) {
    return {
      status: err.status ?? 1,
      stdout: err.stdout ? String(err.stdout) : '',
      stderr: err.stderr ? String(err.stderr) : '',
    };
  }
}

async function getDraftFor(channelId) {
  const bundle = await generateCampaignBundle({
    rootDir: ROOT_DIR,
    channelIds: [channelId],
    nowIso: '2026-12-27T12:00:00.000Z',
  });
  return bundle.drafts[0];
}

function createMockFetch(responder) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    return responder(url, init, calls.length);
  };
  return { fetchImpl, calls };
}

test('unapproved drafts (draft and reviewed) throw ApprovalRequiredError even with dryRun:false and confirmLive:true', async () => {
  const draft = await getDraftFor('discord');
  const reviewed = markReviewed(draft, { reviewedBy: 'Reviewer', nowMs: 1_700_000_000_000 });
  const { fetchImpl, calls } = createMockFetch(async () => new Response('{}', { status: 200 }));

  for (const candidate of [draft, reviewed]) {
    assert.throws(
      () => assertCanPublishLive({ draft: candidate, dryRun: false, confirmLive: true }),
      (err) => err instanceof ApprovalRequiredError && err.code === 'APPROVAL_REQUIRED',
    );
    await assert.rejects(
      () =>
        publishDraft({
          draft: candidate,
          dryRun: false,
          confirmLive: true,
          env: { DISCORD_WEBHOOK_URL: 'https://discord.example/webhook/secret' },
          fetchImpl,
        }),
      (err) => err instanceof ApprovalRequiredError && err.code === 'APPROVAL_REQUIRED',
    );
  }
  assert.equal(calls.length, 0);
});

test('approved draft with dryRun:true (default) or confirmLive:false never calls fetchImpl', async () => {
  const base = await getDraftFor('discord');
  const nowMs = Date.parse('2026-12-27T12:00:00.000Z');
  const approved = approveDraft(base, { approvedBy: 'Bedirhan', nowMs });
  const { fetchImpl, calls } = createMockFetch(async () => new Response('{}', { status: 200 }));
  const env = { DISCORD_WEBHOOK_URL: 'https://discord.example/webhook/secret' };

  // Default dryRun (true) returns dry_run preview without network access
  const dryDefault = await publishDraft({ draft: approved, env, fetchImpl, nowMs });
  assert.equal(dryDefault.ok, true);
  assert.equal(dryDefault.mode, 'dry_run');

  // dryRun: true even with confirmLive: true still never calls fetchImpl
  const dryExplicit = await publishDraft({
    draft: approved,
    dryRun: true,
    confirmLive: true,
    env,
    fetchImpl,
    nowMs,
  });
  assert.equal(dryExplicit.mode, 'dry_run');

  // dryRun: false without confirmLive: true fails closed
  await assert.rejects(
    () =>
      publishDraft({
        draft: approved,
        dryRun: false,
        confirmLive: false,
        env,
        fetchImpl,
        nowMs,
      }),
    (err) => err instanceof ApprovalRequiredError && err.reason === 'confirm_live_missing',
  );

  assert.equal(calls.length, 0);
});

test('computeContentHash uses deep recursive key sorting and catches any post-approval mutation', async () => {
  const payloadA = {
    channelId: 'x',
    mechanism: 'api',
    primaryLanguage: 'en',
    supportedLanguages: ['en', 'tr'],
    target: null,
    dispatchOptions: { publishLanguage: 'en', published: false, allowUndraft: false },
    mediaAssets: ['docs/bedo-launch.mp4', 'build/icon.png'],
    variants: {
      en: { title: 'Bedo', body: 'Hello', nested: { z: 1, a: { second: 2, first: 1 } } },
      tr: { title: 'Bedo TR', body: 'Merhaba', nested: { b: true, a: false } },
    },
  };
  const payloadB = {
    variants: {
      tr: { nested: { a: false, b: true }, body: 'Merhaba', title: 'Bedo TR' },
      en: { nested: { a: { first: 1, second: 2 }, z: 1 }, body: 'Hello', title: 'Bedo' },
    },
    mediaAssets: ['docs/bedo-launch.mp4', 'build/icon.png'],
    dispatchOptions: { allowUndraft: false, published: false, publishLanguage: 'en' },
    target: null,
    supportedLanguages: ['en', 'tr'],
    primaryLanguage: 'en',
    mechanism: 'api',
    channelId: 'x',
  };

  assert.equal(computeContentHash(payloadA), computeContentHash(payloadB));

  const nowMs = Date.parse('2026-12-27T12:00:00.000Z');
  const base = await getDraftFor('x');
  const approved = approveDraft(base, { approvedBy: 'Bedirhan', nowMs });

  const mutations = [
    (d) => { d.variants.en.title = 'Tampered title'; },
    (d) => { d.variants.en.body = 'Tampered body'; },
    (d) => { d.variants.en.link = 'https://evil.example/phish'; },
    (d) => { d.variants.tr.body = 'Degistirilmis icerik'; },
    (d) => { d.mediaAssets.push('release/other.gif'); },
    (d) => { d.target = 'other-account'; },
    (d) => { d.variants.en.deepMeta = { nested: 'added-after-approval' }; },
  ];

  for (const mutate of mutations) {
    const tampered = structuredClone(approved);
    mutate(tampered);
    assert.throws(
      () => assertCanPublishLive({ draft: tampered, dryRun: false, confirmLive: true, nowMs }),
      (err) => err instanceof ApprovalRequiredError && err.reason === 'content_hash_mismatch',
    );
  }
});

test('expired approval and rejected status throw ApprovalRequiredError', async () => {
  const nowMs = Date.parse('2026-12-27T12:00:00.000Z');
  const base = await getDraftFor('mastodon');
  const approved = approveDraft(base, { approvedBy: 'Bedirhan', ttlMs: 60_000, nowMs });

  assert.throws(
    () =>
      assertCanPublishLive({
        draft: approved,
        dryRun: false,
        confirmLive: true,
        nowMs: nowMs + 60_001,
      }),
    (err) => err instanceof ApprovalRequiredError && err.reason === 'approval_expired',
  );

  // Default TTL is 72h
  assert.equal(DEFAULT_APPROVAL_TTL_MS, 72 * 60 * 60 * 1000);

  const rejected = rejectDraft(approved, { rejectedBy: 'Bedirhan', reason: 'Hold release' });
  assert.equal(rejected.status, 'rejected');
  assert.equal(rejected.approval, null);
  assert.throws(
    () => assertCanPublishLive({ draft: rejected, dryRun: false, confirmLive: true, nowMs }),
    (err) => err instanceof ApprovalRequiredError && err.reason === 'invalid_status_rejected',
  );
  assert.throws(() => approveDraft(rejected, { approvedBy: 'Bedirhan', nowMs }));
});

test('fail-closed target and dispatchOptions checks reject mismatches and unbound targets', async () => {
  const nowMs = Date.parse('2026-12-27T12:00:00.000Z');
  const base = await getDraftFor('devto');

  // Case 1: approval binds a specific target -> omitting or passing different target throws
  const bound = approveDraft(base, {
    approvedBy: 'Bedirhan',
    target: 'bedo-official',
    dispatchOptions: { publishLanguage: 'en', published: false },
    nowMs,
  });

  assert.throws(
    () => assertCanPublishLive({ draft: bound, dryRun: false, confirmLive: true, nowMs }),
    (err) => err instanceof ApprovalRequiredError && err.reason === 'target_mismatch',
  );
  assert.throws(
    () =>
      assertCanPublishLive({
        draft: bound,
        dryRun: false,
        confirmLive: true,
        target: 'different-target',
        nowMs,
      }),
    (err) => err instanceof ApprovalRequiredError && err.reason === 'target_mismatch',
  );

  // Case 2: approval has unset target -> passing runtime target throws
  const unbound = approveDraft(base, { approvedBy: 'Bedirhan', nowMs });
  assert.throws(
    () =>
      assertCanPublishLive({
        draft: unbound,
        dryRun: false,
        confirmLive: true,
        target: 'unexpected-target',
        nowMs,
      }),
    (err) => err instanceof ApprovalRequiredError && err.reason === 'target_mismatch',
  );

  // Case 3: changing any dispatchOptions from approved values throws
  const optionOverrides = [
    { published: true },
    { allowUndraft: true },
    { privacyStatus: 'public' },
    { privacyLevel: 'PUBLIC_TO_EVERYONE' },
    { publishLanguage: 'tr' },
  ];
  for (const override of optionOverrides) {
    assert.throws(
      () =>
        assertCanPublishLive({
          draft: bound,
          dryRun: false,
          confirmLive: true,
          target: 'bedo-official',
          dispatchOptions: override,
          nowMs,
        }),
      (err) => err instanceof ApprovalRequiredError && err.reason === 'dispatch_options_mismatch',
    );
  }
});

test('approved live dispatch invokes mocked fetchImpl, preserves safe defaults, redacts secrets, and transitions to dispatched', async () => {
  const nowMs = Date.parse('2026-12-27T12:00:00.000Z');
  const tmpDir = makeTempDir();

  try {
    const cases = [
      {
        channelId: 'discord',
        target: 'release-webhook',
        env: { DISCORD_WEBHOOK_URL: 'https://discord.com/api/webhooks/123/super-secret-hook' },
        expectedCalls: 1,
        responses: () =>
          new Response(JSON.stringify({ id: 'msg-123' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      },
      {
        channelId: 'mastodon',
        target: null,
        env: {
          MASTODON_INSTANCE: 'fosstodon.org',
          MASTODON_ACCESS_TOKEN: 'masto-secret-token-999',
        },
        expectedCalls: 1,
        responses: () =>
          new Response(JSON.stringify({ id: 'toot-1', url: 'https://fosstodon.org/@bedo/1' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      },
      {
        channelId: 'devto',
        target: null,
        env: { DEVTO_API_KEY: 'devto-secret-key-abc' },
        expectedCalls: 1,
        responses: (url, init) => {
          const parsed = JSON.parse(init.body);
          assert.equal(parsed.article.published, false);
          return new Response(
            JSON.stringify({ id: 42, url: 'https://dev.to/bedo/draft-42' }),
            { status: 201, headers: { 'Content-Type': 'application/json' } },
          );
        },
      },
      {
        channelId: 'github_releases',
        target: 'bedirhanorseloglu/Bedo',
        env: {
          GITHUB_TOKEN: 'ghp_super_secret_token_12345',
          GITHUB_REPOSITORY: 'bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows',
        },
        expectedCalls: 1,
        responses: (url, init) => {
          const parsed = JSON.parse(init.body);
          assert.equal(parsed.draft, true);
          return new Response(
            JSON.stringify({ id: 777, html_url: 'https://github.com/bedirhanorseloglu/releases/tag/v1.0.14' }),
            { status: 201, headers: { 'Content-Type': 'application/json' } },
          );
        },
      },
      {
        channelId: 'bluesky',
        target: null,
        env: {
          BLUESKY_HANDLE: 'bedo.bsky.social',
          BLUESKY_APP_PASSWORD: 'app-password-secret-xyz',
        },
        expectedCalls: 2,
        responses: (url, init, callNum) => {
          if (callNum === 1) {
            assert.match(url, /createSession$/);
            return new Response(
              JSON.stringify({ did: 'did:plc:bedo123', accessJwt: 'jwt-secret-token-abc' }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            );
          }
          assert.match(url, /createRecord$/);
          return new Response(
            JSON.stringify({ uri: 'at://did:plc:bedo123/app.bsky.feed.post/3k1' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        },
      },
    ];

    for (const c of cases) {
      const base = await getDraftFor(c.channelId);
      const approved = approveDraft(base, {
        approvedBy: 'Bedirhan',
        target: c.target,
        nowMs,
      });
      const { fetchImpl, calls } = createMockFetch(async (url, init, callNum) =>
        c.responses(url, init, callNum),
      );

      const res = await publishDraft({
        draft: approved,
        dryRun: false,
        confirmLive: true,
        target: c.target ?? undefined,
        env: c.env,
        fetchImpl,
        nowMs,
      });

      assert.equal(res.ok, true);
      assert.equal(res.mode, 'live');
      assert.equal(calls.length, c.expectedCalls);

      const serializedReceipt = JSON.stringify(res.receipt);
      for (const secretVal of Object.values(c.env)) {
        if (c.channelId === 'github_releases' && secretVal.includes('/')) continue;
        if (c.channelId === 'mastodon' && secretVal === 'fosstodon.org') continue;
        if (c.channelId === 'bluesky' && secretVal === 'bedo.bsky.social') continue;
        assert.equal(serializedReceipt.includes(secretVal), false);
      }

      const dispatched = recordDispatched(approved, {
        receipt: { ...res.receipt, token: 'must-be-stripped', authorization: 'Bearer leak' },
        nowMs,
      });
      assert.equal(dispatched.status, 'dispatched');
      assert.equal(dispatched.receipt.token, undefined);
      assert.equal(dispatched.receipt.authorization, undefined);

      const ledgerPath = path.join(tmpDir, `${c.channelId}-ledger.json`);
      saveLedger(ledgerPath, createApprovalLedger({ drafts: [dispatched] }));
      const reloaded = loadLedger(ledgerPath);
      assert.equal(reloaded.drafts[0].status, 'dispatched');
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('video channel MISSING_MEDIA fallback and PublishHttpError behave safely without blind retries or token leaks', async () => {
  const nowMs = Date.parse('2026-12-27T12:00:00.000Z');
  const { fetchImpl: neverFetch, calls: neverCalls } = createMockFetch(
    async () => new Response('{}', { status: 200 }),
  );

  // TikTok & Instagram Reels require public https mediaUrl; default local assets trigger MISSING_MEDIA with semiAutoPack
  for (const [channelId, env] of [
    ['tiktok', { TIKTOK_ACCESS_TOKEN: 'tiktok-secret-123' }],
    ['instagram_reels', { INSTAGRAM_ACCESS_TOKEN: 'ig-secret-123', INSTAGRAM_USER_ID: '17841400' }],
  ]) {
    const base = await getDraftFor(channelId);
    const approved = approveDraft(base, { approvedBy: 'Bedirhan', nowMs });
    await assert.rejects(
      () =>
        publishDraft({
          draft: approved,
          dryRun: false,
          confirmLive: true,
          env,
          fetchImpl: neverFetch,
          nowMs,
        }),
      (err) =>
        err.code === 'MISSING_MEDIA' &&
        err.semiAutoPack &&
        typeof err.semiAutoPack.handoffMarkdown === 'string' &&
        err.semiAutoPack.handoffPayload.channelId === channelId,
    );
  }

  // YouTube Shorts with nonexistent local video file & no mediaUrl triggers MISSING_MEDIA without hitting network
  const ytBase = await getDraftFor('youtube_shorts');
  ytBase.mediaAssets = ['release/does-not-exist.mp4'];
  const ytApproved = approveDraft(ytBase, { approvedBy: 'Bedirhan', nowMs });
  await assert.rejects(
    () =>
      publishDraft({
        draft: ytApproved,
        dryRun: false,
        confirmLive: true,
        env: { YOUTUBE_OAUTH_ACCESS_TOKEN: 'yt-secret-123' },
        fetchImpl: neverFetch,
        nowMs,
      }),
    (err) => err.code === 'MISSING_MEDIA' && Boolean(err.semiAutoPack?.handoffMarkdown),
  );
  assert.equal(neverCalls.length, 0);

  // 429 HTTP error preserves status & retryAfterMs, never retries POST, and redacts secrets
  const xBase = await getDraftFor('x');
  const xApproved = approveDraft(xBase, { approvedBy: 'Bedirhan', nowMs });
  const secretToken = 'x-super-secret-bearer-token-429';
  const { fetchImpl: rateLimitFetch, calls: xCalls } = createMockFetch(async () => {
    return new Response(`Rate limit for Bearer ${secretToken} exceeded`, {
      status: 429,
      headers: { 'Retry-After': '45' },
    });
  });

  await assert.rejects(
    () =>
      publishDraft({
        draft: xApproved,
        dryRun: false,
        confirmLive: true,
        env: { X_BEARER_TOKEN: secretToken },
        fetchImpl: rateLimitFetch,
        nowMs,
      }),
    (err) => {
      assert.equal(err.name, 'PublishHttpError');
      assert.equal(err.code, 'PUBLISH_HTTP_ERROR');
      assert.equal(err.status, 429);
      assert.equal(err.retryAfterMs, 45000);
      assert.equal(err.message.includes(secretToken), false);
      assert.equal(err.providerMessage.includes(secretToken), false);
      return true;
    },
  );
  assert.equal(xCalls.length, 1);
});

test('semi_auto export returns in-memory pack when outDir omitted, writes files when provided, and records handoff_exported', async () => {
  const nowMs = Date.parse('2026-12-27T12:00:00.000Z');
  const base = await getDraftFor('hacker_news');
  const approved = approveDraft(base, { approvedBy: 'Bedirhan', nowMs });
  const { fetchImpl, calls } = createMockFetch(async () => new Response('{}', { status: 200 }));

  const inMemory = await publishDraft({
    draft: approved,
    dryRun: false,
    confirmLive: true,
    fetchImpl,
    nowMs,
  });
  assert.equal(inMemory.ok, true);
  assert.equal(inMemory.mode, 'semi_auto_pack');
  assert.equal(inMemory.files, undefined);
  assert.match(inMemory.handoffMarkdown, /Semi-Auto Handoff Pack/);
  assert.equal(inMemory.handoffPayload.channelId, 'hacker_news');
  assert.equal(calls.length, 0);

  const tmpDir = makeTempDir();
  try {
    const withFiles = await publishDraft({
      draft: approved,
      dryRun: false,
      confirmLive: true,
      outDir: tmpDir,
      fetchImpl,
      nowMs,
    });
    assert.ok(withFiles.files);
    assert.equal(fs.existsSync(withFiles.files.markdownPath), true);
    assert.equal(fs.existsSync(withFiles.files.jsonPath), true);

    const exportedRecord = recordHandoffExported(approved, {
      receipt: { mode: withFiles.mode, files: withFiles.files },
      nowMs,
    });
    assert.equal(exportedRecord.status, 'handoff_exported');
    assert.notEqual(exportedRecord.status, 'dispatched');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('CLI fail-closed checks reject --live without --confirm-live, --dry-run --live, and approve --channel all --target', () => {
  const tmpDir = makeTempDir('bedo-growth-cli-fail-');
  try {
    const drafted = runCli(['draft', '--version', '1.0.14', '--channels', 'discord', '--out', tmpDir]);
    assert.equal(drafted.status, 0);

    const approved = runCli(['approve', '--channel', 'discord', '--by', 'Tester', '--out', tmpDir]);
    assert.equal(approved.status, 0);

    const liveNoConfirm = runCli(['publish', '--channel', 'discord', '--live', '--out', tmpDir]);
    assert.notEqual(liveNoConfirm.status, 0);
    assert.match(liveNoConfirm.stderr, /APPROVAL_REQUIRED/);

    const conflicting = runCli([
      'publish',
      '--channel',
      'discord',
      '--dry-run',
      '--live',
      '--confirm-live',
      '--out',
      tmpDir,
    ]);
    assert.notEqual(conflicting.status, 0);
    assert.match(conflicting.stderr, /CONFLICTING_FLAGS/);

    const allWithTarget = runCli([
      'approve',
      '--channel',
      'all',
      '--target',
      'foo',
      '--by',
      'Tester',
      '--out',
      tmpDir,
    ]);
    assert.notEqual(allWithTarget.status, 0);
    assert.match(allWithTarget.stderr, /INVALID_FLAGS/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Static Security Audit: external HTTP/fetch calls exist only in publishers.mjs behind assertCanPublishLive and no unguarded adapters are exported', () => {
  // 1. Verify runtime exports of publishers.mjs
  const exportedKeys = Object.keys(publishersNamespace).sort();
  assert.deepEqual(exportedKeys, ['publishDraft', 'renderSemiAutoHandoff']);
  assert.equal(typeof renderSemiAutoHandoff, 'function');

  // 2. Scan all tools/growth/*.mjs and scripts/growth-studio.cjs
  const growthDir = path.join(ROOT_DIR, 'tools', 'growth');
  const growthFiles = fs
    .readdirSync(growthDir)
    .filter((f) => f.endsWith('.mjs'))
    .map((f) => path.join(growthDir, f));
  const filesToScan = [...growthFiles, CLI_PATH];

  const alwaysForbiddenPatterns = [
    { name: "bracket ['fetch']", regex: /\[\s*['"`]fetch['"`]\s*\]/ },
    { name: 'node:http', regex: /['"`]node:http2?['"`]/ },
    { name: 'node:https', regex: /['"`]node:https['"`]/ },
    { name: 'http.request / https.request', regex: /\bhttps?\.request\b/ },
    { name: 'undici', regex: /\bundici\b/ },
    { name: 'WebSocket', regex: /\bWebSocket\b/ },
    { name: 'child_process', regex: /\bchild_process\b/ },
    { name: 'execSync / execFile / spawn / exec(', regex: /\b(?:execSync|execFile|spawn)\b|\bexec\s*\(/ },
  ];

  const publishersPath = path.join(growthDir, 'publishers.mjs');

  for (const filePath of filesToScan) {
    const content = fs.readFileSync(filePath, 'utf8');

    for (const pat of alwaysForbiddenPatterns) {
      assert.equal(
        pat.regex.test(content),
        false,
        `Forbidden primitive "${pat.name}" found in ${path.relative(ROOT_DIR, filePath)}`,
      );
    }

    if (path.resolve(filePath) !== path.resolve(publishersPath)) {
      assert.equal(
        /\bfetch(?:Impl)?\b/.test(content),
        false,
        `Unexpected fetch reference found outside publishers.mjs in ${path.relative(ROOT_DIR, filePath)}`,
      );
    }
  }

  // 3. Verify publishers.mjs guards every live adapter behind assertCanPublishLive
  const pubSource = fs.readFileSync(publishersPath, 'utf8');
  const exportMatches = [...pubSource.matchAll(/export\s+(?:async\s+)?function\s+([A-Za-z0-9_]+)/g)].map(
    (m) => m[1],
  );
  assert.deepEqual(exportMatches.sort(), ['publishDraft', 'renderSemiAutoHandoff']);

  const publishFnStart = pubSource.indexOf('export async function publishDraft');
  assert.ok(publishFnStart !== -1, 'publishDraft declaration missing');
  const publishFnBody = pubSource.slice(publishFnStart);

  const gatePos = publishFnBody.indexOf('assertCanPublishLive(');
  const adapterCallPos = publishFnBody.indexOf('await adapter(');
  assert.ok(gatePos !== -1, 'assertCanPublishLive call missing in publishDraft');
  assert.ok(adapterCallPos !== -1, 'adapter invocation missing in publishDraft');
  assert.ok(gatePos < adapterCallPos, 'assertCanPublishLive must execute before adapter dispatch');

  // Verify renderSemiAutoHandoff has zero network calls
  const semiAutoStart = pubSource.indexOf('export function renderSemiAutoHandoff');
  const semiAutoEnd = pubSource.indexOf('// --- Internal (unexported) channel adapters ---');
  assert.ok(semiAutoStart !== -1 && semiAutoEnd > semiAutoStart);
  const semiAutoBody = pubSource.slice(semiAutoStart, semiAutoEnd);
  assert.equal(/\bfetch(?:Impl)?\b/.test(semiAutoBody), false);
});

test('Regression: assertCanPublishLive blocks expired approvals even when nowMs is non-finite', async () => {
  const pastMs = Date.parse('2026-12-20T00:00:00.000Z');
  const base = await getDraftFor('mastodon');
  const expired = approveDraft(base, { approvedBy: 'Bedirhan', ttlMs: 1000, nowMs: pastMs });

  for (const badNow of [Number.NaN, null, -Infinity, '2099-01-01']) {
    assert.throws(
      () => assertCanPublishLive({ draft: expired, dryRun: false, confirmLive: true, nowMs: badNow }),
      (err) => err instanceof ApprovalRequiredError,
      `Expected ApprovalRequiredError for non-finite nowMs=${String(badNow)}`,
    );
  }
});

test('Regression: omitting guardrailCheck cannot smuggle forbidden sparkle or consumer jargon through approveDraft/assertCanPublishLive', async () => {
  const nowMs = Date.parse('2026-12-27T12:00:00.000Z');
  const badDraft = await getDraftFor('x');
  delete badDraft.guardrailCheck;
  badDraft.variants.en.body = 'Bedo ✨ now with public API';

  assert.throws(
    () => {
      const approved = approveDraft(badDraft, { approvedBy: 'Bedirhan', nowMs });
      assertCanPublishLive({ draft: approved, dryRun: false, confirmLive: true, nowMs });
    },
    (err) => err instanceof ApprovalRequiredError,
  );
});

test('Regression: normalizeDispatchOptions ignores inherited Object.prototype properties', async () => {
  const nowMs = Date.parse('2026-12-27T12:00:00.000Z');
  const base = await getDraftFor('devto');
  Object.prototype.published = true;
  try {
    const approved = approveDraft(base, { approvedBy: 'Bedirhan', nowMs });
    assert.equal(approved.dispatchOptions.published, false);
  } finally {
    delete Object.prototype.published;
  }
});

test('Regression: publishDraft avoids splitting UTF-16 surrogate pairs on X and preserves 300-grapheme posts on Bluesky', async () => {
  const nowMs = Date.parse('2026-12-27T12:00:00.000Z');

  // X: emoji at index 278..279 must not be sliced in half
  const xBase = await getDraftFor('x');
  xBase.variants.en.body = 'A'.repeat(278) + '🚀Z';
  const xApproved = approveDraft(xBase, { approvedBy: 'Bedirhan', nowMs });
  let sentX = '';
  await publishDraft({
    draft: xApproved,
    dryRun: false,
    confirmLive: true,
    env: { X_BEARER_TOKEN: 'x-token' },
    fetchImpl: async (_url, init) => {
      sentX = JSON.parse(init.body).text;
      return new Response(JSON.stringify({ data: { id: '1' } }), { status: 201 });
    },
    nowMs,
  });
  assert.equal(sentX.isWellFormed(), true, 'X truncated text must not contain lone UTF-16 surrogates');

  // Bluesky: 300 multi-codepoint graphemes must not be truncated to < 300 graphemes
  const bskyBase = await getDraftFor('bluesky');
  const bsky300 = '👨‍👩‍👧‍👦'.repeat(300);
  bskyBase.variants.en.body = bsky300;
  const bskyApproved = approveDraft(bskyBase, { approvedBy: 'Bedirhan', nowMs });
  let sentBsky = '';
  await publishDraft({
    draft: bskyApproved,
    dryRun: false,
    confirmLive: true,
    env: { BLUESKY_HANDLE: 'bedo.bsky.social', BLUESKY_APP_PASSWORD: 'app-pw' },
    fetchImpl: async (url, init) => {
      if (url.endsWith('createSession')) {
        return new Response(JSON.stringify({ did: 'did:plc:1', accessJwt: 'jwt' }), { status: 200 });
      }
      sentBsky = JSON.parse(init.body).record.text;
      return new Response(JSON.stringify({ uri: 'at://did:plc:1/app.bsky.feed.post/1' }), { status: 200 });
    },
    nowMs,
  });
  assert.equal(sentBsky, bsky300);
});

test('Regression: CLI rejects dangling --target flag missing a value', () => {
  const tmpDir = makeTempDir('bedo-growth-cli-target-');
  try {
    assert.equal(runCli(['draft', '--version', '1.0.14', '--channels', 'discord', '--out', tmpDir]).status, 0);
    const res = runCli([
      'approve',
      '--channel',
      'discord',
      '--by',
      'Tester',
      '--target',
      '--publish-language',
      'tr',
      '--out',
      tmpDir,
    ]);
    assert.notEqual(res.status, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
