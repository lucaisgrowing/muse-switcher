/**
 * Comprehensive English UI localization pass for Muse Switcher.
 * Ensures switching Language -> English translates the entire desktop shell
 * (Settings, Sidebar, Subbar, Group Chat, Skills/Plugins, Sync, Modals, Tooltips)
 * while leaving user-authored names, emails, and chat contents untouched.
 */

const EXACT_PHRASES: Record<string, string> = {
  // Topbar & navigation tooltips
  "加密备份与 WebDAV 同步": "Encrypted Backup & WebDAV Sync",
  "偏好设置与检查更新": "Settings & Updates",
  "切换深浅色主题": "Toggle Light / Dark Theme",
  "折叠或展开侧边栏": "Toggle Sidebar",
  "后退": "Back",
  "前进": "Forward",
  "新建对话 / 回到 Muse 首页": "New Chat / Muse Home",
  "复制当前页面链接": "Copy Current URL",
  "刷新当前页面": "Reload Current Page",
  "打开 Muse Spaces": "Open Muse Spaces",
  "导出当前 Muse 对话为 Markdown": "Export Conversation as Markdown",
  "同步当前账号额度": "Sync Account Quota",
  "自动切换到剩余额度最充裕的账号": "Switch to Account with Most Quota",
  "提取当前对话上下文，切到额度最充裕账号继续聊": "Continue Conversation on Best-Quota Account",
  "最充裕号": "Best Quota",
  "额度将满 · 切充裕号": "Quota Low · Switch",
  "续聊": "Handoff",
  "导出": "Export",
  "额度": "Quota",
  "常用指令": "Quick Prompts",
  "管理": "Manage",
  "管理自定义常用指令": "Manage Quick Prompts",
  "快捷注入 Skill…": "Inject Skill…",

  // Sidebar & account cards
  "筛选账号 / 邮箱 / 标签…": "Filter accounts / email / tags…",
  "全部": "All",
  "配置": "Config",
  "配置账号": "Configure Account",
  "置顶账号": "Pin Account",
  "取消置顶": "Unpin Account",
  "复制 Cookie (Netscape)": "Copy Cookies (Netscape)",
  "打开 Meta 账户中心识别邮箱": "Open Meta Account Center",
  "清理容器并重新登录": "Clear Session & Re-login",
  "删除账号": "Delete Account",
  "独立代理": "Custom Proxy",
  "工作中": "Working",
  "待授权": "Needs Approval",
  "在线": "Warm",
  "同步中": "Syncing",
  "等待确认 / 批准 · 点击前往处理": "Awaiting approval · Click to open",
  "前往 →": "Open →",
  "提 Issue": "Report Issue",
  "喜欢请在 GitHub 点个 Star": "Star on GitHub",
  "需要更多功能？请提 Issue": "Feature request or bug? Open an Issue",
  "关闭提示": "Dismiss",
  "刷新全部账号额度": "Refresh All Account Quotas",
  "刷新列表": "Refresh",
  "免费版": "Free",
  "专业版": "Pro",
  "额外的使用额度": "Extra Usage",
  "基础已满": "Base Full",
  "未登录": "Signed Out",
  "待登录": "Not Signed In",

  // Settings page
  "软件更新与自动升级": "Software Updates",
  "已是最新": "Up to Date",
  "从 GitHub Releases 检查新版本，并支持一键下载、自动替换与重启。":
    "Check GitHub Releases for new versions with one-click download and update.",
  "检查中…": "Checking…",
  "检查更新": "Check for Updates",
  "立即自动更新": "Update Now",
  "正在更新…": "Updating…",
  "启动时自动检查更新": "Check for Updates on Startup",
  "后台静默检测 GitHub Releases 新版本，有更新时在顶部栏轻提示。":
    "Silently check GitHub Releases on launch and show a subtle badge when an update is ready.",
  "常规与保活": "General & Memory",
  "工具权限自动审批（Muse 前台与后台保活账号）": "Auto-Approve Tool Permissions (Active & Warm Accounts)",
  "自动点击单次授权按钮（「允许一次」「允许」等），严格拦截删除、退出、支付、改密等高危操作。":
    "Automatically click one-time allow buttons while blocking destructive, sign-out, payment, and password actions.",
  "同网络最大预热账号数": "Max Warm Accounts on Same Network",
  "未单独配置代理的账号共用同一网络出口；默认最多预热 2 个最近使用的账号，兼顾秒切与账号安全。配置了独立代理的账号不受此上限限制。":
    "Accounts without dedicated proxies share one network exit. Default keeps at most 2 recent accounts warm; accounts with custom proxies are unaffected.",
  "仅当前 1 个（最稳妥）": "Active only (1 · Lowest RAM)",
  "最多 2 个（推荐）": "Up to 2 (Recommended)",
  "最多 3 个（更流畅）": "Up to 3 (Faster Switch)",
  "最多 8 个（全预热）": "Up to 8 (Keep All Warm)",
  "后台账号静默休眠（降低同 IP 风控）": "Hibernate & Auto-Reclaim Idle Background Accounts",
  "切走后自动暂停隐藏账号的后台长连接与心跳请求，减少同网络下的并发活动并节省内存与电量；切回时自动无感恢复。":
    "Suspends background connections after switching away and automatically unloads idle WebViews after 4 min to save RAM and battery (sessions stay saved on disk).",
  "后台任务完成与授权提醒（macOS 系统通知）": "Background Completion & Approval Notifications",
  "后台任务完成与授权提醒（系统通知）": "Background Completion & Approval Notifications",
  "当后台或最小化的 Muse 账号完成回复，或等待授权确认时，发送系统通知，点击直达对应账号。":
    "Send a desktop notification when a background account finishes replying or requests tool approval.",
  "关闭窗口时最小化到系统托盘": "Minimize to System Tray on Close",
  "保留菜单栏快捷入口与后台保活状态。": "Keep menu bar / tray shortcut active when closing the window.",
  "后台静默保活 / 额度巡检间隔": "Background Quota & Keep-Alive Interval",
  "按设定间隔静默巡检账号额度与会话状态。": "Silently refresh account quota and session status on this interval.",
  "立即释放后台内存": "Free Background Memory",
  "立即卸载所有非当前展示的后台 WebView 进程以释放内存（账号登录态与 Cookie 会完整保留在本地磁盘）。":
    "Immediately unload all hidden background WebView processes to reclaim RAM (login sessions & cookies remain persisted on disk).",
  "释放内存": "Free RAM",
  "全局呼出快捷键": "Global Show/Hide Shortcut",
  "快捷键": "Shortcut",
  "外观与个性化": "Appearance & Personalization",
  "头像动态主题色": "Dynamic Avatar Accent",
  "开启后根据当前选中账号头像提取强调色（默认关闭，保持原生蓝白/深色质感）。":
    "Subtly adapt the accent color from the active account avatar (off by default).",
  "数据目录与高级适配": "Data Directory & Site Adapters",
  "本地数据目录": "Local Data Directory",
  "技能目录": "Skills Directory",
  "站点选择器覆写（高级）": "Site Adapter Overrides (Advanced)",
  "保存覆写": "Save Overrides",
  "恢复默认": "Reset Defaults",
  "外观与语言": "Appearance & Language",
  "隐私与安全": "Privacy & Security",
  "每 15 分钟": "Every 15 min",
  "每 30 分钟": "Every 30 min",
  "每 60 分钟": "Every 60 min",
  "每 2 小时": "Every 2 hours",
  "关闭定时巡检": "Disabled",

  // Group chat, skills, plugins, sync
  "创建一个 Muse 多号协作群聊": "Create a Multi-Account Muse Group Chat",
  "创建群聊": "Create Group Chat",
  "Skill 技能库（兼容 SKILL.md）": "Skill Library (SKILL.md Compatible)",
  "Muse 插件管理": "Muse Plugins",
  "加密备份与跨设备同步": "Encrypted Backup & Cross-Device Sync",
  "导出加密备份": "Export Encrypted Backup",
  "导入加密备份": "Import Encrypted Backup",
  "保存配置": "Save Config",
  "取消": "Cancel",
  "确定": "Confirm",
  "保存": "Save",
  "关闭": "Close",
  "删除": "Delete",
  "编辑": "Edit",
  "刷新": "Refresh",
  "新建": "New",
  "导入": "Import",
  "清空": "Clear",
  "启用": "Enabled",
  "已禁用": "Disabled",
  "已启用": "Enabled",
  "发送": "Send",
  "重试": "Retry",
  "复制": "Copy",
  "手机互联（Muse Relay）": "Mobile Relay (Muse Relay)",
  "已停止": "Stopped",
  "运行中": "Running",
  "全部成员": "All Members",
  "并行讨论": "Parallel",
  "评审流水线": "Review Pipeline",
  "A2A 接力": "A2A Relay",
  "新话题": "New Topic",
  "知识库": "Shared Context",
  "外部 Agent": "External Agents",
  "添加外部 Agent": "Add External Agent",
  "导入本地 .md": "Import .md",
  "扫描文件夹": "Scan Folder",
  "跨号同步": "Cross-Account Sync",
  "技能库": "Skills",
  "插件": "Plugins",
  "释放后台容器内存": "Free Background WebView Memory",
};

const REGEX_RULES: Array<[RegExp, string]> = [
  [/^当前\s*v([\d.]+)$/, "Current v$1"],
  [/^新版本\s*v([\d.]+)$/, "New v$1"],
  [/^更新中\s*(\d+)%$/, "Updating $1%"],
  [/^剩余\s*(\d+)\s*天$/, "$1d left"],
  [/^已使用\s*(\d+)%$/, "$1% used"],
  [/^已使用\s*(\d+)%\s*（剩余\s*([^）]+)）$/, "$1% used ($2 left)"],
  [/^周限额重置时间[：:]\s*(.+)$/, "Weekly reset: $1"],
  [/^基础已满\s*·\s*额外\s*(\d+)%$/, "Base full · Extra $1%"],
  [/^(\d+)\s*账号\s*·\s*(\d+)\s*已预热$/, "$1 accounts · $2 warm"],
  [/^(\d+)\s*账号$/, "$1 accounts"],
  [/^⌘1-9\s*切号$/, "⌘1-9 Switch"],
  [/^Ctrl\+1-9\s*切号$/, "Ctrl+1-9 Switch"],
  [/^正在呈现「(.+)」的独立 Muse 会话容器…$/, 'Loading isolated Muse workspace for "$1"…'],
  [/^「(.+)」等待确认\s*\/\s*批准$/, '"$1" awaiting approval'],
  [/^已释放\s*(\d+)\s*个后台容器内存$/, "Freed $1 background WebView(s)"],
  [/^暂无可释放的后台容器$/, "No idle background WebViews to free"],
  [/^已发送「(.+)」$/, 'Sent "$1"'],
  [/^已填入「(.+)」到 Muse 输入框$/, 'Inserted "$1" into composer'],
  [/^已向左右双号发送「(.+)」$/, 'Sent "$1" to both split panes'],
  [/^已将「(.+)」同步填入左右双号$/, 'Inserted "$1" into both split panes'],
  [/^已将技能「(.+)」填入 Muse 输入框$/, 'Inserted skill "$1" into composer'],
  [/^已将技能「(.+)」同步填入左右双号$/, 'Inserted skill "$1" into both split panes'],
  [/^(\d+)\s*个账号等待确认\/批准$/, "$1 account(s) awaiting approval"],
];

export function translateZhToEn(raw: string): string {
  if (!raw || !/[\u4e00-\u9fff]/.test(raw)) return raw;
  const trimmed = raw.trim();
  if (!trimmed) return raw;

  const exact = EXACT_PHRASES[trimmed];
  if (exact) {
    return raw.replace(trimmed, exact);
  }
  for (const [pattern, replacement] of REGEX_RULES) {
    if (pattern.test(trimmed)) {
      return raw.replace(trimmed, trimmed.replace(pattern, replacement));
    }
  }
  return raw;
}

const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE"]);

export function applyEnglishDomPass(root: HTMLElement): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null = walker.nextNode();
  while (node) {
    const parent = node.parentElement;
    if (parent && !SKIP_TAGS.has(parent.tagName) && !parent.closest('[data-no-i18n="1"]')) {
      const val = node.nodeValue;
      if (val && /[\u4e00-\u9fff]/.test(val)) {
        const next = translateZhToEn(val);
        if (next !== val) node.nodeValue = next;
      }
    }
    node = walker.nextNode();
  }

  root.querySelectorAll<HTMLElement>("[placeholder], [title]").forEach((el) => {
    if (el.closest('[data-no-i18n="1"]')) return;
    const ph = el.getAttribute("placeholder");
    if (ph && /[\u4e00-\u9fff]/.test(ph)) {
      const next = translateZhToEn(ph);
      if (next !== ph) el.setAttribute("placeholder", next);
    }
    const title = el.getAttribute("title");
    if (title && /[\u4e00-\u9fff]/.test(title)) {
      const next = translateZhToEn(title);
      if (next !== title) el.setAttribute("title", next);
    }
  });
}
