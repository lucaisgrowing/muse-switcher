export type WhatsNewActionKind =
  | "open_pipeline"
  | "open_groups"
  | "open_settings"
  | "open_relay"
  | "open_muse_code"
  | "open_quick_send";

export interface WhatsNewItem {
  id: string;
  badgeZh: string;
  badgeEn: string;
  titleZh: string;
  titleEn: string;
  descZh: string;
  descEn: string;
  targetSelector?: string;
  fallbackSelector?: string;
  action?: WhatsNewActionKind;
  actionLabelZh?: string;
  actionLabelEn?: string;
}

export interface WhatsNewRelease {
  version: string;
  headlineZh: string;
  headlineEn: string;
  items: WhatsNewItem[];
}

/**
 * Append new release entries at the top whenever shipping notable user-facing features.
 * Users upgrading to a matching version see a step-by-step Spotlight Coachmark tour once.
 */
export const WHATS_NEW_RELEASES: readonly WhatsNewRelease[] = [
  {
    version: "1.9.15",
    headlineZh: "v1.9.15 新功能指引",
    headlineEn: "What's New in v1.9.15",
    items: [
      {
        id: "collapsible-account-bars",
        badgeZh: "全新体验",
        badgeEn: "NEW",
        titleZh: "顶栏一键收起地址栏与快捷发词栏",
        titleEn: "One-Click Collapse for Address & Quick-Send Bars",
        descZh: "点击顶栏折叠按钮即可一键隐藏账号地址栏和底部快捷发词栏（也可在设置里分别开关），让聊天画布更宽敞专注。",
        descEn: "Collapse the address bar and quick-send bar from the top bar (or toggle each individually in Settings) for a cleaner, taller chat canvas.",
        targetSelector: "#btn-toggle-account-bars",
        fallbackSelector: '[data-nav="accounts"]',
        actionLabelZh: "知道了",
        actionLabelEn: "Got it",
      },
      {
        id: "cross-platform-reliability-1915",
        badgeZh: "全端稳定",
        badgeEn: "FIXES",
        titleZh: "Windows 代理/发图/后台保活 & 安卓额度自动同步",
        titleEn: "Windows Proxy/Upload/Keepalive & Android Quota Sync",
        descZh: "Windows 支持带密码的 HTTPS 代理（@csszyft）、加固附件传图下载（@god9657）并修复后台休眠断连；修复长对话回看历史被拉回底部与韩语发送按钮（@Blue-B）；安卓端支持自动同步额度与重置日期、深色菜单不闪白（@ccwu0918）及 Figma 等 MCP 嵌套授权弹窗。",
        descEn: "Authenticated HTTPS proxies on Windows (@csszyft), steadier attachments/downloads (@god9657), background keepalive, scroll-back lock & Korean send labels (@Blue-B), plus Android active quota sync with reset dates, flash-free dark menus (@ccwu0918), and nested OAuth popups.",
        targetSelector: '[data-nav="settings"]',
        actionLabelZh: "知道了",
        actionLabelEn: "Got it",
      },
    ],
  },
  {
    version: "1.9.14",
    headlineZh: "v1.9.14 新功能指引",
    headlineEn: "What's New in v1.9.14",
    items: [
      {
        id: "four-platform-and-privacy",
        badgeZh: "全平台升级",
        badgeEn: "NEW",
        titleZh: "正式支持 Linux 桌面端 & 隐私透明说明",
        titleEn: "Linux Desktop Support & Privacy Transparency",
        descZh: "Muse Switcher 正式覆盖 macOS / Windows / Linux（.deb 与 AppImage）/ Android 四端（感谢 @ccwu0918）；同步上线《隐私与本地数据安全说明》（PRIVACY.md），并强化单号代理隔离与防 WebRTC 泄露（感谢 @Thelazy25）。",
        descEn: "Official Linux desktop builds (.deb & AppImage, thanks @ccwu0918), new PRIVACY.md transparency sheet, and stricter per-account fail-closed proxy & WebRTC isolation (thanks @Thelazy25).",
        targetSelector: '[data-nav="accounts"]',
        actionLabelZh: "知道了",
        actionLabelEn: "Got it",
      },
      {
        id: "external-api-and-downloads",
        badgeZh: "稳定与修复",
        badgeEn: "FIXES",
        titleZh: "外部接口传输加固 & 连续下载体验修复",
        titleEn: "External API Hardening & Download Fixes",
        descZh: "加固 OpenAI 兼容外部接口的流式传输与用量统计，支持公网 HTTPS 与局域网 Ollama/vLLM（感谢 @ccwu0918）；修复 Windows 连续下载拦截、补齐下载完成提示与安卓深色模式加粗文字显示。",
        descEn: "Hardened OpenAI-compatible streaming & usage tracking for HTTPS and LAN Ollama/vLLM (thanks @ccwu0918), fixed Windows consecutive downloads with completion toasts, and fixed Android dark-mode bold text.",
        targetSelector: '[data-nav="muse_code"]',
        action: "open_muse_code",
        actionLabelZh: "去 Muse Code 看看",
        actionLabelEn: "Open Muse Code",
      },
    ],
  },
  {
    version: "1.9.13",
    headlineZh: "v1.9.13 新功能指引",
    headlineEn: "What's New in v1.9.13",
    items: [
      {
        id: "login-diag-and-video-switch",
        badgeZh: "体验升级",
        badgeEn: "NEW",
        titleZh: "登录 3 阶段诊断 & 单号视频限额一键切号",
        titleEn: "3-Stage Login Diagnostics & One-Click Video Switch",
        descZh: "登录卡住时顶栏直接标出卡在「网络/代理、页面加载或待登录」哪一步，点击一键处理；单号页触发视频上限自动亮起「切可用视频号」，秒切空闲号。",
        descEn: "Sign-in issues now pinpoint Network/Proxy, Page Load, or Session directly in the top bar; hitting a video limit in single-account chat lights up one-click switching to a video-ready account.",
        targetSelector: '[data-nav="accounts"]',
        actionLabelZh: "知道了",
        actionLabelEn: "Got it",
      },
      {
        id: "indonesian-and-critical-fixes",
        badgeZh: "多语言与修复",
        badgeEn: "FIXES",
        titleZh: "全平台印尼语 & 自动更新/额度/审批修复",
        titleEn: "Bahasa Indonesia & Auto-Update / Quota / Approval Fixes",
        descZh: "新增全平台印尼语支持（感谢 @Thelazy25）；紧急修复 Windows 应用内一键升级静默失效、额度同步后回退以及自动审批「始终允许」未点中。",
        descEn: "Full Bahasa Indonesia across Desktop, Android & Mobile Relay (thanks @Thelazy25), plus fixes for Windows in-app auto-update, quota sync reversion, and Always Allow auto-approval.",
        targetSelector: '[data-nav="settings"]',
        action: "open_settings",
        actionLabelZh: "去设置看看",
        actionLabelEn: "Open Settings",
      },
    ],
  },
  {
    version: "1.9.12",
    headlineZh: "v1.9.12 新功能指引",
    headlineEn: "What's New in v1.9.12",
    items: [
      {
        id: "unread-dot-and-topbar-drawer",
        badgeZh: "体验升级",
        badgeEn: "NEW",
        titleZh: "未读回复红点、可收起顶栏与丝滑侧栏",
        titleEn: "Unread Reply Dots, Collapsible Topbar & Smooth Sidebar",
        descZh: "后台账号回完后侧栏自动显示未读红点与角标；顶栏模块栏支持右侧 >< 一键收起；Windows 侧栏升级 60fps 丝滑展开折叠，群聊提交前二次防串号校验。",
        descEn: "Background replies now show an unread dot in the sidebar; collapse the topbar switcher anytime with ><; Windows sidebar slides smoothly at 60fps with submit-time group thread isolation.",
        targetSelector: "#topbar-nav-drawer",
        fallbackSelector: '[data-nav="accounts"]',
        actionLabelZh: "知道了",
        actionLabelEn: "Got it",
      },
      {
        id: "zh-tw-and-windows-stability",
        badgeZh: "多语言与修复",
        badgeEn: "I18N",
        titleZh: "全平台繁体中文（台灣）& Windows 关键修复",
        titleEn: "Traditional Chinese (zh-TW) & Windows Fixes",
        descZh: "桌面端、Windows 托盘/安装向导、Android 与手机互联全面支持繁体中文；新增 Windows 防黑屏 GPU 兼容模式、覆盖升级自动清托盘与外链默认浏览器打开。",
        descEn: "Full Traditional Chinese (zh-TW) across Desktop, Android, and Mobile Relay, plus Windows GPU anti-black-screen mode, automatic tray cleanup during upgrades, and external browser links.",
        targetSelector: '[data-nav="settings"]',
        action: "open_settings",
        actionLabelZh: "去设置看看",
        actionLabelEn: "Open Settings",
      },
    ],
  },
  {
    version: "1.9.11",
    headlineZh: "v1.9.11 新功能指引",
    headlineEn: "What's New in v1.9.11",
    items: [
      {
        id: "rail-pulse-and-adaptive-dock",
        badgeZh: "体验升级",
        badgeEn: "POLISH",
        titleZh: "预热呼吸灯、自适应窄轨与阅读位置锁",
        titleEn: "Warm Pulse Dot, Adaptive Rail & Reading Lock",
        descZh: "已预热账号绿点增加呼吸闪烁，收起与展开一眼区分；窄轨底部按账号数自适应并显示环形下载进度；上滑翻看历史不再被新回复拉回底部。",
        descEn: "Pre-warmed accounts gently pulse green, slim-rail footer adapts to your account count with a circular download ring, and scrolling up stays locked during streaming.",
        targetSelector: "#btn-toggle-rail",
        fallbackSelector: '[data-nav="accounts"]',
        actionLabelZh: "知道了",
        actionLabelEn: "Got it",
      },
      {
        id: "vietnamese-and-cross-platform-fixes",
        badgeZh: "多语言与修复",
        badgeEn: "I18N",
        titleZh: "完整越南语支持 & Windows / Android 关键修复",
        titleEn: "Vietnamese UI & Windows / Android Fixes",
        descZh: "新增完整越南语界面（感谢社区贡献）；修复 Windows 单号独立代理生效问题、WebDAV 首次同步目录失败与 Android 深色模式头像变色。",
        descEn: "Added full Vietnamese localization, fixed Windows per-account proxy routing, WebDAV first-sync folder creation, and Android dark-mode avatar colors.",
        targetSelector: '[data-nav="settings"]',
        action: "open_settings",
        actionLabelZh: "去设置看看",
        actionLabelEn: "Open Settings",
      },
    ],
  },
  {
    version: "1.9.10",
    headlineZh: "v1.9.10 新功能指引",
    headlineEn: "What's New in v1.9.10",
    items: [
      {
        id: "avatar-rail-and-russian-i18n",
        badgeZh: "体验升级",
        badgeEn: "NEW",
        titleZh: "左侧头像窄轨悬停抽屉 & 完整俄语支持",
        titleEn: "Slim Avatar Rail Drawer & Full Russian UI",
        descZh: "账号栏支持一键收折成 68px 头像窄轨，鼠标划过平滑滑出聚焦抽屉；新增完整俄语界面（感谢社区贡献）。",
        descEn: "Collapse the sidebar into a 68px avatar rail with smooth hover-intent drawer expansion, plus complete Russian localization.",
        targetSelector: "#btn-toggle-rail",
        fallbackSelector: '[data-nav="accounts"]',
        actionLabelZh: "知道了",
        actionLabelEn: "Got it",
      },
      {
        id: "relay-rich-media-and-voice",
        badgeZh: "手机互联",
        badgeEn: "RELAY",
        titleZh: "手机端支持富媒体卡片、语音条与语音口喷",
        titleEn: "Mobile Relay Rich Media, Audio & Voice Input",
        descZh: "手机远程查看对话可直接浏览图片、音频条、空间卡片并点击选项按钮，输入框支持圆形声波语音输入。",
        descEn: "View images, audio clips, Space cards, and clickable options on Mobile Relay, with built-in voice dictation.",
        targetSelector: '[data-nav="settings"]',
        action: "open_relay",
        actionLabelZh: "打开手机互联",
        actionLabelEn: "Open Relay",
      },
    ],
  },
  {
    version: "1.9.9",
    headlineZh: "v1.9.9 新功能指引",
    headlineEn: "What's New in v1.9.9",
    items: [
      {
        id: "minimal-mode-and-hygiene",
        badgeZh: "极简与体检",
        badgeEn: "COMPACT",
        titleZh: "极简模式、账号安全体检与同 IP 三档告警",
        titleEn: "Minimal Mode, Hygiene Audit & Same-IP Alerts",
        descZh: "设置页新增极简模式（隐藏用不到的顶栏模块）、本地账号安全只读体检、一键稳妥低频预设以及同出口 IP 三档提醒。",
        descEn: "Hide unused topbar modules in Minimal Mode, run local read-only account hygiene checks, apply the Safe Low-Freq preset, and tune Same-IP alerts.",
        targetSelector: '[data-nav="settings"]',
        action: "open_settings",
        actionLabelZh: "去设置看看",
        actionLabelEn: "Open Settings",
      },
      {
        id: "shortcuts-20-and-markdown-notes",
        badgeZh: "效率细节",
        badgeEn: "POLISH",
        titleZh: "前 20 个账号直达快捷键 & Markdown 更新说明",
        titleEn: "1–20 Account Shortcuts & Markdown Changelogs",
        descZh: "多号快捷键扩展到前 20 个（⌘1–⌘0 + ⌥⌘1–⌥⌘0 / Win 为 Ctrl + Alt），版本更新中心也支持清晰 Markdown 排版。",
        descEn: "Direct shortcuts now cover accounts 1–20 (⌘1–⌘0 and ⌥⌘1–⌥⌘0), and release notes render cleanly as Markdown.",
        targetSelector: "#btn-open-update-modal",
        actionLabelZh: "知道了",
        actionLabelEn: "Got it",
      },
    ],
  },
  {
    version: "1.9.8",
    headlineZh: "v1.9.8 新功能指引",
    headlineEn: "What's New in v1.9.8",
    items: [
      {
        id: "dedicated-updates-hub",
        badgeZh: "版本中心",
        badgeEn: "UPDATES",
        titleZh: "顶栏常驻「版本与更新中心」& Star 支持入口",
        titleEn: "Dedicated Topbar Updates Hub",
        descZh: "版本号不再藏在设置页里，左上角品牌名旁常驻版本号入口，随时查看版本动态、本版新功能与一键自动升级。",
        descEn: "Your version badge now lives right in the top-left header for instant update checks, changelogs, and one-click upgrades.",
        targetSelector: "#btn-open-update-modal",
        actionLabelZh: "看到了",
        actionLabelEn: "Got it",
      },
      {
        id: "group-media-relay-and-failclosed",
        badgeZh: "群聊稳态",
        badgeEn: "GROUPS",
        titleZh: "群聊媒体自动互传 & 旁聊防串主聊终极加固",
        titleEn: "Group Media Auto-Relay & Fail-Closed Side Threads",
        descZh: "A2A 接力与指挥官模式下，前序成员生成的图片会自动传给下一跳成员；同时加入并发冷启动错峰、顶栏真实旁聊绑定状态与 Fail-Closed 强校验，杜绝误发进主聊。",
        descEn: "Generated images now automatically relay to the next agent in A2A & Commander workflows, backed by fail-closed side-thread verification and cold-start staggering.",
        targetSelector: '[data-nav="groups"]',
        action: "open_groups",
        actionLabelZh: "去群聊体验",
        actionLabelEn: "Open Groups",
      },
      {
        id: "weekly-video-limit-and-scroll-guard",
        badgeZh: "体验升级",
        badgeEn: "POLISH",
        titleZh: "周视频限额切号、多图预压缩 & 历史阅读防抢滚动",
        titleEn: "Weekly Video Cooldown, 7 MiB Pre-Compression & Scroll Guard",
        descZh: "自动识别中/繁/英/韩每周视频上限并标 7 天冷却、一键切可用视频号；多图附件按 7 MiB 预算自动压缩并隔离参考图；向上翻看聊天记录时自动压制网页抢滚跳屏。",
        descEn: "Detects weekly video caps with one-click switching to video-ready accounts, compresses multi-image uploads within Muse's 8 MiB budget, and prevents scroll-jumping while reading history.",
        targetSelector: "#btn-switch-best-quota",
        fallbackSelector: '[data-nav="accounts"]',
        actionLabelZh: "太棒了",
        actionLabelEn: "Awesome",
      },
    ],
  },
  {
    version: "1.9.6",
    headlineZh: "v1.9.6 新功能指引",
    headlineEn: "What's New in v1.9.6",
    items: [
      {
        id: "quote-and-space-handoff",
        badgeZh: "单聊升级",
        badgeEn: "CHAT",
        titleZh: "卡片式划词引用 & Shared Spaces 跨号接力",
        titleEn: "Visual Quote Reply & Shared Spaces Handoff",
        descZh: "在单聊里划选文字即可弹出精致的卡片式「引用回复」（发送时自动带入引用上下文）；单聊顶栏新增「空间接力」，一键把官方 Shared Space 丢给另一个账号继续协作，零社交图谱关联。",
        descEn: "Select any text in Muse chat for a sleek floating Quote Card above the composer; use Space Handoff in the chat bar to open a Shared Space in another isolated account.",
        targetSelector: "#btn-handoff-space",
        fallbackSelector: '[data-nav="accounts"]',
        actionLabelZh: "知道了",
        actionLabelEn: "Got it",
      },
      {
        id: "group-telemetry-and-space",
        badgeZh: "群聊升级",
        badgeEn: "GROUPS",
        titleZh: "群成员实时状态条（防假死）& 绑定共享 Space",
        titleEn: "Live Group Telemetry & Pinned Shared Space",
        descZh: "群聊顶部实时显示每个账号的预热/排队/干活耗时与 45 秒疑似假死预警，支持一键预热本群冷账号；顶栏支持钉选官方 Shared Space 白板供全群直达。",
        descEn: "Track every member's warm/queued/working/stalled status live at the top of group chats, one-click warm cold accounts, and pin a Shared Space to the room.",
        targetSelector: '[data-nav="groups"]',
        action: "open_groups",
        actionLabelZh: "去群聊看看",
        actionLabelEn: "Open Groups",
      },
      {
        id: "tools-drawer-and-backup",
        badgeZh: "界面减负",
        badgeEn: "UX",
        titleZh: "顶栏「工具」抽屉 & 左下角一键跨设备迁移",
        titleEn: "Tools Drawer & One-Click Backup/Migrate",
        descZh: "分屏、用量统计、定时任务、迷你窗与手机互联收进右上角「工具」弹出菜单；账号侧边栏左下角直达「备份/迁移」，一键导出全部账号到另一台电脑。",
        descEn: "Secondary tools now live cleanly in the animated Tools menu, and Backup/Migrate is one click away at the bottom-left of the Accounts sidebar.",
        targetSelector: "#btn-topbar-tools-menu",
        fallbackSelector: ".sidebar-foot-link",
        actionLabelZh: "真清爽",
        actionLabelEn: "Nice",
      },
      {
        id: "tray-auto-approve-and-mcp",
        badgeZh: "自动化升级",
        badgeEn: "AUTO",
        titleZh: "托盘挂机自动审批 & MCP 7 工具 / MuseLink 协同",
        titleEn: "Minimized Auto-Approve & 7 MCP Tools / MuseLink",
        descZh: "最小化或藏进托盘打游戏时也能由原生定时器驱动自动审批；本地 MCP 网关新增本地文件上传、媒体下载与容器预热，并支持 MuseLink 开源生态联动。",
        descEn: "Auto-approve now keeps firing even when minimized or hidden to tray; Local MCP Gateway adds file upload, media download & warmup alongside MuseLink synergy.",
        targetSelector: '[data-nav="muse_code"]',
        action: "open_muse_code",
        actionLabelZh: "前往配置",
        actionLabelEn: "Configure",
      },
    ],
  },
  {
    version: "1.9.5",
    headlineZh: "v1.9.5 新功能指引",
    headlineEn: "What's New in v1.9.5",
    items: [
      {
        id: "local-bridge-and-gateway",
        badgeZh: "重磅能力",
        badgeEn: "BRIDGE",
        titleZh: "本机电脑桥接 & 外部工具直连网关",
        titleEn: "Local Computer Bridge & Local Gateway",
        descZh: "让 Muse 在白名单目录内安全读写文件与执行指令（写入/终端强制人工审批），同时支持 Claude Code / Cursor / Codex 直连本机多号。",
        descEn: "Let Muse safely access whitelisted local folders with explicit approval prompts, and connect Claude Code / Cursor / Codex to your accounts.",
        targetSelector: '[data-nav="muse_code"]',
        action: "open_muse_code",
        actionLabelZh: "前往配置",
        actionLabelEn: "Configure",
      },
      {
        id: "desktop-quick-send-hotkey",
        badgeZh: "效率提升",
        badgeEn: "QUICK SEND",
        titleZh: "桌面快发、截屏直投 & 自定义全局热键",
        titleEn: "Desktop Quick-Send & Custom Global Hotkey",
        descZh: "后台任意界面按全局热键（默认 ⌥⇧M / Alt+Shift+M，可在设置自定义）一键唤出快发与区域截屏，秒投给指定 Muse 账号。",
        descEn: "Summon Quick-Send & region capture from anywhere with a customizable global hotkey (default ⌥⇧M / Alt+Shift+M).",
        targetSelector: "#btn-open-quick-send-subbar",
        action: "open_quick_send",
        actionLabelZh: "立即体验",
        actionLabelEn: "Try Now",
      },
      {
        id: "pipeline-gallery-and-breaker",
        badgeZh: "生产线升级",
        badgeEn: "PIPELINE",
        titleZh: "集中素材画廊 & 视频通道自适应熔断",
        titleEn: "Media Gallery & Adaptive Video Circuit-Breaker",
        descZh: "批量生成的图/视频统一收入画廊支持灯箱预览与批量下载；单号连续撞限额按 1h→6h→24h 阶梯冷却并自动换号接力。",
        descEn: "Browse & batch-download generated media in one gallery; repeated video limits auto-escalate 1h→6h→24h cooldowns and failover cleanly.",
        targetSelector: "#btn-open-pipeline-subbar",
        fallbackSelector: "#btn-open-pipeline",
        action: "open_pipeline",
        actionLabelZh: "打开生产线",
        actionLabelEn: "Open Pipeline",
      },
    ],
  },
  {
    version: "1.9.4",
    headlineZh: "v1.9.4 新功能指引",
    headlineEn: "What's New in v1.9.4",
    items: [
      {
        id: "pipeline-entry-spotlight",
        badgeZh: "新入口",
        badgeEn: "NEW",
        titleZh: "「多号生产线」就在这里",
        titleEn: "Batch Production Pipeline",
        descZh: "点这里批量导入 Prompt 错峰派发，撞视频/周限额自动标 7 天冷却并换号接力。",
        descEn: "Batch-queue prompts with staggered multi-account dispatch and automatic 7-day cooldown failover.",
        targetSelector: "#btn-open-pipeline-subbar",
        fallbackSelector: "#btn-open-pipeline",
        action: "open_pipeline",
        actionLabelZh: "打开看看",
        actionLabelEn: "Open now",
      },
      {
        id: "dedicated-group-threads",
        badgeZh: "群聊升级",
        badgeEn: "GROUPS",
        titleZh: "专属副聊天室 & 防切室污染锁",
        titleEn: "Dedicated Sub-Threads & Lock",
        descZh: "群聊自动为每位成员绑定专属副聊天室不污染主聊，并补齐繁中界面与 45 秒卡发送自恢复。",
        descEn: "Routes group prompts to dedicated per-member sub-threads with zh-TW support and 45s stall recovery.",
        targetSelector: '[data-nav="groups"]',
        action: "open_groups",
        actionLabelZh: "去群聊室",
        actionLabelEn: "Open Groups",
      },
      {
        id: "relay-media-approval",
        badgeZh: "手机互联",
        badgeEn: "RELAY",
        titleZh: "手机端支持看图/视频、发图与审批",
        titleEn: "Mobile Relay Media & Approval",
        descZh: "扫码连接后可直接查看生成图片（点击全屏）、视频首帧与链接，支持发图、允许/拒绝授权与停止生成。",
        descEn: "View generated images, video previews & links on mobile; send photos, Allow/Deny tools & stop runs.",
        targetSelector: "#btn-open-relay-modal",
        action: "open_relay",
        actionLabelZh: "扫码配对",
        actionLabelEn: "Open Relay",
      },
    ],
  },
  {
    version: "1.9.3",
    headlineZh: "v1.9.3 新功能速览",
    headlineEn: "What's New in v1.9.3",
    items: [
      {
        id: "batch-pipeline",
        badgeZh: "新功能",
        badgeEn: "NEW",
        titleZh: "多号生产线（批量队列 + 7 天视频冷却）",
        titleEn: "Batch Production Pipeline & 7-Day Video Cooldown",
        descZh: "支持批量导入 Prompt 错峰并发派发，撞视频/周限额自动标记冷却并换号接力。入口就在顶部子栏「生产线」按钮。",
        descEn: "Queue prompts with staggered multi-account dispatch, automatic cooldown & requeue on limits. Open it anytime from the topbar Pipeline button.",
        action: "open_pipeline",
        actionLabelZh: "打开生产线 →",
        actionLabelEn: "Open Pipeline →",
      },
      {
        id: "group-chat-upgrades",
        badgeZh: "群聊升级",
        badgeEn: "GROUPS",
        titleZh: "并排对比、跳过/换号补发 & 联动生产线",
        titleEn: "Compare View, Skip/Reroute & Send to Pipeline",
        descZh: "同轮多号回复可切换并排对比与一键采纳，支持单成员跳过/换号、一键提取 Prompt 送入生产线、群内搜索与脱敏导出 .md。",
        descEn: "Compare parallel replies side by side, adopt the best answer, skip/reroute stuck accounts, send prompts to Pipeline, search, and export redacted .md.",
        action: "open_groups",
        actionLabelZh: "去群聊室 →",
        actionLabelEn: "Open Groups →",
      },
      {
        id: "auto-approve-qol",
        badgeZh: "体验优化",
        badgeEn: "POLISH",
        titleZh: "自动审批 v2.1 重构 & 自定义下载目录",
        titleEn: "Auto-Approve v2.1 & Custom Download Folder",
        descZh: "自动审批改用即时 DOM 监听与完整点击链，减少漏点与误杀；设置页新增自定义下载目录与一键脱敏诊断导出。",
        descEn: "Rebuilt auto-approve with instant observer & full click dispatch, plus custom download folder and redacted diagnostics in Settings.",
        action: "open_settings",
        actionLabelZh: "查看设置 →",
        actionLabelEn: "Open Settings →",
      },
    ],
  },
];

export function normalizeVersionTag(raw: string | null | undefined): string {
  return String(raw || "").trim().replace(/^v/i, "");
}

export function getWhatsNewForVersion(version: string | null | undefined): WhatsNewRelease | null {
  const norm = normalizeVersionTag(version);
  if (!norm) return null;
  return WHATS_NEW_RELEASES.find((r) => normalizeVersionTag(r.version) === norm) ?? null;
}

export function getLatestWhatsNew(): WhatsNewRelease {
  return WHATS_NEW_RELEASES[0];
}

export function shouldAutoShowWhatsNew(
  currentVersion: string | null | undefined,
  lastSeenVersion: string | null | undefined
): boolean {
  const cur = normalizeVersionTag(currentVersion);
  if (!cur) return false;
  if (!getWhatsNewForVersion(cur)) return false;
  return normalizeVersionTag(lastSeenVersion) !== cur;
}
