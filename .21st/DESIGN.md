# Bedo Design System Specification

> **For AI Assistants:** This document is the canonical design and architectural contract for **Bedo** (Windows Dynamic Island & AI Assistant). Read it before proposing or implementing any UI, styling, motion, or copy changes. Legacy CSS prefixes use `twocode-*`; the product name is **Bedo**.

---

## 1. Product Identity & Tech Stack

| Attribute | Value |
| :--- | :--- |
| **Product** | Bedo (`com.bedo.assistant`, internal legacy token prefix `twocode-`) |
| **Category** | Windows desktop productivity overlay (Dynamic Island + AI Assistant + companion Settings window) |
| **Stack** | React 19, Vite 6, Electron 36, `motion` (Framer Motion), `lucide-react` |
| **Themes** | Dual-mode Liquid Glass: `dark` (default) and `light` (`:root[data-theme="light"]`) |
| **Density** | Compact, desktop-overlay optimized, antialiased (`-webkit-font-smoothing: antialiased`) |
| **Primary Surface Files** | `src/styles.css` (island & HUDs), `src/settings.css` (settings window), `src/theme/*` (light theme + runtime helpers), `src/typography.css` & `src/typography.js` |

---

## 2. Design Philosophy (HIG Principles)

Bedo follows four Apple-inspired interface principles adapted for Windows desktop overlays:

1. **Clarity over Decoration:** Every pixel inside the Dynamic Island earns its place. Use restrained surfaces, calm blue-grey secondary accents, crisp typographic hierarchy, and intentional empty states. Never add promotional clutter or decorative "AI sparkle" motifs.
2. **Materiality (Liquid Glass):** Surfaces are translucent layered glass, not flat opaque rectangles. Subtle top specular sheen (`linear-gradient(172deg, ...)`) + hairline borders (`1px` low-opacity edge) + controlled `backdrop-filter` blur give depth without fighting the user's wallpaper.
3. **Spatial Continuity:** One persistent morphing shell (`.notch-morph-shell`) transitions seamlessly across all states—idle pill, mini-progress, HUD, notification toast, compact music/focus bars, and expanded panel—anchored top-center to the display edge (or floating `margin-top: 8px`).
4. **Restraint & Zero-Cost Idle:** Motion is short, physical, and purposeful. When nothing is actively changing, the shell settles into a true **0-FPS resting idle** state. Animations always respect `prefers-reduced-motion`.

---

## 3. Color & Material Tokens

### 3.1 Core tokens in the Island stylesheets

```css
/* Dark Theme (Default) */
--twocode-surface-base: #000000;
--twocode-surface-base-rgb: 0, 0, 0;
--twocode-surface-raised: #101013;
--twocode-text-primary: #ffffff;
--twocode-text-primary-rgb: 255, 255, 255;

/* Accents & Semantic States */
--twocode-accent-blue: #3b82f6;
--twocode-accent-blue-rgb: 59, 130, 246;
--twocode-focus-blue-rgb: 137, 180, 255;
--twocode-focus-blue-soft-rgb: 115, 165, 255;

/* Bedo / Robo Emotional Feedback */
--twocode-robo-happy-rgb: 117, 255, 176; /* #75ffb0 */
--twocode-robo-happy-soft: #b9f5d0;
--twocode-robo-curious: #ffd479;
--twocode-robo-glow: #a9c8ff;

/* Glass Scrollbars */
--glass-scrollbar-size: 6px;
--glass-scrollbar-thumb: rgba(255, 255, 255, 0.16);
--glass-scrollbar-thumb-hover: rgba(255, 255, 255, 0.32);
--glass-scrollbar-border: rgba(255, 255, 255, 0.14);
```

### 3.2 Light Theme Overrides (`:root[data-theme="light"]` in `src/theme/light-shell-and-hud.css`)

```css
--twocode-text-primary: #182235;
--twocode-text-primary-rgb: 24, 34, 53;
--twocode-surface-raised: rgba(255, 255, 255, 0.94);
--twocode-surface-base-rgb: 24, 34, 53;
--glass-scrollbar-thumb: rgba(15, 23, 42, 0.18);
--glass-scrollbar-thumb-hover: rgba(15, 23, 42, 0.34);
--glass-scrollbar-border: rgba(15, 23, 42, 0.12);
```

### 3.3 Liquid Glass Surface Rules

* **Shell Opacity (`--island-bg-opacity`)** is computed dynamically by `resolveShellBgOpacity(theme, seeThrough)` in `src/theme/themeState.mjs` (where `seeThrough` ranges `0..80`):
  * **Dark:** `0.98` (0%) → `0.96` (4%) → `0.24` (80%).
  * **Light:** `0.72` (0%) → `0.69` (4%) → `0.18` (80%) — stays genuinely translucent frosted glass, never flat opaque white.
* **Blur Discipline:**
  * Dark `.is-see-through`: `backdrop-filter: blur(22px) saturate(165%)`.
  * Light shell: `backdrop-filter: blur(28px) saturate(190%) brightness(1.1)`.
  * **Always disable `backdrop-filter` during morphs** (`.notch-morph-shell.is-morphing` and `.morph-layer:not(.is-visible)`) to keep transitions smooth.
* **Adaptive Contrast on Light Glass:** Use `resolveLightAmbientRgb()` and `adaptHexForLightSurface()` in `src/theme/themeState.mjs` to clamp washed-out cover-art or clock colors into legible jewel-toned hues (`luminance <= 0.42`, default light clock `#1e293b`, dark clock `#ffffff`).
* **Secondary Dark Theme Pattern:** Whenever adding new UI, ship paired `:root[data-theme="light"]` overrides in the component's CSS or under `src/theme/light-*.css`.

---

## 4. Typography System

Source of truth: `src/typography.css` and `src/typography.js`. Users can customize both UI and numeric/clock fonts at runtime.

| Role | CSS Variable | Default Family | Notes |
| :--- | :--- | :--- | :--- |
| **UI / Body / Labels** | `--font-family-ui` | `'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, system-ui, sans-serif` | Also drives `--font-family-display`, `-body`, `-support`, `-label` |
| **Numbers / Clock** | `--font-family-number`, `--clock-number-font` | `'Oswald', sans-serif` | Always pair with `font-variant-numeric: tabular-nums` |
| **Code / Mono** | `--font-family-code` | `'JetBrains Mono', monospace` | Fixed code font with `tabular-nums` |

### Type Scale & Utility Classes

| Class | Size | Weight / Tracking | Usage |
| :--- | :--- | :--- | :--- |
| `.type-display` | `clamp(3.25rem, 10vw, 8rem)` | `700` | Hero clock / large display metrics |
| `.type-title` | `2rem` | `700` | Modal / major section titles |
| `.type-heading` | `1.125rem` | `650` | Card / panel headings |
| `.type-body` | `0.9375rem` (15px) | `400` | Primary prose, Robo replies |
| `.type-support` | `0.8125rem` (13px) | `400` | Secondary metadata, descriptions |
| `.type-label` | `0.6875rem` (11px) | `700`, `0.08em`, uppercase | Eyebrows, micro headers |
| `.type-micro` | `0.625rem` (10px) | `400`–`600` | Badges, compact timestamps |
| `.type-code` / `.type-number` | Inherit | `tabular-nums` | Inline code, live counters, clocks |

---

## 5. Geometry, Radii & Shell States

### 5.1 Corner Radii

* **Controls (buttons, inputs, chips):** `8px`
* **Cards / Option tiles:** `12px`–`18px`
* **Settings window:** `16px` (`sidebar: 212px` wide)
* **Standard panels:** `20px`
* **Expanded Dynamic Island:** `24px` (notch: `0 0 24px 24px`; floating: `24px`)
* **Modals (e.g. What's New):** `26px`
* **Floating pills / scrollbars / badges:** `999px`

### 5.2 Dynamic Island Shell States (`.notch-morph-shell`)

| State Class | Notch Border Radius | Floating Border Radius | Role |
| :--- | :--- | :--- | :--- |
| `.state-idle` | `0 0 11px 11px` | `999px` | Compact resting pill (`height: 22px`, `width: var(--collapsed-base-w, 152px)`) |
| `.state-mini-progress` | `0 0 6px 6px` | `999px` | Ultra-slim live progress strip |
| `.state-music-bar` / `.state-focus-bar` / `.state-focus-bar-media` | `0 0 13px 13px` | `999px` | Compact active media or focus bar |
| `.state-hud` | `0 0 18px 18px` (`19px` phone upload) | `999px` | Transient volume, brightness, mic, backlight, G-Helper, Aura, or phone HUD |
| `.state-notif-toast` | `0 0 22px 22px` | `22px` | Incoming notification toast |
| `.state-battery` | `0 0 24px 24px` | `24px` | Charging or low-battery alert |
| `.state-expanded` | `0 0 24px 24px` | `24px` | Full interactive dashboard & tab workspace |

---

## 6. Motion & Frame-Budget Architecture

Check [shell motion](../src/island/shellMotion.mjs), [Island styles](../src/styles/island-components.css) and [frame budget rules](../src/components/performance/frame-budget.css) before choosing timing.

* **Primary Easing Curve:** `cubic-bezier(0.22, 1, 0.36, 1)` (swift deceleration, spring-like without overshoot jitter).
* **Reference durations** (prefer the active component’s own transition)
  * Shell morph (`width`, `height`, `border-radius`, `opacity`, `margin-top`): `220ms`
  * Shell `transform`: `240ms`
  * Micro hover/color feedback: `160ms`–`220ms`
* **Hardware Composition:** Use `transform: scale(var(--island-scale, 1)) translateZ(0)` with `transform-origin: top center` and `contain: layout style`.
* **Off-Screen Layer Detachment:** Hidden layers (`.morph-layer:not(.is-visible)`) and their pseudo-elements (`::before`, `::after`) MUST have `animation: none !important` and `backdrop-filter: none !important`.
* **True 0-FPS Resting Idle:** Under `body.is-resting-idle`, suppress infinite micro-animations inside `.layer-idle .robo-eyes-wrap` (unless an explicit one-shot reaction like `reaction-*`, `poke-boop`, `poke-dance`, or `dizzy` is active). Keep static crisp indicators instead of infinite opacity wobbles.
* **Audio Visualizer:** Equalizer bars are VSync-paced at 30 FPS via `--eq-bar-1..4` CSS variables—never continuous 240Hz CSS keyframes.
* **Accessibility:** All animations MUST honor `@media (prefers-reduced-motion: reduce)`.

---

## 7. Personalized Bedo (Mascot) Rules

Whenever Bedo appears in UI, modals, settings, or "What's New" cards:

* **Always render the user's personalized Bedo** using:
  * `resolveRoboAppearance(settings)` from `src/roboAppearance.mjs` (`outfit`, `seasonalOutfits`, `bodyColor`, `eyeColorHex`)
  * `<BedoLogoMark appearance={settings} />` from `src/components/BedoLogoMark.jsx`
* **Default fallback only** when user settings omit fields: `outfit: 'None'`, `bodyColor: 'Night'` (`#27272a`), `eyeColorHex: '#ffffff'`.
* **Available Body Palette (`ROBO_BODY_PALETTE`):** Cloud `#f4f4f5`, Mint `#6ee7b7`, Sky `#7dd3fc`, Rose `#f9a8d4`, Classic `#4b5563`, Night `#27272a`, Blue `#3b82f6`, Purple `#8b5cf6`, Pink `#ec4899`, Gold `#f59e0b`.
* **Keep reactions brief and expressive**, respecting reduced motion and the idle frame budget.

---

## 8. Established Component & Screen Decisions

| Surface | Design Decision |
| :--- | :--- |
| **Home Dashboard** | Large customizable hero clock + 3 functional summary cards. Restrained surfaces, softer contrast, clear type hierarchy, calm blue-grey dock accent. |
| **Notification History** | Icon-only bell beside the home top-bar menu with a quiet blue-grey accent. Opens a compact popover with spacious centered empty state, subtle row surfaces, per-item delete, and clear-all actions. |
| **Robo Chat** | Compact horizontal provider switcher above a full-width answer surface. Render replies as safe Markdown blocks (paragraphs, lists, headings, quotes, code). |
| **Music Player** | Album-led two-column layout: square cover art, clear now-playing metadata, readable timeline, centered transport controls, and a minimal empty state sized for the island. |
| **Agenda View** | Weekly date strip as the primary daily planner with a clear blue-grey selected day, restrained event rows, and intentional empty state. Retain month view as an alternate mode. |
| **What’s New page, modal and GIF** | One change per card and scene. Use the same production component and interaction in every format. See the [preview workflow](../RELEASE.md#build-a-preview). |

### Motion review

1. Identify the control that changes and keep it in the same place as the user acts. Preserve the shell anchor and let the result settle before moving on.
2. Mount the actual component in [RealIslandShowcaseHost](../src/components/whats-new/RealIslandShowcaseHost.jsx). Let the host fit the whole scene. Avoid shrinking labels or stretching individual controls to fit.
3. Compare the preview with the app side by side. Check the longest translated label, customized Bedo, both themes and reduced motion. Reopen the scene to catch duplicate timers or a stale first frame.
4. For GIFs, review the click, final state and loop at playback speed. Follow [recording and review](../RELEASE.md#record-and-review) for capture settings.

---

## 9. Strict Guardrails for AI Tools

### Must
* **Preserve** the Dynamic Island silhouette, top-center anchor, notch/floating duality, and compact density.
* **Support both Dark and Light Liquid Glass** themes for every new or edited surface.
* **Write modular code:** Place new UI & co-located styles in `src/components/<feature>/`, pure logic in `src/<domain>/`, and Electron services in `electron/<service>.cjs`. Keep host files (`App.jsx`, `SettingsApp.jsx`, `main.cjs`, `preload.cjs`) thin.
* **Use `tabular-nums`** for all clocks, timers, counters, percentages, and performance metrics.
* **Respect `prefers-reduced-motion`** and preserve the 0-FPS idle budget.
* **Use the user's personalized Bedo** via `resolveRoboAppearance(settings)` and `<BedoLogoMark />`.
* **Keep copy crisp & bilingual** where localized (`src/i18n/tr.js` and `src/i18n/en.js`).

### Avoid
* **Avoid dot separators** (`·`, `•`) between values, labels and metadata across Bedo. Use spacing or a subtle 1px vertical divider. Keep numeric punctuation intact.
* **Never** use `Sparkles` icons, `✨` emojis, rainbow AI gradients, or cliché AI ornamentation anywhere (UI, release notes, modals).
* **Never** add persistent promo or "What's New" banners to the expanded Dynamic Island home screen.
* **Never** append large new feature blocks directly into monolithic files (`src/App.jsx`, `src/SettingsApp.jsx`, `src/styles.css`, `src/settings.css`, `electron/main.cjs`).
* **Never** hardcode a static/unpersonalized Bedo character.
* **Never** run continuous infinite keyframes or `backdrop-filter` blur inside hidden morph layers or resting idle states.
* **Never** render light theme as flat opaque white—always preserve frosted translucency and jewel-toned contrast clamping.

---

## 10. Quick Source Map (Verify Before Editing)

| Area | Path |
| :--- | :--- |
| Island & HUD base tokens/styles | `src/styles.css` → `src/styles/island-components.css` → `src/styles/island/` |
| Settings window styles | `src/settings.css` |
| Light theme overrides | `src/theme/light-shell-and-hud.css`, `src/theme/light-island-tabs.css`, `src/theme/light-settings.css` |
| Theme math (opacity, ambient RGB, contrast clamp) | `src/theme/themeState.mjs` |
| Typography tokens & font loader | `src/typography.css`, `src/typography.js` |
| Personalized Bedo appearance | `src/roboAppearance.mjs`, `src/components/BedoLogoMark.jsx` |
| Frame budget & 0-FPS idle rules | `src/components/performance/frame-budget.css`, `src/performance/frameBudget.mjs` |
| Localization (`tr` / `en`) | `src/i18n/tr.js`, `src/i18n/en.js` |
| Architecture & release rules | [AGENTS.md](../AGENTS.md) and [RELEASE.md](../RELEASE.md) |
