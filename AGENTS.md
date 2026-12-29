# Bedo Modular Architecture Rule

When adding new features, UI surfaces, or backend capabilities to this repository, **always write modular code**:

1. **Separate modules over monolithic edits:**
   - Do not append large blocks of feature logic, state machines, UI subtrees, or CSS into monolithic files (`src/App.jsx`, `src/SettingsApp.jsx`, `electron/main.cjs`, `src/styles.css`, `src/settings.css`).
   - Extract new features into focused, single-responsibility modules:
     - Frontend UI & animations: `src/components/<feature>/...` with co-located styles (`<feature>.css`)
     - Pure domain data / state logic: `src/<domain>/...` (importable and testable in Node unit tests without Electron/DOM)
     - Electron main-process services: `electron/<service>.cjs` with dependency-injectable boundaries
2. **Thin integration hooks:**
   - Host files (`App.jsx`, `SettingsApp.jsx`, `main.cjs`, `preload.cjs`) should only import and wire the module via minimal props, IPC handlers, or callbacks.
3. **Testability:**
   - Add focused unit tests in `tests/<feature>.test.mjs` verifying pure logic and edge cases independently.

---

# Bedo Live Dev / Build Sync Rule

Whenever you finish editing UI or frontend files (`src/**`) in this repository:
- Check if `Bedo.exe` is running from the local workspace (`node_modules\electron\dist\Bedo.exe`) without Vite dev server (`http://localhost:5173`).
- If Vite dev server is not running, **always run `npm run build`** before reporting completion so `dist/` stays in sync — `electron/renderer-loader.cjs` automatically watches `dist/index.html` and hot-reloads the running Bedo windows.
- If `electron/*.cjs` files were modified while `Bedo.exe` is running, restart `Bedo.exe` so the main-process changes take effect immediately.

---

# Bedo Release & "What's New" Automation Rule

Whenever the user asks to **prepare, cut, or publish a new release** (e.g. *"release çıkar"*, *"yeni sürüm hazırla"*, *"güncelleme yayınla"*):

1. **Inspect changes automatically:**
   - Check `package.json` for the current version, determine the next semver version, and inspect `git log` / `git diff` since the previous release.
2. **Generate the "What's New" showcase automatically (`src/releases/releasesData.mjs`):**
   - Prepend a new release entry for the target version at the top of `RELEASES` in `src/releases/releasesData.mjs` without asking the user to write release notes manually.
   - Keep copy **ultra-concise and Apple-style** in both `tr` and `en` (max 3–4 highlights; 2–5 word title + 1 short sentence per highlight).
   - Pair each highlight with the best matching visual `preset` in `src/components/whats-new/WhatsNewVisualStage.jsx` (or add a clean new modular scene preset if a major new capability calls for its own animation).
   - **1:1 Real-App Visual Fidelity (Strict):** Every animation, visual scene, and GIF in "What's New" (`WhatsNewVisualStage.jsx`) must look **1:1 identical to how it actually appears in the real Dynamic Island and app** — real UI layout, real components, real Bedo appearance, real proportions, and real interactions. Never use abstract placeholder bars, generic rectangles, or simplified mockups; whatever is in the real app must be what is shown in the showcase.
3. **Design & Brand Guardrails (Strict):**
   - **Never** use `Sparkles` icons, `✨` emojis, or cliché AI decoration anywhere (UI, release cards, or GitHub Release notes).
   - **Never** add persistent promo/release banners to the expanded Dynamic Island home screen.
   - Always render **the user's personalized Bedo** (`outfit`, `bodyColor`, `eyeColorHex`, `seasonalOutfits` via `resolveRoboAppearance(settings)` in `src/roboAppearance.mjs` and `<BedoLogoMark appearance={settings} />` in `src/components/BedoLogoMark.jsx`) rather than a hardcoded static Bedo; only fall back to the default (`outfit: 'None'`, `bodyColor: 'Night'`, `eyeColorName: 'White'`, `eyeColorHex: '#ffffff'`) when the user has not customized those fields.
4. **GitHub Release Notes (Bilingual + Apple Marketing Language + Visual):**
   - Always write GitHub Release notes in **both Turkish and English** (`Türkçe` & `English` sections) with **zero** sparkles (`✨`).
   - **Pure Apple Marketing Language (Core Marketing Strategy):** Write in Apple's keynote / product-page voice — human-first, crisp, warm, and effortless, with **zero engineering jargon** (no internal filenames, APIs, protocols, or technical acronyms like UIA, OCR, RRF, SSE, UTF-8, DPI, or fallback chains). Cover every newly added user-facing feature without skipping any.
   - **1:1 Real-App Showcase GIFs:** Whenever generating release showcase animations (`.gif`) or screenshots for the GitHub Release, capture or render the **actual Dynamic Island & app UI 1:1** ("Gerçek uygulamada neyse tanıtımda da o olmalı") rather than schematic/abstract approximations.
   - **Draft Workflow:** When preparing the release on GitHub (`bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows`), save it as a **draft** (never auto-publish), leave the draft edit page open for binary uploads, and provide the exact `release/` files (`Bedo-Setup-<version>.exe`, `latest.yml`, and the showcase `.gif`).
5. **Verify & Build:**
   - Bump `version` in `package.json`, run `tests/release-state.test.mjs` (and relevant unit tests), and run the release build pipeline (`npm run build` -> `node scripts/prepare-release.cjs` -> `electron-builder --win nsis`).
