const DEFAULT_BASE_URL =
  'https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/';
const DEFAULT_REPO_URL =
  'https://github.com/bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows';

export const FORBIDDEN_SPARKLE_PATTERN = /(?:✨|\u2728|<Sparkles\b|\bSparkles\b)/i;

export const CONSUMER_JARGON_TERMS = Object.freeze([
  'API',
  'APIs',
  'webhook',
  'protocol',
  'UIA',
  'OCR',
  'RRF',
  'SSE',
  'UTF-8',
  'DPI',
  'IPC',
  'SQLite',
  'fallback chain',
  'Electron',
  'PowerShell',
  'win32',
  '.cjs',
  '.mjs',
  '.pyc',
]);

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildJargonRegex(term) {
  if (term.startsWith('.')) {
    return new RegExp(`(?:^|[\\s(\\[\\"'\\\`/,])${escapeRegex(term)}(?=$|[\\s)\\]\\"'\\\`.,;:/])`, 'i');
  }
  return new RegExp(`\\b${escapeRegex(term)}\\b`, 'i');
}

const JARGON_CHECKS = CONSUMER_JARGON_TERMS.map((term) => ({
  term,
  regex: buildJargonRegex(term),
}));

export function validateCopyGuardrails(text, { voiceMode = 'apple_consumer' } = {}) {
  const input = typeof text === 'string' ? text : '';
  const violations = [];

  const sparkleMatch = input.match(FORBIDDEN_SPARKLE_PATTERN);
  if (sparkleMatch) {
    violations.push({
      code: 'FORBIDDEN_SPARKLE',
      match: sparkleMatch[0],
      message: `Forbidden sparkle decoration "${sparkleMatch[0]}" detected`,
    });
  }

  if (voiceMode === 'apple_consumer') {
    for (const { term, regex } of JARGON_CHECKS) {
      const m = input.match(regex);
      if (m) {
        violations.push({
          code: 'CONSUMER_JARGON',
          match: term,
          message: `Engineering jargon "${term}" is not allowed in apple_consumer copy`,
        });
      }
    }
  }

  return {
    ok: violations.length === 0,
    violations,
  };
}

export function sanitizeCopy(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/[\u2728✨]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function countGraphemes(text) {
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const seg = new Intl.Segmenter('en', { granularity: 'grapheme' });
    let count = 0;
    for (const _ of seg.segment(text)) count += 1;
    return count;
  }
  return Array.from(text).length;
}

function truncateToMaxGraphemes(text, maxChars) {
  const clean = sanitizeCopy(text);
  if (!maxChars || maxChars <= 0) return clean;
  if (countGraphemes(clean) <= maxChars) return clean;

  const limit = Math.max(1, maxChars - 1);
  let slice = '';
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const seg = new Intl.Segmenter('en', { granularity: 'grapheme' });
    let count = 0;
    for (const { segment } of seg.segment(clean)) {
      if (count >= limit) break;
      slice += segment;
      count += 1;
    }
  } else {
    slice = Array.from(clean).slice(0, limit).join('');
  }
  return slice.replace(/\s+\S*$/, '').trimEnd() + '…';
}

function splitThread(parts, maxChars) {
  if (!maxChars || maxChars <= 0) return parts.map((p) => sanitizeCopy(p));
  return parts.map((part) => truncateToMaxGraphemes(part, maxChars));
}

function pickHighlights(release) {
  const list = Array.isArray(release?.highlights) ? release.highlights : [];
  return list.slice(0, 4);
}

function formatBulletList(highlights, lang) {
  return highlights
    .map((h) => {
      const t = h?.title?.[lang] || h?.title?.en || '';
      const s = h?.subtitle?.[lang] || h?.subtitle?.en || '';
      if (!t && !s) return null;
      return s ? `- ${t}: ${s}` : `- ${t}`;
    })
    .filter(Boolean)
    .join('\n');
}

function buildAppleConsumerVariants({ channel, release, campaignGoal, baseUrl, repoUrl }) {
  const version = release?.version || '1.0.14';
  const headlineEn = release?.headline?.en || 'Smarter, more personal.';
  const headlineTr = release?.headline?.tr || 'Daha akıllı, daha kişisel.';
  const highlights = pickHighlights(release);
  const bulletsEn = formatBulletList(highlights, 'en');
  const bulletsTr = formatBulletList(highlights, 'tr');
  const goalNoteEn = campaignGoal ? ` ${campaignGoal}` : '';
  const releaseUrl = `${repoUrl}/releases/tag/v${version}`;

  const maxChars = channel?.constraints?.maxChars;
  const maxTitleChars = channel?.constraints?.maxTitleChars;

  switch (channel.id) {
    case 'x': {
      const enHook = truncateToMaxGraphemes(
        `Meet Bedo ${version} for Windows — ${headlineEn} A weightless Dynamic Island at the top of your screen for voice, music, focus, and live desktop help.`,
        maxChars || 280,
      );
      const trHook = truncateToMaxGraphemes(
        `Windows için Bedo ${version} yayında — ${headlineTr} Ses, müzik, odak ve anlık masaüstü yardımı ekranınızın üst kenarında, her an elinizin altında.`,
        maxChars || 280,
      );
      return {
        en: {
          title: `Bedo ${version} for Windows`,
          body: enHook,
          cta: 'Try Bedo on Windows',
          hashtags: ['#Windows11', '#Bedo', '#DesktopDesign'],
          threadParts: splitThread(
            [
              enHook,
              `What is new in Bedo ${version}:\n${highlights
                .slice(0, 2)
                .map((h) => `• ${h?.title?.en}`)
                .join('\n')}\n\nOpen source & free for Windows: ${baseUrl}`,
            ],
            maxChars || 280,
          ),
          mediaPrompt: '15-30s 1:1 Dynamic Island clip (docs/bedo-launch.mp4) showing Ambient Music glow and Bedo Buddy.',
          link: baseUrl,
        },
        tr: {
          title: `Windows için Bedo ${version}`,
          body: trHook,
          cta: 'Windows için Bedo’yu dene',
          hashtags: ['#Windows11', '#Bedo', '#Masaüstü'],
          threadParts: splitThread(
            [
              trHook,
              `Bedo ${version} yenilikleri:\n${highlights
                .slice(0, 2)
                .map((h) => `• ${h?.title?.tr}`)
                .join('\n')}\n\nÜcretsiz ve açık kaynak: ${baseUrl}`,
            ],
            maxChars || 280,
          ),
          mediaPrompt: '1:1 Dynamic Island arayüzü: müzik ortam ışığı, Odak cetveli ve Gardırop geçişi.',
          link: baseUrl,
        },
      };
    }

    case 'bluesky': {
      const enBody = truncateToMaxGraphemes(
        `Bedo ${version} for Windows is here — ${headlineEn}\nA calm Dynamic Island at the top of your screen for voice, live music glow, and effortless desktop help.\n${baseUrl}`,
        maxChars || 300,
      );
      const trBody = truncateToMaxGraphemes(
        `Windows için Bedo ${version} hazır — ${headlineTr}\nEkranınızın üst kenarında sade bir Dynamic Island: sesli asistan, canlı müzik ışığı ve odak araçları.\n${baseUrl}`,
        maxChars || 300,
      );
      return {
        en: {
          title: `Bedo ${version} for Windows`,
          body: enBody,
          cta: 'Download Bedo for Windows',
          hashtags: ['#Windows', '#OpenSource', '#Bedo'],
          threadParts: splitThread(
            [
              enBody,
              `Highlights in ${version}:\n${highlights
                .slice(0, 3)
                .map((h) => `• ${h?.title?.en}: ${h?.subtitle?.en}`)
                .join('\n')}`,
            ],
            maxChars || 300,
          ),
          mediaPrompt: '1:1 Dynamic Island clip with concise alt text describing the translucent top-edge bar.',
          link: baseUrl,
        },
        tr: {
          title: `Windows için Bedo ${version}`,
          body: trBody,
          cta: 'Windows için indir',
          hashtags: ['#Windows', '#AçıkKaynak', '#Bedo'],
          threadParts: splitThread(
            [
              trBody,
              `${version} öne çıkanları:\n${highlights
                .slice(0, 3)
                .map((h) => `• ${h?.title?.tr}: ${h?.subtitle?.tr}`)
                .join('\n')}`,
            ],
            maxChars || 300,
          ),
          mediaPrompt: 'Üst kenarda yarı saydam Dynamic Island görünümü ve alt metin açıklaması.',
          link: baseUrl,
        },
      };
    }

    case 'mastodon': {
      const enBody = truncateToMaxGraphemes(
        `Bedo ${version} for Windows — ${headlineEn}\n\nA translucent Dynamic Island & AI companion built to stay out of your way until you need voice, live lyrics, focus timers, or quick screen help.\n\n#Windows #OpenSource #Bedo\n${baseUrl}`,
        maxChars || 500,
      );
      const trBody = truncateToMaxGraphemes(
        `Windows için Bedo ${version} — ${headlineTr}\n\nSiz ihtiyaç duyana kadar sessizce bekleyen; sesli yardım, canlı şarkı sözleri ve odak araçları sunan yarı saydam Dynamic Island.\n\n#Windows #AçıkKaynak #Bedo\n${baseUrl}`,
        maxChars || 500,
      );
      return {
        en: {
          title: `Bedo ${version} — Open Source Dynamic Island for Windows`,
          body: enBody,
          cta: 'Explore the release',
          hashtags: ['#Windows', '#OpenSource', '#Bedo'],
          mediaPrompt: '1:1 real Dynamic Island screenshot/GIF with descriptive alt text.',
          link: baseUrl,
        },
        tr: {
          title: `Bedo ${version} — Windows için Açık Kaynak Dynamic Island`,
          body: trBody,
          cta: 'Sürümü incele',
          hashtags: ['#Windows', '#AçıkKaynak', '#Bedo'],
          mediaPrompt: '1:1 gerçek Ada ekran görüntüsü ve açıklayıcı alt metin.',
          link: baseUrl,
        },
      };
    }

    case 'discord': {
      const enBody = truncateToMaxGraphemes(
        `**Bedo v${version} — ${headlineEn}**\n\nBedo brings a weightless Dynamic Island to the top edge of Windows, uniting voice, media glow, focus, and screen-aware assistance.${goalNoteEn}\n\n${bulletsEn}\n\nDownload: ${releaseUrl}`,
        maxChars || 2000,
      );
      const trBody = truncateToMaxGraphemes(
        `**Bedo v${version} — ${headlineTr}**\n\nBedo; ses, müzik, odak ve ekran farkındalığına sahip yardımı Windows ekranınızın üst kenarında sade bir Dynamic Island yüzeyinde buluşturur.\n\n${bulletsTr}\n\nİndir: ${releaseUrl}`,
        maxChars || 2000,
      );
      return {
        en: {
          title: `Bedo v${version} is out now`,
          body: enBody,
          cta: 'Download the Windows installer',
          hashtags: ['#Bedo', '#Windows'],
          mediaPrompt: '1:1 showcase GIF or launch film preview thumbnail.',
          link: releaseUrl,
        },
        tr: {
          title: `Bedo v${version} yayında`,
          body: trBody,
          cta: 'Windows yükleyicisini indir',
          hashtags: ['#Bedo', '#Windows'],
          mediaPrompt: '1:1 tanıtım GIF görseli veya açılış filmi önizlemesi.',
          link: releaseUrl,
        },
      };
    }

    case 'product_hunt': {
      const enTitle = truncateToMaxGraphemes(
        'Bedo — Weightless Dynamic Island & AI companion for Windows',
        maxTitleChars || 60,
      );
      const trTitle = truncateToMaxGraphemes(
        'Bedo — Windows için Dynamic Island ve akıllı masaüstü arkadaşı',
        maxTitleChars || 60,
      );
      const enBody = truncateToMaxGraphemes(
        `Bedo lives quietly along the top edge of your Windows screen. Rendered in translucent glass with natural motion, it expands only when you need voice, music lyrics, focus timers, quick file drops, or screen-aware help. Try Bedo v${version} and share your candid feedback with us.`,
        maxChars || 500,
      );
      const trBody = truncateToMaxGraphemes(
        `Bedo, Windows ekranınızın üst kenarında sessizce yer alır. Yalnızca ihtiyacınız olduğunda açılır; sesli yardım, canlı müzik sözleri, odak sayacı, hızlı dosya aktarımı ve ekran içi desteği tek yüzeyde sunar. Bedo v${version} sürümünü deneyip geri bildirimlerinizi paylaşabilirsiniz.`,
        maxChars || 500,
      );
      return {
        en: {
          title: enTitle,
          body: enBody,
          cta: 'Try Bedo on Windows and share your feedback',
          hashtags: ['#Windows', '#Productivity', '#Design'],
          mediaPrompt: 'Gallery of 1:1 Dynamic Island states (Music, Bedo Buddy, Focus, Wardrobe) + launch video.',
          link: baseUrl,
        },
        tr: {
          title: trTitle,
          body: trBody,
          cta: 'Deneyin ve görüşlerinizi paylaşın',
          hashtags: ['#Windows', '#Üretkenlik', '#Tasarım'],
          mediaPrompt: '1:1 Ada durumları galerisi (Müzik, Bedo Buddy, Odak, Gardırop) + tanıtım videosu.',
          link: baseUrl,
        },
      };
    }

    case 'youtube_shorts':
    case 'tiktok':
    case 'instagram_reels': {
      const enBody = truncateToMaxGraphemes(
        `Turn the top of your Windows screen into a living Dynamic Island. Bedo ${version} brings ambient music glow, live lyrics, focus timers, and a screen-aware voice companion — completely free & open source.\n\nLink in bio / description: ${baseUrl}`,
        maxChars || 2200,
      );
      const trBody = truncateToMaxGraphemes(
        `Windows ekranınızın üst kenarını canlı bir Dynamic Island’a dönüştürün. Bedo ${version}; ortam ışıklı müzik, canlı sözler, odak sayacı ve ekranı anlayan sesli yardımcıyı bir araya getirir — ücretsiz ve açık kaynak.\n\nBağlantı: ${baseUrl}`,
        maxChars || 2200,
      );
      return {
        en: {
          title: truncateToMaxGraphemes(`Dynamic Island on Windows — Bedo ${version}`, maxTitleChars || 100),
          body: enBody,
          cta: 'Try Bedo free on Windows',
          hashtags: ['#Windows11', '#DynamicIsland', '#DeskSetup', '#Bedo'],
          mediaPrompt: '9:16 vertical crop of real 1:1 Dynamic Island transitions (Music Karaoke, Mirror Studio, Bedo Buddy) from docs/bedo-launch.mp4.',
          link: baseUrl,
        },
        tr: {
          title: truncateToMaxGraphemes(`Windows’ta Dynamic Island — Bedo ${version}`, maxTitleChars || 100),
          body: trBody,
          cta: 'Windows için ücretsiz dene',
          hashtags: ['#Windows11', '#DynamicIsland', '#Masaüstü', '#Bedo'],
          mediaPrompt: 'Gerçek 1:1 Ada geçişlerinin 9:16 dikey kurgusu (Müzik Karaoke, Ayna, Bedo Buddy).',
          link: baseUrl,
        },
      };
    }

    default: {
      // linkedin, reddit, alternativeto, softpedia, etc. in consumer-friendly mode
      const enBody = truncateToMaxGraphemes(
        `Bedo v${version} for Windows — ${headlineEn}\n\nBedo sits quietly along the top edge of Windows, expanding smoothly when you need voice, music lyrics, focus timers, quick phone-to-PC transfers, or live screen assistance.${goalNoteEn}\n\nHighlights in v${version}:\n${bulletsEn}\n\nLearn more and download: ${baseUrl}`,
        maxChars || 3000,
      );
      const trBody = truncateToMaxGraphemes(
        `Windows için Bedo v${version} — ${headlineTr}\n\nBedo, Windows ekranınızın üst kenarında sessizce durur; sesli asistan, müzik sözleri, odak sayacı, hızlı telefon-PC dosya aktarımı veya ekran içi yardım gerektiğinde akıcı biçimde açılır.\n\nv${version} yenilikleri:\n${bulletsTr}\n\nİnceleyin ve indirin: ${baseUrl}`,
        maxChars || 3000,
      );
      return {
        en: {
          title: truncateToMaxGraphemes(`Bedo v${version}: A Weightless Dynamic Island for Windows`, maxTitleChars || 120),
          body: enBody,
          cta: 'Download Bedo for Windows',
          hashtags: ['#Windows', '#OpenSource', '#Productivity'],
          mediaPrompt: '1:1 launch video (docs/bedo-launch.mp4) and Dynamic Island screenshots.',
          link: baseUrl,
        },
        tr: {
          title: truncateToMaxGraphemes(`Bedo v${version}: Windows için Dynamic Island`, maxTitleChars || 120),
          body: trBody,
          cta: 'Windows için indir',
          hashtags: ['#Windows', '#AçıkKaynak', '#Üretkenlik'],
          mediaPrompt: '1:1 tanıtım videosu (docs/bedo-launch.mp4) ve Ada ekran görüntüleri.',
          link: baseUrl,
        },
      };
    }
  }
}

function buildTechnicalFactualVariants({ channel, release, baseUrl, repoUrl }) {
  const version = release?.version || '1.0.14';
  const date = release?.date || '2026-12-22';
  const headlineEn = release?.headline?.en || 'Smarter, more personal.';
  const headlineTr = release?.headline?.tr || 'Daha akıllı, daha kişisel.';
  const highlights = pickHighlights(release);
  const bulletsEn = formatBulletList(highlights, 'en');
  const bulletsTr = formatBulletList(highlights, 'tr');
  const releaseUrl = `${repoUrl}/releases/tag/v${version}`;
  const installerName = `Bedo-Setup-${version}.exe`;
  const maxChars = channel?.constraints?.maxChars;
  const maxTitleChars = channel?.constraints?.maxTitleChars;

  switch (channel.id) {
    case 'hacker_news': {
      const enTitle = truncateToMaxGraphemes(
        `Show HN: Bedo – Open-source Dynamic Island and AI assistant for Windows`,
        maxTitleChars || 80,
      );
      const enBody = truncateToMaxGraphemes(
        `Hi HN,\n\nI built Bedo (v${version}), an open-source Dynamic Island bar and desktop AI companion for Windows 10/11.\n\nIt anchors to the top edge of the display using Electron, React 19, Motion, and a local Python runtime for voice/screen assistance, Windows SMTC media controls, LAN QR file transfer, and live status tracking for CLI coding agents (Claude Code, Codex CLI, Gemini CLI).\n\nWhat changed in v${version}:\n${bulletsEn}\n\nSource & Windows installer (${installerName}): ${repoUrl}\nWebsite: ${baseUrl}\n\nHappy to answer technical questions about Windows top-most click-through behavior, zero-idle rendering, or local runtime packaging.`,
        maxChars || 2000,
      );
      const trBody = truncateToMaxGraphemes(
        `Bedo v${version}, Windows 10/11 için açık kaynaklı bir Dynamic Island çubuğu ve masaüstü yapay zeka yardımcısıdır. Electron, React 19, Motion ve yerel Python çalışma zamanı ile ses, medya, yerel ağ QR dosya aktarımı ve ajan durum takibini tek yüzeyde birleştirir.\n\nKaynak kod: ${repoUrl}`,
        maxChars || 2000,
      );
      return {
        en: {
          title: enTitle,
          body: enBody,
          cta: 'Read source & try installer',
          hashtags: [],
          mediaPrompt: 'Optional direct link to 1:1 launch video in comment, keeping Show HN submission factual.',
          link: repoUrl,
        },
        tr: {
          title: `Bedo v${version} — Windows için Açık Kaynak Dynamic Island`,
          body: trBody,
          cta: 'Kaynağı incele',
          hashtags: [],
          mediaPrompt: 'Teknik mimari özeti ve kaynak bağlantısı.',
          link: repoUrl,
        },
      };
    }

    case 'github_releases': {
      const enBody = `## What's New in Bedo v${version} (${date})\n\n${headlineEn}\n\n${bulletsEn}\n\n### Installer\n- \`${installerName}\` (Windows 10/11 64-bit, auto-update via \`latest.yml\`)\n\n### Türkçe Özet\n**${headlineTr}**\n\n${bulletsTr}`;
      const trBody = `## Bedo v${version} Yenilikleri (${date})\n\n${headlineTr}\n\n${bulletsTr}\n\n### Kurulum\n- \`${installerName}\` (Windows 10/11 64-bit)`;
      return {
        en: {
          title: `Bedo v${version}`,
          body: enBody,
          cta: `Download ${installerName}`,
          hashtags: [],
          mediaPrompt: 'Attach 1:1 showcase GIF beside Bedo-Setup-<version>.exe and latest.yml.',
          link: releaseUrl,
        },
        tr: {
          title: `Bedo v${version}`,
          body: trBody,
          cta: `${installerName} indir`,
          hashtags: [],
          mediaPrompt: '1:1 tanıtım GIF görselini ekle.',
          link: releaseUrl,
        },
      };
    }

    case 'github_discussions': {
      const enBody = `Bedo **v${version}** is ready to test.\n\n**${headlineEn}**\n\n${bulletsEn}\n\n### Türkçe Özet\n**${headlineTr}**\n\n${bulletsTr}\n\nRelease page: ${releaseUrl}\n\nWhat would you like refined next? Share bugs, layout ideas, or voice workflow feedback below.`;
      const trBody = `Bedo **v${version}** test ve geri bildirimlere açık.\n\n${bulletsTr}\n\nSürüm sayfası: ${releaseUrl}\n\nGeliştirmemizi istediğiniz noktaları aşağıda paylaşabilirsiniz.`;
      return {
        en: {
          title: `Bedo v${version} Release & Feedback Thread`,
          body: enBody,
          cta: 'Share feedback in GitHub Discussions',
          hashtags: [],
          mediaPrompt: 'Embed 1:1 release showcase GIF.',
          link: releaseUrl,
        },
        tr: {
          title: `Bedo v${version} Sürüm ve Geri Bildirim Başlığı`,
          body: trBody,
          cta: 'Geri bildirim paylaş',
          hashtags: [],
          mediaPrompt: '1:1 sürüm GIF önizlemesi ekle.',
          link: releaseUrl,
        },
      };
    }

    case 'winget': {
      const enBody = `PackageIdentifier: BedirhanOrseloglu.Bedo\nPackageVersion: ${version}\nInstallerUrl: ${repoUrl}/releases/download/v${version}/${installerName}\n\nValidation steps:\n1. Compute SHA-256 of release/${installerName}.\n2. Run wingetcreate update or generate YAML manifest.\n3. Run winget validate --manifest <dir>.\n4. Submit PR to microsoft/winget-pkgs.`;
      const trBody = `WinGet paket güncelleme özeti (v${version}):\n- Paket: BedirhanOrseloglu.Bedo\n- Yükleyici: ${installerName}\n- Doğrulama: winget validate --manifest <klasör>`;
      return {
        en: {
          title: `WinGet Manifest Pack — Bedo v${version}`,
          body: enBody,
          cta: 'Validate manifest and open winget-pkgs PR',
          hashtags: [],
          mediaPrompt: 'No visual media required; verify installer SHA-256 hash.',
          link: `${repoUrl}/releases/download/v${version}/${installerName}`,
        },
        tr: {
          title: `WinGet Paket Dosyası — Bedo v${version}`,
          body: trBody,
          cta: 'Manifesti doğrula ve PR aç',
          hashtags: [],
          mediaPrompt: 'Yükleyici SHA-256 doğrulaması.',
          link: `${repoUrl}/releases/download/v${version}/${installerName}`,
        },
      };
    }

    case 'devto':
    case 'hashnode':
    default: {
      const enBody = `# Building Bedo v${version}: A Zero-Idle Dynamic Island for Windows\n\n**${headlineEn}**\n\nBedo is an open-source Windows Dynamic Island and desktop AI assistant built with Electron, React 19, Motion, and a local Python runtime.\n\n## What's New in v${version}\n${bulletsEn}\n\n## Architecture Highlights\n- **Zero-FPS Idle Efficiency**: Stops idle redraws and avoids waking discrete GPUs on laptops.\n- **Click-Through & Tab Yield**: Tracks cursor proximity near browser tab strips and yields gracefully.\n- **Bilingual Experience**: Ships natively in English and Turkish across Island cards and Settings.\n\nExplore the repository: ${repoUrl}\nDownload Windows Installer: ${releaseUrl}`;
      const trBody = `# Bedo v${version}: Windows için 0-FPS Boşta Verimli Dynamic Island\n\n**${headlineTr}**\n\nBedo; Electron, React 19, Motion ve yerel Python çalışma zamanı ile geliştirilen açık kaynaklı bir Windows Dynamic Island ve masaüstü yapay zeka yardımcısıdır.\n\n## v${version} Yenilikleri\n${bulletsTr}\n\nDepo: ${repoUrl}\nİndir: ${releaseUrl}`;
      return {
        en: {
          title: `Building Bedo v${version}: Zero-Idle Dynamic Island Architecture on Windows`,
          body: enBody,
          cta: 'Star or try Bedo on GitHub',
          hashtags: ['windows', 'opensource', 'electron', 'react'],
          mediaPrompt: 'Include 1:1 Dynamic Island screenshots and canonical URL pointing to project docs.',
          link: baseUrl,
        },
        tr: {
          title: `Bedo v${version}: Windows’ta Dynamic Island Mimarisi`,
          body: trBody,
          cta: 'GitHub üzerinden incele',
          hashtags: ['windows', 'opensource', 'electron', 'react'],
          mediaPrompt: '1:1 Ada ekran görüntüleri ve canonicalUrl bağlantısı.',
          link: baseUrl,
        },
      };
    }
  }
}

function buildOperatorChecklist(channel) {
  const base = [
    `Verify primary English (en) and Turkish (tr) copy match Bedo v${channel.version || 'latest'} release facts.`,
    'Confirm no sparkle emojis or prohibited consumer jargon appear in final text.',
  ];
  switch (channel.id) {
    case 'hacker_news':
      return [
        ...base,
        'Submit manually as Show HN; avoid marketing superlatives and do not solicit upvotes.',
        'Stay available in thread for technical Q&A with direct download/source links.',
      ];
    case 'reddit':
      return [
        ...base,
        'Post human-first per-subreddit copy; space cross-posts by at least 24 hours.',
        'Attach native 1:1 video (docs/bedo-launch.mp4) and disclose open-source project ownership.',
      ];
    case 'product_hunt':
      return [
        ...base,
        'Launch at 00:00 PT with maker comment inviting honest feedback (never ask for upvotes).',
      ];
    case 'winget':
      return [
        ...base,
        'Run `winget validate --manifest <dir>` against published Bedo-Setup-<version>.exe before PR.',
      ];
    case 'tiktok':
      return [
        ...base,
        'Unaudited apps must publish as SELF_ONLY or Inbox draft; perform final tap-to-post in TikTok app.',
      ];
    case 'x':
      return [
        ...base,
        'Keep URL out of primary tweet body ($0.015 native media tier) and place link in self-reply.',
      ];
    default:
      return base;
  }
}

export function formatChannelDraft({
  channel,
  release,
  campaignGoal = '',
  baseUrl = DEFAULT_BASE_URL,
  repoUrl = DEFAULT_REPO_URL,
} = {}) {
  if (!channel || !channel.id) {
    throw new TypeError('formatChannelDraft requires a valid channel descriptor');
  }
  const version = release?.version || '1.0.14';
  const voiceMode = channel.voiceMode || 'apple_consumer';

  const rawVariants =
    voiceMode === 'technical_factual'
      ? buildTechnicalFactualVariants({ channel, release, campaignGoal, baseUrl, repoUrl })
      : buildAppleConsumerVariants({ channel, release, campaignGoal, baseUrl, repoUrl });

  const variants = {
    en: {
      ...rawVariants.en,
      title: sanitizeCopy(rawVariants.en.title),
      body: sanitizeCopy(rawVariants.en.body),
      cta: sanitizeCopy(rawVariants.en.cta),
    },
    tr: {
      ...rawVariants.tr,
      title: sanitizeCopy(rawVariants.tr.title),
      body: sanitizeCopy(rawVariants.tr.body),
      cta: sanitizeCopy(rawVariants.tr.cta),
    },
  };

  return {
    channelId: channel.id,
    mechanism: channel.mechanism,
    primaryLanguage: 'en',
    supportedLanguages: ['en', 'tr'],
    variants,
    mediaAssets: [
      'docs/bedo-launch.mp4',
      'build/icon.png',
      `release/bedo-${version}-showcase.gif`,
    ],
    dispatchOptions: {
      publishLanguage: 'en',
      published: false,
      allowUndraft: false,
      privacyStatus: 'private',
      privacyLevel: 'SELF_ONLY',
    },
    operatorChecklist: buildOperatorChecklist({ ...channel, version }),
  };
}
