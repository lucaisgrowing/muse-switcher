import type { LanguageMode } from "../shared/types";

const LANG_STORAGE_KEY = "muse_switcher_language_v1";

export type ResolvedLang = "zh-CN" | "en-US";

export function loadLanguagePref(): LanguageMode {
  try {
    const raw = localStorage.getItem(LANG_STORAGE_KEY);
    if (raw === "zh-CN" || raw === "en-US" || raw === "auto") return raw;
  } catch {
    // ignore
  }
  return "auto";
}

export function saveLanguagePref(mode: LanguageMode): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
}

export function resolveLang(pref?: LanguageMode): ResolvedLang {
  const mode = pref ?? loadLanguagePref();
  if (mode === "zh-CN" || mode === "en-US") return mode;
  const nav = (typeof navigator !== "undefined" ? navigator.language : "zh-CN") || "zh-CN";
  return nav.toLowerCase().startsWith("zh") ? "zh-CN" : "en-US";
}

const DICT = {
  "zh-CN": {
    navAccounts: "工作台",
    navGroups: "群聊室",
    navSkills: "技能插件",
    addAccount: "添加账号",
    newGroup: "新建群聊",
    newSkill: "新建 Skill",
    installPlugin: "安装插件",
    backWorkspace: "返回工作台",
    pendingApprovalCount: "待确认",
    updating: "更新中",
    updatePrefix: "更新",
    miniModeTitle: "迷你伴侣小窗 (⌘M)",
    miniExpand: "恢复完整窗口",
    tasksTitle: "多号定时任务看板",
    tasksEmpty: "暂未在已预热账号中检测到定时/预定任务。请先打开包含定时任务的 Muse 账号后再点刷新。",
    tasksRefresh: "重新扫描",
    tasksOpenAccount: "切到此号",
    cmdPlaceholder: "输入命令、账号名或快捷指令… (Esc 关闭)",
    cmdTitle: "快速命令面板",
    cmdEmpty: "没有匹配的命令或账号",
    cmdSectionAccounts: "切换账号",
    cmdSectionActions: "快捷操作",
    cmdSectionPrompts: "常用指令",
    cmdMiniToggle: "切换迷你伴侣小窗",
    cmdTasksOpen: "打开多号定时任务看板",
    cmdBestQuota: "切换至额度最充裕账号",
    cmdHandoff: "携带上下文接力续聊",
    cmdRelay: "打开手机互联（Muse Relay）",
    cmdTheme: "切换浅色 / 深色主题",
    cmdLang: "切换界面语言 (中 / EN)",
    cmdLock: "立即锁定应用",
    cmdZoomIn: "放大当前 Muse 页面 (⌘+)",
    cmdZoomOut: "缩小当前 Muse 页面 (⌘-)",
    cmdZoomReset: "重置当前 Muse 页面缩放 (⌘0)",
    settingsTitle: "偏好设置与更新",
    settingsLangTitle: "界面语言",
    settingsLangDesc: "默认跟随系统语言，支持中英文实时切换。",
    settingsLangAuto: "跟随系统",
    settingsThemeTitle: "界面主题",
    settingsThemeDesc: "跟随系统外观或手动固定浅色 / 深色主题。",
    settingsThemeAuto: "跟随系统",
    settingsThemeLight: "浅色模式",
    settingsThemeDark: "深色模式",
    settingsPinTitle: "应用隐私锁 (PIN)",
    settingsPinDesc: "设置 4–8 位数字密码，离开电脑时可一键锁屏保护多账号工作台。",
    settingsPinSet: "设置 PIN",
    settingsPinChange: "修改 PIN",
    settingsPinClear: "关闭锁屏",
    settingsPinLockNow: "立即锁屏",
    lockHeading: "Muse Switcher 已锁定",
    lockSub: "请输入隐私 PIN 码继续使用",
    lockPlaceholder: "输入 PIN 码…",
    lockUnlock: "解锁",
    lockWrong: "PIN 码不正确，请重试",
    groupIsolateMem: "隔离主聊记忆",
    groupIsolateMemTip: "发送群聊消息时自动附加防记忆污染声明，避免群聊讨论影响各账号日常主记忆",
    capHubTitle: "跨号能力同步（Skill & MCP）",
    capHubDesc: "盘点当前 Muse 账号已安装的自定义 Skill 与 MCP/Connector，收录后一键批量同步给其他账号（绝不读取任何密钥或凭证）。",
    capStepAudit: "1. 发盘点指令给当前号",
    capStepRead: "2. 读取回复并入库",
    capStepPaste: "手动粘贴 JSON",
    capBatchSync: "一键批量同步到选中账号",
    capSyncSelected: "已选同步目标：",
    capEmpty: "共享能力库暂无记录。先点「1. 发盘点指令给当前号」，等 Muse 回复完再点「2. 读取回复并入库」。",
    capDelete: "移除",
    capSyncedTag: "已同步",
  },
  "en-US": {
    navAccounts: "Workspace",
    navGroups: "Group Chat",
    navSkills: "Skills & Plugins",
    addAccount: "Add Account",
    newGroup: "New Group",
    newSkill: "New Skill",
    installPlugin: "Install Plugin",
    backWorkspace: "Back to Workspace",
    pendingApprovalCount: "Pending",
    updating: "Updating",
    updatePrefix: "Update",
    miniModeTitle: "Mini Companion Window (⌘M)",
    miniExpand: "Restore Full Window",
    tasksTitle: "Scheduled Tasks Board",
    tasksEmpty: "No scheduled or recurring tasks detected across warm accounts. Open an account with scheduled tasks and rescan.",
    tasksRefresh: "Rescan",
    tasksOpenAccount: "Open",
    cmdPlaceholder: "Search accounts, commands, or prompts… (Esc to close)",
    cmdTitle: "Command Palette",
    cmdEmpty: "No matching accounts or commands",
    cmdSectionAccounts: "Switch Account",
    cmdSectionActions: "Quick Actions",
    cmdSectionPrompts: "Quick Prompts",
    cmdMiniToggle: "Toggle Mini Companion Window",
    cmdTasksOpen: "Open Scheduled Tasks Board",
    cmdBestQuota: "Switch to Best Quota Account",
    cmdHandoff: "Continue Conversation on Best Account",
    cmdRelay: "Open Mobile Relay Pairing",
    cmdTheme: "Toggle Light / Dark Theme",
    cmdLang: "Switch UI Language (ZH / EN)",
    cmdLock: "Lock App Now",
    cmdZoomIn: "Zoom In Active Muse Page (⌘+)",
    cmdZoomOut: "Zoom Out Active Muse Page (⌘-)",
    cmdZoomReset: "Reset Active Muse Zoom (⌘0)",
    settingsTitle: "Preferences & Updates",
    settingsLangTitle: "Interface Language",
    settingsLangDesc: "Follows OS locale by default; switches between Chinese and English immediately.",
    settingsLangAuto: "Auto (System)",
    settingsThemeTitle: "Appearance Theme",
    settingsThemeDesc: "Follow system appearance or pin Light / Dark mode.",
    settingsThemeAuto: "Auto (System)",
    settingsThemeLight: "Light",
    settingsThemeDark: "Dark",
    settingsPinTitle: "Privacy PIN Lock",
    settingsPinDesc: "Set a 4–8 digit PIN to lock your multi-account workspace with one click.",
    settingsPinSet: "Set PIN",
    settingsPinChange: "Change PIN",
    settingsPinClear: "Disable Lock",
    settingsPinLockNow: "Lock Now",
    lockHeading: "Muse Switcher Locked",
    lockSub: "Enter your privacy PIN to continue",
    lockPlaceholder: "Enter PIN…",
    lockUnlock: "Unlock",
    lockWrong: "Incorrect PIN, please try again",
    groupIsolateMem: "Isolate Main Memory",
    groupIsolateMemTip: "Prepends a memory-isolation notice to group prompts so group discussions don't pollute each account's main chat memory",
    capHubTitle: "Cross-Account Skill & MCP Sync",
    capHubDesc: "Audit custom Skills and MCP/Connectors installed in the active Muse account, then batch-sync them to other accounts (never reads secrets or tokens).",
    capStepAudit: "1. Send Audit Prompt",
    capStepRead: "2. Import Latest Reply",
    capStepPaste: "Paste JSON",
    capBatchSync: "Batch Sync to Target Account",
    capSyncSelected: "Target account:",
    capEmpty: "No shared capabilities yet. Click '1. Send Audit Prompt', wait for Muse to reply, then click '2. Import Latest Reply'.",
    capDelete: "Remove",
    capSyncedTag: "Synced",
  },
} as const;

export type I18nKey = keyof (typeof DICT)["zh-CN"];

export function t(key: I18nKey, pref?: LanguageMode): string {
  const lang = resolveLang(pref);
  return DICT[lang][key] ?? DICT["zh-CN"][key];
}
