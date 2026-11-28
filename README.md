# Muse Switcher（macOS 原生桌面客户端 `.app`）

专注 **Meta Muse（[muse.ai](https://muse.ai)）** 的超轻量原生 macOS 桌面端（**仅 ~2.3 MB，无 Electron / Chromium 冗余**），提供原生级多账号隔离切换、多账号群聊协作与 **Skill / 插件管理中心**。

- **原生架构**：Swift 6 + AppKit + WebKit（macOS 14+ 原生 `WKWebsiteDataStore(forIdentifier:)` 多账号容器隔离 + 原生 `ProxyConfiguration` 独立代理 + `NSStatusItem` 菜单栏托盘 + `CryptoKit` AES-256-GCM 加密 + GitHub Releases 自动检查与一键更新）。
- **原创 Muse Atelier 设计语言**：围绕 Meta Muse 标志性的「暖白圆角卡片 + 钴蓝手写 `m`」打造三层叠卡图标、统一顶部居中分段导航栏（原生拖拽与双击缩放、侧栏 `⌘\` 可折叠、无冗余左侧竖条）、叠卡式账号列表与浅色 / 深色双主题。

---

## 核心特性

### 1. Muse 原生多账号容器隔离与快速切换
- **OS 级会话隔离**：每个 Muse 账号对应独立 UUID 的 `WKWebsiteDataStore`，Cookie、`localStorage`、`IndexedDB` 完全隔离，多号可同时保活、瞬时切号。
- **自动识别邮箱、头像与额度**：拦截 Muse 后端与 `fetchSubscriptionAction`，自动同步订阅用量、重置日期与额外额度（Top-up）；支持一键打开 Meta 账户中心（`accountscenter.meta.com`）自动识别真实邮箱，一键直达 Muse Spaces。
- **多格式 Cookie 导入与一键复制**：支持粘贴 **JSON 数组**、**Netscape `cookies.txt`** 或 **HTTP `Cookie:` 请求头** 直接写入独立容器（自动过滤只保留 `.muse.ai` / `.meta.com` 等白名单域名），展示核心认证 Cookie 剩余有效期，支持一键复制。
- **独立代理与时区**：使用 macOS 14+ 原生 `WKWebsiteDataStore.proxyConfigurations` 为每个账号单独绑定 HTTP CONNECT 或 SOCKS5 代理（内置连通性与延迟测速）及自定义时区；默认开启「同代理仅保活当前账号」防同 IP 限流。
- **原生快捷键与菜单栏托盘**：支持 `⌘1~9`、`⌘[` / `⌘]` 快捷切号，关闭窗口最小化到菜单栏。

### 2. 多账号群聊协作（保留群聊功能）
- **Muse 多号 + 外部 Agent 同群**：将多个隔离 Muse 账号与外部 **OpenAI 兼容 API**（OpenAI / DeepSeek / Ollama）或 **本地 CLI**（Claude Code / Codex CLI）拉入同一群聊。
- **三种协作编排模式**：**并行讨论**、**评审流（方案初稿 → 交叉评审 → 综合定稿）**、**A2A 接力（1–3 跳）**。
- **智能路由与容错**：支持 `@成员`、`@全体成员` 与 **`@Muse 自动选号`**（按剩余额度智能选号，失败自动冷却 2 分钟并故障转移）。
- **知识沉淀与适配**：支持共享上下文、单条沉淀与「沉淀本轮结论」、成员角色设定、开启新话题与 Muse DOM 选择器适配器覆盖。

### 3. 插件 / Skill 管理中心
- **Skill 技能库（兼容 `SKILL.md`）**：
  - 内置 5 个高频预设技能，支持导入/导出标准 YAML Frontmatter `SKILL.md` 文件与**扫描本地 Skills 目录**批量导入。
  - 在 Muse 输入框键入 `/slug` 触发页内快捷补全，或在顶栏一键注入到当前 Muse 对话框，也可一键挂载到群聊。
- **Muse 插件管理**：
  - 5 个内置可配置插件：**工具权限自动审批**（优先单次允许、严格拦截删除/退出/支付/改密等高危操作）、**页内 Skill `/slash` 快捷指令**、**Muse 对话导出 Markdown**、**Muse 页面 CSS 布局增强**、**后台保活与额度巡检**。
  - **自定义声明式插件（JSON 清单）**：支持导入/导出/启停/卸载，声明 `customCss`、`slashCommands`、`webhooks`（外部 HTTP 连接器）及 `bundledSkills`。

### 4. 加密备份、WebDAV 云同步与自动更新
- **`.musebackup` 端到端加密备份**：PBKDF2-SHA256 + `AES-256-GCM` 打包账号、隔离容器 Cookie、群聊、Skill 与插件；增量合并导入。
- **WebDAV 端到端加密同步**：支持坚果云、Nextcloud、AList / OpenList、NAS（公网强制 HTTPS，局域网支持 HTTP）。
- **旧版 Chrome 扩展一键迁移**：支持导入旧版 `muse-switcher` 导出的 `muse-accounts-*.json`。
- **检查更新与一键自动更新**：支持启动静默检查、菜单栏/设置页手动检查 GitHub Releases 最新版本，并提供进度条下载、自动解压替换与重启升级。

---

## 构建与运行（macOS 14+）

环境要求：macOS 14.0+（Apple Silicon）、Xcode Command Line Tools（Swift 6）、Node.js 20+（仅构建前端静态资源时需要，运行 `.app` 无需 Node）。

```bash
npm install
node node_modules/esbuild/install.js

# 构建独立的原生 macOS 应用：dist/Muse Switcher.app (~2.3 MB)
npm run build:app

# 构建并直接打开应用
npm start
```

可以将 `dist/Muse Switcher.app` 直接拖入 `/Applications`（应用程序）目录使用。

### 开发检查与测试

```bash
npm run typecheck
npm test
```

---

## 项目结构

```text
macos/
├── Info.plist                      # macOS .app 元信息配置
└── Sources/
    ├── main.swift                  # AppKit 应用入口
    ├── AppController.swift         # 原生窗口、菜单栏托盘、WKWebView 隔离与群聊/插件编排
    ├── Models.swift                # 数据模型与原子化持久化存储
    ├── CookieAndCrypto.swift       # Cookie 解析导出、SKILL.md、插件校验、AES-256-GCM 与 WebDAV
    ├── MuseScripts.swift           # Muse 页面注入脚本（额度/邮箱/自动审批/Slash面板/群聊）
    ├── ExternalTransport.swift     # OpenAI SSE API、本地 CLI、Webhook 与代理测试
    ├── GroupEngine.swift           # 群聊 @路由、额度评分、评审流与结论汇总
    └── Updater.swift               # GitHub Releases 版本检查、流式下载与自动替换重启
src/
├── renderer/                       # Vite 构建的桌面 GUI（icons.ts / bridge.ts / main.ts / styles.css）
├── shared/                         # 共享类型与核心算法
└── tests/core.test.ts              # 单元测试
tools/render_icon.swift             # CoreGraphics 叠加 Muse 卡片图标与 .iconset 渲染脚本
scripts/build-app.sh                # 一键构建 dist/Muse Switcher.app
```

---

## License

MIT
