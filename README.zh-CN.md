<div align="center">

# Muse Switcher

**专为 Meta Muse（[muse.ai](https://muse.ai)）与 Muse Code 打造的超轻量原生桌面工作台**

macOS 14+ 原生（~4 MB · Swift 6 + WebKit） · Windows 10/11 原生（~4.5 MB · Rust + Tauri v2） · Android 原生（~5 MB · Kotlin + Compose） · 零 Electron

<p>
  <a href="https://github.com/lucaisgrowing/muse-switcher/releases/latest"><img src="https://img.shields.io/github/v/release/lucaisgrowing/muse-switcher?style=flat-square&color=0058d6&label=Release" alt="Latest Release" /></a>
  <a href="https://github.com/lucaisgrowing/muse-switcher/stargazers"><img src="https://img.shields.io/github/stars/lucaisgrowing/muse-switcher?style=flat-square&color=f59e0b" alt="GitHub Stars" /></a>
  <a href="https://github.com/lucaisgrowing/muse-switcher/releases"><img src="https://img.shields.io/github/downloads/lucaisgrowing/muse-switcher/total?style=flat-square&color=10b981&label=Downloads" alt="Downloads" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-64748b?style=flat-square" alt="MIT License" /></a>
  <a href="https://x.com/0xm0reyu"><img src="https://img.shields.io/badge/X-@0xm0reyu-111827?style=flat-square&logo=x&logoColor=white" alt="Follow @0xm0reyu on X" /></a>
</p>

<p>
  <a href="./README.md">English</a> ·
  <strong>简体中文</strong> ·
  <a href="https://museswitcher.org/zh.html">项目官网</a> ·
  <a href="https://museswitcher.org/guide-zh.html">使用文档</a> ·
  <a href="https://github.com/lucaisgrowing/muse-switcher/releases/latest">下载最新版</a> ·
  <a href="https://x.com/0xm0reyu">X (@0xm0reyu)</a> ·
  <a href="https://museswitcher.org/sponsor-zh.html">赞助与合作</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/showcase-zh-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/showcase-zh.png" />
  <img src="./docs/assets/showcase-zh.png" alt="Muse Switcher — macOS / Windows 多账号工作台与 iPhone 手机端 Muse Relay 同步预览" width="100%" />
</picture>

</div>

---

## 核心能力一览

| 模块 | 核心特性 |
| :--- | :--- |
| **多账号容器隔离** | OS 级独立沙箱（macOS `WKWebsiteDataStore` / Windows `WebView2 Profile`），零串号、`⌘1–9` / `Ctrl+1–9` 秒切、自动休眠省内存 |
| **独立代理与认证中继** | 单账号独立 HTTP / SOCKS5 代理与自定义时区；Windows 内置本地回环认证中继（支持 `user:pass` 与 `?front=host:port` 前置链式代理）并自动脱敏 |
| **Muse Code 供应商热切** | 安全管理 `~/.config/muse/settings.json`，内置 7 大预设 + 本机回环热切代理（API Key 不落盘、免改终端环境变量） |
| **全景用量统计看板** | Muse 站内分账号额度增量 / 轮次 / 估算 Token + 站外 BYOK 精确 Token 统计，支持 14 天趋势图与 CSV / JSON 导出 |
| **手机互联（Muse Relay）** | 扫码全屏 PWA 操控电脑端全部账号，同步真实聊天记录、单手抽屉切号，支持局域网直连与 4G/5G `AES-256-GCM` 端到端加密中继 |
| **多账号共享库与限额接力（`v1.9.1`）** | 每日按号备份任务/Agent/Skills/`soul.md` 至 Google Drive / iCloud / OneDrive 或 WebDAV，支持指定账号互读与限额自动紧急接力链 |
| **原生安卓客户端（`v1.9.1`）** | Kotlin + Jetpack Compose 原生多 Profile WebView 隔离切换，支持 `.musebackup` / WebDAV 跨端互通与工具权限自动审批 |
| **多账号群聊室（`v1.9.0`）** | 指挥官派活模式 + 4 套场景模板、发图与 Mermaid 流程图渲染、一键高清分享长图（自动脱敏）、2–5 轮自主讨论、随时停止与引用追问 |
| **Skill、插件与加密同步** | `SKILL.md` 技能库、可配置工具权限自动审批、`.musebackup` / WebDAV 跨端加密同步 |

---

## 主要功能详解

### 1. 多账号硬隔离、独立代理与跨号续聊
- **系统级会话隔离**：每个账号独占独立 UUID 容器，Cookie、`localStorage` 与 `IndexedDB` 完全隔离；支持多格式 Cookie 导入（JSON / `cookies.txt` / HTTP Header）、分组标签与置顶。
- **单账号独立代理（含 Windows 认证回环中继）**：支持 `http://`、`socks5://` 以及带用户名密码的 `socks5://user:pass@host:port` 住宅代理，内置延迟测速与密码脱敏显示。
- **智能额度路由 & 无缝续聊**：自动追踪各号基础额度、重置时间与额外额度；一键跳转「⚡ 最充裕号」，额度耗尽时点「↪ 续聊」自动提取对话上下文带入新账号继续对话。

### 2. Muse Code 供应商切换与本机回环热切代理（`v1.8.0`）
- **安全读写配置**：可视化管理本机 `~/.config/muse/settings.json`（首次编辑自动生成 `.muse-switcher.bak` 备份，保留原有 `mcp_servers` 等配置，随时一键恢复 Meta 官方默认）。
- **内置 7 大开箱预设**：本地 **Magpie**（`http://127.0.0.1:3425/v1`，`auth: none`）、**OpenRouter**、**Gemini（OpenAI 兼容端点）**、**OpenAI / GPT**、**Claude（兼容网关）**、**DeepSeek** 与 **自定义中转 / 本地网关**。
- **本机回环热切代理（`127.0.0.1:18421/v1`）**：明文 API Key 不落盘写入配置文件；客户端切换供应商立即生效，无需重设终端 `META_API_KEY` 环境变量，零缓冲透传流式响应并自动统计用量。

### 3. 全景用量统计看板（`v1.8.0`）
- 支持按 **今日 / 近 7 天 / 近 30 天 / 全部累计** 筛选与 14 天趋势图，一键复制 **CSV / JSON** 报表。
- **站内 Muse 分账号统计**：实测记录各账号官方额度百分比增量（`+X%`）、对话轮次与估算 Token（`≈`）。
- **站外 BYOK 精确统计**：按供应商与模型汇总 **Muse Code 回环代理** 与 **群聊室外部 API** 的请求数和输入 / 输出 / 总 Token。

### 4. 手机互联（Muse Relay）
无需在手机浏览器反复登录切号，扫码 3 秒把电脑端全部 Muse 账号装进口袋（支持「添加到主屏幕」全屏运行）：

| 连接模式 | 适用场景 | 部署与加密 |
| :--- | :--- | :--- |
| **局域网 / Tailscale 直连** | 同一 Wi-Fi 或 Tailscale 内网 | 零配置扫码即用 · 本地直连 + 随机 Bearer Token |
| **4G/5G 端到端加密中继** | 出门通勤跨网络远程使用 | 1 分钟免费部署个人 [`relay-worker/`](./relay-worker/README.md) · 256 位 `AES-256-GCM` 端到端加密，中继零存储 |

- 同步电脑端真实对话历史与图片，iOS 风格单手底部抽屉切号，支持远程群聊与一键批准工具授权；内置「三步中继体检」与「终端报错排障助手」。

### 5. 多账号群聊室大升级（`v1.9.0`）、`SKILL.md` 与加密同步
- **指挥官派活模式 & 4 套场景模板**：将多个 Muse 账号、OpenAI 兼容 API（可从 Muse Code 一键同步）与本地 CLI（Claude Code / Codex CLI）拉入同一群聊；支持 **指挥官模式**（总指挥拆解派活 → 专家并行执行 → 终局汇总拍板）、并行讨论、评审流与 A2A 接力，内置代码审计/产品头脑风暴/深度研报/文案策划 4 套开箱模板，按勾选顺序指定 `#1 指挥官`。
- **富媒体发图、Mermaid 图表与一键高清分享长图**：支持粘贴/拖拽/上传图片（最多 4 张，带 Lightbox 大图预览与保存）、原生 Markdown + 纯 SVG **Mermaid 流程图/时序图/状态图/饼图**渲染，以及一键生成 **2x Retina 高清分享长图 PNG**（支持深浅色卡片与自动隐藏邮箱/API Key）。
- **精细化交互控制**：支持随时 **一键停止生成**（即时中止 WebView / API / 本地 CLI）、**2–5 轮自主多轮讨论** 与 **引用追问**。
- **Skill、自动审批与跨端同步**：支持 `SKILL.md` 技能库、页内 `/slash` 补全、工具权限自动审批（支持优先点击「总是允许」与全量工具/联网权限自动放行），以及 macOS ↔ Windows 通过 `.musebackup`（`PBKDF2-SHA256` + `AES-256-GCM`）或 WebDAV 无损互通。

---

## 下载安装与源码构建

前往 **[GitHub Releases](https://github.com/lucaisgrowing/muse-switcher/releases/latest)** 下载最新版（国内下载慢也可前往 [中文官网](https://museswitcher.org/zh.html) 使用网盘镜像）：

- **macOS 14+（Apple Silicon）**：`Muse-Switcher-*-macOS-arm64.dmg`
  > 首次打开如提示「已损坏」，在终端执行 `xattr -cr "/Applications/Muse Switcher.app"` 即可。
- **Windows 10 / 11（x64）**：`Muse-Switcher-*-Windows-x64-setup.exe`
  > 首次运行如弹出 SmartScreen 提示，点击 **「更多信息 → 仍要运行」** 即可安装。
- **Android 8.0+（APK）**：`Muse-Switcher-*-Android.apk`
  > 基于 Android WebView 原生多 Profile 隔离（建议 Android System WebView 119+），支持与 Mac / Windows 通过 `.musebackup` 或 WebDAV 互通账号。

<details>
<summary>从源码本地构建与运行测试</summary>

```bash
# macOS (macOS 14+, Swift 6, Node.js 20+)
npm install
npm run build:app   # 生成 dist/Muse Switcher.app
npm start           # 构建并启动

# Windows (Rust stable, Node.js 20+)
npm install
npm run build:win   # 生成 NSIS 安装包

# 类型检查与单元测试
npm run typecheck
npm test
```

</details>

---

<a id="community"></a>
## 官方交流群与生态合作

- **使用文档与排障手册**：[museswitcher.org/guide-zh.html](https://museswitcher.org/guide-zh.html)
- **Telegram 官方群（永久入口）**：[点击加入交流群](https://t.me/+-8ryRmNiBM9hODNh)（`@MuseSwitcherBot` 自动播报新版本）
- **X (Twitter) 开发者动态**：[@0xm0reyu](https://x.com/0xm0reyu)（版本更新、AI 工作流与生态联合内容）
- **赞助、推荐生态与商务合作**：[查看实时 Media Kit 与合作方案](https://museswitcher.org/sponsor-zh.html)
- **问题反馈与功能建议**：[GitHub Issues](https://github.com/lucaisgrowing/muse-switcher/issues)

<p align="left">
  <img src="./docs/assets/wechat-group-qr.png" alt="MuseSwitcher 微信交流群二维码" width="196" />
</p>

<sub>微信扫码加入「MuseSwitcher交流群」（如二维码过期，可先加 Telegram 群或提 Issue）</sub>

---

## License & Star 趋势

本项目基于 **MIT** 协议开源。

<a href="https://star-history.com/#lucaisgrowing/muse-switcher&Date">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=lucaisgrowing/muse-switcher&type=Date&theme=dark" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=lucaisgrowing/muse-switcher&type=Date" />
   <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=lucaisgrowing/muse-switcher&type=Date" />
 </picture>
</a>
