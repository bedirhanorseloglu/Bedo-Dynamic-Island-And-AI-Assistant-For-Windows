# Bedo previews and releases

For a preview alone, start at [Build a preview](#build-a-preview). Keep the current version and use a separate output directory. A release request also includes the version, installer and GitHub draft steps below.

## Decide what changed

1. Read [AGENTS.md](AGENTS.md) and the [design system](.21st/DESIGN.md). Check `git status --short`, `git tag --sort=-version:refname` and `package.json`. Identify the last **published** release and its commit. A local version bump may already be in progress.
2. Run `git log --oneline <previous-commit>..HEAD` and `git diff --stat <previous-commit>`. Review staged, unstaged and untracked changes for scope. Include only changes that will ship. Choose the next semantic version and keep the manifest and lockfile in sync.
3. For every distinct user-facing change, record its evidence in the diff, the action a person takes, the visible result, the production component and a unique preset. Use this list to check both languages and the exported scenes. Leave unchanged features out.

Prepend the version, ISO date, bilingual `headline` and `highlights` to [RELEASES](src/releases/releasesData.mjs). Preserve older entries. Give each highlight a stable `id`, a `preset`, localized `title` and `subtitle`, and `howTo: { tr: [...], en: [...] }`. Link `action.tab` only to a dedicated Settings page for that feature.

Write each title in 2–5 words. Use one short sentence for the benefit and concrete steps for the action. Use warm, plain Turkish and English throughout, without semicolons, internal terminology or decorative stars.

## Build a preview

**One change → one card → one scene.** Reuse that scene for the in-app preview and its GIF slide. Fidelity means preserving the app’s proportions and behavior. The capture canvas is landscape.

| Step | Where to work | What to check |
| --- | --- | --- |
| Find the real UI | [Existing scenes](src/components/whats-new/Release1015Scenes.jsx) and [legacy real scenes](src/components/whats-new/ReleaseLegacyRealScenes.jsx) | Follow the production imports. Older cards sometimes group features. Keep new scenes focused on a single action. |
| Stage the interaction | [RealIslandShowcaseHost](src/components/whats-new/RealIslandShowcaseHost.jsx) and [shared CSS](src/styles/island-components.css) | Mount the production React component with local sample data and isolated callbacks. Use the host’s uniform scaling. Keep production type, spacing, controls and motion. |
| Connect the card | [Preview catalog](src/releases/previewCatalog.mjs) and [WhatsNewVisualStage](src/components/whats-new/WhatsNewVisualStage.jsx) | Register the exact preset and named scene export. Check the [page](src/components/whats-new/WhatsNewPage.jsx) and [modal](src/components/whats-new/WhatsNewModal.jsx). |
| Connect the export | [ReleaseShowcaseCanvas](src/components/whats-new/ReleaseShowcaseCanvas.jsx) and [capture script](scripts/capture-release-gif.cjs) | Match the badge, copy, scene order and slide count to the target release. Reuse the same scene component. |

**Example · a volume change.** Start with the real volume control at 46%. Move the cursor to the slider, change the local value to 68%, then hold the updated fill and number long enough to read. Leave the computer’s volume untouched. Give any clock change its own scene.

- Use a focused scene module and co-located CSS under `src/components/whats-new/`. Keep timing logic testable. Use offline fixtures for content, never private messages, live accounts or real system actions. Avoid placeholder bars, redrawn controls and legacy `wn-sim-*` layouts.
- Pass language and personalized appearance through the entire scene. Use `resolveRoboAppearance(settings)` and `<BedoLogoMark appearance={settings} />`. Check outfit, seasonal behavior, body and eye colors. For personalized capture pass `--appearance <json-file>` with only outfit, seasonalOutfits, bodyColor and eyeColorHex. Use `--lang tr` for Turkish. English is the capture default.
- Show the initial state, one action and a readable result within the recorded time. Keep the target stationary during the click. Cancel timers and observers on unmount. With reduced motion, show a meaningful settled state.

### Deliver the interactive preview

1. Use [HudScene](src/components/whats-new/ReleaseArchiveScenes.jsx) as a minimal working example. Export a named function in a focused module. Import the module namespace and spread it into `scenes` in the player. Add a catalog entry like `scene('HudScene', ['%25', '25%'], ['%75', '75%'])` under the matching preset. Each label pair corresponds to one zero-based `step`. Pass `langCode` and `appearance` through to the real UI. Keep any local callbacks isolated.
2. Use the shared player for scheduling, offscreen suspension, reduced motion and replay. The first step shows the starting state. The last shows the result. Keep controls outside the inert island. Test each step in any order. Never introduce a second loop inside the scene.
3. Run the commands below and return a clickable **Önizle** link to the HTML. Append a preset after the path to generate a single-card preview. Use the same HTML for manual review in both languages and themes. No server or real account is required.

```powershell
$version = node -p "require('./package.json').version"
$html = Join-Path $env:TEMP "Bedo-$version.html"
npm.cmd run preview:release -- $version $html
node --test tests/release-preview.test.mjs tests/release-state.test.mjs tests/whats-new-page.test.mjs
```

The page, modal, standalone HTML and recorder share the player. The version selects the release data, badge, copy and ordered presets. The recorder checks the built manifest against the source and rejects missing or repeated presets. Keep the full list of changes regardless of length.

Packaging runs the preview test and regenerates `build/previews/Bedo-<version>.html` from the package version. If the version or scene is missing, fix the release data before packaging. Keep the review file local.

## Record and review

Use PowerShell from the repository root after [local setup](README.md#run-locally-on-windows). Install the gifski CLI or provide Python with `imageio-ffmpeg`. Capture reads the built `dist/` through `?window=showcase`. Rebuild after every visual change, even with Vite running.

```powershell
node --test tests/release-preview.test.mjs tests/release-state.test.mjs tests/whats-new-page.test.mjs
npm.cmd run build
$version = node -p "require('./package.json').version"
$review = Join-Path $env:TEMP "bedo-$version-$(Get-Date -Format yyyyMMddHHmmss)"
npx.cmd electron scripts/capture-release-gif.cjs $version "$review/preview.gif" --preview-dir $review
```

Stop on a failed step. The current recorder targets 880 × 480, 12 fps and 4.5 seconds per slide. Each `slide_N.png` samples about one second into the slide. Inspect **every PNG and the entire GIF loop**. A still can miss the outcome.

- [ ] Compare the scene with the live feature. Check the action, end state, loop boundary, cursor alignment, clipping, contrast and text at actual size.
- [ ] In Settings, switch between Turkish and English, light and dark, default and customized Bedo. Check reduced motion, previous/next navigation and reopening the preview.
- [ ] Verify every expected ID appears once, in order, with the right version and matching copy. Report any checks you could not perform.

## Package and hand off

Use a trusted Windows code signing certificate. For a hardware token, connect it and set `BEDO_CERT_SHA1` to the certificate thumbprint in the Windows certificate store. For a file, set `WIN_CSC_LINK` to its absolute path outside the repository and supply `WIN_CSC_KEY_PASSWORD` via a secret manager. Keep private keys and passwords out of Git. Run `npm.cmd run sign:check` before staging. This checks configuration only. Packaging checks Windows trust and a timestamp on the application and installer before handing the installer to the publisher.

For release requests, run the relevant feature tests and the build above, then stage the Python runtime and create the Windows installer. Run these commands in the same shell after reviewing the GIF.

```powershell
node scripts/prepare-release.cjs
node scripts/windows-signing.cjs package
Copy-Item -LiteralPath "$review/preview.gif" -Destination "release/bedo-$version-showcase.gif"
```

The packaging command builds the Microsoft Store MSIX and the signed GitHub installer from the same staged files. Check `output/store/Bedo-<version>-x64.msix` and report its path. The Store identity must remain unchanged and its package version must be the release version with a fourth component of zero. Check the previous Partner Center submission before choosing a higher version. Keep the MSIX for Partner Center submission. A GitHub draft does not update the Store. Never submit or publish automatically.

Check existing files before replacing them. The interactive `npm run release` helper changes the version and clears `release/`. Keep reviewed media outside that folder until packaging is complete.

Verify the installer name, version and checksum against `release/latest.yml`. Open the final GIF. Prepare a **draft only** in [GitHub Releases](https://github.com/bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/releases). Give **English** and **Türkçe** matching coverage, with one short benefit per feature. Leave the draft editor open for uploads and return its link with these exact files.

- `release/Bedo-Setup-<version>.exe`
- `release/latest.yml`
- `release/bedo-<version>-showcase.gif`

[Campaign drafts](docs/growth/GROWTH_AUTOMATION_PLAN.md) have their own approval process. Release preparation never publishes a campaign.
