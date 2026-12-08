# Muse Switcher — Native macOS & Windows Multi-Account Client for Meta Muse (`muse.ai`)

<p align="left">
  <strong>English</strong> | <a href="./README.zh-CN.md">简体中文</a> ·
  <a href="https://lucaisgrowing.github.io/muse-switcher/">Website</a> ·
  <a href="https://github.com/lucaisgrowing/muse-switcher/releases/latest">Download (macOS .dmg / Windows .exe)</a> ·
  <a href="https://lucaisgrowing.github.io/muse-switcher/llms.txt">llms.txt</a>
</p>

**Muse Switcher** (`muse-switcher`) is an ultra-light (**~3 MB on macOS / ~3.8 MB Windows installer**, zero Electron / Chromium bloat) native desktop client for **Meta Muse ([muse.ai](https://muse.ai))**:
- **macOS 14+ (Apple Silicon)**: Built natively with **Swift 6 + AppKit + WebKit**.
- **Windows 10 / 11 (x64)**: Built natively with **Tauri v2 (Rust) + Edge WebView2**, with per-account isolated profile directories, per-account proxies, and full `.musebackup` encrypted backup interoperability with macOS.

It delivers OS-level multi-account container isolation, instant switching, per-account proxies, live quota sync with cross-account conversation handoff, multi-account group chat orchestration, a `SKILL.md` & plugin hub, and AES-256-GCM encrypted WebDAV sync.

---

## Key Features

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

### 5. Mobile Companion (`Muse Relay`, `v1.6.0`)
- **Control All Muse Accounts from One Mobile PWA**: Enable **Muse Relay** from the desktop top bar and scan the offline QR code on iOS or Android to open the mobile web app (addable to your Home Screen as a standalone app).
- **LAN Direct + 4G/5G E2EE Self-Hosted Relay**:
  - Works out of the box over local Wi-Fi or Tailscale with Bearer-token pairing;
  - For 4G/5G remote access, deploy your own free Cloudflare Worker relay in 1 minute using [`relay-worker/`](./relay-worker/README.md). Every desktop generates its own random room ID and 256-bit `AES-256-GCM` key — the relay only forwards opaque ciphertext, never shares rooms across users, and supports 1-click key rotation.
- **Full Remote Control**: Inspect live quotas and working status across all accounts, chat 1-on-1, switch or handoff to the best-quota account, participate in multi-account group chats, and approve pending tool prompts remotely.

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
