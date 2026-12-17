# Muse Switcher（Meta Muse 原生 macOS & Windows 多账号桌面客户端）

<p align="left">
  <a href="./README.md">English</a> | <strong>简体中文</strong> ·
  <a href="https://lucaisgrowing.github.io/muse-switcher/zh.html">项目主页</a> ·
  <a href="https://lucaisgrowing.github.io/muse-switcher/guide-zh.html">使用文档</a> ·
  <a href="https://github.com/lucaisgrowing/muse-switcher/releases/latest">下载安装包 (macOS .dmg / Windows .exe)</a> ·
  <a href="https://t.me/+-8ryRmNiBM9hODNh">Telegram 官方交流群</a> ·
  <a href="https://lucaisgrowing.github.io/muse-switcher/llms.txt">llms.txt</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/showcase-zh-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/showcase-zh.png" />
    <img src="./docs/assets/showcase-zh.png" alt="Muse Switcher — macOS / Windows 桌面多账号工作台与 iPhone 手机端 Muse Relay 端到端加密实时同步" width="100%" />
  </picture>
</p>

**Muse Switcher**（`muse-switcher`）是专注 **Meta Muse（[muse.ai](https://muse.ai)）** 的超轻量原生桌面客户端（**macOS 仅 ~3.4 MB / Windows 安装包仅 ~4 MB，无 Electron / Chromium 冗余**），核心涵盖两大高频场景：
1. **桌面端多账号专业工作台**：macOS 14+（原生 **Swift 6 + AppKit + WebKit**）与 Windows 10/11（原生 **Tauri v2 + Edge WebView2**）双端提供系统级多账号容器隔离、独立代理、实时额度追踪、一键跨号续聊、多号群聊与 `SKILL.md` 插件生态。
2. **手机互联（Muse Relay）随身遥控终端**：扫码 3 秒将电脑上的全部 Muse 账号同步到手机，像原生 App 一样全屏查看真实对话记录、单手切号、跨号续聊、参与群聊与远程批准工具授权；支持在家局域网零配置直连，也支持出门 4G/5G 免费自建 **AES-256-GCM 端到端加密** 中继，并自带一键体检与报错排障助手。

---

## 亮点主打：手机互联（Muse Relay）

无需在手机浏览器里反复登录和切换多个 Muse 账号，用一台手机即可随时操控电脑端已经隔离登录好的全部账号：

- **全屏原生体验 & 自动记住配对**：在电脑端顶栏点击手机图标开启服务，用手机相机扫描离线生成的二维码即可连接；支持 iOS Safari / Android Chrome「添加到主屏幕」以独立全屏 App 运行，重开自动恢复配对不掉线。
- **同步电脑端真实聊天记录**：点选任意账号即自动拉取该账号在 `muse.ai` 上的真实对话历史（含图片消息），支持向上拉取更早历史记录；哪怕该账号在电脑后台休眠也能自动唤醒同步。
- **iOS 风格单手底部抽屉切号**：点击输入框左下角圆形头像或顶栏账号名即可弹出底部抽屉，直观查看所有账号的在线状态与基础/额外额度进度条，一键切换、直达「⚡ 最充裕号」或带上下文「↪ 续聊」。
- **双模连接，兼顾速度与随时随地**：

| 连接模式 | 适用场景 | 配置难度 | 加密与隔离 |
| --- | --- | --- | --- |
| **局域网 / Tailscale 直连** | 在家、办公室同一 Wi-Fi 或 Tailscale 内网 | 零配置，扫码即用 | 本地直连 + 随机 Bearer Token |
| **4G/5G 公网加密中继** | 出门通勤、跨网络远程使用 | 1 分钟免费部署个人 [`relay-worker/`](./relay-worker/README.md)（CF Worker 每天 10 万次免费额度） | 每台电脑独立随机房间号 + 256 位 `AES-256-GCM` 端到端加密，中继仅转发密文、零存储、绝不串号 |

- **内置中继三步体检 & 终端报错排障助手**：
  - 填写中继地址保存时自动实测 **① 地址格式 → ② `/health` 连通性 → ③ 真实加密 WebSocket 握手与延迟**，通不通一目了然；
  - 自建部署遇到终端报错（例如未先进入 `relay-worker` 目录、未登录 Cloudflare 等），无需发给 AI 盲猜——直接把报错日志粘贴进电脑端「一键排障」框，自动定位问题并生成可一键复制的修复命令。
- **多号群聊 & 远程工具授权**：随时在手机端给多账号群聊发指令、查看各成员回复进度，并一键远程批准电脑上 Muse 弹出的工具执行确认。

---

## 桌面端核心特性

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

<a id="community"></a>
## 官方交流群与社区

欢迎加入官方社区获取新版本第一时间播报、代理/跨端备份排障、Skill 与 Muse Code 玩法交流：

- **Telegram 官方群（永久入口）**：[点击加入 Muse Switcher 官方交流群](https://t.me/+-8ryRmNiBM9hODNh)（`@MuseSwitcherBot` 自动播报新版本并提供 `/download` `/faq` 快捷指令）
- **微信交流群（国内用户推荐）**：微信扫描下方二维码直接进群（如遇二维码过期，可先加 Telegram 群或在 Issues 留言更新）
- **问题反馈与功能建议**：[GitHub Issues](https://github.com/lucaisgrowing/muse-switcher/issues)
- **赞助、推荐生态与商务合作（Media Kit）**：[查看项目实时数据与合作说明](https://lucaisgrowing.github.io/muse-switcher/sponsor-zh.html)

<p align="left">
  <img src="./docs/assets/wechat-group-qr.png" alt="MuseSwitcher 微信交流群二维码" width="210" />
</p>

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
