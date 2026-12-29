# Bedo Growth & Distribution Automation Plan

**Product:** Bedo — The Dynamic Island & AI Assistant for Windows  
**Primary Theme & Audience:** English (`en`)  
**Localized Community Support:** Turkish (`tr`)  
**Release Ground Truth:** `package.json` (`v1.0.14`) & `src/releases/releasesData.mjs`  
**Core Rule:** Automated Drafting, **Fail-Closed Pre-Publish Human Approval Gate**

---

## 1. Executive Summary & Architectural Strategy

Bedo already ships a polished desktop experience—**Obsidian Liquid Glass**, **Bedo Operator**, **Contextual Peek**, **Bedo Buddy**, **Music & Live Karaoke**, **Mirror Studio**, **Wardrobe**, and **LAN QR Drop**—supported by a modular release pipeline (`scripts/publish-release.cjs`, `scripts/prepare-release.cjs`, `scripts/generate-release-gif.py`, and `src/releases/releasesData.mjs`). However, distribution currently stops once `Bedo-Setup-<version>.exe` and `latest.yml` are built.

This plan establishes a **production-ready, fail-closed Growth & Distribution Automation system** tailored to Bedo's modular architecture (`AGENTS.md`):

1. **Automated Draft Generation (`en` Primary + `tr` Support):** Reads `package.json` and `src/releases/releasesData.mjs` read-only to generate release and feature campaign drafts across **18 verified platforms**, paired with 1:1 real-app visual assets (`docs/bedo-launch.mp4`, `scripts/generate-release-gif.py`, `build/icon.png`).
2. **Fail-Closed Pre-Publish Human Approval Gate:** Content is drafted automatically, **never** published automatically. Every live API or webhook dispatch requires an explicit human approval transition (`draft -> reviewed -> approved`), a cryptographic SHA-256 `contentHash` match, and explicit runtime flags (`dryRun: false` and `confirmLive: true`).
3. **Policy-Safe Distribution Mix:** Combines **12 live API/webhook channels** (with safe draft-first defaults such as GitHub `draft: true`, DEV `published: false`, Hashnode `createDraft`, YouTube `private`, TikTok `SELF_ONLY`) and **6 strictly `semi_auto` human handoff channels** (`winget`, `reddit`, `hacker_news`, `product_hunt`, `alternativeto`, `softpedia`) where automated posting violates platform rules or lacks a public write API.
4. **Brand & Voice Guardrails:** Strictly zero decorative star emojis, AI cliché icons, or hype phrasing anywhere, **Apple-style human marketing voice** with zero internal engineering jargon on consumer channels, and transparent factual engineering prose on developer channels.

---

## 2. Bilingual Positioning Strategy (`en` Primary + `tr` Support)

### 2.1 Primary Theme: English (`en`)
- **Why English First:** Windows desktop customization, open-source Electron/React engineering, `Show HN`, `Product Hunt`, `winget-pkgs`, `AlternativeTo`, `Softpedia`, and global AI/developer communities operate primarily in English.
- **Primary Audience Segments (`en`):**
  - **Windows Productivity & Desk-Setup Users:** Seeking a weightless, native-feeling Dynamic Island and hands-free assistant on Windows 10/11.
  - **Developer & AI Power Users:** Using Claude Code, Codex CLI, Gemini CLI, and Antigravity who want live agent telemetry, local-first options, and 0-FPS idle efficiency.
  - **Design & Open-Source Enthusiasts:** Appreciating spring-physics motion, Obsidian Liquid Glass, and transparent open-source builds.

### 2.2 Dedicated Support: Turkish (`tr`)
- **Türkçe Topluluk ve Konumlandırma Stratejisi (`tr`):**
  - Bedo's creator community, `src/releases/releasesData.mjs` release cards, and `scripts/publish-release.cjs` already maintain native Turkish fluency alongside English (including local touches such as country-specific Wardrobe holiday outfits).
  - Every generated campaign bundle includes a **full Turkish (`tr`) variant** alongside the primary English (`en`) copy—never machine-translated boilerplate, always natural, warm, Apple-style Turkish.
  - **Hedef Kitle (`tr`):** Türkiye'deki Windows özelleştirme meraklıları, yapay zekâ araçlarını günlük iş akışında kullanan geliştiriciler, YouTube Shorts / TikTok / X Türkiye teknoloji toplulukları ve mevcut Türkçe Bedo kullanıcıları.
  - **Yayın Akışı:**
    - **GitHub Releases, GitHub Discussions & Discord:** Tek yayında çift dilli (`English` üstte, `Türkçe` altta) sürüm özeti.
    - **X, Bluesky, Mastodon & LinkedIn:** İngilizce ana paylaşımın ardından onaylı Türkçe eşlikçi gönderi veya yerelleştirilmiş paylaşım seçeneği (`--publish-language tr`).
    - **YouTube Shorts, TikTok & Instagram Reels:** İngilizce ana kurgunun yanı sıra Türkçe kanca/alt yazı varyantı.

---

## 3. Verified 18-Channel Research Matrix & Playbooks

All channel definitions below are codified read-only in `tools/growth/channels.mjs` and verified against current official documentation.

| # | Channel ID | Platform | Mechanism | Live Adapter | Rate Limits & Quotas | Spam / Policy Risk | Voice Mode |
|---|---|---|---|---|---|---|---|
| 1 | `github_releases` | GitHub Releases | `api` | Yes | 5,000 req/hr auth (1,000/hr Actions); 80 creates/min, 500/hr | Low | `technical_factual` |
| 2 | `github_discussions` | GitHub Discussions | `api` | Yes | 5,000 req/hr & 900 GraphQL pts/min; 80 creates/min, 500/hr | Low | `technical_factual` |
| 3 | `winget` | Windows Package Manager (`winget-pkgs`) | `semi_auto` | No (PR pack) | GitHub PR limits + Microsoft automated validation | Low | `technical_factual` |
| 4 | `reddit` | Reddit | `semi_auto` | No (Copy pack) | 100 QPM approved OAuth; self-service bots restricted | High | `apple_consumer` |
| 5 | `hacker_news` | Hacker News (`Show HN`) | `semi_auto` | No (Launch kit) | Official Firebase API is read-only (no write API) | High | `technical_factual` |
| 6 | `product_hunt` | Product Hunt | `semi_auto` | No (Launch kit) | GraphQL v2 write requires explicit team approval | High | `apple_consumer` |
| 7 | `discord` | Discord Webhooks | `webhook` | Yes | ~30 msg/min per webhook; 50 req/s global; 6,000 embed chars max | Medium | `apple_consumer` |
| 8 | `bluesky` | Bluesky (AT Protocol) | `api` | Yes | 5,000 pts/hr & 35,000 pts/day (`CREATE` = 3 pts); `createSession` 30/5m | Medium | `apple_consumer` |
| 9 | `mastodon` | Mastodon (Fediverse) | `api` | Yes | 300 req/5min; media upload & delete 30/30min (instance-dependent) | Medium | `apple_consumer` |
| 10 | `x` | X (Twitter) | `api` | Yes | Pay-per-use ($0.015/post no URL, $0.200/post with URL); 15m & 24h caps | High | `apple_consumer` |
| 11 | `linkedin` | LinkedIn | `api` | Yes | Rolling 24-hr member & app quotas resetting midnight UTC | Medium | `apple_consumer` |
| 12 | `devto` | DEV Community (Forem) | `api` | Yes | `POST /api/articles` 10 req/30s; `PUT` 30 req/30s | Medium | `technical_factual` |
| 13 | `hashnode` | Hashnode | `api` | Yes | Backend request-rate throttling (`429`) & query-depth bounds | Medium | `technical_factual` |
| 14 | `youtube_shorts` | YouTube Shorts | `api` | Yes (with OAuth + video) | 100 uploads/day default (1,600 units inside 10,000/day project quota) | Medium | `apple_consumer` |
| 15 | `tiktok` | TikTok | `api` | Yes (with public URL) | 6 init req/min; ~15 posts/day; unaudited apps locked to `SELF_ONLY` | High | `apple_consumer` |
| 16 | `instagram_reels` | Instagram Reels | `api` | Yes (with public MP4) | Dynamic `content_publishing_limit` (`quota_total`: 50/24h standard) | Medium | `apple_consumer` |
| 17 | `alternativeto` | AlternativeTo | `semi_auto` | No (Dossier) | Manual moderation review queue; verified email required | Low | `apple_consumer` |
| 18 | `softpedia` | Softpedia | `semi_auto` | No (Dossier) | Manual editorial & binary security scan queue | Low | `apple_consumer` |

---

### 3.1 Channel-by-Channel Research, Sources, Strategy & Mitigations

#### 1. GitHub Releases (`github_releases`)
- **Official Sources:**  
  - `https://docs.github.com/en/rest/releases/releases`  
  - `https://docs.github.com/rest/using-the-rest-api/rate-limits-for-the-rest-api`
- **Mechanism:** `api` (REST `POST /repos/{owner}/{repo}/releases`).
- **Rate Limits & Quotas:** 5,000 req/hr authenticated (1,000 req/hr with Actions `GITHUB_TOKEN`), 100 concurrent requests, secondary limits of 80 content-creating requests/min and 500/hr.
- **Policy & Operational Risks:** Auto-publishing a release before `Bedo-Setup-<version>.exe` and `latest.yml` are verified breaks `electron-updater` for live desktop users.
- **Risk Mitigation:** Align strictly with `releaseType: "draft"` in `package.json`. Keep `draft: true` by default in `publishers.mjs`; require explicit `allowUndraft: true` approval after binary verification.
- **Bedo Fit & Audience (`en` + `tr`):** Primary distribution backbone for existing desktop installers, Windows power users, and open-source contributors (`en` primary + `tr` bilingual notes).
- **1:1 Visual Formats:** `release/bedo-<version>-showcase.gif` from `scripts/generate-release-gif.py`, `Bedo-Setup-<version>.exe`, `latest.yml`.

#### 2. GitHub Discussions (`github_discussions`)
- **Official Sources:**  
  - `https://docs.github.com/en/graphql/guides/using-the-graphql-api-for-discussions`  
  - `https://docs.github.com/rest/using-the-rest-api/rate-limits-for-the-rest-api`
- **Mechanism:** `api` (GraphQL `createDiscussion` mutation).
- **Rate Limits & Quotas:** Shares Core/GraphQL 5,000 req/hr and 900 points/min limits, plus 80 content-creating requests/min and 500/hr secondary limits.
- **Policy & Operational Risks:** Posting repetitive announcements for small hotfixes creates notification fatigue among repository watchers.
- **Risk Mitigation:** Publish one curated `Announcements` thread per significant release, validate `GITHUB_DISCUSSION_CATEGORY_ID`, and invite structured community feedback.
- **Bedo Fit & Audience (`en` + `tr`):** Turns passive stargazers into active testers across English and Turkish developer followers.
- **1:1 Visual Formats:** Bilingual release summary (`en` + `tr`) with embedded 1:1 showcase GIF and feature poll.

#### 3. Windows Package Manager (`winget`)
- **Official Sources:**  
  - `https://learn.microsoft.com/windows/package-manager/package/create`  
  - `https://learn.microsoft.com/windows/package-manager/winget/validate`  
  - `https://github.com/microsoft/winget-create`
- **Mechanism:** `semi_auto` (PR submission pack to `microsoft/winget-pkgs`).
- **Rate Limits & Quotas:** Governed by GitHub PR limits and Microsoft's automated validation pipeline.
- **Policy & Operational Risks:** Mismatched installer SHA-256 hashes, invalid manifest schemas, or broken silent NSIS flags cause automated PR rejection.
- **Risk Mitigation:** Generate the manifest from the published `Bedo-Setup-<version>.exe` SHA-256 digest, run `winget validate` locally before submitting, and avoid duplicate PRs per version.
- **Bedo Fit & Audience (`en` + `tr`):** Highest-intent native Windows discovery (`winget install`) for terminal-first Windows 10/11 users.
- **1:1 Visual Formats:** Validated multi-file YAML manifest (`en-US` primary + `tr-TR` locale metadata) and PR checklist.

#### 4. Reddit (`reddit`)
- **Official Sources:**  
  - `https://support.reddithelp.com/hc/en-us/articles/42728983564564-Responsible-Builder-Policy`  
  - `https://support.reddithelp.com`
- **Mechanism:** `semi_auto` (subreddit-tailored human-posted copy-packs).
- **Rate Limits & Quotas:** 100 QPM per approved OAuth client; self-service API tokens are restricted and require explicit pre-approval under Reddit's Responsible Builder Policy.
- **Policy & Operational Risks:** Unapproved posting bots, Rule 8 self-promotion violations, or identical cross-posting across `r/Windows11`, `r/software`, `r/opensource`, `r/SideProject`, and `r/LocalLLaMA` trigger account/domain bans.
- **Risk Mitigation:** Strictly `semi_auto` human submission; tailor copy to each subreddit's flair/day rules (e.g., Showoff Saturday); space posts at least 24 hours apart; embed native video instead of bare links.
- **Bedo Fit & Audience (`en` + `tr`):** Strong organic demand among Windows customizers and local AI enthusiasts (`en` primary subreddits + Turkish tech community discussions).
- **1:1 Visual Formats:** Native MP4 capture (`docs/bedo-launch.mp4`) and 1:1 GIFs of Contextual Peek or Music Karaoke.

#### 5. Hacker News (`hacker_news`)
- **Official Sources:**  
  - `https://news.ycombinator.com/showhn.html`  
  - `https://news.ycombinator.com/newsguidelines.html`  
  - `https://hacker-news.firebaseio.com/v0/`
- **Mechanism:** `semi_auto` (strictly human submission; official Firebase API is read-only).
- **Rate Limits & Quotas:** Official API is read-only (`v0`); no write API exists.
- **Policy & Operational Risks:** Automated submission tools, marketing superlatives ("revolutionary", "best"), waitlist walls, or soliciting upvotes lead to immediate flagging/penalties.
- **Risk Mitigation:** Export a `Show HN` launch kit with a factual title (`<= 80` chars), zero superlatives, direct access to the source repo and installer, and a prepared maker comment focused on trade-offs and architecture.
- **Bedo Fit & Audience (`en` + `tr`):** Reaches builders and desktop engineers globally (`en`) interested in 0-FPS idle efficiency and native Windows UX craft.
- **1:1 Visual Formats:** Factual `Show HN` title + maker comment + README demo film (`docs/bedo-launch.mp4`).

#### 6. Product Hunt (`product_hunt`)
- **Official Sources:**  
  - `https://api.producthunt.com/v2/docs`
- **Mechanism:** `semi_auto` (00:00–24:00 PT launch kit).
- **Rate Limits & Quotas:** GraphQL API v2 write scopes require explicit team approval (`hello@producthunt.com`); commercial automation is restricted without written agreement.
- **Policy & Operational Risks:** Soliciting upvotes or running automated voting/comment scripts results in immediate leaderboard removal.
- **Risk Mitigation:** Prepare a `semi_auto` launch kit scheduled for 00:01 PT with a 60-char tagline, 1:1 Obsidian Liquid Glass gallery, and a maker comment asking strictly for honest feedback—paired with a Turkish community announcement.
- **Bedo Fit & Audience (`en` + `tr`):** Strong alignment with visual product hunters, designers, and productivity enthusiasts (`en` launch + `tr` community support).
- **1:1 Visual Formats:** `docs/bedo-launch.mp4` launch film, `build/icon.png`, and 1:1 Island/Settings captures.

#### 7. Discord (`discord`)
- **Official Sources:**  
  - `https://discord.com/developers/docs/resources/webhook`
- **Mechanism:** `webhook` (HTTPS `POST` to owned/partner `DISCORD_WEBHOOK_URL`).
- **Rate Limits & Quotas:** ~30 messages/min per channel webhook; 50 req/sec global per IP; max 10 embeds, 6,000 total embed chars, 2,000 content chars, and 10 attachments.
- **Policy & Operational Risks:** Posting to third-party servers without consent is spam; oversized embeds (>6,000 chars) fail with HTTP `400`.
- **Risk Mitigation:** Restrict dispatch to owned or opted-in release webhooks, validate character limits in `publishers.mjs`, and enforce Pre-Publish Approval Gate sign-off.
- **Bedo Fit & Audience (`en` + `tr`):** Real-time updates for Bedo community members, Windows customizers, and Turkish/English supporter channels.
- **1:1 Visual Formats:** Bilingual rich embed (`en` + `tr`) with 1:1 showcase GIF preview and direct download link.

#### 8. Bluesky (`bluesky`)
- **Official Sources:**  
  - `https://docs.bsky.app/docs/api/com-atproto-repo-create-record`  
  - `https://docs.bsky.app/docs/advanced-guides/rate-limits`
- **Mechanism:** `api` (AT Protocol `createSession` + `createRecord`).
- **Rate Limits & Quotas:** 5,000 points/hr and 35,000 points/day (`CREATE` = 3 pts, ~1,666 creates/hr); `createSession` 30/5min and 300/day; blobs up to 50 MB.
- **Policy & Operational Risks:** Rapid burst threads or missing alt-text trigger moderation filters and `429` limits.
- **Risk Mitigation:** Use scoped `BLUESKY_APP_PASSWORD`, cap at 1 approved release post/thread + optional `tr` companion post within 300 graphemes, and include descriptive alt-text.
- **Bedo Fit & Audience (`en` + `tr`):** Indie builders, UI designers, and open-source Windows enthusiasts (`en` primary + `tr` variant).
- **1:1 Visual Formats:** 300-grapheme crisp post + 1:1 Island GIF/PNG with alt-text.

#### 9. Mastodon (`mastodon`)
- **Official Sources:**  
  - `https://docs.joinmastodon.org/methods/statuses/`  
  - `https://docs.joinmastodon.org/api/rate-limits/`
- **Mechanism:** `api` (`POST /api/v1/statuses` with Bearer token).
- **Rate Limits & Quotas:** Default 300 requests/5 min per account & IP; `POST /api/v1/media` and status deletes capped at 30/30 min (instance-configurable).
- **Policy & Operational Risks:** Fediverse instances penalize corporate hype language and untagged media uploads.
- **Risk Mitigation:** Keep copy humble and transparent, enforce 500-char caps, include alt-text and `#Windows` `#OpenSource` tags, and respect instance limits.
- **Bedo Fit & Audience (`en` + `tr`):** Privacy-oriented open-source users who value local-first Windows tools (`en` primary + `tr` tagged post).
- **1:1 Visual Formats:** 500-char release toot + 1:1 showcase GIF/PNG.

#### 10. X (`x`)
- **Official Sources:**  
  - `https://docs.x.com/x-api/fundamentals/rate-limits`
- **Mechanism:** `api` (`POST https://api.x.com/2/tweets`).
- **Rate Limits & Quotas:** Pay-per-use credit pricing (**$0.015/post without URL**, **$0.200/post with URL**); rolling 15-min and 24-hr per-endpoint caps (`429` on exceed).
- **Policy & Operational Risks:** External URLs in the main tweet cost ~13x more (`$0.200` vs `$0.015`) and often receive suppressed organic distribution; automated repetition risks suspension.
- **Risk Mitigation:** Keep the primary post text-plus-native-media with zero URLs (`$0.015` tier), place the download link in an approved self-reply, and prepare a separate Turkish showcase variant for X Türkiye.
- **Bedo Fit & Audience (`en` + `tr`):** Top channel for viral 15–30s visual demos of Dynamic Island, Music ambient glow, and Contextual Peek (`en` + `tr`).
- **1:1 Visual Formats:** 15–30s 1:1 MP4 (`docs/bedo-launch.mp4`) or `scripts/generate-release-gif.py` output + crisp <=280-char Apple-style hook.

#### 11. LinkedIn (`linkedin`)
- **Official Sources:**  
  - `https://learn.microsoft.com/linkedin/marketing/community-management/shares/posts-api`  
  - `https://learn.microsoft.com/linkedin/consumer/integrations/self-serve/share-on-linkedin`
- **Mechanism:** `api` (`POST https://api.linkedin.com/rest/posts` with `Linkedin-Version` and `X-Restli-Protocol-Version: 2.0.0`).
- **Rate Limits & Quotas:** Rolling 24-hr application and member quotas resetting midnight UTC (exact limits shown in Developer Portal Analytics).
- **Policy & Operational Risks:** Frequent promotional posting suppresses feed reach; invalid URN/version headers cause `400`/`403` errors.
- **Risk Mitigation:** Limit to major releases and product-craft reflections, verify `LINKEDIN_AUTHOR_URN` (`person` vs `organization`) during approval, and localize both `en` and `tr` stories.
- **Bedo Fit & Audience (`en` + `tr`):** Engineering peers, product designers, and Turkish/global tech networks.
- **1:1 Visual Formats:** Founder-craft narrative + 1:1 launch film or product showcase still.

#### 12. DEV Community (`devto`)
- **Official Sources:**  
  - `https://developers.forem.com/api/v1`
- **Mechanism:** `api` (`POST https://developers.forem.com/api/v1/articles` with `api-key` and `Accept: application/vnd.forem.api-v1+json`).
- **Rate Limits & Quotas:** `POST /api/articles` capped at 10 req/30s; `PUT /api/articles/:id` capped at 30 req/30s.
- **Policy & Operational Risks:** Thin promotional posts violate DEV content standards and hurt SEO.
- **Risk Mitigation:** Default `published: false` (server-side draft) so the author inspects formatting before publishing; include `canonical_url` and substantial technical value.
- **Bedo Fit & Audience (`en` + `tr`):** Strong developer SEO for deep dives on Electron efficiency, spring-physics Island UX, and Windows desktop integration.
- **1:1 Visual Formats:** Long-form engineering tutorial (`en` primary + `tr` companion summary) with embedded 1:1 GIFs.

#### 13. Hashnode (`hashnode`)
- **Official Sources:**  
  - `https://apidocs.hashnode.com/`
- **Mechanism:** `api` (GraphQL `https://gql.hashnode.com` `createDraft` / `publishPost`).
- **Rate Limits & Quotas:** Backend request-rate throttling (`429`) and pagination/query-depth operational bounds (no fixed public numeric table published on `apidocs.hashnode.com`).
- **Policy & Operational Risks:** Duplicate syndication without `originalArticleURL` harms search ranking.
- **Risk Mitigation:** Default to `createDraft` unless explicitly approved with `published: true`, set `originalArticleURL`, and handle `429` without blind retries.
- **Bedo Fit & Audience (`en` + `tr`):** Developer blog and newsletter subscribers discovering desktop/AI engineering stories.
- **1:1 Visual Formats:** Architecture blog post with canonical URL (`en` primary + `tr` edition).

#### 14. YouTube Shorts (`youtube_shorts`)
- **Official Sources:**  
  - `https://developers.google.com/youtube/v3/docs/videos/insert`  
  - `https://developers.google.com/youtube/v3/guides/implementation/videos`
- **Mechanism:** `api` (YouTube Data API v3 `videos.insert` with OAuth 2.0 `youtube.upload` scope).
- **Rate Limits & Quotas:** Default `videos.insert` bucket supports ~100 uploads/day (1,600 units/upload inside 10,000 units/day default project quota, resetting midnight PT). Service accounts are unsupported; exceeding defaults or opening OAuth consent beyond 100 users requires a Google API Compliance Audit.
- **Policy & Operational Risks:** Unverified OAuth consent screens restrict multi-user flows; auto-publishing unreviewed Shorts risks channel quality flags.
- **Risk Mitigation:** Authenticate via channel-owner OAuth, default `privacyStatus: "private"` during staging, require explicit approval for `"public"`, and fall back cleanly to a `semi_auto` upload pack if OAuth or local video media is missing.
- **Bedo Fit & Audience (`en` + `tr`):** Evergreen search and Shorts discovery for "Dynamic Island on Windows" in both English and Turkish.
- **1:1 Visual Formats:** 9:16 vertical 15–45s cut of real Dynamic Island voice, music, and Peek flows.

#### 15. TikTok (`tiktok`)
- **Official Sources:**  
  - `https://developers.tiktok.com/doc/content-posting-api-overview`
- **Mechanism:** `api` (Content Posting API `/v2/post/publish/video/init/` or Inbox `/v2/post/publish/inbox/video/init/`).
- **Rate Limits & Quotas:** Init capped at 6 req/min per user token (Creator Info 20/min, Status 30/min, ~15 posts/day/creator). Unaudited apps are locked to `SELF_ONLY` (private) and max 5 users/24h.
- **Policy & Operational Risks:** Pre-selecting `PUBLIC_TO_EVERYONE` or posting publicly before passing TikTok API UX Review & Audit is blocked and violates developer terms.
- **Risk Mitigation:** Default `privacyLevel: "SELF_ONLY"` (or TikTok Inbox draft mode) so the creator finalizes sound/captions inside TikTok, and export a `semi_auto` creator pack whenever a public MP4 URL is unavailable.
- **Bedo Fit & Audience (`en` + `tr`):** High-velocity visual discovery for Windows setup and AI companion clips across global (`en`) and Turkish (`tr`) feeds.
- **1:1 Visual Formats:** 9:16 15–30s real-app Island + Music Karaoke + Bedo Buddy hook clip.

#### 16. Instagram Reels (`instagram_reels`)
- **Official Sources:**  
  - `https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/content-publishing`  
  - `https://developers.facebook.com/docs/instagram-api/guides/content-publishing`
- **Mechanism:** `api` (two-step `POST /{ig-user-id}/media` container + `POST /{ig-user-id}/media_publish` after `GET /{ig-user-id}/content_publishing_limit`).
- **Rate Limits & Quotas:** Dynamic `GET /{ig-user-id}/content_publishing_limit?fields=config,quota_usage`: standard `quota_total: 50` posts per 24h (`86400`s) rolling window (some guides cite up to 100; runtime code reads `config.quota_total` dynamically); general Graph API scales with `4800 * impressions`. Requires Business/Creator account and public MP4 URL.
- **Policy & Operational Risks:** Missing public MP4 URLs or posting repetitive Reels lowers reach and fails container checks.
- **Risk Mitigation:** Check `content_publishing_limit` dynamically before container creation, require a public MP4 URL (or return a `semi_auto` fallback pack), and enforce human approval.
- **Bedo Fit & Audience (`en` + `tr`):** Design-centric desk-setup and Reels viewers attracted to Obsidian Liquid Glass and Light Theme aesthetics.
- **1:1 Visual Formats:** 9:16 Reel showcasing Obsidian Liquid Glass and Music ambient glow (`en` primary + `tr` caption).

#### 17. AlternativeTo (`alternativeto`)
- **Official Sources:**  
  - `https://alternativeto.net/faq/`
- **Mechanism:** `semi_auto` (manual listing/update dossier).
- **Rate Limits & Quotas:** Manual community/moderator review queue; verified email required.
- **Policy & Operational Risks:** Duplicate product submissions or misleading alternative tags trigger rejection.
- **Risk Mitigation:** Check existing listings first, maintain accurate license/platform metadata, and attach crisp 1:1 screenshots.
- **Bedo Fit & Audience (`en` + `tr`):** Evergreen search traffic for Windows Dynamic Island and desktop AI companion alternatives.
- **1:1 Visual Formats:** Listing update dossier + 1:1 real-app screenshots.

#### 18. Softpedia (`softpedia`)
- **Official Sources:**  
  - `https://win.softpedia.com/contact_submit.shtml`
- **Mechanism:** `semi_auto` (manual editorial & security scan submission dossier).
- **Rate Limits & Quotas:** Editorial and malware-scan review queue; requires live direct `.exe` download URL.
- **Policy & Operational Risks:** Broken download links, mismatched version numbers, or promotional hyperbole delay or block listing updates.
- **Risk Mitigation:** Export submission dossier only after the GitHub Release `Bedo-Setup-<version>.exe` URL is live and verified.
- **Bedo Fit & Audience (`en` + `tr`):** Builds third-party download trust and long-tail desktop software search visibility.
- **1:1 Visual Formats:** Editorial submission sheet + clean changelog + 1:1 screenshots.

---

## 4. Fail-Closed Pre-Publish Human Approval Gate

No draft may ever reach an external network endpoint or handoff export without passing the **Pre-Publish Human Approval Gate** implemented in `tools/growth/approvalGate.mjs`:

### 4.1 State Machine
```text
draft ──(review)──> reviewed ──(approve + SHA-256 hash)──> approved
  │                    │                                       │
  └──(reject)──> rejected <──(reject)──────────────────────────┤
                                                               ├──(dryRun: false + confirmLive: true + semi_auto)──> handoff_exported
                                                               └──(dryRun: false + confirmLive: true + api/webhook)──> dispatched
```

### 4.2 Cryptographic Content-Hash Binding (`contentHash`)
Before a record enters `approved`, `approvalGate.mjs` computes a deterministic SHA-256 digest over the canonicalized payload (deep recursive key sorting across all nested objects, preserving array order):
- `channelId`
- `mechanism`
- `primaryLanguage` (`'en'`)
- `supportedLanguages` (`['en', 'tr']`)
- `variants` (`en` and `tr` title, body, cta, hashtags, threadParts, link, mediaPrompt)
- `mediaAssets`
- `target` (e.g., approved webhook channel alias, repository, or author URN)
- `dispatchOptions` (`publishLanguage`, `published`, `allowUndraft`, `privacyStatus`, `privacyLevel`)

**Any post-approval edit** to copy, media, target, or visibility immediately invalidates `contentHash` and causes `assertCanPublishLive(...)` to throw `ApprovalRequiredError`.

### 4.3 Runtime Fail-Closed Rules
`assertCanPublishLive(...)` blocks dispatch unless **all 9 conditions** hold:
1. `dryRun === false` (default is `true`).
2. `confirmLive === true` (default is `false`).
3. `draft.status === 'approved'`.
4. `draft.approval.approvedBy` and `draft.approval.contentHash` are present.
5. Current time `nowMs <= Date.parse(draft.approval.expiresAt)` (default 72-hour TTL).
6. Exact `target` match: if `approval.target` is set, runtime `target` must strictly equal it; if `approval.target` is null/empty and runtime `target` is supplied, fail closed.
7. Exact `dispatchOptions` match: any runtime visibility/language flag (`publishLanguage`, `published`, `allowUndraft`, `privacyStatus`, `privacyLevel`) must strictly match the approved values.
8. Live recomputed `computeContentHash(draft) === draft.approval.contentHash`.
9. `draft.guardrailCheck.ok !== false` (zero decorative star icons/emojis, consumer jargon check passed).

In `scripts/growth-studio.cjs`:
- `publish` defaults to `--dry-run`.
- Passing `--live` without `--confirm-live` exits non-zero.
- Passing `--dry-run` and `--live` together exits non-zero (`CONFLICTING_FLAGS`).
- Passing `approve --channel all` with `--target` is rejected (`INVALID_FLAGS`).

---

## 5. Apple-Voice Bilingual Copy Templates (Consumer & Developer)

All consumer-facing copy obeys `AGENTS.md`: **pure Apple marketing voice** (human-first, calm, vivid, zero engineering jargon, zero decorative star emojis or AI cliché icons).

### 5.1 Consumer Announcement — English Primary (`en`)
> **Bedo 1.0.14 — Smarter, more personal.**  
> Your Dynamic Island on Windows just learned to act alongside you. With Bedo Operator, describe a multi-step task and watch it move across your screen—and steer it mid-flight whenever you want. Instant Peek now surfaces exchange rates, gold prices, unit conversions, colors, world times, and links the moment you select them, while Music, Mirror Studio, Focus, and Wardrobe bring calmer craft to every corner of your desktop.  
> **Download:** GitHub Releases (`Bedo-Setup-1.0.14.exe`)

### 5.2 Consumer Announcement — Turkish Support (`tr`)
> **Bedo 1.0.14 — Daha akıllı, daha kişisel.**  
> Windows üzerindeki Dynamic Island artık sizinle birlikte hareket ediyor. Bedo Operator ile adımları canlı izleyip istediğiniz an yönlendirin; seçtiğiniz döviz, altın, birim, renk, saat ve bağlantılar anında Ada’da belirsin. Yenilenen Müzik görünümü, halka ışıklı Mirror Studio, hassas Odak cetveli ve ülkenize özel bayram kıyafetleriyle Gardırop şimdi daha sade ve daha kişisel.  
> **İndir:** GitHub Releases (`Bedo-Setup-1.0.14.exe`)

### 5.3 Short-Form Social Hook (X / Bluesky / Shorts / TikTok / Reels — No Jargon, Clean Typography)
- **EN (<=280 chars, no URL in X primary post):**  
  `A weightless Dynamic Island for Windows—now with Bedo Operator, instant selection cards, ambient-glow Music, and Mirror Studio. Built to stay out of your way until the exact moment you need it.`
- **TR (<=280 chars):**  
  `Windows için zahmetsiz bir Dynamic Island. Bedo Operator, seçtiğiniz anda beliren bilgi kartları, ortam ışıklı Müzik ve Mirror Studio ile yalnızca ihtiyacınız olduğunda orada.`

### 5.4 Technical Factual Template (Hacker News `Show HN` / DEV / Hashnode)
- **Show HN Title (`<= 80` chars):**  
  `Show HN: Bedo – Open-source Dynamic Island and desktop AI companion for Windows`
- **Maker Comment Angle:** Explain the 0-FPS idle rendering approach on Windows 10/11, the spring-physics Island shell, local + web hybrid context, and direct installer download (`Bedo-Setup-1.0.14.exe`) with open source code—zero hype, zero superlatives.

---

## 6. Repository Integration & Modular Architecture

Aligned with `AGENTS.md`, growth automation is completely isolated from the Electron runtime and renderer bundles (`src/App.jsx`, `src/SettingsApp.jsx`, `electron/main.cjs` remain untouched):

```text
tools/growth/
  channels.mjs          # Frozen 18-channel verified registry
  templates.mjs         # Bilingual (en primary + tr support) formatters & guardrails
  draftGenerator.mjs    # Reads package.json + src/releases/releasesData.mjs (read-only)
  approvalGate.mjs      # SHA-256 contentHash ledger & fail-closed assertCanPublishLive()
  publishers.mjs        # Gated API/webhook adapters + semi_auto copy-pack exporter
  auditRubric.mjs       # Objective completeness, source, approval & language rubric
scripts/
  growth-studio.cjs     # Thin CJS CLI (draft, review, approve, reject, publish, audit)
tests/
  growth-automation.test.mjs
  growth-approval-gate.test.mjs
.growth-queue/          # Git-ignored local workspace for campaign drafts & approval ledgers
```

### Release Pipeline Synergy (`scripts/publish-release.cjs`)
1. Prepare release assets via `npm run build` -> `node scripts/prepare-release.cjs` -> `electron-builder --win nsis` -> `python scripts/generate-release-gif.py <version>`.
2. Generate bilingual growth campaign drafts:
   ```powershell
   node scripts/growth-studio.cjs draft --version 1.0.14 --out .growth-queue
   ```
3. Review `.growth-queue/preview.md` (`en` + `tr` copy, 1:1 visual references, rate limits).
4. Approve individual channels explicitly:
   ```powershell
   node scripts/growth-studio.cjs approve --channel bluesky --by Bedirhan --out .growth-queue
   ```
5. Dry-run first, then dispatch live only with explicit `--live --confirm-live`:
   ```powershell
   node scripts/growth-studio.cjs publish --channel bluesky --dry-run --out .growth-queue
   node scripts/growth-studio.cjs publish --channel bluesky --live --confirm-live --out .growth-queue
   ```

---

## 7. Operational & Credential-Security Requirements

1. **Environment Variables Only:** All API tokens and webhook URLs (`GITHUB_TOKEN`, `DISCORD_WEBHOOK_URL`, `BLUESKY_HANDLE`, `BLUESKY_APP_PASSWORD`, `MASTODON_INSTANCE`, `MASTODON_ACCESS_TOKEN`, `X_BEARER_TOKEN`, `LINKEDIN_ACCESS_TOKEN`, `LINKEDIN_AUTHOR_URN`, `DEVTO_API_KEY`, `HASHNODE_TOKEN`, `HASHNODE_PUBLICATION_ID`, `YOUTUBE_OAUTH_ACCESS_TOKEN`, `TIKTOK_ACCESS_TOKEN`, `INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_USER_ID`) are read exclusively from `process.env`.
2. **Zero Secret Persistence:** `.growth-queue/` is listed in `.gitignore` and stores only drafts, approval metadata, hashes, and sanitized receipts—never tokens, Authorization headers, or webhook URLs.
3. **Platform Compliance Safeguards:**
   - **TikTok:** Unaudited apps default to `SELF_ONLY` (private) or Inbox draft handoff; never pre-select `PUBLIC_TO_EVERYONE`.
   - **YouTube Shorts:** Channel-owner OAuth 2.0 only (`youtube.upload`), `privacyStatus: "private"` default; Google Compliance Audit required before scaling above 100 uploads/day or >100 external OAuth users.
   - **Instagram Reels:** Query `GET /{ig-user-id}/content_publishing_limit?fields=config,quota_usage` before container creation and enforce `quota_usage < config.quota_total` alongside a publicly reachable MP4 URL.
   - **X:** Omit external URLs from primary media tweets (`$0.015` tier) and place links in an approved reply (`$0.200` tier avoided on primary visual hook).
   - **Reddit & Hacker News:** Never dispatch automated HTTP posts; use `semi_auto` handoff packs only.
4. **No Blind Retries on Mutations:** Non-2xx and `429` responses surface structured `PublishHttpError` details (`status`, `retryAfterMs`, sanitized provider message) without blindly retrying non-idempotent `POST` requests.

---

## 8. Objective Evaluation Rubric (`tools/growth/auditRubric.mjs`)

Every release readiness check runs `node scripts/growth-studio.cjs audit` and `node --test tests/growth-automation.test.mjs tests/growth-approval-gate.test.mjs tests/release-state.test.mjs`:

| Rubric Dimension | Objective Verification Criteria |
|---|---|
| **1. Channel Completeness** | All 18 channels registered in `tools/growth/channels.mjs` and documented in `docs/growth/GROWTH_AUTOMATION_PLAN.md` with mechanism (`api`, `webhook`, `semi_auto`), rate limits, spam risk, content formats, and risk mitigations. |
| **2. Verified Sources** | Every channel has >= 1 exact verified `https://` official documentation URL. |
| **3. Fail-Closed Approval Gate** | Live dispatch blocked by default (`dryRun: true`, `confirmLive: false`), SHA-256 `contentHash` catches post-approval edits to copy, media, target, or visibility flags, and static audit confirms zero unguarded network calls outside `publishers.mjs`. |
| **4. Language Requirement** | Primary theme is English (`primaryLanguage: 'en'`) with full Turkish (`'tr'`) variants, audience profiles, and localized strategy on every channel and draft. |
| **5. Brand & Copy Guardrails** | Zero decorative star emojis or AI cliché icons anywhere; zero engineering jargon on `apple_consumer` channels; 1:1 real-app visual references (`docs/bedo-launch.mp4`, `build/icon.png`, `scripts/generate-release-gif.py`). |
| **6. Repo Compatibility & Tests** | Clean modular `.mjs`/`.cjs` layout under `tools/growth/` and `scripts/`, zero edits to core Electron/React app files, `.growth-queue/` ignored in `.gitignore`, and 100% passing unit + static security tests. |
