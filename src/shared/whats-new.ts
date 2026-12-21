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
        targetSelector: '[data-section="muse_code"]',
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
        targetSelector: '[data-section="groups"]',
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
