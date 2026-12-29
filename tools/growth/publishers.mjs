import fs from 'node:fs';
import path from 'node:path';
import { getChannel } from './channels.mjs';
import {
  assertCanPublishLive,
  normalizeDispatchOptions,
  normalizeTarget,
} from './approvalGate.mjs';

class PublishHttpError extends Error {
  constructor(
    message,
    {
      status = 500,
      retryAfterMs = null,
      providerMessage = '',
      channelId = null,
      code = 'PUBLISH_HTTP_ERROR',
    } = {},
  ) {
    super(message);
    this.name = 'PublishHttpError';
    this.code = code;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.providerMessage = providerMessage;
    this.channelId = channelId;
  }
}

function getSelectedVariant(draft, dispatchOptions) {
  const lang = dispatchOptions?.publishLanguage || draft?.primaryLanguage || 'en';
  return draft?.variants?.[lang] || draft?.variants?.en || {};
}

function sanitizeProviderMessage(rawText, env = {}, authVars = []) {
  let msg = typeof rawText === 'string' ? rawText : '';
  for (const key of authVars) {
    const val = env?.[key];
    if (typeof val === 'string' && val.length >= 4) {
      msg = msg.split(val).join('[REDACTED]');
    }
  }
  msg = msg.replace(/Bearer\s+[A-Za-z0-9._\-+=]+/gi, 'Bearer [REDACTED]');
  msg = msg.replace(/Basic\s+[A-Za-z0-9._\-+=]+/gi, 'Basic [REDACTED]');
  return msg.slice(0, 500);
}

function parseRetryAfterMs(headers) {
  if (!headers || typeof headers.get !== 'function') {
    return null;
  }
  const retryAfter = headers.get('retry-after');
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.round(seconds * 1000);
    }
    const dateMs = Date.parse(retryAfter);
    if (Number.isFinite(dateMs)) {
      return Math.max(0, dateMs - Date.now());
    }
  }
  const discordResetAfter = headers.get('x-ratelimit-reset-after');
  if (discordResetAfter) {
    const seconds = Number(discordResetAfter);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.round(seconds * 1000);
    }
  }
  return null;
}

async function ensureOkResponse(res, { channelId, env, authVars, action = 'publish' }) {
  if (res && res.ok) {
    return;
  }
  const status = res?.status ?? 500;
  const rawBody = typeof res?.text === 'function' ? await res.text().catch(() => '') : '';
  const retryAfterMs = parseRetryAfterMs(res?.headers);
  const providerMessage = sanitizeProviderMessage(rawBody, env, authVars);
  throw new PublishHttpError(
    `Channel "${channelId}" ${action} failed with HTTP ${status}${
      providerMessage ? `: ${providerMessage}` : ''
    }`,
    {
      status,
      retryAfterMs,
      providerMessage,
      channelId,
    },
  );
}

async function readJsonSafe(res) {
  if (!res || typeof res.json !== 'function') {
    return {};
  }
  return res.json().catch(() => ({}));
}

function buildMissingMediaError({ draft, target, dispatchOptions, detail }) {
  const semiAutoPack = renderSemiAutoHandoff(draft, { target, dispatchOptions });
  const err = new Error(
    `Channel "${draft.channelId}" requires media for live upload (${detail}). Use the semiAutoPack fallback or attach media.`,
  );
  err.name = 'MissingMediaError';
  err.code = 'MISSING_MEDIA';
  err.channelId = draft.channelId;
  err.semiAutoPack = semiAutoPack;
  return err;
}

function resolvePublicMediaUrl(draft) {
  const candidates = [
    draft?.mediaUrl,
    draft?.mediaMetadata?.mediaUrl,
    ...(Array.isArray(draft?.mediaAssets) ? draft.mediaAssets : []),
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && /^https?:\/\//i.test(candidate.trim())) {
      return candidate.trim();
    }
  }
  return null;
}

function resolveLocalVideoFile(draft) {
  const candidates = [
    draft?.videoFilePath,
    draft?.mediaMetadata?.videoFilePath,
    ...(Array.isArray(draft?.mediaAssets) ? draft.mediaAssets : []),
  ];
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || !candidate.trim()) continue;
    const trimmed = candidate.trim();
    if (/^https?:\/\//i.test(trimmed)) continue;
    if (!/\.(mp4|mov|webm|mkv)$/i.test(trimmed)) continue;
    try {
      const resolved = path.resolve(trimmed);
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        return resolved;
      }
    } catch {
      // ignore invalid path
    }
  }
  return null;
}

function segmentGraphemes(str) {
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    const out = [];
    for (const part of segmenter.segment(str)) {
      out.push(part.segment);
    }
    return out;
  }
  return Array.from(str);
}

function truncateText(text, maxLen) {
  const str = typeof text === 'string' ? text : '';
  if (!maxLen || maxLen <= 0) return str;
  const graphemes = segmentGraphemes(str);
  if (graphemes.length <= maxLen) return str;
  if (maxLen === 1) return '…';
  return graphemes.slice(0, maxLen - 1).join('') + '…';
}

function buildPayloadPreview(draft, { target, dispatchOptions }) {
  const opts = normalizeDispatchOptions(dispatchOptions, draft?.dispatchOptions);
  const variant = getSelectedVariant(draft, opts);
  return {
    channelId: draft.channelId,
    mechanism: draft.mechanism,
    target: normalizeTarget(target ?? draft?.approval?.target ?? draft?.target),
    dispatchOptions: opts,
    language: opts.publishLanguage,
    title: variant.title || '',
    body: variant.body || '',
    cta: variant.cta || '',
    link: variant.link || '',
    hashtags: Array.isArray(variant.hashtags) ? variant.hashtags : [],
    mediaAssets: Array.isArray(draft.mediaAssets) ? draft.mediaAssets : [],
  };
}

export function renderSemiAutoHandoff(draft, { target = null, dispatchOptions } = {}) {
  if (!draft || typeof draft !== 'object') {
    throw new TypeError('renderSemiAutoHandoff requires a draft object');
  }
  const opts = normalizeDispatchOptions(dispatchOptions, draft.dispatchOptions);
  const resolvedTarget = normalizeTarget(target ?? draft?.approval?.target ?? draft?.target);
  const en = draft.variants?.en || {};
  const tr = draft.variants?.tr || {};

  const handoffPayload = {
    channelId: draft.channelId,
    channelName: draft.channelName || draft.channelId,
    mechanism: draft.mechanism,
    target: resolvedTarget,
    dispatchOptions: opts,
    primaryLanguage: draft.primaryLanguage || 'en',
    supportedLanguages: Array.isArray(draft.supportedLanguages) ? draft.supportedLanguages : ['en', 'tr'],
    variants: { en, tr },
    mediaAssets: Array.isArray(draft.mediaAssets) ? draft.mediaAssets : [],
    operatorChecklist: Array.isArray(draft.operatorChecklist) ? draft.operatorChecklist : [],
    contentHash: draft.contentHash || draft.approval?.contentHash || null,
  };

  const lines = [
    `# Semi-Auto Handoff Pack — ${handoffPayload.channelName} (\`${handoffPayload.channelId}\`)`,
    '',
    `- **Target:** ${resolvedTarget || '(default)'}`,
    `- **Publish Language:** \`${opts.publishLanguage}\``,
    `- **Content Hash:** \`${handoffPayload.contentHash || 'n/a'}\``,
    '',
    '## English (`en` — Primary)',
    '',
    `**Title:** ${en.title || ''}`,
    '',
    '```text',
    en.body || '',
    '```',
    '',
    `**Link:** ${en.link || ''}`,
    `**Media Prompt:** ${en.mediaPrompt || ''}`,
    '',
    '## Turkish (`tr` — Support)',
    '',
    `**Başlık:** ${tr.title || ''}`,
    '',
    '```text',
    tr.body || '',
    '```',
    '',
    '## Media Assets',
    ...handoffPayload.mediaAssets.map((m) => `- \`${m}\``),
    '',
    '## Operator Checklist',
    ...handoffPayload.operatorChecklist.map((item) => `- [ ] ${item}`),
    '',
  ];

  return {
    handoffMarkdown: lines.join('\n'),
    handoffPayload,
  };
}

// --- Internal (unexported) channel adapters ---

async function dispatchDiscord({ draft, dispatchOptions, env, fetchImpl, authVars }) {
  const variant = getSelectedVariant(draft, dispatchOptions);
  const trSummary = draft.variants?.tr?.body ? `\n\n**TR:** ${draft.variants.tr.title || ''}` : '';
  const content = truncateText(`${variant.title || ''}\n${variant.cta || ''}`.trim(), 2000);
  const embedTitle = truncateText(variant.title || 'Bedo Update', 256);
  const embedDescription = truncateText(`${variant.body || ''}${trSummary}`, 4096);
  const payload = {
    content,
    embeds: [
      {
        title: embedTitle,
        description: embedDescription,
        url: variant.link || undefined,
        color: 0x0f172a,
      },
    ],
  };

  const res = await fetchImpl(env.DISCORD_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  await ensureOkResponse(res, { channelId: 'discord', env, authVars });
  const data = await readJsonSafe(res);
  return { providerId: data?.id || null, url: null };
}

async function dispatchBluesky({ draft, dispatchOptions, env, fetchImpl, authVars }) {
  const variant = getSelectedVariant(draft, dispatchOptions);
  const sessionRes = await fetchImpl('https://bsky.social/xrpc/com.atproto.server.createSession', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: env.BLUESKY_HANDLE,
      password: env.BLUESKY_APP_PASSWORD,
    }),
  });
  await ensureOkResponse(sessionRes, { channelId: 'bluesky', env, authVars, action: 'createSession' });
  const session = await readJsonSafe(sessionRes);

  const text = truncateText(variant.body || '', 300);
  const recordRes = await fetchImpl('https://bsky.social/xrpc/com.atproto.repo.createRecord', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.accessJwt || ''}`,
    },
    body: JSON.stringify({
      repo: session.did,
      collection: 'app.bsky.feed.post',
      record: {
        $type: 'app.bsky.feed.post',
        text,
        langs: [dispatchOptions.publishLanguage || 'en'],
        createdAt: new Date().toISOString(),
      },
    }),
  });
  await ensureOkResponse(recordRes, { channelId: 'bluesky', env, authVars, action: 'createRecord' });
  const created = await readJsonSafe(recordRes);
  return { providerId: created?.uri || created?.cid || null, url: null };
}

async function dispatchMastodon({ draft, dispatchOptions, env, fetchImpl, authVars }) {
  const variant = getSelectedVariant(draft, dispatchOptions);
  const host = String(env.MASTODON_INSTANCE).trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const status = truncateText(variant.body || '', 500);
  const res = await fetchImpl(`https://${host}/api/v1/statuses`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.MASTODON_ACCESS_TOKEN}`,
    },
    body: JSON.stringify({
      status,
      language: dispatchOptions.publishLanguage || 'en',
      visibility: 'public',
    }),
  });
  await ensureOkResponse(res, { channelId: 'mastodon', env, authVars });
  const data = await readJsonSafe(res);
  return { providerId: data?.id || null, url: data?.url || null };
}

async function dispatchDevto({ draft, dispatchOptions, env, fetchImpl, authVars }) {
  const variant = getSelectedVariant(draft, dispatchOptions);
  const res = await fetchImpl('https://developers.forem.com/api/v1/articles', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/vnd.forem.api-v1+json',
      'api-key': env.DEVTO_API_KEY,
    },
    body: JSON.stringify({
      article: {
        title: variant.title || 'Bedo Release',
        body_markdown: variant.body || '',
        published: Boolean(dispatchOptions.published),
        tags: Array.isArray(variant.hashtags) ? variant.hashtags.slice(0, 4) : ['windows', 'opensource'],
        canonical_url: variant.link || undefined,
      },
    }),
  });
  await ensureOkResponse(res, { channelId: 'devto', env, authVars });
  const data = await readJsonSafe(res);
  return { providerId: data?.id ? String(data.id) : null, url: data?.url || null };
}

async function dispatchHashnode({ draft, dispatchOptions, env, fetchImpl, authVars }) {
  const variant = getSelectedVariant(draft, dispatchOptions);
  const isPublished = Boolean(dispatchOptions.published);
  const query = isPublished
    ? `mutation PublishPost($input: PublishPostInput!) { publishPost(input: $input) { post { id url } } }`
    : `mutation CreateDraft($input: CreateDraftInput!) { createDraft(input: $input) { draft { id } } }`;

  const input = {
    publicationId: env.HASHNODE_PUBLICATION_ID,
    title: variant.title || 'Bedo Release',
    contentMarkdown: variant.body || '',
    ...(variant.link ? { originalArticleURL: variant.link } : {}),
  };

  const res = await fetchImpl('https://gql.hashnode.com', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: env.HASHNODE_TOKEN,
    },
    body: JSON.stringify({ query, variables: { input } }),
  });
  await ensureOkResponse(res, { channelId: 'hashnode', env, authVars });
  const data = await readJsonSafe(res);
  const post = data?.data?.publishPost?.post || data?.data?.createDraft?.draft || {};
  return { providerId: post.id || null, url: post.url || null };
}

async function dispatchGithubReleases({ draft, dispatchOptions, env, fetchImpl, authVars }) {
  const variant = getSelectedVariant(draft, dispatchOptions);
  const tagMatch = String(variant.link || '').match(/\/tag\/([^/?#]+)/);
  const version = draft?.draftId?.match(/bedo-v([^-:]+)/)?.[1] || '1.0.14';
  const tagName = tagMatch ? tagMatch[1] : `v${version}`;

  const res = await fetchImpl(`https://api.github.com/repos/${env.GITHUB_REPOSITORY}/releases`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
    },
    body: JSON.stringify({
      tag_name: tagName,
      name: variant.title || `Bedo ${tagName}`,
      body: variant.body || '',
      draft: !dispatchOptions.allowUndraft,
      prerelease: false,
    }),
  });
  await ensureOkResponse(res, { channelId: 'github_releases', env, authVars });
  const data = await readJsonSafe(res);
  return { providerId: data?.id ? String(data.id) : null, url: data?.html_url || null };
}

async function dispatchGithubDiscussions({ draft, dispatchOptions, env, fetchImpl, authVars }) {
  const variant = getSelectedVariant(draft, dispatchOptions);
  const [owner, name] = String(env.GITHUB_REPOSITORY).split('/');
  if (!owner || !name) {
    throw new PublishHttpError('GITHUB_REPOSITORY must be in owner/repo format', {
      status: 400,
      channelId: 'github_discussions',
      code: 'INVALID_REPOSITORY',
    });
  }

  const repoRes = await fetchImpl('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
    },
    body: JSON.stringify({
      query: `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { id } }`,
      variables: { owner, name },
    }),
  });
  await ensureOkResponse(repoRes, { channelId: 'github_discussions', env, authVars, action: 'resolveRepository' });
  const repoJson = await readJsonSafe(repoRes);
  const repositoryId = repoJson?.data?.repository?.id;

  const createRes = await fetchImpl('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
    },
    body: JSON.stringify({
      query: `mutation($input: CreateDiscussionInput!) { createDiscussion(input: $input) { discussion { id url } } }`,
      variables: {
        input: {
          repositoryId,
          categoryId: env.GITHUB_DISCUSSION_CATEGORY_ID,
          title: variant.title || 'Bedo Release Announcement',
          body: variant.body || '',
        },
      },
    }),
  });
  await ensureOkResponse(createRes, { channelId: 'github_discussions', env, authVars, action: 'createDiscussion' });
  const created = await readJsonSafe(createRes);
  const discussion = created?.data?.createDiscussion?.discussion || {};
  return { providerId: discussion.id || null, url: discussion.url || null };
}

async function dispatchX({ draft, dispatchOptions, env, fetchImpl, authVars }) {
  const variant = getSelectedVariant(draft, dispatchOptions);
  const text = truncateText(variant.body || '', 280);
  const res = await fetchImpl('https://api.x.com/2/tweets', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.X_BEARER_TOKEN}`,
    },
    body: JSON.stringify({ text }),
  });
  await ensureOkResponse(res, { channelId: 'x', env, authVars });
  const data = await readJsonSafe(res);
  const id = data?.data?.id || null;
  return { providerId: id, url: id ? `https://x.com/i/web/status/${id}` : null };
}

async function dispatchLinkedIn({ draft, dispatchOptions, env, fetchImpl, authVars }) {
  const variant = getSelectedVariant(draft, dispatchOptions);
  const res = await fetchImpl('https://api.linkedin.com/rest/posts', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.LINKEDIN_ACCESS_TOKEN}`,
      'Linkedin-Version': '202501',
      'X-Restli-Protocol-Version': '2.0.0',
    },
    body: JSON.stringify({
      author: env.LINKEDIN_AUTHOR_URN,
      commentary: truncateText(variant.body || '', 3000),
      visibility: 'PUBLIC',
      distribution: { feedDistribution: 'MAIN_FEED' },
      lifecycleState: 'PUBLISHED',
    }),
  });
  await ensureOkResponse(res, { channelId: 'linkedin', env, authVars });
  const postId = res?.headers?.get?.('x-restli-id') || null;
  return { providerId: postId, url: null };
}

async function dispatchYouTubeShorts({ draft, dispatchOptions, target, env, fetchImpl, authVars }) {
  const mediaUrl = resolvePublicMediaUrl(draft);
  const localVideo = resolveLocalVideoFile(draft);
  if (!mediaUrl && !localVideo) {
    throw buildMissingMediaError({
      draft,
      target,
      dispatchOptions,
      detail: 'no readable local video file or mediaUrl found',
    });
  }

  const variant = getSelectedVariant(draft, dispatchOptions);
  const privacyStatus = dispatchOptions.privacyStatus || 'private';
  const res = await fetchImpl(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        Authorization: `Bearer ${env.YOUTUBE_OAUTH_ACCESS_TOKEN}`,
      },
      body: JSON.stringify({
        snippet: {
          title: truncateText(variant.title || 'Bedo for Windows', 100),
          description: truncateText(variant.body || '', 5000),
          categoryId: '28',
        },
        status: {
          privacyStatus,
        },
      }),
    },
  );
  await ensureOkResponse(res, { channelId: 'youtube_shorts', env, authVars, action: 'initUpload' });
  const data = await readJsonSafe(res);
  return {
    providerId: data?.id || null,
    url: data?.id ? `https://youtube.com/shorts/${data.id}` : null,
    uploadUrl: res?.headers?.get?.('location') || null,
  };
}

async function dispatchTikTok({ draft, dispatchOptions, target, env, fetchImpl, authVars }) {
  const mediaUrl = resolvePublicMediaUrl(draft);
  if (!mediaUrl) {
    throw buildMissingMediaError({
      draft,
      target,
      dispatchOptions,
      detail: 'public https mediaUrl required for PULL_FROM_URL',
    });
  }

  const variant = getSelectedVariant(draft, dispatchOptions);
  const endpoint = dispatchOptions.tiktokInboxDraft
    ? 'https://open.tiktokapis.com/v2/post/publish/inbox/video/init/'
    : 'https://open.tiktokapis.com/v2/post/publish/video/init/';

  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      Authorization: `Bearer ${env.TIKTOK_ACCESS_TOKEN}`,
    },
    body: JSON.stringify({
      post_info: {
        title: truncateText(variant.body || variant.title || 'Bedo for Windows', 2200),
        privacy_level: dispatchOptions.privacyLevel || 'SELF_ONLY',
      },
      source_info: {
        source: 'PULL_FROM_URL',
        video_url: mediaUrl,
      },
    }),
  });
  await ensureOkResponse(res, { channelId: 'tiktok', env, authVars });
  const data = await readJsonSafe(res);
  return { providerId: data?.data?.publish_id || null, url: null };
}

async function dispatchInstagramReels({ draft, dispatchOptions, target, env, fetchImpl, authVars }) {
  const mediaUrl = resolvePublicMediaUrl(draft);
  if (!mediaUrl) {
    throw buildMissingMediaError({
      draft,
      target,
      dispatchOptions,
      detail: 'public MP4 mediaUrl required for Reels container',
    });
  }

  const userId = env.INSTAGRAM_USER_ID;
  const authHeader = { Authorization: `Bearer ${env.INSTAGRAM_ACCESS_TOKEN}` };

  const limitRes = await fetchImpl(
    `https://graph.facebook.com/v21.0/${userId}/content_publishing_limit?fields=config,quota_usage`,
    {
      method: 'GET',
      headers: authHeader,
    },
  );
  await ensureOkResponse(limitRes, { channelId: 'instagram_reels', env, authVars, action: 'checkQuota' });
  const limitData = await readJsonSafe(limitRes);
  const entry = Array.isArray(limitData?.data) ? limitData.data[0] : limitData;
  const quotaTotal = entry?.config?.quota_total ?? 50;
  const quotaUsage = entry?.quota_usage ?? 0;
  if (quotaUsage >= quotaTotal) {
    throw new PublishHttpError(
      `Instagram daily publishing quota reached (${quotaUsage}/${quotaTotal})`,
      {
        status: 429,
        channelId: 'instagram_reels',
        code: 'QUOTA_EXCEEDED',
      },
    );
  }

  const variant = getSelectedVariant(draft, dispatchOptions);
  const containerRes = await fetchImpl(`https://graph.facebook.com/v21.0/${userId}/media`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader,
    },
    body: JSON.stringify({
      media_type: 'REELS',
      video_url: mediaUrl,
      caption: truncateText(variant.body || '', 2200),
    }),
  });
  await ensureOkResponse(containerRes, { channelId: 'instagram_reels', env, authVars, action: 'createContainer' });
  const containerData = await readJsonSafe(containerRes);
  const creationId = containerData?.id;

  const publishRes = await fetchImpl(`https://graph.facebook.com/v21.0/${userId}/media_publish`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader,
    },
    body: JSON.stringify({ creation_id: creationId }),
  });
  await ensureOkResponse(publishRes, { channelId: 'instagram_reels', env, authVars, action: 'publishMedia' });
  const publishData = await readJsonSafe(publishRes);
  return { providerId: publishData?.id || creationId || null, url: null };
}

const LIVE_ADAPTERS = Object.freeze({
  discord: dispatchDiscord,
  bluesky: dispatchBluesky,
  mastodon: dispatchMastodon,
  devto: dispatchDevto,
  hashnode: dispatchHashnode,
  github_releases: dispatchGithubReleases,
  github_discussions: dispatchGithubDiscussions,
  x: dispatchX,
  linkedin: dispatchLinkedIn,
  youtube_shorts: dispatchYouTubeShorts,
  tiktok: dispatchTikTok,
  instagram_reels: dispatchInstagramReels,
});

function writeSemiAutoFiles(outDir, channelId, { handoffMarkdown, handoffPayload }) {
  const handoffDir = path.join(path.resolve(outDir), 'handoff');
  fs.mkdirSync(handoffDir, { recursive: true });
  const markdownPath = path.join(handoffDir, `${channelId}.md`);
  const jsonPath = path.join(handoffDir, `${channelId}.json`);
  fs.writeFileSync(markdownPath, handoffMarkdown, 'utf8');
  fs.writeFileSync(jsonPath, JSON.stringify(handoffPayload, null, 2) + '\n', 'utf8');
  return { markdownPath, jsonPath };
}

export async function publishDraft({
  draft,
  dryRun = true,
  confirmLive = false,
  target,
  dispatchOptions,
  env = process.env,
  fetchImpl = globalThis.fetch,
  nowMs = Date.now(),
  outDir,
} = {}) {
  if (!draft || typeof draft !== 'object') {
    throw new TypeError('publishDraft requires a draft object');
  }

  if (dryRun !== false) {
    return {
      ok: true,
      mode: 'dry_run',
      channelId: draft.channelId,
      payloadPreview: buildPayloadPreview(draft, { target, dispatchOptions }),
    };
  }

  // Fail-closed pre-publish approval gate MUST execute before ANY side effect or credential check.
  const gate = assertCanPublishLive({
    draft,
    dryRun,
    confirmLive,
    nowMs,
    target,
    dispatchOptions,
  });

  if (draft.mechanism === 'semi_auto') {
    const { handoffMarkdown, handoffPayload } = renderSemiAutoHandoff(draft, {
      target: gate.target,
      dispatchOptions: gate.dispatchOptions,
    });
    const result = {
      ok: true,
      mode: 'semi_auto_pack',
      channelId: draft.channelId,
      handoffMarkdown,
      handoffPayload,
    };
    if (outDir) {
      result.files = writeSemiAutoFiles(outDir, draft.channelId, {
        handoffMarkdown,
        handoffPayload,
      });
    }
    return result;
  }

  const channelMeta = getChannel(draft.channelId);
  const authVars = channelMeta?.authEnvVars || draft.authEnvVars || [];
  const missingEnvVars = authVars.filter((key) => {
    const val = env?.[key];
    return typeof val !== 'string' || val.trim().length === 0;
  });
  if (missingEnvVars.length > 0) {
    const err = new Error(
      `Missing required credentials for "${draft.channelId}": ${missingEnvVars.join(', ')}`,
    );
    err.name = 'MissingCredentialsError';
    err.code = 'MISSING_CREDENTIALS';
    err.channelId = draft.channelId;
    err.missingEnvVars = missingEnvVars;
    throw err;
  }

  if (typeof fetchImpl !== 'function') {
    throw new Error(`No fetch implementation available for live dispatch to "${draft.channelId}"`);
  }

  const adapter = LIVE_ADAPTERS[draft.channelId];
  if (!adapter) {
    throw new Error(`No live publisher adapter registered for channel "${draft.channelId}"`);
  }

  const receiptData = await adapter({
    draft,
    dispatchOptions: gate.dispatchOptions,
    target: gate.target,
    env,
    fetchImpl,
    authVars,
  });

  return {
    ok: true,
    mode: 'live',
    channelId: draft.channelId,
    receipt: {
      channelId: draft.channelId,
      mechanism: draft.mechanism,
      target: gate.target,
      dispatchOptions: gate.dispatchOptions,
      contentHash: gate.contentHash,
      approvedBy: gate.approvedBy,
      providerId: receiptData?.providerId ?? null,
      url: receiptData?.url ?? null,
      dispatchedAt: new Date(nowMs).toISOString(),
    },
  };
}
