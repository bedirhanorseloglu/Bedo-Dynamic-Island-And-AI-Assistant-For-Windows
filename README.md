<div align="center">

<br/>

<img src="build/icon.png" alt="Bedo" width="84" height="84" />

# Bedo — Dynamic Island for Windows & AI Assistant

**A free, open-source Dynamic Island and multimodal AI companion for Windows 10 & 11.**

<br/>

[![Latest Release](https://img.shields.io/github/v/release/bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows?style=flat-square&color=111827&label=release)](https://github.com/bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/total?style=flat-square&color=111827)](https://github.com/bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/releases)
[![Stars](https://img.shields.io/github/stars/bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows?style=flat-square&color=111827)](https://github.com/bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/stargazers)
![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-111827?style=flat-square)
![Open Source](https://img.shields.io/badge/open%20source-yes-111827?style=flat-square)

<br/>

[Download for Windows](https://github.com/bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/releases/latest) &nbsp;·&nbsp; [Website (EN)](https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/en/) &nbsp;·&nbsp; [Web Sitesi (TR)](https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/) &nbsp;·&nbsp; [Release Notes](https://github.com/bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/releases) &nbsp;·&nbsp; [llms.txt](https://bedirhanorseloglu.github.io/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/llms.txt)

<br/>

</div>

---

<div align="center">

https://github.com/bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/raw/main/docs/bedo-launch.mp4

<sub><a href="docs/bedo-launch.mp4">Watch Launch Film</a> &nbsp;·&nbsp; Windows 10 & 11 (64-bit) &nbsp;·&nbsp; Open Source</sub>

</div>

---

## Designed to Stay Out of Your Way

**Bedo** brings an iPhone-style **Dynamic Island to Windows 10 and Windows 11**. Living quietly along the top edge of your screen and rendered in translucent **Obsidian Liquid Glass** with spring-physics motion, it expands only when you need it—uniting voice control, vision, live lyrics, system telemetry, local file sharing, and AI coding agent tracking in a single fluid notch surface.

<br/>

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Just Say “Bedo.”</h3>
      <p>Wake your desktop hands-free. Start a focus timer, launch apps, adjust volume or brightness, open folders, send WhatsApp messages, and trigger 20+ system actions—without touching your mouse.</p>
    </td>
    <td width="50%" valign="top">
      <h3>Multimodal Intelligence</h3>
      <p>Converse naturally with live voice and camera vision powered by <strong>Gemini</strong>, <strong>OpenAI</strong>, or <strong>Claude</strong>. Switch between six distinct Gemini Live voice personas: <em>Charon, Fenrir, Puck, Aoede, Kore,</em> and <em>Zephyr</em>.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Bedo Buddy</h3>
      <p>Point at anything on your screen—a stack trace, a math equation, a financial table, or foreign text—and get an instant, context-aware explanation right inside the Island.</p>
    </td>
    <td width="50%" valign="top">
      <h3>Live AI Agent Tracking</h3>
      <p>Keep your flow while <strong>Claude Code</strong>, <strong>Antigravity</strong>, <strong>OpenAI Codex CLI</strong>, and <strong>Gemini CLI</strong> work in the background. Bedo notifies you the moment a task finishes or needs approval.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Media & Live Karaoke</h3>
      <p>An ambient glow along the bottom edge adapts to your album art in real time, paired with synchronized lyrics and native Windows SMTC playback controls.</p>
    </td>
    <td width="50%" valign="top">
      <h3>Instant LAN QR Drop</h3>
      <p>Move files between your phone and PC over your local network in seconds. Scan the QR code inside the Island—no cables, no cloud uploads, no friction.</p>
    </td>
  </tr>
</table>

<br/>

### Nine Spaces. One Surface.

> **Home (`ANA`)** &nbsp;·&nbsp; **Music (`MÜZİK`)** &nbsp;·&nbsp; **QR Drop (`DROP`)** &nbsp;·&nbsp; **Bedo AI** &nbsp;·&nbsp; **Focus (`ODAK`)** &nbsp;·&nbsp; **Modes (`MODLAR`)** &nbsp;·&nbsp; **Notes (`NOT`)** &nbsp;·&nbsp; **Calendar (`AJANDA`)** &nbsp;·&nbsp; **Telemetry (`PERF`)**

Choose between **Attached** and **Floating** Island styles, and customize your resting telemetry (*Time, Battery, Wi-Fi, Bluetooth*) to match your workspace.

---

## Get Started in Seconds

1. **Download** the latest `Bedo-Setup-*.exe` from [**GitHub Releases**](https://github.com/bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/releases/latest).
2. **Launch** the installer. Bedo anchors itself cleanly at the top of your screen—Python and all runtime dependencies are bundled and configured silently on first start.
3. **Connect** your **Gemini**, **OpenAI**, or **Anthropic** API key in **Settings → AI & Chat** to unlock live voice, vision, and Bedo Buddy.

---

## For Developers

Built with **Electron 36**, **React 19**, **Motion** (spring physics), and **Vite 6**.

```bash
# Install dependencies
npm install

# Start development mode (Vite + Electron)
npm run dev

# Build production Windows installer
npm run dist
```

<details>
<summary><strong>Architecture & Project Structure</strong></summary>

<br/>

```mermaid
flowchart LR
    subgraph Renderer["React 19 + Motion UI"]
        Island["Dynamic Island (9 Tabs)"]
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
├── docs/                  # Interactive marketing website & launch film (GitHub Pages)
├── electron/
│   ├── main.cjs           # Electron lifecycle, IPC, atomic settings & single-instance lock
│   ├── preload.cjs        # Secure contextBridge API
│   ├── bedo-service.cjs   # Voice, vision & action runtime manager
│   └── bedo-runtime/      # Embedded Python assistant runtime, actions & SFX
└── src/
    ├── App.jsx            # Dynamic Island (9 tabs & spring-physics morphing)
    ├── SettingsApp.jsx    # Obsidian Liquid Glass Settings window
    ├── components/        # MusicTabView, BedoStage, RoboEyes, FocusGuard & more
    └── styles.css         # Core Dynamic Island & Liquid Glass design system
```

</details>

## At a Glance

| Attribute | Details |
| :--- | :--- |
| **Platform** | Windows 10 & Windows 11 (64-bit) |
| **Price** | Free & Open Source |
| **AI Support (Optional, BYOK)** | Google Gemini (6 Live voices), OpenAI, Anthropic Claude |
| **AI Coding Agents** | Claude Code, Antigravity, OpenAI Codex CLI, Gemini CLI |
| **Media & HUD** | Windows SMTC, time-synced live lyrics, browser tab jump, Control Center, Windows OSD suppression |
| **Local File Transfer** | LAN QR Drop (phone-to-PC over Wi-Fi, zero cloud) |
| **Productivity** | AI-assisted Liquid Glass Notes, Calendar, Focus timers, Clock Studio, Telemetry |
| **Languages** | English & Turkish |

## Frequently Asked Questions

**How do I get Dynamic Island on Windows 11 or Windows 10?**  
Download `Bedo-Setup-*.exe` from [GitHub Releases](https://github.com/bedirhanorseloglu/Bedo-Dynamic-Island-And-AI-Assistant-For-Windows/releases/latest) and run the installer. Bedo anchors itself to the top of your screen on both Windows 10 and Windows 11 (64-bit) with no extra setup required.

**Is Bedo a free and open-source Dynamic Island for Windows?**  
Yes. Bedo is completely free and open source. You can bring your own **Gemini**, **OpenAI**, or **Anthropic** API key for AI features, while media controls, live lyrics, timers, notes, calendar, LAN QR Drop, and system controls work without any API key.

**What makes Bedo different from other Windows notch or Dynamic Island apps?**  
Beyond standard media controls and widgets, Bedo combines Obsidian Liquid Glass design with hands-free voice commands, screen-aware AI (**Bedo Buddy**), live tracking for **Claude Code**, **Codex CLI**, **Gemini CLI**, and **Antigravity**, plus instant phone-to-PC **LAN QR Drop**—all in one lightweight desktop surface.

---

<div align="center">

<br/>

Crafted by [**Bedirhan Örseloğlu**](https://github.com/bedirhanorseloglu)  
<sub>If Bedo helps your workflow, consider starring the repository or opening an issue with your feedback.</sub>

</div>
