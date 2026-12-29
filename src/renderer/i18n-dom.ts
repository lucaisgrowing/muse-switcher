/**
 * Comprehensive non-Chinese UI localization pass for Muse Switcher.
 * English and Korean passes translate the desktop shell while leaving
 * user-authored names, emails, and chat contents untouched.
 */

import type { ResolvedLang } from "../shared/types";
import {
  EXACT_PHRASES_KO,
  REGEX_RULES_KO,
  localizeEmbeddedUnitsKo,
} from "./i18n-dom-ko";
import {
  EXACT_PHRASES_RU,
  REGEX_RULES_RU,
  localizeEmbeddedUnitsRu,
} from "./i18n-dom-ru";
import {
  EXACT_PHRASES_VI,
  REGEX_RULES_VI,
  localizeEmbeddedUnitsVi,
} from "./i18n-dom-vi";
import {
  EXACT_PHRASES_ID,
  REGEX_RULES_ID,
  localizeEmbeddedUnitsId,
} from "./i18n-dom-id";
import { applyTaiwanDomPass, translateZhToTw } from "./i18n-dom-zh-tw";

export const EXACT_PHRASES: Record<string, string> = {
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
  "会话 Cookie": "Session",
  "有效期未知": "Unknown",
  "Cookie 已过期": "Expired",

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
  "设为 0 表示仅手动刷新。": "Set to 0 for manual refresh only.",
  "Muse 站点选择器适配器覆盖（高级）": "Muse Site Selector Adapter Overrides (Advanced)",
  "当 muse.ai 前端 DOM 更新导致群聊无法定位输入框或回复区域时，可在此覆盖选择器配置（JSON 数组）。":
    "Override DOM selectors (JSON arrays) if muse.ai frontend updates break composer or reply detection in group chat.",
  "保存适配覆盖": "Save Overrides",
  "喜欢欢迎点个 Star 支持，有新需求或问题欢迎提交 Issue。":
    "Star on GitHub if you like Muse Switcher, or open an Issue for feedback & feature requests.",
  "开源仓库与反馈": "Open Source & Feedback",
  "数据目录：": "Data Dir:",
  "Skills 目录：": "Skills Dir:",
  "本地加密备份文件（.musebackup）": "Local Encrypted Backup (.musebackup)",
  "导入并增量合并": "Import & Merge",
  "WebDAV 端到端加密云同步": "WebDAV E2EE Cloud Sync",
  "加密上传": "Encrypt & Upload",
  "拉取合并": "Pull & Merge",
  "从旧版 Chrome 扩展迁移": "Migrate from Legacy Chrome Extension",
  "导入旧版扩展 JSON": "Import Legacy JSON",
  "登录或导入 Muse 账号": "Sign In or Import Muse Account",
  "迁移旧版扩展备份": "Migrate Legacy Backup",
  "反馈": "Feedback",
  "已保存": "Saved",
  "沉淀上下文": "Pin Context",
  "沉淀本轮": "Pin Round",
  "@Muse 自动选号": "@Muse Auto-Route",
  "发给 Muse": "Send to Muse",
  "挂到群聊": "Attach to Group",
  "技能": "Skills",
  "安装自定义插件": "Install Custom Plugin",
  "● 公网加密中继已连接": "● Public E2EE Relay Connected",
  "手机互联 · Muse Relay": "Mobile Relay · Muse Relay",
  "重新检查": "Recheck",
  "添加成员": "Add Member",
  "更新中": "Updating",
  "已删除常用指令": "Quick prompt deleted",
  "已打开 Meta 账户中心（将自动同步真实登录邮箱）": "Opened Meta Account Center (email will sync automatically)",
  "已重置配对密钥，旧设备需重新扫码配对": "Pairing secret reset — re-scan QR on previously paired devices",
  "已沉淀到共享上下文": "Pinned to shared context",
  "Webhook 结果已复制": "Webhook result copied",
  "Webhook 结果已填入 Muse 输入框": "Webhook result inserted into composer",
  "已更新站点适配规则": "Site adapter overrides updated",
  "已恢复默认 Muse 站点适配规则": "Restored default Muse site adapter rules",
  "已同步当前账号额度、头像与状态": "Synced current account quota, avatar & status",
  "正在逐个同步所有账号的额度、邮箱与状态…": "Syncing quota, email & status across all accounts…",
  "已复制当前 Muse 页面链接": "Copied current Muse page URL",
  "已删除账号及其隔离数据目录": "Deleted account and its isolated data directory",
  "准备中…": "Preparing…",
  "正在同步额度…": "Syncing quota…",
  "已登录 · 正在同步邮箱与额度…": "Signed in · Syncing email & quota…",
  "已登录（点邮箱图标识别）": "Signed in (click mail icon to detect email)",
  "状态异常": "Error",
  "同步额度中…": "Syncing quota…",
  "点击切换": "Click to switch",
  "Muse Bot 工作中": "Muse Bot working",
  "等待授权确认": "Awaiting approval",
  "在资源管理器中显示": "Reveal in Explorer",
  "在访达中显示": "Reveal in Finder",
  "排队中…": "Queued…",
  "发送中…": "Sending…",
  "生成中…": "Generating…",
  "失败": "Failed",
  "正在等待回复…": "Waiting for reply…",
  "无说明": "No description",
  "仅手动 (0)": "Manual only (0)",
  "正在连接公网中继…": "Connecting to public relay…",
  "未填写中继地址": "Relay URL not configured",
  "已开启 · 点击关闭": "Running · Click to stop",
  "立即开启": "Enable Now",
  "检测中…": "Testing…",
  "测试中继": "Test Relay",
  "未知错误": "Unknown error",
  "已取消": "Cancelled",
  "正在自动更新…": "Auto-updating…",
  "网络连接中断，下载未完成": "Network interrupted; download incomplete",
  "重试自动更新": "Retry Auto-Update",
  "立即自动更新并重启": "Update & Restart Now",
  "账号设置与 Cookie 导入": "Account Settings & Cookie Import",
  "新增 Muse 账号": "Add Muse Account",
  "保存修改": "Save Changes",
  "创建并打开": "Create & Open",
  "编辑指令名称": "Edit Prompt Name",
  "新增指令名称": "New Prompt Name",
  "添加指令": "Add Prompt",
  "编辑群聊": "Edit Group Chat",
  "新建群聊": "New Group Chat",
  "-p 或 exec {prompt}": "-p or exec {prompt}",
  "编辑 Skill": "Edit Skill",
  "新建自定义 Skill": "New Custom Skill",
  "注入失败": "Injection failed",
  "请先选中并打开一个 Muse 账号": "Select and open a Muse account first",
  "端口范围需在 1024 ~ 65535 之间": "Port must be between 1024 and 65535",
  "请先输入中继地址": "Enter a relay URL first",
  "填好 Cloudflare Worker 地址后再点测试，或点下方排障助手粘贴部署日志。":
    "Enter your Cloudflare Worker URL first, or paste deploy logs below to diagnose.",
  "检测执行失败": "Connectivity check failed",
  "已复制修复命令到剪贴板": "Copied fix command to clipboard",
  "已复制局域网配对链接": "Copied LAN pairing URL",
  "已复制公网加密配对链接": "Copied public E2EE pairing URL",
  "正在测速…": "Testing latency…",
  "已添加外部 Agent": "External agent added",
  "已保存群聊知识与技能": "Group knowledge & skills saved",
  "已保存 Skill": "Skill saved",
  "标准一键部署命令如下：": "Standard one-line deploy command:",
  "检测到终端报错": "Terminal error detected",
  "未识别到具体错误或中继域名": "No specific error or relay URL detected",
  "部署目录或命令不对（误触发了静态网站检测）": "Wrong directory or command (triggered static Pages detection)",
  "Cloudflare 免费版需使用 SQLite Durable Object 迁移": "Cloudflare Free plan requires SQLite Durable Object migration",
  "Cloudflare 账号尚未开通 workers.dev 子域名": "Cloudflare workers.dev subdomain not enabled yet",
  "尚未登录 Cloudflare 账号或登录已过期": "Not logged in to Cloudflare or session expired",
  "当前目录缺少中继配置文件（wrangler.toml）": "Missing relay config (wrangler.toml) in current directory",
  "终端网络无法连接 Cloudflare 接口": "Terminal cannot reach Cloudflare API",
  "日志显示已部署成功！正在自动为你实测连通性…": "Deploy succeeded! Running live connectivity test…",
  "已识别到中继地址，正在自动实测是否可用…": "Relay URL detected — running live connectivity test…",

  // Empty states, onboarding & shortcuts
  "二维码生成失败": "Failed to generate QR code",
  "正在同步额度与状态…": "Syncing quota & status…",
  "待确认": "Pending",
  "秒切": "Instant",
  "未读": "Unread",
  "有未读新回复": "Unread reply",
  "后台有未读新回复，点击查看": "Unread background reply — click to view",
  "暂无 Muse 账号。": "No Muse accounts yet.",
  "点击右上角「添加账号」开始使用。": 'Click "Add Account" in the top-right to get started.',
  "未找到匹配的账号。": "No matching accounts found.",
  "暂无群聊。": "No group chats yet.",
  "将多个 Muse 账号或外部 Agent 拉入同一群聊协作。":
    "Bring multiple Muse accounts and external agents into one collaborative group chat.",
  "群聊列表": "Group Chats",
  "可直接呼出 Skill 快捷补全。": "to trigger quick Skill autocomplete.",
  "在一个桌面里，": "In one desktop app,",
  "并行驾驭多个 Muse": "Command Multiple Muse Accounts",
  "告别浏览器反复扫码与 Cookie 串号。为每个 Meta Muse 账号分配独立 WebKit 容器、独立代理与额度探测，同时支持多号群聊与 SKILL.md 扩展。":
    "No more repeated logins or cookie mix-ups. Every Meta Muse account runs in its own isolated container with dedicated proxy, live quota tracking, multi-account group chat, and SKILL.md support.",
  "原生容器隔离": "Native Container Isolation",
  "每个账号独占独立 WKWebsiteDataStore、Cookie、代理与时区，无刷新秒切不串号。":
    "Dedicated storage, cookies, proxy, and timezone per account for instant switching.",
  "多号协同群聊": "Multi-Account Group Chat",
  "将多个 Muse 与外部 API/CLI 拉入同一群聊，支持并行讨论、评审流与按额度智能选号。":
    "Collaborate across Muse accounts and external API/CLI agents with parallel, review pipeline, and quota-aware routing.",
  "技能与插件工作流": "Skills & Plugins Workflow",
  "兼容标准 SKILL.md、页内 /slash 技能补全、工具权限自动审批与对话一键导出。":
    "SKILL.md library, in-page /slash completion, auto-approve permissions, and Markdown export.",
  "快捷键：": "Shortcuts:",
  "⌘1–9 切号": "⌘1–9 Switch",
  "⌘[ / ] 上下号": "⌘[ / ] Prev/Next",
  "⌘\\ 侧栏": "⌘\\ Sidebar",
  "⌘\\\\ 侧栏": "⌘\\ Sidebar",
  "Ctrl+1–9 切号": "Ctrl+1–9 Switch",
  "Ctrl+[ / ] 上下号": "Ctrl+[ / ] Prev/Next",
  "Ctrl+\\ 侧栏": "Ctrl+\\ Sidebar",
  "Ctrl+\\\\ 侧栏": "Ctrl+\\ Sidebar",

  // Group chat & skills & plugins
  "将多个独立隔离的 Muse 账号与 OpenAI 兼容 API / 本地 CLI Agent 拉入群聊，支持并行讨论、评审流水线、A2A 接力与按额度自动选号。":
    "Combine isolated Muse accounts with OpenAI-compatible API or local CLI agents for parallel discussions, review pipelines, A2A relay, and quota-aware routing.",
  "在下方输入问题，可点名特定成员、使用「@Muse 自动选号」按剩余额度智能路由，或直接发给全体成员。":
    "Ask below — mention specific members, use @Muse for quota-aware auto-routing, or send to everyone.",
  "协作模式": "Workflow",
  "并行": "Parallel",
  "评审流": "Review",
  "A2A接力": "A2A Relay",
  "接力上限": "Max Hops",
  "@全体成员": "@Everyone",
  "插件附带": "From Plugin",
  "内置预设：": "Built-in Presets:",
  "目录：": "Directory:",
  "没有匹配的技能。": "No matching skills.",
  "内置": "Built-in",
  "自定义": "Custom",

  // Sync & Backup
  "加密备份与云同步": "Encrypted Backup & Cloud Sync",
  "所有账号 Cookie、代理配置、群聊记录与 Skill/插件均采用本地 AES-256-GCM 端到端加密。":
    "All account cookies, proxies, group chats, skills, and plugins are encrypted locally with AES-256-GCM.",
  "口令仅在本地用于 PBKDF2-SHA256 密钥派生与加解密，绝不上传。导入采用增量合并，不会覆盖本地已有数据。":
    "Passphrase is used locally for PBKDF2-SHA256 key derivation and never uploaded. Imports merge incrementally.",
  "加密 / 解密口令（至少 4 位）": "Encryption / Decryption Passphrase (min 4 chars)",
  "兼容坚果云、Nextcloud、AList / OpenList、NAS 等标准 WebDAV 服务（公网强制 HTTPS，局域网支持 HTTP）。":
    "Compatible with Nextcloud, Jianguoyun, AList/OpenList, and NAS WebDAV (HTTPS required for public endpoints).",
  "WebDAV 目录地址": "WebDAV Directory URL",
  "用户名": "Username",
  "应用密码": "App Password",
  "同步文件名": "Sync Filename",
  "测试连接": "Test Connection",
  "选择旧版扩展导出的": "Select legacy extension export",
  "，一键迁移全部账号与登录态到独立桌面容器。": "to migrate all accounts and sessions in one click.",

  // Mobile Relay modal
  "未开启": "Off",
  "正在启动局域网服务…": "Starting LAN relay server…",
  "启用手机端远程连接": "Enable Mobile Remote Connection",
  "电脑保持开机时，手机浏览器扫码即可像 App 一样控制所有 Muse 账号与群聊":
    "Scan the QR code on your phone to control all desktop Muse accounts and group chats over E2EE.",
  "局域网 / Tailscale 直连": "LAN / Tailscale Direct",
  "公网加密中继 (4G/5G)": "Public E2EE Relay (4G/5G)",
  "手机相机扫码即用（可添加到主屏幕）": "Scan with phone camera (Add to Home Screen for PWA)",
  "复制配对链接": "Copy Pairing URL",
  "本机浏览器预览": "Preview in Browser",
  "点击上方「立即开启」后，将自动生成局域网 / Tailscale 扫码配对二维码。":
    'Enable the toggle above to generate a LAN / Tailscale pairing QR code.',
  "监听端口": "Listen Port",
  "应用端口": "Apply Port",
  "手机需与电脑在同一 Wi-Fi 或 Tailscale 虚拟局域网":
    "Phone and computer must be on the same Wi-Fi or Tailscale network",
  "Cloudflare Worker 中继地址（AES-256-GCM 端到端加密，服务器看不到明文）":
    "Cloudflare Worker Relay URL (AES-256-GCM E2EE; server never sees plaintext)",
  "保存并连接": "Save & Connect",
  "查看 1 分钟部署说明": "View 1-min Deploy Guide",
  "🔧 部署报错 / 不确定好没好？粘贴终端输出一键排障":
    "🔧 Deploy issue? Paste terminal output for instant diagnosis",
  "自动识别常见部署报错，或自动提取网址并实测连通性":
    "Automatically detects common deploy errors or extracts URL and tests connectivity",
  "立即诊断": "Diagnose",
  "原因：": "Cause:",
  "解决：": "Fix:",
  "复制命令": "Copy Command",
  "4G / 5G 外网端到端加密配对码": "4G / 5G Public E2EE Pairing QR",
  "加密密钥仅保存在二维码与本地设备中，中继服务器仅转发密文。":
    "Encryption keys stay only in the QR code and your devices; relay only forwards ciphertext.",
  "复制外网配对链接": "Copy Public Pairing URL",
  "填入你的 Cloudflare Worker 中继地址并开启服务后，这里会生成外网端到端加密配对二维码。":
    "Enter your Cloudflare Worker URL and enable relay to generate the public E2EE QR code.",
  "重置配对密钥": "Reset Pairing Secret",
  "完成": "Done",

  // Downloads & Update modals
  "当前没有下载记录": "No downloads yet",
  "下载管理 · 保存至「下载」文件夹": "Downloads · Saved to Downloads folder",
  "清空已完成": "Clear Finished",
  "打开下载文件夹": "Open Downloads Folder",
  "软件更新 · Muse Switcher": "Software Update · Muse Switcher",
  "⚠️ 自动更新失败（未重启）": "⚠️ Auto-update failed (not restarted)",
  "点击下方「重试自动更新」将自动启用兼容通道重试；若网络仍受限，可点「前往 GitHub」手动下载安装包覆盖安装。":
    'Click "Retry Update" below, or open GitHub Releases to download and install manually.',
  "前往 GitHub": "Open GitHub",
  "稍后再说": "Later",
  "知道了": "Got It",

  // Account, Quick Prompts, Group, Agent, Skill, Plugin modals
  "账号名称 / 备注名（留空则自动识别邮箱）": "Account Alias (leave blank to auto-detect email)",
  "登录关联邮箱（修改后自动锁定，不会被 Muse 内绑定的收发信邮箱覆盖）":
    "Login Email (locked once edited; won't be overwritten by in-app mail)",
  "备注说明（选填）": "Notes (optional)",
  "分组标签（选填，多个标签用逗号分隔）": "Tags (optional, comma-separated)",
  "独立代理（选填，支持 HTTP / SOCKS5，如 http://127.0.0.1:7890）":
    "Dedicated Proxy (optional, HTTP / SOCKS5, e.g. http://127.0.0.1:7890)",
  "自定义时区（选填，如 America/Los_Angeles、Asia/Shanghai）":
    "Custom Timezone (optional, e.g. America/Los_Angeles)",
  "导入 Cookie（可选，支持 JSON 数组 / Netscape cookies.txt / HTTP Cookie 请求头）":
    "Import Cookies (optional: JSON array / Netscape cookies.txt / HTTP Cookie header)",
  "提示：同时包含 .muse.ai 与 .meta.com Cookie 时，可自动识别真实邮箱。":
    "Tip: Include both .muse.ai and .meta.com cookies to auto-detect account email.",
  "管理常用 Prompt 快捷指令": "Manage Quick Prompts",
  "暂无常用指令，可在下方新增。": "No quick prompts yet. Add one below.",
  "指令内容（点击胶囊填入 Muse 输入框，Shift+点击直接发送）":
    "Prompt Content (click pill to insert, Shift+Click to send immediately)",
  "群聊名称": "Group Chat Name",
  "选择群成员（可多选 Muse 账号与外部 API/CLI Agent）":
    "Select Members (Muse accounts and external API/CLI agents)",
  "暂无可选账号或外部 Agent，请先添加。": "No accounts or external agents available yet.",
  "保存群聊": "Save Group Chat",
  "尚未添加外部 API 或 CLI Agent。": "No external API or CLI agents added yet.",
  "外部 API / 本地 CLI Agent 管理": "External API / Local CLI Agents",
  "快速填充：": "Quick Fill:",
  "Ollama 本地": "Ollama Local",
  "类型": "Type",
  "OpenAI 兼容 API": "OpenAI-Compatible API",
  "本地 CLI 工具": "Local CLI Tool",
  "成员名称": "Member Name",
  "CLI 命令": "CLI Command",
  "工作目录（选填）": "Working Directory (optional)",
  "共享背景上下文（自动同步给所有群成员）": "Shared Background Context (synced to all members)",
  "从全局 Skill 库一键引入：": "Attach from Global Skill Library:",
  "当前群聊暂未挂载技能，点击上方按钮从 Skill 库引入。":
    "No skills attached to this group yet. Pick one above.",
  "群聊知识库、技能与角色": "Group Knowledge, Skills & Roles",
  "共享上下文": "Shared Context",
  "成员角色": "Member Roles",
  "技能名称": "Skill Name",
  "Slash 触发词 (/slug)": "Slash Trigger (/slug)",
  "分类": "Category",
  "生效范围": "Scope",
  "全局（Muse 对话 + 群聊）": "Global (Muse + Group Chat)",
  "仅 Muse 对话": "Muse Chat Only",
  "仅群聊": "Group Chat Only",
  "简短描述": "Short Description",
  "保存 Skill": "Save Skill",
  "安装自定义 Muse 插件（JSON 清单）": "Install Custom Muse Plugin (JSON Manifest)",
  "支持声明": "Supports declaring",
  "与": "and",
  "填入示例插件": "Fill Example Plugin",
  "验证并安装": "Validate & Install",
  "点击冷却时间（毫秒）": "Click Cooldown (ms)",
  "额外拦截高危关键词（逗号分隔，命中则绝不自动点击）":
    "Extra Dangerous Keywords (comma-separated, never auto-clicked)",
  "后台巡检间隔（分钟，0 为仅手动）": "Background Check Interval (minutes, 0 = manual)",
  "注入到 Muse 页面的自定义 CSS": "Custom CSS Injected into Muse Pages",

  // Placeholders & Tooltips
  "输入群聊问题（⌘/Ctrl + Enter 发送，支持 @成员名 或 @Muse）…":
    "Ask the group (⌘/Ctrl + Enter to send, @member or @Muse)…",
  "搜索技能名 / slug / 分类…": "Search skills by name / slug / category…",
  "输入自定义口令…": "Enter custom passphrase…",
  "例如 https://dav.jianguoyun.com/dav/muse-switcher/":
    "e.g. https://dav.example.com/dav/muse-switcher/",
  "留空表示使用内置 Muse 适配规则…": "Leave blank to use built-in Muse selectors…",
  "例如：wss://muse-switcher-relay.your-name.workers.dev":
    "e.g. wss://muse-switcher-relay.your-name.workers.dev",
  "把终端的报错信息（如 ✘ [ERROR] ...）或部署后打印的网址整段粘贴到这里…":
    "Paste terminal error output or deployed Worker URL here…",
  "例如 Muse 主号 / work@gmail.com": "e.g. Primary Muse / work@gmail.com",
  "留空则重新从 Meta 账户中心自动识别": "Leave blank to auto-detect from Meta Account Center",
  "如：Plus 订阅 / 备用号": "e.g. Pro account / backup",
  "例如：主力, 调研, 免费备用": "e.g. primary, research, backup",
  "留空则跟随系统代理": "Leave blank to follow system proxy",
  "留空跟随系统时区": "Leave blank to follow system timezone",
  "粘贴 muse.ai（及可选 meta.com）Cookie，系统自动过滤其他域名…":
    "Paste muse.ai (and optional meta.com) cookies; other domains are filtered out…",
  "例如：翻译成英文 / 生成周报": "e.g. Translate to English / Weekly Summary",
  "输入完整提示词…": "Enter full prompt text…",
  "例如：架构评审组 / Muse 讨论群": "e.g. Architecture Review / Muse Squad",
  "如 DeepSeek / Claude-Code": "e.g. DeepSeek / Claude Code",
  "输入项目背景、目标约束或已沉淀的讨论结论…":
    "Enter project context, constraints, or pinned conclusions…",
  "例如：资深架构师 / 安全审计官 / 产品经理":
    "e.g. Principal Architect / Security Auditor / PM",
  "如：代码安全审查": "e.g. Code Security Review",
  "如：sec-review": "e.g. sec-review",
  "工程 / 调研 / 写作": "Engineering / Research / Writing",
  "一句话说明这个技能做什么": "One-line summary of what this skill does",
  "输入详细的提示词或工作流指令…": "Enter detailed prompt or workflow instructions…",
  "粘贴插件清单 JSON…": "Paste plugin manifest JSON…",
  "例如：drop table, 生产环境, 格式化": "e.g. drop table, production, format",
  "查看下载进度与文件": "View downloads & files",
  "查看最近下载的文件": "View recent downloads",
  "已后台预热，点击即可秒切": "Warm in background — click for instant switch",
  "已置顶": "Pinned",
  "账号设置 / 标签 / 代理 / Cookie": "Account settings / tags / proxy / cookies",
  "点击立即切换到该账号处理确认": "Click to open this account and review approval",
  "刷新所有账号额度": "Refresh all account quotas",
  "删除群聊": "Delete group chat",
  "填入当前 Muse 对话框": "Insert into active Muse composer",
  "导出 SKILL.md": "Export SKILL.md",
  "导出插件 JSON": "Export Plugin JSON",
  "卸载插件": "Uninstall Plugin",
  "立即作废旧二维码与已配对手机": "Immediately revoke old QR codes and paired phones",
  "移除": "Remove",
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
  [/^当前版本\s*v([\d.]+)$/, "Current v$1"],
  [/^最新\s*v([\d.]+)$/, "Latest v$1"],
  [/^安装包约\s*(.+)$/, "Installer ~$1"],
  [/^知识与技能\s*\((\d+)\)$/, "Knowledge & Skills ($1)"],
  [/^群聊技能\s*\((\d+)\)$/, "Group Skills ($1)"],
  [/^配置插件[：:]\s*(.+)$/, "Configure Plugin: $1"],
  [/^●\s*局域网服务运行中\s*\(端口\s*(\d+)\)$/, "● LAN Relay Running (Port $1)"],
  [/^(\d+)\s*个账号等待确认[：:]\s*(.+)$/, "$1 account(s) awaiting approval: $2"],
  [/^(\d+)\s*人$/, "$1 members"],
  [/^(\d+)\s*跳$/, "$1 hops"],
  [/^(\d+)\s*条消息\s*·\s*(.+)$/, "$1 messages · $2"],
  [/^(\d+)\s*个技能已启用$/, "$1 skills enabled"],
  [/^(\d+)\s*成员$/, "$1 members"],
  [/^(\d+)\s*群聊\s*·\s*(\d+)\s*外部成员$/, "$1 groups · $2 external"],
  [/^自动选号:\s*(.+)$/, "Auto-route: $1"],
  [/^当前已是最新版本\s*[（(]?\s*v?([\d.]+)\s*[）)]?$/, "You're up to date (v$1)"],
  [/^发现新版本\s*v?([\d.]+).*$/, "New version v$1 available"],
  [/^正在更新至\s*v?([\d.]+).*$/, "Updating to v$1, app will restart automatically…"],
  [/^已完成全部\s*(\d+)\s*个账号的额度与状态同步$/, "Synced quota & status for all $1 account(s)"],
  [/^已清空旧会话并为「(.+)」导入\s*(\d+)\s*条 Cookie$/, 'Cleared session and imported $2 cookies for "$1"'],
  [/^已删除账号「(.+)」$/, 'Deleted account "$1"'],
  [/^已清理「(.+)」会话数据，请重新登录$/, 'Cleared session for "$1" — please sign in again'],
  [/^已复制\s*(\d+)\s*条 Cookie[（(]([^）)]+)[）)]$/, "Copied $1 cookies ($2)"],
  [/^已切换至额度最充裕的「(.+)」$/, 'Switched to best-quota account "$1"'],
  [/^已切至「(.+)」并将最近对话上下文填入输入框.*$/, 'Switched to "$1" and inserted recent context into composer'],
  [/^已保存常用指令「(.+)」$/, 'Saved quick prompt "$1"'],
  [/^已导出\s*(\d+)\s*段对话至\s*(.+)$/, "Exported $1 messages to $2"],
  [/^已导入\s*(\d+)\s*个 SKILL\.md$/, "Imported $1 SKILL.md file(s)"],
  [/^已导出\s*(.+)$/, "Exported $1"],
  [/^已将「(.+)」挂载到群聊「(.+)」$/, 'Attached "$1" to group "$2"'],
  [/^已保存插件「(.+)」配置$/, 'Saved plugin "$1" configuration'],
  [/^已安装插件「(.+)」$/, 'Installed plugin "$1"'],
  [/^已导出插件「(.+)」$/, 'Exported plugin "$1"'],
  [/^已卸载插件「(.+)」$/, 'Uninstalled plugin "$1"'],
  [/^Webhook「(.+)」执行成功$/, 'Webhook "$1" succeeded'],
  [/^已加密导出\s*(\d+)\s*个账号$/, "Encrypted & exported $1 account(s)"],
  [/^增量导入完成[：:]新增\s*(\d+)\s*个账号、(\d+)\s*个技能$/, "Import complete: +$1 account(s), +$2 skill(s)"],
  [/^已从旧版 Chrome 扩展迁移\s*(\d+)\s*个 Muse 账号$/, "Migrated $1 Muse account(s) from legacy Chrome extension"],
  [/^已加密上传\s*(\d+)\s*个账号至 WebDAV$/, "Encrypted & uploaded $1 account(s) to WebDAV"],
  [/^WebDAV 拉取合并完成[：:]新增\s*(\d+)\s*账号$/, "WebDAV pull complete: +$1 account(s)"],
  [/^正在检查更新.*$/, "Checking for updates…"],
  [/^检查更新失败[：:]\s*(.+)$/, "Update check failed: $1"],
  [/^新版本\s*v([\d.]+)$/, "New v$1"],
  [/^更新中\s*(\d+)%$/, "Updating $1%"],
  [/^剩余\s*(\d+)\s*天$/, "$1d left"],
  [/^剩余\s*(\d+)\s*小时$/, "$1h left"],
  [/^(\d+)\s*天$/, "$1d"],
  [/^(\d+)\s*小时$/, "$1h"],
  [/^免费版\s*[·•]?\s*(\d+)%$/, "Free $1%"],
  [/^专业版\s*[·•]?\s*(\d+)%$/, "Pro $1%"],
  [/^基础版\s*[·•]?\s*(\d+)%$/, "Basic $1%"],
  [/^团队版\s*[·•]?\s*(\d+)%$/, "Team $1%"],
  [/^额外\s*(\d+)%$/, "Extra $1%"],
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

const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function localizeEmbeddedUnits(text: string): string {
  if (!/[\u4e00-\u9fff]/.test(text)) return text;
  let out = text;
  // Dates like "12月16日" -> "Dec 16"
  out = out.replace(/(\d{1,2})\s*月\s*(\d{1,2})\s*日/g, (_m, mo, day) => {
    const idx = Number(mo) - 1;
    const mon = idx >= 0 && idx < 12 ? EN_MONTHS[idx] : `${mo}/`;
    return mon.endsWith("/") ? `${mon}${day}` : `${mon} ${day}`;
  });
  // Token counts like "265 亿个词元" -> "26.5B tokens", "120 万个词元" -> "1.2M tokens", "500 个词元" -> "500 tokens"
  out = out.replace(/([\d.]+)\s*亿\s*个?\s*词元/g, (_m, num) => {
    const b = Number(num) / 10;
    const fmt = Number.isFinite(b) ? (Number.isInteger(b) ? String(b) : b.toFixed(1).replace(/\.0$/, "")) : num;
    return `${fmt}B tokens`;
  });
  out = out.replace(/([\d.]+)\s*万\s*个?\s*词元/g, (_m, num) => {
    const n = Number(num);
    if (!Number.isFinite(n)) return `${num}0K tokens`;
    if (n >= 100) return `${(n / 100).toFixed(1).replace(/\.0$/, "")}M tokens`;
    return `${(n * 10).toFixed(0)}K tokens`;
  });
  out = out.replace(/([\d.,]+)\s*个?\s*词元/g, "$1 tokens");
  out = out.replace(/明天/g, "Tomorrow").replace(/今天/g, "Today");
  return out;
}

function translateZhWithTables(
  raw: string,
  exactTable: Record<string, string>,
  regexRules: Array<[RegExp, string, boolean?]>,
  localizeUnits: (text: string) => string,
  localizeRegexCaptures = true
): string {
  if (!raw || !/[\u4e00-\u9fff]/.test(raw)) return raw;
  const trimmed = raw.trim();
  if (!trimmed) return raw;

  const normalized = trimmed.includes("\r") ? trimmed.replace(/\r\n?/g, "\n") : trimmed;
  const exact = exactTable[trimmed] ?? exactTable[normalized];
  if (exact) {
    return raw.replace(trimmed, () => exact);
  }
  for (const [pattern, replacement, translateUnits = localizeRegexCaptures] of regexRules) {
    if (pattern.test(normalized)) {
      const translated = normalized.replace(pattern, replacement);
      const replaced = translateUnits ? localizeUnits(translated) : translated;
      return raw.replace(trimmed, () => replaced);
    }
  }
  const unitPass = localizeUnits(trimmed);
  if (unitPass !== trimmed) {
    return raw.replace(trimmed, () => unitPass);
  }
  return raw;
}

export function translateZhToEn(raw: string): string {
  return translateZhWithTables(raw, EXACT_PHRASES, REGEX_RULES, localizeEmbeddedUnits);
}

export function translateZhToKo(raw: string): string {
  // Preserve interpolated account names, paths and other user data unless the rule
  // explicitly captures a date or quota duration that should be localized.
  return translateZhWithTables(raw, EXACT_PHRASES_KO, REGEX_RULES_KO, localizeEmbeddedUnitsKo, false);
}

export function translateZhToRu(raw: string): string {
  // Preserve interpolated account names, paths and other user data unless the rule
  // explicitly captures a date or quota duration that should be localized.
  return translateZhWithTables(raw, EXACT_PHRASES_RU, REGEX_RULES_RU, localizeEmbeddedUnitsRu, false);
}

export function translateZhToVi(raw: string): string {
  return translateZhWithTables(raw, EXACT_PHRASES_VI, REGEX_RULES_VI, localizeEmbeddedUnitsVi, false);
}

export function translateZhToId(raw: string): string {
  return translateZhWithTables(raw, EXACT_PHRASES_ID, REGEX_RULES_ID, localizeEmbeddedUnitsId, false);
}

export { translateZhToTw };

export function translateZhForLang(raw: string, lang: ResolvedLang): string {
  if (lang === "zh-TW") return translateZhToTw(raw);
  if (lang === "en-US") return translateZhToEn(raw);
  if (lang === "ko-KR") return translateZhToKo(raw);
  if (lang === "ru-RU") return translateZhToRu(raw);
  if (lang === "vi-VN") return translateZhToVi(raw);
  if (lang === "id-ID") return translateZhToId(raw);
  return raw;
}

const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE"]);

export function pickLocalizedReleaseNotes(raw: string, lang: ResolvedLang): string {
  const text = (raw || "").trim();
  if (!text) return "";
  const enMatch = text.match(/(?:^|\n)#{1,3}\s*English\s*\n([\s\S]*?)(?=\n#{1,3}\s|$)/i);
  const zhMatch = text.match(/(?:^|\n)#{1,3}\s*中文\s*\n([\s\S]*?)(?=\n#{1,3}\s|$)/);
  const koMatch = text.match(/(?:^|\n)#{1,3}\s*(?:한국어|Korean)\s*\n([\s\S]*?)(?=\n#{1,3}\s|$)/i);
  const ruMatch = text.match(/(?:^|\n)#{1,3}\s*(?:Русский|Russian)\s*\n([\s\S]*?)(?=\n#{1,3}\s|$)/i);
  const viMatch = text.match(/(?:^|\n)#{1,3}\s*(?:Tiếng Việt|Vietnamese)\s*\n([\s\S]*?)(?=\n#{1,3}\s|$)/i);
  const idMatch = text.match(/(?:^|\n)#{1,3}\s*(?:Bahasa Indonesia|Indonesian)\s*\n([\s\S]*?)(?=\n#{1,3}\s|$)/i);
  const twMatch = text.match(/(?:^|\n)#{1,3}\s*(?:繁體中文|正體中文|Traditional Chinese)[^\n]*\n([\s\S]*?)(?=\n#{1,3}\s|$)/i);
  if (lang === "zh-TW") {
    // A dedicated Traditional section wins; otherwise convert the Chinese section (or the whole text).
    if (twMatch?.[1]?.trim()) return twMatch[1].trim();
    return translateZhToTw(zhMatch?.[1]?.trim() || text);
  }
  if (lang === "en-US" && enMatch?.[1]?.trim()) return enMatch[1].trim();
  if (lang === "ko-KR" && koMatch?.[1]?.trim()) return koMatch[1].trim();
  if (lang === "ko-KR" && enMatch?.[1]?.trim()) return enMatch[1].trim();
  if (lang === "ru-RU" && ruMatch?.[1]?.trim()) return ruMatch[1].trim();
  if (lang === "ru-RU" && enMatch?.[1]?.trim()) return enMatch[1].trim();
  if (lang === "vi-VN" && viMatch?.[1]?.trim()) return viMatch[1].trim();
  if (lang === "vi-VN" && enMatch?.[1]?.trim()) return enMatch[1].trim();
  if (lang === "id-ID" && idMatch?.[1]?.trim()) return idMatch[1].trim();
  if (lang === "id-ID" && enMatch?.[1]?.trim()) return enMatch[1].trim();
  if (lang === "zh-CN" && zhMatch?.[1]?.trim()) return zhMatch[1].trim();
  return text;
}

export function applyLocaleDomPass(root: HTMLElement, lang: ResolvedLang): void {
  if (lang === "zh-CN") return;
  if (lang === "zh-TW") {
    applyTaiwanDomPass(root);
    return;
  }
  const translate =
    lang === "ko-KR"
      ? translateZhToKo
      : lang === "ru-RU"
        ? translateZhToRu
        : lang === "vi-VN"
          ? translateZhToVi
          : lang === "id-ID"
            ? translateZhToId
            : translateZhToEn;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null = walker.nextNode();
  while (node) {
    const parent = node.parentElement;
    if (parent && !SKIP_TAGS.has(parent.tagName) && !parent.closest('[data-no-i18n="1"]')) {
      const val = node.nodeValue;
      if (val && /[\u4e00-\u9fff]/.test(val)) {
        const next = translate(val);
        if (next !== val) node.nodeValue = next;
      }
    }
    node = walker.nextNode();
  }

  root.querySelectorAll<HTMLElement>("[placeholder], [title], [aria-label]").forEach((el) => {
    if (el.closest('[data-no-i18n="1"]')) return;
    for (const attr of ["placeholder", "title", "aria-label"]) {
      const value = el.getAttribute(attr);
      if (!value || !/[\u4e00-\u9fff]/.test(value)) continue;
      const next = translate(value);
      if (next !== value) el.setAttribute(attr, next);
    }
  });
}

/** @deprecated Use applyLocaleDomPass(root, "en-US") */
export function applyEnglishDomPass(root: HTMLElement): void {
  applyLocaleDomPass(root, "en-US");
}
