<div align="center">

<img src="build/icon.png" alt="" width="76" height="76" />

# Bedo for Windows

**One little Island. Right above your work.**

Change the song, check a message, or ask Bedo a question.<br/>
It all happens at the top of your screen.

**[Download for Windows](https://github.com/bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/releases/latest)** &nbsp;&nbsp; [Website](https://bedodynamicisland-web.vercel.app/) &nbsp;&nbsp; [Try the Island](https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/demos/#island) &nbsp;&nbsp; [Türkçe önizle](https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/demos/?lang=tr#island)

<a href="https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/demos/#live-lyrics-tab-jump"><img src="docs/demos/bedo.gif" width="880" alt="Bedo showing live lyrics, clock customization, stacked notifications and a focus timer on Windows" /></a>

<sub>Windows 10 and 11 (64-bit) &nbsp; | &nbsp; English and Turkish &nbsp; | &nbsp; Free and open source</sub>

</div>

## A song, a message, a moment to focus.

Bedo brings a Dynamic Island to Windows. It opens when you need a little more room, then folds back into the edge of your screen.

**Find the tab that’s playing.** Follow the lyrics as the song plays. Select the album cover to go straight to its browser tab. [Try Music →](https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/demos/#live-lyrics-tab-jump)

**Catch up at a glance.** A message appears in the Island. When another arrives, open the stack, read what matters and dismiss one at a time. [Try notifications →](https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/demos/#island-only-banners)

**Keep your place.** Start a focus timer and let it shrink beside your music. If you open a distracting app, Bedo can give you a few seconds to decide whether to stay. [Try Focus Guard →](https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/demos/#pause)

## Meet the assistant in the Island.

Ask Bedo to set a timer or open an app. With **Bedo Buddy**, point to a passage or a line of code and ask what it means. While you work, Bedo can also tell you when Claude Code, Codex CLI, Gemini CLI or Antigravity finishes a task or needs your approval.

[Preview a conversation](https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/demos/#chat-studio) &nbsp;&nbsp; [Follow a coding agent](https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/demos/#agent-bridge)

## Make it yours.

| Try it in your browser | What to look for |
| --- | --- |
| [Island and battery](https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/demos/#island) | Float the Island below the screen edge and see the charge inside the battery. |
| [Clock and controls](https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/demos/#control-center-clock-apps) | Change the clock style or adjust the volume. |
| [Notes and quick previews](https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/demos/#notes-canvas-peek) | Capture a thought and open a notification stack. |
| [Game mode](https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/demos/#play) | Hide the Island during play and bring up the brightness indicator. |
| [Light and dark](https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/demos/#liquid-glass-light) | See how the glass changes against a lighter desktop. |

The [interactive gallery](https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/demos/) uses sample data. Replay a scene or step through it at your own pace. No installation required.

## Get started

1. Open the [latest release](https://github.com/bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/releases/latest), download `Bedo-Setup-<version>.exe` and run it.
2. Open the Island at the top of your screen. Play a song or start a timer in **Focus**.
3. Explore **Settings → What’s New** for guided previews, or **Settings → Wardrobe** to give Bedo a new look.

**Do I need an AI key?** Music, timers, calendar, notes and system controls work without one. For AI features, add a Gemini, OpenAI or Anthropic key in **Settings → AI & Chat**. Features and costs depend on your provider.

**Can I send files from my phone?** Open **QR Drop** and scan the code with your phone. Both devices need to be on the same local network.

[Watch the launch film](docs/bedo-launch.mp4) &nbsp;&nbsp; [Release notes](https://github.com/bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/releases) &nbsp;&nbsp; [llms.txt](https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/llms.txt)

---

## Run locally on Windows

Install Node.js with npm. From the repository root, run these commands in PowerShell.

```powershell
npm.cmd ci
npm.cmd run dev:vite
```

Keep Vite running on `http://localhost:5173`. In a second terminal at the repository root, run `npm.cmd run dev:electron`. To try the built renderer, stop Vite, run `npm.cmd run build`, then run `npm.cmd start`.

To rebuild the interactive gallery from the app’s preview components, run `node scripts/readme-gallery/build.mjs` and open `docs/demos/index.html`. After building the renderer, use the [release recorder](RELEASE.md#record-and-review) with `--readme` to capture the monitor view without a version badge.

```powershell
$version = node -p "require('./package.json').version"
npx.cmd electron scripts/capture-release-gif.cjs $version docs/demos/bedo.gif --readme --preview-dir output/readme-review
```

## Contribute

| Task | Start here |
| --- | --- |
| Change app behavior or add a module | [Repository rules](AGENTS.md) |
| Design an interaction or animation | [Design system](.21st/DESIGN.md) |
| Build a What’s New scene or export a GIF | [Preview workflow](RELEASE.md#build-a-preview) |
| Prepare a Windows installer and GitHub draft | [Release checklist](RELEASE.md) |
| Prepare campaign drafts | [Distribution plan](docs/growth/GROWTH_AUTOMATION_PLAN.md) |

<details>
<summary><strong>Architecture & Project Structure</strong></summary>

<br/>

```mermaid
flowchart LR
    subgraph Renderer["React 19 + Motion UI"]
        Island["Dynamic Island"]
        Music["Music & Karaoke Stage"]
        Settings["Obsidian Glass Settings"]
    end

    subgraph Main["Electron 36 Main Process"]
        IPC["IPC Bridge (preload.cjs / main.cjs)"]
        Agents["Agent Watcher (Claude / Codex / Gemini / Antigravity)"]
        BedoAI["Bedo Runtime (Voice, Vision & Actions)"]
        Bootstrap["Silent Python Runtime Bootstrap"]
        Drop["LAN QR Drop Server"]
    end

    subgraph OS["Windows 10 / 11"]
        WinPS["PowerShell & Win32 Bridges (Media, BT, Wi-Fi, Focus)"]
        Apps["Start Menu & Store App Auto-Discovery"]
    end

    Island <--> IPC
    Music <--> IPC
    Settings <--> IPC
    IPC <--> Agents
    IPC <--> BedoAI
    Bootstrap --> BedoAI
    IPC <--> Drop
    IPC <--> WinPS
    IPC <--> Apps
```

```text
├── build/                 # App icons (.ico, .png) & installer assets
├── docs/                  # Interactive demos & launch film (GitHub Pages)
├── electron/
│   ├── main.cjs           # Electron lifecycle, IPC, atomic settings & single-instance lock
│   ├── preload.cjs        # Secure contextBridge API
│   ├── bedo-service.cjs   # Voice, vision & action runtime manager
│   └── bedo-runtime/      # Embedded Python assistant runtime, actions & SFX
└── src/
    ├── App.jsx            # Dynamic Island (shell and tab integration)
    ├── SettingsApp.jsx    # Obsidian Liquid Glass Settings window
    ├── components/        # MusicTabView, BedoStage, RoboEyes, FocusGuard & more
    └── styles.css         # Island stylesheet entry point
```

</details>

---

<div align="center">

<br/>

[MIT license](LICENSE) &nbsp;&nbsp; Crafted by [**Bedirhan Örseloğlu**](https://github.com/bedirhanorseloglu)<br/>
<sub>If Bedo helps your workflow, consider starring the repository or opening an issue with your feedback.</sub>

</div>
