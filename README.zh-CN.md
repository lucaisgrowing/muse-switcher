# Muse Switcher（Meta Muse 原生 macOS & Windows 多账号桌面客户端）

<p align="left">
  <a href="./README.md">English</a> | <strong>简体中文</strong> ·
  <a href="https://lucaisgrowing.github.io/muse-switcher/zh.html">项目主页</a> ·
  <a href="https://github.com/lucaisgrowing/muse-switcher/releases/latest">下载安装包 (macOS .dmg / Windows .exe)</a> ·
  <a href="https://lucaisgrowing.github.io/muse-switcher/llms.txt">llms.txt</a>
</p>

**Muse Switcher**（`muse-switcher`）是专注 **Meta Muse（[muse.ai](https://muse.ai)）** 的超轻量原生桌面客户端（**macOS 仅 ~3 MB / Windows 安装包仅 ~3.8 MB，无 Electron / Chromium 冗余**）：
- **macOS 14+（Apple Silicon）**：原生 **Swift 6 + AppKit + WebKit** 构建。
- **Windows 10 / 11（x64）**：原生 **Tauri v2（Rust）+ Edge WebView2** 构建，独立账号目录与独立代理，并与 macOS 共享同一套加密备份 `.musebackup` 格式。

提供系统级多账号隔离秒切、独立代理、实时额度追踪与跨号续聊、多账号群聊协作、`SKILL.md` 插件管理与加密 WebDAV 云同步。

---

## 核心特性

### 1. Muse 原生多账号容器隔离与快速切换
- **OS 级会话隔离**：每个 Muse 账号对应独立 UUID 的 `WKWebsiteDataStore`，Cookie、`localStorage`、`IndexedDB` 完全隔离不串号。
- **低风控预热秒切**：支持自定义同网络下的最大预热账号数（默认 2 个，配置独立代理不受限制）与后台静默模式，兼顾 `⌘1~9` / `⌘[` / `⌘]` 秒切体验与账号安全。
- **独立代理与时区**：使用 macOS 14+ 原生 `WKWebsiteDataStore.proxyConfigurations` 为每个账号单独绑定 HTTP CONNECT / SOCKS5 代理（内置连通性与延迟测速）及自定义时区。
- **多格式 Cookie 导入、分组标签与置顶**：支持 JSON、Netscape `cookies.txt` 与 HTTP `Cookie:` 请求头直接导入；支持账号自定义分组标签筛选与置顶。

### 2. Muse 专属效率工具（`v1.3.0`）
- **实时额度追踪 & 跨号无缝续聊**：自动同步基础套餐进度、重置日期与额外额度；支持一键「切最充裕号」，或在额度将满时点击「续聊」自动提取当前对话上下文并切到充裕账号继续聊。
- **顶栏快捷导航与 Spaces**：内置后退 / 前进 / 回到首页（新对话）/ **Muse Spaces** / 一键复制页面链接。
- **常用 Prompt 快捷指令胶囊栏**：顶栏下方内置「总结要点」「核查来源」「转成表格」「继续深入」等一键胶囊（支持自定义增删改，单击填入，Shift+点击直接发送）。
- **macOS 原生系统通知**：后台或最小化的 Muse 任务跑完、或等待工具授权确认时弹出系统通知，点击直达对应账号。

### 3. 多账号群聊协作
- **Muse 多号 + 外部 Agent 同群**：将多个隔离 Muse 账号与 **OpenAI 兼容 API**（OpenAI / DeepSeek / Ollama）或 **本地 CLI**（Claude Code / Codex CLI）拉入同一群聊。
- **三种协作编排模式**：**并行讨论**、**评审流（初稿 → 交叉评审 → 综合定稿）**、**A2A 接力（1–3 跳）**，支持 `@Muse 自动选号` 与共享上下文沉淀。

### 4. `SKILL.md`、插件中心与加密同步
- **Skill 技能库与插件管理**：支持导入/导出标准 `SKILL.md`、扫描本地 Skills 目录、页内 `/slash` 补全、安全单次自动审批、对话一键导出 Markdown 与自定义 JSON 插件。
- **端到端加密备份与自动更新**：本地 `.musebackup`（PBKDF2-SHA256 + `AES-256-GCM`）与 WebDAV 同步（坚果云 / Nextcloud / AList / NAS）、旧版 Chrome 扩展一键迁移以及 GitHub Releases 应用内一键更新。

### 5. 手机互联（Muse Relay，`v1.6.0`）
- **一个移动网页 App 管理全部 Muse 账号**：桌面端点击顶栏手机图标开启「手机互联」，手机扫码即可打开专属 PWA 移动界面（iOS Safari / Android Chrome 均支持添加到主屏幕全屏使用）。
- **局域网直连 + 4G/5G 端到端加密中继**：
  - 同一 Wi-Fi / Tailscale 环境下开箱直连，离线生成配对二维码；
  - 出门在外可用仓库内置的 [`relay-worker/`](./relay-worker/README.md) 1 分钟部署自己的免费 Cloudflare Worker 中继（每天 10 万次免费额度），全程 `AES-256-GCM` 端到端加密，每台设备独立随机房间号与密钥，绝不串号，支持随时一键重置密钥作废旧设备。
- **完整远程操控**：实时查看多号额度与在线/工作中状态、1v1 发送消息与查看回复、一键切最充裕号或带上下文跨号续聊、参与多账号群聊及远程一键批准工具授权。

---

## 下载与构建（macOS 14+ / Windows 10 & 11）

可直接从 **[GitHub Releases](https://github.com/lucaisgrowing/muse-switcher/releases/latest)** 下载对应平台安装包：
- **macOS (Apple Silicon)**：`Muse-Switcher-*-macOS-arm64.dmg`
- **Windows (x64)**：`Muse-Switcher-*-Windows-x64-setup.exe`（基于系统内置 Edge WebView2，开箱即用）

> **Windows 首次安装提示**：开源项目暂未购买商业 EV 代码签名证书，首次双击 `.exe` 安装程序时若弹出 Windows SmartScreen 提示，点击 **「更多信息 → 仍要运行」** 即可正常安装。

或本地源码构建：

```bash
# macOS (Swift 6 + Node 20+)
npm install
npm run build:app   # 生成 dist/Muse Switcher.app (~3 MB)
npm start           # 构建并打开

# Windows (Rust + Node 20+)
npm install
npm run build:win   # 生成 windows/src-tauri/target/release/bundle/nsis/*-setup.exe (~3.8 MB)
```

```bash
npm run typecheck
npm test
```

---

## License

MIT

---

## Star 趋势

<a href="https://star-history.com/#lucaisgrowing/muse-switcher&Date">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=lucaisgrowing/muse-switcher&type=Date&theme=dark" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=lucaisgrowing/muse-switcher&type=Date" />
   <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=lucaisgrowing/muse-switcher&type=Date" />
 </picture>
</a>
