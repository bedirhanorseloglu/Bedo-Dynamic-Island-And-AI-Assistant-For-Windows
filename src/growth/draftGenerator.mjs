import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CHANNELS, getChannel } from './channels.mjs';
import { formatChannelDraft, validateCopyGuardrails } from './templates.mjs';
import { computeContentHash, normalizeDispatchOptions } from './approvalGate.mjs';

const DEFAULT_ROOT_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);
const DEFAULT_WEBSITE_URL =
  'https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/';
const DEFAULT_REPO_URL =
  'https://github.com/bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows';

function resolveRepoUrl(pkg) {
  const publishEntry = Array.isArray(pkg?.build?.publish) ? pkg.build.publish[0] : null;
  if (publishEntry?.owner && publishEntry?.repo) {
    return `https://github.com/${publishEntry.owner}/${publishEntry.repo}`;
  }
  return DEFAULT_REPO_URL;
}

export async function loadReleaseContext({ rootDir = DEFAULT_ROOT_DIR, version } = {}) {
  const resolvedRoot = path.resolve(rootDir);
  const pkgPath = path.join(resolvedRoot, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

  const releasesPath = path.join(resolvedRoot, 'src', 'releases', 'releasesData.mjs');
  const releasesModule = await import(pathToFileURL(path.resolve(releasesPath)).href);

  const requestedVersion = typeof version === 'string' && version.trim()
    ? version.trim().replace(/^v/i, '')
    : null;
  const targetVersion = requestedVersion || pkg.version || releasesModule.getLatestRelease?.()?.version || '1.0.14';

  const matched =
    releasesModule.getReleaseByVersion?.(targetVersion) ||
    (!requestedVersion ? releasesModule.getLatestRelease?.() : null);

  const repoUrl = resolveRepoUrl(pkg);
  const resolvedVersion = matched?.version || targetVersion;

  return {
    productName: pkg.productName || 'Bedo',
    description: pkg.description || 'Bedo - The Dynamic Island & AI Assistant for Windows',
    version: resolvedVersion,
    date: matched?.date || new Date().toISOString().slice(0, 10),
    headline: matched?.headline || {
      en: 'Smarter, more personal.',
      tr: 'Daha akıllı, daha kişisel.',
    },
    highlights: Array.isArray(matched?.highlights) ? matched.highlights : [],
    repoUrl,
    websiteUrl: DEFAULT_WEBSITE_URL,
    installerAssetName: `Bedo-Setup-${resolvedVersion}.exe`,
    releaseFoundInData: Boolean(matched),
  };
}

function runDraftGuardrails(draft, voiceMode) {
  const texts = [];
  for (const lang of ['en', 'tr']) {
    const variant = draft?.variants?.[lang];
    if (!variant) continue;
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

  const combined = texts.filter(Boolean).join('\n');
  return validateCopyGuardrails(combined, { voiceMode });
}

export async function generateCampaignBundle({
  rootDir = DEFAULT_ROOT_DIR,
  version,
  channelIds,
  campaignGoal = '',
  nowIso,
} = {}) {
  const release = await loadReleaseContext({ rootDir, version });
  const generatedAt = nowIso || new Date().toISOString();
  const dateSlug = generatedAt.slice(0, 10);
  const campaignId = `bedo-v${release.version}-${dateSlug}`;

  let selectedChannels;
  if (Array.isArray(channelIds) && channelIds.length > 0) {
    selectedChannels = channelIds.map((id) => {
      const ch = getChannel(id);
      if (!ch) {
        throw new Error(`Unknown growth channel id: "${id}"`);
      }
      return ch;
    });
  } else {
    selectedChannels = [...CHANNELS];
  }

  const drafts = selectedChannels.map((channel) => {
    const formatted = formatChannelDraft({
      channel,
      release,
      campaignGoal,
      baseUrl: release.websiteUrl,
      repoUrl: release.repoUrl,
    });

    const draftBase = {
      draftId: `${campaignId}:${channel.id}`,
      channelId: channel.id,
      channelName: channel.name,
      mechanism: channel.mechanism,
      livePublishSupported: channel.livePublishSupported,
      authEnvVars: [...channel.authEnvVars],
      primaryLanguage: formatted.primaryLanguage,
      supportedLanguages: [...formatted.supportedLanguages],
      variants: formatted.variants,
      mediaAssets: [...formatted.mediaAssets],
      target: null,
      dispatchOptions: normalizeDispatchOptions(formatted.dispatchOptions),
      operatorChecklist: [...formatted.operatorChecklist],
      rateLimit: channel.rateLimit,
      spamRisk: channel.spamRisk,
      sourceUrls: [...channel.sourceUrls],
      voiceMode: channel.voiceMode,
    };

    const guardrailCheck = runDraftGuardrails(draftBase, channel.voiceMode);
    const contentHash = computeContentHash(draftBase);

    return {
      ...draftBase,
      guardrailCheck,
      contentHash,
      status: 'draft',
      createdAt: generatedAt,
      approval: null,
    };
  });

  return {
    schemaVersion: 1,
    campaignId,
    version: release.version,
    primaryLanguage: 'en',
    supportedLanguages: ['en', 'tr'],
    generatedAt,
    release,
    drafts,
  };
}

export function renderPreviewMarkdown(bundle) {
  if (!bundle || !Array.isArray(bundle.drafts)) {
    throw new TypeError('renderPreviewMarkdown requires a campaign bundle');
  }

  const lines = [
    `# Bedo Growth Campaign Preview — v${bundle.version}`,
    '',
    `- **Campaign ID:** \`${bundle.campaignId}\``,
    `- **Generated At:** \`${bundle.generatedAt}\``,
    `- **Primary Language:** \`${bundle.primaryLanguage}\` (Supported: ${bundle.supportedLanguages.join(', ')})`,
    `- **Channels Prepared:** ${bundle.drafts.length}`,
    '- **Publish Policy:** Pre-publish human approval required. All items begin in `draft` status.',
    '',
    '---',
    '',
  ];

  for (const draft of bundle.drafts) {
    lines.push(`## ${draft.channelName} (\`${draft.channelId}\`)`);
    lines.push('');
    lines.push(`- **Status:** \`${draft.status}\` | **Mechanism:** \`${draft.mechanism}\` | **Spam Risk:** \`${draft.spamRisk}\``);
    lines.push(`- **Rate Limit:** ${draft.rateLimit?.summary || 'See channel policy'}`);
    lines.push(`- **Content Hash:** \`${draft.contentHash}\``);
    lines.push(`- **Guardrails:** ${draft.guardrailCheck?.ok ? 'PASS' : 'FAIL'}`);
    lines.push(`- **Approve Command:** \`node scripts/growth-studio.cjs approve --channel ${draft.channelId} --by <your-name>\``);
    lines.push('');
    lines.push('### English (`en` — Primary)');
    lines.push('');
    lines.push(`**Title:** ${draft.variants?.en?.title || ''}`);
    lines.push('');
    lines.push('```text');
    lines.push(draft.variants?.en?.body || '');
    lines.push('```');
    if (Array.isArray(draft.variants?.en?.threadParts) && draft.variants.en.threadParts.length > 1) {
      lines.push('');
      lines.push('**Thread Parts (`en`):**');
      draft.variants.en.threadParts.forEach((part, idx) => {
        lines.push(`${idx + 1}. ${part}`);
      });
    }
    lines.push('');
    lines.push('### Turkish (`tr` — Support)');
    lines.push('');
    lines.push(`**Başlık:** ${draft.variants?.tr?.title || ''}`);
    lines.push('');
    lines.push('```text');
    lines.push(draft.variants?.tr?.body || '');
    lines.push('```');
    lines.push('');
    lines.push('---');
    lines.push('');
  }

  return lines.join('\n');
}
