import type { LanguageMode, ResolvedLang } from "../shared/types";

export type { ResolvedLang };

const LANG_STORAGE_KEY = "muse_switcher_language_v1";

export function loadLanguagePref(): LanguageMode {
  try {
    const raw = localStorage.getItem(LANG_STORAGE_KEY);
    if (raw === "zh-CN" || raw === "en-US" || raw === "ko-KR" || raw === "auto") return raw;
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
  if (mode === "zh-CN" || mode === "en-US" || mode === "ko-KR") return mode;
  const nav = (typeof navigator !== "undefined" ? navigator.language : "zh-CN") || "zh-CN";
  const lower = nav.toLowerCase();
  if (lower.startsWith("zh")) return "zh-CN";
  if (lower.startsWith("ko")) return "ko-KR";
  return "en-US";
}

export function isNonZhLang(pref?: LanguageMode): boolean {
  return resolveLang(pref) !== "zh-CN";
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
    cmdLang: "切换界面语言 (中 / EN / 한)",
    cmdLock: "立即锁定应用",
    cmdZoomIn: "放大当前 Muse 页面 (⌘+)",
    cmdZoomOut: "缩小当前 Muse 页面 (⌘-)",
    cmdZoomReset: "重置当前 Muse 页面缩放 (⌘0)",
    settingsTitle: "偏好设置与更新",
    settingsLangTitle: "界面语言",
    settingsLangDesc: "默认跟随系统语言，支持中文、英文和韩文实时切换。",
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
    cmdLang: "Switch UI Language (ZH / EN / KO)",
    cmdLock: "Lock App Now",
    cmdZoomIn: "Zoom In Active Muse Page (⌘+)",
    cmdZoomOut: "Zoom Out Active Muse Page (⌘-)",
    cmdZoomReset: "Reset Active Muse Zoom (⌘0)",
    settingsTitle: "Preferences & Updates",
    settingsLangTitle: "Interface Language",
    settingsLangDesc: "Follows the system language by default; switch between Chinese, English, and Korean instantly.",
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
  "ko-KR": {
    navAccounts: "워크스페이스",
    navGroups: "그룹 채팅",
    navSkills: "스킬·플러그인",
    addAccount: "계정 추가",
    newGroup: "새 그룹 채팅",
    newSkill: "새 스킬",
    installPlugin: "플러그인 설치",
    backWorkspace: "워크스페이스로 돌아가기",
    pendingApprovalCount: "대기",
    updating: "업데이트 중",
    updatePrefix: "업데이트",
    miniModeTitle: "미니 창 (⌘M)",
    miniExpand: "전체 창 복원",
    tasksTitle: "예약 작업 목록",
    tasksEmpty:
      "준비된 계정에서 예약 또는 반복 작업을 찾지 못했습니다. 예약 작업이 있는 Muse 계정을 열고 다시 스캔하세요.",
    tasksRefresh: "다시 스캔",
    tasksOpenAccount: "열기",
    cmdPlaceholder: "명령·계정·프롬프트 검색… (Esc 닫기)",
    cmdTitle: "명령 팔레트",
    cmdEmpty: "일치하는 계정·명령이 없습니다",
    cmdSectionAccounts: "계정 전환",
    cmdSectionActions: "빠른 작업",
    cmdSectionPrompts: "자주 쓰는 프롬프트",
    cmdMiniToggle: "미니 창 전환",
    cmdTasksOpen: "예약 작업 목록 열기",
    cmdBestQuota: "남은 한도가 가장 많은 계정으로 전환",
    cmdHandoff: "대화 맥락을 인계해 이어서 대화하기",
    cmdRelay: "모바일 릴레이(Muse Relay) 열기",
    cmdTheme: "라이트/다크 테마",
    cmdLang: "화면 언어 전환 (중국어 / 영어 / 한국어)",
    cmdLock: "앱 잠금",
    cmdZoomIn: "현재 Muse 페이지 확대 (⌘+)",
    cmdZoomOut: "현재 Muse 페이지 축소 (⌘-)",
    cmdZoomReset: "Muse 페이지 확대/축소 초기화 (⌘0)",
    settingsTitle: "설정 및 업데이트",
    settingsLangTitle: "화면 언어",
    settingsLangDesc: "기본적으로 시스템 언어를 따르며 중국어, 영어, 한국어 간 즉시 전환할 수 있습니다.",
    settingsLangAuto: "시스템 따름",
    settingsThemeTitle: "테마",
    settingsThemeDesc: "시스템 설정을 따르거나 라이트 또는 다크 모드를 직접 지정합니다.",
    settingsThemeAuto: "시스템 따름",
    settingsThemeLight: "라이트",
    settingsThemeDark: "다크",
    settingsPinTitle: "개인정보 PIN 잠금",
    settingsPinDesc: "4~8자리 숫자 PIN을 설정하면 컴퓨터를 비울 때 워크스페이스를 한 번에 잠글 수 있습니다.",
    settingsPinSet: "PIN 설정",
    settingsPinChange: "PIN 변경",
    settingsPinClear: "PIN 잠금 끄기",
    settingsPinLockNow: "지금 잠금",
    lockHeading: "Muse Switcher가 잠겼습니다",
    lockSub: "개인정보 PIN을 입력하세요",
    lockPlaceholder: "PIN 입력…",
    lockUnlock: "잠금 해제",
    lockWrong: "PIN이 올바르지 않습니다. 다시 시도하세요.",
    groupIsolateMem: "기본 대화 메모리 격리",
    groupIsolateMemTip:
      "그룹 메시지에 메모리 격리 안내를 자동으로 추가해 그룹 대화 내용이 각 계정의 기본 대화 메모리에 섞이지 않게 합니다.",
    capHubTitle: "계정 간 스킬·MCP 동기화",
    capHubDesc:
      "현재 Muse 계정에 설치된 사용자 지정 스킬 및 MCP·커넥터를 확인하고 등록한 뒤 다른 계정에 일괄 동기화합니다. 인증 정보는 읽지 않습니다.",
    capStepAudit: "1. 현재 계정에 점검 프롬프트 전송",
    capStepRead: "2. 답변 읽고 등록",
    capStepPaste: "JSON 수동 붙여넣기",
    capBatchSync: "선택 계정에 일괄 동기화",
    capSyncSelected: "동기화 대상:",
    capEmpty:
      "공유 라이브러리가 비어 있습니다. 「1. 현재 계정에 점검 프롬프트 전송」 후 Muse 답변이 오면 「2. 답변 읽고 등록」를 누르세요.",
    capDelete: "제거",
    capSyncedTag: "동기화됨",
  },
} as const;

export type I18nKey = keyof (typeof DICT)["zh-CN"];

export function t(key: I18nKey, pref?: LanguageMode): string {
  const lang = resolveLang(pref);
  return DICT[lang][key] ?? DICT["en-US"][key] ?? DICT["zh-CN"][key];
}
