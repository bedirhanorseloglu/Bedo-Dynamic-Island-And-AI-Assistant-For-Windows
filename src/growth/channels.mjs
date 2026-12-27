/**
 * Verified distribution channel registry for Bedo Growth & Distribution Automation.
 *
 * Pure Node ESM module with zero external dependencies.
 * Every source URL, rate limit, policy risk, and constraint is grounded in official
 * platform documentation and Bedo's release/brand guidelines.
 */

function deepFreeze(value) {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  for (const key of Object.keys(value)) {
    deepFreeze(value[key]);
  }
  return Object.freeze(value);
}

const RAW_CHANNELS = [
  {
    id: 'github_releases',
    name: 'GitHub Releases',
    mechanism: 'api',
    livePublishSupported: true,
    authEnvVars: ['GITHUB_TOKEN', 'GITHUB_REPOSITORY'],
    rateLimit: {
      summary: '5,000 req/hr authenticated (1,000/hr in Actions GITHUB_TOKEN); 100 concurrent reqs; 80 content-creating req/min and 500/hr.',
      window: '1 hour',
      maxRequestsPerWindow: 5000,
      dailyCap: 120000,
      notes: 'Secondary limits cap content-creating mutations at 80/min and 500/hr.',
    },
    spamRisk: 'low',
    constraints: {
      maxChars: 125000,
      maxTitleChars: 255,
      supportsMedia: true,
      requiresMedia: false,
      requiresPublicMediaUrl: false,
      draftDefault: true,
    },
    audienceLang: { primary: 'en', secondary: ['tr'] },
    audienceProfile: {
      en: 'Windows power users, open-source contributors, and existing Bedo desktop installers checking auto-update changelogs.',
      tr: 'Mevcut Bedo masaüstü kullanıcıları, açık kaynak katkıcıları ve sürüm notlarını takip eden Windows ileri düzey kullanıcıları.',
    },
    bedoFit: {
      en: 'Primary distribution and electron-updater backbone serving Bedo-Setup-<version>.exe, latest.yml, and 1:1 release showcase GIFs.',
      tr: 'Bedo-Setup-<version>.exe, latest.yml ve 1:1 sürüm tanıtım GIF dosyalarını sunan ana dağıtım ve otomatik güncelleme merkezi.',
    },
    strategy: {
      en: 'Always create as a draft release first aligned with package.json releaseType: "draft". Publish bilingual English-first + Turkish release notes alongside Bedo-Setup-<version>.exe, latest.yml, and the 1:1 showcase GIF only after human sign-off.',
      tr: 'Sürümü önce package.json içindeki releaseType: "draft" ayarıyla uyumlu olarak taslak oluşturun. İnsan onayının ardından İngilizce öncelikli ve Türkçe çift dilli sürüm notlarını yükleyici, latest.yml ve 1:1 tanıtım GIF dosyasıyla birlikte yayınlayın.',
    },
    contentFormats: [
      'Bilingual Markdown release notes (English primary + Turkish section)',
      '1:1 real-app Dynamic Island showcase GIF (scripts/generate-release-gif.py)',
      'Signed/verified Windows installer binary (Bedo-Setup-<version>.exe + latest.yml)',
    ],
    riskMitigation: [
      'Keep releaseType: "draft" as default; require explicit allowUndraft approval after verifying binary and latest.yml checksums.',
      'Never auto-publish directly from CI or local scripts without Pre-Publish Human Approval Gate sign-off.',
      'Include zero decorative star emojis, AI clichés, or internal engineering jargon in user-facing release highlights.',
    ],
    sourceUrls: [
      'https://docs.github.com/en/rest/releases/releases',
      'https://docs.github.com/rest/using-the-rest-api/rate-limits-for-the-rest-api',
    ],
    voiceMode: 'technical_factual',
  },
  {
    id: 'github_discussions',
    name: 'GitHub Discussions',
    mechanism: 'api',
    livePublishSupported: true,
    authEnvVars: ['GITHUB_TOKEN', 'GITHUB_REPOSITORY', 'GITHUB_DISCUSSION_CATEGORY_ID'],
    rateLimit: {
      summary: 'Shares Core/GraphQL 5,000 req/hr and 900 pts/min limits, plus 80 content-creating req/min and 500/hr secondary limits.',
      window: '1 hour',
      maxRequestsPerWindow: 5000,
      dailyCap: 120000,
      notes: 'GraphQL mutations count toward both point budgets and secondary content-creation limits.',
    },
    spamRisk: 'low',
    constraints: {
      maxChars: 65536,
      maxTitleChars: 255,
      supportsMedia: true,
      requiresMedia: false,
      requiresPublicMediaUrl: false,
    },
    audienceLang: { primary: 'en', secondary: ['tr'] },
    audienceProfile: {
      en: 'GitHub stargazers, forkers, issue reporters, and early testers evaluating Bedo releases.',
      tr: 'GitHub üzerinden projeyi yıldızlayanlar, hata bildirenler ve yeni sürümleri test eden topluluk üyeleri.',
    },
    bedoFit: {
      en: 'Converts passive repository stargazers into active community testers and gathers structured feedback per release.',
      tr: 'Pasif GitHub takipçilerini aktif test kullanıcısına dönüştürür ve her sürüm için düzenli geri bildirim toplar.',
    },
    strategy: {
      en: 'Publish one focused Announcements thread per minor/major milestone in English with a concise Turkish summary and direct feedback questions rather than posting minor patch noise.',
      tr: 'Küçük yama gürültüsü oluşturmak yerine önemli sürümlerde Duyurular kategorisinde İngilizce ana metin, Türkçe özet ve net geri bildirim soruları içeren tek bir başlık açın.',
    },
    contentFormats: [
      'Release announcement thread with bilingual highlights and feedback prompts',
      '1:1 real-app showcase GIF or short demo clip link',
      'Community poll on upcoming Island layouts or Wardrobe outfits',
    ],
    riskMitigation: [
      'Limit announcements to one curated thread per significant release to avoid notification fatigue.',
      'Target only the repository Announcements category with explicit category ID validation.',
      'Respect GitHub GraphQL secondary rate limits by avoiding bulk comment/discussion loops.',
    ],
    sourceUrls: [
      'https://docs.github.com/en/graphql/guides/using-the-graphql-api-for-discussions',
      'https://docs.github.com/rest/using-the-rest-api/rate-limits-for-the-rest-api',
    ],
    voiceMode: 'technical_factual',
  },
  {
    id: 'winget',
    name: 'Windows Package Manager (winget-pkgs)',
    mechanism: 'semi_auto',
    livePublishSupported: false,
    authEnvVars: [],
    rateLimit: {
      summary: 'PR-based workflow on microsoft/winget-pkgs governed by GitHub API limits and Microsoft automated validation pipelines.',
      window: 'Per release PR',
      notes: 'Requires valid YAML manifest passing winget validate and Microsoft Store/WinGet bot checks.',
    },
    spamRisk: 'low',
    constraints: {
      maxChars: 8000,
      maxTitleChars: 128,
      supportsMedia: false,
      requiresMedia: false,
      requiresPublicMediaUrl: false,
    },
    audienceLang: { primary: 'en', secondary: ['tr'] },
    audienceProfile: {
      en: 'Windows 10 and 11 power users, IT tinkerers, and developers who discover and install desktop utilities via terminal.',
      tr: 'Uygulamaları doğrudan Windows terminalinden keşfedip kuran Windows 10/11 ileri düzey kullanıcıları ve geliştiriciler.',
    },
    bedoFit: {
      en: 'Highest-intent native Windows discovery channel allowing one-command installation once published in winget-pkgs.',
      tr: 'Yayınlandığında tek komutla kurulum sağlayarak Windows kullanıcılarına en yüksek niyetli keşif kanalını sunar.',
    },
    strategy: {
      en: 'Generate a version-matched YAML manifest from the published GitHub Release Bedo-Setup-<version>.exe SHA-256 checksum, run winget validate locally, and submit via semi-automatic PR handoff.',
      tr: 'Yayınlanan Bedo-Setup-<version>.exe dosyasının SHA-256 özetiyle sürüm uyumlu YAML manifesti üretin, yerelde winget validate doğrulamasından geçirip yarı otomatik PR paketiyle gönderin.',
    },
    contentFormats: [
      'Validated winget multi-file manifest (version, installer, defaultLocale en-US + tr-TR metadata)',
      'Release PR checklist with exact SHA-256 hash and silent NSIS flags',
    ],
    riskMitigation: [
      'Always verify the final published GitHub Release .exe URL and SHA-256 hash before opening a winget-pkgs PR.',
      'Run winget validate --manifest before submitting to prevent automated pipeline rejection.',
      'Never open duplicate PRs for the same version.',
    ],
    sourceUrls: [
      'https://learn.microsoft.com/windows/package-manager/package/create',
      'https://learn.microsoft.com/windows/package-manager/winget/validate',
      'https://github.com/microsoft/winget-create',
    ],
    voiceMode: 'technical_factual',
  },
  {
    id: 'reddit',
    name: 'Reddit',
    mechanism: 'semi_auto',
    livePublishSupported: false,
    authEnvVars: [],
    rateLimit: {
      summary: '100 QPM per approved OAuth client; self-service API tokens are restricted and require explicit pre-approval under Responsible Builder Policy.',
      window: '1 minute',
      maxRequestsPerWindow: 100,
      notes: 'Unapproved automated bots and self-promotion scripts violate Reddit Responsible Builder Policy.',
    },
    spamRisk: 'high',
    constraints: {
      maxChars: 40000,
      maxTitleChars: 300,
      supportsMedia: true,
      requiresMedia: false,
      requiresPublicMediaUrl: false,
    },
    audienceLang: { primary: 'en', secondary: ['tr'] },
    audienceProfile: {
      en: 'Windows customization, productivity, open-source, and local AI communities across r/Windows11, r/software, r/opensource, r/SideProject, and r/LocalLLaMA.',
      tr: 'Windows özelleştirme, verimlilik ve teknoloji toplulukları ile Türkiye merkezli teknoloji forum katılımcıları.',
    },
    bedoFit: {
      en: 'Strong organic demand for a native Windows Dynamic Island and hands-free desktop companion when shared authentically with a real screen recording.',
      tr: 'Gerçek ekran kaydı ve samimi yapımcı hikâyesiyle paylaşıldığında Windows için Dynamic Island ve sesli yardımcı konseptine yüksek organik ilgi sağlar.',
    },
    strategy: {
      en: 'Operate strictly as semi_auto human-submitted copy-packs tailored per subreddit rules. Share native video (docs/bedo-launch.mp4), space posts at least 24 hours apart across communities, and stay active answering questions.',
      tr: 'Her topluluğun kurallarına göre özelleştirilmiş yarı otomatik insan paylaşım paketleri kullanın. Yerel video kaydı ekleyin, topluluklar arası paylaşımları en az 24 saat aralıklı yapın ve yorumlarda aktif kalın.',
    },
    contentFormats: [
      'Native 1:1 desktop MP4 showcase (docs/bedo-launch.mp4)',
      'Subreddit-specific honest maker post with clear open-source context',
      '1:1 real-app GIF demonstrating Contextual Peek or Music Karaoke',
    ],
    riskMitigation: [
      'Never run unapproved posting bots or cross-post identical text across multiple subreddits simultaneously.',
      'Check each subreddit self-promotion day/flair rules (e.g., Showoff Saturday) before submitting.',
      'Disclose affiliation transparently and keep tone conversational without hype.',
    ],
    sourceUrls: [
      'https://support.reddithelp.com/hc/en-us/articles/42728983564564-Responsible-Builder-Policy',
      'https://support.reddithelp.com',
    ],
    voiceMode: 'apple_consumer',
  },
  {
    id: 'hacker_news',
    name: 'Hacker News (Show HN)',
    mechanism: 'semi_auto',
    livePublishSupported: false,
    authEnvVars: [],
    rateLimit: {
      summary: 'Official Firebase API is strictly read-only; no write API exists.',
      window: 'Human submission only',
      notes: 'Show HN submissions require direct human posting and authentic author engagement in comments.',
    },
    spamRisk: 'high',
    constraints: {
      maxChars: 10000,
      maxTitleChars: 80,
      supportsMedia: false,
      requiresMedia: false,
      requiresPublicMediaUrl: false,
    },
    audienceLang: { primary: 'en', secondary: ['tr'] },
    audienceProfile: {
      en: 'Engineers, desktop builders, indie founders, and early adopters reading Hacker News.',
      tr: 'Hacker News üzerinden yeni masaüstü araçlarını ve açık kaynak projeleri takip eden mühendisler ve bağımsız geliştiriciler.',
    },
    bedoFit: {
      en: 'High-leverage early adopter discovery when framed around real engineering craft: zero-FPS idle efficiency, Obsidian Liquid Glass, and local-first Windows integration.',
      tr: 'Sıfır FPS boşta verimlilik, masaüstü tasarımı ve yerel Windows uyumu gibi somut mühendislik detaylarıyla erken benimseyen geliştiricilere ulaşır.',
    },
    strategy: {
      en: 'Prepare a strictly semi_auto Show HN launch kit: factual "Show HN: Bedo – ..." title under 80 chars, direct link to open-source repo or downloadable build (no waitlist), and an honest technical maker comment.',
      tr: 'Tamamen yarı otomatik bir Show HN paketi hazırlayın: 80 karakterin altında sade bir başlık, bekleme listesi olmadan doğrudan indirilebilir açık kaynak bağlantı ve dürüst bir yapımcı yorumu ekleyin.',
    },
    contentFormats: [
      'Factual Show HN title (<= 80 characters, zero superlatives)',
      'First maker comment detailing what Bedo does, trade-offs, and architecture',
      'Live demo video link on the linked landing page or README',
    ],
    riskMitigation: [
      'Never automate HN submission or solicit upvotes anywhere (instant flagging/penalty risk).',
      'Avoid marketing buzzwords ("best", "revolutionary", "game-changer") in title and maker comment.',
      'Ensure Windows installer and source repo are immediately accessible without sign-up walls.',
    ],
    sourceUrls: [
      'https://news.ycombinator.com/showhn.html',
      'https://news.ycombinator.com/newsguidelines.html',
      'https://hacker-news.firebaseio.com/v0/',
    ],
    voiceMode: 'technical_factual',
  },
  {
    id: 'product_hunt',
    name: 'Product Hunt',
    mechanism: 'semi_auto',
    livePublishSupported: false,
    authEnvVars: [],
    rateLimit: {
      summary: 'GraphQL API v2 write scopes require explicit team approval (hello@producthunt.com); commercial automation is restricted without agreement.',
      window: '24h launch window (00:00–24:00 PT)',
      notes: 'Launches run on Pacific Time daily cycles and rely on curated media galleries and maker engagement.',
    },
    spamRisk: 'high',
    constraints: {
      maxChars: 260,
      maxTitleChars: 60,
      supportsMedia: true,
      requiresMedia: true,
      requiresPublicMediaUrl: false,
    },
    audienceLang: { primary: 'en', secondary: ['tr'] },
    audienceProfile: {
      en: 'Product makers, designers, productivity tool enthusiasts, and global indie software hunters.',
      tr: 'Yeni masaüstü ve yapay zekâ ürünlerini günlük olarak keşfeden tasarımcılar, üreticiler ve global teknoloji meraklıları.',
    },
    bedoFit: {
      en: 'Visual Liquid Glass aesthetics, Contextual Peek, and Bedo Buddy translate strongly in a curated gallery and launch film.',
      tr: 'Liquid Glass tasarımı, Anlık Peek ve Bedo Buddy özellikleri galeri görselleri ve tanıtım filmiyle yüksek etkileşim üretir.',
    },
    strategy: {
      en: 'Export a semi_auto launch kit for a 00:01 PT launch day: crisp 60-char tagline, 1:1 Obsidian Liquid Glass gallery frames, docs/bedo-launch.mp4 embed, and a warm maker comment inviting honest feedback — paired with a Turkish community announcement.',
      tr: 'Pasifik saatiyle 00:01 yayını için yarı otomatik lansman paketi hazırlayın: net slogan, 1:1 Liquid Glass galeri kareleri, tanıtım filmi ve geri bildirim isteyen yapımcı yorumu; paralelinde Türkçe topluluk duyurusu paylaşın.',
    },
    contentFormats: [
      '60-char tagline + 260-char product description',
      '1:1 launch film (docs/bedo-launch.mp4) + 4–6 high-DPI Island & Settings captures',
      'First maker comment (English primary + Turkish community share companion)',
    ],
    riskMitigation: [
      'Never ask for upvotes in posts, emails, or DMs — ask only for feedback and thoughts.',
      'Never use automated voting/comment scripts, which cause immediate leaderboard removal.',
      'Stage and verify all gallery assets and links before scheduling the 00:00 PT launch slot.',
    ],
    sourceUrls: [
      'https://api.producthunt.com/v2/docs',
    ],
    voiceMode: 'apple_consumer',
  },
  {
    id: 'discord',
    name: 'Discord (Release Webhooks)',
    mechanism: 'webhook',
    livePublishSupported: true,
    authEnvVars: ['DISCORD_WEBHOOK_URL'],
    rateLimit: {
      summary: 'Approximately 30 messages/min per channel webhook; 50 req/sec global IP cap; max 10 embeds, 6,000 total embed chars, 2,000 content chars.',
      window: '1 minute',
      maxRequestsPerWindow: 30,
      notes: 'Discord returns HTTP 400 when embed totals exceed 6,000 characters or 25 fields.',
    },
    spamRisk: 'medium',
    constraints: {
      maxChars: 2000,
      maxEmbedTotalChars: 6000,
      maxTitleChars: 256,
      supportsMedia: true,
      requiresMedia: false,
      requiresPublicMediaUrl: false,
    },
    audienceLang: { primary: 'en', secondary: ['tr'] },
    audienceProfile: {
      en: 'Owned Bedo community members, Windows desktop customizers, and partner open-source Discord servers.',
      tr: 'Bedo topluluk sunucusu üyeleri, Windows masaüstü özelleştirme meraklıları ve Türkçe teknoloji toplulukları.',
    },
    bedoFit: {
      en: 'Instant release notifications with bilingual highlights, direct download link, and visual GIF preview inside community channels.',
      tr: 'Topluluk kanallarına çift dilli yenilik özetini, doğrudan indirme bağlantısını ve 1:1 GIF önizlemesini anında ulaştırır.',
    },
    strategy: {
      en: 'Send a single approved rich embed to the owned announcements webhook per release containing English highlights first, a concise Turkish block, and direct links to the release and showcase.',
      tr: 'Her sürümde yalnızca izinli duyuru webhook kanalına tek bir zengin kart gönderin; üstte İngilizce özeti, altında Türkçe özeti ve indirme bağlantısını paylaşın.',
    },
    contentFormats: [
      'Structured Discord webhook embed (within 2,000 content / 6,000 embed char caps)',
      '1:1 showcase GIF preview link and GitHub Release download button URL',
    ],
    riskMitigation: [
      'Post only to owned or explicitly opted-in partner webhooks; never spam third-party servers.',
      'Enforce strict character-count validation (< 2,000 content, < 6,000 total embed chars) before dispatch.',
      'Honor Discord X-RateLimit-Reset-After headers and never blind-retry non-idempotent POSTs.',
    ],
    sourceUrls: [
      'https://discord.com/developers/docs/resources/webhook',
    ],
    voiceMode: 'apple_consumer',
  },
  {
    id: 'bluesky',
    name: 'Bluesky (AT Protocol)',
    mechanism: 'api',
    livePublishSupported: true,
    authEnvVars: ['BLUESKY_HANDLE', 'BLUESKY_APP_PASSWORD'],
    rateLimit: {
      summary: 'Points budget: 5,000 pts/hr & 35,000 pts/day (CREATE = 3 pts, ~1,666 creates/hr); createSession capped at 30/5min and 300/day; blobs max 50 MB.',
      window: '1 hour / 24 hours',
      maxRequestsPerWindow: 1666,
      dailyCap: 11666,
      notes: 'Uses app password authentication via com.atproto.server.createSession and repo createRecord.',
    },
    spamRisk: 'medium',
    constraints: {
      maxChars: 300,
      supportsMedia: true,
      requiresMedia: false,
      requiresPublicMediaUrl: false,
    },
    audienceLang: { primary: 'en', secondary: ['tr'] },
    audienceProfile: {
      en: 'Open-source builders, desktop app designers, indie developers, and tech enthusiasts on the AT Protocol network.',
      tr: 'Açık kaynak geliştiricileri, arayüz tasarımcıları ve bağımsız yazılım takipçileri.',
    },
    bedoFit: {
      en: 'High organic appreciation for visual craft, Apple-inspired UI motion, and transparent open-source Windows tooling.',
      tr: 'Akıcı arayüz animasyonları ve açık kaynak Windows araçları için organik etkileşimi yüksek bir platformdur.',
    },
    strategy: {
      en: 'Publish one concise 300-grapheme English release post (or short 2-post thread) with descriptive alt-text and a 1:1 Dynamic Island clip/GIF, plus an approved Turkish companion post.',
      tr: '300 karakter sınırına uygun sade bir İngilizce paylaşım (veya 2 parçalı seri) ile 1:1 Ada görseli/GIF paylaşın; onaylı Türkçe eşlikçi gönderiyi de ayrı veya yanıt olarak ekleyin.',
    },
    contentFormats: [
      '300-grapheme release announcement + optional 2-part thread',
      '1:1 real-app showcase GIF or crisp PNG with descriptive alt-text',
      'Turkish companion post for TR tech community',
    ],
    riskMitigation: [
      'Use scoped App Passwords via environment variables instead of main account passwords.',
      'Always include accurate alt-text and stay well below daily createSession/createRecord ceilings.',
      'Require human approval before posting to prevent duplicate release threads.',
    ],
    sourceUrls: [
      'https://docs.bsky.app/docs/api/com-atproto-repo-create-record',
      'https://docs.bsky.app/docs/advanced-guides/rate-limits',
    ],
    voiceMode: 'apple_consumer',
  },
  {
    id: 'mastodon',
    name: 'Mastodon (Fediverse)',
    mechanism: 'api',
    livePublishSupported: true,
    authEnvVars: ['MASTODON_INSTANCE', 'MASTODON_ACCESS_TOKEN'],
    rateLimit: {
      summary: 'Default 300 requests/5 min per account & IP; POST /api/v1/media and status deletes capped at 30/30 min (instance-configurable).',
      window: '5 minutes',
      maxRequestsPerWindow: 300,
      notes: 'Individual instances can set tighter media upload or status limits.',
    },
    spamRisk: 'medium',
    constraints: {
      maxChars: 500,
      supportsMedia: true,
      requiresMedia: false,
      requiresPublicMediaUrl: false,
    },
    audienceLang: { primary: 'en', secondary: ['tr'] },
    audienceProfile: {
      en: 'Privacy-conscious developers, open-source advocates, and Windows/desktop enthusiasts across Fediverse instances.',
      tr: 'Gizliliğe önem veren açık kaynak kullanıcıları ve Fediverse üzerindeki yazılım meraklıları.',
    },
    bedoFit: {
      en: 'Resonates strongly with Bedo’s open-source codebase, local-first options, and 0-FPS idle efficiency story.',
      tr: 'Bedo’nun açık kaynak yapısı ve sistem dostu verimlilik hikâyesi Fediverse kültürüyle doğrudan örtüşür.',
    },
    strategy: {
      en: 'Post a clean 500-char English release toot with #Windows and #OpenSource tags, accessibility alt-text, and a direct repo/release link, plus an optional Turkish post with explicit language tag.',
      tr: '500 karakter sınırında #Windows ve #OpenSource etiketli, alt-metin açıklamalı İngilizce gönderi paylaşın; Türkçe varyantı da uygun dil etiketiyle sunun.',
    },
    contentFormats: [
      '500-char Fediverse status with language tag (en / tr) and 2–3 relevant hashtags',
      '1:1 real-app showcase GIF or PNG with accessibility description',
    ],
    riskMitigation: [
      'Avoid aggressive promotional phrasing; Fediverse moderators flag hype-heavy corporate automation.',
      'Respect per-instance 500-char and 30/30min media rate limits.',
      'Never post identical back-to-back statuses without human review.',
    ],
    sourceUrls: [
      'https://docs.joinmastodon.org/methods/statuses/',
      'https://docs.joinmastodon.org/api/rate-limits/',
    ],
    voiceMode: 'apple_consumer',
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    mechanism: 'api',
    livePublishSupported: true,
    authEnvVars: ['X_BEARER_TOKEN'],
    rateLimit: {
      summary: 'Pay-per-use credit model ($0.015/post without URL, $0.200/post with URL); 15-min & 24-hr rolling per-endpoint caps.',
      window: '15 minutes / 24 hours',
      notes: 'Posts containing external URLs incur ~13x higher API cost ($0.200 vs $0.015) and can face lower organic reach.',
    },
    spamRisk: 'high',
    constraints: {
      maxChars: 280,
      supportsMedia: true,
      requiresMedia: false,
      requiresPublicMediaUrl: false,
    },
    audienceLang: { primary: 'en', secondary: ['tr'] },
    audienceProfile: {
      en: 'Global tech, AI, design, and Windows setup creators alongside a highly active Turkish tech Twitter community.',
      tr: 'Global teknoloji/tasarım takipçileri ile Türkiye’deki aktif yapay zekâ ve masaüstü yazılım topluluğu.',
    },
    bedoFit: {
      en: 'Highest viral visual discovery potential for 15–30s Dynamic Island demos, Music ambient glow, and Contextual Peek.',
      tr: '15-30 saniyelik Dynamic Island, müzik ortam ışığı ve Anlık Peek videoları için en yüksek viral keşif potansiyeline sahip kanal.',
    },
    strategy: {
      en: 'Keep the primary post under 280 chars with zero external links ($0.015 tier) paired with a native 1:1 video/GIF. Place the GitHub/website link in an approved self-reply or publish a separate Turkish showcase post.',
      tr: 'Ana gönderiyi bağlantısız ve 280 karakterin altında tutup ($0.015 katmanı) yerel 1:1 video/GIF ile paylaşın. Bağlantıyı onaylı alt yanıta bırakın ve Türkçe topluluk için ayrı bir paylaşım varyantı hazırlayın.',
    },
    contentFormats: [
      'Short Apple-style hook (<= 280 chars, no URL in main post) + native 1:1 MP4/GIF',
      'Optional approved self-reply with download link',
      'Turkish community showcase post with localized video captions',
    ],
    riskMitigation: [
      'Separate link placement from the main media post to avoid $0.200/post URL surcharge and link throttling.',
      'Strict cadence cap and human approval to avoid automated-spam suspension.',
      'Never post identical back-to-back tweets; wait for explicit approval per release/feature highlight.',
    ],
    sourceUrls: [
      'https://docs.x.com/x-api/fundamentals/rate-limits',
    ],
    voiceMode: 'apple_consumer',
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    mechanism: 'api',
    livePublishSupported: true,
    authEnvVars: ['LINKEDIN_ACCESS_TOKEN', 'LINKEDIN_AUTHOR_URN'],
    rateLimit: {
      summary: 'Rolling 24-hr application and member quotas resetting midnight UTC (exact limits shown in LinkedIn Developer Portal Analytics).',
      window: '24 hours (midnight UTC)',
      notes: 'Requires Linkedin-Version and X-Restli-Protocol-Version: 2.0.0 headers with w_member_social or w_organization_social scope.',
    },
    spamRisk: 'medium',
    constraints: {
      maxChars: 3000,
      supportsMedia: true,
      requiresMedia: false,
      requiresPublicMediaUrl: false,
    },
    audienceLang: { primary: 'en', secondary: ['tr'] },
    audienceProfile: {
      en: 'Software engineers, product designers, AI builders, and Turkish/global tech professionals.',
      tr: 'Yazılım mühendisleri, ürün tasarımcıları ve Türkiye/global teknoloji ekosistemi profesyonelleri.',
    },
    bedoFit: {
      en: 'Highlights product craft, thoughtful Windows UX design, and founder storytelling around building Bedo.',
      tr: 'Ürün işçiliği, Windows arayüz tasarımı ve Bedo’nun yapım hikâyesiyle profesyonel ağlarda güçlü karşılık bulur.',
    },
    strategy: {
      en: 'Publish only on milestone releases or major feature stories using a crisp founder-craft narrative in English (plus a Turkish variant), accompanied by docs/bedo-launch.mp4 or 1:1 visual captures.',
      tr: 'Yalnızca büyük sürüm veya ürün hikâyelerinde İngilizce ana metin (ve Türkçe varyant) ile kurucu bakış açısından sade bir anlatım ve 1:1 video/görsel paylaşın.',
    },
    contentFormats: [
      'Milestone product story (600–1,300 chars) + 1:1 launch video',
      'Before/after UX design reflection with real Dynamic Island visuals',
    ],
    riskMitigation: [
      'Keep cadence to milestone launches so feed algorithms do not suppress repetitive promotional posts.',
      'Validate required headers (Linkedin-Version, X-Restli-Protocol-Version: 2.0.0) and URN format before dispatch.',
      'Require explicit human approval on author URN (member vs organization) before live post.',
    ],
    sourceUrls: [
      'https://learn.microsoft.com/linkedin/marketing/community-management/shares/posts-api',
      'https://learn.microsoft.com/linkedin/consumer/integrations/self-serve/share-on-linkedin',
    ],
    voiceMode: 'apple_consumer',
  },
  {
    id: 'devto',
    name: 'DEV Community (Forem)',
    mechanism: 'api',
    livePublishSupported: true,
    authEnvVars: ['DEVTO_API_KEY'],
    rateLimit: {
      summary: 'POST /api/articles capped at 10 req/30s; PUT /api/articles/:id capped at 30 req/30s; requires Accept: application/vnd.forem.api-v1+json.',
      window: '30 seconds',
      maxRequestsPerWindow: 10,
      notes: 'Defaulting published: false creates a safe server-side draft for human inspection in the DEV dashboard.',
    },
    spamRisk: 'medium',
    constraints: {
      maxChars: 100000,
      maxTitleChars: 128,
      supportsMedia: true,
      requiresMedia: false,
      requiresPublicMediaUrl: true,
      draftDefault: true,
    },
    audienceLang: { primary: 'en', secondary: ['tr'] },
    audienceProfile: {
      en: 'Web, Electron, React, and AI developers looking for deep-dive architectural tutorials and open-source case studies.',
      tr: 'Masaüstü arayüz mimarisi, performans ve yapay zekâ entegrasyonları hakkında teknik vaka incelemesi okuyan geliştiriciler.',
    },
    bedoFit: {
      en: 'Ideal long-form SEO channel for tutorials such as zero-FPS Electron rendering, spring-physics Island morphing, and Windows SMTC integration.',
      tr: 'Sıfır FPS verimlilik, dinamik ada animasyonları ve Windows entegrasyonu gibi uzun soluklu teknik yazılar için ideal SEO kanalıdır.',
    },
    strategy: {
      en: 'Default to published: false (draft) on API push so the author can preview formatting and cover images in DEV before approving publication. Include canonical_url when syndicating.',
      tr: 'API gönderiminde varsayılan olarak published: false (taslak) kullanın; yazar DEV panelinde biçimlendirmeyi ve kapak görselini doğruladıktan sonra yayınlasın. Çapraz yayınlarda canonical_url ekleyin.',
    },
    contentFormats: [
      'Deep-dive technical tutorial (1,200–2,500 words, English primary + Turkish companion summary/link)',
      'Release architecture walkthrough with embedded 1:1 GIFs',
    ],
    riskMitigation: [
      'Never publish short promotional blurbs as articles; deliver genuine technical depth and code insights.',
      'Default published: false unless explicitly approved with published: true.',
      'Respect 10 req/30s POST limit and set canonical_url to avoid duplicate-SEO penalties.',
    ],
    sourceUrls: [
      'https://developers.forem.com/api/v1',
    ],
    voiceMode: 'technical_factual',
  },
  {
    id: 'hashnode',
    name: 'Hashnode',
    mechanism: 'api',
    livePublishSupported: true,
    authEnvVars: ['HASHNODE_TOKEN', 'HASHNODE_PUBLICATION_ID'],
    rateLimit: {
      summary: 'GraphQL endpoint https://gql.hashnode.com applies backend request-rate throttling (HTTP 429) and pagination/query-depth operational bounds (no fixed public numeric quota table published).',
      window: 'Rolling per-token',
      notes: 'Uses Personal Access Token in Authorization header; supports createDraft and publishPost mutations with originalArticleURL.',
    },
    spamRisk: 'medium',
    constraints: {
      maxChars: 100000,
      maxTitleChars: 150,
      supportsMedia: true,
      requiresMedia: false,
      requiresPublicMediaUrl: true,
      draftDefault: true,
    },
    audienceLang: { primary: 'en', secondary: ['tr'] },
    audienceProfile: {
      en: 'Developer blog readers, newsletter subscribers, and engineering teams discovering desktop/AI engineering posts.',
      tr: 'Geliştirici bloglarını ve teknik bültenleri takip eden yazılım mühendisleri.',
    },
    bedoFit: {
      en: 'Complements DEV Community with developer-friendly newsletter distribution and clean canonical syndication.',
      tr: 'Geliştirici bülteni ve kanonik bağlantı desteğiyle DEV Community yazılarını SEO açısından güçlendirir.',
    },
    strategy: {
      en: 'Push as a draft via createDraft by default, set originalArticleURL to the primary Bedo docs or DEV article for SEO hygiene, and publish only on approved major tutorials in English with a Turkish companion edition.',
      tr: 'Varsayılan olarak createDraft ile taslak oluşturun, SEO için originalArticleURL alanını birincil yazıya bağlayın ve yalnızca onaylı teknik yazıları yayınlayın.',
    },
    contentFormats: [
      'Engineering deep-dive blog post with canonical originalArticleURL',
      'Turkish companion developer blog post',
    ],
    riskMitigation: [
      'Always set originalArticleURL when cross-posting to avoid duplicate content penalties.',
      'Default to draft creation unless explicitly approved with published: true.',
      'Handle HTTP 429 throttling cleanly without automated retry loops.',
    ],
    sourceUrls: [
      'https://apidocs.hashnode.com/',
    ],
    voiceMode: 'technical_factual',
  },
  {
    id: 'youtube_shorts',
    name: 'YouTube Shorts',
    mechanism: 'api',
    livePublishSupported: true,
    authEnvVars: ['YOUTUBE_OAUTH_ACCESS_TOKEN'],
    rateLimit: {
      summary: 'Default videos.insert quota allows ~100 uploads/day (1,600 units/upload inside 10,000 units/day default project quota, resetting midnight PT); requires OAuth 2.0 youtube.upload (service accounts unsupported).',
      window: '24 hours (midnight PT)',
      dailyCap: 100,
      notes: 'Exceeding default quota or opening OAuth consent to >100 external users requires a Google API Compliance Audit.',
    },
    spamRisk: 'medium',
    constraints: {
      maxChars: 5000,
      maxTitleChars: 100,
      supportsMedia: true,
      requiresMedia: true,
      requiresPublicMediaUrl: false,
      privacyDefault: 'private',
    },
    audienceLang: { primary: 'en', secondary: ['tr'] },
    audienceProfile: {
      en: 'Broad Windows users, desk-setup enthusiasts, and AI tool explorers discovering 15–45s vertical demos.',
      tr: 'Kısa dikey videolarla Windows ipuçları, masaüstü kurulumları ve yapay zekâ araçları keşfeden geniş izleyici kitlesi.',
    },
    bedoFit: {
      en: 'Evergreen search + Shorts feed discovery for "Dynamic Island for Windows", voice assistant commands, and Music Karaoke.',
      tr: '"Windows için Dynamic Island", sesli komutlar ve Müzik Karaoke demoları için uzun ömürlü arama ve Shorts keşfi sağlar.',
    },
    strategy: {
      en: 'Use channel-owner OAuth 2.0 with privacyStatus: "private" by default for staging (or export a semi_auto upload pack when OAuth/video file is absent). Require explicit approval before switching privacyStatus to "public".',
      tr: 'Kanal sahibi OAuth 2.0 belirteciyle varsayılan olarak "private" taslak yükleyin (veya belirteç/video yoksa yarı otomatik yükleme paketi üretin). Herkese açık yayın için açık onay şart koşun.',
    },
    contentFormats: [
      '9:16 vertical 15–45s screen demo showcasing real Dynamic Island interactions',
      'English primary cut + Turkish subtitle/dubbed Shorts variant',
    ],
    riskMitigation: [
      'Use channel-owner OAuth only; service accounts are rejected by YouTube Data API v3.',
      'Default privacyStatus to "private" unless explicitly approved for "unlisted" or "public".',
      'Fallback cleanly to a ready-to-upload metadata pack if video media or OAuth credentials are unavailable.',
    ],
    sourceUrls: [
      'https://developers.google.com/youtube/v3/docs/videos/insert',
      'https://developers.google.com/youtube/v3/guides/implementation/videos',
    ],
    voiceMode: 'apple_consumer',
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    mechanism: 'api',
    livePublishSupported: true,
    authEnvVars: ['TIKTOK_ACCESS_TOKEN'],
    rateLimit: {
      summary: 'Content Posting API init capped at 6 req/min per user token (Creator Info 20/min, Status 30/min, ~15 posts/day/creator); unaudited apps are restricted to SELF_ONLY (private) and max 5 users/24h.',
      window: '1 minute / 24 hours',
      maxRequestsPerWindow: 6,
      dailyCap: 15,
      notes: 'Direct PUBLIC_TO_EVERYONE posting is blocked by TikTok until the app passes TikTok API UX Review & Audit.',
    },
    spamRisk: 'high',
    constraints: {
      maxChars: 2200,
      supportsMedia: true,
      requiresMedia: true,
      requiresPublicMediaUrl: true,
      privacyDefault: 'SELF_ONLY',
    },
    audienceLang: { primary: 'en', secondary: ['tr'] },
    audienceProfile: {
      en: 'High-reach Windows personalization, PC setup, and AI productivity creators in English and Turkish.',
      tr: 'PC masaüstü özelleştirme ve pratik yapay zekâ araçlarına ilgi duyan yüksek erişimli Türkçe ve global kısa video kitlesi.',
    },
    bedoFit: {
      en: 'Instant visual hook ("Dynamic Island on Windows") drives rapid organic shares when paired with real screen motion.',
      tr: 'İlk 2 saniyede dikkat çeken "Windows üzerinde Dynamic Island" görselliğiyle yüksek organik paylaşım potansiyeli taşır.',
    },
    strategy: {
      en: 'Default to SELF_ONLY (private) or TikTok Inbox draft mode (video.upload) so the creator reviews music/captions inside the TikTok app before tapping Post; export semi_auto pack if public video URL is absent.',
      tr: 'Varsayılan olarak SELF_ONLY (gizli) veya TikTok Gelen Kutusu taslak modunu kullanın; böylece üretici TikTok uygulamasında son kontrolü yapıp paylaşsın. Açık video URL yoksa yarı otomatik paket üretin.',
    },
    contentFormats: [
      '9:16 15–30s real-app Island + Music Karaoke + Bedo Buddy hook clip',
      'English primary caption + Turkish localized hook/caption variant',
    ],
    riskMitigation: [
      'Never pre-select PUBLIC_TO_EVERYONE in unaudited apps (violates TikTok API UX audit rules).',
      'Respect 6 req/min init limit and ~15 posts/day/creator threshold.',
      'Fall back gracefully to semi_auto creator pack when public MP4 URL or UX-audited token is unavailable.',
    ],
    sourceUrls: [
      'https://developers.tiktok.com/doc/content-posting-api-overview',
    ],
    voiceMode: 'apple_consumer',
  },
  {
    id: 'instagram_reels',
    name: 'Instagram Reels',
    mechanism: 'api',
    livePublishSupported: true,
    authEnvVars: ['INSTAGRAM_ACCESS_TOKEN', 'INSTAGRAM_USER_ID'],
    rateLimit: {
      summary: 'Dynamic GET /{ig-user-id}/content_publishing_limit?fields=config,quota_usage: standard quota_total is 50 posts per 24h (86400s) rolling window (select docs cite up to 100; read config.quota_total dynamically); Graph API scales with 4800 * impressions.',
      window: '24 hours (86400s rolling)',
      dailyCap: 50,
      notes: 'Requires Business or Creator account and a publicly reachable MP4 video_url for container creation before media_publish.',
    },
    spamRisk: 'medium',
    constraints: {
      maxChars: 2200,
      supportsMedia: true,
      requiresMedia: true,
      requiresPublicMediaUrl: true,
    },
    audienceLang: { primary: 'en', secondary: ['tr'] },
    audienceProfile: {
      en: 'Design-forward Windows users, setup photography/Reels audiences, and Turkish tech/lifestyle followers.',
      tr: 'Masaüstü düzeni, tasarım ve üretkenlik Reels içeriklerini takip eden Türkçe ve İngilizce izleyiciler.',
    },
    bedoFit: {
      en: 'Obsidian Liquid Glass, album-art ambient glow, and Light Theme aesthetics align naturally with Instagram visual feeds.',
      tr: 'Obsidian Liquid Glass, albüm kapağına göre değişen ortam ışığı ve Açık Tema estetiği Instagram akışına doğrudan uyar.',
    },
    strategy: {
      en: 'Query GET /{ig-user-id}/content_publishing_limit first, verify quota_usage < config.quota_total, stage the container with a public release MP4 URL (docs/bedo-launch.mp4), and publish only after explicit approval.',
      tr: 'Önce content_publishing_limit uç noktasından kalan kotayı doğrulayın, herkese açık MP4 bağlantısıyla medya kapsayıcısını hazırlayın ve yalnızca açık onay sonrası yayınlayın.',
    },
    contentFormats: [
      '9:16 Reels video showcasing Obsidian Liquid Glass and Music ambient glow',
      'Bilingual English primary caption + Turkish companion Reels caption',
    ],
    riskMitigation: [
      'Always read config.quota_total dynamically from content_publishing_limit before creating media containers.',
      'Require a verified public MP4 URL or fall back to semi_auto pack without making broken API calls.',
      'Avoid reposting identical Reels within short windows to protect account reach.',
    ],
    sourceUrls: [
      'https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/content-publishing',
      'https://developers.facebook.com/docs/instagram-api/guides/content-publishing',
    ],
    voiceMode: 'apple_consumer',
  },
  {
    id: 'alternativeto',
    name: 'AlternativeTo',
    mechanism: 'semi_auto',
    livePublishSupported: false,
    authEnvVars: [],
    rateLimit: {
      summary: 'Manual community and moderator review queue; requires verified email account and duplicate-listing check.',
      window: 'Per major release / listing update',
      notes: 'Submissions are reviewed manually; duplicate product entries are rejected.',
    },
    spamRisk: 'low',
    constraints: {
      maxChars: 2000,
      maxTitleChars: 100,
      supportsMedia: true,
      requiresMedia: false,
      requiresPublicMediaUrl: false,
    },
    audienceLang: { primary: 'en', secondary: ['tr'] },
    audienceProfile: {
      en: 'Users actively searching for free, open-source Windows alternatives to Dynamic Island utilities, Spotlight launchers, and desktop AI companions.',
      tr: 'Windows için ücretsiz ve açık kaynak masaüstü yardımcı alternatifleri arayan kullanıcılar.',
    },
    bedoFit: {
      en: 'Captures evergreen high-intent search traffic ("Dynamic Island for Windows alternative", "Windows AI companion").',
      tr: '"Windows için Dynamic Island alternatifi" gibi yüksek niyetli arama trafiğini kalıcı olarak çeker.',
    },
    strategy: {
      en: 'Maintain one accurate listing via semi_auto update dossier: verified tags (Windows, Open Source, AI Assistant), accurate license, 1:1 screenshots, and concise Apple-style overview.',
      tr: 'Tek ve güncel bir ürün kaydını yarı otomatik güncelleme dosyasıyla yönetin: doğru etiketler, açık kaynak lisansı, 1:1 ekran görüntüleri ve sade İngilizce tanıtım metni (Türkçe özet notuyla).',
    },
    contentFormats: [
      'Verified listing update dossier (tags, platform, license, release URL)',
      '1:1 real-app screenshots (Dynamic Island home, Music, Settings)',
    ],
    riskMitigation: [
      'Check for an existing Bedo listing before submitting to avoid duplicate-entry rejection.',
      'Only tag direct, accurate competitor/category equivalents.',
      'Keep listing factual and free of exaggerated claims.',
    ],
    sourceUrls: [
      'https://alternativeto.net/faq/',
    ],
    voiceMode: 'apple_consumer',
  },
  {
    id: 'softpedia',
    name: 'Softpedia',
    mechanism: 'semi_auto',
    livePublishSupported: false,
    authEnvVars: [],
    rateLimit: {
      summary: 'Manual editorial and security-scan review queue; requires a live direct .exe download URL and clean binary scan.',
      window: 'Per stable release',
      notes: 'Softpedia editors test and virus-scan submitted installers before updating download pages.',
    },
    spamRisk: 'low',
    constraints: {
      maxChars: 3000,
      maxTitleChars: 120,
      supportsMedia: true,
      requiresMedia: false,
      requiresPublicMediaUrl: true,
    },
    audienceLang: { primary: 'en', secondary: ['tr'] },
    audienceProfile: {
      en: 'Mainstream Windows desktop software downloaders seeking editor-verified, malware-scanned installers.',
      tr: 'Güvenlik taramasından geçmiş, editör onaylı Windows masaüstü kurulum dosyalarını arayan kullanıcılar.',
    },
    bedoFit: {
      en: 'Adds third-party editorial credibility and long-tail search visibility for Bedo-Setup-<version>.exe.',
      tr: 'Bedo-Setup-<version>.exe için üçüncü taraf editör güvenilirliği ve uzun vadeli arama görünürlüğü sağlar.',
    },
    strategy: {
      en: 'Export a semi_auto submission dossier after the GitHub Release binary is live, containing the direct Bedo-Setup-<version>.exe URL, clean bilingual changelog summary, and 1:1 screenshots.',
      tr: 'GitHub Release yükleyicisi yayınlandıktan sonra doğrudan .exe indirme bağlantısı, sade sürüm özeti ve 1:1 ekran görüntülerini içeren yarı otomatik başvuru dosyasını gönderin.',
    },
    contentFormats: [
      'Editorial submission dossier (product metadata, direct .exe URL, clean changelog)',
      '1:1 real-app screenshots for Softpedia software gallery',
    ],
    riskMitigation: [
      'Never submit before the GitHub Release installer is published and downloadable.',
      'Ensure version number in package.json, installer filename, and changelog match 1:1.',
      'Avoid promotional superlatives in editorial descriptions.',
    ],
    sourceUrls: [
      'https://win.softpedia.com/contact_submit.shtml',
    ],
    voiceMode: 'apple_consumer',
  },
];

export const CHANNELS = deepFreeze(RAW_CHANNELS);

export function getChannel(id) {
  if (typeof id !== 'string' || !id.trim()) {
    return null;
  }
  const normalized = id.trim();
  return CHANNELS.find((channel) => channel.id === normalized) || null;
}

export function listChannels({ mechanism, liveOnly } = {}) {
  return CHANNELS.filter((channel) => {
    if (mechanism && channel.mechanism !== mechanism) {
      return false;
    }
    if (liveOnly === true && !channel.livePublishSupported) {
      return false;
    }
    if (liveOnly === false && channel.livePublishSupported) {
      return false;
    }
    return true;
  });
}
