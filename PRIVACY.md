# Privacy & Network Transparency / 隐私与网络请求清单

[中文](#中文) · [English](#english)

---

<a id="中文"></a>
## 中文

Muse Switcher 是一款**完全开源、本地优先（Local-First）**的原生多账号客户端（macOS / Windows / Linux / Android）。**客户端本身不包含任何遥测、埋点、广告 SDK、崩溃上报服务或私有云后端。**

### 1. 我们绝不收集、绝不上传的内容
- ❌ **不上传**任何 Muse 账号 Cookie、登录凭证、聊天记录、本地文件或生成图片/视频；
- ❌ **不收集**任何设备指纹、使用统计、匿名遥测（Telemetry）或崩溃日志；
- ❌ **不内置**任何作者私有中转服务器、账号池或后台静默连接；
- ❌ 导出诊断信息前会自动对代理帐密、邮箱、API Key 与 Bearer Token 执行本地脱敏。

### 2. 客户端所有可能的对外网络请求清单

| 目标域名 / 地址 | 触发时机 | 用途说明 |
| :--- | :--- | :--- |
| `https://muse.ai`（及登录时的 Meta / Google / Apple OAuth 域名） | 打开或登录账号容器时 | 直接在各账号独立的系统级 WebView 容器内访问官方网页，Cookie 与站点存储完全物理隔离在本地 |
| `https://api.github.com/repos/lucaisgrowing/muse-switcher/releases/latest` 与 `github.com` Releases 资产 | 启动自动检查更新或手动点「检查更新」时 | 仅拉取最新公开版本号与官方安装包（不发送任何账号或设备标识） |
| `https://www.cloudflare.com/cdn-cgi/trace` | 仅在用户手动点击「测试代理连通性」时 | 通过账号所配代理返回出口 IP 与国家代码，用于辅助检查代理是否生效与时区是否匹配 |
| 用户自行填写的单号代理（HTTP / HTTPS / SOCKS5） | 仅在用户为账号配置代理时 | 仅代理该账号的流量，鉴权信息仅保存在本地且不在报错日志中明文输出 |
| 用户自行填写的 WebDAV 服务器 | 仅在用户主动触发备份/恢复时 | 数据先在本地用 **AES-256-GCM + PBKDF2-SHA256** 加密为 `.musebackup` 后再上传，服务端无法解密 |
| 局域网 / 用户自建 E2EE 中继（Mobile Relay） | 仅在用户手动开启「手机互联」时 | 局域网直连不出外网；公网中继全程端到端 **AES-256-GCM** 加密，中继节点只转发密文、不接触明文与密钥 |
| 用户自行填写的第三方 API / MCP / Webhook | 仅在用户手动配置群聊外部模型、Muse Code 或自定义插件时 | 请求直连用户配置的目标端点，不经由 Muse Switcher 任何服务器 |

> 说明：静态官网 `museswitcher.org` 仅使用无 Cookie 的 Cloudflare Web Analytics 统计页面访问量；**客户端软件内完全不含任何统计脚本**。

### 3. 本地数据存储位置
所有账号配置、独立浏览器容器（Cookie / IndexedDB / LocalStorage）、群聊记录与加密备份均只保存在你的本机：
- **macOS**：`~/Library/Application Support/Muse Switcher/`（及系统 `WKWebsiteDataStore` 独立数据容器）
- **Windows**：`%APPDATA%\Muse Switcher\`（及各账号独立 WebView2 `profiles/<id>/` 目录）
- **Linux**：`~/.local/share/Muse Switcher/`（及各账号独立 WebKitGTK `profiles/<id>/` 目录）
- **Android**：应用私有沙箱目录（Android WebView Multi-Profile 按账号隔离）

卸载软件并删除上述数据目录即可彻底清除全部本地数据。

### 4. 安全与合规边界
- 所有功能均基于全部公开源码构建（MIT 协议），欢迎随时自行审计或从源码编译。
- 严格遵循官方服务边界：不内置账号池转发、不绕过限额/风控、不提取或共享他人凭证。
- 如发现任何安全或隐私隐患，请通过 [GitHub Issues](https://github.com/lucaisgrowing/muse-switcher/issues) 反馈，我们会第一时间核查修复。

---

<a id="english"></a>
## English

Muse Switcher is a **100% open-source, local-first** native multi-account client (macOS / Windows / Linux / Android). **The client applications contain zero telemetry, zero analytics SDKs, zero crash-reporting servers, and zero proprietary cloud backends.**

### 1. What We Never Collect or Upload
- ❌ **Never uploads** your Muse cookies, session tokens, chat history, local files, or generated media;
- ❌ **Never collects** device fingerprints, usage analytics, telemetry, or automatic crash reports;
- ❌ **No hidden backends**: no author-operated proxy pools, account servers, or silent background connections;
- ❌ Exported diagnostic reports automatically redact proxy credentials, email addresses, API keys, and Bearer tokens locally before leaving your machine.

### 2. Complete List of Outbound Network Requests

| Destination | When It Runs | Purpose |
| :--- | :--- | :--- |
| `https://muse.ai` (plus Meta / Google / Apple OAuth during sign-in) | When opening or signing into an account | Connects directly from each account's OS-isolated WebView container; cookies and site storage remain strictly local and isolated per account |
| `https://api.github.com/repos/lucaisgrowing/muse-switcher/releases/latest` & GitHub Release assets | On update check or manual "Check for Updates" | Fetches the latest public release metadata and official installer binaries (no account or device identifiers sent) |
| `https://www.cloudflare.com/cdn-cgi/trace` | Only when you click "Test Proxy" | Checks exit IP and country code through the configured proxy to verify routing and timezone hygiene |
| User-configured per-account proxy (HTTP / HTTPS / SOCKS5) | Only when configured by the user | Routes that account's traffic through your chosen proxy; credentials stay local and are redacted from error messages |
| User-configured WebDAV server | Only when you trigger WebDAV backup/restore | Backups are encrypted locally with **AES-256-GCM + PBKDF2-SHA256** (`.musebackup`) before upload; the server only sees ciphertext |
| LAN / Self-hosted E2EE Relay (Mobile Relay) | Only when you enable Mobile Relay | LAN mode stays inside your local network; remote relay encrypts all payloads end-to-end with **AES-256-GCM** so the relay never sees plaintext or keys |
| User-configured external API / MCP / Webhook endpoints | Only when configured for Group Chat BYOK, Muse Code, or custom plugins | Connects directly to the endpoint you specify, with no intermediary server operated by Muse Switcher |

> Note: The static website `museswitcher.org` uses cookieless Cloudflare Web Analytics for page-view counts; **the desktop and mobile client apps contain zero analytics scripts**.

### 3. Where Local Data Is Stored
All account metadata, isolated browser containers, group chat history, and local backups stay on your device:
- **macOS**: `~/Library/Application Support/Muse Switcher/` (plus per-account `WKWebsiteDataStore` containers)
- **Windows**: `%APPDATA%\Muse Switcher\` (plus per-account WebView2 `profiles/<id>/` directories)
- **Linux**: `~/.local/share/Muse Switcher/` (plus per-account WebKitGTK `profiles/<id>/` directories)
- **Android**: App-private internal storage (isolated per account via Android WebView Multi-Profile)

Uninstalling the app and removing its data directory completely removes all local data.

### 4. Security & Verification
- Built entirely from public MIT-licensed source code — you can audit every line or build from source at any time.
- If you spot any security or privacy concern, please report it via [GitHub Issues](https://github.com/lucaisgrowing/muse-switcher/issues) for prompt investigation.
