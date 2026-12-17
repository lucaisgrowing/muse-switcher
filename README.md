# Muse Switcher — Native macOS & Windows Multi-Account Client for Meta Muse (`muse.ai`)

<p align="left">
  <strong>English</strong> | <a href="./README.zh-CN.md">简体中文</a> ·
  <a href="https://lucaisgrowing.github.io/muse-switcher/">Website</a> ·
  <a href="https://lucaisgrowing.github.io/muse-switcher/guide.html">Docs</a> ·
  <a href="https://github.com/lucaisgrowing/muse-switcher/releases/latest">Download (macOS .dmg / Windows .exe)</a> ·
  <a href="https://t.me/+-8ryRmNiBM9hODNh">Telegram Group</a> ·
  <a href="https://lucaisgrowing.github.io/muse-switcher/llms.txt">llms.txt</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/showcase-en-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/showcase-en.png" />
    <img src="./docs/assets/showcase-en.png" alt="Muse Switcher — macOS & Windows multi-account desktop client paired with iPhone Muse Relay" width="100%" />
  </picture>
</p>

**Muse Switcher** (`muse-switcher`) is an ultra-light (**~3.4 MB on macOS / ~4 MB Windows installer**, zero Electron / Chromium bloat) native desktop client for **Meta Muse ([muse.ai](https://muse.ai))** built around two flagship workflows:
1. **Native Desktop Multi-Account Workstation**: OS-level isolated containers on **macOS 14+ (Swift 6 + AppKit + WebKit)** and **Windows 10/11 (Rust + Tauri v2 + Edge WebView2)** with per-account proxies, live quota tracking, one-click cross-account handoff, multi-account group chats, `SKILL.md` workflows, and cross-platform encrypted `.musebackup` / WebDAV sync.
2. **Mobile Companion (`Muse Relay`)**: Pair your iPhone or Android in 3 seconds via offline QR code to carry every desktop Muse account in your pocket — sync real `muse.ai` chat history, switch accounts one-handed via an iOS-style bottom sheet, connect directly over LAN/Tailscale or remotely over 4G/5G using your own free **AES-256-GCM end-to-end encrypted** Cloudflare Worker relay, complete with a built-in 3-step self-check and deployment troubleshooter.

---

## Flagship Feature: Mobile Companion (`Muse Relay`)

Stop logging in and out on mobile Safari. Control every isolated Muse account running on your desktop from one clean, full-screen mobile app:

- **Full-Screen PWA & Persistent Home Screen Pairing**: Enable **Muse Relay** from the desktop toolbar and scan the offline QR code. Add it to your iOS/Android Home Screen to launch full-screen without browser chrome — pairing stays preserved across launches.
- **Live Desktop Chat History Sync**: Open any account to pull its real `muse.ai` conversation history (including images & earlier turns) directly from desktop, automatically waking background accounts when needed.
- **One-Thumb Native Bottom-Sheet Switcher**: Tap the circular account avatar next to the composer (or the top header) to slide up a full-width native-style sheet with live base/extra quota bars, instant switching, **⚡ Best Quota**, and **↪ Continue** context handoff.
- **Dual Connection Modes (LAN Direct + 4G/5G E2EE Relay)**:

| Mode | Best For | Setup | Privacy & Isolation |
| --- | --- | --- | --- |
| **LAN / Tailscale Direct** | Home / office Wi-Fi or Tailscale | Zero config — scan offline QR | Local direct connection + random Bearer token |
| **4G/5G Self-Hosted E2EE Relay** | Commuting & remote mobile access | 1-min deploy via [`relay-worker/`](./relay-worker/README.md) (100k free Cloudflare Worker requests/day) | Per-desktop random room ID + 256-bit `AES-256-GCM` E2EE; relay sees only ciphertext, stores zero chats, 1-click key rotation |

- **Built-in 3-Step Self-Check & Deployment Troubleshooter**:
  - Saving a relay URL runs a live 3-step check (**Format → HTTP `/health` → real WSS handshake + latency**) so you know immediately whether your relay works.
  - Hit a CLI error while deploying? Paste the terminal output directly into the desktop troubleshooter to identify the exact issue and copy a 1-click fix command.
- **Remote Group Chats & Tool Approvals**: Steer multi-account group chats from your phone and approve pending Muse tool-execution prompts in one tap.

---

## Desktop Capabilities

### 1. OS-Level Multi-Account Isolation & Instant Switching
- **True Container Isolation**: Each Muse account gets its own UUID-backed macOS `WKWebsiteDataStore(forIdentifier:)`, completely isolating cookies, `localStorage`, and `IndexedDB`.
- **Smart Warm-Pool Switching**: Configurable same-IP warm-account cap (default 2 most-recently-used accounts; independent proxies unaffected) + background quiet mode for fast `⌘1–9` / `⌘[` / `⌘]` switching while minimizing same-IP concurrency.
- **Per-Account Proxy & Timezone**: Native macOS 14+ `WKWebsiteDataStore.proxyConfigurations` supporting HTTP CONNECT & SOCKS5 proxies with built-in latency testing, plus per-account custom IANA timezones.
- **Cookie Import / Export, Tags & Pinning**: Paste JSON, Netscape `cookies.txt`, or HTTP `Cookie:` headers directly into an isolated container; organize accounts with custom tags, tag filters, and pinning.

### 2. Muse Power Workflow Tools (`v1.3.0`)
- **Live Quota Sync & One-Click Best-Quota Handoff**: Automatically tracks base plan usage, reset dates, and top-up extra quota. Switch to the freshest account in one click, or click **Continue** to extract recent conversation context and pre-fill the next account's composer.
- **Quick Navigation & Spaces**: Built-in Back / Forward / Home / **Muse Spaces** / Copy Page Link toolbar.
- **Customizable Quick Prompt Bar**: 1-click prompt capsules below the toolbar (click to fill, `Shift+click` to send immediately) plus `/slash` skill completion.
- **Native macOS Task Notifications**: Get macOS notifications when a background or minimized Muse finishes a reply or awaits tool-approval confirmation; click the notification to jump directly to that account.

### 3. Multi-Account Group Chat Orchestration
- Bring multiple isolated Muse accounts, **OpenAI-compatible APIs** (OpenAI, DeepSeek, Ollama), and **local CLIs** (Claude Code, Codex CLI) into a single group chat.
- Supports **Parallel**, **Review Pipeline** (draft → cross-review → synthesis), and **A2A Relay** (1–3 hops) modes with `@Muse` quota-aware auto-routing, failure cooldowns, and shared context pinning.

### 4. `SKILL.md` Library, Plugins & Encrypted Sync
- **SKILL.md & Declarative Plugins**: Import/export standard YAML-frontmatter `SKILL.md` files, scan local skill directories, enable safe single-use tool auto-approval, export Muse chats to Markdown, inject custom CSS, or install JSON plugins with webhooks.
- **End-to-End Encrypted Backup & WebDAV Sync**: Local `.musebackup` export/import (PBKDF2-SHA256 + `AES-256-GCM`) and WebDAV sync (Jianguoyun, Nextcloud, AList/OpenList, NAS), plus legacy Chrome extension migration and built-in GitHub Releases auto-updater.

---

## Download or Build (macOS 14+ & Windows 10/11)

Download the latest installers from **[GitHub Releases](https://github.com/lucaisgrowing/muse-switcher/releases/latest)**:
- **macOS (Apple Silicon)**: `Muse-Switcher-*-macOS-arm64.dmg`
- **Windows (x64)**: `Muse-Switcher-*-Windows-x64-setup.exe` (uses built-in Edge WebView2)

> **Windows first-launch tip**: Because this open-source build is not yet signed with a commercial EV certificate, Windows SmartScreen may appear on first run — click **"More info" → "Run anyway"** to proceed.

Or build from source:

```bash
# macOS (requires macOS 14+, Swift 6, Node.js 20+)
npm install
npm run build:app   # Outputs dist/Muse Switcher.app (~3 MB)
npm start           # Build and launch

# Windows (requires Rust stable, Node.js 20+)
npm install
npm run build:win   # Outputs windows/src-tauri/target/release/bundle/nsis/*-setup.exe (~3.8 MB)
```

### Verification & Tests

```bash
npm run typecheck
npm test
```

---

## Community

Join the official Muse Switcher community for release announcements, Muse Code / Relay tips, and troubleshooting:

- **Telegram Group**: [Join Muse Switcher Official Group](https://t.me/+-8ryRmNiBM9hODNh) (Release announcements auto-posted by `@MuseSwitcherBot`)
- **Bug Reports & Feature Requests**: [GitHub Issues](https://github.com/lucaisgrowing/muse-switcher/issues)
- **Sponsor, Ecosystem & Media Kit**: [Live Metrics & Partnership Options](https://lucaisgrowing.github.io/muse-switcher/sponsor.html)

---

## License

MIT

---

## Star History

<a href="https://star-history.com/#lucaisgrowing/muse-switcher&Date">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=lucaisgrowing/muse-switcher&type=Date&theme=dark" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=lucaisgrowing/muse-switcher&type=Date" />
   <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=lucaisgrowing/muse-switcher&type=Date" />
 </picture>
</a>
