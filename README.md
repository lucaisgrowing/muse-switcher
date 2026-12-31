<div align="center">

# Muse Switcher

**Ultra-Light Native macOS & Windows Workstation for Meta Muse ([muse.ai](https://muse.ai)) & Muse Code**

macOS 14+ Native (~4 MB · Swift 6 + WebKit) · Windows 10/11 Native (~4.5 MB · Rust + Tauri v2) · Android Native (~5 MB · Kotlin + Compose) · Zero Electron

<p>
  <a href="https://github.com/lucaisgrowing/muse-switcher/releases/latest"><img src="https://img.shields.io/github/v/release/lucaisgrowing/muse-switcher?style=flat-square&color=0058d6&label=Release" alt="Latest Release" /></a>
  <a href="https://github.com/lucaisgrowing/muse-switcher/stargazers"><img src="https://img.shields.io/github/stars/lucaisgrowing/muse-switcher?style=flat-square&color=f59e0b" alt="GitHub Stars" /></a>
  <a href="https://github.com/lucaisgrowing/muse-switcher/releases"><img src="https://img.shields.io/github/downloads/lucaisgrowing/muse-switcher/total?style=flat-square&color=10b981&label=Downloads" alt="Downloads" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-64748b?style=flat-square" alt="MIT License" /></a>
  <a href="https://x.com/0xm0reyu"><img src="https://img.shields.io/badge/X-@0xm0reyu-111827?style=flat-square&logo=x&logoColor=white" alt="Follow @0xm0reyu on X" /></a>
</p>

<p>
  <strong>English</strong> ·
  <a href="./README.zh-CN.md">简体中文</a> ·
  <a href="https://museswitcher.org/">Website</a> ·
  <a href="https://museswitcher.org/guide.html">Docs</a> ·
  <a href="https://github.com/lucaisgrowing/muse-switcher/releases/latest">Download</a> ·
  <a href="https://x.com/0xm0reyu">X (@0xm0reyu)</a> ·
  <a href="https://museswitcher.org/sponsor.html">Sponsor &amp; Media Kit</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/showcase-en-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/showcase-en.png" />
  <img src="./docs/assets/showcase-en.png" alt="Muse Switcher — macOS & Windows multi-account desktop client paired with iPhone Muse Relay" width="100%" />
</picture>

</div>

---

## Feature Overview

| Area | Highlights |
| :--- | :--- |
| **OS-Level Account Isolation** | Dedicated per-account UUID containers (`WKWebsiteDataStore` on macOS / `WebView2 Profile` on Windows), instant `⌘1–9` / `Ctrl+1–9` switching, idle hibernation |
| **Per-Account Auth Proxies** | Dedicated HTTP / SOCKS5 proxies & custom timezones; built-in Windows loopback auth relay (`user:pass` + optional `?front=host:port` chain) with masked UI display |
| **Muse Code Hot-Switch Proxy** | Safe `~/.config/muse/settings.json` manager with 7 built-in presets + local loopback proxy (no plaintext API keys on disk, zero terminal restarts) |
| **Usage & Token Analytics** | Per-account Muse quota deltas / turns / estimated tokens + exact external BYOK token tracking, 14-day trend chart & CSV / JSON export |
| **Mobile Companion (`Muse Relay`)** | Full-screen PWA synced via QR code: live desktop chat history, one-thumb switcher, direct LAN/Tailscale or 4G/5G `AES-256-GCM` E2EE relay |
| **Shared Vault & Auto-Relay (`v1.9.1`)** | Daily per-account workspace backup (`tasks` / `agents` / `skills` / `soul.md`) to Google Drive / iCloud / OneDrive or WebDAV, cross-account read rules, and emergency quota handoff relay chain |
| **Native Android App (`v1.9.1`)** | Kotlin + Jetpack Compose multi-profile WebView container switcher with `.musebackup` & WebDAV cross-device sync and auto-approval |
| **Multi-Account Group Chat (`v1.9.0`)** | Commander dispatch + 4 scenario templates, image upload & Mermaid SVG diagrams, 1-click 2x shareable long-image PNG, multi-round auto-discussion, stop & quote-reply |
| **Skills, Plugins & Sync** | `SKILL.md` library, safe auto-approval (incl. full tool/network permissions), cross-platform `.musebackup` / WebDAV encrypted sync |

---

## Key Capabilities

### 1. Multi-Account Isolation, Authenticated Proxies & Handoff
- **True Container Isolation**: Cookies, `localStorage`, and `IndexedDB` stay strictly separated per account; supports JSON / Netscape `cookies.txt` / HTTP `Cookie:` import, tags, and pinning.
- **Per-Account Proxies (incl. Windows Loopback Auth Relay)**: Supports `http://`, `socks5://`, and authenticated `socks5://user:pass@host:port` proxies with built-in latency testing and masked credentials.
- **Live Quota Sync & Context Handoff**: Tracks base plan usage, reset dates, and extra quota. Jump to **⚡ Best Quota** in one click, or click **↪ Continue** to carry recent conversation context into a fresh account.

### 2. Muse Code Provider Switcher & Loopback Proxy (`v1.8.0`)
- **Safe Config Management**: Edits `~/.config/muse/settings.json` safely with automatic `.muse-switcher.bak` backup, preserving existing keys like `mcp_servers` and offering 1-click restore to Meta defaults.
- **7 Built-in Presets**: **Local Magpie** (`http://127.0.0.1:3425/v1`, `auth: none`), **OpenRouter**, **Gemini (OpenAI-Compat)**, **OpenAI / GPT**, **Claude (Compat Gateway)**, **DeepSeek**, and **Custom Relay / Local**.
- **Local Loopback Hot-Switch Proxy (`127.0.0.1:18421/v1`)**: Keeps plaintext API keys off disk, switches active providers live without re-exporting `META_API_KEY`, streams responses with zero added buffering, and records exact token usage.

### 3. Usage & Token Analytics Dashboard (`v1.8.0`)
- Filter by **Today / 7 Days / 30 Days / All Time** with a 14-day trend chart and 1-click **CSV / JSON** export.
- **Per-Account Muse Usage**: Logs measured official quota `%` deltas (`+X%`), conversation turns, and text-based estimated tokens (`≈`).
- **External BYOK Usage**: Aggregates requests and input / output / total tokens per provider & model across both **Muse Code** and **Group Chat** APIs.

### 4. Mobile Companion (`Muse Relay`)
Pair your iPhone or Android in 3 seconds via offline QR code and add it to your Home Screen for a full-screen native-like experience:

| Mode | Best For | Setup & Security |
| :--- | :--- | :--- |
| **LAN / Tailscale Direct** | Home / office Wi-Fi or Tailscale | Zero config — scan offline QR · Local direct + random Bearer token |
| **4G/5G E2EE Relay** | Commuting & remote mobile access | 1-min free self-hosted [`relay-worker/`](./relay-worker/README.md) · 256-bit `AES-256-GCM` E2EE, zero server storage |

- Syncs real desktop `muse.ai` chat history and images, includes a one-thumb bottom-sheet account switcher, remote group chat & tool approvals, plus a 3-step live relay health check and deployment error troubleshooter.

### 5. Multi-Account Group Chat Studio (`v1.9.0`), `SKILL.md` & Encrypted Sync
- **Commander Mode & 4 Scenario Templates**: Combine isolated Muse accounts, OpenAI-compatible APIs (1-click sync from Muse Code providers), and local CLIs (Claude Code / Codex CLI) in **Commander Dispatch** (Plan → Parallel Execute → Final Synthesis), Parallel, Review Pipeline, or A2A Relay modes, with 4 ready-to-use templates (Code Review, Product Brainstorm, Research Debate, Copywriting Studio) and exact check-order Commander selection.
- **Rich Media, Mermaid & One-Click Shareable Long Image**: Paste, drag, or upload up to 4 images per message (with Lightbox preview & PNG save), render Markdown + pure-SVG **Mermaid** diagrams (`flowchart` / `sequenceDiagram` / `stateDiagram` / `pie`), and export crisp **2x Retina PNG long images** (Light/Dark themes + automatic email/API-key redaction).
- **Precision Chat Controls**: Instant **Stop Generation** (aborting WebView streams, API calls, and local CLI subprocesses), **2–5 round autonomous multi-round discussion**, and **quote-reply** with targeted `@` follow-ups.
- **`SKILL.md`, Plugins & Cross-Platform Encrypted Sync**: Import/export standard `SKILL.md` files, `/slash` completion, configurable auto-approval (with Prefer Always Allow & Allow All Tool/Network Permissions toggles), plus lossless macOS ↔ Windows sync via `.musebackup` (`PBKDF2-SHA256` + `AES-256-GCM`) or WebDAV.

---

## Download & Build

Download installers from **[GitHub Releases](https://github.com/lucaisgrowing/muse-switcher/releases/latest)**:

- **macOS 14+ (Apple Silicon)**: `Muse-Switcher-*-macOS-arm64.dmg`
  > If macOS Gatekeeper flags the unsigned open-source app on first launch, run `xattr -cr "/Applications/Muse Switcher.app"` in Terminal.
- **Windows 10 / 11 (x64)**: `Muse-Switcher-*-Windows-x64-setup.exe`
  > If Windows SmartScreen appears on first run, click **"More info" → "Run anyway"**.
- **Android 8.0+ (APK)**: `Muse-Switcher-*-Android.apk`
  > Native multi-account client using Android WebView Multi-Profile isolation (Chromium 119+ recommended) with `.musebackup` & WebDAV sync.

<details>
<summary>Build from source & run tests</summary>

```bash
# macOS (macOS 14+, Swift 6, Node.js 20+)
npm install
npm run build:app   # Outputs dist/Muse Switcher.app
npm start           # Build and launch

# Windows (Rust stable, Node.js 20+)
npm install
npm run build:win   # Outputs NSIS setup installer

# Typecheck & unit tests
npm run typecheck
npm test
```

</details>

---

## Community & Sponsorship

- **Documentation**: [museswitcher.org/guide.html](https://museswitcher.org/guide.html)
- **Privacy & Network Transparency**: [PRIVACY.md](./PRIVACY.md) (100% local-first, zero telemetry)
- **Telegram Group**: [Join Muse Switcher Official Group](https://t.me/museswitcherorg) (`@MuseSwitcherBot` release alerts)
- **X (Twitter) Updates &amp; Demos**: [@0xm0reyu](https://x.com/0xm0reyu)
- **Sponsor, Ecosystem & Media Kit**: [Live Metrics & Partnership Options](https://museswitcher.org/sponsor.html)
- **Issues & Feature Requests**: [GitHub Issues](https://github.com/lucaisgrowing/muse-switcher/issues)

---

## Contributors & Acknowledgements

Muse Switcher grows through the time, care, and creativity of our open-source community. Sincere thanks to every contributor who has submitted PRs, reported detailed bugs, tested builds across platforms, or helped localize the app:

<a href="https://github.com/lucaisgrowing/muse-switcher/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=lucaisgrowing/muse-switcher" alt="Muse Switcher Contributors" />
</a>

- [@ccwu0918](https://github.com/ccwu0918) — Linux desktop support (`.deb` + `AppImage`), full Traditional Chinese (`zh-TW`) localization, and Windows native tray/notification i18n
- [@jlzhan43-code](https://github.com/jlzhan43-code) — Windows authenticated SOCKS5/HTTP proxy relay & `?front=` chain, exit IP check, and layout/sidebar fixes
- [@Thelazy25](https://github.com/Thelazy25) — Full Bahasa Indonesia (`id-ID`) localization across Desktop, Android, and Mobile Relay
- [@grrostislav-a11y](https://github.com/grrostislav-a11y) — Full Russian (`ru-RU`) localization and localized built-in skill presets
- [@mixqz](https://github.com/mixqz) — Korean (`ko-KR`) UI localization
- [@Hungbidvhv](https://github.com/Hungbidvhv) — Vietnamese (`vi-VN`) Desktop & NSIS localization
- [@csszyft](https://github.com/csszyft) — Windows WebView2 `--proxy-server` routing fix
- [@monlex13](https://github.com/monlex13) — Unicode/Emoji avatar initial fix for Mobile Relay

And thank you to everyone who has filed thoughtful Issues, shared reproduction steps, or recommended Muse Switcher to friends.

**Want to build together?** Whether you are interested in macOS (Swift), Windows/Linux (Rust + Tauri), Android (Kotlin), frontend UI/UX, or adding/refining a language, you are very welcome to open an [Issue](https://github.com/lucaisgrowing/muse-switcher/issues) or submit a [Pull Request](https://github.com/lucaisgrowing/muse-switcher/pulls) — every contribution, big or small, is genuinely appreciated.

---

## License & Star History

MIT License.

<a href="https://star-history.com/#lucaisgrowing/muse-switcher&Date">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=lucaisgrowing/muse-switcher&type=Date&theme=dark" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=lucaisgrowing/muse-switcher&type=Date" />
   <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=lucaisgrowing/muse-switcher&type=Date" />
 </picture>
</a>
