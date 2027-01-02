import qrcode from "qrcode-generator";
import {
  COMMON_TIMEZONE_PRESETS,
  LOCAL_PROXY_PRESETS,
  normalizeProxyInput,
} from "../shared/account-network";
import {
  GROUP_SCENARIO_TEMPLATES,
  applyGroupTemplateToMembers,
  type GroupScenarioTemplate,
} from "../shared/group-templates";
import {
  buildCompactHistorySummary,
  exportGroupChatToMarkdown,
  extractPromptsFromGroupReply,
  filterGroupMessagesByQuery,
  filterValidMembers,
  groupMessagesIntoTurns,
  isSharePreviewCommitValid,
  mergeCompressedAttachment,
  pickRerouteMuseAccount,
  promoteOrderedMember,
  toggleOrderedMember,
} from "../shared/group-ui-helpers";
import { formatRemainingExpiry } from "../shared/quota";
import {
  buildQuotaHoverTooltip,
  buildRedactedDiagnostics,
  inferAccountLoginStage,
  formatProxyCheckBadge,
  type DiagnosticsErrorEntry,
  type ProxyCheckCacheEntry,
} from "../shared/diagnostics";
import {
  DEFAULT_QUICK_SEND_HOTKEY,
  formatHotkeyDisplay,
  hotkeyFromKeyboardEvent,
  matchesGlobalHotkeyEvent,
} from "../shared/hotkeys";
import {
  buildLocalBridgeSystemPrompt,
  formatLocalToolResultMessage,
  isReadOnlyLocalTool,
  parseLatestLocalToolCall,
  type LocalBridgeToolCall,
} from "../shared/local-bridge";
import {
  deriveSpaceTitle,
  normalizeMuseSpaceUrl,
  removeSharedSpaceBookmark,
  upsertSharedSpaceBookmark,
  type GroupBoundSpace,
  type SharedSpaceBookmark,
} from "../shared/shared-spaces";
import {
  buildClaudeCodeMcpCommand,
  buildCodexMcpToml,
  buildCursorMcpJson,
  DEFAULT_MCP_GATEWAY_PORT,
  deleteMuseLinkBinding,
  loadMuseLinkBindings,
  maskMcpGatewayToken,
  MUSELINK_REPO_URL,
  saveMuseLinkBinding,
  type McpGatewayStatus,
  type MuseLinkDetectResult,
} from "../shared/mcp-gateway";
import {
  collectPipelineGalleryItems,
  computeNextAdaptiveCooldown,
  computeStaggerDelayMs,
  createPipelineTasks,
  DEFAULT_VIDEO_COOLDOWN_MS,
  detectQuotaLimitText,
  filterAccountsForSidebar,
  formatVideoCooldownRemaining,
  isGenericNewThreadUrl,
  isVideoCooldownActive,
  MIN_AVAILABLE_QUOTA_PCT,
  normalizeLatestAssistantMedia,
  normalizeSessionThreadUrl,
  parseBatchPrompts,
  pruneExpiredVideoCooldowns,
  selectNextPipelineAccount,
  shouldAcceptGallerySnapshot,
  type PipelineDispatchStrategy,
  type PipelineGalleryEntry,
  type PipelineSplitMode,
  type PipelineTask,
  type VideoCooldownMap,
} from "../shared/pipeline";
import {
  createDefaultRelayVaultConfig,
  getAccountRemainingPercent,
} from "../shared/relay-vault";
import { renderReleaseNotesMarkdown } from "../shared/markdown";
import {
  SAFE_LOW_FREQ_PRESET_PATCH,
  detectAccountRestrictionText,
  getFreshVerifiedExitInfo,
  isSafeLowFreqPresetActive,
  runAccountHygieneAudit,
  type RestrictedAccountMap,
} from "../shared/safety-hygiene";
import { BUILTIN_SKILL_PRESETS, SAMPLE_CUSTOM_PLUGIN_MANIFEST } from "../shared/skills-plugins";
import {
  getLatestWhatsNew,
  getWhatsNewForVersion,
  normalizeVersionTag,
  shouldAutoShowWhatsNew,
  type WhatsNewActionKind,
} from "../shared/whats-new";
import {
  aggregateUsageLedger,
  formatCompactTokens,
  usageSummaryToCsv,
  type UsageRange,
} from "../shared/usage";
import type {
  AccountBotState,
  AppSection,
  DownloadItemRecord,
  ExternalAgentKind,
  GroupChatAttachment,
  GroupChatMessage,
  GroupChatRecord,
  GroupQuoteRef,
  GroupSharedSkill,
  GroupWorkflowMode,
  LanguageMode,
  ProxyConflictAlertMode,
  ManagerSnapshot,
  MemberKey,
  MemberKind,
  MuseAccountRecord,
  MuseCodeAuthMode,
  MuseCodePresetKind,
  MuseCodeProviderRecord,
  MuseCodeTestResult,
  RelayVaultConfig,
  ResolvedLang,
  RelayVaultPeerRule,
  RelayVaultStorageMode,
  ScheduledTaskItem,
  SharedCapabilityItem,
  SkillScope,
} from "../shared/types";
import type { MuseDesktopApi } from "./bridge";
import { createNativeMuseApi } from "./bridge";
import {
  buildAuditCapabilitiesPrompt,
  buildBatchImportCapabilitiesPrompt,
  parseCapabilitiesReply,
  wrapGroupMemoryIsolationPrompt,
} from "./capability-sync";
import { renderGroupRichMarkdown } from "./group-markdown";
import {
  MAX_SHARE_MESSAGES_ALL,
  renderGroupShareCard,
  type ShareCardRenderResult,
} from "./group-share-card";
import { loadLanguagePref, resolveLang, saveLanguagePref, t } from "./i18n";
import { applyLocaleDomPass, pickLocalizedReleaseNotes, translateZhForLang, translateZhToId, translateZhToKo, translateZhToRu, translateZhToTw, translateZhToVi } from "./i18n-dom";
import { setTaiwanLiveConversion } from "./i18n-dom-zh-tw";
import { translateZhPromptToTw } from "../shared/zh-tw";
import { BRAND_LOGO_SVG, ICO } from "./icons";

const api: MuseDesktopApi = createNativeMuseApi();
let snapshot: ManagerSnapshot | null = null;
let localToast: { text: string; isError: boolean } | null = null;
let dismissedSnapshotNotice: string | null = null;
let lastSeenSnapshotNotice: string | null = null;
let snapshotNoticeTimer: number | null = null;
let toastTimer: number | null = null;

// Local UI state
const SIDEBAR_RAIL_MODE_KEY = "muse_sidebar_rail_mode";
function loadSidebarRailMode(): boolean {
  try {
    const v = localStorage.getItem(SIDEBAR_RAIL_MODE_KEY);
    if (v === "0" || v === "pinned") return false;
    if (v === "1" || v === "rail") return true;
    return true;
  } catch {
    return true;
  }
}
function saveSidebarRailMode(enabled: boolean): void {
  try {
    localStorage.setItem(SIDEBAR_RAIL_MODE_KEY, enabled ? "rail" : "pinned");
  } catch {}
}

let sidebarCollapsed = false;
let sidebarRailMode = loadSidebarRailMode();
const HIDE_SUBBAR_KEY = "muse-switcher-hide-subbar";
const HIDE_PROMPT_BAR_KEY = "muse-switcher-hide-prompt-bar";
let hideAccountSubbar = (() => {
  try { return localStorage.getItem(HIDE_SUBBAR_KEY) === "1"; } catch { return false; }
})();
let hidePromptBar = (() => {
  try { return localStorage.getItem(HIDE_PROMPT_BAR_KEY) === "1"; } catch { return false; }
})();
function saveAccountBarVisibility(): void {
  try {
    localStorage.setItem(HIDE_SUBBAR_KEY, hideAccountSubbar ? "1" : "0");
    localStorage.setItem(HIDE_PROMPT_BAR_KEY, hidePromptBar ? "1" : "0");
  } catch {}
}
let railHoverExpanded = false;
let railEnterTimer: number | null = null;
let railLeaveTimer: number | null = null;
let accountSearch = "";
let selectedAccountTag = "";
let skillsTab: "skills" | "plugins" | "sync_hub" = "skills";
let syncSubTab: "backup" | "relay_vault" = "backup";
let relayVaultSoulAccountId = "";
let relayVaultDraft: RelayVaultConfig | null = null;
let relayVaultDraftDirty = false;
let relayVaultPeerReaderId = "";
let relayVaultPeerSourceId = "";
let relayVaultManualSourceId = "";
let skillSearch = "";
let languagePref: LanguageMode = loadLanguagePref();
const IS_MAC = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || "");
const CAP_STORAGE_KEY = "muse_shared_capabilities_v1";
let sharedCapabilities: SharedCapabilityItem[] = (() => {
  try {
    const raw = localStorage.getItem(CAP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
})();
let capSourceAccountId = "";
let capTargetAccountId = "";
let capPasteOpen = false;
let capPasteText = "";
let miniMode = false;
let splitSecondaryAccountId: string | null = null;
let splitRatio = 0.5;
let preSplitSidebarCollapsed: boolean | null = null;
let splitDualSend = false;

function isSplitViewActive(): boolean {
  if (miniMode || !snapshot || !splitSecondaryAccountId) return false;
  if (splitSecondaryAccountId === snapshot.activeAccountId) return false;
  return snapshot.accounts.some((a) => a.id === splitSecondaryAccountId);
}

async function openSplitView(preferredSecondaryId?: string): Promise<void> {
  if (!snapshot) return;
  if (miniMode) {
    showToast(bi("请先退出迷你模式再开启分屏", "Exit Mini Mode to use Split View"), false);
    return;
  }
  const activeId = snapshot.activeAccountId;
  const candidates = snapshot.accounts.filter((a) => a.id !== activeId);
  if (candidates.length === 0) {
    showToast(bi("至少需要 2 个账号才能开启分屏对照", "Add at least 2 accounts to use Split View"), false);
    return;
  }
  const targetId =
    preferredSecondaryId && candidates.some((a) => a.id === preferredSecondaryId)
      ? preferredSecondaryId
      : candidates.find((a) => snapshot!.warmAccountIds.includes(a.id))?.id || candidates[0].id;

  const wasActive = isSplitViewActive();
  splitSecondaryAccountId = targetId;
  if (!wasActive) {
    preSplitSidebarCollapsed = sidebarCollapsed;
    if (!sidebarCollapsed) {
      sidebarCollapsed = true;
      await api.setSidebarCollapsed(true);
    }
  }
  if (snapshot.activeSection !== "accounts") {
    await api.setSection("accounts");
  }
  const res = await api.setSplitView(targetId, splitRatio);
  splitSecondaryAccountId = res.secondaryAccountId || targetId;
  unreadAccountIds.delete(splitSecondaryAccountId);
  if (typeof res.ratio === "number" && res.ratio > 0) splitRatio = res.ratio;
  render();
}

async function closeSplitView(): Promise<void> {
  if (!splitSecondaryAccountId) return;
  splitSecondaryAccountId = null;
  splitDualSend = false;
  await api.setSplitView(null);
  if (preSplitSidebarCollapsed !== null) {
    const restore = preSplitSidebarCollapsed;
    preSplitSidebarCollapsed = null;
    if (sidebarCollapsed !== restore) {
      sidebarCollapsed = restore;
      await api.setSidebarCollapsed(restore);
    }
  }
  render();
}

async function swapSplitAccounts(): Promise<void> {
  if (!snapshot || !isSplitViewActive() || !splitSecondaryAccountId || !snapshot.activeAccountId) return;
  const prevActive = snapshot.activeAccountId;
  const nextActive = splitSecondaryAccountId;
  splitSecondaryAccountId = prevActive;
  await api.selectAccount(nextActive);
  await api.setSplitView(prevActive, splitRatio);
  render();
}
let groupIsolateMemory = (() => {
  try { return localStorage.getItem("muse_group_isolate_mem_v1") === "1"; } catch { return false; }
})();
let dynamicAvatarAccent = (() => {
  try { return localStorage.getItem("muse_dynamic_accent_v1") === "1"; } catch { return false; }
})();
let privacyPin = (() => {
  try { return localStorage.getItem("muse_privacy_pin_v1") || ""; } catch { return ""; }
})();
let appLocked = Boolean(privacyPin);
let lockError = "";
let lastAccentAvatarKey = "";
let lastRenderedShellHtml = "";
let lastRenderedShellLang = "";
let lastRenderedGroupFeedHtml = "";
let lastRenderedGroupShellNoFeed = "";
let isImeComposing = false;
let pendingRenderAfterIme = false;

function applyDynamicAvatarAccent(): void {
  const root = document.documentElement;
  if (!dynamicAvatarAccent || !snapshot) {
    if (lastAccentAvatarKey) {
      root.style.removeProperty("--primary");
      root.style.removeProperty("--primary-soft");
      lastAccentAvatarKey = "";
    }
    return;
  }
  const acc = snapshot.accounts.find((a) => a.id === snapshot?.activeAccountId);
  const src = acc?.avatarUrl || "";
  if (!src) {
    root.style.removeProperty("--primary");
    root.style.removeProperty("--primary-soft");
    lastAccentAvatarKey = "";
    return;
  }
  if (src === lastAccentAvatarKey) return;
  lastAccentAvatarKey = src;
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    try {
      const c = document.createElement("canvas");
      c.width = 16;
      c.height = 16;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, 16, 16);
      const data = ctx.getImageData(0, 0, 16, 16).data;
      let rSum = 0, gSum = 0, bSum = 0, count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 128) continue;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        if (max - min < 22 || max < 40 || min > 225) continue;
        rSum += r; gSum += g; bSum += b; count += 1;
      }
      if (count < 4) return;
      const r = Math.max(24, Math.min(205, Math.round(rSum / count)));
      const g = Math.max(24, Math.min(185, Math.round(gSum / count)));
      const b = Math.max(24, Math.min(215, Math.round(bSum / count)));
      root.style.setProperty("--primary", `rgb(${r}, ${g}, ${b})`);
      root.style.setProperty("--primary-soft", `rgba(${r}, ${g}, ${b}, 0.12)`);
    } catch {
      // ignore cross-origin canvas taint
    }
  };
  img.src = src;
}

function bi(zh: string, en: string): string {
  const lang = resolveLang(languagePref);
  if (lang === "en-US") return en;
  if (lang === "zh-TW") return translateZhToTw(zh);
  if (lang === "ko-KR") {
    const ko = translateZhToKo(zh);
    return ko === zh && /[\u4e00-\u9fff]/.test(zh) ? en : ko;
  }
  if (lang === "ru-RU") {
    const ru = translateZhToRu(zh);
    return ru === zh && /[\u4e00-\u9fff]/.test(zh) ? en : ru;
  }
  if (lang === "vi-VN") {
    const vi = translateZhToVi(zh);
    return vi === zh && /[\u4e00-\u9fff]/.test(zh) ? en : vi;
  }
  if (lang === "id-ID") {
    const id = translateZhToId(zh);
    return id === zh && /[\u4e00-\u9fff]/.test(zh) ? en : id;
  }
  return zh;
}

/** Localize shipped templates and presets, falling back to English for untranslated fields. */
function pickLocaleField(zh: string, en: string): string {
  const lang = resolvedUiLang();
  if (lang === "zh-CN") return zh;
  if (lang === "zh-TW") return translateZhToTw(zh);
  if (lang === "ko-KR") {
    const ko = translateZhToKo(zh);
    if (ko !== zh && !/[\u4e00-\u9fff]/.test(ko)) return ko;
  }
  if (lang === "ru-RU") {
    const ru = translateZhToRu(zh);
    if (ru !== zh && !/[\u4e00-\u9fff]/.test(ru)) return ru;
  }
  if (lang === "vi-VN") {
    const vi = translateZhToVi(zh);
    if (vi !== zh && !/[\u4e00-\u9fff]/.test(vi)) return vi;
  }
  if (lang === "id-ID") {
    const id = translateZhToId(zh);
    if (id !== zh && !/[\u4e00-\u9fff]/.test(id)) return id;
  }
  return en;
}

function resolvedUiLang() {
  return resolveLang(languagePref);
}

/** Simplified or Traditional Chinese UI (zh-TW reuses the Chinese content, converted for display). */
function isChineseUi(): boolean {
  const lang = resolvedUiLang();
  return lang === "zh-CN" || lang === "zh-TW";
}

const BUILTIN_DEFAULT_SKILL_IDS = new Set([
  "skill-research-brief",
  "skill-code-reviewer",
  "skill-concise-cn",
]);

const BUILTIN_DEFAULT_QUICK_PROMPT_IDS = new Set([
  "qp-summary",
  "qp-verify",
  "qp-table",
  "qp-continue",
]);

function localizeBuiltinSkillContentForRu(sk: { id: string; content: string }): string {
  const lang = resolvedUiLang();
  if (!BUILTIN_DEFAULT_SKILL_IDS.has(sk.id)) return sk.content;
  if (lang === "ru-RU") return translateZhToRu(sk.content);
  if (lang === "vi-VN") return translateZhToVi(sk.content);
  if (lang === "id-ID") return translateZhToId(sk.content);
  if (lang === "zh-TW") return translateZhPromptToTw(sk.content);
  return sk.content;
}

function localizeBuiltinSkillNameForRu(sk: { id: string; name: string }): string {
  const lang = resolvedUiLang();
  if (!BUILTIN_DEFAULT_SKILL_IDS.has(sk.id)) return sk.name;
  if (lang === "ru-RU") return translateZhToRu(sk.name);
  if (lang === "vi-VN") return translateZhToVi(sk.name);
  if (lang === "id-ID") return translateZhToId(sk.name);
  if (lang === "zh-TW") return translateZhToTw(sk.name);
  return sk.name;
}

function localizeBuiltinQuickPromptContentForRu(qp: { id: string; content: string }): string {
  const lang = resolvedUiLang();
  if (!BUILTIN_DEFAULT_QUICK_PROMPT_IDS.has(qp.id)) return qp.content;
  if (lang === "ru-RU") return translateZhToRu(qp.content);
  if (lang === "vi-VN") return translateZhToVi(qp.content);
  if (lang === "id-ID") return translateZhToId(qp.content);
  if (lang === "zh-TW") return translateZhPromptToTw(qp.content);
  return qp.content;
}

function localizeBuiltinQuickPromptLabelForRu(qp: { id: string; label: string }): string {
  const lang = resolvedUiLang();
  if (!BUILTIN_DEFAULT_QUICK_PROMPT_IDS.has(qp.id)) return qp.label;
  if (lang === "ru-RU") return translateZhToRu(qp.label);
  if (lang === "vi-VN") return translateZhToVi(qp.label);
  if (lang === "id-ID") return translateZhToId(qp.label);
  if (lang === "zh-TW") return translateZhToTw(qp.label);
  return qp.label;
}

function cycleLanguageMode(): LanguageMode {
  const cur = resolvedUiLang();
  if (cur === "zh-CN") return "en-US";
  if (cur === "en-US") return "ko-KR";
  if (cur === "ko-KR") return "ru-RU";
  if (cur === "ru-RU") return "vi-VN";
  if (cur === "vi-VN") return "id-ID";
  if (cur === "id-ID") return "zh-TW";
  return "zh-CN";
}

function langToggleButtonLabel(): string {
  const cur = resolvedUiLang();
  if (cur === "zh-CN") return "EN";
  if (cur === "en-US") return "한";
  if (cur === "ko-KR") return "RU";
  if (cur === "ru-RU") return "VI";
  if (cur === "vi-VN") return "ID";
  if (cur === "id-ID") return "繁";
  if (cur === "zh-TW") return "简";
  return "中";
}

function langToggleButtonTitle(): string {
  const cur = resolvedUiLang();
  if (cur === "zh-CN") return "Switch to English";
  if (cur === "en-US") return "한국어로 전환";
  if (cur === "ko-KR") return "Переключить на русский";
  if (cur === "ru-RU") return "Chuyển sang Tiếng Việt";
  if (cur === "vi-VN") return "Ganti ke Bahasa Indonesia";
  if (cur === "id-ID") return "切換為繁體中文（台灣）";
  return "切换为简体中文";
}

function saveSharedCapabilities(): void {
  try {
    localStorage.setItem(CAP_STORAGE_KEY, JSON.stringify(sharedCapabilities));
  } catch {
    // ignore
  }
}

function mergeSharedCapabilities(incoming: SharedCapabilityItem[]): number {
  let addedOrUpdated = 0;
  for (const item of incoming) {
    const idx = sharedCapabilities.findIndex(
      (x) => x.kind === item.kind && x.name.toLowerCase() === item.name.toLowerCase()
    );
    if (idx >= 0) {
      const prev = sharedCapabilities[idx];
      const mergedSynced = Array.from(new Set([...prev.syncedAccountIds, ...item.syncedAccountIds]));
      sharedCapabilities[idx] = { ...prev, ...item, id: prev.id, syncedAccountIds: mergedSynced };
    } else {
      sharedCapabilities.unshift(item);
    }
    addedOrUpdated += 1;
  }
  saveSharedCapabilities();
  return addedOrUpdated;
}
let selectedGroupTargets: MemberKey[] = [];
let selectedAutoChannels: MemberKind[] = [];
const groupDraftByGroup = new Map<string, string>();
const groupDraftVersionByGroup = new Map<string, number>();
const groupSendInFlightByGroup = new Set<string>();
const groupAttachmentsByGroup = new Map<string, GroupChatAttachment[]>();
const groupAttachmentEpochByGroup = new Map<string, number>();
const groupCompressingCountByGroup = new Map<string, number>();
const groupQuoteByGroup = new Map<string, GroupQuoteRef>();
const groupRoundsByGroup = new Map<string, number>();
let groupCompareView = (() => {
  try { return localStorage.getItem("muse_group_compare_view") === "1"; } catch { return false; }
})();
let groupSearchQuery = "";
let groupSearchComposing = false;
const adoptedGroupMsgIds = new Set<string>();
const pendingGroupMsgActions = new Set<string>();
const compactingGroupIds = new Set<string>();

function getGroupAttachments(groupId: string): GroupChatAttachment[] {
  return groupAttachmentsByGroup.get(groupId) || [];
}

function getGroupAttachmentEpoch(groupId: string): number {
  return groupAttachmentEpochByGroup.get(groupId) || 0;
}

function bumpGroupAttachmentEpoch(groupId: string): number {
  const next = getGroupAttachmentEpoch(groupId) + 1;
  groupAttachmentEpochByGroup.set(groupId, next);
  return next;
}

function isGroupCompressingImages(groupId: string): boolean {
  return (groupCompressingCountByGroup.get(groupId) || 0) > 0;
}

function getGroupRounds(groupId: string): number {
  return groupRoundsByGroup.get(groupId) || 1;
}

function isDarkThemeActive(): boolean {
  return document.documentElement.dataset.theme === "dark";
}

function decodeUtf8Base64(b64: string): string {
  try {
    return decodeURIComponent(escape(atob(b64)));
  } catch {
    try {
      return atob(b64);
    } catch {
      return "";
    }
  }
}

const MAX_GROUP_ATTACHMENTS_TOTAL_BYTES = 7 * 1024 * 1024; // Safe 7 MiB inline budget under Muse's 8 MiB composer limit

async function compressImageFileToAttachment(
  file: File,
  targetBudgetBytes: number = 1_800_000
): Promise<GroupChatAttachment | null> {
  const allowed = ["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"];
  const rawType = (file.type || "").toLowerCase();
  if (rawType && !allowed.includes(rawType)) {
    showToast(bi("仅支持 PNG / JPG / WebP / GIF 格式图片", "Only PNG / JPG / WebP / GIF images are supported"), true);
    return null;
  }
  const mime = allowed.includes(rawType) ? rawType : "image/png";
  const rawDataUrl = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
  if (!/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(rawDataUrl)) {
    showToast(bi("仅支持 PNG / JPG / WebP / GIF 格式图片", "Only PNG / JPG / WebP / GIF images are supported"), true);
    return null;
  }

  // Progressively compress non-GIF images to fit safely inside Muse's 8 MiB multi-image composer budget
  let finalDataUrl = rawDataUrl;
  let finalMime = mime;
  const maxDataUrlLen = Math.max(480_000, Math.round((targetBudgetBytes * 4) / 3));
  const needsCompress =
    mime !== "image/gif" && (file.size > 900_000 || rawDataUrl.length > Math.min(1_200_000, maxDataUrlLen));
  if (needsCompress) {
    const passes: Array<{ maxDim: number; quality: number }> = [
      { maxDim: 1600, quality: 0.85 },
      { maxDim: 1280, quality: 0.78 },
      { maxDim: 960, quality: 0.72 },
    ];
    const compressed = await new Promise<string>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const nw = img.naturalWidth || 800;
          const nh = img.naturalHeight || 600;
          let best = "";
          for (const pass of passes) {
            let w = nw;
            let h = nh;
            if (w > pass.maxDim || h > pass.maxDim) {
              const scale = pass.maxDim / Math.max(w, h);
              w = Math.max(1, Math.round(w * scale));
              h = Math.max(1, Math.round(h * scale));
            }
            const c = document.createElement("canvas");
            c.width = w;
            c.height = h;
            const ctx = c.getContext("2d");
            if (!ctx) break;
            ctx.drawImage(img, 0, 0, w, h);
            const candidate = c.toDataURL("image/jpeg", pass.quality);
            if (candidate.startsWith("data:image/")) {
              best = candidate;
              if (candidate.length <= maxDataUrlLen) break;
            }
          }
          resolve(best);
        } catch {
          resolve("");
        }
      };
      img.onerror = () => resolve("");
      img.src = rawDataUrl;
    });
    if (compressed.startsWith("data:image/")) {
      finalDataUrl = compressed;
      finalMime = "image/jpeg";
    }
  }
  if (finalDataUrl.length > 5_400_000) {
    showToast(bi("单张图片过大（超过 4MB 限制），请压缩后重试", "Image exceeds 4MB limit"), true);
    return null;
  }
  return {
    id: `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    kind: "image",
    name: (file.name || `image-${Date.now().toString().slice(-4)}.png`).slice(0, 80),
    mimeType: finalMime,
    dataUrl: finalDataUrl,
    sizeBytes: Math.round((finalDataUrl.length * 3) / 4),
  };
}

async function addImageFilesToGroup(groupId: string, files: FileList | File[]): Promise<void> {
  const list = Array.from(files).filter((f) => f && f.type.startsWith("image/"));
  if (list.length === 0) return;
  const startEpoch = getGroupAttachmentEpoch(groupId);
  groupCompressingCountByGroup.set(groupId, (groupCompressingCountByGroup.get(groupId) || 0) + 1);
  lastRenderedShellHtml = "";
  render();
  try {
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      if (getGroupAttachmentEpoch(groupId) !== startEpoch) break;
      if (!snapshot?.groupChats.some((g) => g.id === groupId)) break;
      const liveNow = getGroupAttachments(groupId);
      if (liveNow.length >= 4) {
        showToast(bi("单条消息最多附带 4 张图片", "Up to 4 images per message"), true);
        break;
      }
      const usedBytes = liveNow.reduce((acc, a) => acc + (a.sizeBytes || Math.round((a.dataUrl.length * 3) / 4)), 0);
      const remainingBytes = MAX_GROUP_ATTACHMENTS_TOTAL_BYTES - usedBytes;
      if (remainingBytes < 200_000) {
        showToast(bi("多图附件总大小已接近 Muse 8MB 上限，请减少图片数量或先发送当前图片", "Attachments are near Muse's 8MB total limit"), true);
        break;
      }
      const remainingSlots = Math.max(1, Math.min(4 - liveNow.length, list.length - i));
      const perFileBudget = Math.max(450_000, Math.floor(remainingBytes / remainingSlots));
      const att = await compressImageFileToAttachment(f, perFileBudget);
      if (!att) continue;
      if (!snapshot?.groupChats.some((g) => g.id === groupId)) break;
      const liveAfterCompress = getGroupAttachments(groupId);
      const liveUsedBytes = liveAfterCompress.reduce(
        (acc, a) => acc + (a.sizeBytes || Math.round((a.dataUrl.length * 3) / 4)),
        0
      );
      const attBytes = att.sizeBytes || Math.round((att.dataUrl.length * 3) / 4);
      if (liveUsedBytes + attBytes > MAX_GROUP_ATTACHMENTS_TOTAL_BYTES) {
        showToast(bi("多图附件总大小超过 Muse 8MB 上限，已跳过该图片", "Attachments exceed Muse's 8MB total limit; skipped"), true);
        continue;
      }
      const merged = mergeCompressedAttachment({
        liveAttachments: liveAfterCompress,
        startEpoch,
        currentEpoch: getGroupAttachmentEpoch(groupId),
        incoming: att,
        maxCount: 4,
      });
      if (merged.status === "stale") break;
      if (merged.status === "limit") {
        showToast(bi("单条消息最多附带 4 张图片", "Up to 4 images per message"), true);
        break;
      }
      groupAttachmentsByGroup.set(groupId, merged.next);
      lastRenderedShellHtml = "";
      render();
    }
  } finally {
    const remaining = Math.max(0, (groupCompressingCountByGroup.get(groupId) || 1) - 1);
    if (remaining === 0) groupCompressingCountByGroup.delete(groupId);
    else groupCompressingCountByGroup.set(groupId, remaining);
    lastRenderedShellHtml = "";
    render();
  }
}

async function convertDataUrlToPng(dataUrl: string): Promise<string> {
  if (dataUrl.toLowerCase().startsWith("data:image/png;base64,")) return dataUrl;
  return await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = img.naturalWidth || 800;
        c.height = img.naturalHeight || 600;
        const ctx = c.getContext("2d");
        if (!ctx) { reject(new Error("Canvas unavailable")); return; }
        ctx.drawImage(img, 0, 0);
        resolve(c.toDataURL("image/png"));
      } catch (e) {
        reject(e);
      }
    };
    img.onerror = () => reject(new Error("Failed to decode image"));
    img.src = dataUrl;
  });
}

function getGroupDraft(groupId: string): string {
  return groupDraftByGroup.get(groupId) || "";
}

function setGroupDraft(groupId: string, value: string): number {
  groupDraftByGroup.set(groupId, value);
  const nextVer = (groupDraftVersionByGroup.get(groupId) || 0) + 1;
  groupDraftVersionByGroup.set(groupId, nextVer);
  return nextVer;
}

function getGroupDraftVersion(groupId: string): number {
  return groupDraftVersionByGroup.get(groupId) || 0;
}
let syncPassphrase = "";
let webdavDraft: { url: string; username: string; password: string; filename: string } | null = null;

const AVATAR_GRADIENTS = [
  "linear-gradient(135deg, #0058d6, #2589ff)",
  "linear-gradient(135deg, #0284c7, #06b6d4)",
  "linear-gradient(135deg, #059669, #10b981)",
  "linear-gradient(135deg, #d97706, #f59e0b)",
  "linear-gradient(135deg, #4f46e5, #6366f1)",
  "linear-gradient(135deg, #0f766e, #0284c7)",
];

function avatarGradientFor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
}

type ModalState =
  | null
  | {
      kind: "account";
      editingId: string | null;
      alias: string;
      email: string;
      note: string;
      tags: string;
      proxyUrl: string;
      timezone: string;
      cookieText: string;
      proxyTestMsg: string;
      pendingProxyCheck?: ProxyCheckCacheEntry | null;
    }
  | {
      kind: "quick_prompts";
      editingId: string | null;
      label: string;
      content: string;
    }
  | {
      kind: "whats_new";
      version: string;
      stepIndex?: number;
    }
  | {
      kind: "pipeline";
    }
  | {
      kind: "quick_send";
      accountId: string;
      prompt: string;
      capturedImageDataUrl: string | null;
      capturing: boolean;
      sending: boolean;
    }
  | {
      kind: "local_bridge_approval";
      accountId: string;
      accountAlias: string;
      sourceUrl: string;
      call: LocalBridgeToolCall;
      executing: boolean;
    }
  | {
      kind: "shared_spaces";
      urlDraft: string;
      titleDraft: string;
      groupId?: string | null;
    }
  | {
      kind: "group";
      editingId: string | null;
      name: string;
      members: MemberKey[];
      templateId?: string | null;
      workflowMode?: GroupWorkflowMode;
      sharedContext?: string;
      memberRoles?: Record<string, string>;
      rolesDirty?: boolean;
    }
  | {
      kind: "group_share";
      groupId: string;
      scope: "latest_round" | "all";
      theme: "light" | "dark";
      redactEmails: boolean;
      previewDataUrl: string;
      rendering: boolean;
      error: string;
      renderSeq: number;
      stats: ShareCardRenderResult | null;
    }
  | {
      kind: "image_preview";
      src: string;
      name: string;
    }
  | {
      kind: "external_agents";
      editingId: string | null;
      agentKind: ExternalAgentKind;
      name: string;
      baseUrl: string;
      apiKey: string;
      model: string;
      command: string;
      args: string;
      workdir: string;
    }
  | {
      kind: "muse_code_provider";
      editingId: string | null;
      preset: MuseCodePresetKind;
      name: string;
      baseUrl: string;
      apiKey: string;
      model: string;
      authMode: MuseCodeAuthMode;
      testing: boolean;
      testResult: MuseCodeTestResult | null;
      availableModels: string[];
    }
  | {
      kind: "group_knowledge";
      groupId: string;
      tab: "context" | "skills" | "roles";
      sharedContext: string;
      sharedSkills: GroupSharedSkill[];
      memberRoles: Record<string, string>;
    }
  | {
      kind: "skill_editor";
      editingId: string | null;
      name: string;
      slug: string;
      description: string;
      category: string;
      scope: SkillScope;
      content: string;
    }
  | {
      kind: "plugin_install";
      rawJson: string;
    }
  | {
      kind: "plugin_config";
      pluginId: string;
      customCss: string;
      extraDanger: string;
      cooldownMs: number;
      preferAlwaysAllow: boolean;
      allowAllPermissions: boolean;
      intervalMins: number;
    }
  | {
      kind: "update";
    }
  | {
      kind: "downloads";
    }
  | {
      kind: "tasks";
      loading: boolean;
      items: ScheduledTaskItem[];
    }
  | {
      kind: "command_palette";
      query: string;
    }
  | {
      kind: "pin_setup";
      pin1: string;
      pin2: string;
      error: string;
    }
  | {
      kind: "relay";
      tab: "lan" | "remote";
      selectedLanIdx: number;
      portInput: string;
      relayUrlInput: string;
      testing?: boolean;
      diagResult?: {
        ok: boolean;
        normalizedUrl: string;
        summary: string;
        hint: string;
        steps: Array<{ id: string; label: string; ok: boolean; detail: string; ms?: number }>;
      } | null;
      troubleshootOpen?: boolean;
      troubleshootInput?: string;
      troubleshootOutcome?: {
        status: "ok" | "warn" | "err";
        title: string;
        reason: string;
        solution: string;
        fixCommand?: string;
        extractedUrl?: string;
      } | null;
    };

function diagnoseRelayLogText(raw: string): {
  status: "ok" | "warn" | "err";
  title: string;
  reason: string;
  solution: string;
  fixCommand?: string;
  extractedUrl?: string;
} {
  const txt = (raw || "").trim();
  const urlMatch = txt.match(/(?:wss?|https?):\/\/[a-z0-9._-]+(?::\d+)?(?:\/[^\s"'<>]*)?/i);
  const extractedUrl = urlMatch ? urlMatch[0].replace(/[.,;)]+$/, "") : undefined;

  if (/Could not detect a directory containing static files/i.test(txt)) {
    return {
      status: "err",
      title: "部署目录或命令不对（误触发了静态网站检测）",
      reason: "你在错误的目录下执行了部署命令（没有读到 relay-worker/wrangler.toml），导致 Wrangler 误以为你要部署一个静态网页。",
      solution: "请先 cd 进入仓库里的 relay-worker 文件夹，再执行 npx wrangler deploy（不要用 pages deploy）。",
      fixCommand: "cd relay-worker && npx wrangler deploy",
    };
  }
  if (/new_sqlite_classes|must use.*sqlite|Durable Objects.*free plan|10097/i.test(txt)) {
    return {
      status: "err",
      title: "Cloudflare 免费版需使用 SQLite Durable Object 迁移",
      reason: "免费账号部署 Durable Objects 必须使用 new_sqlite_classes（本仓库最新版本已内置此配置）。",
      solution: "请确保拉取了最新的 relay-worker/wrangler.toml，并在 relay-worker 目录重新执行部署。",
      fixCommand: "cd relay-worker && npx wrangler deploy",
    };
  }
  if (/workers\.dev subdomain|register a workers\.dev|10063/i.test(txt)) {
    return {
      status: "warn",
      title: "Cloudflare 账号尚未开通 workers.dev 子域名",
      reason: "新注册的 Cloudflare 账号首次部署 Worker 前，需要先在网页后台免费领取一个 workers.dev 子域名。",
      solution: "打开 dash.cloudflare.com → 左侧「Workers & Pages」→ 按提示设置一次免费子域名，然后重新运行部署命令即可。",
      fixCommand: "cd relay-worker && npx wrangler deploy",
    };
  }
  if (/Authentication error|not logged in|CLOUDFLARE_API_TOKEN|10000|Unable to authenticate/i.test(txt)) {
    return {
      status: "err",
      title: "尚未登录 Cloudflare 账号或登录已过期",
      reason: "终端里的 Wrangler 没有拿到 Cloudflare 授权令牌。",
      solution: "先运行登录命令在浏览器点「Allow」授权，再执行部署。",
      fixCommand: "cd relay-worker && npx wrangler login && npx wrangler deploy",
    };
  }
  if (/Missing entry-point|No wrangler\.(toml|json)|Could not resolve.*index\.js/i.test(txt)) {
    return {
      status: "err",
      title: "当前目录缺少中继配置文件（wrangler.toml）",
      reason: "终端没有处于 relay-worker 目录内。",
      solution: "请先进入 muse-switcher 仓库的 relay-worker 目录再执行部署。",
      fixCommand: "cd relay-worker && npx wrangler deploy",
    };
  }
  if (/ENOTFOUND|ETIMEDOUT|ECONNRESET|ECONNREFUSED|fetch failed|certificate/i.test(txt)) {
    return {
      status: "err",
      title: "终端网络无法连接 Cloudflare 接口",
      reason: "当前终端未走代理，或本地网络屏蔽了 api.cloudflare.com。",
      solution: "请在终端开启代理环境变量（HTTPS_PROXY）或开启系统增强模式后重试部署。",
    };
  }
  if (/Uploaded|Published|Deployed/i.test(txt) && extractedUrl) {
    return {
      status: "ok",
      title: "日志显示已部署成功！正在自动为你实测连通性…",
      reason: `已从日志中识别到中继地址：${extractedUrl}`,
      solution: "已自动填入上方输入框并开始实测 /health 与加密通道握手，请看上方检测结果。",
      extractedUrl,
    };
  }
  if (extractedUrl) {
    return {
      status: "ok",
      title: "已识别到中继地址，正在自动实测是否可用…",
      reason: `识别到地址：${extractedUrl}`,
      solution: "已自动填入上方输入框并开始 3 项连通性自检，几秒后就能看到到底好没好。",
      extractedUrl,
    };
  }
  if (/ERROR|✘|failed|Exception|TypeError/i.test(txt)) {
    return {
      status: "err",
      title: "检测到终端报错",
      reason: "这条日志包含错误输出，尚未完成 Worker 部署。",
      solution: "请确认：1) Node.js >= 18；2) 终端当前目录是 relay-worker；3) 已运行 npx wrangler login 登录 Cloudflare。",
      fixCommand: "cd relay-worker && npx wrangler login && npx wrangler deploy",
    };
  }
  return {
    status: "warn",
    title: "未识别到具体错误或中继域名",
    reason: "你可以粘贴完整的终端输出（含报错行或 workers.dev 网址），或直接在上方输入中继地址点「测试中继」。",
    solution: "标准一键部署命令如下：",
    fixCommand: "cd relay-worker && npx wrangler login && npx wrangler deploy",
  };
}

function makeQrSvg(text: string): string {
  try {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({ scalable: true, margin: 2 });
  } catch {
    return `<div class="hint-text">二维码生成失败</div>`;
  }
}

let modal: ModalState = null;
let modalNeedsAnim = false;
const DISMISSED_UPDATE_KEY = "muse_dismissed_update_ver_v1";
let autoPromptedUpdateVer: string | null = null;

function getDismissedUpdateVersion(): string {
  try {
    return localStorage.getItem(DISMISSED_UPDATE_KEY) || "";
  } catch {
    return "";
  }
}

function rememberDismissedUpdateVersion(ver?: string | null): void {
  if (!ver) return;
  try {
    localStorage.setItem(DISMISSED_UPDATE_KEY, ver);
  } catch {
    // ignore
  }
}

function maybeAutoPromptUpdate(snap: ManagerSnapshot | null): void {
  const upd = snap?.updateState;
  if (!upd?.hasUpdate || !upd.latestVersion || upd.status !== "available") return;
  if (modal !== null) return;
  const ver = upd.latestVersion;
  if (autoPromptedUpdateVer === ver || getDismissedUpdateVersion() === ver) return;
  autoPromptedUpdateVer = ver;
  void openModal({ kind: "update" });
}

function maskProxyUrl(raw: string): string {
  try {
    const u = new URL(raw);
    return `${u.protocol}//${u.hostname}${u.port ? ":" + u.port : ""}`;
  } catch {
    return "独立代理";
  }
}

function esc(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(text: string, isError = false): void {
  const displayText = translateZhForLang(text, resolvedUiLang());
  localToast = { text: displayText, isError };
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    localToast = null;
    render();
  }, 4500);
  render();
}

function applyTheme(): void {
  if (snapshot?.platform) {
    document.documentElement.dataset.platform = snapshot.platform;
  }
  const mode = snapshot?.settings.theme ?? "system";
  const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  const resolved = mode === "system" ? (prefersDark ? "dark" : "light") : mode;
  document.documentElement.dataset.theme = resolved;
}

async function openModal(next: ModalState): Promise<void> {
  if (next) {
    topbarToolsMenuOpen = false;
    clearRailHoverTimers();
    railHoverExpanded = false;
  }
  modalNeedsAnim = Boolean(next) && (!modal || modal.kind !== next?.kind);
  modal = next;
  await api.setModalOpen(Boolean(next));
  render();
}

async function toggleSidebar(): Promise<void> {
  clearRailHoverTimers();
  railHoverExpanded = false;
  sidebarCollapsed = !sidebarCollapsed;
  await api.setSidebarCollapsed(sidebarCollapsed);
  render();
}

function clearRailHoverTimers(): void {
  if (railEnterTimer !== null) {
    window.clearTimeout(railEnterTimer);
    railEnterTimer = null;
  }
  if (railLeaveTimer !== null) {
    window.clearTimeout(railLeaveTimer);
    railLeaveTimer = null;
  }
}

function collapseRailIfHoverExpanded(force = false): void {
  clearRailHoverTimers();
  if (!sidebarRailMode || sidebarCollapsed || !railHoverExpanded) return;
  const liveSidebar = document.getElementById("accounts-sidebar");
  if (!liveSidebar) {
    railHoverExpanded = false;
    return;
  }
  if (!force) {
    const curActive = document.activeElement as HTMLElement | null;
    if (curActive && liveSidebar.contains(curActive) && curActive.tagName === "INPUT") return;
  }
  railHoverExpanded = false;
  liveSidebar.classList.remove("rail-expanded");
  reportStageLayout({ sidebarWidth: 68 });
}

(window as unknown as Record<string, unknown>).__museCollapseRailIfHoverExpanded = () => {
  collapseRailIfHoverExpanded(false);
};

const PROXY_CHECKS_STORAGE_KEY = "muse_proxy_checks_v1";
const VIDEO_COOLDOWNS_STORAGE_KEY = "muse_video_cooldowns_v1";
const recentRuntimeErrors: DiagnosticsErrorEntry[] = [];

function loadVideoCooldowns(): VideoCooldownMap {
  try {
    const raw = localStorage.getItem(VIDEO_COOLDOWNS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return pruneExpiredVideoCooldowns(parsed as VideoCooldownMap);
  } catch {
    return {};
  }
}

function saveVideoCooldowns(map: VideoCooldownMap): void {
  try {
    localStorage.setItem(VIDEO_COOLDOWNS_STORAGE_KEY, JSON.stringify(pruneExpiredVideoCooldowns(map)));
  } catch {
    // ignore storage errors
  }
}

function markAccountVideoCooldown(
  accountId: string,
  reason: string = "manual",
  durationMs?: number,
  limitText?: string | null
): void {
  const map = loadVideoCooldowns();
  const now = Date.now();
  if (reason === "auto_quota_limit" && durationMs === undefined) {
    map[accountId] = computeNextAdaptiveCooldown(map[accountId], reason, now, limitText);
  } else {
    map[accountId] = {
      untilMs: now + (durationMs ?? DEFAULT_VIDEO_COOLDOWN_MS),
      reason,
      markedAtMs: now,
      mode: "manual_7d",
    };
  }
  saveVideoCooldowns(map);
}

function toggleAccountVideoCooldown(accountId: string): boolean {
  const map = loadVideoCooldowns();
  const now = Date.now();
  if (isVideoCooldownActive(accountId, map, now)) {
    delete map[accountId];
    saveVideoCooldowns(map);
    return false;
  }
  map[accountId] = { untilMs: now + DEFAULT_VIDEO_COOLDOWN_MS, reason: "manual", markedAtMs: now };
  saveVideoCooldowns(map);
  return true;
}

// ------------------------------------------------------------------ Batch Production Pipeline (Multi-Account Video/Content Queue)

interface PipelineRuntimeState {
  rawPrompts: string;
  splitMode: PipelineSplitMode;
  repeatCount: number;
  /** null = all signed-in accounts; Set (including empty) = explicit subset */
  selectedAccountIds: Set<string> | null;
  strategy: PipelineDispatchStrategy;
  maxConcurrency: number;
  staggerPreset: "fast" | "balanced" | "safe";
  skipVideoCooldown: boolean;
  autoRequeueOnLimit: boolean;
  running: boolean;
  paused: boolean;
  roundRobinCursor: number;
  nextDispatchAllowedAtMs: number;
  dispatchingNow: boolean;
  nextTaskIndex: number;
  tasks: PipelineTask[];
  idleSinceByTask: Record<string, number>;
  activeTab: "tasks" | "gallery";
  capturingGallery: boolean;
  lightboxKey: string | null;
}

const pipelineState: PipelineRuntimeState = {
  rawPrompts: "",
  splitMode: "lines",
  repeatCount: 3,
  selectedAccountIds: null,
  strategy: "best_quota",
  maxConcurrency: 2,
  staggerPreset: "balanced",
  skipVideoCooldown: true,
  autoRequeueOnLimit: true,
  running: false,
  paused: false,
  roundRobinCursor: 0,
  nextDispatchAllowedAtMs: 0,
  dispatchingNow: false,
  nextTaskIndex: 1,
  tasks: [],
  idleSinceByTask: {},
  activeTab: "tasks",
  capturingGallery: false,
  lightboxKey: null,
};

async function capturePipelineTaskOutput(task: PipelineTask): Promise<void> {
  if (!task.accountId) return;
  try {
    const res = await api.readAccountLatestMedia(
      task.accountId,
      task.prompt,
      typeof task.userTurnIndex === "number" ? task.userTurnIndex : undefined
    );
    if (!res?.ok) return;
    const norm = normalizeLatestAssistantMedia(res);
    if (
      !shouldAcceptGallerySnapshot({
        task,
        pageUrl: res.pageUrl,
        matchedTurn: res.matchedTurn,
        mediaCount: norm.media.length,
        hasSnippet: Boolean(norm.replySnippet),
      })
    ) {
      return;
    }
    if (res.pageUrl && isGenericNewThreadUrl(task.sourceUrl) && !isGenericNewThreadUrl(res.pageUrl)) {
      task.sourceUrl = res.pageUrl;
    }
    if (norm.media.length > 0) task.media = norm.media;
    if (norm.replySnippet) {
      task.replySnippet = norm.replySnippet;
      const restriction = detectAccountRestrictionText(norm.replySnippet);
      if (restriction.restricted) {
        markAccountRestricted(
          task.accountId,
          bi(restriction.reasonZh || "检测到官方账号受限提示", restriction.reasonEn || "Account restriction detected")
        );
      }
    }
    refreshPipelineUi();
  } catch {
    // non-fatal: user can still click Open -> to view in account container
  }
}

async function refreshAllPipelineGallery(): Promise<void> {
  if (pipelineState.capturingGallery) return;
  const latestTaskByAccount = new Map<string, PipelineTask>();
  for (const t of pipelineState.tasks) {
    if (!t.accountId) continue;
    if (t.status === "done" || t.status === "running") {
      latestTaskByAccount.set(t.accountId, t);
    }
  }
  if (latestTaskByAccount.size === 0) {
    showToast(bi("暂无已派发到账号的任务可抓取", "No dispatched tasks to scan yet"));
    return;
  }
  pipelineState.capturingGallery = true;
  if (modal?.kind === "pipeline") render();
  try {
    await Promise.all(Array.from(latestTaskByAccount.values()).map((t) => capturePipelineTaskOutput(t)));
    const count = collectPipelineGalleryItems(pipelineState.tasks).length;
    showToast(
      count > 0
        ? bi(`已汇总 ${count} 个成品素材`, `Collected ${count} media output(s)`)
        : bi("暂未检测到新图片或视频（任务可能还在渲染中）", "No images/videos detected yet (may still be rendering)")
    );
  } finally {
    pipelineState.capturingGallery = false;
    if (modal?.kind === "pipeline") render();
  }
}

function triggerDataUrlDownload(dataUrl: string, filename: string): void {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => a.remove(), 1200);
}

async function downloadPipelineGalleryItem(item: PipelineGalleryEntry): Promise<boolean> {
  const ext = item.kind === "video" ? "mp4" : "jpg";
  const safeAlias = item.accountAlias.replace(/[^\w\u4e00-\u9fa5-]+/g, "_").slice(0, 20) || "muse";
  const filename = `muse-${item.taskIndex}-${safeAlias}.${ext}`;
  if (item.url && item.url.startsWith("data:image/")) {
    triggerDataUrlDownload(item.url, filename);
    return true;
  }
  if (item.url && item.accountId) {
    try {
      const res = await api.triggerAccountMediaDownload(item.accountId, item.url, filename);
      if (res?.ok) return true;
    } catch {
      // fall through
    }
  }
  if (item.accountId) {
    showToast(
      bi("该视频为受保护流媒体，已为你跳转到对应账号点击原生下载", "Protected stream video — opening account for native download")
    );
    await openModal(null);
    await runAction(() => api.selectAccount(item.accountId!));
    return false;
  }
  return false;
}

let pipelineTimerId: number | null = null;
let mcpGatewayStatusCache: McpGatewayStatus | null = null;
let mcpGatewayLoaded = false;
let museLinkDetectCache: MuseLinkDetectResult | null = null;
let museLinkDetectLoaded = false;
let warmupInProgress = false;
let museLinkSelectedAccountId = "";
let museCodeSubTab: "cli" | "automation" = "cli";
const accordionOverrides = new Map<string, boolean>();
function isAccordionOpen(id: string, defaultOpen: boolean = false): boolean {
  return accordionOverrides.has(id) ? Boolean(accordionOverrides.get(id)) : defaultOpen;
}
let lastAnimatedSection: string | null = null;
let topbarToolsMenuOpen = false;
function setTopbarToolsMenuOpen(open: boolean, skipNativeSync: boolean = false): void {
  if (topbarToolsMenuOpen === open) return;
  topbarToolsMenuOpen = open;
  const btn = document.getElementById("btn-topbar-tools-menu");
  const pop = document.getElementById("topbar-tools-popover");
  btn?.setAttribute("aria-expanded", open ? "true" : "false");
  btn?.classList.toggle("open", open);
  pop?.classList.toggle("open", open);
  if (!skipNativeSync && snapshot?.activeSection === "accounts" && !appLocked) {
    void api.setModalOpen(open || Boolean(modal));
  }
}
const groupMsgActiveStartMs = new Map<string, number>();

function refreshGroupTelemetryTimers(): void {
  if (document.hidden || snapshot?.activeSection !== "groups") return;
  const pills = document.querySelectorAll<HTMLElement>(".grp-tel-pill[data-active-since]");
  if (!pills.length) return;
  const now = Date.now();
  const uiLocale = resolvedUiLang();
  const isEn = uiLocale === "en-US";
  const isKo = uiLocale === "ko-KR";
  const isRu = uiLocale === "ru-RU";
  const isVi = uiLocale === "vi-VN";
  const isId = uiLocale === "id-ID";
  pills.forEach((pill) => {
    const since = Number(pill.dataset.activeSince || 0);
    if (!since) return;
    const elapsedSec = Math.max(0, Math.floor((now - since) / 1000));
    const kind = pill.dataset.activeKind || "streaming";
    const hasContent = pill.dataset.hasContent === "1";
    const botWorking = pill.dataset.botWorking === "1";
    const stalled = elapsedSec >= 45 && !hasContent && !botWorking;
    const stateEl = pill.querySelector<HTMLElement>(".grp-tel-state");
    if (stalled) {
      pill.classList.remove("working");
      pill.classList.add("stalled");
      if (stateEl) {
        stateEl.textContent = isKo
          ? `응답 지연 ${elapsedSec}초`
          : isRu
            ? `Зависание ${elapsedSec}с`
            : isVi
              ? `Chậm phản hồi ${elapsedSec}s`
              : isId
                ? `Terhenti ${elapsedSec}s`
                : isEn
                ? `Stalled ${elapsedSec}s`
                : `疑似假死 ${elapsedSec}s`;
      }
    } else {
      pill.classList.remove("stalled");
      pill.classList.add("working");
      if (stateEl) {
        stateEl.textContent =
          kind === "sending"
            ? isKo
              ? `전송 중 ${elapsedSec}초`
              : isRu
                ? `Отправка ${elapsedSec}с`
                : isVi
                  ? `Đang gửi ${elapsedSec}s`
                  : isId
                    ? `Mengirim ${elapsedSec}s`
                    : isEn
                      ? `Sending ${elapsedSec}s`
                      : `派发中 ${elapsedSec}s`
            : isKo
              ? `작업 중 ${elapsedSec}초`
              : isRu
                ? `В работе ${elapsedSec}с`
                : isVi
                  ? `Đang chạy ${elapsedSec}s`
                  : isId
                    ? `Memproses ${elapsedSec}s`
                    : isEn
                    ? `Working ${elapsedSec}s`
                  : `干活中 ${elapsedSec}s`;
      }
    }
  });
}
window.setInterval(refreshGroupTelemetryTimers, 1000);
const NAV_DRAWER_COLLAPSED_KEY = "muse_nav_drawer_collapsed_v1";
let navDrawerExpanded = (() => {
  try {
    return localStorage.getItem(NAV_DRAWER_COLLAPSED_KEY) !== "1";
  } catch {
    return true;
  }
})();
function setNavDrawerExpanded(open: boolean): void {
  navDrawerExpanded = open;
  try {
    localStorage.setItem(NAV_DRAWER_COLLAPSED_KEY, open ? "0" : "1");
  } catch {
    // ignore storage errors
  }
  const drawer = document.getElementById("topbar-nav-drawer");
  if (drawer) drawer.classList.toggle("expanded", open);
}
document.addEventListener("click", (ev) => {
  const target = ev.target as HTMLElement | null;
  if (!topbarToolsMenuOpen) return;
  if (target?.closest?.(".topbar-tools-wrap")) return;
  setTopbarToolsMenuOpen(false);
});
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape") {
    if (topbarToolsMenuOpen) setTopbarToolsMenuOpen(false);
  }
});
const LOCAL_BRIDGE_HANDLED_KEY = "muse_local_bridge_handled_v1";
const handledLocalToolCallIds: Set<string> = (() => {
  try {
    const raw = localStorage.getItem(LOCAL_BRIDGE_HANDLED_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set<string>(arr.filter((x) => typeof x === "string").slice(-120));
    }
  } catch {}
  return new Set<string>();
})();
function rememberHandledLocalToolKey(key: string): void {
  handledLocalToolCallIds.add(key);
  while (handledLocalToolCallIds.size > 120) {
    const first = handledLocalToolCallIds.values().next().value;
    if (!first) break;
    handledLocalToolCallIds.delete(first);
  }
  try {
    localStorage.setItem(LOCAL_BRIDGE_HANDLED_KEY, JSON.stringify([...handledLocalToolCallIds]));
  } catch {}
}
function hashLocalReplyText(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
let localBridgeScanBusy = false;

async function deliverLocalBridgeReply(
  accountId: string,
  accountAlias: string,
  replyText: string,
  sourceUrl: string,
  successToast: string,
  isErrorToast: boolean = false
): Promise<void> {
  if (!sourceUrl.trim()) {
    try {
      await navigator.clipboard?.writeText(replyText);
    } catch {}
    showToast(
      bi(
        `无法确认 ${accountAlias} 的源会话地址，为防串台未自动回传（结果已复制到剪贴板）`,
        `Could not verify source thread for ${accountAlias} — copied result to clipboard`
      ),
      true
    );
    return;
  }
  const injectRes = await api.injectTextToAccount(accountId, replyText, true, sourceUrl);
  if (injectRes?.error === "SESSION_MISMATCH") {
    try {
      await navigator.clipboard?.writeText(replyText);
    } catch {}
    showToast(
      bi(
        `${accountAlias} 已切换话题，为防串台未自动回传（结果已复制到剪贴板，请切回原会话粘贴）`,
        `${accountAlias} switched threads — reply copied to clipboard instead of sending to wrong chat`
      ),
      true
    );
    return;
  }
  if (!injectRes?.ok) {
    showToast(
      bi(`回传给 ${accountAlias} 失败：${injectRes?.error || "未知错误"}`, `Failed to reply to ${accountAlias}: ${injectRes?.error || "unknown"}`),
      true
    );
    return;
  }
  showToast(successToast, isErrorToast);
}

const QUICK_GROUP_ROLES: Array<{ id: string; labelZh: string; labelEn: string; prompt: string }> = [
  { id: "none", labelZh: "不设角色（纯算力）", labelEn: "No Role (Pure Compute)", prompt: "" },
  {
    id: "researcher",
    labelZh: "调研员",
    labelEn: "Researcher",
    prompt: "负责信息检索、资料整理与事实核查，给出结构化要点",
  },
  {
    id: "writer",
    labelZh: "策划/文案",
    labelEn: "Writer",
    prompt: "负责方案策划、结构拆解与自然流畅的成稿输出",
  },
  {
    id: "engineer",
    labelZh: "代码实现",
    labelEn: "Engineer",
    prompt: "负责技术方案设计、边界校验与可直接运行的代码实现",
  },
  {
    id: "reviewer",
    labelZh: "挑刺审核",
    labelEn: "Reviewer",
    prompt: "负责从反方与边界角度挑刺，找出漏洞、风险与可优化点",
  },
];

const GROUP_STARTER_TASKS: Array<{
  id: string;
  titleZh: string;
  titleEn: string;
  descZh: string;
  descEn: string;
  promptZh: string;
  promptEn: string;
}> = [
  {
    id: "compare-research",
    titleZh: "多角度调研对比",
    titleEn: "Multi-Angle Research",
    descZh: "拆分维度并行查资料，最后汇总成优缺点与避坑清单",
    descEn: "Split research dimensions in parallel and synthesize a clear comparison",
    promptZh: "帮我调研对比主流方案的优缺点、适用场景和避坑点，最后汇总成一份可直接落地的推荐清单：",
    promptEn: "Compare the leading options on pros, cons, fit, and pitfalls, then synthesize an actionable recommendation list for: ",
  },
  {
    id: "split-draft",
    titleZh: "需求拆解与并行出稿",
    titleEn: "Task Split & Parallel Draft",
    descZh: "总指挥先拆任务，各账号认领一块并行产出，最后合并定稿",
    descEn: "Commander splits the goal, members draft parts in parallel, then merges",
    promptZh: "请把下面这个目标拆成可执行子任务，各自认领一块并行产出，最后由总指挥汇总成一版完整方案：",
    promptEn: "Break this goal into clear subtasks, draft each part in parallel, and synthesize one cohesive deliverable: ",
  },
  {
    id: "cross-review",
    titleZh: "代码 / 文案交叉挑刺",
    titleEn: "Cross-Review & Polish",
    descZh: "不同账号分别找漏洞、补边界、给优化写法，最后合并最优版",
    descEn: "Each member audits for gaps and edge cases, then merges the best revision",
    promptZh: "请从不同视角审阅下面这段内容，分别指出逻辑漏洞、边界问题和改进写法，最后合并成最优版本：",
    promptEn: "Review the content below from different angles—flag logic gaps, edge cases, and better phrasing—then merge into the best version:\n",
  },
];

function applyGroupStarterPrompt(promptText: string): void {
  const g = getActiveGroup();
  if (!g) return;
  groupDraftByGroup.set(g.id, promptText);
  groupDraftVersionByGroup.set(g.id, (groupDraftVersionByGroup.get(g.id) || 0) + 1);
  const input = document.getElementById("group-input") as HTMLTextAreaElement | null;
  if (input) {
    input.value = promptText;
    input.focus();
    input.setSelectionRange(promptText.length, promptText.length);
  }
}

const SHARED_SPACES_KEY = "muse_shared_spaces_v1";
const GROUP_BOUND_SPACES_KEY = "muse_group_bound_spaces_v1";

function loadSharedSpaceBookmarks(): SharedSpaceBookmark[] {
  try {
    const raw = localStorage.getItem(SHARED_SPACES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSharedSpaceBookmarks(list: SharedSpaceBookmark[]): void {
  try {
    localStorage.setItem(SHARED_SPACES_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

function loadGroupBoundSpacesMap(): Record<string, GroupBoundSpace> {
  try {
    const raw = localStorage.getItem(GROUP_BOUND_SPACES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function getGroupBoundSpace(groupId: string): GroupBoundSpace | null {
  const map = loadGroupBoundSpacesMap();
  return map[groupId] || null;
}

function setGroupBoundSpace(groupId: string, space: GroupBoundSpace | null): void {
  const map = loadGroupBoundSpacesMap();
  if (space) map[groupId] = space;
  else delete map[groupId];
  try {
    localStorage.setItem(GROUP_BOUND_SPACES_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

async function openSharedSpacesModal(groupId: string | null = null): Promise<void> {
  let urlDraft = "";
  let titleDraft = "";
  if (groupId) {
    const bound = getGroupBoundSpace(groupId);
    if (bound) {
      urlDraft = bound.url;
      titleDraft = bound.title;
    }
  } else if (snapshot?.activeAccountId) {
    try {
      const res = await api.copyActiveMuseUrl(false);
      const norm = normalizeMuseSpaceUrl(res?.url || "");
      if (norm) {
        urlDraft = norm;
        titleDraft = deriveSpaceTitle(norm);
      }
    } catch {
      // ignore
    }
  }
  await openModal({
    kind: "shared_spaces",
    urlDraft,
    titleDraft,
    groupId,
  });
}

async function pollLocalBridgeToolCall(): Promise<void> {
  if (document.hidden) return;
  if (localBridgeScanBusy || !snapshot || appLocked) return;
  const lb = snapshot.settings.localBridge;
  if (!lb?.enabled || !lb.allowedDirs || lb.allowedDirs.length === 0) return;
  if (modal) return;
  const activeId = snapshot.activeAccountId;
  if (!activeId) return;
  const botState = (snapshot.accountBotStates || []).find((b) => b.accountId === activeId)?.status || "idle";
  if (botState === "working") return;
  const acc = snapshot.accounts.find((a) => a.id === activeId);
  if (!acc || acc.authState === "logged_out") return;

  localBridgeScanBusy = true;
  try {
    const res = await api.readAccountLatestMedia(activeId);
    if (!res?.ok || !res.text) return;
    const latestLb = snapshot?.settings.localBridge;
    if (!latestLb?.enabled || modal) return;
    const call = parseLatestLocalToolCall(res.text);
    if (!call) return;
    const sourceUrl = String(res.pageUrl || "").trim();
    const dedupKey = `${activeId}:${hashLocalReplyText(res.text)}:${call.id}`;
    if (handledLocalToolCallIds.has(dedupKey)) return;
    rememberHandledLocalToolKey(dedupKey);

    if (isReadOnlyLocalTool(call.tool) && latestLb.autoApproveReads && sourceUrl) {
      const execRes = await api.executeLocalBridgeTool(call.tool, call.args);
      const replyText = formatLocalToolResultMessage(call, execRes);
      await deliverLocalBridgeReply(
        activeId,
        acc.alias,
        replyText,
        sourceUrl,
        execRes.ok
          ? bi(`本机桥接已自动执行 ${call.tool} 并回传给 ${acc.alias}`, `Local Bridge ran ${call.tool} for ${acc.alias}`)
          : bi(`本机桥接执行失败：${execRes.error || ""}`, `Local Bridge failed: ${execRes.error || ""}`),
        !execRes.ok
      );
      return;
    }

    await openModal({
      kind: "local_bridge_approval",
      accountId: activeId,
      accountAlias: acc.alias,
      sourceUrl,
      call,
      executing: false,
    });
  } catch {
    // non-fatal
  } finally {
    localBridgeScanBusy = false;
  }
}

window.setInterval(() => {
  void pollLocalBridgeToolCall();
}, 2600);

async function ensureMcpGatewayStatus(force: boolean = false): Promise<void> {
  if (mcpGatewayLoaded && !force) return;
  mcpGatewayLoaded = true;
  try {
    mcpGatewayStatusCache = await api.getMcpGatewayStatus();
    if (snapshot?.activeSection === "muse_code") render();
  } catch {
    // ignore
  }
}

async function ensureMuseLinkStatus(force: boolean = false): Promise<void> {
  if (museLinkDetectLoaded && !force) return;
  museLinkDetectLoaded = true;
  try {
    museLinkDetectCache = await api.detectMuseLink();
    if (snapshot?.activeSection === "muse_code") render();
  } catch {
    // ignore
  }
}

function getStaggerRangeSec(preset: PipelineRuntimeState["staggerPreset"]): [number, number] {
  if (preset === "fast") return [1, 3];
  if (preset === "safe") return [6, 15];
  return [3, 8];
}

function stopPipelineTimerIfIdle(): void {
  const hasActive = pipelineState.tasks.some(
    (t) => t.status === "queued" || t.status === "dispatching" || t.status === "running" || t.status === "requeued"
  );
  if (!hasActive || !pipelineState.running) {
    pipelineState.running = false;
    if (pipelineTimerId !== null) {
      window.clearInterval(pipelineTimerId);
      pipelineTimerId = null;
    }
  }
}

function ensurePipelineTimer(): void {
  if (pipelineTimerId !== null) return;
  pipelineTimerId = window.setInterval(() => {
    void pipelineTick();
  }, 1500);
}

function renderPipelineTaskListHtml(): string {
  const totalTasks = pipelineState.tasks.length;
  if (totalTasks === 0) {
    return `<div class="hint-text" style="padding:18px;text-align:center">${bi("暂无任务。在上方输入视频脚本或 Prompt 列表后点击「加入队列并生产」。", "No tasks yet. Paste prompts above and click Enqueue & Start.")}</div>`;
  }
  const taskStatusBadge = (t: PipelineTask) => {
    if (t.status === "done") return `<span class="badge ok">${bi("已完成", "Done")}</span>`;
    if (t.status === "dispatching") return `<span class="badge">${bi("派发中…", "Dispatching…")}</span>`;
    if (t.status === "running") return `<span class="badge">${bi("生成中…", "Running…")}</span>`;
    if (t.status === "requeued") return `<span class="badge warn">${bi("限额重派", "Requeued")}</span>`;
    if (t.status === "failed") return `<span class="badge danger">${bi("失败", "Failed")}</span>`;
    if (t.status === "canceled") return `<span class="badge muted">${bi("已取消", "Canceled")}</span>`;
    return `<span class="badge muted">${bi("排队中", "Queued")}</span>`;
  };
  return pipelineState.tasks
    .map((t) => {
      const elapsedSec = t.startedAtMs
        ? Math.max(0, Math.round(((t.finishedAtMs || Date.now()) - t.startedAtMs) / 1000))
        : null;
      return `
        <div class="pipe-task-row ${t.status}">
          <div class="pipe-task-main">
            <div class="pipe-task-head">
              <span class="mono" style="opacity:.65">#${t.index}</span>
              ${taskStatusBadge(t)}
              ${t.accountAlias ? `<span class="badge muted">${esc(t.accountAlias)}</span>` : ""}
              ${elapsedSec !== null ? `<span class="hint-text mono">${elapsedSec}s</span>` : ""}
            </div>
            <div class="pipe-task-prompt">${esc(t.prompt.slice(0, 140))}${t.prompt.length > 140 ? "…" : ""}</div>
            ${
              t.media && t.media.length > 0
                ? `<div class="pipe-task-thumbs">${t.media
                    .slice(0, 4)
                    .map((m) => {
                      const src = m.kind === "video" ? (m.poster || "") : m.url;
                      const key = `${t.id}:${m.kind}:${m.url || m.poster || "blob"}`;
                      return src
                        ? `<button class="pipe-mini-thumb" type="button" data-pipe-preview-key="${esc(key)}" title="${esc(bi("点击放大预览", "Preview"))}"><img src="${esc(src)}" alt="" />${m.kind === "video" ? `<span class="pipe-mini-vid">▶</span>` : ""}</button>`
                        : `<button class="pipe-mini-thumb is-placeholder" type="button" data-pipe-preview-key="${esc(key)}">▶</button>`;
                    })
                    .join("")}</div>`
                : ""
            }
            ${t.error ? `<div class="hint-text" style="color:var(--danger);margin-top:2px">${esc(t.error)}</div>` : ""}
          </div>
          <div class="pipe-task-ops">
            ${
              t.accountId
                ? `<button class="btn xs primary" data-pipe-open-account="${esc(t.accountId)}">${bi("前往收割 →", "Open →")}</button>`
                : ""
            }
          </div>
        </div>
      `;
    })
    .join("");
}

function refreshPipelineUi(): void {
  if (modal?.kind === "pipeline") {
    const activeEl = document.activeElement as HTMLElement | null;
    const isTypingInModal =
      activeEl?.id === "pipe-prompts-input" ||
      activeEl?.id === "pipe-repeat-count" ||
      activeEl?.tagName === "SELECT";
    const listEl = document.getElementById("pipe-task-list");
    const prevScroll = listEl?.scrollTop || 0;
    if (isTypingInModal && listEl) {
      const sumEl = document.getElementById("pipe-summary-text");
      listEl.innerHTML = renderPipelineTaskListHtml();
      listEl.scrollTop = prevScroll;
      listEl.querySelectorAll<HTMLElement>("[data-pipe-open-account]").forEach((btn) => {
        btn.onclick = () => {
          const accId = btn.dataset.pipeOpenAccount!;
          void (async () => {
            await openModal(null);
            await runAction(() => api.selectAccount(accId));
          })();
        };
      });
      if (sumEl) {
        const totalTasks = pipelineState.tasks.length;
        const doneTasks = pipelineState.tasks.filter((t) => t.status === "done").length;
        const runningTasks = pipelineState.tasks.filter((t) => t.status === "running" || t.status === "dispatching").length;
        sumEl.textContent = bi(`完成 ${doneTasks}/${totalTasks} · 进行中 ${runningTasks}`, `${doneTasks}/${totalTasks} done · ${runningTasks} active`);
      }
      return;
    }
    render();
    const newListEl = document.getElementById("pipe-task-list");
    if (newListEl) newListEl.scrollTop = prevScroll;
    return;
  }
  render();
}

async function pipelineTick(): Promise<void> {
  if (!pipelineState.running || !snapshot) {
    stopPipelineTimerIfIdle();
    return;
  }
  const now = Date.now();
  let changed = false;

  // 1. Monitor currently running tasks (skip "dispatching" tasks until injectTextToAccount resolves)
  for (const task of pipelineState.tasks) {
    if (task.status !== "running" || !task.accountId) continue;
    const accId = task.accountId;
    const botState = (snapshot.accountBotStates || []).find((b) => b.accountId === accId)?.status || "idle";
    const pageErr = (snapshot.accountErrors || []).find((e) => e.accountId === accId)?.message || "";
    const elapsedMs = task.startedAtMs ? now - task.startedAtMs : 0;

    // Ignore pre-existing stale errors from before this task started
    if (pageErr && pageErr !== task.preExistingError) {
      const restriction = detectAccountRestrictionText(pageErr);
      if (restriction.restricted) {
        // Reminder-only: never interrupt or abort the user's running task
        markAccountRestricted(
          accId,
          bi(restriction.reasonZh || "检测到官方账号受限提示", restriction.reasonEn || "Account restriction detected")
        );
      }
      if (detectQuotaLimitText(pageErr)) {
        markAccountVideoCooldown(accId, "auto_quota_limit", undefined, pageErr);
        delete pipelineState.idleSinceByTask[task.id];
        if (pipelineState.autoRequeueOnLimit && task.attempts < 3) {
          task.status = "requeued";
          task.accountId = null;
          task.accountAlias = null;
          task.startedAtMs = null;
          task.sawWorking = false;
          task.error = bi("检测到限额，已标记视频冷却并自动转派", "Quota limit hit; cooled down & requeued");
        } else {
          task.status = "failed";
          task.finishedAtMs = now;
          task.error = pageErr;
        }
        changed = true;
        continue;
      }
    }

    if (botState === "working") {
      task.sawWorking = true;
      delete pipelineState.idleSinceByTask[task.id];
      if (task.error && /授权|approval/i.test(task.error)) {
        task.error = null;
        changed = true;
      }
      continue;
    }

    if (botState === "needs_auth") {
      delete pipelineState.idleSinceByTask[task.id];
      if (elapsedMs >= 12_000 && !task.error) {
        task.error = bi("等待手动授权确认，点击右侧「前往收割」处理", "Waiting for manual approval; click Open to handle");
        changed = true;
      }
      continue;
    }

    if (botState === "idle") {
      if (!pipelineState.idleSinceByTask[task.id]) {
        pipelineState.idleSinceByTask[task.id] = now;
      }
      const idleForMs = now - pipelineState.idleSinceByTask[task.id];
      if (task.sawWorking && idleForMs >= 3000) {
        task.status = "done";
        task.finishedAtMs = now;
        task.error = null;
        delete pipelineState.idleSinceByTask[task.id];
        changed = true;
        void capturePipelineTaskOutput(task);
        continue;
      }
      if (!task.sawWorking && elapsedMs >= 60_000 && idleForMs >= 5000) {
        task.status = "failed";
        task.finishedAtMs = now;
        task.error = bi("提交后 60 秒未检测到生成状态，请前往该账号确认是否发送成功", "No generation detected within 60s; check account");
        delete pipelineState.idleSinceByTask[task.id];
        changed = true;
        continue;
      }
    }

    // Hard safety timeout (10 minutes): mark failed (never lie as done)
    if (elapsedMs > 10 * 60 * 1000) {
      task.status = "failed";
      task.finishedAtMs = now;
      task.error = bi("已超时（10 分钟）未结束，请前往该账号检查成品", "Timed out after 10m; check account output");
      delete pipelineState.idleSinceByTask[task.id];
      changed = true;
    }
  }

  // 2. Dispatch next eligible queued/requeued task (avoid head-of-line blocking & infinite timer spin)
  if (!pipelineState.paused && !pipelineState.dispatchingNow) {
    const activeTasks = pipelineState.tasks.filter((t) => t.status === "running" || t.status === "dispatching");
    const busyIds = new Set(activeTasks.map((t) => t.accountId).filter(Boolean) as string[]);
    for (const b of snapshot.accountBotStates || []) {
      if (b.status === "working" || b.status === "needs_auth") busyIds.add(b.accountId);
    }

    if (activeTasks.length < pipelineState.maxConcurrency && now >= pipelineState.nextDispatchAllowedAtMs) {
      const cooldowns = loadVideoCooldowns();
      let dispatchedOne = false;
      for (const candidateTask of pipelineState.tasks) {
        if (candidateTask.status !== "queued" && candidateTask.status !== "requeued") continue;
        const picked = selectNextPipelineAccount({
          accounts: snapshot.accounts,
          selectedAccountIds: pipelineState.selectedAccountIds,
          busyAccountIds: busyIds,
          triedAccountIds: candidateTask.triedAccountIds,
          videoCooldowns: cooldowns,
          skipVideoCooldown: pipelineState.skipVideoCooldown,
          strategy: pipelineState.strategy,
          roundRobinCursor: pipelineState.roundRobinCursor,
          nowMs: now,
        });

        if (!picked.account) {
          // Check if ANY account would ever be eligible once busy accounts free up
          const everEligible = selectNextPipelineAccount({
            accounts: snapshot.accounts,
            selectedAccountIds: pipelineState.selectedAccountIds,
            busyAccountIds: new Set(),
            triedAccountIds: candidateTask.triedAccountIds,
            videoCooldowns: cooldowns,
            skipVideoCooldown: pipelineState.skipVideoCooldown,
            strategy: pipelineState.strategy,
            roundRobinCursor: pipelineState.roundRobinCursor,
            nowMs: now,
          });
          if (!everEligible.account) {
            candidateTask.status = "failed";
            candidateTask.finishedAtMs = now;
            candidateTask.error = bi("暂无可用账号（均已冷却 / 额度耗尽 / 未勾选或已尝试过）", "No eligible accounts left (cooldown/depleted/tried)");
            changed = true;
          }
          continue;
        }

        const acc = picked.account;
        const preErr = (snapshot.accountErrors || []).find((e) => e.accountId === acc.id)?.message || null;
        pipelineState.roundRobinCursor = picked.nextCursor;
        pipelineState.dispatchingNow = true;
        candidateTask.status = "dispatching";
        candidateTask.accountId = acc.id;
        candidateTask.accountAlias = acc.alias;
        candidateTask.attempts += 1;
        candidateTask.triedAccountIds.push(acc.id);
        candidateTask.startedAtMs = null;
        candidateTask.sawWorking = false;
        candidateTask.preExistingError = preErr;
        candidateTask.error = null;
        const [minS, maxS] = getStaggerRangeSec(pipelineState.staggerPreset);
        pipelineState.nextDispatchAllowedAtMs = now + computeStaggerDelayMs(minS, maxS);
        dispatchedOne = true;
        changed = true;
        refreshPipelineUi();

        const expectedAccountId = acc.id;
        const expectedAttempts = candidateTask.attempts;
        try {
          const res = await api.injectTextToAccount(acc.id, candidateTask.prompt, true);
          const stillSameDispatch =
            (candidateTask.status as string) === "dispatching" &&
            candidateTask.accountId === expectedAccountId &&
            candidateTask.attempts === expectedAttempts;
          if (!stillSameDispatch) {
            // Task was stopped/retried while IPC was in-flight; do not touch its new state
          } else if (!pipelineState.running) {
            candidateTask.status = "canceled";
            candidateTask.finishedAtMs = Date.now();
          } else if (res?.ok) {
            candidateTask.status = "running";
            candidateTask.startedAtMs = Date.now();
            candidateTask.sourceUrl = res.pageUrl || null;
            candidateTask.userTurnIndex = typeof res.userTurnIndex === "number" ? res.userTurnIndex : null;
          } else {
            const errMsg = res?.error || bi("注入 Prompt 失败", "Failed to inject prompt");
            const restriction = detectAccountRestrictionText(errMsg);
            if (restriction.restricted) {
              markAccountRestricted(
                acc.id,
                bi(restriction.reasonZh || "检测到官方账号受限提示", restriction.reasonEn || "Account restriction detected")
              );
            } else if (detectQuotaLimitText(errMsg)) {
              markAccountVideoCooldown(acc.id, "auto_quota_limit", undefined, errMsg);
            }
            if (pipelineState.autoRequeueOnLimit && candidateTask.attempts < 3) {
              candidateTask.status = "requeued";
              candidateTask.accountId = null;
              candidateTask.accountAlias = null;
              candidateTask.startedAtMs = null;
              candidateTask.error = `${errMsg} (${bi("自动换号重试", "retrying on another account")})`;
            } else {
              candidateTask.status = "failed";
              candidateTask.finishedAtMs = Date.now();
              candidateTask.error = errMsg;
            }
          }
        } catch (err) {
          const stillSameDispatch =
            (candidateTask.status as string) === "dispatching" &&
            candidateTask.accountId === expectedAccountId &&
            candidateTask.attempts === expectedAttempts;
          if (stillSameDispatch) {
            const msg = err instanceof Error ? err.message : String(err);
            const restriction = detectAccountRestrictionText(msg);
            if (restriction.restricted) {
              markAccountRestricted(
                acc.id,
                bi(restriction.reasonZh || "检测到官方账号受限提示", restriction.reasonEn || "Account restriction detected")
              );
            }
            candidateTask.status = pipelineState.running ? "failed" : "canceled";
            candidateTask.finishedAtMs = Date.now();
            candidateTask.error = msg;
          }
        } finally {
          pipelineState.dispatchingNow = false;
        }
        refreshPipelineUi();
        break;
      }
      if (dispatchedOne) return;
    }
  }

  const wasRunning = pipelineState.running;
  stopPipelineTimerIfIdle();
  if (wasRunning && !pipelineState.running) changed = true;
  if (changed) refreshPipelineUi();
}

function startPipelineFromDraft(): void {
  if (pipelineState.selectedAccountIds !== null && pipelineState.selectedAccountIds.size === 0) {
    showToast(bi("请至少勾选 1 个参与生产的账号", "Select at least one account in the pool"), true);
    return;
  }
  const prompts = parseBatchPrompts(pipelineState.rawPrompts, pipelineState.splitMode, pipelineState.repeatCount);
  if (prompts.length === 0) {
    showToast(bi("请先输入至少一条生产 Prompt", "Enter at least one prompt first"), true);
    return;
  }
  const newTasks = createPipelineTasks(prompts, pipelineState.nextTaskIndex);
  pipelineState.nextTaskIndex += newTasks.length;
  pipelineState.tasks = [...pipelineState.tasks, ...newTasks];
  pipelineState.running = true;
  pipelineState.paused = false;
  pipelineState.nextDispatchAllowedAtMs = 0;
  ensurePipelineTimer();
  render();
  void pipelineTick();
  showToast(bi(`生产线已启动：已加入 ${newTasks.length} 条任务排队派发`, `Pipeline started: ${newTasks.length} tasks queued`));
}

function renderSidebarPipelinePill(): string {
  if (pipelineState.tasks.length === 0) return "";
  const runningCount = pipelineState.tasks.filter((t) => t.status === "running" || t.status === "dispatching").length;
  const queuedCount = pipelineState.tasks.filter((t) => t.status === "queued" || t.status === "requeued").length;
  const doneCount = pipelineState.tasks.filter((t) => t.status === "done").length;
  const failedCount = pipelineState.tasks.filter((t) => t.status === "failed").length;
  const canceledCount = pipelineState.tasks.filter((t) => t.status === "canceled").length;
  const total = pipelineState.tasks.length;
  const isActive = pipelineState.running && (runningCount > 0 || queuedCount > 0);
  let label = bi(`生产线已完成 · ${doneCount}/${total} · 点击收割`, `Pipeline finished · ${doneCount}/${total} · View`);
  if (isActive && pipelineState.paused) {
    label = bi(`生产线已暂停 · ${doneCount}/${total} 完成`, `Pipeline paused · ${doneCount}/${total} done`);
  } else if (isActive) {
    label = bi(`生产线运行中 · ${doneCount}/${total} 完成（${runningCount} 进行中）`, `Pipeline running · ${doneCount}/${total} done (${runningCount} active)`);
  } else if (canceledCount > 0 && doneCount === 0) {
    label = bi(`生产线已停止 · ${canceledCount} 条已取消`, `Pipeline stopped · ${canceledCount} canceled`);
  } else if (failedCount > 0) {
    label = bi(`生产线结束 · ${doneCount}/${total} 完成（${failedCount} 失败）`, `Pipeline done · ${doneCount}/${total} (${failedCount} failed)`);
  }
  return `
    <button class="pipeline-pill ${isActive ? "active" : ""}" id="btn-open-pipeline-pill" title="${bi("点击打开多号生产线总控台", "Open Batch Production Pipeline")}">
      <span class="pipeline-pill-dot ${isActive && !pipelineState.paused ? "pulse" : ""}"></span>
      <span class="pipeline-pill-text">${esc(label)}</span>
    </button>
  `;
}

function recordRuntimeError(source: string, message: string): void {
  recentRuntimeErrors.push({ atMs: Date.now(), source, message: String(message || "").slice(0, 500) });
  if (recentRuntimeErrors.length > 25) recentRuntimeErrors.splice(0, recentRuntimeErrors.length - 25);
}

window.addEventListener("error", (ev) => {
  if (ev?.message) recordRuntimeError("window.error", ev.message);
});
window.addEventListener("unhandledrejection", (ev) => {
  const reason = ev?.reason;
  const msg = reason instanceof Error ? reason.message : String(reason || "Unhandled rejection");
  recordRuntimeError("unhandledrejection", msg);
});

const RESTRICTED_ACCOUNTS_STORAGE_KEY = "muse.restrictedAccounts.v1";

function loadRestrictedAccounts(): RestrictedAccountMap {
  try {
    const raw = localStorage.getItem(RESTRICTED_ACCOUNTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: RestrictedAccountMap = {};
    for (const [id, entry] of Object.entries(parsed)) {
      if (entry && typeof entry === "object" && typeof (entry as { sinceMs?: unknown }).sinceMs === "number") {
        out[id] = {
          sinceMs: (entry as { sinceMs: number }).sinceMs,
          reason: String((entry as { reason?: unknown }).reason || ""),
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveRestrictedAccounts(map: RestrictedAccountMap): void {
  try {
    localStorage.setItem(RESTRICTED_ACCOUNTS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

function markAccountRestricted(accountId: string, reason: string): boolean {
  const cur = loadRestrictedAccounts();
  if (cur[accountId]) return false;
  cur[accountId] = { sinceMs: Date.now(), reason };
  saveRestrictedAccounts(cur);
  const alias = snapshot?.accounts.find((a) => a.id === accountId)?.alias || accountId;
  showToast(
    bi(
      `提醒：账号「${alias}」检测到官方受限/验证提示（不影响正常使用，建议打开页面确认）`,
      `Notice: Account "${alias}" showed a restriction notice (non-blocking; check the page)`
    ),
    true
  );
  return true;
}

function clearAccountRestricted(accountId: string): void {
  const cur = loadRestrictedAccounts();
  if (!cur[accountId]) return;
  delete cur[accountId];
  saveRestrictedAccounts(cur);
}

function scanSnapshotForRestrictions(next: ManagerSnapshot): void {
  const validIds = new Set(next.accounts.map((a) => a.id));
  const cur = loadRestrictedAccounts();
  let pruned = false;
  for (const id of Object.keys(cur)) {
    if (!validIds.has(id)) {
      delete cur[id];
      pruned = true;
    }
  }
  if (pruned) saveRestrictedAccounts(cur);

  const errs = next.accountErrors || [];
  if (errs.length === 0) return;
  for (const ae of errs) {
    const res = detectAccountRestrictionText(ae.message || "");
    if (res.restricted) {
      markAccountRestricted(
        ae.accountId,
        bi(res.reasonZh || "检测到官方账号受限提示", res.reasonEn || "Account restriction detected")
      );
    }
  }
}

function loadProxyChecks(): Record<string, ProxyCheckCacheEntry> {
  try {
    const raw = localStorage.getItem(PROXY_CHECKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, ProxyCheckCacheEntry>) : {};
  } catch {
    return {};
  }
}

function saveProxyCheckForAccount(accountId: string, entry: ProxyCheckCacheEntry | null): void {
  try {
    const map = loadProxyChecks();
    if (entry) map[accountId] = entry;
    else delete map[accountId];
    localStorage.setItem(PROXY_CHECKS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

async function runAction<T>(fn: () => Promise<T>, successMsg?: string): Promise<T | null> {
  try {
    const res = await fn();
    if (successMsg) showToast(successMsg, false);
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const cleanMsg = msg.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, "");
    recordRuntimeError("action", cleanMsg);
    showToast(cleanMsg, true);
    return null;
  }
}

function memberId(k: MemberKey): string {
  return `${k.kind}:${k.id}`;
}

function resolveMemberName(k: MemberKey): string {
  if (!snapshot) return k.id;
  if (k.kind === "muse") {
    return snapshot.accounts.find((a) => a.id === k.id)?.alias || "已删除 Muse 账号";
  }
  return snapshot.externalAgents.find((e) => e.id === k.id)?.name || "外部 Agent";
}

function getActiveGroup(): GroupChatRecord | null {
  if (!snapshot || !snapshot.activeGroupId) return null;
  return snapshot.groupChats.find((g) => g.id === snapshot!.activeGroupId) || null;
}

function getActiveAccount(): MuseAccountRecord | null {
  if (!snapshot || !snapshot.activeAccountId) return null;
  return snapshot.accounts.find((a) => a.id === snapshot!.activeAccountId) || null;
}

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDownloadSize(bytes?: number | null): string {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return "0 KB";
  if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

function summarizeDownloads(items: DownloadItemRecord[] | undefined) {
  const list = items || [];
  const active = list.filter((d) => d.status === "downloading");
  const done = list.filter((d) => d.status === "done");
  const received = active.reduce((acc, d) => acc + Math.max(0, d.receivedBytes || 0), 0);
  const total = active.reduce((acc, d) => acc + Math.max(0, d.totalBytes || 0), 0);
  const hasKnownTotal = active.length > 0 && active.every((d) => (d.totalBytes || 0) > 0) && total > 0;
  const pct = hasKnownTotal ? Math.max(2, Math.min(100, (received / total) * 100)) : 0;
  const metaText = hasKnownTotal
    ? `${formatDownloadSize(received)} / ${formatDownloadSize(total)}`
    : received > 0
      ? `${formatDownloadSize(received)}`
      : "准备中…";
  return { list, active, done, received, total, hasKnownTotal, pct, metaText };
}

function renderSidebarDownloadPill(): string {
  const summary = summarizeDownloads(snapshot?.downloads);
  if (summary.active.length > 0) {
    const label = `${summary.active.length} 个文件`;
    const pctNum = summary.hasKnownTotal ? Math.max(0, Math.min(100, Math.round(summary.pct))) : 38;
    const ringLabel = summary.hasKnownTotal ? `${pctNum}%` : "↓";
    return `
      <button class="dl-pill is-active" id="btn-open-downloads-modal" style="--dl-pct:${pctNum}" title="查看下载进度与文件">
        <span class="dl-pill-rail-ring" data-dl-pill-ring="1">${ringLabel}</span>
        <span class="dl-pill-count">${esc(label)}</span>
        <span class="dl-pill-meta" data-dl-pill-meta="1">${esc(summary.metaText)}</span>
        <span class="dl-pill-chev" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
        </span>
        <span class="dl-pill-track">
          <span class="dl-pill-fill ${summary.hasKnownTotal ? "" : "indeterminate"}" data-dl-pill-bar="1" style="width:${summary.hasKnownTotal ? summary.pct.toFixed(1) : "38"}%"></span>
        </span>
      </button>
    `;
  }
  if (summary.done.length > 0) {
    const latest = summary.done[0];
    return `
      <button class="dl-pill done" id="btn-open-downloads-modal" title="${esc(bi(`已保存 ${summary.done.length} 个文件：${latest.filename}（点击查看）`, `Saved ${summary.done.length} file(s): ${latest.filename}`))}">
        <span class="dl-pill-rail-ring" aria-hidden="true">✓</span>
        <span class="dl-pill-dot"></span>
        <span class="dl-pill-count">已保存 ${summary.done.length} 个</span>
        <span class="dl-pill-meta">${esc(latest.filename)}</span>
        <span class="dl-pill-chev" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
        </span>
        <span class="dl-pill-track">
          <span class="dl-pill-fill done" style="width:100%"></span>
        </span>
      </button>
    `;
  }
  return "";
}

function sectionHasSidebar(sec: AppSection): boolean {
  return sec === "accounts" || sec === "groups" || sec === "skills_plugins";
}

// ------------------------------------------------------------------ Unified Top Bar

let usageRange: UsageRange = "24h";
let usageDetailTab: "breakdown" | "time" = "breakdown";

function renderTopBar(): string {
  if (!snapshot) return "";
  if (miniMode) {
    const chips = snapshot.accounts
      .map((acc) => {
        const active = acc.id === snapshot?.activeAccountId;
        const avHtml = acc.avatarUrl
          ? `<img src="${esc(acc.avatarUrl)}" alt="" />`
          : esc((acc.alias || "M").slice(0, 1).toUpperCase());
        return `
          <button class="mini-acc-chip ${active ? "active" : ""}" data-mini-select-acc="${esc(acc.id)}" data-no-drag="1" title="${esc(acc.alias)}">
            <span class="mini-acc-av" style="${acc.avatarUrl ? "" : `background:${avatarGradientFor(acc.id)}`}">${avHtml}</span>
            <span>${esc(acc.alias.slice(0, 10))}</span>
          </button>
        `;
      })
      .join("");
    return `
      <header class="topbar mini-topbar" data-window-drag="1">
        <div class="topbar-left" style="gap:6px;flex:1;min-width:0">
          <div class="mini-acc-rail" data-no-drag="1">${chips}</div>
        </div>
        <div class="topbar-right" style="gap:4px">
          <button class="top-icon-btn" id="btn-toggle-mini-mode" data-no-drag="1" title="${t("miniExpand", languagePref)} (${modKeyLabel()}M)">${ICO.layout}</button>
        </div>
      </header>
    `;
  }
  const sec = snapshot.activeSection;
  const isDark = document.documentElement.dataset.theme === "dark";
  const hasSidebar = sectionHasSidebar(sec);
  const upd = snapshot.updateState;

  let updateBtnHtml = `<button class="version-pill" id="btn-open-update-modal" data-no-drag="1" title="${bi("查看版本更新、本版新功能与 GitHub 仓库", "Check updates, what's new & GitHub repo")}">v${esc(snapshot.appVersion)}</button>`;
  if (upd?.status === "downloading" || upd?.status === "installing") {
    const pct = Math.round((upd.progress || 0) * 100);
    updateBtnHtml = `<button class="update-pill" id="btn-open-update-modal" data-no-drag="1">${ICO.download} ${t("updating", languagePref)} ${pct}%</button>`;
  } else if (upd?.hasUpdate && upd.latestVersion) {
    updateBtnHtml = `<button class="update-pill pulse" id="btn-open-update-modal" data-no-drag="1" title="${bi("发现新版本，点击查看并自动更新", "New version available")}">${ICO.sparkles} ${t("updatePrefix", languagePref)} v${esc(upd.latestVersion)}</button>`;
  }

  let primaryCta = `<button class="btn sm primary" id="btn-top-primary-cta" data-no-drag="1">${ICO.plus} ${t("addAccount", languagePref)}</button>`;
  if (sec === "groups") {
    primaryCta = `<button class="btn sm primary" id="btn-top-primary-cta" data-no-drag="1">${ICO.plus} ${t("newGroup", languagePref)}</button>`;
  } else if (sec === "skills_plugins") {
    primaryCta =
      skillsTab === "skills"
        ? `<button class="btn sm primary" id="btn-top-primary-cta" data-no-drag="1">${ICO.plus} ${t("newSkill", languagePref)}</button>`
        : skillsTab === "plugins"
          ? `<button class="btn sm primary" id="btn-top-primary-cta" data-no-drag="1">${ICO.plus} ${t("installPlugin", languagePref)}</button>`
          : `<button class="btn sm primary" id="btn-top-primary-cta" data-no-drag="1">${ICO.refresh} ${bi("盘点当前账号", "Audit Active Account")}</button>`;
  } else if (sec === "muse_code") {
    primaryCta = `<button class="btn sm primary" id="btn-top-primary-cta" data-no-drag="1">${ICO.plus} ${bi("新增供应商", "Add Provider")}</button>`;
  } else if (sec === "sync" || sec === "settings" || sec === "usage") {
    primaryCta = `<button class="btn sm" id="btn-back-workspace" data-no-drag="1">${t("backWorkspace", languagePref)}</button>`;
  }

  const pendingAuthIds = new Set(
    (snapshot.accountBotStates || []).filter((b) => b.status === "needs_auth").map((b) => b.accountId)
  );
  const pendingAuthCount = snapshot.accounts.filter((a) => pendingAuthIds.has(a.id)).length;

  return `
    <header class="topbar" data-window-drag="1">
      <div class="topbar-left">
        ${
          hasSidebar
            ? `<button class="top-icon-btn ${sidebarCollapsed ? "" : "active"} ${sidebarCollapsed && pendingAuthCount > 0 ? "has-alert-dot" : ""}" id="btn-toggle-sidebar" data-no-drag="1" title="${pendingAuthCount > 0 ? `有 ${pendingAuthCount} 个账号等待确认，展开侧栏查看` : `展开 / 收起侧栏 (${modKeyLabel()}\\)`}">${ICO.sidebar}</button>`
            : ""
        }
        ${
          sec === "accounts" && snapshot.accounts.length > 0
            ? `<button class="top-icon-btn ${hideAccountSubbar || hidePromptBar ? "active" : ""}" id="btn-toggle-account-bars" data-no-drag="1" title="${bi(
                hideAccountSubbar && hidePromptBar
                  ? "展开账号工具栏与常用指令栏"
                  : "一键收起账号工具栏与常用指令栏（释放聊天空间）",
                hideAccountSubbar && hidePromptBar
                  ? "Show account toolbar & quick prompts"
                  : "Hide account toolbar & quick prompts for more chat space"
              )}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${
                hideAccountSubbar && hidePromptBar
                  ? `<polyline points="6 9 12 15 18 9"/>`
                  : `<polyline points="18 15 12 9 6 15"/>`
              }</svg></button>`
            : ""
        }
        <div class="brand-pill">
          <div class="brand-mark">${BRAND_LOGO_SVG}</div>
          <span class="brand-name">Muse Switcher</span>
        </div>
        ${updateBtnHtml}
      </div>

      <nav class="topbar-nav ${navDrawerExpanded ? "expanded" : ""}" id="topbar-nav-drawer" data-no-drag="1">
        ${(() => {
          const isMainSec = sec === "accounts" || sec === "groups" || sec === "skills_plugins" || sec === "muse_code";
          const chevSvg = `<span class="nav-drawer-chev" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="7 8 3 12 7 16"/><polyline points="17 8 21 12 17 16"/></svg></span>`;
          const collapseSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 8 8 12 4 16"/><polyline points="20 8 16 12 20 16"/></svg>`;
          return `
        <button class="nav-pill ${sec === "accounts" ? "active" : !isMainSec ? "drawer-fallback" : ""}" data-nav="accounts" title="${bi("多账号工作台（右侧 >< 按钮可收起模块栏）", "Accounts workspace (use >< on the right to collapse)")}">
          ${ICO.layers}
          <span>${t("navAccounts", languagePref)}</span>
          ${
            pendingAuthCount > 0
              ? `<span class="nav-alert-pill" title="${bi(`${pendingAuthCount} 个账号等待确认/批准`, `${pendingAuthCount} account(s) awaiting approval`)}">${t("pendingApprovalCount", languagePref)} ${pendingAuthCount}</span>`
              : snapshot.accounts.length > 0
                ? `<span class="nav-count">${snapshot.accounts.length}</span>`
                : ""
          }
          ${chevSvg}
        </button>
        <button class="nav-pill ${sec === "groups" ? "active" : ""}" data-nav="groups" title="${bi("AI 群聊室 · 点击切换（收起态点击展开）", "AI Group Chat · click to switch (or expand when collapsed)")}">
          ${ICO.groups}
          <span>${t("navGroups", languagePref)}</span>
          ${snapshot.groupChats.length > 0 ? `<span class="nav-count">${snapshot.groupChats.length}</span>` : ""}
          ${chevSvg}
        </button>
        <button class="nav-pill ${sec === "skills_plugins" ? "active" : ""}" data-nav="skills_plugins" title="${bi("技能与插件 · 点击切换（收起态点击展开）", "Skills & Plugins · click to switch (or expand when collapsed)")}">
          ${ICO.puzzle}
          <span>${t("navSkills", languagePref)}</span>
          ${chevSvg}
        </button>
        <button class="nav-pill ${sec === "muse_code" ? "active" : ""}" data-nav="muse_code" title="${bi("Muse Code · 点击切换（收起态点击展开）", "Muse Code · click to switch (or expand when collapsed)")}">
          ${ICO.terminal}
          <span>Muse Code</span>
          ${(snapshot.museCodeProviders?.length ?? 0) > 0 ? `<span class="nav-count">${snapshot.museCodeProviders!.length}</span>` : ""}
          ${chevSvg}
        </button>
        <button type="button" class="nav-drawer-collapse-btn" id="btn-nav-drawer-collapse" title="${bi("收起模块栏", "Collapse module bar")}" aria-label="${bi("收起模块栏", "Collapse module bar")}">${collapseSvg}</button>
          `;
        })()}
      </nav>

      <div class="topbar-right">
        <div class="topbar-tools-wrap" data-no-drag="1">
          <button type="button" class="topbar-tools-btn ${topbarToolsMenuOpen ? "open " : ""}${topbarToolsMenuOpen || isSplitViewActive() || sec === "usage" || sec === "sync" ? "active" : ""} ${snapshot.relayState?.running ? "has-online-dot" : ""}" id="btn-topbar-tools-menu" aria-expanded="${topbarToolsMenuOpen ? "true" : "false"}" title="${bi("分屏、用量统计、定时任务、迷你窗、手机互联与备份迁移", "Split view, usage, tasks, mini mode, mobile relay & backup")}">
            ${ICO.wrench}
            <span>${bi("工具", "Tools")}</span>
            <span class="topbar-tools-chev">▾</span>
          </button>
          <div class="topbar-tools-popover ${topbarToolsMenuOpen ? "open" : ""}" id="topbar-tools-popover">
            ${
              snapshot.accounts.length > 1
                ? `<button type="button" class="tools-menu-item ${isSplitViewActive() ? "active" : ""}" id="btn-toggle-split-view">
                    <span class="tools-menu-ico">${ICO.columns}</span>
                    <span class="tools-menu-label">${bi("双号分屏对照", "Split View")}</span>
                    <span class="tools-menu-hint">${modKeyLabel()}⇧\\</span>
                  </button>`
                : ""
            }
            <button type="button" class="tools-menu-item ${sec === "usage" ? "active" : ""}" data-nav="usage">
              <span class="tools-menu-ico">${ICO.chart}</span>
              <span class="tools-menu-label">${bi("用量统计看板", "Usage Analytics")}</span>
            </button>
            <button type="button" class="tools-menu-item" id="btn-open-tasks-modal">
              <span class="tools-menu-ico">${ICO.calendar}</span>
              <span class="tools-menu-label">${t("tasksTitle", languagePref)}</span>
            </button>
            <button type="button" class="tools-menu-item" id="btn-toggle-mini-mode">
              <span class="tools-menu-ico">${ICO.miniWin}</span>
              <span class="tools-menu-label">${usesCtrlShortcuts() ? t("miniModeTitle", languagePref).replace("⌘", "Ctrl+") : t("miniModeTitle", languagePref)}</span>
            </button>
            <button type="button" class="tools-menu-item ${snapshot.relayState?.running ? "active" : ""}" id="btn-open-relay-modal">
              <span class="tools-menu-ico">${ICO.phone}</span>
              <span class="tools-menu-label">${bi("手机互联", "Mobile Relay")}</span>
              ${snapshot.relayState?.running ? `<span class="badge ok">${bi("运行中", "Live")}</span>` : ""}
            </button>
            <button type="button" class="tools-menu-item ${sec === "sync" ? "active" : ""}" data-nav="sync">
              <span class="tools-menu-ico">${ICO.sync}</span>
              <span class="tools-menu-label">${bi("跨设备备份与迁移", "Backup & Migrate")}</span>
            </button>
            ${
              privacyPin
                ? `<button type="button" class="tools-menu-item" id="btn-lock-now">
                    <span class="tools-menu-ico">${ICO.lock}</span>
                    <span class="tools-menu-label">${t("settingsPinLockNow", languagePref)}</span>
                  </button>`
                : ""
            }
          </div>
        </div>
        <button class="top-icon-btn ${sec === "settings" ? "active" : ""}" data-nav="settings" data-no-drag="1" title="偏好设置与检查更新">${ICO.settings}</button>
        <button class="top-icon-btn top-lang-btn" id="btn-toggle-lang" data-no-drag="1" data-no-i18n="1" title="${langToggleButtonTitle()}">${langToggleButtonLabel()}</button>
        <button class="top-icon-btn" id="btn-toggle-theme" data-no-drag="1" title="切换深浅色主题">${isDark ? ICO.sun : ICO.moon}</button>
        <div class="top-divider"></div>
        ${primaryCta}
      </div>
    </header>
  `;
}

// ------------------------------------------------------------------ Sidebar

let draggedAccountId: string | null = null;

function formatAccountShortcutBadge(idx: number): string {
  if (idx < 9) return `${modKeyLabel()}${idx + 1}`;
  if (idx === 9) return `${modKeyLabel()}0`;
  if (idx < 19) return `${usesCtrlShortcuts() ? "Ctrl+Alt+" : "⌥⌘"}${idx - 9}`;
  if (idx === 19) return `${usesCtrlShortcuts() ? "Ctrl+Alt+" : "⌥⌘"}0`;
  return `#${idx + 1}`;
}

function renderAccountCard(
  acc: MuseAccountRecord,
  idx: number,
  videoCooldowns: VideoCooldownMap = {},
  allChecks: Record<string, ProxyCheckCacheEntry> = loadProxyChecks(),
  restrictedMap: RestrictedAccountMap = loadRestrictedAccounts()
): string {
  if (!snapshot) return "";
  const isActive = snapshot.activeAccountId === acc.id;
  const isWarm = snapshot.warmAccountIds.includes(acc.id);
  const isSyncing = (snapshot.syncingAccountIds || []).includes(acc.id);
  const pageErr = snapshot.accountErrors.find((e) => e.accountId === acc.id);
  const botState = (snapshot.accountBotStates || []).find((b) => b.accountId === acc.id)?.status || "idle";
  const statusCls = pageErr
    ? "err"
    : acc.authState === "logged_out"
      ? "err"
      : botState === "needs_auth"
        ? "warn pulse"
        : botState === "working"
          ? "working pulse"
          : acc.authState === "authenticated"
            ? isWarm
              ? "ok warm-pulse"
              : "ok"
            : "warn";
  const expiry = formatRemainingExpiry(acc.cookieExpiresAtMs, acc.cookieSessionOnly);
  const uiLocaleForAcc = resolvedUiLang();
  const quotaHoverTip = buildQuotaHoverTooltip(acc, uiLocaleForAcc);
  const initial = (acc.alias || "M").slice(0, 1).toUpperCase();
  const grad = avatarGradientFor(acc.id || acc.alias);
  const railQuotaPct = (() => {
    if (acc.authState === "logged_out" || pageErr) return 100;
    const d = acc.quotaDetail;
    if (!d) return 0;
    const p = typeof d.planUsedPercent === "number" ? d.planUsedPercent : null;
    const e = typeof d.extraUsedPercent === "number" ? d.extraUsedPercent : null;
    if (p !== null && p >= 100 && e !== null) return Math.min(100, Math.max(0, e));
    return p !== null ? Math.min(100, Math.max(0, p)) : 0;
  })();
  const railRingColor =
    acc.authState === "logged_out" || pageErr || railQuotaPct >= 95
      ? "#ef4444"
      : railQuotaPct >= 80
        ? "#f59e0b"
        : railQuotaPct >= 55
          ? "#3b82f6"
          : "#10b981";
  const railRingStyle = `--ring-pct:${railQuotaPct};--ring-color:${railRingColor}`;
  const railShortcutNum = idx < 9 ? String(idx + 1) : idx === 9 ? "0" : "";

  let quotaHtml = "";
  if (acc.quotaDetail) {
    const d = acc.quotaDetail;
    const pct = d.planUsedPercent ?? 0;
    const fillCls = pct >= 95 ? "danger" : pct >= 80 ? "warn" : "";
    const extraPct = typeof d.extraUsedPercent === "number" ? d.extraUsedPercent : null;
    const extraFillCls = extraPct !== null ? (extraPct >= 95 ? "danger" : extraPct >= 80 ? "warn" : "") : "";
    quotaHtml = `
      <div class="quota-box"${quotaHoverTip ? ` title="${esc(quotaHoverTip)}"` : ""}>
        <div class="quota-row">
          <span class="quota-label">${esc(d.planLabel)}</span>
          <strong class="quota-val">${esc(d.planValue)}</strong>
        </div>
        ${
          typeof d.planUsedPercent === "number"
            ? `<div class="quota-bar"><div class="quota-fill ${fillCls}" style="width:${pct}%"></div></div>`
            : ""
        }
        ${d.planSubtext ? `<div class="quota-row"><span style="color:var(--text-muted)">${esc(d.planSubtext)}</span></div>` : ""}
        ${
          d.extraLabel
            ? `<div class="quota-row quota-row-extra">
                <span class="quota-label">${esc(d.extraLabel)}</span>
                <strong class="quota-val">${esc(d.extraValue || "")}</strong>
              </div>
              ${extraPct !== null ? `<div class="quota-bar"><div class="quota-fill ${extraFillCls}" style="width:${extraPct}%"></div></div>` : ""}`
            : ""
        }
      </div>
    `;
  } else if (acc.quotaText && acc.quotaText !== "正在同步额度…") {
    quotaHtml = `<div class="quota-box"><div class="quota-row"><span>额度</span><strong>${esc(acc.quotaText)}</strong></div></div>`;
  } else if (isSyncing && acc.authState !== "logged_out") {
    quotaHtml = `<div class="quota-box"><div class="quota-row"><span style="color:var(--text-muted)">正在同步额度与状态…</span></div><div class="quota-bar"><div class="quota-fill syncing" style="width:45%"></div></div></div>`;
  }

  // Only the currently active account is expanded; prewarmed background accounts stay cleanly collapsed
  const isExpanded = isActive;
  const subText =
    acc.email ||
    acc.note ||
    (acc.authState === "authenticated"
      ? isSyncing
        ? "已登录 · 正在同步邮箱与额度…"
        : "已登录（点邮箱图标识别）"
      : "待登录");

  if (!isExpanded) {
    let compactBarPct: number | null = null;
    let compactBarCls = "";
    let compactQuotaLabel = "";
    if (acc.authState === "logged_out") {
      compactQuotaLabel = "未登录";
    } else if (pageErr) {
      compactQuotaLabel = "状态异常";
    } else if (acc.quotaDetail) {
      const d = acc.quotaDetail;
      const pPct = typeof d.planUsedPercent === "number" ? d.planUsedPercent : null;
      const ePct = typeof d.extraUsedPercent === "number" ? d.extraUsedPercent : null;
      const safePlanLabel = d.planLabel || bi("基础额度", "Plan");
      if (pPct !== null && pPct >= 100 && ePct !== null) {
        compactBarPct = ePct;
        compactBarCls = ePct >= 95 ? "danger" : ePct >= 80 ? "warn" : "";
        compactQuotaLabel = `基础已满 · 额外 ${ePct}%`;
      } else if (pPct !== null) {
        compactBarPct = pPct;
        compactBarCls = pPct >= 95 ? "danger" : pPct >= 80 ? "warn" : "";
        compactQuotaLabel = `${safePlanLabel} ${pPct}%`;
      } else {
        compactQuotaLabel = d.planValue || safePlanLabel;
      }
    } else if (isSyncing) {
      compactQuotaLabel = "同步额度中…";
    } else if (acc.quotaText && acc.quotaText !== "正在同步额度…") {
      compactQuotaLabel = acc.quotaText;
    } else {
      compactQuotaLabel = acc.email || "点击切换";
    }

    const compactExpiry =
      acc.authState !== "logged_out"
        ? expiry.text.replace(/^剩余\s*/, "")
        : "未登录";

    const needsAuth = botState === "needs_auth";
    const isUnread = !isActive && unreadAccountIds.has(acc.id);
    const compactTitle = `${acc.email || acc.alias}${
      needsAuth
        ? bi(" · 等待确认 / 批准，点击前往", " · Awaiting approval, click to open")
        : isUnread
          ? bi(" · 有未读新回复，点击查看", " · Unread reply, click to view")
          : isWarm
            ? bi(" · 已后台预热，点击秒切", " · Pre-warmed, click for instant switch")
            : ""
    }`;
    const warmPill =
      needsAuth
        ? `<span class="compact-warm-pill warn pulse-badge">待确认</span>`
        : botState === "working"
          ? `<span class="compact-warm-pill working">工作中</span>`
          : isUnread
            ? `<span class="compact-warm-pill unread" title="后台有未读新回复，点击查看">未读</span>`
            : isWarm
              ? `<span class="compact-warm-pill" title="已后台预热，点击即可秒切">秒切</span>`
              : "";
    const pinBadge = acc.pinned ? `<span class="acc-pin-badge" title="已置顶">${ICO.pin}</span>` : "";
    const vidCd = videoCooldowns[acc.id];
    const vidCdPill =
      vidCd && vidCd.untilMs > Date.now()
        ? `<span class="compact-warm-pill warn" title="${esc(bi(`视频额度冷却中，剩余 ${formatVideoCooldownRemaining(vidCd.untilMs, "zh-CN")}`, `Video quota cooldown (${formatVideoCooldownRemaining(vidCd.untilMs, "en-US")} left)`))}">${bi("视频冷却", "Vid CD")}</span>`
        : "";
    const tagPills =
      acc.tags && acc.tags.length > 0
        ? `<div class="acc-tag-row compact">${acc.tags.slice(0, 3).map((t) => `<span class="acc-tag-pill">${esc(t)}</span>`).join("")}</div>`
        : "";

    return `
      <div class="acc-card compact ${isWarm ? "warm-ready" : ""} ${acc.pinned ? "pinned" : ""} ${needsAuth ? "needs-auth" : ""} ${isUnread ? "has-unread" : ""}" data-select-account="${esc(acc.id)}" draggable="true" title="${esc(compactTitle)}">
        <div class="acc-head">
          <div class="acc-avatar-wrap" style="${railRingStyle}">
            <div class="acc-avatar compact ${acc.avatarUrl ? "has-photo" : ""}" style="${acc.avatarUrl ? "" : `background:${grad}`}">
              ${acc.avatarUrl ? `<img src="${esc(acc.avatarUrl)}" alt="" draggable="false" />` : esc(initial)}
            </div>
            <span class="acc-status-ring ${statusCls}"></span>
            ${isUnread && !needsAuth ? `<span class="acc-unread-dot" title="有未读新回复"></span>` : ""}
            ${railShortcutNum ? `<span class="rail-kbd-mini">${railShortcutNum}</span>` : ""}
          </div>
          <div class="acc-main">
            <div class="acc-name-row">
              ${pinBadge}
              <span class="acc-name">${esc(acc.alias)}</span>
              ${warmPill}
              ${vidCdPill}
              <span class="compact-expiry ${expiry.tone}">${esc(compactExpiry)}</span>
              <span class="kbd">${formatAccountShortcutBadge(idx)}</span>
            </div>
            ${
              needsAuth
                ? `<div class="compact-auth-hint">等待确认 / 批准 · 点击前往处理</div>`
                : `<div class="compact-quota-row"${quotaHoverTip ? ` title="${esc(quotaHoverTip)}"` : ""}>
                    ${
                      isSyncing && compactBarPct === null
                        ? `<div class="quota-bar compact"><div class="quota-fill syncing" style="width:45%"></div></div>`
                        : compactBarPct !== null
                          ? `<div class="quota-bar compact"><div class="quota-fill ${compactBarCls}" style="width:${compactBarPct}%"></div></div>`
                          : ""
                    }
                    <span class="compact-quota-text ${pageErr || acc.authState === "logged_out" ? "danger" : ""}">${esc(compactQuotaLabel)}</span>
                  </div>`
            }
            ${tagPills}
          </div>
        </div>
      </div>
    `;
  }

  return `
    <div class="acc-card ${isActive ? "active" : ""} ${acc.pinned ? "pinned" : ""} ${botState === "needs_auth" ? "needs-auth" : ""}" data-select-account="${esc(acc.id)}" draggable="true">
      <div class="acc-head">
        <div class="acc-avatar-wrap" style="${railRingStyle}">
          <div class="acc-avatar ${acc.avatarUrl ? "has-photo" : ""}" style="${acc.avatarUrl ? "" : `background:${grad}`}">
            ${acc.avatarUrl ? `<img src="${esc(acc.avatarUrl)}" alt="" draggable="false" />` : esc(initial)}
          </div>
          <span class="acc-status-ring ${statusCls}" title="${esc(pageErr?.message || (botState === "working" ? "Muse Bot 工作中" : botState === "needs_auth" ? "等待授权确认" : acc.authState))}"></span>
          ${railShortcutNum ? `<span class="rail-kbd-mini">${railShortcutNum}</span>` : ""}
        </div>
        <div class="acc-main">
          <div class="acc-name-row">
            ${acc.pinned ? `<span class="acc-pin-badge" title="已置顶">${ICO.pin}</span>` : ""}
            <span class="acc-name">${esc(acc.alias)}</span>
            <span class="kbd">${formatAccountShortcutBadge(idx)}</span>
          </div>
          <div class="acc-sub">${esc(subText)}</div>
        </div>
      </div>

      ${pageErr ? `<div class="msg-err">${esc(pageErr.message)}</div>` : ""}
      ${quotaHtml}

      <div class="acc-meta-row">
        ${acc.authState !== "logged_out" ? `<span class="badge ${expiry.tone}">${esc(expiry.text)}</span>` : `<span class="badge danger">未登录</span>`}
        ${(() => {
          if (!acc.proxyUrl) return "";
          const normKey = normalizeProxyInput(acc.proxyUrl);
          const cached = allChecks[acc.id];
          const baseBadge = `<span class="badge muted" title="${esc(maskProxyUrl(acc.proxyUrl))}">${bi("独立代理", "Proxy")}</span>`;
          let html = baseBadge;
          if (cached && cached.proxyKey === normKey && (cached.exitIp || cached.ok)) {
            const info = formatProxyCheckBadge(cached, uiLocaleForAcc);
            html += `<span class="badge ${info.stale ? "muted proxy-check-badge stale" : "ok proxy-check-badge"}" title="${esc(info.title)}">${esc(info.label)}</span>`;
          }
          const alertMode: ProxyConflictAlertMode = snapshot?.settings.proxyConflictAlertMode ?? "soft";
          if (alertMode !== "off" && snapshot) {
            const nowMs = Date.now();
            const curFresh = getFreshVerifiedExitInfo(cached, normKey, nowMs);
            const curExitIp = curFresh?.exitIp || "";
            const sameIpPeers: string[] = [];
            const sameProxyPeers: string[] = [];
            for (const other of snapshot.accounts) {
              if (other.id === acc.id) continue;
              const otherNorm = normalizeProxyInput(other.proxyUrl || "");
              const otherFresh = getFreshVerifiedExitInfo(allChecks[other.id], otherNorm, nowMs);
              const otherIp = otherFresh?.exitIp || "";
              if (curExitIp && otherIp && curExitIp === otherIp) {
                sameIpPeers.push(other.alias);
              } else if (normKey && otherNorm && otherNorm === normKey) {
                // Skip same-proxy conflict if both accounts have fresh, verified distinct exit IPs (rotating pool)
                if (curExitIp && otherIp && curExitIp !== otherIp) continue;
                sameProxyPeers.push(other.alias);
              }
            }
            const totalPeers = sameIpPeers.length + sameProxyPeers.length;
            if (totalPeers > 0) {
              const tone = alertMode === "strict" ? "danger" : "warn";
              const label =
                sameIpPeers.length > 0
                  ? bi(`同出口 IP (${sameIpPeers.length + 1})`, `Same IP (${sameIpPeers.length + 1})`)
                  : bi(`同代理 (${sameProxyPeers.length + 1})`, `Same Proxy (${sameProxyPeers.length + 1})`);
              const tipParts: string[] = [];
              if (sameIpPeers.length > 0) {
                tipParts.push(
                  bi(
                    `与「${sameIpPeers.join("、")}」共享出口 IP ${curExitIp}`,
                    `Shares exit IP ${curExitIp} with ${sameIpPeers.join(", ")}`
                  )
                );
              }
              if (sameProxyPeers.length > 0) {
                tipParts.push(
                  bi(
                    `与「${sameProxyPeers.join("、")}」配置了相同代理`,
                    `Shares proxy URL with ${sameProxyPeers.join(", ")}`
                  )
                );
              }
              const tip = `${tipParts.join("；")}（${bi("可在设置调整或关闭", "configurable in Settings")}）`;
              html += `<span class="badge ${tone}" title="${esc(tip)}">${esc(label)}</span>`;
            }
          }
          return html;
        })()}
        ${botState === "working" ? `<span class="badge">工作中</span>` : botState === "needs_auth" ? `<span class="badge warn">待授权</span>` : isWarm ? `<span class="badge ok" title="已后台预热，点击即可秒切">秒切</span>` : ""}
        ${isSyncing ? `<span class="badge muted">同步中</span>` : ""}
        ${(() => {
          const restricted = restrictedMap[acc.id];
          if (!restricted) return "";
          const tip = bi(
            `${restricted.reason || "检测到官方账号受限提示"} · 仅作提醒，不影响正常使用，点击可清除`,
            `${restricted.reason || "Account restriction detected"} · Reminder only; click to clear`
          );
          return `<button type="button" class="badge danger clickable" data-clear-restricted="${esc(acc.id)}" data-stop-prop="1" title="${esc(tip)}">${bi("受限提醒 ✕", "Notice ✕")}</button>`;
        })()}
        ${(() => {
          const vidCd = videoCooldowns[acc.id];
          if (!vidCd || vidCd.untilMs <= Date.now()) return "";
          const rem = formatVideoCooldownRemaining(vidCd.untilMs, uiLocaleForAcc);
          return `<span class="badge warn" title="${esc(bi("视频额度 7 天冷却中，生产线会自动跳过该号", "Video quota 7-day cooldown; skipped by pipeline"))}">${bi(`视频冷却 ${rem}`, `Vid CD ${rem}`)}</span>`;
        })()}
        ${(acc.tags || []).map((t) => `<span class="acc-tag-pill">${esc(t)}</span>`).join("")}
      </div>

      <div class="acc-ops" data-stop-prop="1">
        <button class="btn xs ghost" data-edit-account="${esc(acc.id)}" title="账号设置 / 标签 / 代理 / Cookie">${ICO.sliders} 配置</button>
        <div class="spacer"></div>
        ${(() => {
          const inVidCd = isVideoCooldownActive(acc.id, videoCooldowns);
          return `<button class="icon-op ${inVidCd ? "active" : ""}" data-toggle-video-cooldown="${esc(acc.id)}" title="${esc(inVidCd ? bi("取消视频额度 7 天冷却标记", "Clear 7-day video quota cooldown") : bi("标记视频额度已满（7 天冷却，生产线自动跳过）", "Mark video quota depleted (7-day cooldown)"))}">${ICO.clock}</button>`;
        })()}
        <button class="icon-op ${acc.pinned ? "active" : ""}" data-pin-account="${esc(acc.id)}" title="${acc.pinned ? "取消置顶" : "置顶账号"}">${ICO.pin}</button>
        <button class="icon-op" data-copy-cookie="${esc(acc.id)}" title="复制 Cookie (Netscape)">${ICO.cookie}</button>
        <button class="icon-op" data-meta-center="${esc(acc.id)}" title="打开 Meta 账户中心识别邮箱">${ICO.mail}</button>
        <button class="icon-op" data-clear-account="${esc(acc.id)}" title="清理容器并重新登录">${ICO.logout}</button>
        <button class="icon-op danger" data-delete-account="${esc(acc.id)}" title="删除账号">${ICO.trash}</button>
      </div>
    </div>
  `;
}

const GITHUB_REPO_URL = "https://github.com/lucaisgrowing/muse-switcher";
const GITHUB_ISSUE_URL = "https://github.com/lucaisgrowing/muse-switcher/issues/new";
const WEBSITE_URL_ZH = "https://museswitcher.org/zh.html";
const WEBSITE_URL_EN = "https://museswitcher.org/";
const COMMUNITY_URL_ZH = "https://museswitcher.org/zh.html#community";
const COMMUNITY_URL_EN = "https://museswitcher.org/#community";

function renderSidebarCommunityBanner(): string {
  const siteUrl = isChineseUi() ? WEBSITE_URL_ZH : WEBSITE_URL_EN;
  const communityUrl = isChineseUi() ? COMMUNITY_URL_ZH : COMMUNITY_URL_EN;
  return `
    <div class="gh-dock">
      <button class="gh-dock-btn issue" data-open-url="${siteUrl}" title="${bi("访问 Muse Switcher 官网与生态推荐", "Visit Official Website")}">
        <span class="gh-dock-ico">${ICO.globe}</span>
        <span>${bi("官网", "Site")}</span>
      </button>
      <span class="gh-dock-sep"></span>
      <button class="gh-dock-btn issue" data-open-url="${communityUrl}" title="${bi("加入官方交流群（微信 / Telegram）", "Join Official Community Group")}">
        <span class="gh-dock-ico">${ICO.accounts}</span>
        <span>${bi("交流群", "Group")}</span>
      </button>
      <span class="gh-dock-sep"></span>
      <button class="gh-dock-btn star" data-open-url="${GITHUB_REPO_URL}" title="${bi("喜欢请在 GitHub 点个 Star", "Star on GitHub")}">
        <span class="gh-dock-ico">${ICO.github}</span>
        <span>Star</span>
      </button>
    </div>
  `;
}

function isWinPlatform(): boolean {
  return snapshot?.platform === "win32";
}

function isLinuxPlatform(): boolean {
  return snapshot?.platform === "linux";
}

/** Windows and Linux use Ctrl-based shortcuts; macOS uses ⌘. */
function usesCtrlShortcuts(): boolean {
  return isWinPlatform() || isLinuxPlatform();
}

let lastNativeLanguage: ResolvedLang | null = null;

/** Tells the Windows / Linux shell the UI language so the tray menu, toasts and folder pickers match. */
function syncNativeLanguage(lang: ResolvedLang): void {
  if (!usesCtrlShortcuts() || lastNativeLanguage === lang) return;
  lastNativeLanguage = lang;
  void api.setNativeLanguage(lang).catch(() => {
    lastNativeLanguage = null;
  });
}

function modKeyLabel(): string {
  return usesCtrlShortcuts() ? "Ctrl+" : "⌘";
}

function revealInFolderLabel(): string {
  if (isLinuxPlatform()) return "在文件管理器中显示";
  return isWinPlatform() ? "在资源管理器中显示" : "在访达中显示";
}

function isSlimRailCollapsed(): boolean {
  return Boolean(
    snapshot &&
      snapshot.activeSection === "accounts" &&
      snapshot.accounts.length > 0 &&
      sidebarRailMode &&
      !sidebarCollapsed &&
      !railHoverExpanded
  );
}

function renderSidebar(): string {
  if (!snapshot || !sectionHasSidebar(snapshot.activeSection)) return "";

  const hideSidebarNotice = sidebarCollapsed || miniMode || isSlimRailCollapsed();
  const showSnapshotNotice = snapshot.notice && snapshot.notice !== dismissedSnapshotNotice;
  const noticeHtml = hideSidebarNotice
    ? ""
    : localToast
      ? `<div class="notice-bar ${localToast.isError ? "error" : ""}">
          <span class="notice-bar-text">${esc(localToast.text)}</span>
          <button class="notice-bar-close" id="btn-dismiss-notice" title="关闭提示">${ICO.close}</button>
        </div>`
      : showSnapshotNotice
        ? `<div class="notice-bar">
            <span class="notice-bar-text">${esc(snapshot.notice!)}</span>
            <button class="notice-bar-close" id="btn-dismiss-notice" title="关闭提示">${ICO.close}</button>
          </div>`
        : "";

  const collapsedCls = sidebarCollapsed ? "collapsed" : "";

  if (snapshot.activeSection === "accounts") {
    const videoCooldowns = loadVideoCooldowns();
    const cooldownCount = snapshot.accounts.filter((a) => isVideoCooldownActive(a.id, videoCooldowns)).length;
    const allTags = Array.from(
      new Set(snapshot.accounts.flatMap((a) => a.tags || []).map((t) => t.trim()).filter(Boolean))
    );
    if (
      (selectedAccountTag === "__video_cooldown__" && cooldownCount === 0) ||
      (selectedAccountTag &&
        selectedAccountTag !== "__available__" &&
        selectedAccountTag !== "__video_cooldown__" &&
        !allTags.includes(selectedAccountTag))
    ) {
      selectedAccountTag = "";
    }
    const filterMode =
      selectedAccountTag === "__available__"
        ? "available"
        : selectedAccountTag === "__video_cooldown__"
          ? "video_cooldown"
          : selectedAccountTag
            ? `tag:${selectedAccountTag}`
            : "all";
    const allChecks = loadProxyChecks();
    const restrictedMap = loadRestrictedAccounts();
    const allowedIds = new Set(
      filterAccountsForSidebar(snapshot.accounts, accountSearch, filterMode, videoCooldowns, Date.now()).map((a) => a.id)
    );
    const filtered = snapshot.accounts
      .map((acc, idx) => ({ acc, idx }))
      .filter(({ acc }) => allowedIds.has(acc.id))
      .sort((a, b) => Number(Boolean(b.acc.pinned)) - Number(Boolean(a.acc.pinned)) || a.idx - b.idx);

    const tagBarHtml =
      allTags.length > 0 || cooldownCount > 0 || snapshot.accounts.length >= 4
        ? `<div class="tag-filter-row">
            <button class="tag-chip ${selectedAccountTag === "" ? "active" : ""}" data-filter-tag="">${bi("全部", "All")}</button>
            <button class="tag-chip ${selectedAccountTag === "__available__" ? "active" : ""}" data-filter-tag="__available__">${bi("可用", "Ready")}</button>
            ${
              cooldownCount > 0
                ? `<button class="tag-chip ${selectedAccountTag === "__video_cooldown__" ? "active" : ""}" data-filter-tag="__video_cooldown__">${bi(`冷却 ${cooldownCount}`, `CD ${cooldownCount}`)}</button>`
                : ""
            }
            ${allTags.map((t) => `<button class="tag-chip ${selectedAccountTag === t ? "active" : ""}" data-filter-tag="${esc(t)}">${esc(t)}</button>`).join("")}
          </div>`
        : "";

    const cards =
      snapshot.accounts.length === 0
        ? `<div class="hint-text" style="padding:18px 8px;text-align:center">暂无 Muse 账号。<br/>点击右上角「添加账号」开始使用。</div>`
        : filtered.length === 0
          ? `<div class="hint-text" style="padding:16px 8px;text-align:center">未找到匹配的账号。</div>`
          : filtered.map(({ acc, idx }) => renderAccountCard(acc, idx, videoCooldowns, allChecks, restrictedMap)).join("");

    const bgPendingAuth = snapshot.accounts.filter(
      (a) =>
        a.id !== snapshot!.activeAccountId &&
        (snapshot!.accountBotStates || []).some((b) => b.accountId === a.id && b.status === "needs_auth")
    );
    const pendingAuthBanner =
      bgPendingAuth.length > 0
        ? `<button class="auth-alert-banner" data-select-account="${esc(bgPendingAuth[0].id)}" title="点击立即切换到该账号处理确认">
            <span class="auth-alert-dot"></span>
            <span class="auth-alert-text">${
              bgPendingAuth.length === 1
                ? `「${esc(bgPendingAuth[0].alias)}」等待确认 / 批准`
                : `${bgPendingAuth.length} 个账号等待确认：${bgPendingAuth.slice(0, 2).map((a) => esc(a.alias)).join("、")}`
            }</span>
            <span class="auth-alert-go">前往 →</span>
          </button>`
        : "";

    const useRailMode = sidebarRailMode && snapshot.accounts.length > 0 && !sidebarCollapsed;
    const railDockTier =
      snapshot.accounts.length <= 5
        ? "rail-dock-3"
        : snapshot.accounts.length <= 8
          ? "rail-dock-2"
          : "rail-dock-1";
    const railCls = useRailMode
      ? `${railHoverExpanded ? "rail-mode rail-expanded" : "rail-mode"} ${railDockTier}`
      : "";

    return `
      <aside class="sidebar accounts-sidebar ${collapsedCls} ${railCls}" id="accounts-sidebar">
        <div class="sidebar-top">
          <div class="search-box">
            <span class="search-box-ico">${ICO.search}</span>
            <input class="search-input" id="account-search-input" placeholder="筛选账号 / 邮箱 / 标签…" value="${esc(accountSearch)}" />
          </div>
          <button class="icon-op ${pipelineState.running ? "active" : ""}" id="btn-open-pipeline" title="${bi("多号生产线（批量视频/内容队列派发）", "Batch Production Pipeline (Multi-Account Queue)")}">${ICO.pipeline}</button>
          <button class="icon-op" id="btn-refresh-all" title="刷新所有账号额度">${ICO.refresh}</button>
          <button class="icon-op ${!sidebarRailMode ? "active" : ""}" id="btn-toggle-rail-mode" title="${sidebarRailMode ? bi("固定展开宽栏", "Pin wide sidebar") : bi("切为悬停细轨抽屉（更省空间）", "Switch to slim hover rail")}">${ICO.pin}</button>
        </div>
        ${tagBarHtml}
        ${renderSidebarPipelinePill()}
        ${pendingAuthBanner}
        ${noticeHtml}
        <div class="sidebar-body">${cards}</div>
        ${renderSidebarDownloadPill()}
        ${renderSidebarCommunityBanner()}
        <div class="sidebar-foot">
          <span>${snapshot.accounts.length} 账号 · ${snapshot.warmAccountIds.length} 已预热</span>
          <button class="sidebar-foot-link" data-nav="sync" title="${bi("一键导出全部账号加密备份，迁移到另一台电脑", "Export encrypted backup of all accounts to migrate to another device")}">${ICO.sync} <em class="rail-hide-label">${bi("备份/迁移", "Backup")}</em></button>
        </div>
      </aside>
    `;
  }

  if (snapshot.activeSection === "groups") {
    const groupCards =
      snapshot.groupChats.length === 0
        ? `<div class="hint-text" style="padding:18px 8px;text-align:center">暂无群聊。<br/>将多个 Muse 账号或外部 Agent 拉入同一群聊协作。</div>`
        : snapshot.groupChats
            .map((g) => {
              const active = snapshot!.activeGroupId === g.id;
              const modeLabel =
                g.workflowMode === "commander"
                  ? bi("指挥官", "Commander")
                  : g.workflowMode === "review"
                    ? bi("评审流", "Review")
                    : g.workflowMode === "a2a_relay"
                      ? bi("A2A接力", "A2A")
                      : bi("并行", "Parallel");
              return `
                <div class="acc-card ${active ? "active" : ""}" data-select-group="${esc(g.id)}">
                  <div class="acc-name-row">
                    <span class="acc-name">${esc(g.name)}</span>
                    <span class="badge">${modeLabel}</span>
                    <span class="badge muted">${g.members.length}人</span>
                  </div>
                  <div class="acc-sub">${g.messages.length} 条消息 · ${g.sharedSkills.filter((s) => s.enabled).length} 技能已启用</div>
                  <div class="acc-ops" data-stop-prop="1">
                    <button class="btn xs ghost" data-edit-group="${esc(g.id)}">${ICO.edit} 成员</button>
                    <div class="spacer"></div>
                    <button class="icon-op danger" data-delete-group="${esc(g.id)}" title="删除群聊">${ICO.trash}</button>
                  </div>
                </div>
              `;
            })
            .join("");

    return `
      <aside class="sidebar ${collapsedCls}">
        <div class="sidebar-section-head">
          <span class="sidebar-section-title">群聊列表</span>
          <button class="btn xs" id="btn-manage-ext">${ICO.terminal} API/CLI (${snapshot.externalAgents.length})</button>
        </div>
        ${noticeHtml}
        <div class="sidebar-body">${groupCards}</div>
        ${renderSidebarDownloadPill()}
        <div class="sidebar-foot">
          <span>${snapshot.groupChats.length} 群聊 · ${snapshot.externalAgents.length} 外部成员</span>
        </div>
      </aside>
    `;
  }

  // skills_plugins
  const enabledSkills = snapshot.skills.filter((s) => s.enabled).length;
  const enabledPlugins = snapshot.plugins.filter((p) => p.enabled).length;
  return `
    <aside class="sidebar ${collapsedCls}">
      <div class="sidebar-section-head">
        <span class="sidebar-section-title">${bi("扩展分类", "Extensions")}</span>
      </div>
      ${noticeHtml}
      <div class="sidebar-body">
        <button class="sidebar-nav-item ${skillsTab === "skills" ? "active" : ""}" data-sp-tab="skills">
          <span class="sidebar-nav-left">${ICO.book}<span>${bi("Skill 技能库", "Skills Library")}</span></span>
          <span class="badge muted">${enabledSkills}/${snapshot.skills.length}</span>
        </button>
        <button class="sidebar-nav-item ${skillsTab === "sync_hub" ? "active" : ""}" data-sp-tab="sync_hub">
          <span class="sidebar-nav-left">${ICO.sync}<span>${bi("跨号能力同步", "Skill & MCP Sync")}</span></span>
          <span class="badge muted">${sharedCapabilities.length}</span>
        </button>
        <button class="sidebar-nav-item ${skillsTab === "plugins" ? "active" : ""}" data-sp-tab="plugins">
          <span class="sidebar-nav-left">${ICO.puzzle}<span>${bi("Muse 插件管理", "Plugins")}</span></span>
          <span class="badge muted">${enabledPlugins}/${snapshot.plugins.length}</span>
        </button>
        <div class="divider-h"></div>
        <span class="sidebar-section-title" style="padding:2px 4px">${bi("快捷操作", "Quick Actions")}</span>
        <button class="btn sm" id="btn-new-skill" style="justify-content:flex-start">${ICO.plus} ${bi("新建自定义 Skill", "New Custom Skill")}</button>
        <button class="btn sm" id="btn-import-skill-md" style="justify-content:flex-start">${ICO.fileText} ${bi("导入 SKILL.md 文件", "Import SKILL.md")}</button>
        <button class="btn sm" id="btn-scan-skill-dir" style="justify-content:flex-start">${ICO.folder} ${bi("扫描本地 Skills 目录", "Scan Local Folder")}</button>
        <button class="btn sm" id="btn-install-plugin" style="justify-content:flex-start">${ICO.zap} ${bi("安装自定义插件 JSON", "Install Plugin JSON")}</button>
        <button class="btn sm" id="btn-import-plugin-file" style="justify-content:flex-start">${ICO.upload} ${bi("从文件导入插件", "Import Plugin File")}</button>
        <div class="panel-card" style="margin-top:auto;padding:12px">
          <div class="panel-card-title" style="font-size:12px">${ICO.sparkles} ${bi("使用提示", "Tips")}</div>
          <div class="hint-text">
            ${bi(
              "• 在 Muse 输入框输入 <code>/slug</code> 可直接呼出 Skill 快捷补全。<br/>• 「跨号能力同步」可盘点当前号的 Skill/MCP 并一键同步给其他账号。",
              "• Type <code>/slug</code> in Muse composer for quick Skill autocomplete.<br/>• Use Skill & MCP Sync to audit one account and batch-sync to others."
            )}
          </div>
        </div>
      </div>
    </aside>
  `;
}

// ------------------------------------------------------------------ Stages

function renderAccountsStage(): string {
  const acc = getActiveAccount();
  if (!acc || !snapshot) {
    return `
      <main class="stage dotted">
        <div class="atelier-empty">
          <div class="atelier-card">
            <div class="atelier-left">
              <div class="atelier-emblem">${BRAND_LOGO_SVG}</div>
              <div class="atelier-kicker">${resolvedUiLang() === "ru-RU" ? (isWinPlatform() ? "MUSE SWITCHER · WINDOWS" : isLinuxPlatform() ? "MUSE SWITCHER · LINUX" : "MUSE SWITCHER · MACOS") : (isWinPlatform() ? "MUSE SWITCHER · WINDOWS NATIVE" : isLinuxPlatform() ? "MUSE SWITCHER · LINUX NATIVE" : "MUSE SWITCHER · MACOS NATIVE")}</div>
              <h2>在一个桌面里，<br/>并行驾驭多个 Muse</h2>
              <p>告别浏览器反复扫码与 Cookie 串号。为每个 Meta Muse 账号分配独立 WebKit 容器、独立代理与额度探测，同时支持多号群聊与 SKILL.md 扩展。</p>
              <div class="atelier-actions">
                <button class="btn primary" id="btn-empty-add">${ICO.plus} 登录或导入 Muse 账号</button>
                <button class="btn" id="btn-empty-legacy">${ICO.upload} 迁移旧版扩展备份</button>
              </div>
              <div class="hint-text" style="margin-top:4px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <span>当前版本 v${esc(snapshot?.appVersion || "1.6.8")}</span>
                <span>·</span>
                <button class="btn xs ghost" id="btn-empty-check-update" style="padding:1px 6px">检查更新</button>
                <span>·</span>
                <button class="btn xs ghost" data-open-url="${GITHUB_REPO_URL}" title="喜欢请在 GitHub 点个 Star" style="padding:1px 6px">${ICO.github} Star</button>
                <button class="btn xs ghost" data-open-url="${GITHUB_ISSUE_URL}" title="需要更多功能？请提 Issue" style="padding:1px 6px">${ICO.messageCircle} 反馈</button>
              </div>
            </div>
            <div class="atelier-right">
              <div class="atelier-steps">
                <div class="atelier-step">
                  <div class="step-num">01</div>
                  <div>
                    <strong>原生容器隔离</strong>
                    <span>每个账号独占独立 WKWebsiteDataStore、Cookie、代理与时区，无刷新秒切不串号。</span>
                  </div>
                </div>
                <div class="atelier-step">
                  <div class="step-num">02</div>
                  <div>
                    <strong>多号协同群聊</strong>
                    <span>将多个 Muse 与外部 API/CLI 拉入同一群聊，支持并行讨论、评审流与按额度智能选号。</span>
                  </div>
                </div>
                <div class="atelier-step">
                  <div class="step-num">03</div>
                  <div>
                    <strong>技能与插件工作流</strong>
                    <span>兼容标准 SKILL.md、页内 /slash 技能补全、工具权限自动审批与对话一键导出。</span>
                  </div>
                </div>
              </div>
              <div class="atelier-shortcuts">
                <span>快捷键：</span>
                <span class="kbd" style="margin-left:0">${modKeyLabel()}1–9 切号</span>
                <span class="kbd" style="margin-left:0">${modKeyLabel()}[ / ] 上下号</span>
                <span class="kbd" style="margin-left:0">${modKeyLabel()}\\ 侧栏</span>
              </div>
            </div>
          </div>
        </div>
      </main>
    `;
  }

  const enabledSkills = snapshot.skills.filter((s) => s.enabled && s.scope !== "group_chat");
  const skillOptions = enabledSkills
    .map((s) => `<option value="${esc(s.id)}">/${esc(s.slug)} · ${esc(s.name)}</option>`)
    .join("");
  const grad = avatarGradientFor(acc.id || acc.alias);
  const initial = (acc.alias || "M").slice(0, 1).toUpperCase();
  const hasMultipleAccounts = snapshot.accounts.length > 1;
  const planPct = acc.quotaDetail?.planUsedPercent ?? null;
  const isQuotaTight = planPct !== null && planPct >= 90;
  const quickPrompts = snapshot.quickPrompts || [];

  const subbarHtml = hideAccountSubbar
    ? ""
    : `<div class="subbar">
        <div class="nav-icon-group">
          <button class="icon-op" id="btn-muse-back" title="后退">${ICO.arrowLeft}</button>
          <button class="icon-op" id="btn-muse-forward" title="前进">${ICO.arrowRight}</button>
          <button class="icon-op" id="btn-muse-home" title="新建对话 / 回到 Muse 首页">${ICO.home}</button>
        </div>
        <div class="acc-avatar ${acc.avatarUrl ? "has-photo" : ""}" style="width:22px;height:22px;border-radius:6px;font-size:10.5px;${acc.avatarUrl ? "" : `background:${grad}`}">
          ${acc.avatarUrl ? `<img src="${esc(acc.avatarUrl)}" alt="" draggable="false" />` : esc(initial)}
        </div>
        <span class="subbar-title">${esc(acc.alias)}</span>
        ${acc.proxyUrl ? `<span class="badge muted">${esc(maskProxyUrl(acc.proxyUrl))}</span>` : ""}
        ${(() => {
          const accErr = (snapshot.accountErrors || []).find((e) => e.accountId === acc.id);
          const isWarmCur = snapshot.warmAccountIds.includes(acc.id);
          const pCheck = loadProxyChecks()[acc.id];
          const stage = inferAccountLoginStage({
            authState: acc.authState,
            errorMessage: accErr?.message,
            proxyCheckOk: pCheck?.ok ?? null,
            hasProxy: Boolean(acc.proxyUrl && acc.proxyUrl.trim()),
            isWarm: isWarmCur,
          });
          if (stage === "ready") return "";
          const s1 = stage === "proxy_error" ? `<b class="err">${bi("①代理异常", "①Proxy err")}</b>` : `<b class="ok">${bi("①网络✓", "①Net✓")}</b>`;
          const s2 = stage === "proxy_error" ? `<span>${bi("②页面", "②Page")}</span>` : stage === "page_error" ? `<b class="err">${bi("②页面报错", "②Page err")}</b>` : stage === "loading" ? `<b class="warn">${bi("②加载中", "②Loading")}</b>` : `<b class="ok">${bi("②页面✓", "②Page✓")}</b>`;
          const s3 = stage === "awaiting_login" ? `<b class="warn">${bi("③待登录", "③Sign in")}</b>` : `<span>${bi("③会话", "③Session")}</span>`;
          const actionHint = stage === "proxy_error"
            ? bi("点击检查或修改该账号代理配置", "Click to check or edit this account's proxy")
            : bi("点击刷新页面并重新检测登录状态", "Click to reload page and re-check login state");
          return `<button class="login-diag-pill ${stage === "proxy_error" || stage === "page_error" ? "has-err" : ""}" id="btn-login-stage-diag" data-diag-stage="${stage}" title="${esc(accErr?.message ? `${accErr.message} · ${actionHint}` : actionHint)}">${s1}<span class="sep">›</span>${s2}<span class="sep">›</span>${s3}</button>`;
        })()}
        ${
          (snapshot.accountErrors || []).some((e) => e.accountId === acc.id)
            ? `<button class="btn xs danger" id="btn-recover-active-container" title="${esc((snapshot.accountErrors || []).find((e) => e.accountId === acc.id)?.message || "")}">${ICO.refresh} ${bi("容器异常 · 一键自愈", "Recover Container")}</button>`
            : ""
        }
        <div class="spacer"></div>
        <button class="btn sm" id="btn-open-quick-send-subbar" title="${esc(bi(`桌面快发与截屏直投 (全局热键 ${formatHotkeyDisplay(snapshot.settings.quickSendHotkey, IS_MAC)})`, `Quick Send & Screen Capture (Global ${formatHotkeyDisplay(snapshot.settings.quickSendHotkey, IS_MAC)})`))} ">${ICO.send} ${bi("快发", "Quick")}</button>
        <button class="btn sm ${pipelineState.running ? "primary" : ""}" id="btn-open-pipeline-subbar" title="${bi("打开多号生产线（批量视频/内容队列派发）", "Open Batch Production Pipeline")}">${ICO.pipeline} ${
          pipelineState.tasks.length > 0
            ? bi(
                `生产线 ${pipelineState.tasks.filter((t) => t.status === "done").length}/${pipelineState.tasks.length}`,
                `Pipeline ${pipelineState.tasks.filter((t) => t.status === "done").length}/${pipelineState.tasks.length}`
              )
            : bi("生产线", "Pipeline")
        }</button>
        ${(() => {
          if (!hasMultipleAccounts) return "";
          const vcMap = loadVideoCooldowns();
          const isCurVideoCooled = isVideoCooldownActive(acc.id, vcMap);
          const videoReadyCandidate = isCurVideoCooled
            ? snapshot.accounts
                .filter((a) => {
                  if (a.id === acc.id || a.authState === "logged_out") return false;
                  if (isVideoCooldownActive(a.id, vcMap)) return false;
                  const rem = getAccountRemainingPercent(a);
                  return rem === null || rem > MIN_AVAILABLE_QUOTA_PCT;
                })
                .sort((a, b) => (getAccountRemainingPercent(b) ?? 50) - (getAccountRemainingPercent(a) ?? 50))[0] || null
            : null;
          return `${
            videoReadyCandidate
              ? `<button class="btn sm warn-soft" id="btn-switch-video-ready" data-target-account="${esc(videoReadyCandidate.id)}" title="${esc(bi(`当前账号处于视频冷却中，一键切到可用视频号「${videoReadyCandidate.alias}」`, `Current account is in video cooldown — switch to ${videoReadyCandidate.alias}`))}">🎬 ${bi("切可用视频号", "Video-Ready")}</button>`
              : ""
          }<button class="btn sm ${isQuotaTight ? "warn-soft" : ""}" id="btn-switch-best-quota" title="自动切换到剩余额度最充裕的账号">${ICO.zap} ${isQuotaTight ? "额度将满 · 切充裕号" : "最充裕号"}</button>
               <button class="btn sm" id="btn-continue-best" title="提取当前对话上下文，切到额度最充裕账号继续聊">${ICO.cornerUpRight} 续聊</button>`;
        })()}
        <button class="btn sm" id="btn-open-spaces" title="打开 Muse Spaces">${ICO.layout} Spaces</button>
        <button class="btn sm" id="btn-handoff-space" title="${bi("跨号打开当前页面或 Shared Space（零好友关联）", "Open current page or Shared Space in another account")}">${ICO.share} ${bi("空间接力", "Space Handoff")}</button>
        <button class="btn sm" id="btn-export-md" title="导出当前 Muse 对话为 Markdown">${ICO.download} 导出</button>
        <button class="btn sm" id="btn-refresh-cur-quota" title="同步当前账号额度">${ICO.zap} 额度</button>
        <button class="icon-op" id="btn-muse-copy-url" title="复制当前页面链接">${ICO.link}</button>
        <button class="icon-op" id="btn-reload-muse" title="刷新当前页面">${ICO.refresh}</button>
      </div>`;

  const promptBarHtml = hidePromptBar
    ? ""
    : `<div class="prompt-bar">
        <span class="prompt-bar-label">${ICO.sparkles} 常用指令</span>
        ${
          isSplitViewActive()
            ? `<button class="prompt-dual-toggle ${splitDualSend ? "active" : ""}" id="btn-toggle-split-dual" title="${bi("开启后点击常用指令或 Skill 将同时填入左右两个账号", "Send prompts/skills to both split panes")}">${ICO.columns} ${splitDualSend ? bi("双号同发", "Both Panes") : bi("仅左屏", "Left Only")}</button>`
            : ""
        }
        <div class="prompt-pills">
          ${quickPrompts
            .map(
              (qp) =>
                `<button class="prompt-pill" data-run-prompt="${esc(qp.id)}" title="${esc(localizeBuiltinQuickPromptContentForRu(qp))}（点击填入，Shift+点击直接发送）">${esc(qp.label)}</button>`
            )
            .join("")}
          <button class="prompt-pill manage" id="btn-manage-prompts" title="管理自定义常用指令">${ICO.plus} 管理</button>
        </div>
        <select class="select prompt-skill-select" id="quick-inject-skill">
          <option value="">快捷注入 Skill…</option>
          ${skillOptions}
        </select>
      </div>`;

  return `
    <main class="stage">
      ${subbarHtml}
      ${promptBarHtml}
      ${(() => {
        if (!isSplitViewActive() || !splitSecondaryAccountId) {
          return `
            <div class="stage-empty-simple" style="opacity:0.42;pointer-events:none">
              <p>正在呈现「${esc(acc.alias)}」的独立 Muse 会话容器…</p>
            </div>
          `;
        }
        const secAcc = snapshot!.accounts.find((a) => a.id === splitSecondaryAccountId);
        if (!secAcc) return "";
        const secGrad = avatarGradientFor(secAcc.alias);
        const secInitial = (secAcc.alias || "M").slice(0, 1).toUpperCase();
        const pct = (Math.max(0.28, Math.min(0.72, splitRatio)) * 100).toFixed(2);
        const otherOptions = snapshot!.accounts
          .filter((a) => a.id !== acc.id)
          .map(
            (a) =>
              `<option value="${esc(a.id)}" ${a.id === secAcc.id ? "selected" : ""}>${esc(a.alias)}</option>`
          )
          .join("");
        return `
          <div class="split-stage-shell" id="split-stage-shell">
            <div class="split-header-bar" style="grid-template-columns:calc(${pct}% - 3px) 6px 1fr">
              <div class="split-pane-head primary">
                <div class="acc-avatar ${acc.avatarUrl ? "has-photo" : ""}" style="width:18px;height:18px;border-radius:5px;font-size:9.5px;${acc.avatarUrl ? "" : `background:${grad}`}">
                  ${acc.avatarUrl ? `<img src="${esc(acc.avatarUrl)}" alt="" draggable="false" />` : esc(initial)}
                </div>
                <span class="split-pane-name">${esc(acc.alias)}</span>
                <span class="split-pane-tag">${bi("左屏", "Left")}</span>
              </div>
              <div class="split-header-cap" data-split-drag="1" title="${bi("拖动调整左右比例 · 双击复位 50/50", "Drag to resize · Double-click to reset")}"></div>
              <div class="split-pane-head secondary">
                <div class="acc-avatar ${secAcc.avatarUrl ? "has-photo" : ""}" style="width:18px;height:18px;border-radius:5px;font-size:9.5px;${secAcc.avatarUrl ? "" : `background:${secGrad}`}">
                  ${secAcc.avatarUrl ? `<img src="${esc(secAcc.avatarUrl)}" alt="" draggable="false" />` : esc(secInitial)}
                </div>
                <select class="split-pane-select" id="split-secondary-select" title="${bi("切换右侧分屏账号", "Switch right pane account")}">
                  ${otherOptions}
                </select>
                <span class="split-pane-tag secondary">${bi("右屏", "Right")}</span>
                <div class="spacer"></div>
                <button class="icon-op" id="btn-split-swap" title="${bi("互换左右账号", "Swap left and right")}">${ICO.swap}</button>
                <button class="icon-op" id="btn-split-close" title="${bi("退出分屏", "Exit Split View")}">${ICO.close}</button>
              </div>
            </div>
            <div class="split-divider-track">
              <div class="split-divider" id="split-divider" data-split-drag="1" style="left:calc(${pct}% - 3px)" title="${bi("拖动调整左右比例 · 双击复位 50/50", "Drag to resize · Double-click to reset")}"></div>
            </div>
          </div>
        `;
      })()}
    </main>
  `;
}

function renderGroupStage(): string {
  const g = getActiveGroup();
  if (!g || !snapshot) {
    const tplCards = GROUP_SCENARIO_TEMPLATES.map(
      (tpl) => `
        <button class="grp-tpl-card" data-empty-tpl="${esc(tpl.id)}">
          <div class="grp-tpl-head">
            <span class="grp-tpl-title">${esc(pickLocaleField(tpl.nameZh, tpl.nameEn))}</span>
            <span class="badge">${esc(pickLocaleField(tpl.badgeZh, tpl.badgeEn))}</span>
          </div>
          <div class="grp-tpl-desc">${esc(pickLocaleField(tpl.descZh, tpl.descEn))}</div>
        </button>
      `
    ).join("");
    return `
      <main class="stage dotted">
        <div class="stage-empty-simple" style="max-width:740px">
          <div style="width:52px;height:52px;border-radius:15px;background:var(--primary-soft);color:var(--primary);display:flex;align-items:center;justify-content:center">${ICO.groups}</div>
          <h2 style="font-size:19px;font-weight:750;color:var(--text-main)">${bi("创建一个 Muse 多号协作群聊", "Create a Multi-Agent Group Chat")}</h2>
          <p style="max-width:520px;line-height:1.6">${bi("将多个独立隔离的 Muse 账号与 OpenAI 兼容 API / 本地 CLI Agent 拉入群聊，支持指挥官派活、评审流水线、多轮托管讨论与一键长图分享。", "Combine isolated Muse accounts with OpenAI-compatible APIs & local CLI agents in one room: Commander mode, review pipelines, multi-round discussions & shareable PNG cards.")}</p>
          <div class="grp-tpl-grid">${tplCards}</div>
          <button class="btn primary" id="btn-empty-group">${ICO.plus} ${bi("自定义创建群聊", "Create Custom Group")}</button>
        </div>
      </main>
    `;
  }

  const membersList = g.members.map((m) => ({ key: m, name: resolveMemberName(m) }));
  const isAllSelected = selectedGroupTargets.length === 0 && selectedAutoChannels.length === 0;
  const hasMuseMember = g.members.some((m) => m.kind === "muse");
  const hasGenerating = g.messages.some(
    (m) => m.role === "assistant" && (m.status === "queued" || m.status === "sending" || m.status === "streaming")
  );
  const darkNow = isDarkThemeActive();
  const pendingAttachments = getGroupAttachments(g.id);
  const activeQuote = groupQuoteByGroup.get(g.id) || null;
  const activeRounds = getGroupRounds(g.id);
  const botStateMap = new Map<string, AccountBotState>();
  for (const bs of snapshot.accountBotStates || []) {
    botStateMap.set(bs.accountId, bs);
  }
  const filteredMsgs = filterGroupMessagesByQuery(g.messages, groupSearchQuery);
  const searchActive = groupSearchQuery.trim().length > 0;
  const searchQueryEsc = esc(groupSearchQuery.trim());

  const renderMsgCard = (msg: GroupChatMessage, inCompare = false): string => {
    const statusText =
      msg.status === "queued"
        ? bi("排队中…", "Queued…")
        : msg.status === "sending"
          ? bi("发送中…", "Sending…")
          : msg.status === "streaming"
            ? bi("生成中…", "Streaming…")
            : msg.status === "stopped"
              ? bi("已停止", "Stopped")
              : msg.status === "needs_auth"
                ? bi("待授权", "Needs Auth")
                : msg.status === "error"
                  ? bi("失败", "Error")
                  : "";
    const statusBadgeCls =
      msg.status === "error" || msg.status === "needs_auth"
        ? "danger"
        : msg.status === "stopped"
          ? "muted"
          : "warn";
    const isMuseSender = msg.role === "assistant" && msg.sender?.kind === "muse";
    const museAccId = isMuseSender ? msg.sender!.id : null;
    const bs = museAccId ? botStateMap.get(museAccId) : undefined;
    const isPending = msg.status === "queued" || msg.status === "sending" || msg.status === "streaming";
    const needsAuthLive = Boolean(museAccId && (msg.status === "needs_auth" || (isPending && bs?.status === "needs_auth")));
    const approveCount = isPending ? Number(bs?.autoApproveCount || 0) : 0;
    const liveWorking = Boolean(museAccId && msg.status === "streaming" && bs?.status === "working");
    const isAdopted = adoptedGroupMsgIds.has(msg.id);
    const hasOtherSignedIn = Boolean(
      museAccId && snapshot!.accounts.some((a) => a.id !== museAccId && a.authState !== "logged_out")
    );
    const canReroute = Boolean(
      museAccId &&
      hasOtherSignedIn &&
      (msg.status === "error" || msg.status === "needs_auth" || msg.status === "stopped" || msg.status === "queued" || msg.status === "sending" || msg.status === "streaming")
    );

    const quoteHtml = msg.quote
      ? `<div class="msg-quote-ref">
           <span class="msg-quote-who">${ICO.quote} ${bi("引用", "Replying to")} ${esc(msg.quote.senderName)}</span>
           <span class="msg-quote-snip">${esc(msg.quote.snippet)}</span>
         </div>`
      : "";
    const attsHtml =
      Array.isArray(msg.attachments) && msg.attachments.length > 0
        ? `<div class="msg-att-row">
            ${msg.attachments
              .map((att, idx) =>
                /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(att.dataUrl)
                  ? `<button class="msg-att-thumb" data-preview-img-msg="${esc(msg.id)}" data-preview-img-idx="${idx}" title="${esc(att.name)}">
                       <img src="${esc(att.dataUrl)}" alt="${esc(att.name)}" />
                     </button>`
                  : ""
              )
              .join("")}
           </div>`
        : "";
    const bodyHtml =
      msg.role === "assistant"
        ? msg.content
          ? `<div class="msg-body rich" data-no-i18n="1">${renderGroupRichMarkdown(msg.content, darkNow)}</div>`
          : `<div class="msg-body">${esc(msg.status === "streaming" ? bi("正在等待回复…", "Waiting for reply…") : msg.status === "stopped" ? bi("已手动停止生成", "Generation stopped") : "")}</div>`
        : msg.content
          ? `<div class="msg-body" data-no-i18n="1">${esc(msg.content)}</div>`
          : "";
    return `
      <div class="msg-card ${msg.role}${inCompare ? " compare-item" : ""}${isAdopted ? " adopted" : ""}">
        <div class="msg-head">
          <span>${esc(msg.senderName)}</span>
          ${msg.stageLabel ? `<span class="badge">${esc(msg.stageLabel)}</span>` : ""}
          ${msg.autoRoutedChannel ? `<span class="badge ok">${bi("自动选号", "Auto")}:${esc(msg.autoRoutedChannel)}</span>` : ""}
          ${isAdopted ? `<span class="badge ok">★ ${bi("已采纳", "Adopted")}</span>` : ""}
          ${statusText ? `<span class="badge ${statusBadgeCls}">${statusText}</span>` : ""}
          ${liveWorking ? `<span class="badge warn"><span class="live-dot"></span> ${bi("思考/执行中", "Working")}</span>` : ""}
          ${approveCount > 0 ? `<span class="badge ok">✓ ${bi(`自动审批 ${approveCount} 次`, `Auto-approved ${approveCount}x`)}</span>` : ""}
          ${
            needsAuthLive && museAccId
              ? `<button class="badge danger clickable" data-jump-auth-acc="${esc(museAccId)}" title="${bi("点击前往该账号页面处理授权确认", "Jump to account WebView to approve")}">⚠️ ${bi("待手动确认 · 去处理", "Needs Approval · Open")}</button>`
              : ""
          }
        </div>
        ${quoteHtml}
        ${bodyHtml}
        ${attsHtml}
        ${msg.error ? `<div class="msg-err">${esc(msg.error)}</div>` : ""}
        ${
          msg.role === "assistant"
            ? `<div class="msg-foot">
                ${msg.content ? `<button class="btn xs ghost" data-adopt-msg="${esc(msg.id)}" title="${bi("采纳为下一轮共享基准上下文", "Adopt as baseline context for next round")}">★ ${bi(isAdopted ? "已采纳" : "采纳", isAdopted ? "Adopted" : "Adopt")}</button>` : ""}
                ${msg.content ? `<button class="btn xs ghost" data-quote-msg="${esc(msg.id)}">${ICO.quote} ${bi("引用追问", "Quote")}</button>` : ""}
                ${msg.content ? `<button class="btn xs ghost" data-pin-msg="${esc(msg.id)}">${ICO.pin} ${bi("沉淀", "Pin")}</button>` : ""}
                ${msg.content ? `<button class="btn xs ghost" data-send-pipeline-msg="${esc(msg.id)}" title="${bi("提取 Prompt 送入多号生产线批量生成", "Extract prompts into Batch Production Pipeline")}">${ICO.pipeline} ${bi("送入生产线", "To Pipeline")}</button>` : ""}
                ${museAccId ? `<button class="btn xs ghost" data-open-dm-msg="${esc(museAccId)}" title="${bi("跳转到该号单聊窗口继续操作或下载产物", "Switch to this account's single chat")}">↪ ${bi("转入单聊", "Open Chat")}</button>` : ""}
                ${isPending ? `<button class="btn xs ghost" data-skip-msg="${esc(msg.id)}" title="${bi("跳过该成员，不阻塞整轮", "Skip this member without stopping the room")}">${bi("跳过", "Skip")}</button>` : ""}
                ${canReroute ? `<button class="btn xs" data-reroute-msg="${esc(msg.id)}" title="${bi("自动切换到另一可用 Muse 号补发", "Reroute to another healthy Muse account")}">${ICO.zap} ${bi("换号补发", "Reroute")}</button>` : ""}
                ${
                  msg.status === "error" || msg.status === "needs_auth" || msg.status === "stopped"
                    ? `<button class="btn xs" data-retry-msg="${esc(msg.id)}">${ICO.refresh} ${bi("重试", "Retry")}</button>`
                    : ""
                }
              </div>`
            : ""
        }
      </div>
    `;
  };

  const messagesHtml =
    g.messages.length === 0
      ? `
        <div class="stage-empty-simple" style="max-width:720px">
          <p style="margin-bottom:10px">${bi("默认采用「指挥官派工」：#1 成员自动拆解任务并分派给其余账号并行执行，最后汇总给你；所有协作均在独立副聊天室运行，不污染日常主聊。", "Commander mode by default: #1 splits your task, other accounts execute in parallel, and #1 synthesizes the result—all in isolated side threads.")}</p>
          <div class="grp-starter-section">
            <div class="grp-starter-label">${bi("一键派活试跑（点选自动填入下方输入框）", "Quick Starter Tasks (click to fill composer)")}</div>
            <div class="grp-starter-grid">
              ${GROUP_STARTER_TASKS.map(
                (st) => `
                  <button class="grp-starter-card" data-starter-prompt="${esc(pickLocaleField(st.promptZh, st.promptEn))}">
                    <div class="grp-starter-title">${esc(pickLocaleField(st.titleZh, st.titleEn))}</div>
                    <div class="grp-starter-desc">${esc(pickLocaleField(st.descZh, st.descEn))}</div>
                  </button>
                `
              ).join("")}
            </div>
          </div>
          <div class="grp-starter-label" style="margin-top:12px">${bi("或一键套用专业场景模板：", "Or apply a scenario template:")}</div>
          <div class="grp-tpl-grid compact">
            ${GROUP_SCENARIO_TEMPLATES.map(
              (tpl) => `
                <button class="grp-tpl-card" data-apply-live-tpl="${esc(tpl.id)}">
                  <div class="grp-tpl-head">
                    <span class="grp-tpl-title">${esc(pickLocaleField(tpl.nameZh, tpl.nameEn))}</span>
                    <span class="badge">${esc(pickLocaleField(tpl.badgeZh, tpl.badgeEn))}</span>
                  </div>
                  <div class="grp-tpl-desc">${esc(pickLocaleField(tpl.descZh, tpl.descEn))}</div>
                </button>
              `
            ).join("")}
          </div>
        </div>
      `
      : filteredMsgs.length === 0
        ? `<div class="stage-empty-simple" style="max-width:460px"><p>${bi(`未找到包含「${searchQueryEsc}」的群聊消息`, `No messages matching "${searchQueryEsc}"`)}</p></div>`
        : `${searchActive ? `<div class="group-search-banner"><span class="badge muted">${bi(`命中 ${filteredMsgs.length} / ${g.messages.length} 条`, `Matched ${filteredMsgs.length} / ${g.messages.length}`)}</span></div>` : ""}${
            groupCompareView
              ? groupMessagesIntoTurns(filteredMsgs)
                  .map((turn) => {
                    const userHtml = turn.userMessage ? renderMsgCard(turn.userMessage, false) : "";
                    if (turn.replies.length >= 2) {
                      return `<div class="group-turn-block">${userHtml}<div class="group-compare-grid">${turn.replies.map((r) => renderMsgCard(r, true)).join("")}</div></div>`;
                    }
                    return `<div class="group-turn-block">${userHtml}${turn.replies.map((r) => renderMsgCard(r, false)).join("")}</div>`;
                  })
                  .join("")
              : filteredMsgs.map((msg) => renderMsgCard(msg, false)).join("")
          }`;

  return `
    <main class="stage">
      <div class="group-wrap">
        <div class="subbar">
          <span class="subbar-title">${esc(g.name)}</span>
          <span class="badge muted">${g.members.length} ${bi("成员", "members")}</span>
          ${(() => {
            const museMembers = g.members.filter((m) => m.kind === "muse");
            if (museMembers.length === 0) {
              return `<span class="badge ok" title="${bi("外部 API / CLI 成员自带独立对话上下文", "External API / CLI members use isolated chat context")}">${ICO.shield} ${bi("独立上下文", "Isolated Context")}</span>`;
            }
            const boundSet = new Set<string>();
            const rawBindings = g.threadBindings as typeof g.threadBindings | Record<string, string> | undefined;
            if (Array.isArray(rawBindings)) {
              for (const b of rawBindings) {
                if (b?.member?.kind === "muse" && Boolean(b.threadUrl?.trim())) {
                  boundSet.add(b.member.id);
                }
              }
            } else if (rawBindings && typeof rawBindings === "object") {
              for (const [k, url] of Object.entries(rawBindings)) {
                if (typeof url === "string" && url.trim() && k.startsWith("muse:")) {
                  boundSet.add(k.slice(5));
                }
              }
            }
            const boundCount = museMembers.filter((m) => boundSet.has(m.id)).length;
            const totalMuse = museMembers.length;
            const allBound = boundCount === totalMuse;
            const cls = allBound ? "ok" : boundCount > 0 ? "warn" : "muted";
            const label = allBound
              ? bi(`独立旁聊 ${boundCount}/${totalMuse} 就绪`, `Side Threads ${boundCount}/${totalMuse} Ready`)
              : boundCount > 0
                ? bi(`独立旁聊 ${boundCount}/${totalMuse} 已绑定`, `Side Threads ${boundCount}/${totalMuse} Bound`)
                : bi(`独立旁聊 0/${totalMuse} 待初始化`, `Side Threads 0/${totalMuse} Pending`);
            const detailLines = museMembers.map((m) => {
              const acc = snapshot?.accounts.find((a) => a.id === m.id);
              const name = acc?.alias || m.id.slice(0, 8);
              return `${boundSet.has(m.id) ? "✓" : "○"} ${name}`;
            });
            const tip = `${bi("每个 Muse 成员在独立副聊天室中执行，未建好旁聊前绝不回落主聊：", "Each Muse member runs in a dedicated side thread (fail-closed, never falls back to main chat):")}\n${detailLines.join(" · ")}`;
            return `<span class="badge ${cls}" title="${esc(tip)}">${ICO.shield} ${label}</span>`;
          })()}
          ${(() => {
            const boundSpace = getGroupBoundSpace(g.id);
            return boundSpace
              ? `<button class="btn xs primary" id="btn-group-bind-space" title="${esc(boundSpace.url)}">${ICO.pin} ${esc(boundSpace.title)}</button>`
              : `<button class="btn xs ghost" id="btn-group-bind-space" title="${bi("绑定一个官方 Shared Space 链接到群聊顶栏，方便各成员一键打开", "Pin an official Shared Space URL to this group")}">${ICO.layout} ${bi("绑定 Space", "Pin Space")}</button>`;
          })()}
          <div class="spacer"></div>
          ${
            hasGenerating
              ? `<button class="btn sm danger-btn" id="btn-group-stop">${ICO.stopSquare} ${bi("停止生成", "Stop")}</button>`
              : ""
          }
          ${
            g.messages.length > 0
              ? `<button class="btn sm ${groupCompareView ? "primary" : ""}" id="btn-group-compare-view" title="${bi("切换同轮多号并排对比视图", "Toggle side-by-side compare view")}">${bi(groupCompareView ? "列表视图" : "对比视图", groupCompareView ? "List View" : "Compare")}</button>
                 <button class="btn sm" id="btn-group-export-md" title="${bi("复制并导出完整群聊 Markdown", "Copy & export full chat as Markdown")}">${bi("导出 MD", "Export MD")}</button>
                 <button class="btn sm" id="btn-group-share-img" title="${bi(`一键生成高清分享长图 (${modKeyLabel()}⇧S)`, `Export shareable long image (${modKeyLabel()}Shift+S)`)}">${ICO.share} ${bi("长图", "PNG")}</button>`
              : ""
          }
          <button class="btn sm" id="btn-group-knowledge">${ICO.book} ${bi("知识与技能", "Knowledge")} (${g.sharedSkills.filter((s) => s.enabled).length})</button>
          <button class="btn sm" id="btn-group-pin-round">${ICO.pin} ${bi("沉淀本轮", "Pin")}</button>
          ${
            g.messages.length >= 2
              ? `<button class="btn sm" id="btn-group-compact" title="${bi("把当前所有历史压缩进共享背景并清空旧消息，防上下文过长", "Compact history into Shared Context and clear old feed")}">${bi("压缩历史", "Compact")}</button>`
              : ""
          }
          <button class="btn sm" id="btn-group-new-topic">${ICO.sparkles} ${bi("新话题", "New Topic")}</button>
        </div>

        <div class="workflow-bar">
          <span style="color:var(--text-sub);font-weight:550">${bi("协作模式", "Mode")}</span>
          <div class="seg-group">
            <button class="seg-btn ${g.workflowMode === "parallel" ? "active" : ""}" data-wf-mode="parallel">${bi("并行", "Parallel")}</button>
            <button class="seg-btn ${g.workflowMode === "commander" ? "active" : ""}" data-wf-mode="commander">${bi("指挥官", "Commander")}</button>
            <button class="seg-btn ${g.workflowMode === "review" ? "active" : ""}" data-wf-mode="review">${bi("评审流", "Review")}</button>
            <button class="seg-btn ${g.workflowMode === "a2a_relay" ? "active" : ""}" data-wf-mode="a2a_relay">${bi("A2A接力", "A2A Relay")}</button>
          </div>
          ${
            g.workflowMode === "a2a_relay"
              ? `<span style="color:var(--text-sub)">${bi("接力上限", "Max Hops")}</span>
                 <div class="seg-group">
                   ${[1, 2, 3]
                     .map(
                       (h) =>
                         `<button class="seg-btn ${g.maxRelayHops === h ? "active" : ""}" data-wf-hops="${h}">${h}${bi("跳", "x")}</button>`
                     )
                     .join("")}
                 </div>`
              : ""
          }
          <span class="hint-text">
            ${
              g.workflowMode === "commander"
                ? bi("第1位指挥官拆解派活 → 专家并行执行 → 指挥官汇总拍板", "1st dispatches tasks → specialists run in parallel → 1st synthesizes")
                : g.workflowMode === "review"
                  ? bi("第1位出初稿 → 中间成员交叉评审 → 末位综合定稿", "1st drafts → middle review → last synthesizes")
                  : g.workflowMode === "a2a_relay"
                    ? bi("成员可在回复中 @其他成员 自动接力", "Members can @mention each other to relay")
                    : bi("所有目标成员并行响应", "All target members reply in parallel")
            }
          </span>
          <div class="spacer"></div>
          ${
            g.messages.length > 0
              ? `<div class="group-search-box">
                   <input class="group-search-input" id="group-search-input" type="search" placeholder="${bi("搜群聊…", "Search chat…")}" />
                 </div>`
              : ""
          }
          <button class="btn xs ${groupIsolateMemory ? "primary" : ""}" id="btn-toggle-group-isolate" title="${t("groupIsolateMemTip", languagePref)}">
            ${ICO.shield} ${t("groupIsolateMem", languagePref)}
          </button>
        </div>

        ${(() => {
          const warmSet = new Set(snapshot!.warmAccountIds || []);
          const errMap = new Map<string, string>();
          for (const ae of snapshot!.accountErrors || []) errMap.set(ae.accountId, ae.message);
          const accMap = new Map<string, MuseAccountRecord>();
          for (const a of snapshot!.accounts || []) accMap.set(a.id, a);

          // Find latest round messages (after last user message)
          let lastUserIdx = -1;
          for (let i = g.messages.length - 1; i >= 0; i--) {
            if (g.messages[i].role === "user") { lastUserIdx = i; break; }
          }
          const latestMsgByMember = new Map<string, GroupChatMessage>();
          if (lastUserIdx >= 0) {
            for (let i = lastUserIdx + 1; i < g.messages.length; i++) {
              const m = g.messages[i];
              if (m.role === "assistant" && m.sender) {
                latestMsgByMember.set(memberId(m.sender), m);
              }
            }
          }
          const nowMs = Date.now();
          const activeMsgIds = new Set<string>();
          const coldMuseIds: string[] = [];

          const pillsHtml = membersList.map(({ key, name }) => {
            const mk = memberId(key);
            const msg = latestMsgByMember.get(mk);
            const isMuse = key.kind === "muse";
            const acc = isMuse ? accMap.get(key.id) : undefined;
            const bs = isMuse ? botStateMap.get(key.id) : undefined;
            const accErr = isMuse ? errMap.get(key.id) : undefined;
            const isWarm = isMuse ? warmSet.has(key.id) : true;
            if (isMuse && acc && acc.authState !== "logged_out" && !isWarm) {
              coldMuseIds.push(key.id);
            }

            let cls = "idle";
            let stateText = isMuse
              ? (acc?.authState === "logged_out"
                ? bi("需登录", "Login")
                : accErr
                  ? bi("连接异常", "Net Err")
                  : isWarm
                    ? bi("已就绪", "Ready")
                    : bi("未预热", "Cold"))
              : bi("就绪", "Ready");
            let tip = accErr ? `${name}: ${accErr}` : name;
            let liveAttrs = "";

            if (isMuse && acc?.authState === "logged_out") {
              cls = "danger";
            } else if (isMuse && accErr) {
              cls = "danger";
            } else if (msg) {
              if (msg.status === "needs_auth" || (isMuse && bs?.status === "needs_auth")) {
                cls = "danger";
                stateText = bi("待确认", "Approve");
                tip = bi(`${name} 等待手动授权确认，点击前往处理`, `${name} awaits approval — click to open`);
              } else if (msg.status === "error") {
                cls = "danger";
                stateText = bi("失败/断网", "Error");
                tip = msg.error ? `${name}: ${msg.error}` : tip;
              } else if (msg.status === "queued") {
                cls = "queued";
                stateText = bi("排队等接力", "Queued");
              } else if (msg.status === "sending" || msg.status === "streaming") {
                activeMsgIds.add(msg.id);
                if (!groupMsgActiveStartMs.has(msg.id)) {
                  groupMsgActiveStartMs.set(msg.id, nowMs);
                }
                const since = groupMsgActiveStartMs.get(msg.id)!;
                const hasContent = msg.content.trim().length > 0;
                const botWorking = !isMuse || bs?.status === "working";
                cls = "working";
                stateText = msg.status === "sending" ? bi("派发中…", "Sending…") : bi("干活中…", "Working…");
                liveAttrs = `data-active-since="${since}" data-active-kind="${esc(msg.status)}" data-has-content="${hasContent ? "1" : "0"}" data-bot-working="${botWorking ? "1" : "0"}"`;
              } else if (msg.status === "done") {
                cls = "done";
                stateText = bi("已完成", "Done");
              } else if (msg.status === "stopped") {
                cls = "muted";
                stateText = bi("已停止", "Stopped");
              }
            } else if (isMuse && isWarm) {
              cls = "ready";
            }

            if (isMuse) {
              return `<button type="button" class="grp-tel-pill ${cls}" data-jump-auth-acc="${esc(key.id)}" ${liveAttrs} title="${esc(tip)}">
                <span class="grp-tel-dot"></span>
                <span class="grp-tel-name">${esc(name)}</span>
                <span class="grp-tel-state">${esc(stateText)}</span>
              </button>`;
            }
            return `<span class="grp-tel-pill static ${cls}" ${liveAttrs} title="${esc(tip)}">
              <span class="grp-tel-dot"></span>
              <span class="grp-tel-name">${esc(name)}</span>
              <span class="grp-tel-state">${esc(stateText)}</span>
            </span>`;
          }).join("");

          for (const trackedId of Array.from(groupMsgActiveStartMs.keys())) {
            if (!activeMsgIds.has(trackedId)) groupMsgActiveStartMs.delete(trackedId);
          }

          return `<div class="group-telemetry-bar" id="group-telemetry-bar">
            <span class="grp-tel-label">${bi("成员状态", "Status")}</span>
            <div class="grp-tel-list">${pillsHtml}</div>
            ${
              coldMuseIds.length > 0
                ? `<button type="button" class="grp-warmup-btn ${warmupInProgress ? "warming" : ""}" id="btn-group-warmup-cold" data-cold-ids="${esc(coldMuseIds.join(","))}" ${warmupInProgress ? "disabled" : ""} title="${bi("立即预热本群尚未加载的 Muse 账号，防止派活丢单", "Pre-warm cold Muse accounts in this group")}">${ICO.zap}<span>${warmupInProgress ? bi("正在预热…", "Warming…") : bi("预热本群", "Warm Group")}</span><span class="grp-warmup-cnt">${coldMuseIds.length}</span></button>`
                : ""
            }
          </div>`;
        })()}

        <div class="chat-feed" id="chat-feed" data-group-id="${esc(g.id)}"><!--MUSE_CHAT_FEED_START-->${messagesHtml}<!--MUSE_CHAT_FEED_END--></div>

        <div class="chat-composer" id="group-composer-drop">
          <div class="chip-row">
            <button class="chip ${isAllSelected ? "active" : ""}" id="chip-target-all">${bi("@全体成员", "@All")}</button>
            ${
              hasMuseMember
                ? `<button class="chip ${selectedAutoChannels.includes("muse") ? "active" : ""}" data-auto-channel="muse">${ICO.zap} ${bi("@Muse 自动选号", "@Muse Auto")}</button>`
                : ""
            }
            ${membersList
              .map((m) => {
                const active = selectedGroupTargets.some((t) => memberId(t) === memberId(m.key));
                return `<button class="chip ${active ? "active" : ""}" data-toggle-target="${esc(memberId(m.key))}">@${esc(m.name)}</button>`;
              })
              .join("")}
            <div class="spacer"></div>
            ${
              g.workflowMode !== "a2a_relay"
                ? `<div class="rounds-picker" title="${bi("托管多轮自动讨论：专家将看到上一轮彼此观点并收敛结论", "Auto multi-round discussion: members critique prior replies and converge")}">
                     <span class="rounds-label">${bi("托管轮数", "Rounds")}</span>
                     <div class="seg-group">
                       ${[1, 2, 3, 4, 5]
                         .map(
                           (n) =>
                             `<button class="seg-btn ${activeRounds === n ? "active" : ""}" data-set-rounds="${n}">${n === 1 ? bi("单轮", "1x") : `${n}${bi("轮", "x")}`}</button>`
                         )
                         .join("")}
                     </div>
                   </div>`
                : ""
            }
          </div>
          ${
            activeQuote
              ? `<div class="composer-quote-chip">
                   <span class="composer-quote-text">${ICO.quote} <strong>${esc(activeQuote.senderName)}</strong>：${esc(activeQuote.snippet)}</span>
                   <button class="icon-op" id="btn-clear-quote" title="${bi("取消引用", "Clear quote")}">${ICO.close}</button>
                 </div>`
              : ""
          }
          ${
            pendingAttachments.length > 0 || isGroupCompressingImages(g.id)
              ? `<div class="composer-att-strip">
                   ${pendingAttachments
                     .map(
                       (att) => `
                         <div class="composer-att-item">
                           <img src="${esc(att.dataUrl)}" alt="${esc(att.name)}" />
                           <button class="composer-att-rm" data-rm-att="${esc(att.id)}" title="${bi("移除图片", "Remove image")}">×</button>
                         </div>
                       `
                     )
                     .join("")}
                   ${
                     isGroupCompressingImages(g.id)
                       ? `<div class="composer-att-loading">${bi("图片压缩中…", "Compressing…")}</div>`
                       : ""
                   }
                 </div>`
              : ""
          }
          <div class="composer-box">
            <input type="file" id="group-img-input" accept="image/png,image/jpeg,image/webp,image/gif" multiple style="display:none" />
            <button class="btn sm ghost composer-img-btn" id="btn-group-pick-img" title="${bi("添加图片（也支持直接粘贴或拖拽截图）", "Attach images (paste or drag & drop supported)")}">${ICO.image}</button>
            <textarea id="group-input" rows="2" placeholder="${bi("输入群聊问题（⌘/Ctrl + Enter 发送，支持粘贴截图、@成员名 或 @Muse）…", "Ask the group (⌘/Ctrl + Enter to send, paste screenshots, @member or @Muse)…")}">${esc(getGroupDraft(g.id))}</textarea>
            ${
              hasGenerating
                ? `<button class="btn danger-btn" id="btn-group-stop-inline" style="height:36px;padding:0 12px">${ICO.stopSquare} ${bi("停止", "Stop")}</button>`
                : ""
            }
            <button class="btn primary" id="btn-group-send" ${groupSendInFlightByGroup.has(g.id) || isGroupCompressingImages(g.id) ? "disabled" : ""} style="height:36px;padding:0 16px">${ICO.send} ${isGroupCompressingImages(g.id) ? bi("处理图片…", "Preparing…") : bi("发送", "Send")}</button>
          </div>
        </div>
      </div>
    </main>
  `;
}

function renderSkillsPluginsStage(): string {
  if (!snapshot) return `<main class="stage"></main>`;

  if (skillsTab === "skills") {
    const q = skillSearch.trim().toLowerCase();
    const filtered = snapshot.skills.filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
    );

    const uiLang = resolvedUiLang();
    const presetChips = BUILTIN_SKILL_PRESETS.map((p, idx) => {
      const exists = snapshot!.skills.some((s) => s.slug === p.slug);
      const displayName = translateZhForLang(p.name, uiLang);
      return `<button class="btn xs" data-add-preset-skill="${idx}" ${exists ? "disabled" : ""}>${exists ? "✓" : "+"} ${esc(displayName)}</button>`;
    }).join("");

    const groupOpts = snapshot.groupChats
      .map((g) => `<option value="${esc(g.id)}">${esc(g.name)}</option>`)
      .join("");

    const cards = filtered
      .map(
        (sk) => `
          <div class="panel-card ${sk.enabled ? "" : "disabled-card"}">
            <div class="panel-card-head">
              <div>
                <div class="panel-card-title">
                  <span>${esc(sk.name)}</span>
                  <span class="badge">/${esc(sk.slug)}</span>
                  <span class="badge muted">${esc(sk.category)}</span>
                  ${sk.pluginId ? `<span class="badge ok">插件附带</span>` : ""}
                </div>
                <div class="panel-card-desc">${esc(sk.description || "无说明")}</div>
              </div>
              <input type="checkbox" class="switch" data-toggle-skill="${esc(sk.id)}" ${sk.enabled ? "checked" : ""} />
            </div>
            <div class="skill-preview">${esc(sk.content)}</div>
            <div class="card-actions">
              <button class="btn xs primary" data-inject-skill="${esc(sk.id)}" title="填入当前 Muse 对话框">${ICO.send} 发给 Muse</button>
              ${
                snapshot!.groupChats.length > 0
                  ? `<button class="btn xs" data-attach-skill-group="${esc(sk.id)}">${ICO.plus} 挂到群聊</button>`
                  : ""
              }
              <div class="spacer"></div>
              <button class="icon-op" data-export-skill="${esc(sk.id)}" title="导出 SKILL.md">${ICO.download}</button>
              <button class="icon-op" data-edit-skill="${esc(sk.id)}" title="编辑">${ICO.edit}</button>
              <button class="icon-op danger" data-delete-skill="${esc(sk.id)}" title="删除">${ICO.trash}</button>
            </div>
          </div>
        `
      )
      .join("");

    return `
      <main class="stage">
        <div class="subbar">
          <span class="subbar-title">${ICO.book} Skill 技能库（兼容 SKILL.md）</span>
          <div class="spacer"></div>
          <input class="input" id="skill-search-input" style="width:220px;padding:5px 10px;font-size:12px" placeholder="搜索技能名 / slug / 分类…" value="${esc(skillSearch)}" />
          ${
            snapshot.groupChats.length > 0
              ? `<select class="select" id="attach-target-group" style="width:155px;padding:5px 9px;font-size:12px">${groupOpts}</select>`
              : ""
          }
        </div>
        <div class="stage-body">
          <div class="panel-card" style="margin-bottom:14px;padding:12px 14px">
            <div class="field-row" style="flex-wrap:wrap">
              <span style="font-weight:600;font-size:12.5px">内置预设：</span>
              ${presetChips}
              <div class="spacer"></div>
              <span class="hint-text">目录：<code>${esc(snapshot.settings.skillsWatchDir || snapshot.skillsDir)}</code></span>
            </div>
          </div>
          <div class="section-grid">${cards || `<div class="hint-text">没有匹配的技能。</div>`}</div>
        </div>
      </main>
    `;
  }

  if (skillsTab === "sync_hub") {
    const accounts = snapshot.accounts;
    const defaultSource =
      (capSourceAccountId && accounts.some((a) => a.id === capSourceAccountId)
        ? capSourceAccountId
        : snapshot.activeAccountId || accounts[0]?.id) || "";
    const defaultTarget =
      (capTargetAccountId && accounts.some((a) => a.id === capTargetAccountId)
        ? capTargetAccountId
        : accounts.find((a) => a.id !== defaultSource)?.id || accounts[0]?.id) || "";
    const sourceOpts = accounts
      .map((a) => `<option value="${esc(a.id)}" ${a.id === defaultSource ? "selected" : ""}>${esc(a.alias)}</option>`)
      .join("");
    const targetOpts = accounts
      .map((a) => {
        const unsynced = sharedCapabilities.filter((c) => !c.syncedAccountIds.includes(a.id)).length;
        const suffix = sharedCapabilities.length > 0 ? ` (${bi(`待同步 ${unsynced}`, `${unsynced} pending`)})` : "";
        return `<option value="${esc(a.id)}" ${a.id === defaultTarget ? "selected" : ""}>${esc(a.alias)}${suffix}</option>`;
      })
      .join("");

    const unsyncedForTarget = sharedCapabilities.filter((c) => defaultTarget && !c.syncedAccountIds.includes(defaultTarget));

    const capCards = sharedCapabilities
      .map((c) => {
        const isSyncedToTarget = Boolean(defaultTarget && c.syncedAccountIds.includes(defaultTarget));
        const detailLine =
          c.kind === "mcp"
            ? [c.mcpTransport, c.mcpUrl, c.mcpCommand].filter(Boolean).join(" · ")
            : (c.content || "").slice(0, 220);
        return `
          <div class="panel-card">
            <div class="panel-card-head">
              <div>
                <div class="panel-card-title">
                  <span class="badge ${c.kind === "mcp" ? "ok" : ""}">${c.kind === "mcp" ? "MCP" : "Skill"}</span>
                  <span>${esc(c.name)}</span>
                  <span class="badge muted">${bi("来源", "From")}: ${esc(c.sourceAccountAlias)}</span>
                  ${isSyncedToTarget ? `<span class="badge ok">${t("capSyncedTag", languagePref)}</span>` : ""}
                </div>
                <div class="panel-card-desc">${esc(c.description || bi("无说明", "No description"))}</div>
              </div>
              <button class="icon-op danger" data-delete-cap="${esc(c.id)}" title="${t("capDelete", languagePref)}">${ICO.trash}</button>
            </div>
            ${detailLine ? `<div class="skill-preview">${esc(detailLine)}</div>` : ""}
            <div class="card-actions">
              <button class="btn xs primary" data-sync-one-cap="${esc(c.id)}" ${!defaultTarget ? "disabled" : ""}>${ICO.send} ${bi("同步到目标账号", "Sync to Target")}</button>
              <div class="spacer"></div>
              <span class="hint-text">${bi(`已同步 ${c.syncedAccountIds.length} 个号`, `Synced to ${c.syncedAccountIds.length}`)}</span>
            </div>
          </div>
        `;
      })
      .join("");

    return `
      <main class="stage">
        <div class="subbar">
          <span class="subbar-title">${ICO.sync} ${t("capHubTitle", languagePref)}</span>
          <div class="spacer"></div>
          ${
            accounts.length > 0 && sharedCapabilities.length > 0
              ? `<span class="hint-text">${t("capSyncSelected", languagePref)}</span>
                 <select class="select" id="cap-target-select" style="width:185px;padding:5px 9px;font-size:12px">${targetOpts}</select>
                 <button class="btn sm primary" id="btn-cap-batch-sync" ${unsyncedForTarget.length === 0 ? "disabled" : ""}>${ICO.zap} ${t("capBatchSync", languagePref)} (${unsyncedForTarget.length})</button>`
              : ""
          }
        </div>
        <div class="stage-body">
          <div class="panel-card" style="margin-bottom:14px;padding:14px 16px">
            <div class="panel-card-desc" style="margin-bottom:10px">${t("capHubDesc", languagePref)}</div>
            <div class="field-row" style="flex-wrap:wrap;gap:8px">
              ${
                accounts.length > 0
                  ? `<select class="select" id="cap-source-select" style="width:160px;padding:5px 9px;font-size:12px">${sourceOpts}</select>`
                  : ""
              }
              <button class="btn sm primary" id="btn-cap-send-audit" ${accounts.length === 0 ? "disabled" : ""}>${ICO.send} ${t("capStepAudit", languagePref)}</button>
              <button class="btn sm" id="btn-cap-read-reply" ${accounts.length === 0 ? "disabled" : ""}>${ICO.download} ${t("capStepRead", languagePref)}</button>
              <button class="btn sm" id="btn-cap-toggle-paste">${ICO.fileText} ${t("capStepPaste", languagePref)}</button>
            </div>
            ${
              capPasteOpen
                ? `<div style="margin-top:10px;display:flex;flex-direction:column;gap:8px">
                    <textarea id="cap-paste-textarea" class="textarea mono" rows="5" placeholder="${bi("粘贴 Muse 返回的 JSON 代码块…", "Paste JSON code block returned by Muse…")}">${esc(capPasteText)}</textarea>
                    <div class="field-row">
                      <button class="btn sm primary" id="btn-cap-import-pasted">${ICO.plus} ${bi("解析并入库", "Parse & Import")}</button>
                    </div>
                  </div>`
                : ""
            }
          </div>
          <div class="section-grid">${capCards || `<div class="hint-text">${t("capEmpty", languagePref)}</div>`}</div>
        </div>
      </main>
    `;
  }

  const pluginCards = snapshot.plugins
    .map((pl) => {
      const featureBadges = [
        pl.builtin ? `<span class="badge">内置</span>` : `<span class="badge ok">自定义</span>`,
        `<span class="badge muted">v${esc(pl.version)}</span>`,
        pl.customCss ? `<span class="badge muted">CSS</span>` : "",
        pl.slashCommands?.length ? `<span class="badge muted">${pl.slashCommands.length} Slash</span>` : "",
        pl.webhooks?.length ? `<span class="badge muted">${pl.webhooks.length} Webhook</span>` : "",
        pl.bundledSkills?.length ? `<span class="badge muted">${pl.bundledSkills.length} 技能</span>` : "",
      ]
        .filter(Boolean)
        .join("");

      const webhooksHtml =
        pl.enabled && pl.webhooks?.length
          ? `<div style="display:flex;flex-direction:column;gap:6px;padding-top:8px;border-top:1px dashed var(--border)">
              ${pl.webhooks
                .map(
                  (wh) => `
                <div class="field-row">
                  <input class="input" data-wh-plugin-id="${esc(pl.id)}" data-wh-id="${esc(wh.id)}" placeholder="输入参数传递给 ${esc(wh.name)}…" style="padding:5px 9px;font-size:12px" />
                  <button class="btn xs primary" data-run-wh-plugin="${esc(pl.id)}" data-run-wh-id="${esc(wh.id)}">${ICO.play} ${esc(wh.name)}</button>
                </div>`
                )
                .join("")}
            </div>`
          : "";

      return `
        <div class="panel-card ${pl.enabled ? "" : "disabled-card"}">
          <div class="panel-card-head">
            <div>
              <div class="panel-card-title">
                <span>${esc(pl.name)}</span>
                ${featureBadges}
              </div>
              <div class="panel-card-desc">${esc(pl.description)}</div>
            </div>
            <input type="checkbox" class="switch" data-toggle-plugin="${esc(pl.id)}" ${pl.enabled ? "checked" : ""} />
          </div>
          ${webhooksHtml}
          <div class="card-actions">
            ${
              pl.id === "builtin-auto-approve" ||
              pl.id === "builtin-custom-theme-css" ||
              pl.id === "builtin-quota-keepalive" ||
              !pl.builtin
                ? `<button class="btn xs" data-config-plugin="${esc(pl.id)}">${ICO.sliders} 配置</button>`
                : ""
            }
            <div class="spacer"></div>
            <button class="icon-op" data-export-plugin="${esc(pl.id)}" title="导出插件 JSON">${ICO.download}</button>
            ${!pl.builtin ? `<button class="icon-op danger" data-delete-plugin="${esc(pl.id)}" title="卸载插件">${ICO.trash}</button>` : ""}
          </div>
        </div>
      `;
    })
    .join("");

  return `
    <main class="stage">
      <div class="subbar">
        <span class="subbar-title">${ICO.puzzle} Muse 插件管理</span>
        <div class="spacer"></div>
        <button class="btn sm primary" id="btn-top-install-plugin">${ICO.plus} 安装自定义插件</button>
      </div>
      <div class="stage-body">
        <div class="section-grid">${pluginCards}</div>
      </div>
    </main>
  `;
}

const MUSE_CODE_PRESETS: Array<{
  preset: MuseCodePresetKind;
  labelZh: string;
  labelEn: string;
  defaultName: string;
  baseUrl: string;
  authMode: MuseCodeAuthMode;
  defaultModel: string;
  hintZh: string;
  hintEn: string;
}> = [
  {
    preset: "magpie",
    labelZh: "本地 Magpie",
    labelEn: "Local Magpie",
    defaultName: "Magpie 本地网关",
    baseUrl: "http://127.0.0.1:3425/v1",
    authMode: "none",
    defaultModel: "",
    hintZh: "零配置对接本地 Magpie 订阅池（auth: none）",
    hintEn: "Zero-config local Magpie gateway (auth: none)",
  },
  {
    preset: "openrouter",
    labelZh: "OpenRouter",
    labelEn: "OpenRouter",
    defaultName: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    authMode: "bearer",
    defaultModel: "google/gemini-2.5-pro",
    hintZh: "一个 Key 切换 Gemini / GPT / Claude / DeepSeek",
    hintEn: "One key for Gemini / GPT / Claude / DeepSeek",
  },
  {
    preset: "gemini",
    labelZh: "Gemini 兼容接口",
    labelEn: "Gemini OpenAI-Compat",
    defaultName: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    authMode: "bearer",
    defaultModel: "gemini-2.5-pro",
    hintZh: "直连 Google AI Studio OpenAI 兼容端点",
    hintEn: "Direct Google AI Studio OpenAI-compatible endpoint",
  },
  {
    preset: "openai",
    labelZh: "OpenAI / GPT",
    labelEn: "OpenAI / GPT",
    defaultName: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    authMode: "bearer",
    defaultModel: "gpt-4.1",
    hintZh: "直连 OpenAI 官方 API 额度",
    hintEn: "Direct OpenAI API endpoint",
  },
  {
    preset: "claude",
    labelZh: "Claude (兼容网关)",
    labelEn: "Claude (Compat Gateway)",
    defaultName: "Claude (OpenRouter)",
    baseUrl: "https://openrouter.ai/api/v1",
    authMode: "bearer",
    defaultModel: "anthropic/claude-sonnet-4",
    hintZh: "Muse Code 仅支持 OpenAI 兼容协议：请填写 OpenRouter、本地 Magpie 或支持协议转换的中转站地址（不可直连 api.anthropic.com）",
    hintEn: "Muse Code requires OpenAI-compatible endpoints: use OpenRouter, local Magpie, or a compatible relay (direct api.anthropic.com is unsupported)",
  },
  {
    preset: "deepseek",
    labelZh: "DeepSeek",
    labelEn: "DeepSeek",
    defaultName: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    authMode: "bearer",
    defaultModel: "deepseek-chat",
    hintZh: "直连 DeepSeek 官方 API",
    hintEn: "Direct DeepSeek API endpoint",
  },
  {
    preset: "custom",
    labelZh: "自定义中转 / 本地",
    labelEn: "Custom Relay / Local",
    defaultName: "自定义 API",
    baseUrl: "",
    authMode: "bearer",
    defaultModel: "",
    hintZh: "任意 OpenAI 兼容中转站、CLIProxyAPI 或 Ollama",
    hintEn: "Any OpenAI-compatible relay, CLIProxyAPI, or Ollama",
  },
];

function openMuseCodeProviderModal(
  presetOrRec?: MuseCodePresetKind | MuseCodeProviderRecord
): void {
  if (presetOrRec && typeof presetOrRec === "object") {
    void openModal({
      kind: "muse_code_provider",
      editingId: presetOrRec.id,
      preset: presetOrRec.preset,
      name: presetOrRec.name,
      baseUrl: presetOrRec.baseUrl,
      apiKey: presetOrRec.apiKey || "",
      model: presetOrRec.model || "",
      authMode: presetOrRec.authMode || "bearer",
      testing: false,
      testResult: null,
      availableModels: presetOrRec.availableModels || [],
    });
    return;
  }
  const p = MUSE_CODE_PRESETS.find((x) => x.preset === (presetOrRec || "openrouter")) || MUSE_CODE_PRESETS[1];
  void openModal({
    kind: "muse_code_provider",
    editingId: null,
    preset: p.preset,
    name: p.defaultName,
    baseUrl: p.baseUrl,
    apiKey: "",
    model: p.defaultModel,
    authMode: p.authMode,
    testing: false,
    testResult: null,
    availableModels: [],
  });
}

function maskSecretInline(secret: string): string {
  const s = secret.trim();
  if (!s) return "";
  if (s.length <= 8) return "••••";
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

function renderSubViewNotice(): string {
  if (localToast) {
    return `<div class="notice-bar ${localToast.isError ? "error" : ""}" style="margin:0">
      <span class="notice-bar-text">${esc(localToast.text)}</span>
      <button class="notice-bar-close" id="btn-dismiss-notice" title="${bi("关闭提示", "Dismiss")}">${ICO.close}</button>
    </div>`;
  }
  if (snapshot?.notice && snapshot.notice !== dismissedSnapshotNotice) {
    return `<div class="notice-bar" style="margin:0">
      <span class="notice-bar-text">${esc(snapshot.notice)}</span>
      <button class="notice-bar-close" id="btn-dismiss-notice" title="${bi("关闭提示", "Dismiss")}">${ICO.close}</button>
    </div>`;
  }
  return "";
}

function renderMuseCodeStage(): string {
  if (!snapshot) return `<main class="stage"></main>`;
  const providers = snapshot.museCodeProviders || [];
  const st = snapshot.museCodeStatus;
  const isWin = snapshot.platform === "win32";
  const installCmd = isWin
    ? "irm https://dev.meta.ai/install.ps1 | iex"
    : "curl -fsSL https://dev.meta.ai/install.sh | bash";
  const isOfficialActive = !st?.currentBaseUrl || st.activeProviderId === "official";
  const activeProv = providers.find((p) => p.id === st?.activeProviderId) || null;
  const noticeHtml = renderSubViewNotice();

  const presetCards = MUSE_CODE_PRESETS.map(
    (p) => `
      <button class="mc-preset-card" data-mc-preset="${esc(p.preset)}" title="${esc(bi(p.hintZh, p.hintEn))}">
        <div class="mc-preset-top">
          <span class="mc-preset-name">${esc(bi(p.labelZh, p.labelEn))}</span>
          <span class="mc-preset-add">${ICO.plus}</span>
        </div>
        <div class="mc-preset-desc">${esc(bi(p.hintZh, p.hintEn))}</div>
      </button>
    `
  ).join("");

  const officialCard = `
    <div class="card mc-prov-card ${isOfficialActive ? "is-active" : ""}">
      <div class="row" style="justify-content:space-between;align-items:flex-start;gap:8px">
        <div style="min-width:0">
          <div style="font-weight:750;font-size:14px">${bi("Meta 官方默认", "Meta Official Default")}</div>
          <div class="hint-text" style="margin-top:3px;line-height:1.45">${bi("使用 Meta 官方 OAuth 登录与原生额度，不走第三方接口", "Uses native Meta OAuth login & built-in quota without third-party endpoints")}</div>
        </div>
        ${
          isOfficialActive
            ? `<span class="pill ok">${bi("当前生效", "Active")}</span>`
            : `<span class="pill">${bi("官方", "Official")}</span>`
        }
      </div>
      <div class="row" style="margin-top:auto;padding-top:12px;gap:8px;flex-wrap:wrap">
        <button class="btn sm ${isOfficialActive ? "" : "primary"}" data-mc-apply="official" ${isOfficialActive ? "disabled" : ""}>
          ${isOfficialActive ? bi("✓ 当前正在使用", "✓ Active") : bi("切回官方默认", "Switch to Official")}
        </button>
      </div>
    </div>
  `;

  const providerCards = providers
    .map((p) => {
      const active = st?.activeProviderId === p.id;
      const presetMeta = MUSE_CODE_PRESETS.find((x) => x.preset === p.preset);
      const authLabel =
        p.authMode === "none"
          ? bi("无鉴权 (none)", "No Auth (none)")
          : p.apiKey.trim()
            ? `Bearer ${maskSecretInline(p.apiKey)}`
            : bi("环境变量 META_API_KEY", "Env META_API_KEY");
      return `
        <div class="card mc-prov-card ${active ? "is-active" : ""}">
          <div class="row" style="justify-content:space-between;align-items:flex-start;gap:8px">
            <div style="min-width:0">
              <div class="row" style="gap:6px;flex-wrap:wrap">
                <span style="font-weight:750;font-size:14px">${esc(p.name)}</span>
                ${presetMeta ? `<span class="pill">${esc(bi(presetMeta.labelZh, presetMeta.labelEn))}</span>` : ""}
                ${p.lastLatencyMs ? `<span class="pill ok">${p.lastLatencyMs}ms</span>` : ""}
              </div>
              <div class="hint-text" style="margin-top:4px;word-break:break-all;font-family:var(--mono);font-size:11.5px">${esc(p.baseUrl)}</div>
            </div>
            ${active ? `<span class="pill ok">${bi("当前生效", "Active")}</span>` : ""}
          </div>
          <div class="row" style="margin-top:8px;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--text-2)">
            <span><strong>${bi("模型：", "Model: ")}</strong>${esc(p.model || bi("跟随服务端默认", "Server default"))}</span>
            <span><strong>${bi("鉴权：", "Auth: ")}</strong>${esc(authLabel)}</span>
          </div>
          <div class="row" style="margin-top:auto;padding-top:12px;gap:6px;flex-wrap:wrap">
            <button class="btn sm ${active ? "" : "primary"}" data-mc-apply="${esc(p.id)}" ${active ? "disabled" : ""}>
              ${active ? bi("✓ 当前正在使用", "✓ Active") : bi("立即启用", "Activate")}
            </button>
            <button class="btn sm" data-mc-test="${esc(p.id)}">${ICO.zap} ${bi("测速/拉模型", "Test & Fetch")}</button>
            <button class="btn sm" data-mc-sync-group="${esc(p.id)}" title="${bi("一键同步到群聊室外部 Agent，可在群里直接 @ 它", "Sync to Group Chat external agents")}">${ICO.groups} ${bi("同步到群聊", "Add to Group")}</button>
            <button class="btn sm" data-mc-edit="${esc(p.id)}">${bi("编辑", "Edit")}</button>
            <button class="btn sm danger" data-mc-del="${esc(p.id)}">${bi("删除", "Delete")}</button>
          </div>
        </div>
      `;
    })
    .join("");

  const activeNameLabel = isOfficialActive
    ? bi("Meta 官方默认", "Meta Official")
    : `${activeProv ? activeProv.name : st?.currentBaseUrl || "Custom"}${st?.currentModel ? ` · ${st.currentModel}` : ""}`;

  const onboardingStrip =
    providers.length === 0
      ? `
        <div class="mc-intro-box">
          <div class="mc-intro-what">
            <span class="pill" style="background:var(--panel-bg);border-color:var(--primary-soft-border);color:var(--primary)">${bi("功能说明", "What is this?")}</span>
            <p>${bi(
              "<strong>让你的 Muse 接入任何第三方模型。</strong>Muse Code 默认只走 Meta 官方模型；在这里一键接入你自己的 <strong>Gemini / Claude / GPT / DeepSeek / OpenRouter 或本地网关</strong>，点击即热切生效（Key 不落盘、免重启终端），还能一键同步到「群聊室」协作。",
              "<strong>Connect your Muse to any third-party model.</strong> Muse Code defaults to Meta's built-in model — plug in your own <strong>Gemini, Claude, GPT, DeepSeek, OpenRouter, or local gateway</strong> in one click, hot-switch live with keys kept off disk, and sync into Group Chat."
            )}</p>
          </div>
          <div class="mc-guide">
            <div class="mc-guide-step ${st?.cliInstalled ? "done" : ""}">
              <span class="mc-step-num">${st?.cliInstalled ? "✓" : "1"}</span>
              <div>
                <strong>${bi("安装 Muse Code CLI", "Install Muse Code CLI")}</strong>
                <span>${st?.cliInstalled ? bi("已检测到本机 CLI，可直接切换模型", "CLI detected and ready") : bi("还没装？点下方「复制安装命令」到终端执行", "Click Copy Install Cmd below and run in terminal")}</span>
              </div>
            </div>
            <div class="mc-guide-step">
              <span class="mc-step-num">2</span>
              <div>
                <strong>${bi("选一个预设填入 API Key", "Pick a Preset & Add Key")}</strong>
                <span>${bi("支持 Gemini / OpenAI / Claude 网关 / DeepSeek / 本地 Magpie", "Works with Gemini, OpenAI, Claude gateways, DeepSeek & Magpie")}</span>
              </div>
            </div>
            <div class="mc-guide-step">
              <span class="mc-step-num">3</span>
              <div>
                <strong>${bi("点「立即启用」热切生效", "Click Activate to Hot-Switch")}</strong>
                <span>${bi("终端里直接跑 muse 立即用新模型，无需重启或改环境变量", "Run muse in terminal immediately — no restarts or env edits")}</span>
              </div>
            </div>
          </div>
        </div>
      `
      : "";

  return `
    <main class="stage">
      <div class="stage-body">
        <div class="centered-canvas">
          <div class="canvas-header">
            <div>
              <h1>${ICO.terminal} Muse Code · ${bi("终端编程模型热切", "CLI Model Switcher")}</h1>
              <p class="hint-text" style="margin:4px 0 0">${bi("让你的 Muse（Muse Code）一键接入任何第三方模型与本地网关，自动保留 MCP 配置，明文 Key 不落盘。", "Connect your Muse (Muse Code) to any third-party model or local gateway in one click while keeping MCP settings safe and API keys off disk.")}</p>
            </div>
            <div class="row" style="gap:8px;flex-shrink:0">
              <button class="btn sm" id="btn-mc-refresh">${ICO.refresh} ${bi("刷新", "Refresh")}</button>
              <button class="btn sm primary" id="btn-mc-add">${ICO.plus} ${bi("新增供应商", "Add Provider")}</button>
            </div>
          </div>

          ${noticeHtml}
          <div class="mc-subtabs" role="tablist">
            <button type="button" role="tab" aria-selected="${museCodeSubTab === "cli" ? "true" : "false"}" class="mc-subtab-btn ${museCodeSubTab === "cli" ? "active" : ""}" data-mc-subtab="cli">${ICO.terminal}<span>${bi("终端模型热切（Muse Code）", "CLI Model Switcher")}</span></button>
            <button type="button" role="tab" aria-selected="${museCodeSubTab === "automation" ? "true" : "false"}" class="mc-subtab-btn ${museCodeSubTab === "automation" ? "active" : ""}" data-mc-subtab="automation">${ICO.zap}<span>${bi("外部连接与自动化（MCP / 桥接 / MuseLink）", "MCP Gateway & Automation")}</span></button>
          </div>
          <div class="mc-subtab-pane" style="${museCodeSubTab === "cli" ? "" : "display:none"}">
            ${onboardingStrip}

            <div class="mc-status-grid">
            <div class="card mc-status-card">
              <div class="mc-status-head">
                <span class="mc-status-label">${bi("当前生效配置", "Active Configuration")}</span>
                <span class="pill ${st?.cliInstalled ? "ok" : ""}">
                  ${st?.cliInstalled ? bi("✓ CLI 已安装", "✓ CLI Installed") : bi("未检测到 muse CLI", "CLI Not Installed")}
                </span>
              </div>
              <div class="mc-status-value">${esc(activeNameLabel)}</div>
              <div class="hint-text mc-mono-line" title="${esc(st?.settingsPath || "~/.config/muse/settings.json")}">
                ${esc(st?.settingsPath || "~/.config/muse/settings.json")}
              </div>
              <div class="row" style="margin-top:auto;padding-top:10px;gap:6px;flex-wrap:wrap">
                ${
                  !st?.cliInstalled
                    ? `<button class="btn xs primary" id="btn-mc-copy-install" data-install-cmd="${esc(installCmd)}">${ICO.terminal} ${bi("复制安装命令", "Copy Install Cmd")}</button>`
                    : ""
                }
                <button class="btn xs" id="btn-mc-open-file">${ICO.folder} ${bi("查看配置文件", "Reveal File")}</button>
                ${
                  st?.hasBackup
                    ? `<button class="btn xs" id="btn-mc-restore-bak">${ICO.refresh} ${bi("还原备份", "Restore Backup")}</button>`
                    : ""
                }
                ${
                  !isOfficialActive
                    ? `<button class="btn xs" data-mc-apply="official">${bi("恢复官方默认", "Reset Official")}</button>`
                    : ""
                }
              </div>
            </div>

            <div class="card mc-status-card">
              <div class="mc-status-head">
                <span class="mc-status-label">${bi("本机热切代理", "Local Hot-Switch Proxy")}</span>
                <span class="pill ${st?.proxy?.running ? "ok" : ""}">
                  ${
                    st?.proxy?.enabled
                      ? st.proxy.running
                        ? bi("● 运行中", "● Running")
                        : bi("启动中…", "Starting…")
                      : bi("直连模式", "Direct Mode")
                  }
                </span>
              </div>
              <div class="mc-status-value" style="font-family:var(--mono);font-size:13.5px">
                ${st?.proxy?.enabled ? esc(st.proxy.baseUrl || "http://127.0.0.1:18421/v1") : bi("已关闭（API Key 写入配置文件）", "Off (Writes key to settings.json)")}
              </div>
              <div class="hint-text" style="font-size:12px;line-height:1.45">
                ${bi(
                  "推荐开启：明文 API Key 不落盘、切模型免重启终端，并自动统计精确 Token。",
                  "Recommended: keeps API keys off disk, hot-switches without terminal restarts, and tracks exact tokens."
                )}
                ${st?.proxy?.requestsHandled ? ` · ${bi("已转发", "Forwarded")} ${st.proxy.requestsHandled} ${bi("次", "reqs")}` : ""}
                ${st?.proxy?.lastError ? `<div style="color:var(--danger);margin-top:4px">${esc(st.proxy.lastError)}</div>` : ""}
              </div>
              <div class="row" style="margin-top:auto;padding-top:10px;gap:6px;flex-wrap:wrap">
                <button class="btn xs ${st?.proxy?.enabled ? "" : "primary"}" id="btn-mc-toggle-proxy">
                  ${st?.proxy?.enabled ? bi("切回直连模式", "Switch to Direct") : bi("开启热切代理", "Enable Proxy")}
                </button>
                <button class="btn xs" id="btn-mc-open-usage">${ICO.chart} ${bi("查看用量统计", "Usage Stats")}</button>
              </div>
            </div>
          </div>
          </div>

          <div class="mc-subtab-pane" style="${museCodeSubTab === "automation" ? "" : "display:none"}">
          <div class="card mc-status-card ui-accordion ${isAccordionOpen("auto-mcp", true) ? "open" : ""}" data-accordion-box="auto-mcp" style="margin-top:0">
            <button type="button" class="ui-acc-head" data-accordion-toggle="auto-mcp" aria-expanded="${isAccordionOpen("auto-mcp", true) ? "true" : "false"}">
              <span class="ui-acc-head-left">
                <span class="mc-status-label">${bi("外部开发工具直连网关（Local MCP Gateway）", "External Dev Tool Gateway (Local MCP)")}</span>
              </span>
              <span class="ui-acc-head-right">
                <span class="pill ${mcpGatewayStatusCache?.running ? "ok" : ""}">
                  ${
                    mcpGatewayStatusCache?.enabled
                      ? mcpGatewayStatusCache.running
                        ? bi("● 监听中 · 127.0.0.1", "● Listening · 127.0.0.1")
                        : bi("启动中…", "Starting…")
                      : bi("已关闭（按需开启）", "Off (Opt-in)")
                  }
                </span>
                <span class="ui-acc-chev">▾</span>
              </span>
            </button>
            <div class="ui-acc-body"><div class="ui-acc-inner">
            <div class="mc-status-value" style="font-family:var(--mono);font-size:13px">
              ${
                mcpGatewayStatusCache?.enabled
                  ? esc(mcpGatewayStatusCache.endpointUrl || `http://127.0.0.1:${DEFAULT_MCP_GATEWAY_PORT}/mcp`)
                  : bi("让 Claude Code / Cursor / Codex 直接调用本地 Muse 多号池", "Let Claude Code / Cursor / Codex dispatch prompts to your local Muse pool")
              }
            </div>
            <div class="hint-text" style="font-size:12px;line-height:1.5">
              ${bi(
                "仅监听本机回环 127.0.0.1 并强制 Bearer Token 鉴权；对外暴露 7 个标准 MCP 工具（muse_list_accounts / muse_send_prompt / muse_read_latest_output / muse_switch_account / muse_upload_file / muse_download_media / muse_warmup_account）。其中 muse_upload_file 仅允许读取下方「本机电脑桥接」白名单目录内 ≤ 20 MB 文件。",
                "Loopback-only (127.0.0.1) with Bearer token auth. Exposes 7 standard MCP tools including local file upload (whitelisted Local Bridge dirs, ≤20 MB), media download, and account container warmup."
              )}
              ${
                mcpGatewayStatusCache?.token
                  ? ` · Token: <code class="mono">${esc(maskMcpGatewayToken(mcpGatewayStatusCache.token))}</code>`
                  : ""
              }
              ${mcpGatewayStatusCache?.requestsHandled ? ` · ${bi("已响应", "Handled")} ${mcpGatewayStatusCache.requestsHandled} ${bi("次", "reqs")}` : ""}
              ${mcpGatewayStatusCache?.lastError ? `<div style="color:var(--danger);margin-top:4px">${esc(mcpGatewayStatusCache.lastError)}</div>` : ""}
            </div>
            <div class="row" style="padding-top:10px;gap:6px;flex-wrap:wrap;align-items:center">
              <button class="btn xs ${mcpGatewayStatusCache?.enabled ? "" : "primary"}" id="btn-mcp-gw-toggle">
                ${mcpGatewayStatusCache?.enabled ? bi("关闭直连网关", "Disable Gateway") : bi("开启直连网关", "Enable Gateway")}
              </button>
              <label style="display:inline-flex;align-items:center;gap:4px;font-size:11.5px;margin:0">
                <span>${bi("端口", "Port")}</span>
                <input id="inp-mcp-gw-port" class="input mono" type="number" min="1024" max="65535" style="width:74px;height:24px;font-size:11.5px;padding:0 6px" value="${mcpGatewayStatusCache?.port || DEFAULT_MCP_GATEWAY_PORT}" />
              </label>
              <button class="btn xs" id="btn-mcp-gw-save-port">${bi("应用端口", "Apply Port")}</button>
              <button class="btn xs" id="btn-mcp-warmup-all" ${warmupInProgress ? "disabled" : ""}>
                ${warmupInProgress ? bi("预热中…", "Warming…") : bi("⚡ 一键预热全部账号", "⚡ Warm Up All Accounts")}
              </button>
              <label style="display:inline-flex;align-items:center;gap:4px;font-size:11.5px;cursor:pointer;margin:0 0 0 4px">
                <input type="checkbox" id="chk-auto-warmup" ${snapshot?.settings.autoWarmupOnStart ? "checked" : ""} />
                <span>${bi("启动时自动预热", "Auto-warmup on start")}</span>
              </label>
              ${
                mcpGatewayStatusCache?.enabled && mcpGatewayStatusCache.token
                  ? `<button class="btn xs" id="btn-mcp-copy-claude">${ICO.terminal} ${bi("复制 Claude Code 命令", "Copy Claude Code")}</button>
                     <button class="btn xs" id="btn-mcp-copy-cursor">${bi("复制 Cursor JSON", "Copy Cursor JSON")}</button>
                     <button class="btn xs" id="btn-mcp-copy-codex">${bi("复制 Codex TOML", "Copy Codex TOML")}</button>
                     <button class="btn xs ghost" id="btn-mcp-rotate-token">${bi("重置 Token", "Rotate Token")}</button>`
                  : ""
              }
            </div>
            </div></div>
          </div>

          ${(() => {
            const ml = museLinkDetectCache;
            const mlStatusLabel = ml
              ? ml.running
                ? bi("● MuseLink 运行中", "● MuseLink Running")
                : ml.installed
                  ? bi("已安装（未运行）", "Installed (Idle)")
                  : bi("未检测到", "Not Detected")
              : bi("检测中…", "Checking…");
            const mlBindings = loadMuseLinkBindings();
            const accs = snapshot?.accounts || [];
            if (!museLinkSelectedAccountId || !accs.some((a) => a.id === museLinkSelectedAccountId)) {
              museLinkSelectedAccountId = snapshot?.activeAccountId || accs[0]?.id || "";
            }
            const curBind = museLinkSelectedAccountId ? mlBindings[museLinkSelectedAccountId] : undefined;
            const boundCount = Object.keys(mlBindings).length;
            return `<div class="card mc-status-card ui-accordion ${isAccordionOpen("auto-muselink", false) ? "open" : ""}" data-accordion-box="auto-muselink">
              <button type="button" class="ui-acc-head" data-accordion-toggle="auto-muselink" aria-expanded="${isAccordionOpen("auto-muselink", false) ? "true" : "false"}">
                <span class="ui-acc-head-left">
                  <span class="mc-status-label">${bi("MuseLink 生态协同（MIT 开源联动 · 防冷启动）", "MuseLink Synergy (MIT Ecosystem · Zero Cold-Start)")}</span>
                </span>
                <span class="ui-acc-head-right">
                  <span class="pill ${ml?.running ? "ok" : ""}">${mlStatusLabel}</span>
                  <span class="ui-acc-chev">▾</span>
                </span>
              </button>
              <div class="ui-acc-body"><div class="ui-acc-inner">
              <div class="hint-text" style="font-size:12px;line-height:1.55">
                ${bi(
                  "Muse Switcher 负责多号容器隔离、自动预热与本地 MCP 网关；搭配开源项目 Aenvo/MuseLink（官方自定义连接器 + 沙箱命令），可实现「多号常驻预热 + 双向文件收发」。开启上方「启动时自动预热」可彻底消除脚本/连接器首次调用冷启动超时。",
                  "Muse Switcher handles isolated multi-account containers, pre-warming, and local MCP; pair with Aenvo/MuseLink for official custom connector file/sandbox access without cold-start delays."
                )}
                ${boundCount > 0 ? ` · ${bi(`已登记 ${boundCount} 个账号的连接器备忘`, `${boundCount} account connector memo(s)`)}` : ""}
              </div>
              <div class="row" style="padding-top:8px;gap:6px;flex-wrap:wrap;align-items:center">
                <button class="btn xs" id="btn-ml-refresh">${bi("刷新检测", "Re-check")}</button>
                <button class="btn xs" id="btn-ml-open-repo">${bi("打开 MuseLink GitHub", "Open MuseLink GitHub")}</button>
                <button class="btn xs" id="btn-ml-warmup-all" ${warmupInProgress ? "disabled" : ""}>
                  ${warmupInProgress ? bi("预热中…", "Warming…") : bi("预热全部账号供连接器调用", "Warm Up Accounts for Connector")}
                </button>
              </div>
              ${
                accs.length > 0
                  ? `<div style="margin-top:10px;padding-top:8px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:6px">
                      <div style="font-size:11.5px;color:var(--text-muted)">${bi("按账号管理 MuseLink 连接器地址与 Token 备忘（仅存本机，方便多号切换不串号）：", "Per-account MuseLink connector URL & token memo (local-only):")}</div>
                      <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
                        <select id="sel-ml-account" class="input" style="height:26px;font-size:11.5px;padding:0 6px;min-width:130px">
                          ${accs.map((a) => `<option value="${esc(a.id)}" ${a.id === museLinkSelectedAccountId ? "selected" : ""}>${esc(a.alias || a.email || a.id.slice(0, 6))}${mlBindings[a.id] ? " ✓" : ""}</option>`).join("")}
                        </select>
                        <input id="inp-ml-url" class="input mono" style="flex:1;min-width:170px;height:26px;font-size:11.5px;padding:0 8px" placeholder="https://xxx.ts.net/agent/v1" value="${esc(curBind?.connectorUrl || "")}" />
                        <input id="inp-ml-token" class="input mono" style="width:150px;height:26px;font-size:11.5px;padding:0 8px" placeholder="${bi("Token 备注/片段", "Token memo")}" value="${esc(curBind?.tokenHint || "")}" />
                        <button class="btn xs primary" id="btn-ml-save-bind">${bi("保存", "Save")}</button>
                        ${curBind?.connectorUrl ? `<button class="btn xs" id="btn-ml-copy-url">${bi("复制地址", "Copy URL")}</button>` : ""}
                        ${curBind?.tokenHint ? `<button class="btn xs" id="btn-ml-copy-token">${bi("复制 Token", "Copy Token")}</button>` : ""}
                        ${curBind ? `<button class="btn xs ghost" id="btn-ml-del-bind">${bi("清除", "Clear")}</button>` : ""}
                      </div>
                    </div>`
                  : ""
              }
              </div></div>
            </div>`;
          })()}

          <div class="card mc-status-card ui-accordion ${isAccordionOpen("auto-bridge", Boolean(snapshot?.settings.localBridge?.enabled)) ? "open" : ""}" data-accordion-box="auto-bridge">
            <button type="button" class="ui-acc-head" data-accordion-toggle="auto-bridge" aria-expanded="${isAccordionOpen("auto-bridge", Boolean(snapshot?.settings.localBridge?.enabled)) ? "true" : "false"}">
              <span class="ui-acc-head-left">
                <span class="mc-status-label">${bi("本机电脑桥接（让 Muse 安全操作本机目录）", "Local Computer Bridge (Let Muse Access Whitelisted Folders)")}</span>
              </span>
              <span class="ui-acc-head-right">
                <span class="pill ${snapshot?.settings.localBridge?.enabled ? "ok" : ""}">
                  ${snapshot?.settings.localBridge?.enabled ? bi("● 已开启 · 沙箱保护", "● Active · Sandboxed") : bi("已关闭（按需开启）", "Off (Opt-in)")}
                </span>
                <span class="ui-acc-chev">▾</span>
              </span>
            </button>
            <div class="ui-acc-body"><div class="ui-acc-inner">
            <div class="hint-text" style="font-size:12px;line-height:1.55">
              ${bi(
                "仅允许在下方白名单目录内执行（符号链接防逃逸校验）；写入文件与终端命令默认每次弹窗人工审批，执行结果自动回传给 Muse 对话。",
                "Strictly sandboxed to whitelisted folders (symlink-checked); file writes and shell commands always require explicit confirmation before returning results to Muse."
              )}
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">
              ${
                (snapshot?.settings.localBridge?.allowedDirs || []).length > 0
                  ? (snapshot?.settings.localBridge?.allowedDirs || [])
                      .map(
                        (dir) => `<span class="badge muted mono" style="display:inline-flex;align-items:center;gap:5px;padding:3px 8px">
                          <span>${esc(dir)}</span>
                          <button type="button" data-lb-remove-dir="${esc(dir)}" style="border:0;background:transparent;color:inherit;cursor:pointer;padding:0;font-weight:700" title="${bi("移除目录", "Remove")}">×</button>
                        </span>`
                      )
                      .join("")
                  : `<span class="hint-text">${bi("尚未添加白名单目录", "No whitelisted folder added yet")}</span>`
              }
            </div>
            <div class="row" style="padding-top:10px;gap:12px;flex-wrap:wrap;align-items:center">
              <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;margin:0;cursor:pointer">
                <input type="checkbox" id="cb-lb-auto-read" ${snapshot?.settings.localBridge?.autoApproveReads ? "checked" : ""} />
                <span>${bi("只读工具自动执行（列目录/读文件）", "Auto-run read-only tools")}</span>
              </label>
              <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;margin:0;cursor:pointer">
                <input type="checkbox" id="cb-lb-allow-shell" ${snapshot?.settings.localBridge?.allowShell ? "checked" : ""} />
                <span>${bi("允许终端命令（shell_run，仍需每次人工审批）", "Allow shell_run (always prompts)")}</span>
              </label>
            </div>
            <div class="row" style="padding-top:10px;gap:6px;flex-wrap:wrap;align-items:center">
              <button class="btn xs ${snapshot?.settings.localBridge?.enabled ? "" : "primary"}" id="btn-lb-toggle">
                ${snapshot?.settings.localBridge?.enabled ? bi("关闭本机桥接", "Disable Bridge") : bi("开启本机桥接", "Enable Bridge")}
              </button>
              <button class="btn xs" id="btn-lb-add-dir">${ICO.folder} ${bi("+ 添加白名单目录", "+ Add Folder")}</button>
              ${
                snapshot?.settings.localBridge?.enabled && (snapshot?.settings.localBridge?.allowedDirs || []).length > 0
                  ? `<button class="btn xs primary" id="btn-lb-mount-active">${ICO.send} ${bi("挂载到当前 Muse 对话", "Mount into Active Muse")}</button>`
                  : ""
              }
            </div>
            </div></div>
          </div>
          </div>

          <div class="mc-subtab-pane" style="${museCodeSubTab === "cli" ? "" : "display:none"}">
          <div class="mc-block">
            <div class="mc-block-head">
              <h2>${bi("我的供应商", "My Providers")}</h2>
              <span class="pill">${providers.length + 1} ${bi("个可用", "available")}</span>
            </div>
            <div class="section-grid">
              ${officialCard}
              ${
                providers.length > 0
                  ? providerCards
                  : `<button class="mc-empty-add-card" data-mc-preset="openrouter">
                      ${ICO.plus}
                      <strong>${bi("添加你的第一个第三方供应商", "Add Your First Custom Provider")}</strong>
                      <span>${bi("支持 OpenRouter、Gemini、OpenAI、Claude 兼容网关、DeepSeek 或本地 Magpie", "Connect OpenRouter, Gemini, OpenAI, Claude gateways, DeepSeek, or local Magpie")}</span>
                    </button>`
              }
            </div>
          </div>
          </div>

          <div class="mc-subtab-pane" style="${museCodeSubTab === "cli" ? "" : "display:none"}">
          <div class="mc-block">
            <div class="mc-block-head">
              <h2>${bi("一键添加常用预设", "Quick-Add Presets")}</h2>
              <span class="hint-text" style="font-size:12px">${bi("点击任意平台自动填好接口地址与默认模型", "Click any provider to pre-fill endpoint & model")}</span>
            </div>
            <div class="mc-preset-grid">${presetCards}</div>
          </div>
          </div>
        </div>
      </div>
    </main>
  `;
}

function formatHourAxisLabel(ms: number): string {
  const d = new Date(ms);
  const h = d.getHours();
  const axisLang = resolvedUiLang();
  if (axisLang === "en-US") {
    if (h === 0) return "12 AM";
    if (h < 12) return `${h} AM`;
    if (h === 12) return "12 PM";
    return `${h - 12} PM`;
  }
  if (axisLang === "ko-KR") {
    if (h === 0) return "오전 12시";
    if (h < 12) return `오전 ${h}시`;
    if (h === 12) return "오후 12시";
    return `오후 ${h - 12}시`;
  }
  if (axisLang === "ru-RU") {
    return `${String(h).padStart(2, "0")}:00`;
  }
  if (axisLang === "vi-VN") {
    return `${h}g`;
  }
  if (axisLang === "id-ID") {
    return `${String(h).padStart(2, "0")}:00`;
  }
  if (h === 0) return "凌晨0时";
  if (h < 6) return `凌晨${h}时`;
  if (h < 12) return `上午${h}时`;
  if (h === 12) return "中午12时";
  if (h < 18) return `下午${h - 12}时`;
  return `晚上${h - 12}时`;
}

function niceChartMax(rawMax: number): number {
  if (rawMax <= 0) return 100;
  const exp = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const frac = rawMax / exp;
  let nice = 10;
  if (frac <= 1.2) nice = 1.2;
  else if (frac <= 1.5) nice = 1.5;
  else if (frac <= 2) nice = 2;
  else if (frac <= 3) nice = 3;
  else if (frac <= 5) nice = 5;
  else if (frac <= 6) nice = 6;
  else if (frac <= 8) nice = 8;
  return Math.max(10, Math.ceil(nice * exp));
}

/** Monotone cubic spline (Fritsch-Carlson) so smooth curves never undershoot below y=0. */
function buildMonotonePath(pts: Array<{ x: number; y: number }>, baseY: number): { line: string; area: string } {
  if (pts.length === 0) return { line: "", area: "" };
  if (pts.length === 1) {
    const p = pts[0];
    return {
      line: `M ${p.x.toFixed(1)} ${p.y.toFixed(1)}`,
      area: `M ${p.x.toFixed(1)} ${baseY.toFixed(1)} L ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${p.x.toFixed(1)} ${baseY.toFixed(1)} Z`,
    };
  }
  const n = pts.length;
  const dx: number[] = [];
  const dy: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1].x - pts[i].x || 1);
    dy.push(pts[i + 1].y - pts[i].y);
    m.push(dy[i] / dx[i]);
  }
  const t: number[] = new Array(n).fill(0);
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      t[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      t[i] = (w1 + w2) / (w1 / m[i - 1] + w2 / m[i]);
    }
  }
  let line = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const h = dx[i] / 3;
    const c1x = p0.x + h;
    const c1y = Math.min(baseY, p0.y + t[i] * h);
    const c2x = p1.x - h;
    const c2y = Math.min(baseY, p1.y - t[i + 1] * h);
    line += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  const last = pts[n - 1];
  const area = `${line} L ${last.x.toFixed(1)} ${baseY.toFixed(1)} L ${pts[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`;
  return { line, area };
}

function renderSmoothUsageChart(
  points: Array<{
    axisLabel: string;
    tooltip: string;
    museTokens: number;
    byokTokens: number;
  }>,
  tickIndices: number[]
): string {
  const W = 540;
  const H = 186;
  const padL = 44;
  const padR = 14;
  const padT = 14;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const baseY = padT + plotH;

  const rawMax = Math.max(0, ...points.map((p) => Math.max(p.museTokens, p.byokTokens)));
  const maxY = niceChartMax(rawMax);
  const count = points.length;
  const xFor = (i: number) => (count <= 1 ? padL + plotW / 2 : padL + (i / (count - 1)) * plotW);
  const yFor = (v: number) => baseY - Math.max(0, Math.min(1, v / maxY)) * plotH;

  const musePts = points.map((p, i) => ({ x: xFor(i), y: yFor(p.museTokens) }));
  const byokPts = points.map((p, i) => ({ x: xFor(i), y: yFor(p.byokTokens) }));
  const hasMuse = points.some((p) => p.museTokens > 0);
  const hasByok = points.some((p) => p.byokTokens > 0);

  const musePath = buildMonotonePath(musePts, baseY);
  const byokPath = buildMonotonePath(byokPts, baseY);

  const yTicks = [0, Math.round(maxY / 2), maxY];
  const gridLines = yTicks
    .map((val) => {
      const y = yFor(val);
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" class="${val === 0 ? "usage-axis-base" : "usage-grid-line"}" />
        <text x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" class="usage-axis-label">${esc(formatCompactTokens(val))}</text>
      `;
    })
    .join("");

  const xLabels = tickIndices
    .filter((idx) => idx >= 0 && idx < count)
    .map((idx, pos, arr) => {
      const anchor = pos === 0 ? "start" : pos === arr.length - 1 ? "end" : "middle";
      return `<text x="${xFor(idx).toFixed(1)}" y="${H - 6}" text-anchor="${anchor}" class="usage-axis-label">${esc(points[idx].axisLabel)}</text>`;
    })
    .join("");

  const bandW = count > 1 ? plotW / (count - 1) : plotW;
  const hitZones = points
    .map((p, i) => {
      const cx = xFor(i);
      const rx = Math.max(padL, cx - bandW / 2);
      const rw = Math.min(W - padR - rx, i === 0 || i === count - 1 ? bandW / 2 + 2 : bandW);
      const peakVal = Math.max(p.museTokens, p.byokTokens);
      const dotY = yFor(peakVal);
      return `
        <g class="usage-hit-band">
          <title>${esc(p.tooltip)}</title>
          <rect x="${rx.toFixed(1)}" y="${padT}" width="${Math.max(4, rw).toFixed(1)}" height="${plotH}" fill="transparent" />
          <line x1="${cx.toFixed(1)}" y1="${padT}" x2="${cx.toFixed(1)}" y2="${baseY}" class="usage-hover-guide" />
          ${peakVal > 0 ? `<circle cx="${cx.toFixed(1)}" cy="${dotY.toFixed(1)}" r="3.6" class="usage-hover-dot" />` : ""}
        </g>
      `;
    })
    .join("");

  return `
    <svg class="usage-area-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Token trend chart">
      <defs>
        <linearGradient id="usageGradMuse" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#6366f1" stop-opacity="0.26" />
          <stop offset="100%" stop-color="#6366f1" stop-opacity="0.01" />
        </linearGradient>
        <linearGradient id="usageGradByok" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#10b981" stop-opacity="0.26" />
          <stop offset="100%" stop-color="#10b981" stop-opacity="0.01" />
        </linearGradient>
      </defs>
      ${gridLines}
      ${
        hasMuse
          ? `<path d="${musePath.area}" fill="url(#usageGradMuse)" />
             <path d="${musePath.line}" fill="none" stroke="#6366f1" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />`
          : ""
      }
      ${
        hasByok
          ? `<path d="${byokPath.area}" fill="url(#usageGradByok)" />
             <path d="${byokPath.line}" fill="none" stroke="#10b981" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />`
          : ""
      }
      ${
        !hasMuse && !hasByok
          ? `<line x1="${padL}" y1="${baseY}" x2="${W - padR}" y2="${baseY}" stroke="#6366f1" stroke-width="1.5" stroke-opacity="0.35" />`
          : ""
      }
      ${xLabels}
      ${hitZones}
    </svg>
  `;
}

function renderUsageStage(): string {
  if (!snapshot) return `<main class="stage"></main>`;
  const summary = aggregateUsageLedger(snapshot.usageLedger, usageRange);
  const accMap = new Map(snapshot.accounts.map((a) => [a.id, a]));
  const noticeHtml = renderSubViewNotice();
  const is24h = usageRange === "24h" || usageRange === "today";

  const ranges: Array<{ id: UsageRange; zh: string; en: string }> = [
    { id: "24h", zh: "过去 24 小时", en: "24 Hours" },
    { id: "7d", zh: "7 天", en: "7 Days" },
    { id: "30d", zh: "30 天", en: "30 Days" },
    { id: "all", zh: "全部", en: "All Time" },
  ];
  const rangeBtns = ranges
    .map(
      (r) =>
        `<button class="btn xs ${usageRange === r.id || (usageRange === "today" && r.id === "24h") ? "primary" : ""}" data-usage-range="${r.id}">${bi(r.zh, r.en)}</button>`
    )
    .join("");

  const grandTotal = summary.museEstimatedTotalTokens + summary.byokTotalTokens;
  const museShare = grandTotal > 0 ? Math.round((summary.museEstimatedTotalTokens / grandTotal) * 1000) / 10 : 0;
  const byokShare = grandTotal > 0 ? Math.round((summary.byokTotalTokens / grandTotal) * 1000) / 10 : 0;

  let chartHtml = "";
  if (is24h) {
    const pts = summary.hourlySeries.map((h) => {
      const endD = new Date(h.hourStartMs + 3_600_000);
      const endLabel = `${String(endD.getHours()).padStart(2, "0")}:${String(endD.getMinutes()).padStart(2, "0")}`;
      const span = `${h.label}–${endLabel}`;
      return {
        axisLabel: formatHourAxisLabel(h.hourStartMs),
        tooltip: `${span} · Muse ≈ ${formatCompactTokens(h.museEstimatedTokens)} (${h.museTurns}${bi("轮", "t")}) · BYOK ${formatCompactTokens(h.byokTokens)} (${h.byokRequests}${bi("次", " req")})`,
        museTokens: h.museEstimatedTokens,
        byokTokens: h.byokTokens,
      };
    });
    chartHtml = renderSmoothUsageChart(pts, [0, 6, 12, 18, 23]);
  } else {
    const days = summary.dailySeries.slice(-30);
    if (days.length >= 2) {
      const pts = days.map((d) => ({
        axisLabel: d.date.slice(5),
        tooltip: `${d.date} · Muse ≈ ${formatCompactTokens(d.museEstimatedTokens)} (${d.museTurns}${bi("轮", "t")}) · BYOK ${formatCompactTokens(d.byokTokens)} (${d.byokRequests}${bi("次", " req")})`,
        museTokens: d.museEstimatedTokens,
        byokTokens: d.byokTokens,
      }));
      const mid = Math.floor((pts.length - 1) / 2);
      chartHtml = renderSmoothUsageChart(pts, [0, mid, pts.length - 1]);
    } else if (days.length === 1) {
      const d = days[0];
      const pts = [
        { axisLabel: "", tooltip: "", museTokens: 0, byokTokens: 0 },
        {
          axisLabel: d.date.slice(5),
          tooltip: `${d.date} · Muse ≈ ${formatCompactTokens(d.museEstimatedTokens)} · BYOK ${formatCompactTokens(d.byokTokens)}`,
          museTokens: d.museEstimatedTokens,
          byokTokens: d.byokTokens,
        },
        { axisLabel: "", tooltip: "", museTokens: 0, byokTokens: 0 },
      ];
      chartHtml = renderSmoothUsageChart(pts, [1]);
    } else {
      chartHtml = `<div class="hint-text" style="padding:48px 0;text-align:center">${bi("当前时间范围内暂无用量记录", "No usage recorded in this period yet")}</div>`;
    }
  }

  // Proportional token-type bar (Muse In / Muse Out / BYOK In / BYOK Out)
  const typeParts = [
    { label: bi("Muse 输入", "Muse In"), value: summary.museEstimatedInputTokens, color: "#6366f1" },
    { label: bi("Muse 输出", "Muse Out"), value: summary.museEstimatedOutputTokens, color: "#a5b4fc" },
    { label: bi("BYOK 输入", "BYOK In"), value: summary.byokInputTokens, color: "#10b981" },
    { label: bi("BYOK 输出", "BYOK Out"), value: summary.byokOutputTokens, color: "#6ee7b7" },
  ];
  const typeBarHtml =
    grandTotal > 0
      ? typeParts
          .filter((p) => p.value > 0)
          .map((p) => {
            const pct = Math.max(1.5, (p.value / grandTotal) * 100);
            return `<div style="width:${pct.toFixed(2)}%;background:${p.color}" title="${esc(p.label)}: ${formatCompactTokens(p.value)}"></div>`;
          })
          .join("")
      : `<div style="width:100%;background:var(--border)"></div>`;

  const maxMuseTok = Math.max(1, ...summary.museRows.map((r) => r.estimatedTotalTokens));
  const museRowsHtml =
    summary.museRows.length > 0
      ? summary.museRows
          .map((row, idx) => {
            const acc = accMap.get(row.accountId);
            const curQuota = acc?.quotaDetail?.planValue || acc?.quotaText || "";
            const usedPct = acc?.quotaDetail?.planUsedPercent ?? null;
            const sharePct = grandTotal > 0 ? ((row.estimatedTotalTokens / grandTotal) * 100).toFixed(1) : "0.0";
            const barW = Math.max(3, Math.round((row.estimatedTotalTokens / maxMuseTok) * 100));
            return `
              <div class="usage-detail-row">
                <div class="usage-detail-rank">${idx + 1}</div>
                <div style="min-width:160px;flex:1">
                  <div class="row" style="gap:8px;align-items:center;flex-wrap:wrap">
                    <strong style="font-size:13.5px">${esc(acc?.alias || row.alias)}</strong>
                    <span class="hint-text" style="font-size:11.5px">
                      ${curQuota ? esc(curQuota) : bi("站内账号", "Muse Account")}${usedPct !== null ? ` (${usedPct}%)` : ""}
                    </span>
                  </div>
                  <div class="usage-mini-track"><div class="usage-mini-fill muse" style="width:${barW}%"></div></div>
                </div>
                <div class="row" style="gap:16px;align-items:center;flex-wrap:wrap;font-size:12.5px">
                  <div style="text-align:right">
                    <div class="hint-text" style="font-size:11px">${bi("额度增量", "Quota Δ")}</div>
                    <strong style="font-family:var(--mono)">${row.quotaDeltaPercent > 0 ? `+${row.quotaDeltaPercent}%` : "0%"}</strong>
                  </div>
                  <div style="text-align:right">
                    <div class="hint-text" style="font-size:11px">${bi("对话轮次", "Turns")}</div>
                    <strong style="font-family:var(--mono)">${row.turns}</strong>
                  </div>
                  <div style="text-align:right;min-width:44px">
                    <div class="hint-text" style="font-size:11px">${bi("占比", "Share")}</div>
                    <span style="font-family:var(--mono)">${sharePct}%</span>
                  </div>
                  <div style="text-align:right;min-width:124px">
                    <div class="hint-text" style="font-size:11px">${bi("估算 Token", "Est. Tokens")}</div>
                    <strong style="font-family:var(--mono)">≈ ${formatCompactTokens(row.estimatedTotalTokens)}</strong>
                    <span class="hint-text" style="font-family:var(--mono);font-size:11px"> (${formatCompactTokens(row.estimatedInputTokens)}/${formatCompactTokens(row.estimatedOutputTokens)})</span>
                  </div>
                </div>
              </div>
            `;
          })
          .join("")
      : `<div class="hint-text" style="padding:14px 0">${bi("暂无 Muse 站内用量记录。在工作台对话、群聊室或额度变化时会自动记录。", "No Muse account usage recorded yet. Chatting, group turns, and quota updates are tracked automatically.")}</div>`;

  const maxByokTok = Math.max(1, ...summary.byokRows.map((r) => r.totalTokens));
  const byokRowsHtml =
    summary.byokRows.length > 0
      ? summary.byokRows
          .map((row, idx) => {
            const accBadge =
              row.exactRequests === row.requests
                ? `<span class="pill ok">${bi("精确", "Exact")}</span>`
                : row.exactRequests > 0
                  ? `<span class="pill">${bi("混合", "Mixed")}</span>`
                  : `<span class="pill">${bi("估算", "Est.")}</span>`;
            const srcBadge =
              row.source === "muse_code"
                ? `<span class="pill">Muse Code</span>`
                : `<span class="pill">${bi("群聊室", "Group Chat")}</span>`;
            const sharePct = grandTotal > 0 ? ((row.totalTokens / grandTotal) * 100).toFixed(1) : "0.0";
            const barW = Math.max(3, Math.round((row.totalTokens / maxByokTok) * 100));
            return `
              <div class="usage-detail-row">
                <div class="usage-detail-rank">${idx + 1}</div>
                <div style="min-width:180px;flex:1">
                  <div class="row" style="gap:6px;align-items:center;flex-wrap:wrap">
                    <strong style="font-size:13.5px">${esc(row.providerName)}</strong>
                    <span class="hint-text" style="font-family:var(--mono);font-size:11.5px">${esc(row.model)}</span>
                    ${srcBadge}
                    ${accBadge}
                  </div>
                  <div class="usage-mini-track"><div class="usage-mini-fill byok" style="width:${barW}%"></div></div>
                </div>
                <div class="row" style="gap:16px;align-items:center;flex-wrap:wrap;font-size:12.5px">
                  <div style="text-align:right">
                    <div class="hint-text" style="font-size:11px">${bi("请求数", "Requests")}</div>
                    <strong style="font-family:var(--mono)">${row.requests}</strong>
                  </div>
                  <div style="text-align:right">
                    <div class="hint-text" style="font-size:11px">${bi("输入 / 输出", "In / Out")}</div>
                    <span style="font-family:var(--mono)">${formatCompactTokens(row.inputTokens)} / ${formatCompactTokens(row.outputTokens)}</span>
                  </div>
                  <div style="text-align:right;min-width:44px">
                    <div class="hint-text" style="font-size:11px">${bi("占比", "Share")}</div>
                    <span style="font-family:var(--mono)">${sharePct}%</span>
                  </div>
                  <div style="text-align:right;min-width:78px">
                    <div class="hint-text" style="font-size:11px">${bi("总 Token", "Total")}</div>
                    <strong style="font-family:var(--mono);color:var(--accent)">${formatCompactTokens(row.totalTokens)}</strong>
                  </div>
                </div>
              </div>
            `;
          })
          .join("")
      : `<div class="hint-text" style="padding:14px 0">${bi("暂无站外 BYOK 用量记录。开启 Muse Code 本机回环代理或在群聊室调用外部 API 后会自动统计精确 Token。", "No external BYOK usage yet. Enable the Muse Code loopback proxy or use Group Chat API agents to track exact tokens.")}</div>`;

  // Time breakdown table (Hourly when in 24h mode, Daily when in 7d/30d/all)
  let timeRowsHtml = "";
  if (is24h) {
    const activeHours = summary.hourlySeries
      .slice()
      .reverse()
      .filter((h) => h.totalTokens > 0 || h.museTurns > 0 || h.byokRequests > 0 || h.museQuotaDeltaPercent > 0);
    const maxHourTok = Math.max(1, ...activeHours.map((h) => h.totalTokens));
    timeRowsHtml =
      activeHours.length > 0
        ? activeHours
            .map((h, idx) => {
              const d = new Date(h.hourStartMs);
              const endD = new Date(h.hourStartMs + 3_600_000);
              const dateTag = `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
              const endLabel = `${String(endD.getHours()).padStart(2, "0")}:${String(endD.getMinutes()).padStart(2, "0")}`;
              const span = `${dateTag} ${h.label}–${endLabel}`;
              const sharePct = grandTotal > 0 ? ((h.totalTokens / grandTotal) * 100).toFixed(1) : "0.0";
              const barW = Math.max(3, Math.round((h.totalTokens / maxHourTok) * 100));
              return `
                <div class="usage-detail-row">
                  <div class="usage-detail-rank">${idx + 1}</div>
                  <div style="min-width:165px;flex:1">
                    <div class="row" style="gap:8px;align-items:center">
                      <strong style="font-family:var(--mono);font-size:13px">${esc(span)}</strong>
                      <span class="hint-text" style="font-size:11.5px">${esc(formatHourAxisLabel(h.hourStartMs))}</span>
                    </div>
                    <div class="usage-mini-track"><div class="usage-mini-fill muse" style="width:${barW}%"></div></div>
                  </div>
                  <div class="row" style="gap:16px;align-items:center;flex-wrap:wrap;font-size:12.5px">
                    <div style="text-align:right">
                      <div class="hint-text" style="font-size:11px">${bi("轮次 / 请求", "Turns / Reqs")}</div>
                      <strong style="font-family:var(--mono)">${h.museTurns} / ${h.byokRequests}</strong>
                    </div>
                    <div style="text-align:right">
                      <div class="hint-text" style="font-size:11px">${bi("额度增量", "Quota Δ")}</div>
                      <strong style="font-family:var(--mono)">${h.museQuotaDeltaPercent > 0 ? `+${h.museQuotaDeltaPercent}%` : "0%"}</strong>
                    </div>
                    <div style="text-align:right;min-width:44px">
                      <div class="hint-text" style="font-size:11px">${bi("占比", "Share")}</div>
                      <span style="font-family:var(--mono)">${sharePct}%</span>
                    </div>
                    <div style="text-align:right;min-width:110px">
                      <div class="hint-text" style="font-size:11px">${bi("总 Token", "Total")}</div>
                      <strong style="font-family:var(--mono)">${formatCompactTokens(h.totalTokens)}</strong>
                      <span class="hint-text" style="font-family:var(--mono);font-size:11px"> (${formatCompactTokens(h.museInputTokens + h.byokInputTokens)}/${formatCompactTokens(h.museOutputTokens + h.byokOutputTokens)})</span>
                    </div>
                  </div>
                </div>
              `;
            })
            .join("")
        : `<div class="hint-text" style="padding:16px 0;text-align:center">${
            summary.hourlyFallbackUsed
              ? bi("当前仅含升级前的当日汇总记录，新产生的对话与 BYOK 请求将自动按小时细分展示。", "Only pre-upgrade daily totals exist so far; new conversations and BYOK requests will be tracked hourly.")
              : bi("过去 24 小时暂无活跃小时记录。", "No hourly activity recorded in the last 24 hours yet.")
          }</div>`;
  } else {
    const revDays = summary.dailySeries.slice().reverse();
    const maxDayTok = Math.max(1, ...revDays.map((d) => d.museEstimatedTokens + d.byokTokens));
    timeRowsHtml =
      revDays.length > 0
        ? revDays
            .map((d, idx) => {
              const tot = d.museEstimatedTokens + d.byokTokens;
              const sharePct = grandTotal > 0 ? ((tot / grandTotal) * 100).toFixed(1) : "0.0";
              const barW = Math.max(3, Math.round((tot / maxDayTok) * 100));
              return `
                <div class="usage-detail-row">
                  <div class="usage-detail-rank">${idx + 1}</div>
                  <div style="min-width:150px;flex:1">
                    <strong style="font-family:var(--mono);font-size:13px">${esc(d.date)}</strong>
                    <div class="usage-mini-track"><div class="usage-mini-fill muse" style="width:${barW}%"></div></div>
                  </div>
                  <div class="row" style="gap:16px;align-items:center;flex-wrap:wrap;font-size:12.5px">
                    <div style="text-align:right">
                      <div class="hint-text" style="font-size:11px">${bi("对话 / 请求", "Turns / Reqs")}</div>
                      <strong style="font-family:var(--mono)">${d.museTurns} / ${d.byokRequests}</strong>
                    </div>
                    <div style="text-align:right">
                      <div class="hint-text" style="font-size:11px">${bi("Muse 估算", "Muse Est.")}</div>
                      <span style="font-family:var(--mono)">≈ ${formatCompactTokens(d.museEstimatedTokens)}</span>
                    </div>
                    <div style="text-align:right">
                      <div class="hint-text" style="font-size:11px">BYOK</div>
                      <span style="font-family:var(--mono)">${formatCompactTokens(d.byokTokens)}</span>
                    </div>
                    <div style="text-align:right;min-width:44px">
                      <div class="hint-text" style="font-size:11px">${bi("占比", "Share")}</div>
                      <span style="font-family:var(--mono)">${sharePct}%</span>
                    </div>
                    <div style="text-align:right;min-width:78px">
                      <div class="hint-text" style="font-size:11px">${bi("总 Token", "Total")}</div>
                      <strong style="font-family:var(--mono)">${formatCompactTokens(tot)}</strong>
                    </div>
                  </div>
                </div>
              `;
            })
            .join("")
        : `<div class="hint-text" style="padding:16px 0;text-align:center">${bi("当前时间范围内暂无用量记录。", "No usage recorded in this period yet.")}</div>`;
  }

  return `
    <main class="stage">
      <div class="stage-body">
        <div class="centered-canvas">
          <div class="canvas-header">
            <div>
              <h1>${ICO.chart} ${bi("用量统计看板", "Usage & Token Analytics")}</h1>
              <p class="hint-text" style="margin:4px 0 0">${bi("按小时或按天查看多账号 Muse 额度消耗、对话轮次以及 Muse Code / 群聊室的精确 BYOK Token。", "Track hourly and daily Muse account turns & quota alongside exact BYOK API tokens.")}</p>
            </div>
          </div>

          <div class="usage-toolbar">
            <div class="usage-range-seg">${rangeBtns}</div>
            <div class="row" style="gap:6px;flex-wrap:wrap">
              <button class="btn xs" id="btn-usage-copy-csv">${ICO.download} ${bi("复制 CSV", "Copy CSV")}</button>
              <button class="btn xs" id="btn-usage-copy-json">${ICO.copy} ${bi("复制 JSON", "Copy JSON")}</button>
              <button class="btn xs danger" id="btn-usage-reset">${bi("清空统计", "Reset")}</button>
            </div>
          </div>

          ${noticeHtml}

          <div class="card usage-hero-card">
            <div class="usage-hero-left">
              <div class="usage-hero-total">${formatCompactTokens(grandTotal)}</div>
              <div class="hint-text" style="font-size:12px;margin-top:2px">
                ${summary.museTotalTurns} ${bi("轮站内对话", "Muse turns")} · ${summary.byokTotalRequests} ${bi("次 BYOK 请求", "BYOK reqs")}
              </div>
              <div class="usage-source-list">
                <div class="usage-source-item">
                  <div class="usage-source-head">
                    <span class="usage-dot muse"></span>
                    <strong>${bi("Muse 站内（估算）", "Muse Web (Est.)")}</strong>
                    <span class="usage-source-val">≈ ${formatCompactTokens(summary.museEstimatedTotalTokens)}</span>
                  </div>
                  <div class="hint-text" style="font-size:11.5px;padding-left:16px">
                    ${bi(`占 Token 的 ${museShare}% · ${summary.museRows.length} 个账号 · 额度增量 +${summary.museTotalQuotaDeltaPercent}%`, `${museShare}% of tokens · ${summary.museRows.length} accounts · Quota +${summary.museTotalQuotaDeltaPercent}%`)}
                  </div>
                </div>
                <div class="usage-source-item">
                  <div class="usage-source-head">
                    <span class="usage-dot byok"></span>
                    <strong>${bi("站外 BYOK", "External BYOK")}</strong>
                    <span class="usage-source-val">${formatCompactTokens(summary.byokTotalTokens)}</span>
                  </div>
                  <div class="hint-text" style="font-size:11.5px;padding-left:16px">
                    ${bi(`占 Token 的 ${byokShare}% · ${summary.byokExactRequests}/${summary.byokTotalRequests} 次精确`, `${byokShare}% of tokens · ${summary.byokExactRequests}/${summary.byokTotalRequests} exact`)}
                  </div>
                </div>
              </div>
            </div>
            <div class="usage-hero-chart">
              <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:6px;gap:8px;flex-wrap:wrap">
                <div style="font-weight:650;font-size:13px">
                  ${is24h ? bi("每小时处理的 Token（过去 24 小时）", "Hourly Tokens (Last 24 Hours)") : bi("每日处理的 Token 趋势", "Daily Token Trend")}
                </div>
                <div class="row" style="gap:10px;font-size:11px;color:var(--text-muted)">
                  <span><span class="usage-dot muse" style="display:inline-block;margin-right:4px"></span>${bi("Muse 估算", "Muse Est.")}</span>
                  <span><span class="usage-dot byok" style="display:inline-block;margin-right:4px"></span>BYOK</span>
                </div>
              </div>
              ${chartHtml}
              ${
                summary.hourlyFallbackUsed
                  ? `<div class="hint-text" style="font-size:11px;margin-top:4px">${bi("当前显示升级前的今日累计数据；接下来新产生的对话与 API 请求将按小时实时绘制曲线。", "Showing today's pre-upgrade total; new activity will populate the hourly curve automatically.")}</div>`
                  : ""
              }
            </div>
          </div>

          <div class="card">
            <div class="usage-kpi-strip">
              <div>
                <div class="hint-text" style="font-size:11.5px">${bi("总处理 Token", "Total Tokens")}</div>
                <div class="usage-kpi-val">${formatCompactTokens(grandTotal)}</div>
              </div>
              <div>
                <div class="hint-text" style="font-size:11.5px">${bi("Muse 估算输入", "Muse Est. In")}</div>
                <div class="usage-kpi-val">${formatCompactTokens(summary.museEstimatedInputTokens)}</div>
              </div>
              <div>
                <div class="hint-text" style="font-size:11.5px">${bi("Muse 估算输出", "Muse Est. Out")}</div>
                <div class="usage-kpi-val">${formatCompactTokens(summary.museEstimatedOutputTokens)}</div>
              </div>
              <div>
                <div class="hint-text" style="font-size:11.5px">${bi("BYOK 输入 / 输出", "BYOK In / Out")}</div>
                <div class="usage-kpi-val">${formatCompactTokens(summary.byokInputTokens)} / ${formatCompactTokens(summary.byokOutputTokens)}</div>
              </div>
              <div>
                <div class="hint-text" style="font-size:11.5px">${bi("Muse 额度增量", "Quota Delta")}</div>
                <div class="usage-kpi-val">+${summary.museTotalQuotaDeltaPercent}%</div>
              </div>
            </div>
            <div style="margin-top:14px">
              <div class="hint-text" style="font-size:11.5px;margin-bottom:6px">${bi("按类型统计的 Token", "Tokens by Type")}</div>
              <div class="usage-type-bar">${typeBarHtml}</div>
              <div class="row" style="gap:14px;flex-wrap:wrap;margin-top:8px;font-size:11.5px;color:var(--text-muted)">
                ${typeParts
                  .map(
                    (p) =>
                      `<span><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${p.color};margin-right:5px"></span>${esc(p.label)} <strong style="color:var(--text-main);font-family:var(--mono)">${formatCompactTokens(p.value)}</strong></span>`
                  )
                  .join("")}
              </div>
            </div>
          </div>

          <div class="card">
            <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:10px;gap:10px;flex-wrap:wrap">
              <div style="font-weight:700;font-size:14px">${bi("用量明细", "Breakdown")}</div>
              <div class="usage-range-seg">
                <button class="btn xs ${usageDetailTab === "breakdown" ? "primary" : ""}" data-usage-detail-tab="breakdown">${bi("账号 / 模型", "Accounts & Models")}</button>
                <button class="btn xs ${usageDetailTab === "time" ? "primary" : ""}" data-usage-detail-tab="time">${is24h ? bi("小时", "Hourly") : bi("每日", "Daily")}</button>
              </div>
            </div>
            ${
              usageDetailTab === "time"
                ? timeRowsHtml
                : `
                  <div style="margin-bottom:14px">
                    <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:4px">
                      <div style="font-weight:650;font-size:13px">${bi("Muse 站内分账号统计", "Muse Per-Account Usage")}</div>
                      <span class="pill">${summary.museRows.length} ${bi("个账号", "accounts")}</span>
                    </div>
                    <div class="hint-text" style="font-size:11.5px;margin-bottom:6px">
                      ${bi("注：Meta 官方网页端仅返回额度百分比，不公开单次推理 Token；此处额度增量与对话轮次为实测值，Token 数为基于对话文本长度的近似估算。", "Note: Meta web only exposes quota %, not raw inference tokens. Quota delta and turns are exact; Muse token counts are text-based estimates.")}
                    </div>
                    ${museRowsHtml}
                  </div>
                  <div>
                    <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:4px">
                      <div style="font-weight:650;font-size:13px">${bi("站外 BYOK 用量（按供应商 / 模型）", "External BYOK Usage (By Provider & Model)")}</div>
                      <span class="pill ok">${summary.byokExactRequests}/${summary.byokTotalRequests} ${bi("精确", "exact")}</span>
                    </div>
                    ${byokRowsHtml}
                  </div>
                `
            }
          </div>
        </div>
      </div>
    </main>
  `;
}

function getEffectiveRelayVaultConfig(): RelayVaultConfig {
  const fromSnap = snapshot?.settings.relayVault;
  const base = fromSnap
    ? {
        ...createDefaultRelayVaultConfig(),
        ...fromSnap,
        relayChainAccountIds: [...(fromSnap.relayChainAccountIds || [])],
        peerRules: (fromSnap.peerRules || []).map((r) => ({ ...r })),
        accountProfiles: (fromSnap.accountProfiles || []).map((p) => ({ ...p })),
      }
    : createDefaultRelayVaultConfig();
  if (relayVaultDraft && relayVaultDraftDirty) return relayVaultDraft;
  relayVaultDraft = base;
  return base;
}

function renderSyncStage(): string {
  if (!snapshot) return `<main class="stage"></main>`;
  const wd = webdavDraft ?? snapshot.settings.webdav;
  const noticeHtml = renderSubViewNotice();
  const rv = getEffectiveRelayVaultConfig();
  const rvStatus = snapshot.relayVaultStatus;
  const accounts = snapshot.accounts;

  const tabsHtml = `
    <div class="sync-subtabs" role="tablist">
      <button class="sync-subtab ${syncSubTab === "backup" ? "active" : ""}" data-sync-subtab="backup" role="tab">
        ${ICO.lock} ${bi("加密备份与云同步", "Encrypted Backup & WebDAV")}
      </button>
      <button class="sync-subtab ${syncSubTab === "relay_vault" ? "active" : ""}" data-sync-subtab="relay_vault" role="tab">
        ${ICO.sync} ${bi("共享记忆库与自动接力", "Shared Vault & Auto-Relay")}
        ${rv.enabled ? `<span class="badge ok">${bi("运行中", "Active")}</span>` : ""}
      </button>
    </div>
  `;

  if (syncSubTab === "relay_vault") {
    if (!relayVaultSoulAccountId || !accounts.some((a) => a.id === relayVaultSoulAccountId)) {
      relayVaultSoulAccountId = snapshot.activeAccountId || accounts[0]?.id || "";
    }
    if (!relayVaultPeerReaderId || !accounts.some((a) => a.id === relayVaultPeerReaderId)) {
      relayVaultPeerReaderId = accounts[1]?.id || accounts[0]?.id || "";
    }
    if (!relayVaultPeerSourceId || !accounts.some((a) => a.id === relayVaultPeerSourceId)) {
      relayVaultPeerSourceId = accounts[0]?.id || "";
    }
    if (!relayVaultManualSourceId || !accounts.some((a) => a.id === relayVaultManualSourceId)) {
      relayVaultManualSourceId = snapshot.activeAccountId || accounts[0]?.id || "";
    }

    const activeSoulProf = rv.accountProfiles.find((p) => p.accountId === relayVaultSoulAccountId);
    const activeSoulText = activeSoulProf?.soulMd || "";
    const accById = new Map(accounts.map((a) => [a.id, a]));
    const chainAccounts = rv.relayChainAccountIds
      .map((id) => accById.get(id))
      .filter((a): a is MuseAccountRecord => Boolean(a));
    const availableForChain = accounts.filter((a) => !rv.relayChainAccountIds.includes(a.id));
    const hourOpts = Array.from({ length: 24 }, (_, h) => {
      const label = `${String(h).padStart(2, "0")}:00`;
      return `<option value="${h}" ${rv.dailyBackupHour === h ? "selected" : ""}>${label}</option>`;
    }).join("");
    const fmtTs = (ms: number | null | undefined) =>
      ms ? new Date(ms).toLocaleString() : bi("尚未执行", "Never");

    return `
      <main class="stage">
        <div class="stage-body">
          <div class="centered-canvas">
            <div class="canvas-header">
              <div>
                <h1>${bi("多号共享记忆库 & 限额自动接力链", "Multi-Account Shared Vault & Auto-Relay")}</h1>
                <p>${bi("把多账号接入同一个网盘或 WebDAV：每日备份 soul.md / skills / agents / tasks，支持指定账号互读与限额自动接棒。", "Connect accounts to one shared drive or WebDAV: daily backups of soul.md/skills/agents/tasks, peer reading, and automatic quota-limit handoff.")}</p>
              </div>
            </div>
            ${tabsHtml}
            ${noticeHtml}

            <div class="panel-card">
              <div class="panel-card-head">
                <div>
                  <div class="panel-card-title">${ICO.folder} ${bi("1. 共享存储位置（Google Drive / WebDAV 任选）", "1. Shared Storage Backend")}</div>
                  <div class="panel-card-desc">${bi("每个账号自动写入 profiles/<账号>/（含 soul.md、skills.md、agents.md、tasks.md），限额应急任务写入 emergency-handoff/pending/。", "Each account writes to profiles/<account>/{soul,skills,agents,tasks}.md; emergency handoffs use emergency-handoff/pending/.")}</div>
                </div>
                <label class="rv-inline-toggle">
                  <span>${bi("启用自动备份与接力", "Enable Automation")}</span>
                  <input type="checkbox" class="switch" id="rv-enabled" ${rv.enabled ? "checked" : ""} />
                </label>
              </div>

              <div class="rv-mode-grid">
                <button class="rv-mode-btn ${rv.storageMode === "local_folder" ? "active" : ""}" data-rv-mode="local_folder">
                  <strong>${bi("本地同步目录（推荐）", "Local Sync Folder")}</strong>
                  <small>${bi("直接指向 Google Drive / iCloud / OneDrive 桌面同步文件夹，零 Token 过期", "Point directly to Google Drive / iCloud / OneDrive desktop folder")}</small>
                </button>
                <button class="rv-mode-btn ${rv.storageMode === "webdav" ? "active" : ""}" data-rv-mode="webdav">
                  <strong>${bi("WebDAV 私有网盘", "Private WebDAV")}</strong>
                  <small>${bi("复用「加密备份」页的 WebDAV 地址与密码，更重隐私可控", "Reuses your WebDAV server for maximum self-hosted privacy")}</small>
                </button>
                <button class="rv-mode-btn ${rv.storageMode === "google_drive" ? "active" : ""}" data-rv-mode="google_drive">
                  <strong>${bi("Google Drive API 直连", "Google Drive Direct API")}</strong>
                  <small>${bi("无需桌面客户端，直接通过 Google Drive v3 API 读写共享目录", "Direct read/write via official Google Drive v3 API")}</small>
                </button>
              </div>

              ${
                rv.storageMode === "local_folder"
                  ? `
                    <div class="field">
                      <label>${bi("共享同步目录路径", "Local Sync Folder Path")}</label>
                      <div class="field-row">
                        <input id="rv-local-path" class="input" style="flex:1" placeholder="${bi("例如 ~/Google Drive/My Drive/Muse-Relay-Vault", "e.g. ~/Google Drive/My Drive/Muse-Relay-Vault")}" value="${esc(rv.localFolderPath)}" />
                        <button class="btn" id="btn-rv-pick-folder">${ICO.folder} ${bi("选择文件夹…", "Browse…")}</button>
                      </div>
                    </div>
                  `
                  : rv.storageMode === "webdav"
                    ? `
                      <div class="field">
                        <label>${bi("WebDAV 子目录名", "WebDAV Subfolder")}</label>
                        <input id="rv-webdav-subdir" class="input" placeholder="Muse-Relay-Vault" value="${esc(rv.webdavSubdir)}" />
                        <div class="hint-text" style="margin-top:4px">${
                          wd.url
                            ? bi(`当前复用 WebDAV：${esc(wd.url)}`, `Using WebDAV: ${esc(wd.url)}`)
                            : bi("尚未配置 WebDAV 地址，请先切到左侧「加密备份与云同步」填写 WebDAV 连接信息。", "No WebDAV URL configured yet — set it in the Encrypted Backup tab first.")
                        }</div>
                      </div>
                    `
                    : `
                      <div class="field-row">
                        <div class="field" style="flex:1">
                          <label>${bi("Google Drive 根目录名", "Drive Root Folder Name")}</label>
                          <input id="rv-gd-name" class="input" value="${esc(rv.googleDriveFolderName)}" placeholder="Muse-Relay-Vault" />
                        </div>
                        <div class="field" style="flex:1">
                          <label>${bi("指定 Folder ID（可选）", "Explicit Folder ID (Optional)")}</label>
                          <input id="rv-gd-id" class="input" value="${esc(rv.googleDriveFolderId)}" placeholder="${bi("留空则自动查找或创建", "Leave empty to auto-create")}" />
                        </div>
                      </div>
                      <div class="field">
                        <label>${bi("Google Drive OAuth Access Token", "Google Drive OAuth Access Token")}</label>
                        <input id="rv-gd-token" class="input" type="password" value="${esc(rv.googleDriveAccessToken)}" placeholder="ya29.a0..." />
                        <div class="hint-text" style="margin-top:4px">${bi("Token 仅存本地并仅请求 www.googleapis.com；若不希望手动续期 Token，推荐改用「本地同步目录」直接选择 Google Drive 桌面盘。", "Stored locally and pinned strictly to www.googleapis.com. For zero token expiry, use Local Sync Folder with Google Drive Desktop.")}</div>
                      </div>
                    `
              }

              <div class="field-row" style="justify-content:space-between;align-items:center">
                <span class="hint-text">${bi(`上次备份：${fmtTs(rvStatus?.lastBackupAtMs)} · 上次扫描：${fmtTs(rvStatus?.lastScanAtMs)}`, `Last backup: ${fmtTs(rvStatus?.lastBackupAtMs)} · Last scan: ${fmtTs(rvStatus?.lastScanAtMs)}`)}</span>
                <button class="btn primary" id="btn-rv-save">${ICO.shield} ${bi("保存共享库配置", "Save Vault Settings")}</button>
              </div>
            </div>

            <div class="panel-card">
              <div class="panel-card-head">
                <div>
                  <div class="panel-card-title">${ICO.fileText} ${bi("2. 每日全号备份 & 各账号 soul.md 人设档案", "2. Daily Backup & Account soul.md")}</div>
                  <div class="panel-card-desc">${bi("按账号单独维护 soul.md 人设/记忆原则，并自动打包当前会话进度、启用技能与外部 Agent 清单。", "Maintain a dedicated soul.md per account and automatically bundle tasks, enabled skills, and agents.")}</div>
                </div>
                <button class="btn primary sm" id="btn-rv-backup-all" ${accounts.length === 0 ? "disabled" : ""}>${ICO.upload} ${bi("立即备份全部账号", "Backup All Now")}</button>
              </div>

              <div class="field-row" style="align-items:center">
                <label class="rv-inline-toggle" style="margin-right:12px">
                  <input type="checkbox" class="switch" id="rv-daily-enabled" ${rv.dailyBackupEnabled ? "checked" : ""} />
                  <span>${bi("每日自动定时备份", "Daily Auto Backup")}</span>
                </label>
                <span class="hint-text">${bi("每日触发时间：", "Run daily after:")}</span>
                <select id="rv-daily-hour" class="input" style="width:110px">${hourOpts}</select>
                ${rv.lastDailyBackupDate ? `<span class="badge muted">${bi(`已备 ${esc(rv.lastDailyBackupDate)}`, `Done ${esc(rv.lastDailyBackupDate)}`)}</span>` : ""}
              </div>

              ${
                accounts.length === 0
                  ? `<div class="hint-text">${bi("请先在工作台添加至少一个 Muse 账号。", "Add at least one Muse account first.")}</div>`
                  : `
                    <div class="field" style="margin-top:6px">
                      <div class="field-row" style="justify-content:space-between;align-items:center;margin-bottom:4px">
                        <label style="margin:0">${bi("编辑账号的 soul.md", "Edit Account soul.md")}</label>
                        <div class="field-row">
                          <select id="rv-soul-account" class="input" style="width:190px">
                            ${accounts.map((a) => `<option value="${esc(a.id)}" ${a.id === relayVaultSoulAccountId ? "selected" : ""}>${esc(a.alias)}</option>`).join("")}
                          </select>
                          <button class="btn sm" id="btn-rv-backup-one">${ICO.upload} ${bi("仅备份此号", "Backup This")}</button>
                        </div>
                      </div>
                      <textarea id="rv-soul-text" class="input rv-textarea" rows="5" data-no-i18n="1" placeholder="${bi("# Soul&#10;- 擅长领域：全栈审计 / 架构设计&#10;- 输出风格：先给结论再给步骤&#10;- 长期偏好：...", "# Soul&#10;- Role &amp; strengths&#10;- Preferred tone &amp; constraints")}">${esc(activeSoulText)}</textarea>
                    </div>
                  `
              }
            </div>

            <div class="panel-card">
              <div class="panel-card-title">${ICO.link} ${bi("3. 指定账号互相读取共享档案", "3. Cross-Account Peer Sharing Rules")}</div>
              <div class="panel-card-desc">${bi("配置「账号 A 读取账号 B 的共享备份」，随时一键将 B 的 soul.md / skills / agents / tasks 注入到 A 的当前会话继续协作。", "Configure Account A to read Account B's vault backup and inject it into A's composer with one click.")}</div>

              ${
                accounts.length < 2
                  ? `<div class="hint-text">${bi("添加至少 2 个 Muse 账号后即可配置互读规则。", "Add at least 2 Muse accounts to create peer sharing rules.")}</div>`
                  : `
                    <div class="rv-peer-adder">
                      <select id="rv-peer-reader" class="input">
                        ${accounts.map((a) => `<option value="${esc(a.id)}" ${a.id === relayVaultPeerReaderId ? "selected" : ""}>${bi("接收号：", "Reader: ")}${esc(a.alias)}</option>`).join("")}
                      </select>
                      <span class="rv-arrow">←</span>
                      <select id="rv-peer-source" class="input">
                        ${accounts.map((a) => `<option value="${esc(a.id)}" ${a.id === relayVaultPeerSourceId ? "selected" : ""}>${bi("读取：", "From: ")}${esc(a.alias)}</option>`).join("")}
                      </select>
                      <label class="rv-chk"><input type="checkbox" id="rv-chk-soul" checked /> soul</label>
                      <label class="rv-chk"><input type="checkbox" id="rv-chk-skills" checked /> skills</label>
                      <label class="rv-chk"><input type="checkbox" id="rv-chk-agents" checked /> agents</label>
                      <label class="rv-chk"><input type="checkbox" id="rv-chk-tasks" checked /> tasks</label>
                      <button class="btn sm primary" id="btn-rv-add-peer">${ICO.plus} ${bi("添加规则", "Add Rule")}</button>
                    </div>
                  `
              }

              <div class="rv-list">
                ${
                  rv.peerRules.length === 0
                    ? `<div class="hint-text">${bi("暂无互读规则。添加后支持一键读取并注入协作上下文。", "No peer rules yet.")}</div>`
                    : rv.peerRules
                        .map((rule) => {
                          const readerName = accById.get(rule.readerAccountId)?.alias || rule.readerAccountId;
                          const sourceName = accById.get(rule.sourceAccountId)?.alias || rule.sourceAccountId;
                          const tags = [
                            rule.includeSoul ? "soul.md" : "",
                            rule.includeSkills ? "skills" : "",
                            rule.includeAgents ? "agents" : "",
                            rule.includeTasks ? "tasks" : "",
                          ].filter(Boolean);
                          return `
                            <div class="rv-row">
                              <div class="rv-row-main">
                                <strong data-no-i18n="1">${esc(readerName)}</strong>
                                <span class="rv-arrow">←</span>
                                <span data-no-i18n="1">${esc(sourceName)}</span>
                                <span class="rv-tags">${tags.map((tg) => `<span class="badge muted">${tg}</span>`).join("")}</span>
                              </div>
                              <div class="rv-row-ops">
                                <button class="btn xs" data-rv-peer-inject="${esc(rule.id)}" data-auto="0">${bi("读取到输入框", "Load Draft")}</button>
                                <button class="btn xs primary" data-rv-peer-inject="${esc(rule.id)}" data-auto="1">${ICO.send} ${bi("读取并发送", "Inject & Send")}</button>
                                <button class="btn xs danger-ghost" data-rv-peer-del="${esc(rule.id)}">${ICO.trash}</button>
                              </div>
                            </div>
                          `;
                        })
                        .join("")
                }
              </div>
            </div>

            <div class="panel-card">
              <div class="panel-card-head">
                <div>
                  <div class="panel-card-title">${ICO.zap} ${bi("4. 限额应急自动接力链（多号串联接棒）", "4. Quota-Limit Emergency Relay Chain")}</div>
                  <div class="panel-card-desc">${bi("当接力链中某账号剩余额度触达阈值时，自动打包 soul.md + 技能 + 当前进度写入 emergency-handoff/pending/，并立刻唤醒下一棒健康账号接力；后台按设定周期扫描紧急目录，自动认领来自其他设备的应急任务。", "When an account hits the quota threshold, automatically saves a handoff packet to emergency-handoff/pending/ and wakes the next healthy account in order.")}</div>
                </div>
                <label class="rv-inline-toggle">
                  <span>${bi("开启自动接力", "Auto-Relay")}</span>
                  <input type="checkbox" class="switch" id="rv-auto-relay" ${rv.autoRelayEnabled ? "checked" : ""} />
                </label>
              </div>

              <div class="field-row">
                <div class="field" style="flex:1">
                  <label>${bi("自动触发阈值（剩余额度 ≤）", "Trigger Threshold (Remaining ≤)")}</label>
                  <select id="rv-threshold" class="input">
                    ${[0, 5, 10, 15, 20].map((v) => `<option value="${v}" ${rv.relayThresholdRemainingPct === v ? "selected" : ""}>${v}%</option>`).join("")}
                  </select>
                </div>
                <div class="field" style="flex:1">
                  <label>${bi("扫描 emergency-handoff 周期", "Emergency Folder Scan Interval")}</label>
                  <select id="rv-scan-interval" class="input">
                    ${[15, 30, 60, 120].map((v) => `<option value="${v}" ${rv.emergencyScanIntervalMins === v ? "selected" : ""}>${bi(`每 ${v} 分钟`, `Every ${v} min`)}</option>`).join("")}
                  </select>
                </div>
              </div>

              <div class="rv-chain-box">
                <div class="rv-chain-head">
                  <strong>${bi("接力链顺序（从第 1 棒依次向后接力，末尾自动循环）", "Relay Chain Order (1 → 2 → 3 → …)")}</strong>
                  ${
                    availableForChain.length > 0
                      ? `
                        <div class="field-row">
                          <select id="rv-chain-add-select" class="input" style="width:180px">
                            ${availableForChain.map((a) => `<option value="${esc(a.id)}">${esc(a.alias)}</option>`).join("")}
                          </select>
                          <button class="btn sm" id="btn-rv-chain-add">${ICO.plus} ${bi("加入链条", "Add to Chain")}</button>
                        </div>
                      `
                      : ""
                  }
                </div>
                ${
                  chainAccounts.length === 0
                    ? `<div class="hint-text">${bi("尚未添加接力链账号；留空时手动接力将按账号列表顺序挑选健康账号。", "No accounts in chain yet.")}</div>`
                    : `
                      <div class="rv-list">
                        ${chainAccounts
                          .map((acc, idx) => {
                            const rem = getAccountRemainingPercent(acc);
                            const badgeCls =
                              acc.authState === "logged_out"
                                ? "danger"
                                : rem !== null && rem <= rv.relayThresholdRemainingPct
                                  ? "warn"
                                  : "ok";
                            const badgeTxt =
                              acc.authState === "logged_out"
                                ? bi("未登录", "Logged Out")
                                : rem !== null
                                  ? bi(`剩余 ${rem}%`, `${rem}% left`)
                                  : bi("待同步", "Pending");
                            return `
                              <div class="rv-row">
                                <div class="rv-row-main">
                                  <span class="rv-step-num">#${idx + 1}</span>
                                  <strong data-no-i18n="1">${esc(acc.alias)}</strong>
                                  <span class="badge ${badgeCls}">${badgeTxt}</span>
                                </div>
                                <div class="rv-row-ops">
                                  <button class="btn xs" data-rv-chain-move="${esc(acc.id)}" data-dir="-1" ${idx === 0 ? "disabled" : ""}>↑</button>
                                  <button class="btn xs" data-rv-chain-move="${esc(acc.id)}" data-dir="1" ${idx === chainAccounts.length - 1 ? "disabled" : ""}>↓</button>
                                  <button class="btn xs danger-ghost" data-rv-chain-rm="${esc(acc.id)}">${ICO.trash}</button>
                                </div>
                              </div>
                            `;
                          })
                          .join("")}
                      </div>
                    `
                }
              </div>

              <div class="field-row" style="margin-top:8px;flex-wrap:wrap;gap:8px">
                ${
                  accounts.length >= 2
                    ? `
                      <select id="rv-manual-source" class="input" style="width:180px">
                        ${accounts.map((a) => `<option value="${esc(a.id)}" ${a.id === relayVaultManualSourceId ? "selected" : ""}>${bi("从：", "From: ")}${esc(a.alias)}</option>`).join("")}
                      </select>
                      <button class="btn primary" id="btn-rv-trigger-handoff">${ICO.zap} ${bi("立即接力给下一棒", "Handoff Now")}</button>
                    `
                    : ""
                }
                <button class="btn" id="btn-rv-scan-now">${ICO.refresh} ${bi("立即扫描紧急目录并认领", "Scan Emergency Folder")}</button>
              </div>

              <div class="rv-pending-box">
                <div class="rv-pending-head">
                  <span>${bi("紧急待认领队列", "Pending Emergency Handoffs")} (<code>emergency-handoff/pending/</code>)</span>
                  <span class="badge ${(rvStatus?.pendingEmergencyCount || 0) > 0 ? "warn" : "muted"}">${rvStatus?.pendingEmergencyCount || 0}</span>
                </div>
                ${
                  (rvStatus?.pendingTasks || []).length === 0
                    ? `<div class="hint-text">${esc(rvStatus?.lastMessage || bi("当前无待认领任务。若其他设备向该目录投递 .md 任务包，将在下次扫描时自动唤醒可用账号接手。", "No pending handoff tasks."))}</div>`
                    : (rvStatus?.pendingTasks || [])
                        .map(
                          (task) => `
                            <div class="rv-pending-item" data-no-i18n="1">
                              <div><strong>${esc(task.title)}</strong> <span class="badge muted">${esc(task.sourceAccountAlias)}</span></div>
                              <div class="hint-text">${esc(task.preview || task.fileName)}</div>
                            </div>
                          `
                        )
                        .join("")
                }
              </div>
            </div>
          </div>
        </div>
      </main>
    `;
  }

  return `
    <main class="stage">
      <div class="stage-body">
        <div class="centered-canvas">
          <div class="canvas-header">
            <div>
              <h1>${bi("跨设备迁移与加密备份", "Cross-Device Migration & Encrypted Backup")}</h1>
              <p>${bi("把本机全部账号登录态、代理配置、群聊与插件打包为一份加密文件，一键迁移到另一台电脑，或通过 WebDAV 云同步。", "Export all accounts, proxies, group chats & plugins as one AES-256-GCM encrypted file to move to another computer, or sync via WebDAV.")}</p>
            </div>
          </div>
          ${tabsHtml}
          ${noticeHtml}

          <div class="panel-card">
            <div class="panel-card-title">${ICO.lock} ${bi("一键跨设备迁移（.musebackup 加密备份）", "One-Click Cross-Device Backup (.musebackup)")}</div>
            <div class="panel-card-desc">${bi("在旧电脑点「导出全部账号备份」→ 把文件传到新电脑 → 在新电脑点「导入并增量合并」即可完整迁移。口令仅在本地加解密，绝不上传。", "Export on your old computer → transfer the .musebackup file → import & merge on the new computer. Passphrase stays local.")}</div>
            <div class="field">
              <label>加密 / 解密口令（至少 4 位）</label>
              <input id="sync-passphrase" class="input" type="password" placeholder="输入自定义口令…" value="${esc(syncPassphrase)}" />
            </div>
            <div class="field-row">
              <button class="btn primary" id="btn-export-backup">${ICO.download} ${bi("一键导出全部账号备份", "Export All Accounts Backup")}</button>
              <button class="btn" id="btn-import-backup">${ICO.upload} ${bi("导入备份并增量合并", "Import & Merge Backup")}</button>
            </div>
          </div>

          <div class="panel-card ui-accordion ${isAccordionOpen("sync-webdav", Boolean(wd.url)) ? "open" : ""}" data-accordion-box="sync-webdav">
            <button type="button" class="ui-acc-head" data-accordion-toggle="sync-webdav" aria-expanded="${isAccordionOpen("sync-webdav", Boolean(wd.url)) ? "true" : "false"}">
              <span class="ui-acc-head-left">
                <span class="panel-card-title" style="margin:0">${ICO.sync} WebDAV 端到端加密云同步</span>
              </span>
              <span class="ui-acc-head-right">
                <span class="pill ${wd.url ? "ok" : ""}">${wd.url ? bi("已配置", "Configured") : bi("展开配置", "Expand")}</span>
                <span class="ui-acc-chev">▾</span>
              </span>
            </button>
            <div class="ui-acc-body"><div class="ui-acc-inner">
            <div class="panel-card-desc">兼容坚果云、Nextcloud、AList / OpenList、NAS 等标准 WebDAV 服务（公网强制 HTTPS，局域网支持 HTTP）。</div>
            <div class="field">
              <label>WebDAV 目录地址</label>
              <input id="wd-url" class="input" placeholder="例如 https://dav.jianguoyun.com/dav/muse-switcher/" value="${esc(wd.url)}" />
            </div>
            <div class="field-row">
              <div class="field" style="flex:1">
                <label>用户名</label>
                <input id="wd-user" class="input" value="${esc(wd.username)}" />
              </div>
              <div class="field" style="flex:1">
                <label>应用密码</label>
                <input id="wd-pass" class="input" type="password" value="${esc(wd.password)}" />
              </div>
              <div class="field" style="flex:1">
                <label>同步文件名</label>
                <input id="wd-file" class="input" value="${esc(wd.filename)}" />
              </div>
            </div>
            <div class="field-row">
              <button class="btn" id="btn-wd-test">测试连接</button>
              <button class="btn primary" id="btn-wd-push">${ICO.upload} 加密上传</button>
              <button class="btn" id="btn-wd-pull">${ICO.download} 拉取合并</button>
            </div>
            </div></div>
          </div>

          <div class="panel-card ui-accordion ${isAccordionOpen("sync-legacy", false) ? "open" : ""}" data-accordion-box="sync-legacy">
            <button type="button" class="ui-acc-head" data-accordion-toggle="sync-legacy" aria-expanded="${isAccordionOpen("sync-legacy", false) ? "true" : "false"}">
              <span class="ui-acc-head-left">
                <span class="panel-card-title" style="margin:0">${ICO.puzzle} 从旧版 Chrome 扩展迁移</span>
              </span>
              <span class="ui-acc-head-right">
                <span class="pill">${bi("可选迁移", "Optional")}</span>
                <span class="ui-acc-chev">▾</span>
              </span>
            </button>
            <div class="ui-acc-body"><div class="ui-acc-inner">
            <div class="panel-card-desc">选择旧版扩展导出的 <code>muse-accounts-YYYY-MM-DD.json</code>，一键迁移全部账号与登录态到独立桌面容器。</div>
            <div><button class="btn" id="btn-import-legacy-chrome">${ICO.upload} 导入旧版扩展 JSON</button></div>
            </div></div>
          </div>
        </div>
      </div>
    </main>
  `;
}

function renderSettingsStage(): string {
  if (!snapshot) return `<main class="stage"></main>`;
  const st = snapshot.settings;
  const upd = snapshot.updateState;
  const isUpdating = upd?.status === "downloading" || upd?.status === "installing";
  const pct = Math.round((upd?.progress || 0) * 100);

  const noticeHtml = renderSubViewNotice();

  return `
    <main class="stage">
      <div class="stage-body">
        <div class="centered-canvas">
          <div class="canvas-header">
            <div>
              <h1>${t("settingsTitle", languagePref)}</h1>
              <p>Muse Switcher v${esc(snapshot.appVersion)} · ${isWinPlatform() ? "Native Windows Tauri + WebView2" : isLinuxPlatform() ? "Native Linux Tauri + WebKitGTK" : "Native macOS AppKit + WKWebView"}</p>
            </div>
            <div class="field-row">
              <button class="btn sm ${upd?.hasUpdate || isUpdating ? "primary" : ""}" id="btn-open-update-modal-settings">
                ${
                  isUpdating
                    ? `${ICO.download} ${bi(`更新中 ${pct}%`, `Updating ${pct}%`)}`
                    : upd?.hasUpdate
                      ? `${ICO.download} ${bi(`升级 v${esc(upd.latestVersion || "")}`, `Update v${esc(upd.latestVersion || "")}`)}`
                      : `${ICO.sparkles} ${bi("版本与更新中心", "Updates")}`
                }
              </button>
            </div>
          </div>
          ${noticeHtml}

          ${(() => {
            const safeActive = isSafeLowFreqPresetActive(st);
            const findings = runAccountHygieneAudit({
              accounts: snapshot.accounts,
              settings: st,
              proxyChecks: loadProxyChecks(),
              restrictedAccounts: loadRestrictedAccounts(),
            });
            const findingsHtml =
              findings.length === 0
                ? `<div class="hygiene-ok">${bi("✅ 当前本地配置卫生良好，未发现同出口 IP、时区冲突或高频预热隐患。", "✅ Local account hygiene looks healthy — no shared exit IP, timezone mismatch, or high-concurrency risks detected.")}</div>`
                : `<div class="hygiene-list">
                    ${findings
                      .map(
                        (f) => `
                          <div class="hygiene-item sev-${f.severity}">
                            <div class="hygiene-item-title">${esc(bi(f.titleZh, f.titleEn))}</div>
                            <div class="hygiene-item-detail">${esc(bi(f.detailZh, f.detailEn))}</div>
                          </div>
                        `
                      )
                      .join("")}
                  </div>`;
            return `
              <div class="panel-card">
                <div class="panel-card-title">${bi("账号安全卫生与防误伤（纯本地只读体检）", "Account Safety & Hygiene (Local Read-Only)")}</div>
                <div class="toggle-row">
                  <div>
                    <strong>${bi("一键「稳妥低频」保护预设", "One-Click Safe Low-Freq Preset")} ${safeActive ? `<span class="badge ok">${bi("已启用", "Active")}</span>` : ""}</strong>
                    <small>${bi("设为同网络仅预热 1 个、开启后台休眠、关闭定时静默轮询并开启同 IP 强警示，模拟正常单人使用节奏以降低误伤风险。", "Sets warm limit to 1, enables background sleep, disables periodic polling, and turns on strict IP alerts.")}</small>
                  </div>
                  <button class="btn sm ${safeActive ? "" : "primary"}" id="btn-apply-safe-preset" type="button" ${safeActive ? "disabled" : ""}>${safeActive ? bi("已是稳妥档", "Already Safe") : bi("一键应用稳妥档", "Apply Safe Preset")}</button>
                </div>
                ${findingsHtml}
              </div>
            `;
          })()}

          <div class="panel-card">
            <div class="panel-card-title">常规与保活</div>
            <div class="toggle-row">
              <div>
                <strong>工具权限自动审批（Muse 前台与后台保活账号）</strong>
                <small>自动点击授权按钮，严格拦截删除、退出、支付、改密等高危操作。</small>
              </div>
              <input type="checkbox" class="switch" id="set-auto-approve" ${st.autoApprove ? "checked" : ""} />
            </div>
            ${(() => {
              const autoPl = snapshot.plugins.find((p) => p.id === "builtin-auto-approve");
              const preferSingle = autoPl?.config?.preferSingleAllow !== false;
              return `
                <div class="toggle-row">
                  <div>
                    <strong>${bi("自动审批策略", "Auto-Approve Strategy")}</strong>
                    <small>${bi("默认优先点击「允许一次」；也可切换为优先点击「总是允许 / 始终允许」（仍严格拦截高危操作）。", "Defaults to clicking Allow Once; can switch to prefer Always Allow (high-risk actions remain blocked).")}</small>
                  </div>
                  <select id="set-auto-approve-mode" class="select" style="min-width:205px">
                    <option value="single" ${preferSingle ? "selected" : ""}>${bi("优先「允许一次」（推荐）", "Prefer Allow Once (Recommended)")}</option>
                    <option value="always" ${!preferSingle ? "selected" : ""}>${bi("优先「总是允许」", "Prefer Always Allow")}</option>
                  </select>
                </div>
              `;
            })()}
            <div class="toggle-row">
              <div>
                <strong>同网络最大预热账号数</strong>
                <small>未单独配置代理的账号共用同一网络出口；默认最多预热 2 个最近使用的账号，兼顾秒切与账号安全。配置了独立代理的账号不受此上限限制。</small>
              </div>
              <select id="set-same-proxy-limit" class="select" style="min-width:205px">
                ${[
                  { v: 1, label: "仅当前 1 个（最稳妥）" },
                  { v: 2, label: "最多 2 个（推荐）" },
                  { v: 3, label: "最多 3 个（更流畅）" },
                  { v: 8, label: "最多 8 个（全预热）" },
                ]
                  .map((opt) => {
                    const cur = st.isolateSameProxyKeepAlive ? 1 : (st.sameProxyWarmLimit ?? 2);
                    const matched = cur === opt.v || (opt.v === 8 && cur > 3);
                    return `<option value="${opt.v}" ${matched ? "selected" : ""}>${opt.label}</option>`;
                  })
                  .join("")}
              </select>
            </div>
            <div class="toggle-row">
              <div>
                <strong>${bi("同出口 IP / 同代理告警级别", "Same Exit IP / Proxy Alert Level")}</strong>
                <small>${bi("检测多个账号共用相同代理或相同出口 IP 时的提醒策略；若使用动态住宅代理或本地同端口分流，可切为「关闭」。", "Controls warnings when multiple accounts share the same proxy or exit IP. Set to Off for rotating residential proxies.")}</small>
              </div>
              <select id="set-proxy-conflict-mode" class="select" style="min-width:205px">
                ${([
                  { v: "soft", label: bi("软提醒（推荐：徽标 + 轻提示）", "Soft (Badge + Toast)") },
                  { v: "strict", label: bi("强警示（标红 + 保存确认）", "Strict (Red Badge + Confirm)") },
                  { v: "off", label: bi("关闭（不提示）", "Off (Silent)") },
                ] as const)
                  .map((opt) => {
                    const cur = st.proxyConflictAlertMode ?? "soft";
                    return `<option value="${opt.v}" ${cur === opt.v ? "selected" : ""}>${opt.label}</option>`;
                  })
                  .join("")}
              </select>
            </div>
            <div class="toggle-row">
              <div>
                <strong>后台账号静默休眠（降低同 IP 风控）</strong>
                <small>切走后自动暂停隐藏账号的后台长连接与心跳请求，减少同网络下的并发活动并节省内存与电量；切回时自动无感恢复。</small>
              </div>
              <input type="checkbox" class="switch" id="set-pause-bg-conns" ${st.pauseBackgroundConnections !== false ? "checked" : ""} />
            </div>
            <div class="toggle-row">
              <div>
                <strong>立即释放后台内存</strong>
                <small>立即卸载所有非当前展示的后台 WebView 进程以释放内存（账号登录态与 Cookie 会完整保留在本地磁盘）。</small>
              </div>
              <button class="btn sm" id="btn-free-bg-memory">${ICO.zap} 释放内存</button>
            </div>
            <div class="toggle-row">
              <div>
                <strong>${bi("后台任务完成与授权提醒（系统桌面通知）", "Background Completion & Approval Alerts (Desktop Notification)")}</strong>
                <small>${bi("当后台或最小化的 Muse 账号完成回复，或等待授权确认时，发送系统原生通知（支持 macOS 与 Windows）。", "Send native macOS / Windows desktop notifications when a background or minimized Muse account finishes replying or waits for approval.")}</small>
              </div>
              <div style="display:flex;align-items:center;gap:8px">
                <button class="btn xs ghost" id="btn-test-desktop-notify" type="button">${bi("测试通知", "Test")}</button>
                <input type="checkbox" class="switch" id="set-desktop-notify" ${st.desktopNotifications !== false ? "checked" : ""} />
              </div>
            </div>
            <div class="toggle-row">
              <div>
                <strong>关闭窗口时最小化到系统托盘</strong>
                <small>保留菜单栏快捷入口与后台保活状态。</small>
              </div>
              <input type="checkbox" class="switch" id="set-tray" ${st.minimizeToTray ? "checked" : ""} />
            </div>
            ${
              isLinuxPlatform()
                ? "" /* Linux: no system-wide hotkey (GNOME on Wayland does not let apps register one). */
                : `            <div class="toggle-row">
              <div>
                <strong>${bi("全局快发快捷键（系统级）", "Global Quick-Send Hotkey")}</strong>
                <small>${bi("点击右侧输入框后按下组合键即可自定义（需含 Ctrl/Alt/⌘ + 按键，避开系统保留键）。", "Click input and press a modifier+key combo to customize.")}</small>
              </div>
              <div style="display:flex;align-items:center;gap:6px">
                <input
                  id="set-quick-send-hotkey"
                  class="input mono"
                  readonly
                  style="width:136px;text-align:center;cursor:pointer"
                  value="${esc(formatHotkeyDisplay(st.quickSendHotkey, IS_MAC))}"
                  title="${esc(st.quickSendHotkey || DEFAULT_QUICK_SEND_HOTKEY)}"
                />
                <button class="btn xs ghost" id="btn-reset-quick-send-hotkey" type="button">${bi("默认", "Reset")}</button>
              </div>
            </div>`
            }
            <div class="toggle-row">
              <div>
                <strong>后台静默保活 / 额度巡检间隔</strong>
                <small>设为 0 表示仅手动刷新。</small>
              </div>
              <select id="set-sync-interval" class="select" style="width:140px">
                ${[0, 5, 15, 30, 60]
                  .map(
                    (m) =>
                      `<option value="${m}" ${st.silentSyncIntervalMins === m ? "selected" : ""}>${m === 0 ? "仅手动 (0)" : `每 ${m} 分钟`}</option>`
                  )
                  .join("")}
              </select>
            </div>
            <div class="toggle-row">
              <div>
                <strong>${t("settingsLangTitle", languagePref)}</strong>
                <small>${t("settingsLangDesc", languagePref)}</small>
              </div>
              <select id="set-language" class="select" style="width:140px">
                <option value="auto" ${languagePref === "auto" ? "selected" : ""}>${t("settingsLangAuto", languagePref)}</option>
                <option value="zh-CN" ${languagePref === "zh-CN" ? "selected" : ""}>简体中文</option>
                <option value="zh-TW" ${languagePref === "zh-TW" ? "selected" : ""}>繁體中文（台灣）</option>
                <option value="en-US" ${languagePref === "en-US" ? "selected" : ""}>English</option>
                <option value="ko-KR" ${languagePref === "ko-KR" ? "selected" : ""}>한국어</option>
                <option value="ru-RU" ${languagePref === "ru-RU" ? "selected" : ""}>Русский</option>
                <option value="vi-VN" ${languagePref === "vi-VN" ? "selected" : ""}>Tiếng Việt</option>
                <option value="id-ID" ${languagePref === "id-ID" ? "selected" : ""}>Bahasa Indonesia</option>
              </select>
            </div>
            <div class="toggle-row">
              <div>
                <strong>${t("settingsThemeTitle", languagePref)}</strong>
                <small>${t("settingsThemeDesc", languagePref)}</small>
              </div>
              <select id="set-theme" class="select" style="width:140px">
                <option value="system" ${st.theme === "system" ? "selected" : ""}>${t("settingsThemeAuto", languagePref)}</option>
                <option value="light" ${st.theme === "light" ? "selected" : ""}>${t("settingsThemeLight", languagePref)}</option>
                <option value="dark" ${st.theme === "dark" ? "selected" : ""}>${t("settingsThemeDark", languagePref)}</option>
              </select>
            </div>
            <div class="toggle-row">
              <div>
                <strong>${bi("隐藏账号页工具栏（第 2 排）", "Hide Account Toolbar (Row 2)")}</strong>
                <small>${bi("收起快发、生产线、最充裕号、Spaces、导出与额度栏，释放更多垂直对话空间（也可在顶栏一键切换）。", "Hides Quick Send, Pipeline, Best Quota, Spaces, Export & Quota bar for more vertical chat space.")}</small>
              </div>
              <input type="checkbox" class="switch" id="set-hide-subbar" ${hideAccountSubbar ? "checked" : ""} />
            </div>
            <div class="toggle-row">
              <div>
                <strong>${bi("隐藏常用指令栏（第 3 排）", "Hide Quick Prompt Bar (Row 3)")}</strong>
                <small>${bi("收起常用指令快捷按钮与 Skill 下拉栏，平时专注聊天更清爽。", "Hides quick prompt pills and the Skill injector bar.")}</small>
              </div>
              <input type="checkbox" class="switch" id="set-hide-prompt-bar" ${hidePromptBar ? "checked" : ""} />
            </div>
            ${
              typeof navigator !== "undefined" && /Windows/i.test(navigator.userAgent)
                ? `<div class="toggle-row">
                    <div>
                      <strong>${bi("Windows 渲染 / GPU 兼容模式（防黑屏）", "Windows GPU / Rendering Mode (Anti-Black-Screen)")}</strong>
                      <small>${bi("双显卡笔记本或切屏/切号出现黑屏时，请切换为「兼容模式（禁用 GPU）」并重启应用生效。", "If switching windows or accounts causes a black screen on dual-GPU PCs, switch to Compatibility Mode (Software) and restart.")}</small>
                    </div>
                    <select id="set-win-gpu-mode" class="select" style="width:210px">
                      <option value="auto" ${(st.windowsGpuMode || "auto") === "auto" ? "selected" : ""}>${bi("自动（默认）", "Auto (Default)")}</option>
                      <option value="software" ${st.windowsGpuMode === "software" ? "selected" : ""}>${bi("兼容模式（禁用 GPU · 防黑屏）", "Compatibility (Disable GPU)")}</option>
                      <option value="hardware" ${st.windowsGpuMode === "hardware" ? "selected" : ""}>${bi("强制硬件加速（D3D11）", "Force Hardware (D3D11)")}</option>
                    </select>
                  </div>`
                : isLinuxPlatform()
                  ? `<div class="toggle-row">
                    <div>
                      <strong>${bi("Linux 渲染兼容模式（WebKitGTK 白屏 / 黑屏）", "Linux Rendering Compatibility (WebKitGTK blank pages)")}</strong>
                      <small>${bi("部分显卡驱动或 Wayland 环境下网页显示空白时，请切换为「兼容模式」并重启应用生效（关闭 DMA-BUF 渲染与合成加速）。", "If pages stay blank on some GPU drivers or Wayland sessions, switch to Compatibility Mode and restart (disables DMA-BUF rendering and compositing).")}</small>
                    </div>
                    <select id="set-win-gpu-mode" class="select" style="width:210px">
                      <option value="auto" ${st.windowsGpuMode !== "software" ? "selected" : ""}>${bi("自动（默认）", "Auto (Default)")}</option>
                      <option value="software" ${st.windowsGpuMode === "software" ? "selected" : ""}>${bi("兼容模式（防白屏）", "Compatibility Mode")}</option>
                    </select>
                  </div>`
                  : ""
            }
            <div class="toggle-row">
              <div>
                <strong>${bi("随头像动态强调色（可选）", "Dynamic Avatar Accent (Optional)")}</strong>
                <small>${bi("开启后自动提取当前 Muse 头像主色调微调界面强调色；关闭则保持默认主题色。", "Subtly adapts accent color from active Muse avatar; off keeps default accent.")}</small>
              </div>
              <input type="checkbox" class="switch" id="set-dynamic-accent" ${dynamicAvatarAccent ? "checked" : ""} />
            </div>
            <div class="toggle-row">
              <div>
                <strong>${bi("下载保存目录", "Download Folder")}</strong>
                <small>${bi("留空则使用系统默认「下载」目录；支持自定义绝对路径（Windows 亦支持 UNC 路径）。", "Leave blank to use system Downloads; supports absolute paths (and UNC paths on Windows).")}</small>
                <div class="field-row" style="margin-top:8px;gap:6px">
                  <input id="set-download-dir" class="input mono" style="flex:1;min-width:220px" value="${esc(st.downloadDir || "")}" placeholder="${esc(bi("默认系统下载目录", "System Downloads folder"))}" />
                  ${api.pickDownloadDir ? `<button class="btn sm" id="btn-pick-download-dir">${bi("选择目录", "Browse")}</button>` : ""}
                  <button class="btn sm primary" id="btn-save-download-dir">${bi("保存", "Save")}</button>
                  ${st.downloadDir ? `<button class="btn sm ghost" id="btn-reset-download-dir">${bi("恢复默认", "Reset")}</button>` : ""}
                </div>
              </div>
            </div>
            <div class="toggle-row">
              <div>
                <strong>${t("settingsPinTitle", languagePref)}</strong>
                <small>${t("settingsPinDesc", languagePref)}</small>
              </div>
              <div class="field-row" style="gap:6px">
                <button class="btn sm" id="btn-open-pin-setup">${ICO.lock} ${privacyPin ? t("settingsPinChange", languagePref) : t("settingsPinSet", languagePref)}</button>
                ${privacyPin ? `<button class="btn sm" id="btn-settings-lock-now">${t("settingsPinLockNow", languagePref)}</button>` : ""}
                ${privacyPin ? `<button class="btn sm danger" id="btn-clear-pin">${t("settingsPinClear", languagePref)}</button>` : ""}
              </div>
            </div>
          </div>

          <div class="panel-card">
            <div class="panel-card-title">Muse 站点选择器适配器覆盖（高级）</div>
            <div class="panel-card-desc">当 muse.ai 前端 DOM 更新导致群聊无法定位输入框或回复区域时，可在此覆盖选择器配置（JSON 数组）。</div>
            <textarea id="site-adapters-json" class="textarea mono" rows="8" placeholder="留空表示使用内置 Muse 适配规则…">${esc(snapshot.siteAdapters.overrideJson || JSON.stringify(snapshot.siteAdapters.adapters[0], null, 2))}</textarea>
            <div class="field-row">
              <button class="btn primary" id="btn-save-adapters">保存适配覆盖</button>
              <button class="btn" id="btn-reset-adapters">恢复默认</button>
            </div>
          </div>

          <div class="panel-card">
            <div class="panel-card-head">
              <div>
                <div class="panel-card-title">${ICO.github} 开源仓库与反馈</div>
                <div class="panel-card-desc">喜欢欢迎点个 Star 支持，有新需求或问题欢迎提交 Issue。</div>
              </div>
              <div class="field-row">
                <button class="btn sm primary" data-open-url="${GITHUB_REPO_URL}">${ICO.github} Star</button>
                <button class="btn sm" data-open-url="${isChineseUi() ? COMMUNITY_URL_ZH : COMMUNITY_URL_EN}">${ICO.accounts} ${bi("交流群", "Community")}</button>
                <button class="btn sm" data-open-url="${GITHUB_ISSUE_URL}">${ICO.messageCircle} ${bi("提 Issue", "Issue")}</button>
                <button class="btn sm" id="btn-export-diagnostics" title="${bi("导出脱敏后的版本、缩放、代理结构与近期错误，便于提 Issue 排障", "Export redacted version, scaling, proxy shapes (no credentials), and recent errors")}">${ICO.download} ${bi("导出脱敏诊断", "Export Diagnostics")}</button>
              </div>
            </div>
          </div>

          <div class="panel-card">
            <div class="panel-card-head">
              <div>
                <div class="panel-card-title">${bi("本地数据目录", "Local Data Folder")}</div>
                <div class="hint-text">数据目录：<code>${esc(snapshot.userDataDir)}</code><br/>Skills 目录：<code>${esc(snapshot.skillsDir)}</code></div>
              </div>
              ${api.openDataDir ? `<button class="btn sm" id="btn-open-data-dir">${ICO.folder} ${bi("打开数据目录", "Open Folder")}</button>` : ""}
            </div>
          </div>
        </div>
      </div>
    </main>
  `;
}

// ------------------------------------------------------------------ Modals

function renderModal(): string {
  if (!modal || !snapshot) return "";

  const modalBackdropCls = modalNeedsAnim ? "modal-backdrop animate-in" : "modal-backdrop";
  const modalBoxCls = modalNeedsAnim ? "modal-box animate-in" : "modal-box";

  if (modal.kind === "relay") {
    const rm = modal;
    const cfg = snapshot.settings.relay || {
      enabled: false,
      port: 17420,
      token: "",
      relayUrl: "",
      roomId: "",
      e2eeKey: "",
      mobileBaseUrl: "https://museswitcher.org/mobile/",
    };
    const st = snapshot.relayState;
    const lanUrls = st?.lanUrls || [];
    const safeIdx = Math.min(rm.selectedLanIdx, Math.max(0, lanUrls.length - 1));
    const activeLanBase = lanUrls[safeIdx] || "";
    const activeLanPairUrl = activeLanBase && cfg.token ? `${activeLanBase}/#pair=${cfg.token}` : st?.pairUrl || "";
    const remotePairUrl = st?.remotePairUrl || "";

    const statusBadge = !cfg.enabled
      ? `<span class="relay-status-pill">未开启</span>`
      : rm.tab === "remote"
        ? st?.remoteConnected
          ? `<span class="relay-status-pill ok">● 公网加密中继已连接${st.connectedPeers > 0 ? ` · ${st.connectedPeers} 台手机在线` : ""}</span>`
          : `<span class="relay-status-pill">${cfg.relayUrl ? "正在连接公网中继…" : "未填写中继地址"}</span>`
        : st?.running
          ? `<span class="relay-status-pill ok">● 局域网服务运行中 (端口 ${st.port})</span>`
          : `<span class="relay-status-pill">正在启动局域网服务…</span>`;

    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="${modalBoxCls}" style="max-width:560px">
          <div class="modal-head">
            <span>${ICO.phone} 手机互联 · Muse Relay</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body" style="gap:14px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
              <div>
                <div style="font-weight:650;font-size:14px">启用手机端远程连接</div>
                <div class="hint-text">电脑保持开机时，手机浏览器扫码即可像 App 一样控制所有 Muse 账号与群聊</div>
              </div>
              <button class="btn sm ${cfg.enabled ? "primary" : ""}" id="btn-relay-toggle">
                ${cfg.enabled ? "已开启 · 点击关闭" : "立即开启"}
              </button>
            </div>

            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
              <div class="seg-group">
                <button class="seg-btn ${rm.tab === "lan" ? "active" : ""}" id="btn-relay-tab-lan">局域网 / Tailscale 直连</button>
                <button class="seg-btn ${rm.tab === "remote" ? "active" : ""}" id="btn-relay-tab-remote">公网加密中继 (4G/5G)</button>
              </div>
              ${statusBadge}
            </div>

            ${st?.error ? `<div class="msg-err">${esc(st.error)}</div>` : ""}

            ${
              rm.tab === "lan"
                ? `
              ${
                cfg.enabled && activeLanPairUrl
                  ? `
                <div class="relay-qr-wrap">
                  <div class="relay-qr-box">${makeQrSvg(activeLanPairUrl)}</div>
                  <div class="relay-qr-info">
                    <div style="font-weight:650;font-size:13.5px">手机相机扫码即用（可添加到主屏幕）</div>
                    ${
                      lanUrls.length > 1
                        ? `<div class="field" style="margin:0">
                            <select id="m-relay-lan-select" class="input" style="padding:5px 8px;font-size:12px">
                              ${lanUrls
                                .map(
                                  (u, i) =>
                                    `<option value="${i}" ${i === safeIdx ? "selected" : ""}>${esc(u)}${u.includes("100.") ? " (Tailscale)" : ""}</option>`
                                )
                                .join("")}
                            </select>
                          </div>`
                        : ""
                    }
                    <div class="relay-url-box">${esc(activeLanPairUrl)}</div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap">
                      <button class="btn sm primary" id="btn-copy-lan-pair">复制配对链接</button>
                      <button class="btn sm" id="btn-open-lan-preview">本机浏览器预览</button>
                    </div>
                  </div>
                </div>
              `
                  : `<div class="hint-text" style="padding:18px;text-align:center;background:var(--panel-subtle);border-radius:12px">点击上方「立即开启」后，将自动生成局域网 / Tailscale 扫码配对二维码。</div>`
              }
              <div class="field" style="display:flex;flex-direction:row;align-items:center;gap:10px;margin:0">
                <label style="margin:0;white-space:nowrap">监听端口</label>
                <input id="m-relay-port" class="input" type="number" min="1024" max="65535" value="${esc(rm.portInput)}" style="width:110px" />
                <button class="btn sm" id="btn-save-relay-port">应用端口</button>
                <span class="hint-text">手机需与电脑在同一 Wi-Fi 或 Tailscale 虚拟局域网</span>
              </div>
            `
                : `
              <div class="field" style="margin:0">
                <label>Cloudflare Worker 中继地址（AES-256-GCM 端到端加密，服务器看不到明文）</label>
                <div style="display:flex;gap:8px;flex-wrap:wrap">
                  <input id="m-relay-url" class="input mono" value="${esc(rm.relayUrlInput)}" placeholder="例如：wss://muse-switcher-relay.your-name.workers.dev" style="flex:1;min-width:220px" />
                  <button class="btn sm" id="btn-test-relay-url" ${rm.testing ? "disabled" : ""}>${rm.testing ? "检测中…" : "测试中继"}</button>
                  <button class="btn sm primary" id="btn-save-relay-url" ${rm.testing ? "disabled" : ""}>保存并连接</button>
                </div>
                <div class="hint-text">
                  免费自建（每天 10 万次免费请求，支持直接粘贴 https:// 或 wss://）：
                  <a href="#" data-open-url="https://github.com/lucaisgrowing/muse-switcher/tree/main/relay-worker">查看 1 分钟部署说明</a>
                </div>
              </div>

              ${
                rm.diagResult
                  ? `<div class="relay-diag-card ${rm.diagResult.ok ? "ok" : "err"}">
                      <div class="relay-diag-head">
                        <span>${rm.diagResult.ok ? "✅" : "❌"} ${esc(rm.diagResult.summary)}</span>
                      </div>
                      <div class="relay-diag-steps">
                        ${rm.diagResult.steps
                          .map(
                            (step) => `
                            <div class="relay-diag-step ${step.ok ? "ok" : "err"}">
                              <span class="relay-diag-dot">${step.ok ? "✓" : "✕"}</span>
                              <span class="relay-diag-lbl">${esc(step.label)}</span>
                              <span class="relay-diag-det">${esc(step.detail)}</span>
                            </div>`
                          )
                          .join("")}
                      </div>
                      ${rm.diagResult.hint ? `<div class="relay-diag-hint">💡 ${esc(rm.diagResult.hint)}</div>` : ""}
                    </div>`
                  : ""
              }

              <div class="relay-trouble-box">
                <button class="relay-trouble-toggle" id="btn-toggle-troubleshoot" type="button">
                  <span>🔧 部署报错 / 不确定好没好？粘贴终端输出一键排障</span>
                  <span>${rm.troubleshootOpen ? "▴" : "▾"}</span>
                </button>
                ${
                  rm.troubleshootOpen
                    ? `<div class="relay-trouble-body">
                        <textarea id="m-relay-troubleshoot" class="input textarea mono" rows="3" placeholder="把终端的报错信息（如 ✘ [ERROR] ...）或部署后打印的网址整段粘贴到这里…">${esc(rm.troubleshootInput || "")}</textarea>
                        <div style="display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap">
                          <span class="hint-text">自动识别常见部署报错，或自动提取网址并实测连通性</span>
                          <button class="btn sm primary" id="btn-run-troubleshoot" ${rm.testing ? "disabled" : ""}>立即诊断</button>
                        </div>
                        ${
                          rm.troubleshootOutcome
                            ? `<div class="relay-diag-card ${rm.troubleshootOutcome.status}">
                                <div class="relay-diag-head">${
                                  rm.troubleshootOutcome.status === "ok"
                                    ? "✅"
                                    : rm.troubleshootOutcome.status === "warn"
                                      ? "⚠️"
                                      : "❌"
                                } ${esc(rm.troubleshootOutcome.title)}</div>
                                <div class="relay-diag-hint" style="margin-top:4px"><strong>原因：</strong>${esc(rm.troubleshootOutcome.reason)}</div>
                                <div class="relay-diag-hint" style="margin-top:4px"><strong>解决：</strong>${esc(rm.troubleshootOutcome.solution)}</div>
                                ${
                                  rm.troubleshootOutcome.fixCommand
                                    ? `<div class="relay-cmd-row">
                                        <code>${esc(rm.troubleshootOutcome.fixCommand)}</code>
                                        <button class="btn sm" id="btn-copy-fix-cmd" data-cmd="${esc(rm.troubleshootOutcome.fixCommand)}">复制命令</button>
                                      </div>`
                                    : ""
                                }
                              </div>`
                            : ""
                        }
                      </div>`
                    : ""
                }
              </div>
              ${
                cfg.enabled && remotePairUrl
                  ? `
                <div class="relay-qr-wrap">
                  <div class="relay-qr-box">${makeQrSvg(remotePairUrl)}</div>
                  <div class="relay-qr-info">
                    <div style="font-weight:650;font-size:13.5px">4G / 5G 外网端到端加密配对码</div>
                    <div class="hint-text">加密密钥仅保存在二维码与本地设备中，中继服务器仅转发密文。</div>
                    <div class="relay-url-box">${esc(remotePairUrl)}</div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap">
                      <button class="btn sm primary" id="btn-copy-remote-pair">复制外网配对链接</button>
                    </div>
                  </div>
                </div>
              `
                  : `<div class="hint-text" style="padding:16px;text-align:center;background:var(--panel-subtle);border-radius:12px">填入你的 Cloudflare Worker 中继地址并开启服务后，这里会生成外网端到端加密配对二维码。</div>`
              }
            `
            }
            <div class="hint-text" style="margin-top:10px;font-size:11.5px;opacity:.85">安全提示：配对凭证保存在二维码链接与手机本地存储中，共享屏幕或更换设备后建议点击下方「重置配对密钥」立即作废旧令牌。</div>
          </div>
          <div class="modal-foot" style="justify-content:space-between">
            <button class="btn sm" id="btn-reset-relay-secrets" title="立即作废旧二维码与已配对手机">重置配对密钥</button>
            <button class="btn primary" id="btn-cancel-modal">完成</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "downloads") {
    const items = snapshot.downloads || [];
    const hasFinished = items.some((d) => d.status !== "downloading");
    const rowsHtml =
      items.length === 0
        ? `<div class="hint-text" style="padding:20px 0;text-align:center">当前没有下载记录</div>`
        : items
            .map((d) => {
              const isDl = d.status === "downloading";
              const isDone = d.status === "done";
              const isErr = d.status === "error";
              const hasTot = (d.totalBytes || 0) > 0;
              const pct = hasTot ? Math.min(100, Math.round((d.receivedBytes / d.totalBytes) * 100)) : 0;
              const meta = isDl
                ? hasTot
                  ? `${formatDownloadSize(d.receivedBytes)} / ${formatDownloadSize(d.totalBytes)} (${pct}%)`
                  : `${formatDownloadSize(d.receivedBytes)} · 下载中…`
                : isDone
                  ? `已保存 · ${formatDownloadSize(d.totalBytes || d.receivedBytes)}`
                  : isErr
                    ? `下载失败：${d.error || "未知错误"}`
                    : "已取消";
              return `
                <div class="dl-modal-item" data-dl-item-id="${esc(d.id)}">
                  <div class="dl-modal-item-top">
                    <div class="dl-modal-item-info">
                      <div class="dl-modal-item-name" title="${esc(d.filename)}">${esc(d.filename)}</div>
                      <div class="dl-modal-item-meta ${isErr ? "danger" : ""}" data-dl-item-meta="${esc(d.id)}">${esc(meta)}</div>
                    </div>
                    <div class="dl-modal-item-ops">
                      ${
                        isDl
                          ? `<button class="btn xs" data-cancel-download="${esc(d.id)}">取消</button>`
                          : isDone
                            ? `<button class="btn xs primary" data-reveal-download="${esc(d.path)}">${revealInFolderLabel()}</button>`
                            : ""
                      }
                    </div>
                  </div>
                  ${
                    isDl
                      ? `<div class="quota-bar"><div class="quota-fill ${hasTot ? "" : "syncing"}" data-dl-item-bar="${esc(d.id)}" style="width:${hasTot ? pct : 36}%"></div></div>`
                      : ""
                  }
                </div>
              `;
            })
            .join("");

    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="${modalBoxCls}">
          <div class="modal-head">
            <span>下载管理 · 保存至「下载」文件夹</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            <div class="dl-modal-list">${rowsHtml}</div>
          </div>
          <div class="modal-foot">
            ${hasFinished ? `<button class="btn" id="btn-clear-downloads">清空已完成</button>` : ""}
            <button class="btn" id="btn-open-downloads-dir">打开下载文件夹</button>
            <button class="btn primary" id="btn-cancel-modal">关闭</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "update") {
    const upd = snapshot.updateState;
    const isBusy = upd?.status === "downloading" || upd?.status === "installing" || upd?.status === "checking";
    const pct = Math.round((upd?.progress || 0) * 100);
    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="${modalBoxCls}">
          <div class="modal-head">
            <span>${bi("版本与更新中心 · Muse Switcher", "Updates · Muse Switcher")}</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            <div class="field-row" style="flex-wrap:wrap;justify-content:space-between">
              <div class="field-row" style="flex-wrap:wrap">
                <span class="badge muted">${bi("当前", "Current")} v${esc(snapshot.appVersion)}</span>
                ${
                  upd?.latestVersion
                    ? `${ICO.arrowRight}<span class="badge ${upd.hasUpdate ? "" : "ok"}">${upd.hasUpdate ? bi("发现新版本", "New") : bi("已是最新", "Latest")} v${esc(upd.latestVersion)}</span>`
                    : upd?.status === "up_to_date"
                      ? `<span class="badge ok">${bi("已是最新", "Up to date")}</span>`
                      : ""
                }
                ${upd?.assetSize ? `<span class="hint-text">${bi("安装包约", "Size")} ${esc(formatBytes(upd.assetSize))}</span>` : ""}
              </div>
              <button class="btn xs ghost" id="btn-open-whats-new">${ICO.sparkles} ${bi("本版新功能", "What's New")}</button>
            </div>
            ${upd?.releaseTitle ? `<div style="font-weight:700;font-size:14px">${esc(upd.releaseTitle)}</div>` : ""}
            ${
              upd?.status === "downloading" || upd?.status === "installing"
                ? `<div class="update-banner">
                    <div class="quota-row"><strong data-upd-progress-msg="1">${esc(upd.message || "正在自动更新…")}</strong><span data-upd-progress-pct="1">${pct}%</span></div>
                    <div class="quota-bar"><div class="quota-fill" data-upd-progress-bar="1" style="width:${pct}%"></div></div>
                  </div>`
                : upd?.status === "error"
                  ? `<div class="update-error-banner">
                      <strong>⚠️ 自动更新失败（未重启）</strong>
                      <div>${esc(upd.message || "网络连接中断，下载未完成")}</div>
                      <div class="err-tip">点击下方「重试自动更新」将自动启用兼容通道重试；若网络仍受限，可点「前往 GitHub」手动下载安装包覆盖安装。</div>
                    </div>`
                  : `<div class="hint-text">${esc(upd?.message || bi("点击下方「重新检查」即可从 GitHub Releases 获取最新版本。", "Click Check for Updates to fetch the latest GitHub Release."))}</div>`
            }
            ${
              upd?.releaseNotes
                ? `<div class="release-notes-box" data-no-i18n="1">${renderReleaseNotesMarkdown(pickLocalizedReleaseNotes(upd.releaseNotes, resolveLang(languagePref)))}</div>`
                : ""
            }
            <div class="toggle-row" style="border-top:1px solid var(--border);padding-top:10px;margin-top:4px">
              <div>
                <strong>${bi("启动时自动检查更新", "Auto-check updates on launch")}</strong>
                <small>${bi("有新版本时在左上角版本号处自动高亮提示", "Highlights the top-left version badge when a new release is ready")}</small>
              </div>
              <input type="checkbox" class="switch" id="set-auto-updates" ${snapshot.settings.autoCheckUpdates !== false ? "checked" : ""} />
            </div>
            <div class="update-star-card">
              <div class="update-star-copy">
                <strong>${ICO.github} ${bi("Muse Switcher 完全免费开源", "Muse Switcher is Free & Open Source")}</strong>
                <span>${bi("如果多号切换、群聊协作或自动审批帮到了你，欢迎顺手去 GitHub 点个 Star，这是我们持续迭代的最大动力。", "If Muse Switcher saves you time, a GitHub Star helps more people discover it and keeps updates coming.")}</span>
              </div>
              <div class="update-star-actions">
                <button class="btn sm update-star-btn" data-open-url="${GITHUB_REPO_URL}">★ ${bi("去 GitHub 点个 Star", "Star on GitHub")}</button>
                <button class="btn xs ghost" data-open-url="${GITHUB_ISSUE_URL}">${bi("提建议 / 报 Bug", "Feedback")}</button>
              </div>
            </div>
          </div>
          <div class="modal-foot">
            ${
              upd?.releaseUrl
                ? `<button class="btn" id="btn-open-release-url">${bi("查看 Release", "View Release")}</button>`
                : ""
            }
            ${
              upd?.hasUpdate && upd.downloadUrl
                ? `<button class="btn" id="btn-dismiss-update-later" ${isBusy ? "disabled" : ""}>稍后再说</button>
                   <button class="btn primary" id="btn-install-update-now" ${isBusy ? "disabled" : ""}>${ICO.download} ${isBusy ? "正在更新…" : upd.status === "error" ? "重试自动更新" : "立即自动更新并重启"}</button>`
                : `<button class="btn" id="btn-modal-recheck" ${isBusy ? "disabled" : ""}>${ICO.refresh} ${bi("检查更新", "Check Updates")}</button>
                   <button class="btn primary" id="btn-cancel-modal">${bi("关闭", "Close")}</button>`
            }
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "account") {
    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="modal-box">
          <div class="modal-head">
            <span>${modal.editingId ? "账号设置与 Cookie 导入" : "新增 Muse 账号"}</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            <div class="field">
              <label>账号名称 / 备注名（留空则自动识别邮箱）</label>
              <input id="m-acc-alias" class="input" placeholder="例如 Muse 主号 / work@gmail.com" value="${esc(modal.alias)}" />
            </div>
            ${modal.editingId ? `
            <div class="field">
              <label>登录关联邮箱（修改后自动锁定，不会被 Muse 内绑定的收发信邮箱覆盖）</label>
              <input id="m-acc-email" class="input" placeholder="留空则重新从 Meta 账户中心自动识别" value="${esc(modal.email)}" />
            </div>` : ""}
            <div class="field">
              <label>备注说明（选填）</label>
              <input id="m-acc-note" class="input" placeholder="如：Plus 订阅 / 备用号" value="${esc(modal.note)}" />
            </div>
            <div class="field">
              <label>分组标签（选填，多个标签用逗号分隔）</label>
              <input id="m-acc-tags" class="input" placeholder="例如：主力, 调研, 免费备用" value="${esc(modal.tags)}" />
            </div>
            <div class="field">
              <label>${bi("独立代理 / 本地 VPN 节点（选填，支持 HTTP / SOCKS5 或粘贴 ip:port:user:pass）", "Per-Account Proxy / Local VPN (optional; supports HTTP / SOCKS5 or ip:port:user:pass)")}</label>
              ${(() => {
                const reused: string[] = [];
                const seen = new Set<string>(LOCAL_PROXY_PRESETS.map((p) => p.url));
                for (const acc of snapshot.accounts) {
                  const p = (acc.proxyUrl || "").trim();
                  if (p && !seen.has(p)) {
                    seen.add(p);
                    reused.push(p);
                  }
                }
                const curPx = (modal.proxyUrl || "").trim();
                const inPresets =
                  curPx === "" ||
                  LOCAL_PROXY_PRESETS.some((p) => p.url === curPx) ||
                  reused.includes(curPx);
                const selectedVal = inPresets ? curPx : "__custom__";
                return `
                  <select id="m-acc-proxy-select" class="input" style="margin-bottom:6px">
                    <option value="" ${selectedVal === "" ? "selected" : ""}>${bi("跟随系统代理 / VPN（默认）", "Follow System Proxy / VPN (Default)")}</option>
                    ${
                      reused.length > 0
                        ? `<optgroup label="${bi("复用已有账号代理", "Reuse Existing Account Proxy")}">
                             ${reused
                               .map(
                                 (p) =>
                                   `<option value="${esc(p)}" ${selectedVal === p ? "selected" : ""}>${esc(maskProxyUrl(p))}</option>`
                               )
                               .join("")}
                           </optgroup>`
                        : ""
                    }
                    <optgroup label="${bi("常用本地代理 / VPN 端口", "Common Local VPN / Proxy Ports")}">
                      ${LOCAL_PROXY_PRESETS.map(
                        (p) =>
                          `<option value="${esc(p.url)}" ${selectedVal === p.url ? "selected" : ""}>${esc(pickLocaleField(p.labelZh, p.labelEn))}</option>`
                      ).join("")}
                    </optgroup>
                    <option value="__custom__" ${selectedVal === "__custom__" ? "selected" : ""}>${bi("自定义代理地址…", "Custom Proxy URL…")}</option>
                  </select>
                `;
              })()}
              <div class="field-row">
                <input id="m-acc-proxy" class="input" placeholder="${bi("留空跟随系统，或填 socks5://user:pass@host:port / host:port:user:pass", "Leave blank for system, or paste socks5://user:pass@host:port / host:port:user:pass")}" value="${esc(modal.proxyUrl)}" />
                <button class="btn sm" id="btn-test-proxy">${bi("测试连接", "Test")}</button>
              </div>
              ${modal.proxyTestMsg ? `<div class="hint-text">${esc(modal.proxyTestMsg)}</div>` : ""}
            </div>
            <div class="field">
              <label>${bi("锁定时区（选填，建议与代理/VPN 所在地区一致）", "Lock Time Zone (optional, match your VPN/proxy region)")}</label>
              ${(() => {
                const curTz = (modal.timezone || "").trim();
                const inTzPresets = COMMON_TIMEZONE_PRESETS.some((z) => z.value === curTz);
                const selectedTz = inTzPresets ? curTz : "__custom__";
                return `
                  <select id="m-acc-tz-select" class="input" style="margin-bottom:${selectedTz === "__custom__" ? "6px" : "0"}">
                    ${COMMON_TIMEZONE_PRESETS.map(
                      (z) =>
                        `<option value="${esc(z.value)}" ${selectedTz === z.value ? "selected" : ""}>${esc(pickLocaleField(z.labelZh, z.labelEn))}</option>`
                    ).join("")}
                    <option value="__custom__" ${selectedTz === "__custom__" ? "selected" : ""}>${bi("自定义 IANA 时区…", "Custom IANA Time Zone…")}</option>
                  </select>
                  <input id="m-acc-tz" class="input" style="display:${selectedTz === "__custom__" ? "block" : "none"}" placeholder="${bi("输入 IANA 时区，如 America/Los_Angeles", "Enter IANA time zone, e.g. America/Los_Angeles")}" value="${esc(modal.timezone)}" />
                `;
              })()}
            </div>
            <div class="field">
              <label>导入 Cookie（可选，支持 JSON 数组 / Netscape cookies.txt / HTTP Cookie 请求头）</label>
              <textarea id="m-acc-cookie" class="textarea mono" rows="4" placeholder="粘贴 muse.ai（及可选 meta.com）Cookie，系统自动过滤其他域名…">${esc(modal.cookieText)}</textarea>
              <div class="hint-text">提示：同时包含 .muse.ai 与 .meta.com Cookie 时，可自动识别真实邮箱。</div>
            </div>
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">取消</button>
            <button class="btn primary" id="btn-submit-account">${modal.editingId ? "保存修改" : "创建并打开"}</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "quick_prompts") {
    const prompts = snapshot.quickPrompts || [];
    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="modal-box">
          <div class="modal-head">
            <span>管理常用 Prompt 快捷指令</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            <div class="prompt-manage-list">
              ${
                prompts.length === 0
                  ? `<div class="hint-text">暂无常用指令，可在下方新增。</div>`
                  : prompts
                      .map(
                        (qp) => `
                          <div class="prompt-manage-item">
                            <div style="min-width:0;flex:1">
                              <strong style="font-size:12.5px">${esc(qp.label)}</strong>
                              <div class="hint-text" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(qp.content)}</div>
                            </div>
                            <button class="icon-op" data-edit-prompt="${esc(qp.id)}" title="编辑">${ICO.edit}</button>
                            <button class="icon-op danger" data-delete-prompt="${esc(qp.id)}" title="删除">${ICO.trash}</button>
                          </div>
                        `
                      )
                      .join("")
              }
            </div>
            <div class="divider-h"></div>
            <div class="field">
              <label>${modal.editingId ? "编辑指令名称" : "新增指令名称"}</label>
              <input id="m-qp-label" class="input" placeholder="例如：翻译成英文 / 生成周报" value="${esc(modal.label)}" />
            </div>
            <div class="field">
              <label>指令内容（点击胶囊填入 Muse 输入框，Shift+点击直接发送）</label>
              <textarea id="m-qp-content" class="textarea" rows="3" placeholder="输入完整提示词…">${esc(modal.content)}</textarea>
            </div>
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">关闭</button>
            <button class="btn primary" id="btn-submit-prompt">${modal.editingId ? "保存修改" : "添加指令"}</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "shared_spaces") {
    const bookmarks = loadSharedSpaceBookmarks();
    const accounts = snapshot.accounts;
    const boundForGroup = modal.groupId ? getGroupBoundSpace(modal.groupId) : null;
    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="modal-box" style="width:620px">
          <div class="modal-head">
            <span>${modal.groupId ? bi("群聊共享 Space 白板与跨号接力", "Group Shared Space & Account Handoff") : bi("Shared Spaces 跨号接力与收藏", "Shared Spaces Cross-Account Handoff")}</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            <div class="space-safety-note">
              ${ICO.shield} ${bi("直接通过 Shared Space 链接在目标账号独立容器内打开，无需通过官方 Muse Network 互加好友，避免多号社交图谱关联。", "Opens Shared Space links directly inside any account's isolated container—no Muse Network friend linking required.")}
            </div>
            <div class="field">
              <label>${bi("Muse Space / 页面链接（仅支持 https://muse.ai）", "Muse Space / Page URL (https://muse.ai only)")}</label>
              <input id="m-space-url" class="input" placeholder="https://muse.ai/spaces/..." value="${esc(modal.urlDraft)}" />
            </div>
            <div class="field">
              <label>${bi("空间备注名（可选）", "Space Label (optional)")}</label>
              <div style="display:flex;gap:8px">
                <input id="m-space-title" class="input" style="flex:1" placeholder="${bi("例如：产品发布看板 / 旅行行程 Space", "e.g. Launch Roadmap / Trip Space")}" value="${esc(modal.titleDraft)}" />
                <button class="btn sm" id="btn-save-space-bookmark">${ICO.pin} ${bi("收藏空间", "Bookmark")}</button>
                ${
                  modal.groupId
                    ? `<button class="btn sm primary" id="btn-bind-group-space">${bi("钉到本群", "Pin to Group")}</button>`
                    : ""
                }
                ${
                  modal.groupId && boundForGroup
                    ? `<button class="btn sm danger-btn" id="btn-unbind-group-space">${bi("解绑", "Unpin")}</button>`
                    : ""
                }
              </div>
            </div>
            <div class="field">
              <label>${bi("一键在以下账号的隔离容器内打开上方链接", "Open the URL above in any account container")}</label>
              <div class="space-acc-chips">
                ${
                  accounts.length === 0
                    ? `<span class="hint-text">${bi("暂无账号", "No accounts yet")}</span>`
                    : accounts
                        .map((a) => {
                          const rem = a.quotaPercent != null ? ` · ${a.quotaPercent}%` : "";
                          return `<button type="button" class="chip ${a.id === snapshot!.activeAccountId ? "active" : ""}" data-handoff-draft-acc="${esc(a.id)}">${esc(a.alias)}${rem}</button>`;
                        })
                        .join("")
                }
              </div>
            </div>
            <div class="field">
              <label>${bi(`已收藏的共享空间（${bookmarks.length}）`, `Saved Shared Spaces (${bookmarks.length})`)}</label>
              <div class="space-bookmark-list">
                ${
                  bookmarks.length === 0
                    ? `<div class="hint-text">${bi("暂无收藏。打开任意 Muse Shared Space 后点顶栏「空间接力」即可一键收藏并跨号切换。", "No saved spaces yet. Open any Muse Shared Space and click Space Handoff to bookmark it.")}</div>`
                    : bookmarks
                        .map(
                          (bm) => `
                            <div class="space-bookmark-item">
                              <div class="space-bookmark-head">
                                <strong class="space-bookmark-title">${esc(bm.title)}</strong>
                                <span class="space-bookmark-url">${esc(bm.url.replace(/^https?:\/\//, ""))}</span>
                                <button type="button" class="icon-op" data-del-space-id="${esc(bm.id)}" title="${bi("移除收藏", "Remove")}">${ICO.close}</button>
                              </div>
                              <div class="space-acc-chips">
                                ${accounts
                                  .map(
                                    (a) =>
                                      `<button type="button" class="chip xs" data-open-space-acc="${esc(a.id)}" data-open-space-url="${esc(bm.url)}">↗ ${esc(a.alias)}</button>`
                                  )
                                  .join("")}
                                ${
                                  modal!.kind === "shared_spaces" && modal!.groupId
                                    ? `<button type="button" class="chip xs active" data-pick-group-space-url="${esc(bm.url)}" data-pick-group-space-title="${esc(bm.title)}">${ICO.pin} ${bi("钉到本群", "Pin")}</button>`
                                    : ""
                                }
                              </div>
                            </div>
                          `
                        )
                        .join("")
                }
              </div>
            </div>
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">${bi("关闭", "Close")}</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "group") {
    const allCandidates: Array<{ key: MemberKey; label: string; tag: string }> = [
      ...snapshot.accounts.map((a) => ({
        key: { kind: "muse" as const, id: a.id },
        label: a.alias,
        tag: "Muse",
      })),
      ...snapshot.externalAgents.map((e) => ({
        key: { kind: (e.kind === "openai_api" ? "api" : "cli") as MemberKind, id: e.id },
        label: e.name,
        tag: e.kind === "openai_api" ? "API" : "CLI",
      })),
    ];
    const activeTplId = modal.templateId;
    const activeTpl = activeTplId
      ? GROUP_SCENARIO_TEMPLATES.find((t) => t.id === activeTplId) || null
      : null;

    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="modal-box" style="width:560px">
          <div class="modal-head">
            <span>${modal.editingId ? bi("编辑群聊", "Edit Group") : bi("新建群聊", "Create Group")}</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            ${
              !modal.editingId
                ? `<div class="field">
                     <label>${bi("一键套用场景模板（自动配置指挥官模式、角色分工与共享原则）", "Scenario Templates (auto-sets Commander mode, roles & context)")}</label>
                     <div class="grp-tpl-pills">
                       ${GROUP_SCENARIO_TEMPLATES.map(
                         (tpl) =>
                           `<button class="chip ${modal!.kind === "group" && modal!.templateId === tpl.id ? "active" : ""}" data-modal-tpl="${esc(tpl.id)}">${esc(pickLocaleField(tpl.nameZh, tpl.nameEn))}</button>`
                       ).join("")}
                     </div>
                     ${
                       activeTpl
                         ? `<div class="grp-tpl-preview">${esc(pickLocaleField(activeTpl.descZh, activeTpl.descEn))}</div>`
                         : ""
                     }
                   </div>`
                : ""
            }
            <div class="field">
              <label>${bi("群聊名称", "Group Name")}</label>
              <input id="m-grp-name" class="input" placeholder="${bi("例如：代码评审团 / Muse 讨论群", "e.g. Code Review Squad / Muse Room")}" value="${esc(modal.name)}" />
            </div>
            <div class="field">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
                <label style="margin:0">${bi("选择群成员（按勾选先后排序，#1 成员在指挥官模式下担任总指挥）", "Select Members (ordered by check sequence; #1 acts as Commander)")}</label>
                ${
                  allCandidates.length > 0
                    ? `<div style="display:flex;gap:6px;flex-shrink:0">
                         <button type="button" class="btn xs ghost" id="btn-grp-select-all">${bi("全选", "Select All")}</button>
                         <button type="button" class="btn xs ghost" id="btn-grp-clear-all">${bi("清空", "Clear")}</button>
                       </div>`
                    : ""
                }
              </div>
              <div class="member-check-list">
                ${
                  allCandidates.length === 0
                    ? `<div class="hint-text">${bi("暂无可选账号或外部 Agent，请先添加。", "No accounts or external agents available yet.")}</div>`
                    : allCandidates
                        .map((c) => {
                          const mid = memberId(c.key);
                          const orderIdx = modal!.kind === "group" ? modal!.members.findIndex((m) => memberId(m) === mid) : -1;
                          const checked = orderIdx >= 0;
                          const curRole = modal!.kind === "group" ? (modal!.memberRoles?.[mid] || "") : "";
                          return `
                            <div class="member-check-block ${orderIdx === 0 ? "is-commander" : ""}">
                              <label class="member-check-item ${orderIdx === 0 ? "is-commander" : ""}">
                                <input type="checkbox" data-grp-member="${esc(mid)}" ${checked ? "checked" : ""} />
                                <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.label)}</span>
                                <span class="badge muted">${c.tag}</span>
                                ${
                                  orderIdx === 0
                                    ? `<span class="badge member-order-badge">#1 ${bi("指挥官", "Commander")}</span>`
                                    : checked
                                      ? `<span class="badge muted member-order-badge">#${orderIdx + 1}</span>
                                         <button type="button" class="btn xs ghost member-promote-btn" data-promote-member="${esc(mid)}" title="${bi("设为第 1 位（总指挥官）", "Set as #1 Commander")}">${bi("设为指挥", "Make #1")}</button>`
                                      : ""
                                }
                              </label>
                              ${
                                checked
                                  ? `<div class="member-quick-roles">
                                       ${QUICK_GROUP_ROLES.map((qr) => {
                                         const active = qr.prompt === "" ? curRole.trim() === "" : curRole.trim() === qr.prompt;
                                         return `<button type="button" class="chip xs ${active ? "active" : ""}" data-quick-role="${esc(mid)}" data-role-val="${esc(qr.prompt)}">${esc(pickLocaleField(qr.labelZh, qr.labelEn))}</button>`;
                                       }).join("")}
                                     </div>`
                                  : ""
                              }
                            </div>
                          `;
                        })
                        .join("")
                }
              </div>
            </div>
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">${bi("取消", "Cancel")}</button>
            <button class="btn primary" id="btn-submit-group">${bi("保存群聊", "Save Group")}</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "group_share") {
    const shareModal = modal;
    const shareGroup = snapshot.groupChats.find((x) => x.id === shareModal.groupId);
    const totalEligible = shareGroup
      ? shareGroup.messages.filter((msg) => msg.content.trim() || (msg.attachments && msg.attachments.length > 0)).length
      : 0;
    const allScopeLabel =
      totalEligible > MAX_SHARE_MESSAGES_ALL
        ? bi(`最近 ${MAX_SHARE_MESSAGES_ALL} 条（共 ${totalEligible} 条）`, `Recent ${MAX_SHARE_MESSAGES_ALL} (of ${totalEligible})`)
        : bi(`全部消息（${totalEligible}）`, `All Messages (${totalEligible})`);
    const stats = modal.stats;
    const truncReasons: string[] = [];
    if (stats && stats.omittedEarlierCount > 0) {
      truncReasons.push(
        bi(`已省略更早的 ${stats.omittedEarlierCount} 条`, `${stats.omittedEarlierCount} earlier omitted`)
      );
    }
    if (stats && stats.omittedOverflowCount > 0) {
      truncReasons.push(
        bi(`受 10,000px 高度上限限制省略后续 ${stats.omittedOverflowCount} 条`, `${stats.omittedOverflowCount} omitted by 10,000px height cap`)
      );
    }
    const shareReady = !modal.rendering && Boolean(modal.previewDataUrl);
    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="modal-box" style="width:680px;max-height:88vh">
          <div class="modal-head">
            <span>${ICO.share} ${bi("导出分享长图", "Export Shareable Long Image")}</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:12px">
            <div class="share-opts-bar">
              <div class="seg-group">
                <button class="seg-btn ${modal.scope === "latest_round" ? "active" : ""}" data-share-scope="latest_round">${bi("仅最后一轮", "Latest Round")}</button>
                <button class="seg-btn ${modal.scope === "all" ? "active" : ""}" data-share-scope="all">${allScopeLabel}</button>
              </div>
              <div class="seg-group">
                <button class="seg-btn ${modal.theme === "light" ? "active" : ""}" data-share-theme="light">${bi("浅色卡片", "Light")}</button>
                <button class="seg-btn ${modal.theme === "dark" ? "active" : ""}" data-share-theme="dark">${bi("深色卡片", "Dark")}</button>
              </div>
              <label class="share-redact-toggle">
                <input type="checkbox" id="share-redact-cb" ${modal.redactEmails ? "checked" : ""} />
                <span>${bi("自动隐藏邮箱与密钥", "Redact emails & keys")}</span>
              </label>
            </div>
            ${
              stats
                ? `<div class="share-status-banner ${stats.truncated ? "warn" : ""}">
                     ${
                       stats.truncated
                         ? bi(
                             `实际导出 ${stats.renderedCount} / ${stats.totalEligibleCount} 条消息（${truncReasons.join("，")}），长图内已标注截断说明。`,
                             `Exported ${stats.renderedCount} of ${stats.totalEligibleCount} messages (${truncReasons.join("; ")}). Truncation is noted on the image.`
                           )
                         : bi(
                             `完整包含 ${stats.renderedCount} 条消息（${modal.redactEmails ? "已隐藏邮箱与密钥" : "未脱敏"}）`,
                             `Includes all ${stats.renderedCount} messages (${modal.redactEmails ? "redaction on" : "redaction off"})`
                           )
                     }
                   </div>`
                : ""
            }
            <div class="share-preview-frame">
              ${
                modal.rendering
                  ? `<div class="hint-text" style="padding:40px 0;text-align:center">${bi("正在渲染高清长图…", "Rendering 2x Retina card…")}</div>`
                  : modal.error
                    ? `<div class="msg-err">${esc(modal.error)}</div>`
                    : modal.previewDataUrl
                      ? `<img src="${esc(modal.previewDataUrl)}" alt="Share Preview" class="share-preview-img" />`
                      : ""
              }
            </div>
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">${bi("关闭", "Close")}</button>
            <button class="btn" id="btn-share-copy-img" ${!shareReady ? "disabled" : ""}>${ICO.copy} ${bi("复制图片", "Copy Image")}</button>
            <button class="btn primary" id="btn-share-save-img" ${!shareReady ? "disabled" : ""}>${ICO.download} ${bi("保存 PNG", "Save PNG")}</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "image_preview") {
    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="modal-box" style="width:min(820px, 92vw);max-height:90vh">
          <div class="modal-head">
            <span>${ICO.image} ${esc(modal.name || bi("图片预览", "Image Preview"))}</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body" style="display:flex;justify-content:center;align-items:center;background:var(--panel-subtle)">
            <img src="${esc(modal.src)}" alt="${esc(modal.name)}" class="lightbox-img" />
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">${bi("关闭", "Close")}</button>
            <button class="btn primary" id="btn-lightbox-save">${ICO.download} ${bi("保存图片", "Save PNG")}</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "external_agents") {
    const existingHtml =
      snapshot.externalAgents.length === 0
        ? `<div class="hint-text">尚未添加外部 API 或 CLI Agent。</div>`
        : snapshot.externalAgents
            .map(
              (e) => `
            <div class="field-row" style="padding:7px 10px;border:1px solid var(--border);border-radius:9px;background:var(--panel-subtle)">
              <span class="badge">${e.kind === "openai_api" ? "API" : "CLI"}</span>
              <strong style="flex:1">${esc(e.name)}</strong>
              <span class="hint-text">${esc(e.kind === "openai_api" ? e.model : `${e.command} ${e.args.join(" ")}`)}</span>
              <button class="icon-op danger" data-del-ext="${esc(e.id)}" title="删除">${ICO.trash}</button>
            </div>
          `
            )
            .join("");

    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="modal-box">
          <div class="modal-head">
            <span>外部 API / 本地 CLI Agent 管理</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            <div style="display:flex;flex-direction:column;gap:6px">${existingHtml}</div>
            <div class="divider-h"></div>
            <div class="field-row" style="flex-wrap:wrap">
              <span style="font-size:12px;font-weight:600">快速填充：</span>
              <button class="btn xs" data-ext-preset="openai">OpenAI</button>
              <button class="btn xs" data-ext-preset="deepseek">DeepSeek</button>
              <button class="btn xs" data-ext-preset="ollama">Ollama 本地</button>
              <button class="btn xs" data-ext-preset="claude">Claude CLI</button>
              <button class="btn xs" data-ext-preset="codex">Codex CLI</button>
            </div>
            <div class="field-row">
              <div class="field" style="flex:1">
                <label>类型</label>
                <select id="m-ext-kind" class="select">
                  <option value="openai_api" ${modal.agentKind === "openai_api" ? "selected" : ""}>OpenAI 兼容 API</option>
                  <option value="local_cli" ${modal.agentKind === "local_cli" ? "selected" : ""}>本地 CLI 工具</option>
                </select>
              </div>
              <div class="field" style="flex:1">
                <label>成员名称</label>
                <input id="m-ext-name" class="input" value="${esc(modal.name)}" placeholder="如 DeepSeek / Claude-Code" />
              </div>
            </div>
            ${
              modal.agentKind === "openai_api"
                ? `
              <div class="field">
                <label>API Base URL</label>
                <input id="m-ext-url" class="input" value="${esc(modal.baseUrl)}" placeholder="https://api.openai.com/v1" />
              </div>
              <div class="field-row">
                <div class="field" style="flex:1">
                  <label>Model</label>
                  <input id="m-ext-model" class="input" value="${esc(modal.model)}" placeholder="gpt-4o / deepseek-chat" />
                </div>
                <div class="field" style="flex:1">
                  <label>API Key</label>
                  <input id="m-ext-key" class="input" type="password" value="${esc(modal.apiKey)}" placeholder="sk-..." />
                </div>
              </div>
            `
                : `
              <div class="field-row">
                <div class="field" style="flex:1">
                  <label>CLI 命令</label>
                  <input id="m-ext-cmd" class="input" value="${esc(modal.command)}" placeholder="claude / codex" />
                </div>
                <div class="field" style="flex:1">
                  <label>参数（空格分隔，可用 {prompt}）</label>
                  <input id="m-ext-args" class="input" value="${esc(modal.args)}" placeholder="-p 或 exec {prompt}" />
                </div>
              </div>
              <div class="field">
                <label>工作目录（选填）</label>
                <input id="m-ext-workdir" class="input" value="${esc(modal.workdir)}" placeholder="/path/to/project" />
              </div>
            `
            }
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">关闭</button>
            <button class="btn primary" id="btn-submit-ext">${ICO.plus} 添加成员</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "group_knowledge") {
    const gkModal = modal;
    const g = snapshot.groupChats.find((x) => x.id === gkModal.groupId) || getActiveGroup();
    const tabContent =
      gkModal.tab === "context"
        ? `
          <div class="field">
            <label>共享背景上下文（自动同步给所有群成员）</label>
            <textarea id="m-gk-ctx" class="textarea" rows="8" placeholder="输入项目背景、目标约束或已沉淀的讨论结论…">${esc(gkModal.sharedContext)}</textarea>
          </div>
        `
        : gkModal.tab === "skills"
          ? `
            <div class="field-row" style="flex-wrap:wrap">
              <span style="font-size:12px;font-weight:600">从全局 Skill 库一键引入：</span>
              ${snapshot.skills
                .map((sk) => {
                  const added = gkModal.sharedSkills.some((s) => s.name === sk.name);
                  return `<button class="btn xs" data-gk-import-skill="${esc(sk.id)}" ${added ? "disabled" : ""}>${added ? "✓" : "+"} ${esc(sk.name)}</button>`;
                })
                .join("")}
            </div>
            <div style="display:flex;flex-direction:column;gap:8px">
              ${
                gkModal.sharedSkills.length === 0
                  ? `<div class="hint-text">当前群聊暂未挂载技能，点击上方按钮从 Skill 库引入。</div>`
                  : gkModal.sharedSkills
                      .map(
                        (s, idx) => `
                      <div class="panel-card" style="padding:11px">
                        <div class="panel-card-head">
                          <label class="field-row">
                            <input type="checkbox" class="switch" data-gk-toggle-skill="${idx}" ${s.enabled ? "checked" : ""} />
                            <strong>${esc(s.name)}</strong>
                          </label>
                          <button class="icon-op danger" data-gk-del-skill="${idx}" title="移除">${ICO.trash}</button>
                        </div>
                        <div class="hint-text">${esc(s.content.slice(0, 140))}</div>
                      </div>
                    `
                      )
                      .join("")
              }
            </div>
          `
          : `
            <div style="display:flex;flex-direction:column;gap:8px">
              ${(g?.members || [])
                .map((m) => {
                  const mid = memberId(m);
                  return `
                    <div class="field">
                      <label>${esc(resolveMemberName(m))}</label>
                      <input class="input" data-gk-role="${esc(mid)}" placeholder="例如：资深架构师 / 安全审计官 / 产品经理" value="${esc(gkModal.memberRoles[mid] || "")}" />
                    </div>
                  `;
                })
                .join("")}
            </div>
          `;

    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="modal-box">
          <div class="modal-head">
            <span>群聊知识库、技能与角色</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            <div class="tabs-row">
              <button class="btn sm ${gkModal.tab === "context" ? "primary" : ""}" data-gk-tab="context">共享上下文</button>
              <button class="btn sm ${gkModal.tab === "skills" ? "primary" : ""}" data-gk-tab="skills">群聊技能 (${gkModal.sharedSkills.filter((s) => s.enabled).length})</button>
              <button class="btn sm ${gkModal.tab === "roles" ? "primary" : ""}" data-gk-tab="roles">成员角色</button>
            </div>
            ${tabContent}
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">取消</button>
            <button class="btn primary" id="btn-submit-gk">保存配置</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "skill_editor") {
    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="modal-box">
          <div class="modal-head">
            <span>${modal.editingId ? "编辑 Skill" : "新建自定义 Skill"}</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            <div class="field-row">
              <div class="field" style="flex:1">
                <label>技能名称</label>
                <input id="m-sk-name" class="input" placeholder="如：代码安全审查" value="${esc(modal.name)}" />
              </div>
              <div class="field" style="flex:1">
                <label>Slash 触发词 (/slug)</label>
                <input id="m-sk-slug" class="input" placeholder="如：sec-review" value="${esc(modal.slug)}" />
              </div>
            </div>
            <div class="field-row">
              <div class="field" style="flex:1">
                <label>分类</label>
                <input id="m-sk-cat" class="input" placeholder="工程 / 调研 / 写作" value="${esc(modal.category)}" />
              </div>
              <div class="field" style="flex:1">
                <label>生效范围</label>
                <select id="m-sk-scope" class="select">
                  <option value="global" ${modal.scope === "global" ? "selected" : ""}>全局（Muse 对话 + 群聊）</option>
                  <option value="muse_chat" ${modal.scope === "muse_chat" ? "selected" : ""}>仅 Muse 对话</option>
                  <option value="group_chat" ${modal.scope === "group_chat" ? "selected" : ""}>仅群聊</option>
                </select>
              </div>
            </div>
            <div class="field">
              <label>简短描述</label>
              <input id="m-sk-desc" class="input" value="${esc(modal.description)}" placeholder="一句话说明这个技能做什么" />
            </div>
            <div class="field">
              <label>技能指令正文（支持 {{input}} 占位符）</label>
              <textarea id="m-sk-content" class="textarea" rows="6" placeholder="输入详细的提示词或工作流指令…">${esc(modal.content)}</textarea>
            </div>
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">取消</button>
            <button class="btn primary" id="btn-submit-skill">保存 Skill</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "plugin_install") {
    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="modal-box">
          <div class="modal-head">
            <span>安装自定义 Muse 插件（JSON 清单）</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            <div class="field-row">
              <span class="hint-text" style="flex:1">支持声明 <code>customCss</code>、<code>slashCommands</code>、<code>webhooks</code> 与 <code>bundledSkills</code>。</span>
              <button class="btn xs" id="btn-fill-sample-plugin">填入示例插件</button>
            </div>
            <textarea id="m-pl-json" class="textarea mono" rows="13" placeholder="粘贴插件清单 JSON…">${esc(modal.rawJson)}</textarea>
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">取消</button>
            <button class="btn primary" id="btn-submit-plugin">验证并安装</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "plugin_config") {
    const pcModal = modal;
    const pl = snapshot.plugins.find((p) => p.id === pcModal.pluginId);
    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="modal-box">
          <div class="modal-head">
            <span>配置插件：${esc(pl?.name || pcModal.pluginId)}</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            ${
              pcModal.pluginId === "builtin-auto-approve"
                ? `
              <div class="field">
                <label class="field-row" style="justify-content:space-between;cursor:pointer">
                  <span>
                    <strong>${bi("优先点击「总是允许 / 始终允许」", "Prefer 'Always Allow'")}</strong>
                    <span class="hint-text" style="display:block;font-weight:400">${bi("如弹窗同时出现「允许一次」与「总是允许此站点」，优先点「总是允许」避免反复弹窗", "Click 'Always allow this site' instead of 'Allow once' when available")}</span>
                  </span>
                  <input type="checkbox" class="switch" id="m-pc-prefer-always" ${pcModal.preferAlwaysAllow ? "checked" : ""} />
                </label>
              </div>
              <div class="field">
                <label class="field-row" style="justify-content:space-between;cursor:pointer">
                  <span>
                    <strong>${bi("自动允许全部工具与联网权限", "Auto-allow all tool & connection permissions")}</strong>
                    <span class="hint-text" style="display:block;font-weight:400">${bi("跳过常规关键词过滤（适合直接连接、工具执行等全自动场景；仍保留账号登出/支付/改密底线）", "Skip generic keyword filter for tool/connection prompts (keeps logout/payment/password guard)")}</span>
                  </span>
                  <input type="checkbox" class="switch" id="m-pc-allow-all" ${pcModal.allowAllPermissions ? "checked" : ""} />
                </label>
              </div>
              <div class="field">
                <label>点击冷却时间（毫秒）</label>
                <input id="m-pc-cooldown" class="input" type="number" value="${pcModal.cooldownMs}" />
              </div>
              <div class="field">
                <label>额外拦截高危关键词（逗号分隔，命中则绝不自动点击）</label>
                <input id="m-pc-danger" class="input" value="${esc(pcModal.extraDanger)}" placeholder="例如：drop table, 生产环境, 格式化" />
              </div>
            `
                : pcModal.pluginId === "builtin-quota-keepalive"
                  ? `
              <div class="field">
                <label>后台巡检间隔（分钟，0 为仅手动）</label>
                <input id="m-pc-interval" class="input" type="number" min="0" max="120" value="${pcModal.intervalMins}" />
              </div>
            `
                  : `
              <div class="field">
                <label>注入到 Muse 页面的自定义 CSS</label>
                <textarea id="m-pc-css" class="textarea mono" rows="8">${esc(pcModal.customCss)}</textarea>
              </div>
            `
            }
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">取消</button>
            <button class="btn primary" id="btn-submit-plugin-cfg">保存配置</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "tasks") {
    const warmSet = new Set(snapshot.warmAccountIds || []);
    const warmAccounts = snapshot.accounts.filter((a) => warmSet.has(a.id) || a.id === snapshot?.activeAccountId);
    const coldAccounts = snapshot.accounts.filter((a) => !warmSet.has(a.id) && a.id !== snapshot?.activeAccountId);
    const rows = modal.items
      .map((it) => {
        const paused = /暂停|paused|disabled|inactive/i.test(it.status || "");
        const statusCls = paused ? "pill" : "pill ok";
        const nextRunHtml = it.nextRun ? ` · ${bi("下次", "Next")} ${esc(it.nextRun)}` : "";
        return `
          <div class="panel-card" style="padding:10px 12px;margin-bottom:8px">
            <div class="panel-card-head" style="margin-bottom:0;gap:10px">
              <div style="min-width:0;flex:1">
                <div class="panel-card-title" style="font-size:13px;gap:6px">
                  <span class="badge">${esc(it.accountAlias)}</span>
                  <span style="word-break:break-word">${esc(it.title)}</span>
                </div>
                <div class="panel-card-desc" style="margin-top:4px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                  <span>${esc(it.schedule)}${nextRunHtml}</span>
                  <span class="${statusCls}" style="font-size:10.5px;padding:1px 6px">${esc(it.status || bi("已启用", "Active"))}</span>
                </div>
              </div>
              <button class="btn xs" data-task-open-acc="${esc(it.accountId)}">${t("tasksOpenAccount", languagePref)}</button>
            </div>
          </div>
        `;
      })
      .join("");
    const coldBarHtml =
      coldAccounts.length > 0
        ? `
          <div class="hint-text" style="margin-top:10px;padding:8px 10px;border-radius:8px;background:var(--seg-track);font-size:11.5px">
            <div style="margin-bottom:6px">${bi(`还有 ${coldAccounts.length} 个账号尚未打开，打开后即可纳入扫描：`, `${coldAccounts.length} account(s) not opened yet — open to include in scans:`)}</div>
            <div class="row" style="gap:6px;flex-wrap:wrap">
              ${coldAccounts
                .map((a) => `<button class="btn xs" data-task-open-acc="${esc(a.id)}">${esc(a.alias)}</button>`)
                .join("")}
            </div>
          </div>
        `
        : "";
    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="modal-box" style="max-width:600px">
          <div class="modal-head">
            <span>${ICO.calendar} ${t("tasksTitle", languagePref)}</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body" style="max-height:440px;overflow-y:auto">
            <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:10px;font-size:12px;color:var(--text-muted)">
              <span>${bi(`已扫描 ${warmAccounts.length} / ${snapshot.accounts.length} 个账号`, `Scanned ${warmAccounts.length} / ${snapshot.accounts.length} accounts`)}</span>
              <span>${bi(`检测到 ${modal.items.length} 条定时任务`, `${modal.items.length} task(s) detected`)}</span>
            </div>
            ${
              modal.loading
                ? `<div class="hint-text" style="padding:20px 0;text-align:center">${bi("正在扫描已打开账号的定时任务（网络缓存 / 页面状态 / 面板）…", "Scanning open accounts for scheduled tasks…")}</div>`
                : rows ||
                  `<div class="hint-text" style="padding:18px 8px;text-align:center;line-height:1.6">
                    ${bi("暂未在已打开账号中检测到定时/预定任务。<br>如果该账号里建有定时任务，请在 Muse 侧栏点开一次「即将执行 / Scheduled Tasks」面板后再点「重新扫描」，之后会自动实时缓存同步。", "No scheduled tasks detected yet.<br>If this account has scheduled tasks, open Muse's Upcoming / Scheduled Tasks panel once and click Rescan — tasks will sync and cache automatically thereafter.")}
                  </div>`
            }
            ${coldBarHtml}
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-tasks-rescan" ${modal.loading ? "disabled" : ""}>${ICO.refresh} ${t("tasksRefresh", languagePref)}</button>
            <button class="btn primary" id="btn-cancel-modal">${bi("关闭", "Close")}</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "command_palette") {
    const q = modal.query.trim().toLowerCase();
    const accHits = snapshot.accounts.filter(
      (a) => !q || a.alias.toLowerCase().includes(q) || (a.email || "").toLowerCase().includes(q)
    );
    const actions: Array<{ id: string; label: string; hint: string }> = [
      { id: "mini", label: t("cmdMiniToggle", languagePref), hint: `${modKeyLabel()}M` },
      { id: "tasks", label: t("cmdTasksOpen", languagePref), hint: "" },
      { id: "best", label: t("cmdBestQuota", languagePref), hint: "" },
      { id: "handoff", label: t("cmdHandoff", languagePref), hint: "" },
      { id: "relay", label: t("cmdRelay", languagePref), hint: "" },
      { id: "zoom_in", label: t("cmdZoomIn", languagePref), hint: `${modKeyLabel()}+` },
      { id: "zoom_out", label: t("cmdZoomOut", languagePref), hint: `${modKeyLabel()}-` },
      { id: "zoom_reset", label: t("cmdZoomReset", languagePref), hint: `${modKeyLabel()}0` },
      { id: "theme", label: t("cmdTheme", languagePref), hint: "" },
      { id: "lang", label: t("cmdLang", languagePref), hint: "" },
      ...(privacyPin ? [{ id: "lock", label: t("cmdLock", languagePref), hint: "" }] : []),
    ].filter((a) => !q || a.label.toLowerCase().includes(q) || a.id.includes(q));
    const promptHits = (snapshot.quickPrompts || []).filter(
      (p) => !q || p.label.toLowerCase().includes(q) || p.content.toLowerCase().includes(q)
    );
    const hasAny = accHits.length > 0 || actions.length > 0 || promptHits.length > 0;
    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="modal-box" style="max-width:520px">
          <div class="modal-head">
            <span>${ICO.search} ${t("cmdTitle", languagePref)}</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            <input id="cmd-palette-input" class="input" placeholder="${t("cmdPlaceholder", languagePref)}" value="${esc(modal.query)}" autofocus />
            <div class="cmd-list">
              ${
                !hasAny
                  ? `<div class="hint-text" style="padding:18px 8px;text-align:center">${t("cmdEmpty", languagePref)}</div>`
                  : `
                ${
                  accHits.length > 0
                    ? `<div class="cmd-section-label">${t("cmdSectionAccounts", languagePref)}</div>` +
                      accHits
                        .map(
                          (a, i) => `
                        <button class="cmd-item ${i === 0 ? "active" : ""}" data-cmd-acc="${esc(a.id)}">
                          <span>${esc(a.alias)}</span>
                          <span class="cmd-item-sub">${esc(a.email || a.quotaText || "")}</span>
                        </button>
                      `
                        )
                        .join("")
                    : ""
                }
                ${
                  actions.length > 0
                    ? `<div class="cmd-section-label">${t("cmdSectionActions", languagePref)}</div>` +
                      actions
                        .map(
                          (act) => `
                        <button class="cmd-item" data-cmd-action="${esc(act.id)}">
                          <span>${esc(act.label)}</span>
                          <span class="cmd-item-sub">${esc(act.hint)}</span>
                        </button>
                      `
                        )
                        .join("")
                    : ""
                }
                ${
                  promptHits.length > 0
                    ? `<div class="cmd-section-label">${t("cmdSectionPrompts", languagePref)}</div>` +
                      promptHits
                        .map(
                          (p) => `
                        <button class="cmd-item" data-cmd-prompt="${esc(p.id)}">
                          <span>${esc(p.label)}</span>
                          <span class="cmd-item-sub">${esc(p.content.slice(0, 36))}</span>
                        </button>
                      `
                        )
                        .join("")
                    : ""
                }
              `
              }
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "pin_setup") {
    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="modal-box" style="max-width:380px">
          <div class="modal-head">
            <span>${ICO.lock} ${t("settingsPinTitle", languagePref)}</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            <div class="field">
              <label>${bi("输入 4–8 位数字 PIN 码", "Enter 4–8 digit PIN")}</label>
              <input id="m-pin-1" class="input" type="password" inputmode="numeric" maxlength="8" value="${esc(modal.pin1)}" placeholder="••••" />
            </div>
            <div class="field">
              <label>${bi("再次确认 PIN 码", "Confirm PIN")}</label>
              <input id="m-pin-2" class="input" type="password" inputmode="numeric" maxlength="8" value="${esc(modal.pin2)}" placeholder="••••" />
            </div>
            ${modal.error ? `<div class="notice-bar error" style="margin:0">${esc(modal.error)}</div>` : ""}
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">${bi("取消", "Cancel")}</button>
            <button class="btn primary" id="btn-submit-pin">${bi("保存 PIN", "Save PIN")}</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "local_bridge_approval") {
    const lm = modal;
    const isDangerTool = lm.call.tool === "shell_run" || lm.call.tool === "fs_write_file";
    const argsPretty = JSON.stringify(lm.call.args, null, 2);
    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="${modalBoxCls}" style="max-width:600px;width:92vw">
          <div class="modal-head">
            <span>${ICO.shield} ${bi("本机电脑桥接 · 操作审批", "Local Computer Bridge · Approval Required")}</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:12px">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <span class="badge ${isDangerTool ? "danger" : ""}">${esc(lm.call.tool)}</span>
              <span class="badge muted">${esc(lm.accountAlias)}</span>
              <span class="hint-text">${
                isDangerTool
                  ? bi("涉及本机写入或命令执行，请仔细核对下方参数后再批准", "Modifies local files or runs a shell command — inspect carefully")
                  : bi("请求读取已授权白名单目录内的本地信息", "Requests read access within whitelisted folders")
              }</span>
            </div>
            <pre class="mono" style="margin:0;padding:10px 12px;border-radius:8px;background:var(--panel-subtle);border:1px solid var(--border);max-height:260px;overflow:auto;font-size:12px;white-space:pre-wrap;word-break:break-all">${esc(argsPretty)}</pre>
            <div class="field-row" style="gap:8px;justify-content:flex-end">
              <button class="btn sm" id="btn-lb-deny" type="button" ${lm.executing ? "disabled" : ""}>${bi("拒绝并告知 Muse", "Deny")}</button>
              <button class="btn sm ${isDangerTool ? "danger" : "primary"}" id="btn-lb-approve" type="button" ${lm.executing ? "disabled" : ""}>${lm.executing ? bi("执行并回传中…", "Running…") : bi("批准执行并回传结果", "Approve & Send Result")}</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "quick_send") {
    const qsModal = modal;
    const signedIn = snapshot.accounts.filter((a) => a.authState !== "logged_out");
    const accOpts = [
      `<option value="auto" ${qsModal.accountId === "auto" ? "selected" : ""}>⚡ ${bi("自动选择剩余额度最充裕的账号", "Auto-pick highest remaining quota")}</option>`,
      ...signedIn.map((a) => {
        const rem = getAccountRemainingPercent(a);
        return `<option value="${esc(a.id)}" ${qsModal.accountId === a.id ? "selected" : ""}>${esc(a.alias)}${rem !== null ? ` (${rem}%)` : ""}</option>`;
      }),
    ].join("");
    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="${modalBoxCls}" style="max-width:560px;width:92vw">
          <div class="modal-head">
            <span>${ICO.send} ${bi("桌面快发与截屏直投", "Quick Send & Screen Capture")}</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:12px">
            <div class="field">
              <label style="margin-bottom:5px">${bi("投递目标账号", "Target Account")}</label>
              <select id="qs-account-select" class="select">${accOpts}</select>
            </div>
            <div class="field">
              <label style="margin-bottom:5px">${bi("快速提问 / 指令内容（支持 Ctrl/⌘+V 直接粘贴截图）", "Prompt (supports Ctrl/⌘+V clipboard image paste)")}</label>
              <textarea id="qs-prompt-input" class="textarea" rows="4" placeholder="${esc(bi("输入问题或指令，按 ⌘/Ctrl+Enter 立即发往 Muse…", "Type prompt, press ⌘/Ctrl+Enter to send…"))}">${esc(modal.prompt)}</textarea>
            </div>
            ${
              modal.capturedImageDataUrl
                ? `<div style="display:flex;align-items:center;gap:10px;padding:8px;border:1px solid var(--border);border-radius:8px;background:var(--panel-subtle)">
                    <img src="${esc(modal.capturedImageDataUrl)}" alt="" style="width:76px;height:52px;object-fit:cover;border-radius:6px;border:1px solid var(--border)" />
                    <div class="hint-text" style="flex:1">${bi("已捕获截屏，发送时将同步写入剪贴板并切到目标账号方便直接粘贴。", "Screenshot ready — will copy to clipboard & open target account on send.")}</div>
                    <button class="btn xs ghost" id="btn-qs-clear-img" type="button">${bi("移除", "Remove")}</button>
                  </div>`
                : ""
            }
            <div class="field-row" style="gap:8px;align-items:center">
              <button class="btn sm" id="btn-qs-capture" type="button" ${modal.capturing ? "disabled" : ""}>${modal.capturing ? bi("框选截屏中…", "Capturing…") : bi("系统框选截屏", "Capture Region")}</button>
              <span class="spacer"></span>
              <button class="btn sm primary" id="btn-qs-send" type="button" ${modal.sending ? "disabled" : ""}>${modal.sending ? bi("投递中…", "Sending…") : bi("立即投递到 Muse →", "Send to Muse →")}</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "pipeline") {
    const cooldowns = loadVideoCooldowns();
    const previewPrompts = parseBatchPrompts(pipelineState.rawPrompts, pipelineState.splitMode, pipelineState.repeatCount);
    const totalTasks = pipelineState.tasks.length;
    const doneTasks = pipelineState.tasks.filter((t) => t.status === "done").length;
    const runningTasks = pipelineState.tasks.filter((t) => t.status === "running" || t.status === "dispatching").length;
    const failedTasks = pipelineState.tasks.filter((t) => t.status === "failed").length;
    const canceledTasks = pipelineState.tasks.filter((t) => t.status === "canceled").length;
    const retryableTasks = failedTasks + canceledTasks;
    const clearableTasks = doneTasks + failedTasks + canceledTasks;
    const eligibleAccs = snapshot.accounts.filter((a) => a.authState !== "logged_out");

    const accChipsHtml = eligibleAccs
      .map((a) => {
        const selected = pipelineState.selectedAccountIds === null || pipelineState.selectedAccountIds.has(a.id);
        const rem = getAccountRemainingPercent(a);
        const inCd = isVideoCooldownActive(a.id, cooldowns);
        return `
          <label class="pipe-acc-chip ${selected ? "selected" : ""} ${inCd ? "cooldown" : ""}">
            <input type="checkbox" data-pipe-acc="${esc(a.id)}" ${selected ? "checked" : ""} />
            <span>${esc(a.alias)}</span>
            ${rem !== null ? `<small>${rem}%</small>` : ""}
            ${inCd ? `<small class="warn">${bi("冷却", "CD")}</small>` : ""}
          </label>
        `;
      })
      .join("");

    const tasksHtml = renderPipelineTaskListHtml();
    const galleryItems = collectPipelineGalleryItems(pipelineState.tasks);
    const lightboxItem = pipelineState.lightboxKey
      ? galleryItems.find((it) => it.key === pipelineState.lightboxKey) || null
      : null;

    const galleryHtml =
      galleryItems.length === 0
        ? `<div class="hint-text" style="padding:26px 16px;text-align:center">
            ${bi("暂无已抓取的成品视频或图片。任务完成后会自动采集到此处，也可以点击上方「刷新成品」立即扫描各账号容器。", "No captured videos or images yet. Outputs appear here automatically when tasks finish, or click Refresh Outputs to scan accounts.")}
          </div>`
        : `<div class="pipe-gallery-grid">${galleryItems
            .map((item) => {
              const thumbSrc = item.kind === "video" ? (item.poster || "") : item.url;
              return `
                <div class="pipe-gallery-card">
                  <button class="pipe-gallery-thumb" type="button" data-pipe-preview-key="${esc(item.key)}" title="${esc(bi("点击放大预览", "Click to preview"))}">
                    ${
                      thumbSrc
                        ? `<img src="${esc(thumbSrc)}" alt="" loading="lazy" />`
                        : `<div class="pipe-gallery-empty-vid">▶ ${bi("视频成品", "Video Output")}</div>`
                    }
                    <span class="pipe-gallery-badge ${item.kind === "video" ? "is-video" : ""}">${item.kind === "video" ? "VIDEO" : "IMG"}</span>
                  </button>
                  <div class="pipe-gallery-meta">
                    <div class="pipe-gallery-head">
                      <span class="mono" style="opacity:.7">#${item.taskIndex}</span>
                      <span class="badge muted">${esc(item.accountAlias)}</span>
                    </div>
                    <div class="pipe-gallery-prompt" title="${esc(item.prompt)}">${esc(item.prompt.slice(0, 56))}${item.prompt.length > 56 ? "…" : ""}</div>
                    <div class="pipe-gallery-ops">
                      <button class="btn xs primary" type="button" data-pipe-dl-key="${esc(item.key)}">${bi("下载", "Save")}</button>
                      ${item.accountId ? `<button class="btn xs" type="button" data-pipe-open-account="${esc(item.accountId)}">${bi("去账号", "Open")}</button>` : ""}
                    </div>
                  </div>
                </div>
              `;
            })
            .join("")}</div>`;

    const lightboxHtml = lightboxItem
      ? `<div class="pipe-lightbox" id="pipe-lightbox">
          <div class="pipe-lightbox-card">
            <div class="pipe-lightbox-head">
              <span>#${lightboxItem.taskIndex} · ${esc(lightboxItem.accountAlias)} · ${lightboxItem.kind === "video" ? "VIDEO" : "IMAGE"}</span>
              <button class="icon-op" id="btn-pipe-lightbox-close">${ICO.close}</button>
            </div>
            <div class="pipe-lightbox-media">
              ${
                lightboxItem.kind === "video" && lightboxItem.url
                  ? `<video src="${esc(lightboxItem.url)}" ${lightboxItem.poster ? `poster="${esc(lightboxItem.poster)}"` : ""} controls playsinline></video>`
                  : lightboxItem.poster || lightboxItem.url
                  ? `<img src="${esc(lightboxItem.poster || lightboxItem.url)}" alt="" />`
                  : `<div class="hint-text" style="padding:36px">${bi("受保护视频流，请点击下方按钮前往对应账号观看与下载", "Protected video stream — click Open Account below to view or download")}</div>`
              }
            </div>
            <div class="pipe-lightbox-foot">
              <div class="hint-text" style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(lightboxItem.prompt)}">${esc(lightboxItem.prompt)}</div>
              <button class="btn sm primary" type="button" data-pipe-dl-key="${esc(lightboxItem.key)}">${bi("下载素材", "Download")}</button>
              ${lightboxItem.accountId ? `<button class="btn sm" type="button" data-pipe-open-account="${esc(lightboxItem.accountId)}">${bi("前往该账号 →", "Open Account →")}</button>` : ""}
            </div>
          </div>
        </div>`
      : "";

    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="${modalBoxCls}" style="max-width:820px;width:93vw;position:relative">
          <div class="modal-head">
            <span>${ICO.pipeline} ${bi("多号生产线 · 批量视频/内容队列派发", "Batch Production Pipeline · Multi-Account Queue")}</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body" style="max-height:78vh;overflow-y:auto;display:flex;flex-direction:column;gap:12px">
            <div class="hint-text">
              ${bi("100% 走真实原生隔离容器 + 单号独立代理与时区，自动错峰轮询派发给有额度的空闲账号；撞视频限额时触发自适应阶梯熔断（1h → 6h → 24h）并自动换号接力，不影响普通对话。", "Dispatches via real OS-isolated containers + per-account proxies/timezones with staggered timing; hits adaptive stepped circuit-breaker (1h → 6h → 24h) on video limits and reroutes without affecting chat.")}
            </div>
            <div class="field">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap">
                <label style="margin:0">${bi("批量 Prompt / 视频分镜脚本", "Batch Prompts / Video Scripts")} <span class="hint-text" id="pipe-parsed-count">(${bi(`已解析 ${previewPrompts.length} 条`, `${previewPrompts.length} parsed`)})</span></label>
                <div style="display:flex;gap:6px;align-items:center">
                  <select id="pipe-split-mode" class="select" style="height:28px;font-size:12px">
                    <option value="lines" ${pipelineState.splitMode === "lines" ? "selected" : ""}>${bi("按行拆分（每行 1 条）", "One per line")}</option>
                    <option value="paragraphs" ${pipelineState.splitMode === "paragraphs" ? "selected" : ""}>${bi("按空行分段（支持多行脚本）", "Split by blank line")}</option>
                    <option value="repeat" ${pipelineState.splitMode === "repeat" ? "selected" : ""}>${bi("单条批量抽卡 ×N 份", "Repeat single prompt ×N")}</option>
                  </select>
                  ${
                    pipelineState.splitMode === "repeat"
                      ? `<input id="pipe-repeat-count" type="number" min="1" max="200" class="input mono" style="width:68px;height:28px;font-size:12px" value="${pipelineState.repeatCount}" />`
                      : ""
                  }
                </div>
              </div>
              <textarea id="pipe-prompts-input" class="textarea" rows="4" placeholder="${esc(bi("每行一条 Prompt，例如：\n生成一个 30 秒赛博朋克雨夜霓虹街景视频\n生成一个 30 秒海边日落航拍视频", "One prompt per line..."))}">${esc(pipelineState.rawPrompts)}</textarea>
            </div>

            <div class="field">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
                <label style="margin:0">${bi(`参与生产的账号池（已登录 ${eligibleAccs.length} 个）`, `Account Pool (${eligibleAccs.length} signed-in)`)}</label>
                <div style="display:flex;gap:6px">
                  <button class="btn xs ghost" id="btn-pipe-acc-all">${bi("全选", "All")}</button>
                  <button class="btn xs ghost" id="btn-pipe-acc-none">${bi("清空", "None")}</button>
                </div>
              </div>
              <div class="pipe-acc-grid">${accChipsHtml || `<span class="hint-text">${bi("暂无已登录账号", "No signed-in accounts")}</span>`}</div>
            </div>

            <div class="field-row" style="gap:10px;flex-wrap:wrap;align-items:center">
              <label style="display:flex;align-items:center;gap:6px;font-size:12px;margin:0;white-space:nowrap">
                <span style="white-space:nowrap">${bi("派发策略", "Strategy")}</span>
                <select id="pipe-strategy" class="select" style="height:28px;font-size:12px">
                  <option value="best_quota" ${pipelineState.strategy === "best_quota" ? "selected" : ""}>${bi("最优额度优先", "Best Quota First")}</option>
                  <option value="round_robin" ${pipelineState.strategy === "round_robin" ? "selected" : ""}>${bi("轮询均摊", "Round Robin")}</option>
                </select>
              </label>
              <label style="display:flex;align-items:center;gap:6px;font-size:12px;margin:0;white-space:nowrap">
                <span style="white-space:nowrap">${bi("最大并发", "Concurrency")}</span>
                <select id="pipe-concurrency" class="select" style="height:28px;font-size:12px">
                  ${[1, 2, 3, 4].map((n) => `<option value="${n}" ${pipelineState.maxConcurrency === n ? "selected" : ""}>${n} ${bi("个号同时跑", "parallel")}</option>`).join("")}
                </select>
              </label>
              <label style="display:flex;align-items:center;gap:6px;font-size:12px;margin:0;white-space:nowrap">
                <span style="white-space:nowrap">${bi("错峰间隔", "Stagger")}</span>
                <select id="pipe-stagger" class="select" style="height:28px;font-size:12px">
                  <option value="balanced" ${pipelineState.staggerPreset === "balanced" ? "selected" : ""}>${bi("3-8s 均衡（推荐）", "3-8s Balanced")}</option>
                  <option value="safe" ${pipelineState.staggerPreset === "safe" ? "selected" : ""}>${bi("6-15s 稳妥防风控", "6-15s Safe")}</option>
                  <option value="fast" ${pipelineState.staggerPreset === "fast" ? "selected" : ""}>${bi("1-3s 快速", "1-3s Fast")}</option>
                </select>
              </label>
              <label style="display:flex;align-items:center;gap:5px;font-size:12px;margin:0;cursor:pointer;white-space:nowrap">
                <input type="checkbox" id="pipe-skip-cd" ${pipelineState.skipVideoCooldown ? "checked" : ""} />
                <span>${bi("跳过视频冷却号", "Skip video-CD")}</span>
              </label>
              <label style="display:flex;align-items:center;gap:5px;font-size:12px;margin:0;cursor:pointer;white-space:nowrap">
                <input type="checkbox" id="pipe-auto-requeue" ${pipelineState.autoRequeueOnLimit ? "checked" : ""} />
                <span>${bi("撞限额自动换号", "Auto-requeue on limit")}</span>
              </label>
            </div>

            <div class="field-row" style="gap:8px;flex-wrap:wrap;align-items:center">
              <button class="btn primary sm" id="btn-pipe-start">${ICO.zap} ${bi("加入队列并生产", "Enqueue & Start")}</button>
              ${
                pipelineState.running
                  ? `<button class="btn sm" id="btn-pipe-pause">${pipelineState.paused ? bi("继续派发", "Resume") : bi("暂停派发", "Pause")}</button>
                     <button class="btn sm danger" id="btn-pipe-stop">${bi("停止队列", "Stop")}</button>`
                  : ""
              }
              ${retryableTasks > 0 ? `<button class="btn sm" id="btn-pipe-retry-failed">${bi(`重试失败/取消 (${retryableTasks})`, `Retry (${retryableTasks})`)}</button>` : ""}
              ${clearableTasks > 0 ? `<button class="btn sm ghost" id="btn-pipe-clear-done">${bi("清空已结束", "Clear Finished")}</button>` : ""}
              <span class="spacer"></span>
              <span class="hint-text mono" id="pipe-summary-text">${bi(`完成 ${doneTasks}/${totalTasks} · 进行中 ${runningTasks}`, `${doneTasks}/${totalTasks} done · ${runningTasks} active`)}</span>
            </div>

            <div class="pipe-tabs-bar">
              <div class="pipe-tabs">
                <button class="pipe-tab ${pipelineState.activeTab === "tasks" ? "active" : ""}" id="btn-pipe-tab-tasks" type="button">${bi(`任务队列 (${totalTasks})`, `Tasks (${totalTasks})`)}</button>
                <button class="pipe-tab ${pipelineState.activeTab === "gallery" ? "active" : ""}" id="btn-pipe-tab-gallery" type="button">${bi(`成品画廊 (${galleryItems.length})`, `Media Gallery (${galleryItems.length})`)}</button>
              </div>
              <div style="display:flex;gap:6px;align-items:center">
                <button class="btn xs" id="btn-pipe-refresh-gallery" type="button" ${pipelineState.capturingGallery ? "disabled" : ""}>${pipelineState.capturingGallery ? bi("抓取中…", "Scanning…") : bi("刷新成品", "Refresh Outputs")}</button>
                ${
                  galleryItems.length > 0
                    ? `<button class="btn xs primary" id="btn-pipe-download-all" type="button">${bi(`批量下载 (${galleryItems.length})`, `Download All (${galleryItems.length})`)}</button>`
                    : ""
                }
              </div>
            </div>

            ${
              pipelineState.activeTab === "gallery"
                ? `<div class="pipe-task-list" id="pipe-gallery-wrap">${galleryHtml}</div>`
                : `<div class="pipe-task-list" id="pipe-task-list">${tasksHtml}</div>`
            }
          </div>
          ${lightboxHtml}
        </div>
      </div>
    `;
  }

  if (modal.kind === "whats_new") {
    const rel = getWhatsNewForVersion(modal.version) || getLatestWhatsNew();
    const total = Math.max(1, rel.items.length);
    const idx = Math.max(0, Math.min(total - 1, modal.stepIndex ?? 0));
    const item = rel.items[idx];
    const dotsHtml = rel.items
      .map((_it, i) => `<span class="wn-dot ${i === idx ? "active" : ""}"></span>`)
      .join("");
    return `
      <div class="wn-spotlight-layer" id="wn-spotlight-layer">
        <div class="wn-spotlight-ring" id="wn-spotlight-ring"></div>
        <div class="wn-popover" id="wn-popover" role="dialog" aria-label="${esc(pickLocaleField(item.titleZh, item.titleEn))}">
          <div class="wn-popover-head">
            <span class="badge ok">${esc(pickLocaleField(item.badgeZh, item.badgeEn))}</span>
            <span class="wn-step-label">${idx + 1} / ${total}</span>
            <span class="spacer"></span>
            <button class="icon-op" id="btn-whats-new-skip" title="${bi("跳过指引", "Skip tour")}">${ICO.close}</button>
          </div>
          <div class="wn-popover-title">${esc(pickLocaleField(item.titleZh, item.titleEn))}</div>
          <div class="wn-popover-desc">${esc(pickLocaleField(item.descZh, item.descEn))}</div>
          <div class="wn-popover-foot">
            <div class="wn-step-dots">${dotsHtml}</div>
            <div class="wn-popover-btns">
              ${
                item.action
                  ? `<button class="btn xs" data-whats-new-action="${esc(item.action)}">${esc(pickLocaleField(item.actionLabelZh || "打开看看", item.actionLabelEn || "Try it"))}</button>`
                  : ""
              }
              ${idx > 0 ? `<button class="btn xs" id="btn-whats-new-prev">${bi("上一步", "Back")}</button>` : ""}
              ${
                idx < total - 1
                  ? `<button class="btn xs primary" id="btn-whats-new-next">${bi("下一步 →", "Next →")}</button>`
                  : `<button class="btn xs primary" id="btn-whats-new-done">${bi("完成", "Done")}</button>`
              }
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "muse_code_provider") {
    const m = modal;
    const presetButtons = MUSE_CODE_PRESETS.map(
      (p) => `
        <button class="btn xs ${m.preset === p.preset ? "primary" : ""}" data-mc-m-preset="${esc(p.preset)}">
          ${esc(bi(p.labelZh, p.labelEn))}
        </button>
      `
    ).join("");
    const modelChips = m.availableModels.slice(0, 18).map(
      (mid) => `
        <button class="btn xs ${m.model === mid ? "primary" : ""}" data-mc-pick-model="${esc(mid)}" style="font-family:var(--mono);font-size:11px">
          ${esc(mid)}
        </button>
      `
    ).join("");
    return `
      <div class="${modalBackdropCls}" id="modal-backdrop">
        <div class="${modalBoxCls}" style="max-width:580px">
          <div class="modal-head">
            <span>${modal.editingId ? bi("编辑 Muse Code 供应商", "Edit Muse Code Provider") : bi("新增 Muse Code 供应商", "Add Muse Code Provider")}</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            <div class="field">
              <label>${bi("预设模板", "Preset Template")}</label>
              <div class="row" style="gap:6px;flex-wrap:wrap">${presetButtons}</div>
              ${(() => {
                const curPreset = MUSE_CODE_PRESETS.find((x) => x.preset === m.preset);
                return curPreset
                  ? `<div class="hint-text" style="margin-top:6px;line-height:1.45">${esc(bi(curPreset.hintZh, curPreset.hintEn))}</div>`
                  : "";
              })()}
            </div>
            <div class="field">
              <label>${bi("供应商名称", "Provider Name")}</label>
              <input id="m-mc-name" class="input" value="${esc(modal.name)}" placeholder="OpenRouter / Gemini / Magpie" />
            </div>
            <div class="field">
              <label>Base URL</label>
              <input id="m-mc-url" class="input" value="${esc(modal.baseUrl)}" placeholder="https://openrouter.ai/api/v1" />
            </div>
            <div class="field">
              <label>${bi("鉴权模式", "Auth Mode")}</label>
              <select id="m-mc-auth" class="input">
                <option value="bearer" ${modal.authMode === "bearer" ? "selected" : ""}>${bi("Bearer API Key（云端 API / 中转站）", "Bearer API Key (Cloud API / Relay)")}</option>
                <option value="none" ${modal.authMode === "none" ? "selected" : ""}>${bi("无鉴权 none（本地 Magpie / Ollama / 本地网关）", "No Auth - none (Local Magpie / Ollama)")}</option>
              </select>
            </div>
            ${
              modal.authMode === "bearer"
                ? `
              <div class="field">
                <label>API Key <span class="hint-text" style="font-weight:400">(${bi("留空则写入 auth: bearer，读取终端环境变量 META_API_KEY", "Leave empty to write auth: bearer and use META_API_KEY env")})</span></label>
                <input id="m-mc-key" class="input" type="password" value="${esc(modal.apiKey)}" placeholder="sk-..." />
              </div>
            `
                : ""
            }
            <div class="field">
              <div class="row" style="justify-content:space-between;align-items:center">
                <label style="margin:0">${bi("默认模型（可选）", "Default Model (Optional)")}</label>
                <button class="btn xs" id="btn-mc-modal-test" ${modal.testing ? "disabled" : ""}>
                  ${ICO.zap} ${modal.testing ? bi("测速中…", "Testing…") : bi("测速并拉取模型列表", "Test & Fetch Models")}
                </button>
              </div>
              <input id="m-mc-model" class="input" value="${esc(modal.model)}" placeholder="google/gemini-2.5-pro / gpt-4.1 / deepseek-chat" />
              ${
                modal.testResult
                  ? `<div class="notice-bar ${modal.testResult.ok ? "" : "error"}" style="margin:6px 0 0">${esc(modal.testResult.message)}</div>`
                  : ""
              }
              ${
                modelChips
                  ? `<div class="row" style="gap:5px;flex-wrap:wrap;margin-top:8px;max-height:110px;overflow:auto">${modelChips}</div>`
                  : ""
              }
            </div>
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">${bi("取消", "Cancel")}</button>
            <button class="btn primary" id="btn-submit-mc-provider">${bi("保存供应商", "Save Provider")}</button>
          </div>
        </div>
      </div>
    `;
  }

  return "";
}

function renderLockScreen(): string {
  if (!appLocked || !privacyPin) return "";
  return `
    <div class="lock-overlay">
      <div class="lock-card">
        <div class="lock-icon">${ICO.lock}</div>
        <h2 style="font-size:17px;font-weight:750;margin:0">${t("lockHeading", languagePref)}</h2>
        <p class="hint-text" style="margin:0">${t("lockSub", languagePref)}</p>
        <input id="lock-pin-input" class="input" type="password" inputmode="numeric" maxlength="8" placeholder="${t("lockPlaceholder", languagePref)}" style="text-align:center;letter-spacing:0.25em;font-size:16px" autofocus />
        ${lockError ? `<div class="notice-bar error" style="width:100%;margin:0">${esc(lockError)}</div>` : ""}
        <button class="btn primary" id="btn-unlock-pin" style="width:100%;justify-content:center">${t("lockUnlock", languagePref)}</button>
      </div>
    </div>
  `;
}

// The native side positions the Muse webview with layout constants, but
// WebView2 scales this UI for the Windows text-size setting, so the rendered
// sidebar/topbar can be wider/taller than the constants and the webview
// covers a strip of the UI. Report what actually rendered (CSS pixels plus
// the CSS viewport, which lets the native side convert back to window
// coordinates). Anything the current view can't measure stays null and the
// native side keeps its last good value.
let lastReportedStageLayout = "";
let stageLayoutTimer: number | null = null;
function scheduleStageLayoutReport(): void {
  if (stageLayoutTimer !== null) window.clearTimeout(stageLayoutTimer);
  stageLayoutTimer = window.setTimeout(() => {
    stageLayoutTimer = null;
    reportStageLayout();
  }, 260);
}
function reportStageLayout(opts?: { sidebarWidth?: number | null }): void {
  const sidebar = document.querySelector(".sidebar:not(.collapsed)");
  const topbar = document.querySelector(".topbar");
  const subbar = document.querySelector(".subbar");
  const promptBar = document.querySelector(".prompt-bar");
  const rect = (el: Element | null) => (el ? el.getBoundingClientRect() : null);
  const sidebarRect = rect(sidebar);
  const topbarRect = rect(topbar);
  const isAccountsView = !miniMode && snapshot?.activeSection === "accounts" && (snapshot?.accounts?.length ?? 0) > 0;
  const stageAnchorRect = isAccountsView ? rect(promptBar || subbar || topbar) : null;
  const explicitW = opts && typeof opts.sidebarWidth === "number" ? opts.sidebarWidth : null;
  const resolvedSidebarW =
    explicitW !== null
      ? explicitW
      : sidebarRect && sidebarRect.width > 40
        ? sidebarRect.width
        : null;
  const layout = {
    sidebarWidth: resolvedSidebarW,
    stageTop: stageAnchorRect && stageAnchorRect.bottom > 30 ? stageAnchorRect.bottom : null,
    topBarHeight: topbarRect && topbarRect.height > 10 ? topbarRect.height : null,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    railHoverExpanded: Boolean(sidebarRailMode && !sidebarCollapsed && railHoverExpanded),
  };
  if (!layout.viewportWidth || !layout.viewportHeight) return;
  const key = JSON.stringify(layout);
  if (key === lastReportedStageLayout) return;
  lastReportedStageLayout = key;
  void api.reportStageLayout(layout).catch(() => {
    lastReportedStageLayout = "";
  });
}

function render(): void {
  applyTheme();
  applyDynamicAvatarAccent();
  const root = document.getElementById("app");
  if (!root || !snapshot) return;

  const curNotice = snapshot.notice || null;
  if (curNotice !== lastSeenSnapshotNotice) {
    lastSeenSnapshotNotice = curNotice;
    if (snapshotNoticeTimer !== null) {
      window.clearTimeout(snapshotNoticeTimer);
      snapshotNoticeTimer = null;
    }
    if (curNotice) {
      if (dismissedSnapshotNotice === curNotice) {
        dismissedSnapshotNotice = null;
      }
      snapshotNoticeTimer = window.setTimeout(() => {
        snapshotNoticeTimer = null;
        if (snapshot?.notice === curNotice) {
          dismissedSnapshotNotice = curNotice;
          render();
        }
      }, 5000);
    } else {
      dismissedSnapshotNotice = null;
    }
  }

  if (appLocked && privacyPin) {
    const existingPin = document.getElementById("lock-pin-input") as HTMLInputElement | null;
    const savedPinVal = existingPin?.value || "";
    const wasFocused = document.activeElement === existingPin;
    lastRenderedShellHtml = "";
    void api.setModalOpen(true);
    root.innerHTML = renderLockScreen();
    const inp = document.getElementById("lock-pin-input") as HTMLInputElement | null;
    if (inp && savedPinVal) inp.value = savedPinVal;
    const tryUnlock = () => {
      if ((inp?.value || "").trim() === privacyPin) {
        appLocked = false;
        lockError = "";
        void api.setModalOpen(Boolean(modal));
        render();
      } else {
        lockError = t("lockWrong", languagePref);
        if (inp) inp.value = "";
        render();
      }
    };
    document.getElementById("btn-unlock-pin")?.addEventListener("click", tryUnlock);
    inp?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") tryUnlock();
    });
    if (wasFocused || !existingPin) inp?.focus();
    return;
  }

  const prevSidebarScroll = document.querySelector(".sidebar-body")?.scrollTop ?? 0;
  const prevStageScroll = document.querySelector(".stage-body")?.scrollTop ?? 0;
  const prevModalScroll = document.querySelector(".modal-body")?.scrollTop ?? 0;
  const prevMemberCheckScroll = document.querySelector(".member-check-list")?.scrollTop ?? 0;

  let stageHtml = "";
  if (miniMode) stageHtml = `<main class="stage"></main>`;
  else if (snapshot.activeSection === "accounts") stageHtml = renderAccountsStage();
  else if (snapshot.activeSection === "groups") stageHtml = renderGroupStage();
  else if (snapshot.activeSection === "skills_plugins") stageHtml = renderSkillsPluginsStage();
  else if (snapshot.activeSection === "muse_code") stageHtml = renderMuseCodeStage();
  else if (snapshot.activeSection === "usage") stageHtml = renderUsageStage();
  else if (snapshot.activeSection === "sync") stageHtml = renderSyncStage();
  else stageHtml = renderSettingsStage();

  const showFloatingNotice =
    sectionHasSidebar(snapshot.activeSection) && (sidebarCollapsed || miniMode || isSlimRailCollapsed());
  const floatingNoticeHtml = showFloatingNotice
    ? (() => {
        const inner = renderSubViewNotice();
        return inner ? `<div class="floating-topbar-notice">${inner}</div>` : "";
      })()
    : "";

  const nextHtml = `
    <div class="app-frame">
      ${renderTopBar()}
      ${floatingNoticeHtml}
      <div class="workspace">
        ${miniMode ? "" : renderSidebar()}
        ${stageHtml}
      </div>
    </div>
    ${renderModal()}
  `;
  const resolvedLang = resolveLang(languagePref);
  document.documentElement.lang = resolvedLang;
  setTaiwanLiveConversion(resolvedLang === "zh-TW");
  syncNativeLanguage(resolvedLang);
  if (nextHtml === lastRenderedShellHtml && resolvedLang === lastRenderedShellLang) {
    return;
  }

  // Fast-path: surgical #chat-feed-only update during group chat streaming so #group-input
  // NEVER loses focus or cancels Chinese IME composition.
  const FEED_START_MARK = "<!--MUSE_CHAT_FEED_START-->";
  const FEED_END_MARK = "<!--MUSE_CHAT_FEED_END-->";
  const feedStartIdx = nextHtml.indexOf(FEED_START_MARK);
  const feedEndIdx = feedStartIdx >= 0 ? nextHtml.indexOf(FEED_END_MARK, feedStartIdx) : -1;
  const hasFeedMarkers = feedStartIdx >= 0 && feedEndIdx > feedStartIdx && !modal;
  const nextFeedHtml = hasFeedMarkers
    ? nextHtml.slice(feedStartIdx + FEED_START_MARK.length, feedEndIdx)
    : "";
  const nextShellNoFeed = hasFeedMarkers
    ? nextHtml.slice(0, feedStartIdx) + "<!--MUSE_CHAT_FEED-->" + nextHtml.slice(feedEndIdx + FEED_END_MARK.length)
    : "";

  const patchExistingFeedOnly = (): boolean => {
    const existingFeed = document.getElementById("chat-feed");
    if (!hasFeedMarkers || !existingFeed) return false;
    const activeGid = snapshot?.activeGroupId || "";
    if (existingFeed.dataset.groupId !== activeGid) return false;
    if (nextFeedHtml !== lastRenderedGroupFeedHtml) {
      const wasNearBottom =
        existingFeed.scrollHeight - existingFeed.scrollTop - existingFeed.clientHeight < 96;
      const prevFeedTop = existingFeed.scrollTop;
      existingFeed.innerHTML = nextFeedHtml;
      if (resolvedLang !== "zh-CN") {
        applyLocaleDomPass(existingFeed, resolvedLang);
      }
      bindGroupFeedEvents();
      if (wasNearBottom) existingFeed.scrollTop = existingFeed.scrollHeight;
      else existingFeed.scrollTop = prevFeedTop;
      lastRenderedGroupFeedHtml = nextFeedHtml;
    }
    return true;
  };

  if (
    hasFeedMarkers &&
    nextShellNoFeed === lastRenderedGroupShellNoFeed &&
    resolvedLang === lastRenderedShellLang &&
    patchExistingFeedOnly()
  ) {
    lastRenderedShellHtml = nextHtml;
    return;
  }

  // Never tear down the DOM while the user is actively composing CJK/IME text in any input/textarea
  const curActiveEl = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
  const isEditingInput = Boolean(
    curActiveEl &&
      (curActiveEl.tagName === "TEXTAREA" || curActiveEl.tagName === "INPUT") &&
      root.contains(curActiveEl)
  );
  if (isImeComposing && isEditingInput) {
    if (hasFeedMarkers) patchExistingFeedOnly();
    pendingRenderAfterIme = true;
    return;
  }

  // Preserve active input/textarea focus + cursor selection + smart feed scroll across full shell re-renders
  const focusId = isEditingInput && curActiveEl?.id ? curActiveEl.id : null;
  const focusSelStart =
    focusId && typeof curActiveEl?.selectionStart === "number" ? curActiveEl.selectionStart : null;
  const focusSelEnd =
    focusId && typeof curActiveEl?.selectionEnd === "number" ? curActiveEl.selectionEnd : null;
  const prevFeedEl = document.getElementById("chat-feed");
  const prevFeedGroupId = prevFeedEl?.dataset.groupId || "";
  const prevFeedScroll = prevFeedEl?.scrollTop ?? 0;
  const prevFeedWasNearBottom =
    !prevFeedEl || prevFeedEl.scrollHeight - prevFeedEl.scrollTop - prevFeedEl.clientHeight < 96;

  lastRenderedShellHtml = nextHtml;
  lastRenderedShellLang = resolvedLang;
  lastRenderedGroupFeedHtml = hasFeedMarkers ? nextFeedHtml : "";
  lastRenderedGroupShellNoFeed = hasFeedMarkers ? nextShellNoFeed : "";
  clearRailHoverTimers();
  if (snapshot.activeSection !== "accounts" || sidebarCollapsed || !sidebarRailMode) {
    railHoverExpanded = false;
  }
  root.innerHTML = nextHtml;
  modalNeedsAnim = false;
  if (resolvedLang !== "zh-CN") {
    applyLocaleDomPass(root, resolvedLang);
  }

  bindEvents();
  requestAnimationFrame(() => reportStageLayout());
  // The sidebar animates its width; measure again once it has settled.
  scheduleStageLayoutReport();

  const nextSidebar = document.querySelector(".sidebar-body");
  if (nextSidebar && prevSidebarScroll > 0) nextSidebar.scrollTop = prevSidebarScroll;
  const nextStage = document.querySelector(".stage-body");
  if (nextStage && prevStageScroll > 0) nextStage.scrollTop = prevStageScroll;
  const nextModal = document.querySelector(".modal-body");
  if (nextModal && prevModalScroll > 0) nextModal.scrollTop = prevModalScroll;
  const nextMemberCheck = document.querySelector(".member-check-list");
  if (nextMemberCheck && prevMemberCheckScroll > 0) nextMemberCheck.scrollTop = prevMemberCheckScroll;
  const feed = document.getElementById("chat-feed");
  if (feed) {
    if (prevFeedGroupId && feed.dataset.groupId === prevFeedGroupId && !prevFeedWasNearBottom) {
      feed.scrollTop = prevFeedScroll;
    } else {
      feed.scrollTop = feed.scrollHeight;
    }
  }

  if (focusId) {
    const restored = document.getElementById(focusId) as HTMLInputElement | HTMLTextAreaElement | null;
    if (restored && !restored.disabled) {
      restored.focus({ preventScroll: true });
      if (focusSelStart !== null && focusSelEnd !== null) {
        try {
          const maxLen = restored.value.length;
          restored.setSelectionRange(Math.min(focusSelStart, maxLen), Math.min(focusSelEnd, maxLen));
        } catch {
          // ignore input types that don't support setSelectionRange
        }
      }
    }
  }
}

// ------------------------------------------------------------------ Event Binding

function openAddAccountModal(): Promise<void> {
  return openModal({
    kind: "account",
    editingId: null,
    alias: "",
    email: "",
    note: "",
    tags: "",
    proxyUrl: "",
    timezone: "",
    cookieText: "",
    proxyTestMsg: "",
  });
}

function openCreateGroupModal(template?: GroupScenarioTemplate): Promise<void> {
  const defaultMembers: MemberKey[] = [
    ...(snapshot?.accounts.slice(0, 3).map((a) => ({ kind: "muse" as const, id: a.id })) || []),
    ...(snapshot?.externalAgents.slice(0, 2).map((e) => ({
      kind: (e.kind === "openai_api" ? "api" : "cli") as MemberKind,
      id: e.id,
    })) || []),
  ].slice(0, template ? 3 : 2);
  const initialRoles: Record<string, string> = {};
  if (template) {
    for (const r of applyGroupTemplateToMembers(template, defaultMembers)) {
      initialRoles[memberId(r.member)] = r.role;
    }
  }
  return openModal({
    kind: "group",
    editingId: null,
    name: template ? pickLocaleField(template.nameZh, template.nameEn) : "",
    members: defaultMembers,
    templateId: template?.id || null,
    workflowMode: template?.workflowMode || "commander",
    sharedContext: template?.sharedContext,
    memberRoles: initialRoles,
    rolesDirty: false,
  });
}

async function refreshGroupSharePreview(): Promise<void> {
  if (!modal || modal.kind !== "group_share" || !snapshot) return;
  const currentModal = modal;
  const g = snapshot.groupChats.find((x) => x.id === currentModal.groupId);
  if (!g) return;
  const reqSeq = (currentModal.renderSeq || 0) + 1;
  currentModal.renderSeq = reqSeq;
  const reqSnapshot = {
    renderSeq: reqSeq,
    scope: currentModal.scope,
    theme: currentModal.theme,
    redactEmails: currentModal.redactEmails,
  };
  // Invalidate any stale preview immediately so Save/Copy cannot export outdated options (e.g. unredacted image)
  currentModal.previewDataUrl = "";
  currentModal.stats = null;
  currentModal.rendering = true;
  currentModal.error = "";
  render();
  try {
    const result = await renderGroupShareCard({
      group: g,
      scope: reqSnapshot.scope,
      theme: reqSnapshot.theme,
      redactEmails: reqSnapshot.redactEmails,
    });
    if (
      modal !== currentModal ||
      !isSharePreviewCommitValid(reqSnapshot, {
        renderSeq: currentModal.renderSeq,
        scope: currentModal.scope,
        theme: currentModal.theme,
        redactEmails: currentModal.redactEmails,
      })
    ) {
      return;
    }
    currentModal.previewDataUrl = result.dataUrl;
    currentModal.stats = result;
    currentModal.rendering = false;
    render();
  } catch (err) {
    if (
      modal !== currentModal ||
      !isSharePreviewCommitValid(reqSnapshot, {
        renderSeq: currentModal.renderSeq,
        scope: currentModal.scope,
        theme: currentModal.theme,
        redactEmails: currentModal.redactEmails,
      })
    ) {
      return;
    }
    currentModal.previewDataUrl = "";
    currentModal.stats = null;
    currentModal.rendering = false;
    currentModal.error = err instanceof Error ? err.message : String(err);
    render();
  }
}

function openNewSkillModal(): Promise<void> {
  return openModal({
    kind: "skill_editor",
    editingId: null,
    name: "",
    slug: "",
    description: "",
    category: "自定义",
    scope: "global",
    content: "",
  });
}

function bindGroupFeedEvents(): void {
  document.querySelectorAll<HTMLElement>("[data-starter-prompt]").forEach((el) => {
    el.onclick = () => {
      const text = el.dataset.starterPrompt || "";
      if (text) applyGroupStarterPrompt(text);
    };
  });
  document.querySelectorAll<HTMLElement>("[data-apply-live-tpl]").forEach((el) => {
    el.onclick = () => {
      const g = getActiveGroup();
      const tpl = GROUP_SCENARIO_TEMPLATES.find((t) => t.id === el.dataset.applyLiveTpl);
      if (!g || !tpl) return;
      void runAction(async () => {
        await api.updateGroupWorkflow(g.id, tpl.workflowMode, 2);
        await api.updateGroupKnowledge({
          groupId: g.id,
          sharedContext: tpl.sharedContext,
          sharedSkills: g.sharedSkills,
          memberRoles: applyGroupTemplateToMembers(tpl, g.members),
        });
        showToast(bi(`已套用「${tpl.nameZh}」场景模板`, `Applied "${tpl.nameEn}" template`));
      });
    };
  });

  document.querySelectorAll<HTMLElement>("[data-quote-msg]").forEach((el) => {
    el.onclick = () => {
      const g = getActiveGroup();
      const msg = g?.messages.find((m) => m.id === el.dataset.quoteMsg);
      if (!g || !msg) return;
      const snippet = msg.content.replace(/\s+/g, " ").trim().slice(0, 180);
      groupQuoteByGroup.set(g.id, {
        messageId: msg.id,
        senderName: msg.senderName,
        snippet,
      });
      if (msg.sender && !selectedGroupTargets.some((t) => memberId(t) === memberId(msg.sender!))) {
        selectedGroupTargets = [msg.sender];
        selectedAutoChannels = [];
      }
      lastRenderedShellHtml = "";
      render();
      (document.getElementById("group-input") as HTMLTextAreaElement | null)?.focus();
    };
  });

  document.querySelectorAll<HTMLElement>("[data-preview-img-msg]").forEach((el) => {
    el.onclick = () => {
      const g = getActiveGroup();
      const msg = g?.messages.find((m) => m.id === el.dataset.previewImgMsg);
      const idx = Number(el.dataset.previewImgIdx || 0);
      const att = msg?.attachments?.[idx];
      if (!att) return;
      void openModal({
        kind: "image_preview",
        src: att.dataUrl,
        name: att.name || "image.png",
      });
    };
  });

  document.querySelectorAll<HTMLElement>("[data-mermaid-toggle]").forEach((btn) => {
    btn.onclick = () => {
      const card = btn.closest(".gm-mermaid-card");
      if (!card) return;
      const svgBox = card.querySelector<HTMLElement>(".gm-mermaid-svg");
      const srcBox = card.querySelector<HTMLElement>(".gm-mermaid-src");
      if (!svgBox || !srcBox) return;
      const showingSrc = srcBox.style.display !== "none";
      srcBox.style.display = showingSrc ? "none" : "block";
      svgBox.style.display = showingSrc ? "block" : "none";
      btn.textContent = showingSrc ? bi("源码", "Source") : bi("图表", "Diagram");
    };
  });

  document.querySelectorAll<HTMLElement>("[data-mermaid-copy], [data-copy-code]").forEach((btn) => {
    btn.onclick = () => {
      const b64 = btn.dataset.mermaidCopy || btn.dataset.copyCode || "";
      const decoded = decodeUtf8Base64(b64);
      if (!decoded) return;
      void navigator.clipboard
        ?.writeText(decoded)
        .then(() => showToast(bi("已复制代码到剪贴板", "Code copied to clipboard")))
        .catch(() => showToast(bi("复制失败", "Copy failed"), true));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-open-ext-url]").forEach((a) => {
    a.onclick = (e) => {
      e.preventDefault();
      const u = a.dataset.openExtUrl;
      if (u && /^https?:\/\//i.test(u)) void api.openExternalUrl(u);
    };
  });

  document.querySelectorAll<HTMLElement>("[data-pin-msg]").forEach((el) => {
    el.onclick = () => {
      const g = getActiveGroup();
      const msg = g?.messages.find((m) => m.id === el.dataset.pinMsg);
      if (!g || !msg) return;
      void runAction(() =>
        api.appendGroupSharedContext(g.id, `[${msg.senderName}] ${msg.content.slice(0, 600)}`)
      );
    };
  });

  document.querySelectorAll<HTMLElement>("[data-retry-msg]").forEach((el) => {
    el.onclick = () => {
      const g = getActiveGroup();
      const mid = el.dataset.retryMsg;
      if (!g || !mid || pendingGroupMsgActions.has(mid)) return;
      pendingGroupMsgActions.add(mid);
      void runAction(async () => {
        try {
          await api.retryGroupMessage(g.id, mid);
        } finally {
          pendingGroupMsgActions.delete(mid);
        }
      });
    };
  });

  document.querySelectorAll<HTMLElement>("[data-adopt-msg]").forEach((el) => {
    el.onclick = () => {
      const g = getActiveGroup();
      const msg = g?.messages.find((m) => m.id === el.dataset.adoptMsg);
      if (!g || !msg || !msg.content) return;
      if (adoptedGroupMsgIds.has(msg.id)) {
        showToast(bi("该回复已采纳为基准上下文", "Already adopted as baseline context"));
        return;
      }
      if (pendingGroupMsgActions.has(`adopt:${msg.id}`)) return;
      pendingGroupMsgActions.add(`adopt:${msg.id}`);
      void runAction(async () => {
        try {
          await api.appendGroupSharedContext(
            g.id,
            `[已采纳基准 · ${msg.senderName}] ${msg.content.slice(0, 1200)}`
          );
          adoptedGroupMsgIds.add(msg.id);
          lastRenderedShellHtml = "";
          render();
          showToast(bi(`已采纳「${msg.senderName}」的回复为下一轮基准`, `Adopted "${msg.senderName}" as next-round baseline`));
        } finally {
          pendingGroupMsgActions.delete(`adopt:${msg.id}`);
        }
      });
    };
  });

  document.querySelectorAll<HTMLElement>("[data-send-pipeline-msg]").forEach((el) => {
    el.onclick = () => {
      const g = getActiveGroup();
      const msg = g?.messages.find((m) => m.id === el.dataset.sendPipelineMsg);
      if (!g || !msg || !msg.content) return;
      const prompts = extractPromptsFromGroupReply(msg.content);
      if (prompts.length === 0) {
        showToast(bi("未从该回复中提取到有效 Prompt", "No prompts extracted from this reply"), true);
        return;
      }
      const hasMultiline = prompts.some((p) => p.includes("\n"));
      pipelineState.splitMode = hasMultiline ? "paragraphs" : "lines";
      pipelineState.rawPrompts = hasMultiline
        ? prompts.map((p) => p.replace(/\n{2,}/g, "\n")).join("\n\n")
        : prompts.join("\n");
      void openModal({ kind: "pipeline" });
      showToast(
        bi(
          `已提取 ${prompts.length} 条 Prompt 送入生产线`,
          `Loaded ${prompts.length} prompt(s) into Batch Pipeline`
        )
      );
    };
  });

  document.querySelectorAll<HTMLElement>("[data-open-dm-msg], [data-jump-auth-acc]").forEach((el) => {
    el.onclick = () => {
      const accId = el.dataset.openDmMsg || el.dataset.jumpAuthAcc;
      if (!accId) return;
      void runAction(async () => {
        await api.setSection("accounts");
        await api.selectAccount(accId);
      });
    };
  });

  document.querySelectorAll<HTMLElement>("[data-skip-msg]").forEach((el) => {
    el.onclick = () => {
      const g = getActiveGroup();
      const mid = el.dataset.skipMsg;
      if (!g || !mid || pendingGroupMsgActions.has(mid)) return;
      pendingGroupMsgActions.add(mid);
      void runAction(async () => {
        try {
          await api.skipGroupMessage(g.id, mid);
          showToast(bi("已跳过该成员", "Skipped member"));
        } finally {
          pendingGroupMsgActions.delete(mid);
        }
      });
    };
  });

  document.querySelectorAll<HTMLElement>("[data-reroute-msg]").forEach((el) => {
    el.onclick = () => {
      const g = getActiveGroup();
      const mid = el.dataset.rerouteMsg;
      const msg = g?.messages.find((m) => m.id === mid);
      if (!g || !mid || !msg || !snapshot || pendingGroupMsgActions.has(mid)) return;
      const busyIds = new Set<string>();
      for (const bs of snapshot.accountBotStates || []) {
        if (bs.status === "working" || bs.status === "needs_auth") busyIds.add(bs.accountId);
      }
      for (const grp of snapshot.groupChats) {
        for (const m of grp.messages) {
          if (m.sender?.kind === "muse" && (m.status === "queued" || m.status === "sending" || m.status === "streaming")) {
            busyIds.add(m.sender.id);
          }
        }
      }
      const preferredMemberIds = new Set(
        g.members.filter((m) => m.kind === "muse").map((m) => m.id)
      );
      const rawVideoCds = loadVideoCooldowns();
      const videoCooldownUntilMs: Record<string, number> = {};
      for (const [accId, entry] of Object.entries(rawVideoCds)) {
        if (entry && typeof entry.untilMs === "number") videoCooldownUntilMs[accId] = entry.untilMs;
      }
      const alt = pickRerouteMuseAccount({
        accounts: snapshot.accounts,
        currentAccountId: msg.sender?.kind === "muse" ? msg.sender.id : null,
        videoCooldownUntilMs,
        busyAccountIds: busyIds,
        preferredMemberIds,
      });
      if (!alt) {
        showToast(bi("暂无其他有额度的可用 Muse 账号", "No other healthy Muse account available"), true);
        return;
      }
      pendingGroupMsgActions.add(mid);
      void runAction(async () => {
        try {
          await api.rerouteGroupMessage(g.id, mid, alt.id);
          showToast(bi(`已换号为「${alt.alias}」补发`, `Rerouted to "${alt.alias}"`));
        } finally {
          pendingGroupMsgActions.delete(mid);
        }
      });
    };
  });
}

function bindEvents(): void {
  document.getElementById("btn-nav-drawer-collapse")?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    setNavDrawerExpanded(false);
  });

  document.querySelectorAll<HTMLElement>("[data-nav]").forEach((el) => {
    el.onclick = (ev) => {
      const sec = el.dataset.nav as AppSection;
      const inDrawer = Boolean(el.closest("#topbar-nav-drawer"));
      if (inDrawer) {
        ev.stopPropagation();
        if (!navDrawerExpanded) {
          setNavDrawerExpanded(true);
          return;
        }
        if (snapshot?.activeSection === sec) {
          return;
        }
      }
      const wasToolsOpen = topbarToolsMenuOpen;
      setTopbarToolsMenuOpen(false, true);
      if (sec !== "sync") {
        relayVaultDraftDirty = false;
        relayVaultDraft = null;
      }
      void runAction(async () => {
        const snap = await api.setSection(sec);
        if (wasToolsOpen && !modal && !appLocked) {
          await api.setModalOpen(false);
        }
        return snap;
      });
    };
  });

  const toolsBtn = document.getElementById("btn-topbar-tools-menu");
  const toolsPop = document.getElementById("topbar-tools-popover");
  toolsBtn?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    setTopbarToolsMenuOpen(!topbarToolsMenuOpen);
  });
  toolsPop?.querySelectorAll("button").forEach((item) => {
    item.addEventListener("click", () => {
      const opensModal =
        item.id === "btn-open-tasks-modal" ||
        item.id === "btn-open-relay-modal" ||
        item.id === "btn-lock-now";
      setTopbarToolsMenuOpen(false, opensModal);
    });
  });

  document.querySelectorAll<HTMLElement>("[data-open-url]").forEach((el) => {
    el.onclick = (e) => {
      e.preventDefault();
      const url = el.dataset.openUrl;
      if (url) void runAction(() => api.openExternalUrl(url));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-accordion-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.accordionToggle;
      if (!id) return;
      const box = btn.closest<HTMLElement>(`[data-accordion-box="${CSS.escape(id)}"]`);
      const nextOpen = box ? !box.classList.contains("open") : !isAccordionOpen(id, false);
      accordionOverrides.set(id, nextOpen);
      btn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
      if (box) box.classList.toggle("open", nextOpen);
    });
  });

  if (snapshot && snapshot.activeSection !== lastAnimatedSection) {
    lastAnimatedSection = snapshot.activeSection;
    document.querySelectorAll<HTMLElement>(".centered-canvas").forEach((el) => {
      el.classList.add("stage-enter");
    });
  }
  refreshGroupTelemetryTimers();

  document.getElementById("btn-back-workspace")?.addEventListener("click", () => {
    void runAction(() => api.setSection("accounts"));
  });

  document.getElementById("btn-toggle-sidebar")?.addEventListener("click", () => {
    void toggleSidebar();
  });

  document.getElementById("btn-toggle-account-bars")?.addEventListener("click", () => {
    const bothHidden = hideAccountSubbar && hidePromptBar;
    hideAccountSubbar = !bothHidden;
    hidePromptBar = !bothHidden;
    saveAccountBarVisibility();
    render();
    requestAnimationFrame(() => reportStageLayout());
  });

  document.getElementById("btn-toggle-lang")?.addEventListener("click", () => {
    const next = cycleLanguageMode();
    languagePref = next;
    saveLanguagePref(next);
    render();
  });

  document.getElementById("btn-toggle-theme")?.addEventListener("click", () => {
    const isDark = document.documentElement.dataset.theme === "dark";
    void runAction(() => api.updateSettings({ theme: isDark ? "light" : "dark" }));
  });

  const openTasksModal = async () => {
    await openModal({ kind: "tasks", loading: true, items: [] });
    try {
      const items = await api.scanScheduledTasks();
      if (modal?.kind === "tasks") {
        modal = { kind: "tasks", loading: false, items };
        render();
      }
    } catch {
      if (modal?.kind === "tasks") {
        modal = { kind: "tasks", loading: false, items: [] };
        render();
      }
    }
  };
  const toggleMiniCompanion = async () => {
    const next = !miniMode;
    try {
      if (next && snapshot && snapshot.activeSection !== "accounts") {
        await api.setSection("accounts");
      }
      if (modal) await openModal(null);
      const res = await api.setMiniMode(next);
      miniMode = Boolean(res?.mini);
      render();
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };
  const lockAppNow = () => {
    if (!privacyPin) return;
    topbarToolsMenuOpen = false;
    webdavDraft = null;
    syncPassphrase = "";
    appLocked = true;
    lockError = "";
    void api.setModalOpen(true);
    render();
  };

  document.getElementById("btn-toggle-split-view")?.addEventListener("click", () => {
    if (isSplitViewActive()) void closeSplitView();
    else void openSplitView();
  });
  document.getElementById("btn-split-swap")?.addEventListener("click", () => {
    void swapSplitAccounts();
  });
  document.getElementById("btn-split-close")?.addEventListener("click", () => {
    void closeSplitView();
  });
  document.getElementById("btn-toggle-split-dual")?.addEventListener("click", () => {
    splitDualSend = !splitDualSend;
    render();
  });
  document.getElementById("split-secondary-select")?.addEventListener("change", (e) => {
    const nextId = (e.target as HTMLSelectElement).value;
    if (nextId) void openSplitView(nextId);
  });
  document.querySelectorAll<HTMLElement>("[data-split-open]").forEach((el) => {
    el.onclick = (e) => {
      e.stopPropagation();
      const targetId = el.dataset.splitOpen;
      if (!targetId) return;
      if (splitSecondaryAccountId === targetId && isSplitViewActive()) {
        void closeSplitView();
      } else {
        void openSplitView(targetId);
      }
    };
  });
  document.querySelectorAll<HTMLElement>("[data-split-drag]").forEach((handle) => {
    handle.ondblclick = () => {
      if (!splitSecondaryAccountId) return;
      splitRatio = 0.5;
      void api.setSplitView(splitSecondaryAccountId, 0.5).then(() => render());
    };
    handle.onpointerdown = (ev: PointerEvent) => {
      const shell = document.getElementById("split-stage-shell");
      if (!shell || !splitSecondaryAccountId) return;
      ev.preventDefault();
      handle.setPointerCapture?.(ev.pointerId);
      const dividerEl = document.getElementById("split-divider");
      const headerEl = shell.querySelector<HTMLElement>(".split-header-bar");
      dividerEl?.classList.add("dragging");
      const rect = shell.getBoundingClientRect();
      let rafId = 0;
      let latestRatio = splitRatio;

      const applyRatio = (clientX: number) => {
        if (rect.width <= 120) return;
        latestRatio = Math.max(0.28, Math.min(0.72, (clientX - rect.left) / rect.width));
        splitRatio = latestRatio;
        const pct = (latestRatio * 100).toFixed(2);
        if (dividerEl) dividerEl.style.left = `calc(${pct}% - 3px)`;
        if (headerEl) headerEl.style.gridTemplateColumns = `calc(${pct}% - 3px) 6px 1fr`;
        if (!rafId && splitSecondaryAccountId) {
          const secId = splitSecondaryAccountId;
          rafId = requestAnimationFrame(() => {
            rafId = 0;
            void api.setSplitView(secId, latestRatio);
          });
        }
      };

      const onMove = (me: PointerEvent) => applyRatio(me.clientX);
      const onUp = () => {
        dividerEl?.classList.remove("dragging");
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        if (splitSecondaryAccountId) {
          void api.setSplitView(splitSecondaryAccountId, latestRatio);
        }
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    };
  });

  document.getElementById("btn-open-tasks-modal")?.addEventListener("click", () => {
    void openTasksModal();
  });
  document.getElementById("btn-toggle-mini-mode")?.addEventListener("click", () => {
    void toggleMiniCompanion();
  });
  document.getElementById("btn-lock-now")?.addEventListener("click", lockAppNow);
  document.getElementById("btn-settings-lock-now")?.addEventListener("click", lockAppNow);

  document.querySelectorAll<HTMLElement>("[data-mini-select-acc]").forEach((el) => {
    el.onclick = () => {
      void runAction(() => api.selectAccount(el.dataset.miniSelectAcc!));
    };
  });

  document.getElementById("btn-tasks-rescan")?.addEventListener("click", () => {
    void openTasksModal();
  });
  document.querySelectorAll<HTMLElement>("[data-task-open-acc]").forEach((el) => {
    el.onclick = () => {
      const accId = el.dataset.taskOpenAcc!;
      void (async () => {
        await openModal(null);
        await runAction(() => api.selectAccount(accId));
      })();
    };
  });

  const cmdInp = document.getElementById("cmd-palette-input") as HTMLInputElement | null;
  if (cmdInp && modal?.kind === "command_palette") {
    cmdInp.focus();
    cmdInp.setSelectionRange(cmdInp.value.length, cmdInp.value.length);
    cmdInp.addEventListener("input", () => {
      if (modal?.kind === "command_palette") {
        modal.query = cmdInp.value;
        render();
      }
    });
    cmdInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        document.querySelector<HTMLElement>(".cmd-list .cmd-item")?.click();
      }
    });
  }
  document.querySelectorAll<HTMLElement>("[data-cmd-acc]").forEach((el) => {
    el.onclick = () => {
      const id = el.dataset.cmdAcc!;
      void (async () => {
        await openModal(null);
        await runAction(() => api.selectAccount(id));
      })();
    };
  });
  document.querySelectorAll<HTMLElement>("[data-cmd-prompt]").forEach((el) => {
    el.onclick = () => {
      const qp = snapshot?.quickPrompts?.find((p) => p.id === el.dataset.cmdPrompt);
      if (!qp) return;
      const content = localizeBuiltinQuickPromptContentForRu(qp);
      const label = localizeBuiltinQuickPromptLabelForRu(qp);
      void (async () => {
        await openModal(null);
        await api.setSection("accounts");
        await api.injectTextToActiveMuse(content, false);
        showToast(bi(`已填入「${label}」`, `Inserted '${label}'`));
      })();
    };
  });
  document.querySelectorAll<HTMLElement>("[data-cmd-action]").forEach((el) => {
    el.onclick = () => {
      const act = el.dataset.cmdAction!;
      void (async () => {
        await openModal(null);
        if (act === "mini") await toggleMiniCompanion();
        else if (act === "tasks") await openTasksModal();
        else if (act === "best") await runAction(() => api.switchToBestQuotaAccount());
        else if (act === "handoff") await runAction(() => api.continueConversationOnBestAccount());
        else if (act === "relay") document.getElementById("btn-open-relay-modal")?.click();
        else if (act === "zoom_in") {
          const r = await api.setActiveMuseZoom(0.1);
          showToast(`${bi("页面缩放", "Zoom")}: ${r.zoomPercent}%`);
        } else if (act === "zoom_out") {
          const r = await api.setActiveMuseZoom(-0.1);
          showToast(`${bi("页面缩放", "Zoom")}: ${r.zoomPercent}%`);
        } else if (act === "zoom_reset") {
          const r = await api.setActiveMuseZoom(0);
          showToast(`${bi("页面缩放", "Zoom")}: ${r.zoomPercent}%`);
        } else if (act === "theme") {
          const isDark = document.documentElement.dataset.theme === "dark";
          await runAction(() => api.updateSettings({ theme: isDark ? "light" : "dark" }));
        } else if (act === "lang") {
          languagePref = cycleLanguageMode();
          saveLanguagePref(languagePref);
          render();
        } else if (act === "lock") {
          lockAppNow();
        }
      })();
    };
  });

  document.getElementById("btn-open-pin-setup")?.addEventListener("click", () => {
    void openModal({ kind: "pin_setup", pin1: "", pin2: "", error: "" });
  });
  document.getElementById("btn-clear-pin")?.addEventListener("click", () => {
    privacyPin = "";
    try { localStorage.removeItem("muse_privacy_pin_v1"); } catch {}
    showToast(bi("已关闭应用隐私锁", "Privacy PIN lock disabled"));
    render();
  });
  document.getElementById("btn-submit-pin")?.addEventListener("click", () => {
    if (modal?.kind !== "pin_setup") return;
    const p1 = ((document.getElementById("m-pin-1") as HTMLInputElement | null)?.value || "").trim();
    const p2 = ((document.getElementById("m-pin-2") as HTMLInputElement | null)?.value || "").trim();
    if (!/^\d{4,8}$/.test(p1)) {
      modal.pin1 = p1; modal.pin2 = p2;
      modal.error = bi("请输入 4–8 位纯数字 PIN 码", "Enter a 4–8 digit numeric PIN");
      render();
      return;
    }
    if (p1 !== p2) {
      modal.pin1 = p1; modal.pin2 = p2;
      modal.error = bi("两次输入的 PIN 码不一致", "PIN codes do not match");
      render();
      return;
    }
    privacyPin = p1;
    try { localStorage.setItem("muse_privacy_pin_v1", p1); } catch {}
    void openModal(null);
    showToast(bi("隐私 PIN 码已保存", "Privacy PIN saved"));
  });

  document.getElementById("set-dynamic-accent")?.addEventListener("change", (e) => {
    dynamicAvatarAccent = (e.target as HTMLInputElement).checked;
    try { localStorage.setItem("muse_dynamic_accent_v1", dynamicAvatarAccent ? "1" : "0"); } catch {}
    applyDynamicAvatarAccent();
    render();
  });

  document.getElementById("btn-toggle-group-isolate")?.addEventListener("click", () => {
    groupIsolateMemory = !groupIsolateMemory;
    try { localStorage.setItem("muse_group_isolate_mem_v1", groupIsolateMemory ? "1" : "0"); } catch {}
    render();
  });

  document.getElementById("btn-top-primary-cta")?.addEventListener("click", () => {
    const sec = snapshot?.activeSection ?? "accounts";
    if (sec === "accounts") void openAddAccountModal();
    else if (sec === "groups") void openCreateGroupModal();
    else if (sec === "skills_plugins") {
      if (skillsTab === "skills") void openNewSkillModal();
      else if (skillsTab === "sync_hub") document.getElementById("btn-cap-send-audit")?.click();
      else void openModal({ kind: "plugin_install", rawJson: "" });
    } else if (sec === "muse_code") {
      openMuseCodeProviderModal("openrouter");
    }
  });

  document.getElementById("btn-open-relay-modal")?.addEventListener("click", () => {
    const cfg = snapshot?.settings.relay;
    void openModal({
      kind: "relay",
      tab: cfg?.relayUrl ? "remote" : "lan",
      selectedLanIdx: 0,
      portInput: String(cfg?.port || 17420),
      relayUrlInput: cfg?.relayUrl || "",
      testing: false,
      diagResult: null,
      troubleshootOpen: false,
      troubleshootInput: "",
      troubleshootOutcome: null,
    });
  });

  document.getElementById("btn-open-update-modal")?.addEventListener("click", () => {
    void openModal({ kind: "update" });
  });
  document.getElementById("btn-open-update-modal-settings")?.addEventListener("click", () => {
    void openModal({ kind: "update" });
  });
  document.getElementById("btn-empty-check-update")?.addEventListener("click", () => {
    void runAction(async () => {
      await api.checkForUpdates(false);
      await openModal({ kind: "update" });
    });
  });
  document.getElementById("btn-check-updates")?.addEventListener("click", () => {
    void runAction(() => api.checkForUpdates(false));
  });
  document.getElementById("btn-open-whats-new")?.addEventListener("click", () => {
    const ver = snapshot?.appVersion || getLatestWhatsNew().version;
    void runAction(() => api.setSection("accounts")).then(() => {
      void openModal({ kind: "whats_new", version: ver, stepIndex: 0 });
    });
  });

  document.getElementById("account-search-input")?.addEventListener("input", (e) => {
    accountSearch = (e.target as HTMLInputElement).value;
    render();
    const inp = document.getElementById("account-search-input") as HTMLInputElement | null;
    if (inp) {
      inp.focus();
      inp.setSelectionRange(accountSearch.length, accountSearch.length);
    }
  });

  document.getElementById("btn-empty-add")?.addEventListener("click", () => void openAddAccountModal());
  document.getElementById("btn-empty-legacy")?.addEventListener("click", () => {
    void runAction(() => api.importLegacyChromeExport());
  });
  document.getElementById("btn-open-downloads-modal")?.addEventListener("click", () => {
    void openModal({ kind: "downloads" });
  });

  document.getElementById("btn-dismiss-notice")?.addEventListener("click", () => {
    if (localToast) {
      localToast = null;
    } else if (snapshot?.notice) {
      dismissedSnapshotNotice = snapshot.notice;
    }
    render();
  });

  document.getElementById("btn-toggle-rail-mode")?.addEventListener("click", (e) => {
    e.stopPropagation();
    clearRailHoverTimers();
    sidebarRailMode = !sidebarRailMode;
    railHoverExpanded = false;
    saveSidebarRailMode(sidebarRailMode);
    render();
    reportStageLayout({ sidebarWidth: sidebarRailMode ? 68 : 284 });
    requestAnimationFrame(() => {
      document.querySelector(".sidebar-body .acc-card.active")?.scrollIntoView({
        block: "center",
        behavior: "instant" as ScrollBehavior,
      });
    });
  });

  const accSidebar = document.getElementById("accounts-sidebar");
  if (accSidebar && accSidebar.classList.contains("rail-mode")) {
    const scheduleRailCollapse = (ignoreHoverCheck = false) => {
      if (railEnterTimer !== null) { window.clearTimeout(railEnterTimer); railEnterTimer = null; }
      if (!railHoverExpanded) return;
      const curSidebar = document.getElementById("accounts-sidebar");
      const activeEl = document.activeElement as HTMLElement | null;
      if (curSidebar && activeEl && curSidebar.contains(activeEl) && activeEl.tagName === "INPUT") return;
      if (railLeaveTimer !== null) window.clearTimeout(railLeaveTimer);
      railLeaveTimer = window.setTimeout(() => {
        railLeaveTimer = null;
        if (!sidebarRailMode || sidebarCollapsed) return;
        const liveSidebar = document.getElementById("accounts-sidebar");
        if (!liveSidebar) {
          railHoverExpanded = false;
          return;
        }
        const curActive = document.activeElement as HTMLElement | null;
        if (curActive && liveSidebar.contains(curActive) && curActive.tagName === "INPUT") return;
        // Note: on macOS/Windows dual-WebView, crossing directly into the sibling Muse WebView
        // can leave WebKit's :hover stuck true — skip :hover check when triggered by leave/blur.
        if (!ignoreHoverCheck && liveSidebar.matches(":hover")) return;
        railHoverExpanded = false;
        liveSidebar.classList.remove("rail-expanded");
        reportStageLayout({ sidebarWidth: 68 });
      }, 110);
    };
    accSidebar.addEventListener("mouseenter", () => {
      if (railLeaveTimer !== null) { window.clearTimeout(railLeaveTimer); railLeaveTimer = null; }
      if (railHoverExpanded) return;
      if (railEnterTimer !== null) window.clearTimeout(railEnterTimer);
      // 75ms hover-intent delay: snappy response while preventing accidental brush expansion
      railEnterTimer = window.setTimeout(() => {
        railEnterTimer = null;
        if (!sidebarRailMode || sidebarCollapsed) return;
        const liveSidebar = document.getElementById("accounts-sidebar");
        if (!liveSidebar || !liveSidebar.matches(":hover")) return;
        railHoverExpanded = true;
        liveSidebar.classList.add("rail-expanded");
        reportStageLayout({ sidebarWidth: 284 });
      }, 75);
    });
    accSidebar.addEventListener("mouseleave", () => scheduleRailCollapse(true));
    accSidebar.addEventListener("focusout", () => {
      window.setTimeout(() => {
        const liveSidebar = document.getElementById("accounts-sidebar");
        if (!liveSidebar || !liveSidebar.matches(":hover")) {
          scheduleRailCollapse(false);
        }
      }, 0);
    });
  }

  document.getElementById("btn-refresh-all")?.addEventListener("click", () => {
    void runAction(() => api.refreshAccountQuota());
  });

  document.querySelectorAll<HTMLElement>("[data-stop-prop]").forEach((el) => {
    el.addEventListener("click", (e) => e.stopPropagation());
  });

  document.querySelectorAll<HTMLElement>("[data-select-account]").forEach((el) => {
    const accId = el.dataset.selectAccount!;
    el.onclick = () => {
      void runAction(() => api.selectAccount(accId));
    };
    el.addEventListener("contextmenu", (e) => {
      if (!snapshot || accId === snapshot.activeAccountId || snapshot.accounts.length < 2) return;
      e.preventDefault();
      void openSplitView(accId);
    });
    el.addEventListener("dragstart", (e) => {
      draggedAccountId = accId;
      el.classList.add("dragging");
      e.dataTransfer?.setData("text/plain", accId);
    });
    el.addEventListener("dragend", () => {
      draggedAccountId = null;
      el.classList.remove("dragging");
      document.querySelectorAll(".acc-card.drag-over").forEach((c) => c.classList.remove("drag-over"));
    });
    el.addEventListener("dragover", (e) => {
      if (!draggedAccountId || draggedAccountId === accId) return;
      e.preventDefault();
      el.classList.add("drag-over");
    });
    el.addEventListener("dragleave", () => {
      el.classList.remove("drag-over");
    });
    el.addEventListener("drop", (e) => {
      e.preventDefault();
      el.classList.remove("drag-over");
      if (!draggedAccountId || draggedAccountId === accId || !snapshot) return;
      const ids = snapshot.accounts.map((a) => a.id);
      const fromIdx = ids.indexOf(draggedAccountId);
      const toIdx = ids.indexOf(accId);
      if (fromIdx < 0 || toIdx < 0) return;
      ids.splice(fromIdx, 1);
      ids.splice(toIdx, 0, draggedAccountId);
      draggedAccountId = null;
      void runAction(() => api.reorderAccounts(ids));
    });
  });

  document.querySelectorAll<HTMLElement>("[data-filter-tag]").forEach((el) => {
    el.onclick = () => {
      selectedAccountTag = el.dataset.filterTag || "";
      render();
    };
  });

  document.querySelectorAll<HTMLElement>("[data-clear-restricted]").forEach((el) => {
    el.onclick = (e) => {
      e.stopPropagation();
      const accId = el.dataset.clearRestricted!;
      const alias = snapshot?.accounts.find((a) => a.id === accId)?.alias || accId;
      clearAccountRestricted(accId);
      showToast(bi(`已清除「${alias}」的受限提醒`, `Cleared restriction notice for "${alias}"`));
      render();
    };
  });
  document.querySelectorAll<HTMLElement>("[data-toggle-video-cooldown]").forEach((el) => {
    el.onclick = (e) => {
      e.stopPropagation();
      const accId = el.dataset.toggleVideoCooldown!;
      const active = toggleAccountVideoCooldown(accId);
      showToast(
        active
          ? bi("已标记该号进入 7 天视频额度冷却（生产线将自动跳过）", "Marked 7-day video quota cooldown (pipeline will skip)")
          : bi("已解除该号的视频额度冷却标记", "Cleared video quota cooldown")
      );
      render();
    };
  });

  document.getElementById("btn-open-pipeline")?.addEventListener("click", () => {
    void openModal({ kind: "pipeline" });
  });
  document.getElementById("btn-recover-active-container")?.addEventListener("click", () => {
    void runAction(() => api.reloadActiveMuse(), bi("正在自愈重载当前账号容器…", "Recovering active container…"));
  });
  document.getElementById("btn-login-stage-diag")?.addEventListener("click", () => {
    const acc = getActiveAccount();
    if (!acc) return;
    const stg = (document.getElementById("btn-login-stage-diag") as HTMLElement | null)?.dataset.diagStage;
    if (stg === "proxy_error") {
      void openModal({
        kind: "account",
        editingId: acc.id,
        alias: acc.alias,
        email: acc.email || "",
        note: acc.note,
        tags: (acc.tags || []).join(", "),
        proxyUrl: acc.proxyUrl || "",
        timezone: acc.timezone || "",
        cookieText: "",
        proxyTestMsg: "",
      });
    } else {
      void runAction(() => api.reloadActiveMuse(), bi("正在刷新页面并重新检测登录状态…", "Reloading page & re-checking session…"));
    }
  });

  document.getElementById("btn-open-quick-send-subbar")?.addEventListener("click", () => {
    void openModal({
      kind: "quick_send",
      accountId: "auto",
      prompt: "",
      capturedImageDataUrl: null,
      capturing: false,
      sending: false,
    });
  });
  document.getElementById("btn-open-pipeline-subbar")?.addEventListener("click", () => {
    void openModal({ kind: "pipeline" });
  });
  document.getElementById("btn-open-pipeline-pill")?.addEventListener("click", () => {
    void openModal({ kind: "pipeline" });
  });

  if (modal?.kind === "whats_new") {
    const wnVersion = modal.version;
    const rel = getWhatsNewForVersion(wnVersion) || getLatestWhatsNew();
    const total = Math.max(1, rel.items.length);
    const curIdx = Math.max(0, Math.min(total - 1, modal.stepIndex ?? 0));
    const curItem = rel.items[curIdx];

    const positionSpotlight = () => {
      const ring = document.getElementById("wn-spotlight-ring");
      const pop = document.getElementById("wn-popover");
      if (!ring || !pop) return;
      const findTarget = (): HTMLElement | null => {
        for (const sel of [curItem.targetSelector, curItem.fallbackSelector]) {
          if (!sel) continue;
          const el = document.querySelector<HTMLElement>(sel);
          if (el) {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) return el;
          }
        }
        return null;
      };
      const target = findTarget();
      const vw = window.innerWidth || 1000;
      const vh = window.innerHeight || 700;
      const popW = Math.min(340, vw - 24);
      pop.style.width = `${popW}px`;
      if (target) {
        const r = target.getBoundingClientRect();
        const pad = 6;
        const left = Math.max(4, r.left - pad);
        const top = Math.max(4, r.top - pad);
        const width = Math.min(vw - left - 4, r.width + pad * 2);
        const height = Math.min(vh - top - 4, r.height + pad * 2);
        ring.style.display = "block";
        ring.style.left = `${left}px`;
        ring.style.top = `${top}px`;
        ring.style.width = `${width}px`;
        ring.style.height = `${height}px`;
        const popH = pop.offsetHeight || 168;
        const preferBelow = top + height + 14 + popH <= vh - 12;
        const popTop = preferBelow ? top + height + 14 : Math.max(12, top - popH - 14);
        const popLeft = Math.max(12, Math.min(vw - popW - 12, left + width / 2 - popW / 2));
        pop.style.left = `${popLeft}px`;
        pop.style.top = `${popTop}px`;
      } else {
        ring.style.display = "none";
        pop.style.left = `${Math.max(12, (vw - popW) / 2)}px`;
        pop.style.top = `${Math.max(60, vh * 0.25)}px`;
      }
    };
    window.requestAnimationFrame(positionSpotlight);

    const markSeenAndClose = () => {
      try {
        const v = normalizeVersionTag(snapshot?.appVersion || wnVersion);
        if (v) localStorage.setItem("muse_whats_new_seen_version", v);
      } catch {}
      void openModal(null);
    };
    document.getElementById("btn-whats-new-done")?.addEventListener("click", markSeenAndClose);
    document.getElementById("btn-whats-new-skip")?.addEventListener("click", markSeenAndClose);
    document.getElementById("wn-spotlight-layer")?.addEventListener("click", (ev) => {
      if (ev.target === ev.currentTarget) markSeenAndClose();
    });
    document.getElementById("btn-whats-new-prev")?.addEventListener("click", () => {
      modal = { kind: "whats_new", version: wnVersion, stepIndex: Math.max(0, curIdx - 1) };
      render();
    });
    document.getElementById("btn-whats-new-next")?.addEventListener("click", () => {
      modal = { kind: "whats_new", version: wnVersion, stepIndex: Math.min(total - 1, curIdx + 1) };
      render();
    });
    document.querySelectorAll<HTMLElement>("[data-whats-new-action]").forEach((el) => {
      el.onclick = () => {
        const act = el.dataset.whatsNewAction as WhatsNewActionKind | undefined;
        try {
          const v = normalizeVersionTag(snapshot?.appVersion || wnVersion);
          if (v) localStorage.setItem("muse_whats_new_seen_version", v);
        } catch {}
        if (act === "open_pipeline") {
          void openModal({ kind: "pipeline" });
        } else if (act === "open_groups") {
          void openModal(null).then(() => runAction(() => api.setSection("groups")));
        } else if (act === "open_relay") {
          void openModal(null).then(() => document.getElementById("btn-open-relay-modal")?.click());
        } else if (act === "open_muse_code") {
          void openModal(null).then(() => runAction(() => api.setSection("muse_code")));
        } else if (act === "open_quick_send") {
          void openModal({
            kind: "quick_send",
            accountId: "auto",
            prompt: "",
            capturedImageDataUrl: null,
            capturing: false,
            sending: false,
          });
        } else if (act === "open_settings") {
          void openModal(null).then(() => runAction(() => api.setSection("settings")));
        } else {
          void openModal(null);
        }
      };
    });
  }

  document.querySelectorAll<HTMLElement>("[data-pin-account]").forEach((el) => {
    el.onclick = () => {
      void runAction(() => api.togglePinAccount(el.dataset.pinAccount!));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-edit-account]").forEach((el) => {
    el.onclick = () => {
      const acc = snapshot?.accounts.find((a) => a.id === el.dataset.editAccount);
      if (!acc) return;
      void openModal({
        kind: "account",
        editingId: acc.id,
        alias: acc.alias,
        email: acc.email || "",
        note: acc.note,
        tags: (acc.tags || []).join(", "),
        proxyUrl: acc.proxyUrl || "",
        timezone: acc.timezone || "",
        cookieText: "",
        proxyTestMsg: "",
      });
    };
  });

  document.querySelectorAll<HTMLElement>("[data-copy-cookie]").forEach((el) => {
    el.onclick = () => {
      void runAction(() => api.copyAccountCookies(el.dataset.copyCookie!, "netscape"));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-meta-center]").forEach((el) => {
    el.onclick = () => {
      void runAction(() => api.openMetaAccountCenter(el.dataset.metaCenter!));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-clear-account]").forEach((el) => {
    el.onclick = () => {
      if (!confirm("确定清理该账号隔离容器内的所有登录态并重新登录？")) return;
      void runAction(() => api.clearAccountSession(el.dataset.clearAccount!));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-delete-account]").forEach((el) => {
    el.onclick = () => {
      if (!confirm("确定删除该账号及其隔离容器数据？")) return;
      void runAction(() => api.deleteAccount(el.dataset.deleteAccount!));
    };
  });

  document.getElementById("btn-reload-muse")?.addEventListener("click", () => {
    void runAction(() => api.reloadActiveMuse());
  });
  document.getElementById("btn-muse-back")?.addEventListener("click", () => {
    void runAction(() => api.navigateActiveMuse("back"));
  });
  document.getElementById("btn-muse-forward")?.addEventListener("click", () => {
    void runAction(() => api.navigateActiveMuse("forward"));
  });
  document.getElementById("btn-muse-home")?.addEventListener("click", () => {
    void runAction(() => api.navigateActiveMuse("home"));
  });
  document.getElementById("btn-muse-copy-url")?.addEventListener("click", () => {
    void runAction(() => api.copyActiveMuseUrl());
  });
  document.getElementById("btn-switch-video-ready")?.addEventListener("click", (e) => {
    const targetId = (e.currentTarget as HTMLElement)?.dataset.targetAccount;
    if (targetId) {
      void runAction(() => api.selectAccount(targetId));
    }
  });
  document.getElementById("btn-switch-best-quota")?.addEventListener("click", () => {
    void runAction(() => api.switchToBestQuotaAccount());
  });
  document.getElementById("btn-continue-best")?.addEventListener("click", () => {
    void runAction(() => api.continueConversationOnBestAccount());
  });
  document.querySelectorAll<HTMLElement>("[data-run-prompt]").forEach((el) => {
    el.onclick = (e) => {
      const qp = (snapshot?.quickPrompts || []).find((p) => p.id === el.dataset.runPrompt);
      if (!qp) return;
      const autoSend = (e as MouseEvent).shiftKey;
      const content = localizeBuiltinQuickPromptContentForRu(qp);
      const label = localizeBuiltinQuickPromptLabelForRu(qp);
      if (isSplitViewActive() && splitDualSend && snapshot?.activeAccountId && splitSecondaryAccountId) {
        const leftId = snapshot.activeAccountId;
        const rightId = splitSecondaryAccountId;
        void runAction(async () => {
          const [r1, r2] = await Promise.all([
            api.injectTextToAccount(leftId, content, autoSend),
            api.injectTextToAccount(rightId, content, autoSend),
          ]);
          if (!r1.ok && !r2.ok) throw new Error(r1.error || r2.error || "注入失败");
        }, autoSend ? `已向左右双号发送「${label}」` : `已将「${label}」同步填入左右双号`);
        return;
      }
      void runAction(async () => {
        const res = await api.injectTextToActiveMuse(content, autoSend);
        if (!res.ok) throw new Error(res.error || "注入失败");
      }, autoSend ? `已发送「${label}」` : `已填入「${label}」到 Muse 输入框`);
    };
  });
  document.getElementById("btn-manage-prompts")?.addEventListener("click", () => {
    void openModal({ kind: "quick_prompts", editingId: null, label: "", content: "" });
  });
  document.getElementById("btn-refresh-cur-quota")?.addEventListener("click", () => {
    if (snapshot?.activeAccountId) void runAction(() => api.refreshAccountQuota(snapshot!.activeAccountId!));
  });
  document.getElementById("btn-open-spaces")?.addEventListener("click", () => {
    if (snapshot?.activeAccountId) void runAction(() => api.openMuseSpaces(snapshot!.activeAccountId!));
  });
  document.getElementById("btn-handoff-space")?.addEventListener("click", () => {
    void openSharedSpacesModal(null);
  });
  document.getElementById("btn-group-bind-space")?.addEventListener("click", () => {
    const g = getActiveGroup();
    if (g) void openSharedSpacesModal(g.id);
  });
  document.getElementById("btn-export-md")?.addEventListener("click", () => {
    void runAction(() => api.exportActiveConversation());
  });
  document.getElementById("quick-inject-skill")?.addEventListener("change", (e) => {
    const sel = e.target as HTMLSelectElement;
    const sk = snapshot?.skills.find((s) => s.id === sel.value);
    sel.value = "";
    if (!sk) return;
    const content = localizeBuiltinSkillContentForRu(sk);
    const name = localizeBuiltinSkillNameForRu(sk);
    if (isSplitViewActive() && splitDualSend && snapshot?.activeAccountId && splitSecondaryAccountId) {
      const leftId = snapshot.activeAccountId;
      const rightId = splitSecondaryAccountId;
      void runAction(async () => {
        const [r1, r2] = await Promise.all([
          api.injectTextToAccount(leftId, content, false),
          api.injectTextToAccount(rightId, content, false),
        ]);
        if (!r1.ok && !r2.ok) throw new Error(r1.error || r2.error || "注入失败");
      }, `已将技能「${name}」同步填入左右双号`);
      return;
    }
    void runAction(async () => {
      const res = await api.injectTextToActiveMuse(content, false);
      if (!res.ok) throw new Error(res.error || "注入失败");
    }, `已将技能「${name}」填入 Muse 输入框`);
  });

  document.getElementById("btn-empty-group")?.addEventListener("click", () => void openCreateGroupModal());
  document.querySelectorAll<HTMLElement>("[data-empty-tpl]").forEach((el) => {
    el.onclick = () => {
      const tpl = GROUP_SCENARIO_TEMPLATES.find((t) => t.id === el.dataset.emptyTpl);
      void openCreateGroupModal(tpl);
    };
  });
  document.querySelectorAll<HTMLElement>("[data-starter-prompt]").forEach((el) => {
    el.onclick = () => {
      const text = el.dataset.starterPrompt || "";
      if (text) applyGroupStarterPrompt(text);
    };
  });
  document.querySelectorAll<HTMLElement>("[data-apply-live-tpl]").forEach((el) => {
    el.onclick = () => {
      const g = getActiveGroup();
      const tpl = GROUP_SCENARIO_TEMPLATES.find((t) => t.id === el.dataset.applyLiveTpl);
      if (!g || !tpl) return;
      void runAction(async () => {
        await api.updateGroupWorkflow(g.id, tpl.workflowMode, g.maxRelayHops || 2);
        await api.updateGroupKnowledge({
          groupId: g.id,
          sharedContext: tpl.sharedContext,
          sharedSkills: g.sharedSkills,
          memberRoles: applyGroupTemplateToMembers(tpl, g.members),
        });
      }, bi(`已套用模板「${tpl.nameZh}」（指挥官模式与角色分工已就绪）`, `Applied "${tpl.nameEn}" template`));
    };
  });

  document.getElementById("btn-manage-ext")?.addEventListener("click", () => {
    void openModal({
      kind: "external_agents",
      editingId: null,
      agentKind: "openai_api",
      name: "",
      baseUrl: "https://api.openai.com/v1",
      apiKey: "",
      model: "gpt-4o",
      command: "claude",
      args: "-p",
      workdir: "",
    });
  });

  document.querySelectorAll<HTMLElement>("[data-select-group]").forEach((el) => {
    el.onclick = () => {
      selectedGroupTargets = [];
      selectedAutoChannels = [];
      groupSearchQuery = "";
      void runAction(() => api.selectGroupChat(el.dataset.selectGroup!));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-edit-group]").forEach((el) => {
    el.onclick = () => {
      const g = snapshot?.groupChats.find((x) => x.id === el.dataset.editGroup);
      if (!g) return;
      const rolesMap: Record<string, string> = {};
      for (const r of g.memberRoles) rolesMap[memberId(r.member)] = r.role;
      void openModal({
        kind: "group",
        editingId: g.id,
        name: g.name,
        members: [...g.members],
        memberRoles: rolesMap,
        rolesDirty: false,
      });
    };
  });

  document.querySelectorAll<HTMLElement>("[data-delete-group]").forEach((el) => {
    el.onclick = () => {
      if (!confirm("确定删除该群聊？")) return;
      const gid = el.dataset.deleteGroup!;
      groupDraftByGroup.delete(gid);
      if (snapshot?.activeGroupId === gid) groupSearchQuery = "";
      groupDraftVersionByGroup.delete(gid);
      bumpGroupAttachmentEpoch(gid);
      groupAttachmentsByGroup.delete(gid);
      groupCompressingCountByGroup.delete(gid);
      groupQuoteByGroup.delete(gid);
      groupRoundsByGroup.delete(gid);
      setGroupBoundSpace(gid, null);
      selectedGroupTargets = [];
      selectedAutoChannels = [];
      void runAction(() => api.deleteGroupChat(gid));
    };
  });

  document.getElementById("btn-group-knowledge")?.addEventListener("click", () => {
    const g = getActiveGroup();
    if (!g) return;
    const roles: Record<string, string> = {};
    for (const r of g.memberRoles) roles[memberId(r.member)] = r.role;
    void openModal({
      kind: "group_knowledge",
      groupId: g.id,
      tab: "context",
      sharedContext: g.sharedContext,
      sharedSkills: g.sharedSkills.map((s) => ({ ...s })),
      memberRoles: roles,
    });
  });

  document.getElementById("btn-group-pin-round")?.addEventListener("click", () => {
    const g = getActiveGroup();
    if (g) void runAction(() => api.pinLatestRoundConclusion(g.id));
  });

  document.getElementById("btn-group-compare-view")?.addEventListener("click", () => {
    groupCompareView = !groupCompareView;
    try { localStorage.setItem("muse_group_compare_view", groupCompareView ? "1" : "0"); } catch {}
    lastRenderedShellHtml = "";
    render();
  });

  document.getElementById("btn-group-export-md")?.addEventListener("click", () => {
    const g = getActiveGroup();
    if (!g) return;
    const md = exportGroupChatToMarkdown(g, { redact: true });
    const safeName = `${(g.name || "group-chat").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 48)}.md`;
    void (async () => {
      let copied = false;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(md);
          copied = true;
        }
      } catch {}
      try {
        const res = await api.saveGroupMarkdown(md, safeName);
        if (res?.savedPath) {
          showToast(
            bi(
              copied ? `已保存 Markdown 至 ${res.savedPath}（并复制剪贴板）` : `已保存 Markdown 至 ${res.savedPath}`,
              copied ? `Saved Markdown to ${res.savedPath} (& copied)` : `Saved Markdown to ${res.savedPath}`
            )
          );
        } else if (copied) {
          showToast(bi("已脱敏复制完整 Markdown 到剪贴板", "Copied redacted Markdown to clipboard"));
        }
      } catch (err) {
        if (copied) {
          showToast(bi("已脱敏复制完整 Markdown 到剪贴板", "Copied redacted Markdown to clipboard"));
        } else {
          showToast(bi(`导出失败：${err instanceof Error ? err.message : String(err)}`, `Export failed`), true);
        }
      }
    })();
  });

  document.getElementById("btn-group-compact")?.addEventListener("click", () => {
    const g = getActiveGroup();
    if (!g || g.messages.length < 2) return;
    if (compactingGroupIds.has(g.id)) return;
    const isGenerating = g.messages.some(
      (m) => m.role === "assistant" && (m.status === "queued" || m.status === "sending" || m.status === "streaming")
    );
    if (isGenerating) {
      showToast(bi("请等待当前生成完成或先停止后再压缩历史", "Wait for generation to finish or stop first before compacting"), true);
      return;
    }
    const summary = buildCompactHistorySummary(g.messages);
    if (!summary) {
      showToast(bi("当前暂无可压缩的有效回复", "No completed replies to compact"), true);
      return;
    }
    const ok = window.confirm(
      bi(
        `将把当前 ${g.messages.length} 条历史压缩为摘要写入「共享上下文」，并清空当前消息流以保持轻快。是否继续？`,
        `Compact ${g.messages.length} messages into Shared Context and clear the feed to keep the room fast?`
      )
    );
    if (!ok) return;
    const prevContext = g.sharedContext;
    const prevSkills = g.sharedSkills;
    const prevRoles = g.memberRoles;
    const msgIdsToClear = g.messages.map((m) => m.id);
    compactingGroupIds.add(g.id);
    void runAction(async () => {
      let appended = false;
      try {
        await api.appendGroupSharedContext(g.id, summary);
        appended = true;
        bumpGroupAttachmentEpoch(g.id);
        groupAttachmentsByGroup.delete(g.id);
        groupQuoteByGroup.delete(g.id);
        await api.startGroupNewTopic(g.id, true);
        for (const id of msgIdsToClear) adoptedGroupMsgIds.delete(id);
        groupSearchQuery = "";
        showToast(bi("已压缩历史至共享上下文并开启清爽新流", "Compacted history into Shared Context"));
      } catch (err) {
        if (appended) {
          try {
            await api.updateGroupKnowledge({
              groupId: g.id,
              sharedContext: prevContext,
              sharedSkills: prevSkills,
              memberRoles: prevRoles,
            });
          } catch {}
        }
        throw err;
      } finally {
        compactingGroupIds.delete(g.id);
      }
    });
  });

  const groupSearchEl = document.getElementById("group-search-input") as HTMLInputElement | null;
  if (groupSearchEl) {
    if (document.activeElement !== groupSearchEl && groupSearchEl.value !== groupSearchQuery) {
      groupSearchEl.value = groupSearchQuery;
    }
    groupSearchEl.addEventListener("compositionstart", () => {
      groupSearchComposing = true;
    });
    groupSearchEl.addEventListener("compositionend", () => {
      groupSearchComposing = false;
      groupSearchQuery = groupSearchEl.value;
      render();
    });
    groupSearchEl.addEventListener("input", () => {
      if (groupSearchComposing) return;
      groupSearchQuery = groupSearchEl.value;
      render();
    });
  }

  const handleStopGroup = () => {
    const g = getActiveGroup();
    if (g) void runAction(() => api.stopGroupGeneration(g.id));
  };
  document.getElementById("btn-group-stop")?.addEventListener("click", handleStopGroup);
  document.getElementById("btn-group-stop-inline")?.addEventListener("click", handleStopGroup);

  document.getElementById("btn-group-share-img")?.addEventListener("click", () => {
    const g = getActiveGroup();
    if (!g) return;
    void openModal({
      kind: "group_share",
      groupId: g.id,
      scope: "latest_round",
      theme: isDarkThemeActive() ? "dark" : "light",
      redactEmails: true,
      previewDataUrl: "",
      rendering: true,
      error: "",
      renderSeq: 0,
      stats: null,
    }).then(() => void refreshGroupSharePreview());
  });

  document.querySelectorAll<HTMLElement>("[data-set-rounds]").forEach((el) => {
    el.onclick = () => {
      const g = getActiveGroup();
      if (!g) return;
      const n = Math.max(1, Math.min(5, Number(el.dataset.setRounds) || 1));
      groupRoundsByGroup.set(g.id, n);
      render();
    };
  });

  document.getElementById("btn-clear-quote")?.addEventListener("click", () => {
    const g = getActiveGroup();
    if (!g) return;
    groupQuoteByGroup.delete(g.id);
    lastRenderedShellHtml = "";
    render();
  });

  document.querySelectorAll<HTMLElement>("[data-rm-att]").forEach((el) => {
    el.onclick = () => {
      const g = getActiveGroup();
      if (!g) return;
      const next = getGroupAttachments(g.id).filter((a) => a.id !== el.dataset.rmAtt);
      if (next.length === 0) groupAttachmentsByGroup.delete(g.id);
      else groupAttachmentsByGroup.set(g.id, next);
      lastRenderedShellHtml = "";
      render();
    };
  });

  const imgInput = document.getElementById("group-img-input") as HTMLInputElement | null;
  document.getElementById("btn-group-pick-img")?.addEventListener("click", () => {
    imgInput?.click();
  });
  imgInput?.addEventListener("change", () => {
    const g = getActiveGroup();
    if (g && imgInput.files && imgInput.files.length > 0) {
      void addImageFilesToGroup(g.id, imgInput.files);
      imgInput.value = "";
    }
  });

  const dropComposer = document.getElementById("group-composer-drop");
  if (dropComposer) {
    dropComposer.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropComposer.classList.add("drag-over");
    });
    dropComposer.addEventListener("dragleave", () => {
      dropComposer.classList.remove("drag-over");
    });
    dropComposer.addEventListener("drop", (e) => {
      e.preventDefault();
      dropComposer.classList.remove("drag-over");
      const g = getActiveGroup();
      if (g && e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        void addImageFilesToGroup(g.id, e.dataTransfer.files);
      }
    });
  }

  document.getElementById("btn-group-warmup-cold")?.addEventListener("click", (ev) => {
    const rawIds = (ev.currentTarget as HTMLElement | null)?.dataset.coldIds || "";
    const ids = rawIds.split(",").map((s) => s.trim()).filter(Boolean);
    if (!ids.length || warmupInProgress) return;
    warmupInProgress = true;
    render();
    void runAction(async () => {
      try {
        const res = await api.warmupAccounts(ids);
        const skipped = Array.isArray((res as { skippedSameProxy?: string[] }).skippedSameProxy)
          ? (res as { skippedSameProxy?: string[] }).skippedSameProxy!.length
          : 0;
        const skipNote = skipped > 0 ? bi(`（${skipped} 个因同代理并发上限跳过）`, ` (${skipped} skipped by same-proxy limit)`) : "";
        showToast(bi(`已预热本群 ${res.warmedCount} 个账号容器${skipNote}`, `Warmed ${res.warmedCount} group account(s)${skipNote}`));
      } finally {
        warmupInProgress = false;
        render();
      }
    });
  });

  document.getElementById("btn-group-new-topic")?.addEventListener("click", () => {
    const g = getActiveGroup();
    if (!g) return;
    const keep = confirm("开启新话题：点击「确定」保留共享上下文，点击「取消」同时清空共享上下文。");
    bumpGroupAttachmentEpoch(g.id);
    groupAttachmentsByGroup.delete(g.id);
    groupQuoteByGroup.delete(g.id);
    groupSearchQuery = "";
    void runAction(() => api.startGroupNewTopic(g.id, keep));
  });

  document.querySelectorAll<HTMLElement>("[data-wf-mode]").forEach((el) => {
    el.onclick = () => {
      const g = getActiveGroup();
      if (!g) return;
      void runAction(() =>
        api.updateGroupWorkflow(g.id, el.dataset.wfMode as GroupWorkflowMode, g.maxRelayHops)
      );
    };
  });

  document.querySelectorAll<HTMLElement>("[data-wf-hops]").forEach((el) => {
    el.onclick = () => {
      const g = getActiveGroup();
      if (!g) return;
      void runAction(() =>
        api.updateGroupWorkflow(g.id, g.workflowMode, Number(el.dataset.wfHops))
      );
    };
  });

  document.getElementById("chip-target-all")?.addEventListener("click", () => {
    selectedGroupTargets = [];
    selectedAutoChannels = [];
    render();
  });

  document.querySelectorAll<HTMLElement>("[data-auto-channel]").forEach((el) => {
    el.onclick = () => {
      const ch = el.dataset.autoChannel as MemberKind;
      selectedAutoChannels = selectedAutoChannels.includes(ch)
        ? selectedAutoChannels.filter((x) => x !== ch)
        : [...selectedAutoChannels, ch];
      render();
    };
  });

  document.querySelectorAll<HTMLElement>("[data-toggle-target]").forEach((el) => {
    el.onclick = () => {
      const [kind, id] = el.dataset.toggleTarget!.split(":") as [MemberKind, string];
      const key: MemberKey = { kind, id };
      const exists = selectedGroupTargets.some((t) => memberId(t) === memberId(key));
      selectedGroupTargets = exists
        ? selectedGroupTargets.filter((t) => memberId(t) !== memberId(key))
        : [...selectedGroupTargets, key];
      render();
    };
  });

  const groupInput = document.getElementById("group-input") as HTMLTextAreaElement | null;
  if (groupInput) {
    groupInput.addEventListener("input", () => {
      const g = getActiveGroup();
      if (g) setGroupDraft(g.id, groupInput.value);
    });
    groupInput.addEventListener("paste", (e) => {
      const g = getActiveGroup();
      const items = e.clipboardData?.items;
      if (!g || !items) return;
      const files: File[] = [];
      for (const item of Array.from(items)) {
        if (item.kind === "file" && item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        void addImageFilesToGroup(g.id, files);
      }
    });
    groupInput.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        document.getElementById("btn-group-send")?.click();
      }
    });
  }

  document.getElementById("btn-group-send")?.addEventListener("click", () => {
    const g = getActiveGroup();
    if (!g || groupSendInFlightByGroup.has(g.id)) return;
    const gid = g.id;
    if (isGroupCompressingImages(gid)) {
      showToast(bi("图片正在压缩，请稍候片刻再发送", "Images are still compressing — please wait a moment"), true);
      return;
    }
    const rawText = getGroupDraft(gid).trim();
    const pendingAtts = [...getGroupAttachments(gid)];
    const pendingQuote = groupQuoteByGroup.get(gid) || null;
    const rounds = getGroupRounds(gid);
    if (!rawText && pendingAtts.length === 0) return;
    const text =
      rawText && groupIsolateMemory
        ? wrapGroupMemoryIsolationPrompt(rawText, resolveLang(languagePref))
        : rawText;
    // Clear draft, attachments & quote immediately and bump epoch so in-flight compressions can never resurrect sent images
    const clearedVersion = setGroupDraft(gid, "");
    const sentEpoch = bumpGroupAttachmentEpoch(gid);
    groupAttachmentsByGroup.delete(gid);
    groupQuoteByGroup.delete(gid);
    groupSendInFlightByGroup.add(gid);
    // Render through normal pipeline (not raw DOM mutation) so lastRenderedShellHtml always stays in sync
    render();
    void (async () => {
      try {
        const videoCds = loadVideoCooldowns();
        const cooldownAccountIds = Object.keys(videoCds).filter((id) =>
          isVideoCooldownActive(id, videoCds)
        );
        await api.sendGroupMessage({
          groupId: gid,
          content: text,
          targetMembers: selectedGroupTargets.length > 0 ? selectedGroupTargets : undefined,
          autoChannels: selectedAutoChannels.length > 0 ? selectedAutoChannels : undefined,
          attachments: pendingAtts.length > 0 ? pendingAtts : undefined,
          quote: pendingQuote || undefined,
          discussionRounds: rounds > 1 ? rounds : undefined,
          cooldownAccountIds,
        });
      } catch (err) {
        // Restore failed draft only if the user hasn't started typing a newer draft in this group
        if (getGroupDraftVersion(gid) === clearedVersion && !getGroupDraft(gid).trim()) {
          setGroupDraft(gid, rawText);
        }
        if (
          pendingAtts.length > 0 &&
          getGroupAttachmentEpoch(gid) === sentEpoch &&
          getGroupAttachments(gid).length === 0
        ) {
          groupAttachmentsByGroup.set(gid, pendingAtts);
        }
        if (pendingQuote && !groupQuoteByGroup.has(gid)) {
          groupQuoteByGroup.set(gid, pendingQuote);
        }
        showToast(err instanceof Error ? err.message : String(err), true);
      } finally {
        groupSendInFlightByGroup.delete(gid);
        lastRenderedShellHtml = "";
        render();
      }
    })();
  });

  bindGroupFeedEvents();

  document.querySelectorAll<HTMLElement>("[data-sp-tab]").forEach((el) => {
    el.onclick = () => {
      skillsTab = el.dataset.spTab as "skills" | "plugins" | "sync_hub";
      render();
    };
  });

  document.getElementById("cap-source-select")?.addEventListener("change", (e) => {
    capSourceAccountId = (e.target as HTMLSelectElement).value;
    render();
  });
  document.getElementById("cap-target-select")?.addEventListener("change", (e) => {
    capTargetAccountId = (e.target as HTMLSelectElement).value;
    render();
  });
  document.getElementById("btn-cap-toggle-paste")?.addEventListener("click", () => {
    capPasteOpen = !capPasteOpen;
    render();
  });
  document.getElementById("cap-paste-textarea")?.addEventListener("input", (e) => {
    capPasteText = (e.target as HTMLTextAreaElement).value;
  });
  document.getElementById("btn-cap-send-audit")?.addEventListener("click", () => {
    const srcId =
      (document.getElementById("cap-source-select") as HTMLSelectElement | null)?.value ||
      snapshot?.activeAccountId ||
      snapshot?.accounts[0]?.id;
    if (!srcId) return;
    capSourceAccountId = srcId;
    const prompt = buildAuditCapabilitiesPrompt(resolveLang(languagePref));
    void runAction(async () => {
      await api.selectAccount(srcId);
      const res = await api.injectTextToActiveMuse(prompt, true);
      if (!res.ok) throw new Error(res.error || bi("发送盘点指令失败，请先打开该账号", "Failed to send audit prompt"));
    }, bi("已发送能力盘点指令，等 Muse 回复后回到「跨号能力同步」点击「读取回复并入库」", "Audit prompt sent. Click 'Import Latest Reply' once Muse finishes."));
  });
  document.getElementById("btn-cap-read-reply")?.addEventListener("click", () => {
    const srcId =
      (document.getElementById("cap-source-select") as HTMLSelectElement | null)?.value ||
      snapshot?.activeAccountId ||
      snapshot?.accounts[0]?.id;
    if (!srcId) return;
    const srcAcc = snapshot?.accounts.find((a) => a.id === srcId);
    void runAction(async () => {
      if (snapshot?.activeAccountId !== srcId) {
        await api.selectAccount(srcId);
      }
      const res = await api.readActiveMuseLatestReply();
      if (!res.ok || !res.text) {
        throw new Error(bi("未读取到回复内容，可展开「手动粘贴 JSON」导入", "Could not read latest reply. You can paste JSON manually."));
      }
      const items = parseCapabilitiesReply(res.text, srcId, srcAcc?.alias || "Muse");
      if (items.length === 0) {
        throw new Error(bi("回复中未解析到有效 JSON 能力列表，请确认 Muse 已回复完毕", "No valid Skill/MCP JSON array found in latest reply."));
      }
      const n = mergeSharedCapabilities(items);
      showToast(bi(`已从「${srcAcc?.alias || "Muse"}」收录 ${n} 项能力`, `Imported ${n} capabilities from ${srcAcc?.alias || "Muse"}`));
      render();
    });
  });
  document.getElementById("btn-cap-import-pasted")?.addEventListener("click", () => {
    const srcId =
      (document.getElementById("cap-source-select") as HTMLSelectElement | null)?.value ||
      snapshot?.activeAccountId ||
      snapshot?.accounts[0]?.id ||
      "manual";
    const srcAcc = snapshot?.accounts.find((a) => a.id === srcId);
    const items = parseCapabilitiesReply(capPasteText, srcId, srcAcc?.alias || "Muse");
    if (items.length === 0) {
      showToast(bi("未解析到有效 JSON 数组，请检查格式", "No valid JSON array found"), true);
      return;
    }
    const n = mergeSharedCapabilities(items);
    capPasteText = "";
    capPasteOpen = false;
    showToast(bi(`已收录 ${n} 项共享能力`, `Imported ${n} shared capabilities`));
    render();
  });
  document.getElementById("btn-cap-batch-sync")?.addEventListener("click", () => {
    const targetId =
      (document.getElementById("cap-target-select") as HTMLSelectElement | null)?.value ||
      capTargetAccountId;
    if (!targetId) return;
    const unsynced = sharedCapabilities.filter((c) => !c.syncedAccountIds.includes(targetId));
    if (unsynced.length === 0) return;
    const prompt = buildBatchImportCapabilitiesPrompt(unsynced, resolveLang(languagePref));
    void runAction(async () => {
      await api.selectAccount(targetId);
      const res = await api.injectTextToActiveMuse(prompt, false);
      if (!res.ok) throw new Error(res.error || bi("填入同步指令失败", "Failed to fill sync prompt"));
      for (const item of unsynced) {
        if (!item.syncedAccountIds.includes(targetId)) item.syncedAccountIds.push(targetId);
      }
      saveSharedCapabilities();
    }, bi(`已将 ${unsynced.length} 项能力同步指令填入目标账号输入框，确认后发送即可`, `Filled ${unsynced.length} capabilities into target account composer`));
  });
  document.querySelectorAll<HTMLElement>("[data-sync-one-cap]").forEach((el) => {
    el.onclick = () => {
      const cap = sharedCapabilities.find((c) => c.id === el.dataset.syncOneCap);
      const targetId =
        (document.getElementById("cap-target-select") as HTMLSelectElement | null)?.value ||
        capTargetAccountId ||
        snapshot?.accounts.find((a) => a.id !== cap?.sourceAccountId)?.id;
      if (!cap || !targetId) return;
      const prompt = buildBatchImportCapabilitiesPrompt([cap], resolveLang(languagePref));
      void runAction(async () => {
        await api.selectAccount(targetId);
        const res = await api.injectTextToActiveMuse(prompt, false);
        if (!res.ok) throw new Error(res.error || bi("填入同步指令失败", "Failed to fill sync prompt"));
        if (!cap.syncedAccountIds.includes(targetId)) cap.syncedAccountIds.push(targetId);
        saveSharedCapabilities();
      }, bi(`已将「${cap.name}」同步指令填入目标账号输入框`, `Filled '${cap.name}' sync prompt into target account`));
    };
  });
  document.querySelectorAll<HTMLElement>("[data-delete-cap]").forEach((el) => {
    el.onclick = () => {
      sharedCapabilities = sharedCapabilities.filter((c) => c.id !== el.dataset.deleteCap);
      saveSharedCapabilities();
      render();
    };
  });

  document.getElementById("skill-search-input")?.addEventListener("input", (e) => {
    skillSearch = (e.target as HTMLInputElement).value;
    render();
    const inp = document.getElementById("skill-search-input") as HTMLInputElement | null;
    if (inp) {
      inp.focus();
      inp.setSelectionRange(skillSearch.length, skillSearch.length);
    }
  });

  document.getElementById("btn-new-skill")?.addEventListener("click", () => void openNewSkillModal());
  document.getElementById("btn-import-skill-md")?.addEventListener("click", () => {
    void runAction(() => api.importSkillMarkdownFiles());
  });
  document.getElementById("btn-scan-skill-dir")?.addEventListener("click", () => {
    void runAction(() => api.scanLocalSkillsFolder());
  });

  const openInstallPlugin = () => openModal({ kind: "plugin_install", rawJson: "" });
  document.getElementById("btn-install-plugin")?.addEventListener("click", openInstallPlugin);
  document.getElementById("btn-top-install-plugin")?.addEventListener("click", openInstallPlugin);
  document.getElementById("btn-import-plugin-file")?.addEventListener("click", () => {
    void runAction(() => api.importPluginJsonFile());
  });

  document.querySelectorAll<HTMLElement>("[data-add-preset-skill]").forEach((el) => {
    el.onclick = () => {
      const preset = BUILTIN_SKILL_PRESETS[Number(el.dataset.addPresetSkill)];
      if (!preset) return;
      const lang = resolvedUiLang();
      const localize = lang === "ru-RU" ? translateZhToRu : lang === "vi-VN" ? translateZhToVi : lang === "id-ID" ? translateZhToId : null;
      const toSave = localize
        ? {
            ...preset,
            name: localize(preset.name),
            description: localize(preset.description),
            category: localize(preset.category),
            content: localize(preset.content),
          }
        : preset;
      void runAction(() => api.upsertSkill(toSave), `已添加预设技能「${toSave.name}」`);
    };
  });

  document.querySelectorAll<HTMLInputElement>("[data-toggle-skill]").forEach((el) => {
    el.onchange = () => {
      void runAction(() => api.toggleSkill(el.dataset.toggleSkill!, el.checked));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-inject-skill]").forEach((el) => {
    el.onclick = () => {
      const sk = snapshot?.skills.find((s) => s.id === el.dataset.injectSkill);
      if (!sk) return;
      const content = localizeBuiltinSkillContentForRu(sk);
      const name = localizeBuiltinSkillNameForRu(sk);
      void runAction(async () => {
        await api.setSection("accounts");
        const res = await api.injectTextToActiveMuse(content, false);
        if (!res.ok) throw new Error(res.error || "请先选中并打开一个 Muse 账号");
      }, `已将「${name}」填入 Muse 输入框`);
    };
  });

  document.querySelectorAll<HTMLElement>("[data-attach-skill-group]").forEach((el) => {
    el.onclick = () => {
      const sel = document.getElementById("attach-target-group") as HTMLSelectElement | null;
      const gid = sel?.value || snapshot?.groupChats[0]?.id;
      if (!gid) return;
      void runAction(() => api.attachSkillToGroup(el.dataset.attachSkillGroup!, gid));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-export-skill]").forEach((el) => {
    el.onclick = () => {
      void runAction(() => api.exportSkillMarkdown(el.dataset.exportSkill!));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-edit-skill]").forEach((el) => {
    el.onclick = () => {
      const sk = snapshot?.skills.find((s) => s.id === el.dataset.editSkill);
      if (!sk) return;
      void openModal({
        kind: "skill_editor",
        editingId: sk.id,
        name: sk.name,
        slug: sk.slug,
        description: sk.description,
        category: sk.category,
        scope: sk.scope,
        content: sk.content,
      });
    };
  });

  document.querySelectorAll<HTMLElement>("[data-delete-skill]").forEach((el) => {
    el.onclick = () => {
      if (!confirm("确定删除该 Skill？")) return;
      void runAction(() => api.deleteSkill(el.dataset.deleteSkill!));
    };
  });

  document.querySelectorAll<HTMLInputElement>("[data-toggle-plugin]").forEach((el) => {
    el.onchange = () => {
      void runAction(() => api.togglePlugin(el.dataset.togglePlugin!, el.checked));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-config-plugin]").forEach((el) => {
    el.onclick = () => {
      const pl = snapshot?.plugins.find((p) => p.id === el.dataset.configPlugin);
      if (!pl) return;
      void openModal({
        kind: "plugin_config",
        pluginId: pl.id,
        customCss: pl.customCss || "",
        extraDanger: String(pl.config?.extraDangerKeywords ?? ""),
        cooldownMs: Number(pl.config?.cooldownMs ?? 4000),
        preferAlwaysAllow: pl.config?.preferSingleAllow === false,
        allowAllPermissions: pl.config?.allowAllPermissions === true,
        intervalMins: Number(pl.config?.intervalMins ?? snapshot?.settings.silentSyncIntervalMins ?? 15),
      });
    };
  });

  document.querySelectorAll<HTMLElement>("[data-export-plugin]").forEach((el) => {
    el.onclick = () => {
      void runAction(() => api.exportPluginJson(el.dataset.exportPlugin!));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-delete-plugin]").forEach((el) => {
    el.onclick = () => {
      if (!confirm("确定卸载该自定义插件及其附带技能？")) return;
      void runAction(() => api.deletePlugin(el.dataset.deletePlugin!));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-run-wh-plugin]").forEach((el) => {
    el.onclick = () => {
      const pid = el.dataset.runWhPlugin || "";
      const wid = el.dataset.runWhId || "";
      const row = el.closest(".field-row");
      const inp = row?.querySelector<HTMLInputElement>("input[data-wh-plugin-id]") ?? null;
      void runAction(() => api.runPluginWebhook(pid, wid, inp?.value || ""));
    };
  });

  const syncPassInp = document.getElementById("sync-passphrase") as HTMLInputElement | null;
  if (syncPassInp) {
    syncPassInp.addEventListener("input", () => {
      syncPassphrase = syncPassInp.value;
    });
  }
  const readSyncPassphrase = (): string => {
    const inp = document.getElementById("sync-passphrase") as HTMLInputElement | null;
    if (inp) syncPassphrase = inp.value;
    return syncPassphrase;
  };
  const readWebDavForm = () => {
    const form = {
      url: ((document.getElementById("wd-url") as HTMLInputElement)?.value || "").trim(),
      username: ((document.getElementById("wd-user") as HTMLInputElement)?.value || "").trim(),
      password: (document.getElementById("wd-pass") as HTMLInputElement)?.value || "",
      filename: ((document.getElementById("wd-file") as HTMLInputElement)?.value || "").trim() || "muse-switcher-sync.musebackup",
    };
    webdavDraft = { ...form };
    return form;
  };
  ["wd-url", "wd-user", "wd-pass", "wd-file"].forEach((id) => {
    document.getElementById(id)?.addEventListener("input", () => {
      webdavDraft = {
        url: (document.getElementById("wd-url") as HTMLInputElement)?.value || "",
        username: (document.getElementById("wd-user") as HTMLInputElement)?.value || "",
        password: (document.getElementById("wd-pass") as HTMLInputElement)?.value || "",
        filename: (document.getElementById("wd-file") as HTMLInputElement)?.value || "",
      };
    });
  });

  document.getElementById("btn-export-backup")?.addEventListener("click", () => {
    void runAction(() => api.exportEncryptedBackup(readSyncPassphrase()));
  });
  document.getElementById("btn-import-backup")?.addEventListener("click", () => {
    void runAction(async () => {
      const snap = await api.importEncryptedBackup(readSyncPassphrase());
      webdavDraft = null;
      return snap;
    });
  });
  document.getElementById("btn-wd-test")?.addEventListener("click", () => {
    void runAction(async () => {
      const res = await api.testWebDav(readWebDavForm());
      showToast(res.message, !res.ok);
    });
  });
  document.getElementById("btn-wd-push")?.addEventListener("click", () => {
    void runAction(async () => {
      const snap = await api.pushWebDav(readWebDavForm(), readSyncPassphrase());
      webdavDraft = null;
      return snap;
    });
  });
  document.getElementById("btn-wd-pull")?.addEventListener("click", () => {
    void runAction(async () => {
      const snap = await api.pullWebDav(readWebDavForm(), readSyncPassphrase());
      webdavDraft = null;
      return snap;
    });
  });
  document.getElementById("btn-import-legacy-chrome")?.addEventListener("click", () => {
    void runAction(() => api.importLegacyChromeExport());
  });

  // Sync sub-tab switcher & Relay Vault handlers
  document.querySelectorAll<HTMLElement>("[data-sync-subtab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.syncSubtab as "backup" | "relay_vault";
      if (next && next !== syncSubTab) {
        if (next === "backup") {
          relayVaultDraftDirty = false;
          relayVaultDraft = null;
        }
        syncSubTab = next;
        render();
      }
    });
  });

  const syncVaultDraftFromDom = (forPersist = false): RelayVaultConfig => {
    const cur = getEffectiveRelayVaultConfig();
    const enabledEl = document.getElementById("rv-enabled") as HTMLInputElement | null;
    if (enabledEl) cur.enabled = enabledEl.checked;
    const localEl = document.getElementById("rv-local-path") as HTMLInputElement | null;
    if (localEl) cur.localFolderPath = forPersist ? localEl.value.trim() : localEl.value;
    const wdEl = document.getElementById("rv-webdav-subdir") as HTMLInputElement | null;
    if (wdEl) cur.webdavSubdir = forPersist ? (wdEl.value.trim() || "Muse-Relay-Vault") : wdEl.value;
    const gdNameEl = document.getElementById("rv-gd-name") as HTMLInputElement | null;
    if (gdNameEl) cur.googleDriveFolderName = forPersist ? (gdNameEl.value.trim() || "Muse-Relay-Vault") : gdNameEl.value;
    const gdIdEl = document.getElementById("rv-gd-id") as HTMLInputElement | null;
    if (gdIdEl) cur.googleDriveFolderId = forPersist ? gdIdEl.value.trim() : gdIdEl.value;
    const gdTokEl = document.getElementById("rv-gd-token") as HTMLInputElement | null;
    if (gdTokEl) cur.googleDriveAccessToken = forPersist ? gdTokEl.value.trim() : gdTokEl.value;
    const dailyEnEl = document.getElementById("rv-daily-enabled") as HTMLInputElement | null;
    if (dailyEnEl) cur.dailyBackupEnabled = dailyEnEl.checked;
    const dailyHourEl = document.getElementById("rv-daily-hour") as HTMLSelectElement | null;
    if (dailyHourEl) {
      const n = Number(dailyHourEl.value);
      cur.dailyBackupHour = Number.isFinite(n) ? Math.max(0, Math.min(23, Math.trunc(n))) : 23;
    }
    const autoRelEl = document.getElementById("rv-auto-relay") as HTMLInputElement | null;
    if (autoRelEl) cur.autoRelayEnabled = autoRelEl.checked;
    const thrEl = document.getElementById("rv-threshold") as HTMLSelectElement | null;
    if (thrEl) {
      const n = Number(thrEl.value);
      cur.relayThresholdRemainingPct = Number.isFinite(n) ? Math.max(0, Math.min(50, Math.trunc(n))) : 5;
    }
    const scanEl = document.getElementById("rv-scan-interval") as HTMLSelectElement | null;
    if (scanEl) {
      const n = Number(scanEl.value);
      cur.emergencyScanIntervalMins = Number.isFinite(n) ? Math.max(5, Math.min(240, Math.trunc(n))) : 60;
    }
    const soulEl = document.getElementById("rv-soul-text") as HTMLTextAreaElement | null;
    if (soulEl && relayVaultSoulAccountId) {
      const idx = cur.accountProfiles.findIndex((p) => p.accountId === relayVaultSoulAccountId);
      if (idx >= 0) cur.accountProfiles[idx].soulMd = soulEl.value;
      else cur.accountProfiles.push({ accountId: relayVaultSoulAccountId, soulMd: soulEl.value, lastBackupAtMs: null });
    }
    if (forPersist && snapshot?.settings.relayVault) {
      const srv = snapshot.settings.relayVault;
      cur.lastDailyBackupDate = srv.lastDailyBackupDate || "";
      const srvTs = new Map((srv.accountProfiles || []).map((p) => [p.accountId, p.lastBackupAtMs]));
      for (const p of cur.accountProfiles) {
        const sTs = srvTs.get(p.accountId);
        if (typeof sTs === "number") {
          p.lastBackupAtMs = Math.max(sTs, p.lastBackupAtMs || 0);
        }
      }
    }
    relayVaultDraft = cur;
    relayVaultDraftDirty = true;
    return cur;
  };

  const persistVaultDraft = async (cfgToSave?: RelayVaultConfig, msg?: string) => {
    const cfg = cfgToSave ?? syncVaultDraftFromDom(true);
    const res = await runAction(async () => {
      snapshot = await api.saveRelayVaultConfig(cfg);
      relayVaultDraftDirty = false;
      relayVaultDraft = null;
      if (msg) showToast(msg);
      render();
      return true;
    });
    // Only discard on failure if this was a discrete structural mutation (e.g. chain/rule click),
    // preserving unsaved text edits (soul.md / paths / tokens) so the user can fix and retry.
    if (!res && cfgToSave) {
      relayVaultDraftDirty = false;
      relayVaultDraft = null;
      render();
    }
  };

  document.querySelectorAll<HTMLElement>("[data-rv-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const cur = syncVaultDraftFromDom(false);
      const mode = btn.dataset.rvMode as RelayVaultStorageMode;
      if (mode) {
        cur.storageMode = mode;
        relayVaultDraft = cur;
        relayVaultDraftDirty = true;
        render();
      }
    });
  });

  ["rv-enabled", "rv-daily-enabled", "rv-daily-hour", "rv-auto-relay", "rv-threshold", "rv-scan-interval"].forEach((id) => {
    document.getElementById(id)?.addEventListener("change", () => {
      void persistVaultDraft();
    });
  });

  ["rv-local-path", "rv-webdav-subdir", "rv-gd-name", "rv-gd-id", "rv-gd-token", "rv-soul-text"].forEach((id) => {
    document.getElementById(id)?.addEventListener("input", () => {
      syncVaultDraftFromDom(false);
    });
  });

  document.getElementById("rv-soul-account")?.addEventListener("change", (e) => {
    syncVaultDraftFromDom(false);
    relayVaultSoulAccountId = (e.target as HTMLSelectElement).value;
    render();
  });

  document.getElementById("btn-rv-pick-folder")?.addEventListener("click", () => {
    void runAction(async () => {
      const res = await api.pickRelayVaultFolder();
      if (res.path) {
        const cur = syncVaultDraftFromDom(true);
        cur.localFolderPath = res.path;
        await persistVaultDraft(cur, bi(`已设置共享目录：${res.path}`, `Vault folder set: ${res.path}`));
      }
    });
  });

  document.getElementById("btn-rv-save")?.addEventListener("click", () => {
    void persistVaultDraft(undefined, bi("已保存共享记忆库配置", "Shared Vault settings saved"));
  });

  document.getElementById("btn-rv-backup-all")?.addEventListener("click", () => {
    void runAction(async () => {
      const cfg = syncVaultDraftFromDom(true);
      snapshot = await api.saveRelayVaultConfig(cfg);
      relayVaultDraftDirty = false;
      relayVaultDraft = null;
      const res = await api.backupRelayVaultNow(null);
      snapshot = res.snapshot;
      showToast(res.message);
      render();
    });
  });

  document.getElementById("btn-rv-backup-one")?.addEventListener("click", () => {
    void runAction(async () => {
      const cfg = syncVaultDraftFromDom(true);
      snapshot = await api.saveRelayVaultConfig(cfg);
      relayVaultDraftDirty = false;
      relayVaultDraft = null;
      const res = await api.backupRelayVaultNow(relayVaultSoulAccountId);
      snapshot = res.snapshot;
      showToast(res.message);
      render();
    });
  });

  document.getElementById("rv-peer-reader")?.addEventListener("change", (e) => {
    relayVaultPeerReaderId = (e.target as HTMLSelectElement).value;
  });
  document.getElementById("rv-peer-source")?.addEventListener("change", (e) => {
    relayVaultPeerSourceId = (e.target as HTMLSelectElement).value;
  });
  document.getElementById("btn-rv-add-peer")?.addEventListener("click", () => {
    const readerId = (document.getElementById("rv-peer-reader") as HTMLSelectElement | null)?.value || relayVaultPeerReaderId;
    const sourceId = (document.getElementById("rv-peer-source") as HTMLSelectElement | null)?.value || relayVaultPeerSourceId;
    if (!readerId || !sourceId || readerId === sourceId) {
      showToast(bi("接收账号与来源账号不能相同", "Reader and source accounts must differ"), true);
      return;
    }
    const includeSoul = (document.getElementById("rv-chk-soul") as HTMLInputElement | null)?.checked ?? true;
    const includeSkills = (document.getElementById("rv-chk-skills") as HTMLInputElement | null)?.checked ?? true;
    const includeAgents = (document.getElementById("rv-chk-agents") as HTMLInputElement | null)?.checked ?? true;
    const includeTasks = (document.getElementById("rv-chk-tasks") as HTMLInputElement | null)?.checked ?? true;
    if (!includeSoul && !includeSkills && !includeAgents && !includeTasks) {
      showToast(bi("请至少勾选一项要共享的内容（soul / skills / agents / tasks）", "Select at least one item to share"), true);
      return;
    }
    const cur = syncVaultDraftFromDom(true);
    const existingIdx = cur.peerRules.findIndex(
      (r) => r.readerAccountId === readerId && r.sourceAccountId === sourceId
    );
    const nextRules = cur.peerRules.map((r) => ({ ...r }));
    if (existingIdx >= 0) {
      nextRules[existingIdx] = {
        ...nextRules[existingIdx],
        includeSoul,
        includeSkills,
        includeAgents,
        includeTasks,
      };
    } else {
      const newRule: RelayVaultPeerRule = {
        id: `peer-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        readerAccountId: readerId,
        sourceAccountId: sourceId,
        includeSoul,
        includeSkills,
        includeAgents,
        includeTasks,
      };
      nextRules.push(newRule);
    }
    void persistVaultDraft(
      { ...cur, peerRules: nextRules },
      existingIdx >= 0
        ? bi("已更新该组账号互读规则", "Updated peer sharing rule")
        : bi("已添加账号互读共享规则", "Added peer sharing rule")
    );
  });

  document.querySelectorAll<HTMLElement>("[data-rv-peer-del]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.rvPeerDel;
      if (!id) return;
      const cur = syncVaultDraftFromDom(true);
      const nextRules = cur.peerRules.filter((r) => r.id !== id);
      void persistVaultDraft({ ...cur, peerRules: nextRules }, bi("已删除互读规则", "Removed peer rule"));
    });
  });

  document.querySelectorAll<HTMLElement>("[data-rv-peer-inject]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.rvPeerInject;
      const autoSub = btn.dataset.auto === "1";
      if (!id) return;
      void runAction(async () => {
        if (relayVaultDraftDirty) {
          snapshot = await api.saveRelayVaultConfig(syncVaultDraftFromDom(true));
          relayVaultDraftDirty = false;
          relayVaultDraft = null;
        }
        const res = await api.readPeerVaultAndInject(id, autoSub);
        snapshot = res.snapshot;
        showToast(res.message, !res.injected);
        render();
      });
    });
  });

  document.getElementById("btn-rv-chain-add")?.addEventListener("click", () => {
    const sel = document.getElementById("rv-chain-add-select") as HTMLSelectElement | null;
    const accId = sel?.value;
    if (!accId) return;
    const cur = syncVaultDraftFromDom(true);
    if (!cur.relayChainAccountIds.includes(accId)) {
      const nextChain = [...cur.relayChainAccountIds, accId];
      void persistVaultDraft({ ...cur, relayChainAccountIds: nextChain }, bi("已加入接力链", "Added to relay chain"));
    }
  });

  document.querySelectorAll<HTMLElement>("[data-rv-chain-move]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const accId = btn.dataset.rvChainMove;
      const dir = Number(btn.dataset.dir || 0);
      if (!accId || !dir) return;
      const cur = syncVaultDraftFromDom(true);
      const idx = cur.relayChainAccountIds.indexOf(accId);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= cur.relayChainAccountIds.length) return;
      const copy = [...cur.relayChainAccountIds];
      [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
      void persistVaultDraft({ ...cur, relayChainAccountIds: copy });
    });
  });

  document.querySelectorAll<HTMLElement>("[data-rv-chain-rm]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const accId = btn.dataset.rvChainRm;
      if (!accId) return;
      const cur = syncVaultDraftFromDom(true);
      const nextChain = cur.relayChainAccountIds.filter((id) => id !== accId);
      void persistVaultDraft({ ...cur, relayChainAccountIds: nextChain }, bi("已移出接力链", "Removed from relay chain"));
    });
  });

  document.getElementById("rv-manual-source")?.addEventListener("change", (e) => {
    relayVaultManualSourceId = (e.target as HTMLSelectElement).value;
  });

  document.getElementById("btn-rv-trigger-handoff")?.addEventListener("click", () => {
    const srcId = (document.getElementById("rv-manual-source") as HTMLSelectElement | null)?.value || relayVaultManualSourceId;
    if (!srcId) return;
    void runAction(async () => {
      if (relayVaultDraftDirty) {
        snapshot = await api.saveRelayVaultConfig(syncVaultDraftFromDom(true));
        relayVaultDraftDirty = false;
        relayVaultDraft = null;
      }
      const res = await api.triggerEmergencyRelay(srcId, null, "手动触发任务接力");
      snapshot = res.snapshot;
      showToast(res.message, !res.dispatched);
      render();
    });
  });

  document.getElementById("btn-rv-scan-now")?.addEventListener("click", () => {
    void runAction(async () => {
      if (relayVaultDraftDirty) {
        snapshot = await api.saveRelayVaultConfig(syncVaultDraftFromDom(true));
        relayVaultDraftDirty = false;
        relayVaultDraft = null;
      }
      const res = await api.scanEmergencyHandoffNow(true);
      snapshot = res.snapshot;
      showToast(res.message);
      render();
    });
  });

  document.getElementById("btn-apply-safe-preset")?.addEventListener("click", () => {
    void runAction(async () => {
      await api.updateSettings(SAFE_LOW_FREQ_PRESET_PATCH);
      showToast(
        bi(
          "已应用稳妥低频保护预设（预热上限 1 · 后台休眠 · 关闭静默轮询 · 同 IP 强警示）",
          "Applied Safe Low-Freq preset (warm limit 1, bg sleep on, polling off, strict IP alerts)"
        )
      );
    });
  });

  document.getElementById("set-auto-updates")?.addEventListener("change", (e) => {
    void runAction(() => api.updateSettings({ autoCheckUpdates: (e.target as HTMLInputElement).checked }));
  });
  document.getElementById("set-auto-approve")?.addEventListener("change", (e) => {
    void runAction(() => api.updateSettings({ autoApprove: (e.target as HTMLInputElement).checked }));
  });
  document.getElementById("set-auto-approve-mode")?.addEventListener("change", (e) => {
    const preferSingleAllow = (e.target as HTMLSelectElement).value !== "always";
    void runAction(() => api.updatePluginConfig("builtin-auto-approve", { preferSingleAllow }));
  });
  document.getElementById("set-same-proxy-limit")?.addEventListener("change", (e) => {
    const val = Number((e.target as HTMLSelectElement).value);
    void runAction(() =>
      api.updateSettings({
        sameProxyWarmLimit: val,
        isolateSameProxyKeepAlive: val <= 1,
      })
    );
  });
  document.getElementById("set-proxy-conflict-mode")?.addEventListener("change", (e) => {
    const raw = (e.target as HTMLSelectElement).value;
    const mode: ProxyConflictAlertMode = raw === "strict" || raw === "off" ? raw : "soft";
    void runAction(() => api.updateSettings({ proxyConflictAlertMode: mode }));
  });
  document.getElementById("set-pause-bg-conns")?.addEventListener("change", (e) => {
    void runAction(() =>
      api.updateSettings({ pauseBackgroundConnections: (e.target as HTMLInputElement).checked })
    );
  });
  document.getElementById("btn-free-bg-memory")?.addEventListener("click", () => {
    void runAction(async () => {
      const res = await api.freeBackgroundMemory();
      showToast(
        res.freed > 0
          ? `已释放 ${res.freed} 个后台容器内存`
          : "暂无可释放的后台容器"
      );
    });
  });
  document.getElementById("set-desktop-notify")?.addEventListener("change", (e) => {
    void runAction(() =>
      api.updateSettings({ desktopNotifications: (e.target as HTMLInputElement).checked })
    );
  });
  document.getElementById("btn-test-desktop-notify")?.addEventListener("click", () => {
    void runAction(async () => {
      const res = await api.sendTestNotification();
      if (res?.ok) {
        showToast(bi("已发送测试系统通知，请留意系统通知中心", "Test desktop notification sent"));
      } else {
        showToast(res?.error || bi("发送测试通知失败，请检查系统通知权限", "Failed to send test notification"));
      }
    });
  });
  document.getElementById("set-tray")?.addEventListener("change", (e) => {
    void runAction(() => api.updateSettings({ minimizeToTray: (e.target as HTMLInputElement).checked }));
  });
  document.getElementById("set-quick-send-hotkey")?.addEventListener("keydown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
    const combo = hotkeyFromKeyboardEvent(e);
    if (!combo) {
      showToast(bi("无效或系统保留快捷键，请使用 Ctrl / Alt / ⌘ + 字母/数字/空格", "Invalid or reserved shortcut; use Ctrl/Alt/Cmd + key"), true);
      return;
    }
    void runAction(
      () => api.updateSettings({ quickSendHotkey: combo }),
      bi(`已更新全局快发快捷键为 ${formatHotkeyDisplay(combo, IS_MAC)}`, `Global hotkey updated to ${formatHotkeyDisplay(combo, IS_MAC)}`)
    );
  });
  document.getElementById("btn-reset-quick-send-hotkey")?.addEventListener("click", () => {
    void runAction(
      () => api.updateSettings({ quickSendHotkey: DEFAULT_QUICK_SEND_HOTKEY }),
      bi(`已恢复默认快捷键 ${formatHotkeyDisplay(DEFAULT_QUICK_SEND_HOTKEY, IS_MAC)}`, `Reset to ${formatHotkeyDisplay(DEFAULT_QUICK_SEND_HOTKEY, IS_MAC)}`)
    );
  });
  document.getElementById("set-sync-interval")?.addEventListener("change", (e) => {
    void runAction(() =>
      api.updateSettings({ silentSyncIntervalMins: Number((e.target as HTMLSelectElement).value) })
    );
  });
  document.getElementById("set-language")?.addEventListener("change", (e) => {
    const next = (e.target as HTMLSelectElement).value as LanguageMode;
    languagePref = next;
    saveLanguagePref(next);
    render();
  });
  document.getElementById("set-theme")?.addEventListener("change", (e) => {
    void runAction(() =>
      api.updateSettings({ theme: (e.target as HTMLSelectElement).value as "system" | "light" | "dark" })
    );
  });
  document.getElementById("set-hide-subbar")?.addEventListener("change", (e) => {
    hideAccountSubbar = (e.target as HTMLInputElement).checked;
    saveAccountBarVisibility();
    render();
    requestAnimationFrame(() => reportStageLayout());
  });
  document.getElementById("set-hide-prompt-bar")?.addEventListener("change", (e) => {
    hidePromptBar = (e.target as HTMLInputElement).checked;
    saveAccountBarVisibility();
    render();
    requestAnimationFrame(() => reportStageLayout());
  });
  document.getElementById("set-win-gpu-mode")?.addEventListener("change", (e) => {
    const mode = (e.target as HTMLSelectElement).value as "auto" | "software" | "hardware";
    void runAction(
      () => api.updateSettings({ windowsGpuMode: mode }),
      isLinuxPlatform()
        ? bi("已保存 Linux 渲染模式，请重启应用生效", "Linux rendering mode saved — restart app to apply")
        : bi("已保存 Windows 渲染模式，请重启应用生效", "Windows rendering mode saved — restart app to apply")
    );
  });
  document.getElementById("btn-pick-download-dir")?.addEventListener("click", () => {
    void runAction(async () => {
      const picked = await api.pickDownloadDir?.();
      if (!picked) return;
      const input = document.getElementById("set-download-dir") as HTMLInputElement | null;
      if (input) input.value = picked;
      await api.updateSettings({ downloadDir: picked });
      showToast(bi("已更新下载保存目录", "Download folder updated"));
    });
  });
  document.getElementById("btn-save-download-dir")?.addEventListener("click", () => {
    const val = ((document.getElementById("set-download-dir") as HTMLInputElement | null)?.value || "").trim();
    void runAction(
      () => api.updateSettings({ downloadDir: val }),
      val ? bi("已保存下载目录", "Download folder saved") : bi("已恢复系统默认下载目录", "Reset to default Downloads folder")
    );
  });
  document.getElementById("btn-reset-download-dir")?.addEventListener("click", () => {
    const input = document.getElementById("set-download-dir") as HTMLInputElement | null;
    if (input) input.value = "";
    void runAction(
      () => api.updateSettings({ downloadDir: "" }),
      bi("已恢复系统默认下载目录", "Reset to default Downloads folder")
    );
  });
  document.getElementById("btn-open-data-dir")?.addEventListener("click", () => {
    void api.openDataDir?.();
  });
  document.getElementById("btn-export-diagnostics")?.addEventListener("click", () => {
    const rootFs = parseFloat(getComputedStyle(document.documentElement).fontSize || "16") || 16;
    const report = buildRedactedDiagnostics({
      snapshot,
      display: {
        platform: navigator.platform || "unknown",
        devicePixelRatio: window.devicePixelRatio || 1,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        rootFontSizePx: rootFs,
        language: languagePref,
      },
      recentErrors: recentRuntimeErrors,
    });
    const text = JSON.stringify(report, null, 2);
    void (async () => {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        // clipboard may be unavailable in some contexts; still trigger download below
      }
      try {
        const blob = new Blob([text], { type: "application/json;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `muse-switcher-diagnostics-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch {
        // ignore download fallback errors
      }
      showToast(bi("已导出并复制脱敏诊断信息（所有代理密码与凭据均已屏蔽）", "Redacted diagnostics exported & copied (all credentials masked)"));
    })();
  });
  document.getElementById("btn-save-adapters")?.addEventListener("click", () => {
    const raw = (document.getElementById("site-adapters-json") as HTMLTextAreaElement)?.value || "";
    void runAction(() => api.saveSiteAdapterOverrides(raw));
  });
  document.getElementById("btn-reset-adapters")?.addEventListener("click", () => {
    void runAction(() => api.resetSiteAdapterOverrides());
  });

  const closeCurrentModal = () => {
    if (modal?.kind === "local_bridge_approval" && modal.executing) return;
    if (modal?.kind === "update" && snapshot?.updateState?.hasUpdate && snapshot.updateState.latestVersion) {
      rememberDismissedUpdateVersion(snapshot.updateState.latestVersion);
    }
    void openModal(null);
  };
  document.getElementById("btn-close-modal")?.addEventListener("click", closeCurrentModal);
  document.getElementById("btn-cancel-modal")?.addEventListener("click", closeCurrentModal);
  document.getElementById("modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeCurrentModal();
  });

  if (modal?.kind === "local_bridge_approval") {
    const lm = modal;
    document.getElementById("btn-lb-deny")?.addEventListener("click", () => {
      void (async () => {
        const denyMsg = formatLocalToolResultMessage(lm.call, {
          ok: false,
          tool: lm.call.tool,
          error: "User denied this local bridge action.",
        });
        if (modal === lm) await openModal(null);
        await deliverLocalBridgeReply(
          lm.accountId,
          lm.accountAlias,
          denyMsg,
          lm.sourceUrl,
          bi("已拒绝并告知 Muse", "Denied and notified Muse")
        );
      })();
    });
    document.getElementById("btn-lb-approve")?.addEventListener("click", () => {
      if (lm.executing) return;
      lm.executing = true;
      render();
      void (async () => {
        try {
          if (lm.sourceUrl) {
            const curSnap = await api.readAccountLatestMedia(lm.accountId);
            const curUrl = normalizeSessionThreadUrl(curSnap?.pageUrl);
            const expUrl = normalizeSessionThreadUrl(lm.sourceUrl);
            if (!curUrl || curUrl !== expUrl) {
              if (modal === lm) await openModal(null);
              showToast(
                bi(
                  `${lm.accountAlias} 已切换话题，已取消执行本机操作以防串台，请切回原会话`,
                  `${lm.accountAlias} switched threads — cancelled local tool execution to prevent cross-chat leakage`
                ),
                true
              );
              return;
            }
          }
          const execRes = await api.executeLocalBridgeTool(lm.call.tool, lm.call.args);
          const replyMsg = formatLocalToolResultMessage(lm.call, execRes);
          if (modal === lm) await openModal(null);
          await deliverLocalBridgeReply(
            lm.accountId,
            lm.accountAlias,
            replyMsg,
            lm.sourceUrl,
            execRes.ok
              ? bi(`已执行 ${lm.call.tool} 并自动回传给 ${lm.accountAlias}`, `Executed ${lm.call.tool} & sent result to ${lm.accountAlias}`)
              : bi(`执行失败（已回传错误信息）：${execRes.error || ""}`, `Failed (error sent to Muse): ${execRes.error || ""}`),
            !execRes.ok
          );
        } finally {
          lm.executing = false;
        }
      })();
    });
  }

  if (modal?.kind === "quick_send") {
    const qm = modal;
    const selEl = document.getElementById("qs-account-select") as HTMLSelectElement | null;
    const inpEl = document.getElementById("qs-prompt-input") as HTMLTextAreaElement | null;
    if (inpEl && !qm.capturing) {
      inpEl.focus();
      inpEl.setSelectionRange(inpEl.value.length, inpEl.value.length);
    }
    selEl?.addEventListener("change", () => { qm.accountId = selEl.value; });
    inpEl?.addEventListener("input", () => { qm.prompt = inpEl.value; });
    inpEl?.addEventListener("paste", (ev) => {
      const items = ev.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result === "string") {
                qm.capturedImageDataUrl = reader.result;
                render();
              }
            };
            reader.readAsDataURL(blob);
          }
          break;
        }
      }
    });
    const doQuickSend = async () => {
      if (qm.sending || !snapshot) return;
      const text = (inpEl?.value ?? qm.prompt).trim();
      if (!text && !qm.capturedImageDataUrl) {
        showToast(bi("请先输入提问内容或截取屏幕", "Enter a prompt or capture a screenshot first"), true);
        return;
      }
      const signedIn = snapshot.accounts.filter((a) => a.authState !== "logged_out");
      let targetAcc = qm.accountId === "auto"
        ? [...signedIn].sort((a, b) => (getAccountRemainingPercent(b) ?? 50) - (getAccountRemainingPercent(a) ?? 50))[0]
        : signedIn.find((a) => a.id === qm.accountId);
      if (!targetAcc) {
        showToast(bi("暂无已登录账号可用", "No signed-in account available"), true);
        return;
      }
      qm.sending = true;
      render();
      try {
        if (qm.capturedImageDataUrl && typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
          try {
            const resp = await fetch(qm.capturedImageDataUrl);
            const blob = await resp.blob();
            await navigator.clipboard.write([new ClipboardItem({ [blob.type || "image/png"]: blob })]);
          } catch {
            // ignore clipboard write restriction
          }
        }
        const autoSubmit = !qm.capturedImageDataUrl;
        if (text) {
          const injectRes = await api.injectTextToAccount(targetAcc.id, text, autoSubmit);
          if (!injectRes?.ok) {
            showToast(injectRes?.error || bi("投递失败，目标账号页面可能尚未加载完成", "Failed to inject prompt into target account"), true);
            return;
          }
        }
        await openModal(null);
        await runAction(() => api.selectAccount(targetAcc!.id));
        showToast(
          qm.capturedImageDataUrl
            ? bi(`已填入 ${targetAcc.alias} 并写入截图到剪贴板，按 ⌘/Ctrl+V 粘贴后发送`, `Ready in ${targetAcc.alias} — press ⌘/Ctrl+V to paste screenshot`)
            : bi(`已投递至 ${targetAcc.alias}`, `Sent to ${targetAcc.alias}`)
        );
      } finally {
        qm.sending = false;
        if (modal?.kind === "quick_send") render();
      }
    };
    inpEl?.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        void doQuickSend();
      }
    });
    document.getElementById("btn-qs-send")?.addEventListener("click", () => {
      void doQuickSend();
    });
    document.getElementById("btn-qs-clear-img")?.addEventListener("click", () => {
      qm.capturedImageDataUrl = null;
      render();
    });
    document.getElementById("btn-qs-capture")?.addEventListener("click", () => {
      if (qm.capturing) return;
      qm.capturing = true;
      render();
      void api.captureScreenRegion().then((res) => {
        qm.capturing = false;
        if (res?.ok && res.dataUrl) {
          qm.capturedImageDataUrl = res.dataUrl;
        } else if (res?.ok && (res as { clipboardHint?: boolean }).clipboardHint) {
          showToast(bi("已呼出系统截屏工具，框选完成后在输入框按 Ctrl+V 即可粘贴", "Snipping tool opened — press Ctrl+V in the box after capturing"));
        } else if (!res?.cancelled && res?.error) {
          showToast(res.error, true);
        }
        render();
      });
    });
  }

  if (modal?.kind === "pipeline") {
    const promptsEl = document.getElementById("pipe-prompts-input") as HTMLTextAreaElement | null;
    const updateParsedBadge = () => {
      const badge = document.getElementById("pipe-parsed-count");
      if (!badge) return;
      const n = parseBatchPrompts(pipelineState.rawPrompts, pipelineState.splitMode, pipelineState.repeatCount).length;
      badge.textContent = `(${bi(`已解析 ${n} 条`, `${n} parsed`)})`;
    };
    promptsEl?.addEventListener("input", () => {
      pipelineState.rawPrompts = promptsEl.value;
      updateParsedBadge();
    });
    document.getElementById("pipe-split-mode")?.addEventListener("change", (e) => {
      pipelineState.splitMode = (e.target as HTMLSelectElement).value as PipelineSplitMode;
      render();
    });
    document.getElementById("pipe-repeat-count")?.addEventListener("input", (e) => {
      pipelineState.repeatCount = Math.max(1, Math.min(200, Number((e.target as HTMLInputElement).value) || 1));
      updateParsedBadge();
    });
    document.getElementById("pipe-strategy")?.addEventListener("change", (e) => {
      pipelineState.strategy = (e.target as HTMLSelectElement).value as PipelineDispatchStrategy;
    });
    document.getElementById("pipe-concurrency")?.addEventListener("change", (e) => {
      pipelineState.maxConcurrency = Math.max(1, Math.min(4, Number((e.target as HTMLSelectElement).value) || 2));
    });
    document.getElementById("pipe-stagger")?.addEventListener("change", (e) => {
      pipelineState.staggerPreset = (e.target as HTMLSelectElement).value as PipelineRuntimeState["staggerPreset"];
    });
    document.getElementById("pipe-skip-cd")?.addEventListener("change", (e) => {
      pipelineState.skipVideoCooldown = (e.target as HTMLInputElement).checked;
    });
    document.getElementById("pipe-auto-requeue")?.addEventListener("change", (e) => {
      pipelineState.autoRequeueOnLimit = (e.target as HTMLInputElement).checked;
    });
    document.getElementById("btn-pipe-acc-all")?.addEventListener("click", () => {
      pipelineState.selectedAccountIds = null;
      render();
    });
    document.getElementById("btn-pipe-acc-none")?.addEventListener("click", () => {
      pipelineState.selectedAccountIds = new Set();
      render();
    });
    document.querySelectorAll<HTMLInputElement>("[data-pipe-acc]").forEach((cb) => {
      cb.onchange = () => {
        if (!snapshot) return;
        const eligibleIds = snapshot.accounts.filter((a) => a.authState !== "logged_out").map((a) => a.id);
        if (pipelineState.selectedAccountIds === null) {
          pipelineState.selectedAccountIds = new Set(eligibleIds);
        }
        const id = cb.dataset.pipeAcc!;
        if (cb.checked) pipelineState.selectedAccountIds.add(id);
        else pipelineState.selectedAccountIds.delete(id);
        // Prune stale IDs and collapse to null only when every eligible account is checked
        for (const existing of Array.from(pipelineState.selectedAccountIds)) {
          if (!eligibleIds.includes(existing)) pipelineState.selectedAccountIds.delete(existing);
        }
        if (eligibleIds.length > 0 && pipelineState.selectedAccountIds.size === eligibleIds.length) {
          pipelineState.selectedAccountIds = null;
        }
        render();
      };
    });
    document.getElementById("btn-pipe-start")?.addEventListener("click", () => {
      if (promptsEl) pipelineState.rawPrompts = promptsEl.value;
      startPipelineFromDraft();
    });
    document.getElementById("btn-pipe-pause")?.addEventListener("click", () => {
      pipelineState.paused = !pipelineState.paused;
      render();
      if (!pipelineState.paused) void pipelineTick();
    });
    document.getElementById("btn-pipe-stop")?.addEventListener("click", () => {
      pipelineState.running = false;
      pipelineState.paused = false;
      const now = Date.now();
      for (const t of pipelineState.tasks) {
        if (t.status === "queued" || t.status === "requeued" || t.status === "dispatching") {
          t.status = "canceled";
          t.finishedAtMs = now;
        } else if (t.status === "running") {
          t.status = "canceled";
          t.finishedAtMs = now;
          t.error = bi("已停止监控（已发出的任务可能仍在容器内继续生成）", "Monitoring stopped (already-submitted prompt may still finish)");
        }
      }
      pipelineState.idleSinceByTask = {};
      stopPipelineTimerIfIdle();
      render();
    });
    document.getElementById("btn-pipe-retry-failed")?.addEventListener("click", () => {
      for (const t of pipelineState.tasks) {
        if (t.status === "failed" || t.status === "canceled") {
          t.status = "queued";
          t.accountId = null;
          t.accountAlias = null;
          t.startedAtMs = null;
          t.finishedAtMs = null;
          t.sawWorking = false;
          t.preExistingError = null;
          t.error = null;
          t.attempts = 0;
          t.triedAccountIds = [];
          delete pipelineState.idleSinceByTask[t.id];
        }
      }
      pipelineState.running = true;
      pipelineState.paused = false;
      ensurePipelineTimer();
      render();
      void pipelineTick();
    });
    document.getElementById("btn-pipe-clear-done")?.addEventListener("click", () => {
      pipelineState.tasks = pipelineState.tasks.filter(
        (t) => t.status === "queued" || t.status === "dispatching" || t.status === "running" || t.status === "requeued"
      );
      const keepIds = new Set(pipelineState.tasks.map((t) => t.id));
      for (const k of Object.keys(pipelineState.idleSinceByTask)) {
        if (!keepIds.has(k)) delete pipelineState.idleSinceByTask[k];
      }
      if (pipelineState.tasks.length === 0) pipelineState.nextTaskIndex = 1;
      render();
    });
    document.getElementById("btn-pipe-tab-tasks")?.addEventListener("click", () => {
      pipelineState.activeTab = "tasks";
      render();
    });
    document.getElementById("btn-pipe-tab-gallery")?.addEventListener("click", () => {
      pipelineState.activeTab = "gallery";
      render();
    });
    document.getElementById("btn-pipe-refresh-gallery")?.addEventListener("click", () => {
      void refreshAllPipelineGallery();
    });
    document.getElementById("btn-pipe-download-all")?.addEventListener("click", () => {
      const items = collectPipelineGalleryItems(pipelineState.tasks);
      const downloadable = items.filter((it) => Boolean(it.url));
      if (downloadable.length === 0) {
        showToast(bi("当前画廊素材均为受保护视频流，请点卡片「去账号」下载", "Items are protected streams; open each account to save"));
        return;
      }
      void (async () => {
        let triggered = 0;
        for (const it of downloadable) {
          const ok = await downloadPipelineGalleryItem(it);
          if (ok) triggered += 1;
          await new Promise((r) => window.setTimeout(r, 320));
        }
        showToast(bi(`已触发 ${triggered} 个素材下载（请到顶部下载图标或系统下载目录查看）`, `Triggered ${triggered} download(s)`));
      })();
    });
    document.querySelectorAll<HTMLElement>("[data-pipe-preview-key]").forEach((el) => {
      el.onclick = () => {
        pipelineState.lightboxKey = el.dataset.pipePreviewKey || null;
        render();
      };
    });
    document.querySelectorAll<HTMLElement>("[data-pipe-dl-key]").forEach((btn) => {
      btn.onclick = () => {
        const key = btn.dataset.pipeDlKey || "";
        const found = collectPipelineGalleryItems(pipelineState.tasks).find((it) => it.key === key);
        if (found) {
          void downloadPipelineGalleryItem(found).then((ok) => {
            if (ok) showToast(bi("已开始下载素材", "Download started"));
          });
        }
      };
    });
    document.getElementById("btn-pipe-lightbox-close")?.addEventListener("click", () => {
      pipelineState.lightboxKey = null;
      render();
    });
    document.getElementById("pipe-lightbox")?.addEventListener("click", (e) => {
      if (e.target === e.currentTarget) {
        pipelineState.lightboxKey = null;
        render();
      }
    });
    document.querySelectorAll<HTMLElement>("[data-pipe-open-account]").forEach((btn) => {
      btn.onclick = () => {
        const accId = btn.dataset.pipeOpenAccount!;
        pipelineState.lightboxKey = null;
        void (async () => {
          await openModal(null);
          await runAction(() => api.selectAccount(accId));
        })();
      };
    });
  }

  if (modal?.kind === "relay") {
    const rm = modal;
    const cfg = snapshot?.settings.relay;
    document.getElementById("btn-relay-toggle")?.addEventListener("click", () => {
      const nextEnabled = !(cfg?.enabled);
      void runAction(() => api.updateRelayConfig({ enabled: nextEnabled }));
    });
    document.getElementById("btn-relay-tab-lan")?.addEventListener("click", () => {
      rm.tab = "lan";
      render();
    });
    document.getElementById("btn-relay-tab-remote")?.addEventListener("click", () => {
      rm.tab = "remote";
      render();
    });
    document.getElementById("m-relay-lan-select")?.addEventListener("change", (e) => {
      rm.selectedLanIdx = Number((e.target as HTMLSelectElement).value) || 0;
      render();
    });
    document.getElementById("m-relay-port")?.addEventListener("input", (e) => {
      rm.portInput = (e.target as HTMLInputElement).value;
    });
    document.getElementById("btn-save-relay-port")?.addEventListener("click", () => {
      const p = Number(rm.portInput);
      if (!Number.isFinite(p) || p < 1024 || p > 65535) {
        showToast("端口范围需在 1024 ~ 65535 之间", true);
        return;
      }
      void runAction(() => api.updateRelayConfig({ port: Math.round(p) }));
    });
    const runRelayTest = async (targetUrl: string): Promise<void> => {
      const clean = targetUrl.trim();
      if (!clean) {
        rm.diagResult = {
          ok: false,
          normalizedUrl: "",
          summary: "请先输入中继地址",
          hint: "填好 Cloudflare Worker 地址后再点测试，或点下方排障助手粘贴部署日志。",
          steps: [],
        };
        render();
        return;
      }
      rm.testing = true;
      render();
      try {
        const res = await api.testRelayEndpoint(clean);
        if (modal !== rm) return;
        rm.diagResult = res;
        if (res.normalizedUrl) {
          rm.relayUrlInput = res.normalizedUrl;
        }
        showToast(res.ok ? res.summary : `检测未通过：${res.summary}`, !res.ok);
      } catch (err) {
        if (modal !== rm) return;
        rm.diagResult = {
          ok: false,
          normalizedUrl: clean,
          summary: "检测执行失败",
          hint: String((err as Error)?.message || err),
          steps: [],
        };
      } finally {
        rm.testing = false;
        if (modal === rm) render();
      }
    };
    document.getElementById("m-relay-url")?.addEventListener("input", (e) => {
      rm.relayUrlInput = (e.target as HTMLInputElement).value;
    });
    document.getElementById("btn-test-relay-url")?.addEventListener("click", () => {
      void runRelayTest(rm.relayUrlInput);
    });
    document.getElementById("btn-save-relay-url")?.addEventListener("click", () => {
      const url = rm.relayUrlInput.trim();
      void (async () => {
        await runAction(() => api.updateRelayConfig({ relayUrl: url, enabled: true }));
        if (url) {
          await runRelayTest(url);
        } else {
          rm.diagResult = null;
          render();
        }
      })();
    });
    document.getElementById("btn-toggle-troubleshoot")?.addEventListener("click", () => {
      rm.troubleshootOpen = !rm.troubleshootOpen;
      render();
    });
    document.getElementById("m-relay-troubleshoot")?.addEventListener("input", (e) => {
      rm.troubleshootInput = (e.target as HTMLTextAreaElement).value;
    });
    document.getElementById("btn-run-troubleshoot")?.addEventListener("click", () => {
      const outcome = diagnoseRelayLogText(rm.troubleshootInput || "");
      rm.troubleshootOutcome = outcome;
      if (outcome.extractedUrl) {
        rm.relayUrlInput = outcome.extractedUrl;
        render();
        void runRelayTest(outcome.extractedUrl);
      } else {
        render();
      }
    });
    document.getElementById("btn-copy-fix-cmd")?.addEventListener("click", (e) => {
      const cmd = (e.currentTarget as HTMLElement).dataset.cmd || "";
      if (cmd) {
        void navigator.clipboard?.writeText(cmd).catch(() => {});
        showToast("已复制修复命令到剪贴板");
      }
    });
    document.getElementById("btn-copy-lan-pair")?.addEventListener("click", () => {
      const lanUrls = snapshot?.relayState?.lanUrls || [];
      const base = lanUrls[Math.min(rm.selectedLanIdx, Math.max(0, lanUrls.length - 1))] || "";
      const link = base && cfg?.token ? `${base}/#pair=${cfg.token}` : snapshot?.relayState?.pairUrl || "";
      if (link) {
        void navigator.clipboard?.writeText(link).catch(() => {});
        showToast("已复制局域网配对链接");
      }
    });
    document.getElementById("btn-open-lan-preview")?.addEventListener("click", () => {
      const lanUrls = snapshot?.relayState?.lanUrls || [];
      const base = lanUrls[Math.min(rm.selectedLanIdx, Math.max(0, lanUrls.length - 1))] || "";
      const link = base && cfg?.token ? `${base}/#pair=${cfg.token}` : snapshot?.relayState?.pairUrl || "";
      if (link) void runAction(() => api.openExternalUrl(link));
    });
    document.getElementById("btn-copy-remote-pair")?.addEventListener("click", () => {
      const link = snapshot?.relayState?.remotePairUrl || "";
      if (link) {
        void navigator.clipboard?.writeText(link).catch(() => {});
        showToast("已复制公网加密配对链接");
      }
    });
    document.getElementById("btn-reset-relay-secrets")?.addEventListener("click", () => {
      if (!confirm("确定要重置配对密钥吗？旧二维码与已配对的手机将立即断开，需要重新扫码。")) return;
      void runAction(() => api.resetRelaySecrets());
    });
  }

  if (modal?.kind === "downloads") {
    document.querySelectorAll<HTMLElement>("[data-cancel-download]").forEach((el) => {
      el.onclick = () => void runAction(() => api.cancelDownload(el.dataset.cancelDownload!));
    });
    document.querySelectorAll<HTMLElement>("[data-reveal-download]").forEach((el) => {
      el.onclick = () => void runAction(() => api.revealDownload(el.dataset.revealDownload!));
    });
    document.getElementById("btn-open-downloads-dir")?.addEventListener("click", () => {
      void runAction(() => api.revealDownload(""));
    });
    document.getElementById("btn-clear-downloads")?.addEventListener("click", () => {
      void runAction(async () => {
        await api.clearFinishedDownloads();
        if ((snapshot?.downloads || []).length === 0) await openModal(null);
      });
    });
  }

  if (modal?.kind === "update") {
    document.getElementById("btn-dismiss-update-later")?.addEventListener("click", closeCurrentModal);
    document.getElementById("btn-modal-recheck")?.addEventListener("click", () => {
      void runAction(() => api.checkForUpdates(false));
    });
    document.getElementById("btn-install-update-now")?.addEventListener("click", () => {
      void runAction(() => api.installUpdate());
    });
    document.getElementById("btn-open-release-url")?.addEventListener("click", () => {
      const url = snapshot?.updateState?.releaseUrl;
      if (url) void runAction(() => api.openExternalUrl(url));
    });
  }

  if (modal?.kind === "account") {
    const m = modal;
    const syncAccountModalDraft = () => {
      m.alias = (document.getElementById("m-acc-alias") as HTMLInputElement)?.value || "";
      m.email = (document.getElementById("m-acc-email") as HTMLInputElement)?.value || m.email || "";
      m.note = (document.getElementById("m-acc-note") as HTMLInputElement)?.value || "";
      m.tags = (document.getElementById("m-acc-tags") as HTMLInputElement)?.value || "";
      const rawPx = (document.getElementById("m-acc-proxy") as HTMLInputElement)?.value || "";
      m.proxyUrl = normalizeProxyInput(rawPx);
      m.timezone = ((document.getElementById("m-acc-tz") as HTMLInputElement)?.value || "").trim();
      m.cookieText = (document.getElementById("m-acc-cookie") as HTMLTextAreaElement)?.value || "";
    };

    const proxyInputEl = document.getElementById("m-acc-proxy") as HTMLInputElement | null;
    const proxySelectEl = document.getElementById("m-acc-proxy-select") as HTMLSelectElement | null;
    proxySelectEl?.addEventListener("change", () => {
      const val = proxySelectEl.value;
      if (val === "__custom__") {
        proxyInputEl?.focus();
        return;
      }
      if (proxyInputEl) proxyInputEl.value = val;
      m.proxyUrl = val;
    });
    proxyInputEl?.addEventListener("input", () => {
      if (proxySelectEl) {
        const matched = Array.from(proxySelectEl.options).some((o) => o.value === proxyInputEl.value);
        proxySelectEl.value = matched ? proxyInputEl.value : "__custom__";
      }
    });
    proxyInputEl?.addEventListener("blur", () => {
      const normalized = normalizeProxyInput(proxyInputEl.value);
      if (normalized !== proxyInputEl.value) {
        proxyInputEl.value = normalized;
      }
      m.proxyUrl = normalized;
      if (proxySelectEl) {
        const matched = Array.from(proxySelectEl.options).some((o) => o.value === normalized);
        proxySelectEl.value = matched ? normalized : "__custom__";
      }
    });

    const tzSelectEl = document.getElementById("m-acc-tz-select") as HTMLSelectElement | null;
    const tzInputEl = document.getElementById("m-acc-tz") as HTMLInputElement | null;
    tzSelectEl?.addEventListener("change", () => {
      const val = tzSelectEl.value;
      if (val === "__custom__") {
        if (tzInputEl) {
          tzInputEl.style.display = "block";
          tzSelectEl.style.marginBottom = "6px";
          tzInputEl.focus();
        }
        return;
      }
      if (tzInputEl) {
        tzInputEl.value = val;
        tzInputEl.style.display = "none";
        tzSelectEl.style.marginBottom = "0";
      }
      m.timezone = val;
    });

    document.getElementById("btn-test-proxy")?.addEventListener("click", () => {
      syncAccountModalDraft();
      const proxy = m.proxyUrl;
      m.proxyTestMsg = bi("正在测速…", "Testing…");
      render();
      void runAction(async () => {
        const res = await api.testProxy(proxy);
        if (modal !== m) return;
        // Exit IP fields are optional: older backends and the no-proxy
        // case simply omit them, and a failed lookup is reported next to
        // the connectivity result instead of replacing it.
        const exit = res.exitIp
          ? ` · ${bi("出口 IP", "Exit IP")} ${res.exitIp}${res.exitCountry ? ` (${res.exitCountry})` : ""}`
          : res.exitIpError
            ? ` · ${bi("出口 IP 查询失败", "Exit IP lookup failed")}：${res.exitIpError}`
            : "";
        m.proxyTestMsg = res.message + exit;
        m.pendingProxyCheck = {
          proxyKey: normalizeProxyInput(proxy),
          ok: Boolean(res.ok),
          exitIp: res.exitIp ?? null,
          exitCountry: res.exitCountry ?? null,
          latencyMs: typeof res.latencyMs === "number" ? res.latencyMs : null,
          checkedAtMs: Date.now(),
        };
        render();
      });
    });

    document.getElementById("btn-submit-account")?.addEventListener("click", () => {
      const alias = (document.getElementById("m-acc-alias") as HTMLInputElement)?.value || "";
      const emailEl = document.getElementById("m-acc-email") as HTMLInputElement | null;
      const email = emailEl ? emailEl.value.trim() : undefined;
      const note = (document.getElementById("m-acc-note") as HTMLInputElement)?.value || "";
      const tagsRaw = (document.getElementById("m-acc-tags") as HTMLInputElement)?.value || "";
      const tags = tagsRaw
        .split(/[,，、;；]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const proxyUrl = normalizeProxyInput(
        (document.getElementById("m-acc-proxy") as HTMLInputElement)?.value || ""
      );
      const tzSelVal = (document.getElementById("m-acc-tz-select") as HTMLSelectElement | null)?.value;
      const tzRaw =
        tzSelVal !== undefined && tzSelVal !== "__custom__"
          ? tzSelVal
          : ((document.getElementById("m-acc-tz") as HTMLInputElement)?.value || "").trim();
      const timezone = tzRaw;
      const cookieText = (document.getElementById("m-acc-cookie") as HTMLTextAreaElement)?.value || "";
      let softConflictToast: string | null = null;
      const alertMode: ProxyConflictAlertMode = snapshot?.settings.proxyConflictAlertMode ?? "soft";
      if (proxyUrl && snapshot && alertMode !== "off") {
        const nowMs = Date.now();
        const allChecks = loadProxyChecks();
        const pendingFresh =
          m.pendingProxyCheck && m.pendingProxyCheck.proxyKey === proxyUrl && m.pendingProxyCheck.ok
            ? (m.pendingProxyCheck.exitIp || "").trim()
            : "";
        const cachedFresh = m.editingId
          ? getFreshVerifiedExitInfo(allChecks[m.editingId], proxyUrl, nowMs)?.exitIp || ""
          : "";
        const curIp = pendingFresh || cachedFresh;
        const sameProxyPeers: string[] = [];
        const sameIpPeers: string[] = [];
        for (const a of snapshot.accounts) {
          if (a.id === m.editingId) continue;
          const otherNorm = normalizeProxyInput(a.proxyUrl || "");
          const otherIp = getFreshVerifiedExitInfo(allChecks[a.id], otherNorm, nowMs)?.exitIp || "";
          if (curIp && otherIp && curIp === otherIp) {
            sameIpPeers.push(a.alias);
          } else if (otherNorm === proxyUrl) {
            if (curIp && otherIp && curIp !== otherIp) continue;
            sameProxyPeers.push(a.alias);
          }
        }
        if (sameIpPeers.length > 0 || sameProxyPeers.length > 0) {
          const partsZh: string[] = [];
          const partsEn: string[] = [];
          if (sameIpPeers.length > 0 && curIp) {
            partsZh.push(`账号「${sameIpPeers.join("、")}」与当前代理出口 IP（${curIp}）相同`);
            partsEn.push(`Account(s) "${sameIpPeers.join(", ")}" share exit IP ${curIp}`);
          }
          if (sameProxyPeers.length > 0) {
            partsZh.push(`账号「${sameProxyPeers.join("、")}」已配置相同代理`);
            partsEn.push(`Account(s) "${sameProxyPeers.join(", ")}" already use this proxy`);
          }
          const detailZh = partsZh.join("；");
          const detailEn = partsEn.join("; ");
          if (alertMode === "strict") {
            const okShare = confirm(
              bi(
                `${detailZh}。多号同出口可能增加风控风险，确定继续保存吗？`,
                `${detailEn}. Sharing an exit may increase risk. Save anyway?`
              )
            );
            if (!okShare) return;
          } else {
            softConflictToast = bi(
              `提示：${detailZh}（可在设置调整同出口 IP 告警级别）`,
              `Notice: ${detailEn} (adjustable in Settings)`
            );
          }
        }
      }
      void runAction(async () => {
        const prevIds = new Set((snapshot?.accounts || []).map((a) => a.id));
        let savedSnap: ManagerSnapshot | null = null;
        if (m.editingId) {
          savedSnap = await api.updateAccount({
            accountId: m.editingId,
            alias,
            email: emailEl ? (email || null) : undefined,
            note,
            tags,
            proxyUrl: proxyUrl || null,
            timezone: timezone || null,
            cookieText: cookieText || undefined,
          });
        } else {
          savedSnap = await api.createAccount({ alias, note, tags, proxyUrl, timezone, cookieText });
        }
        const savedId =
          m.editingId ||
          savedSnap?.accounts.find((a) => !prevIds.has(a.id))?.id ||
          savedSnap?.activeAccountId ||
          null;
        if (savedId) {
          if (proxyUrl && m.pendingProxyCheck && m.pendingProxyCheck.proxyKey === proxyUrl && m.pendingProxyCheck.ok) {
            saveProxyCheckForAccount(savedId, m.pendingProxyCheck);
          } else {
            const existing = loadProxyChecks()[savedId];
            if (!proxyUrl || (existing && existing.proxyKey !== proxyUrl)) {
              saveProxyCheckForAccount(savedId, null);
            }
          }
        }
        await openModal(null);
        if (softConflictToast) {
          showToast(softConflictToast);
        }
      });
    });
  }

  if (modal?.kind === "quick_prompts") {
    const m = modal;
    document.querySelectorAll<HTMLElement>("[data-edit-prompt]").forEach((el) => {
      el.onclick = () => {
        const qp = (snapshot?.quickPrompts || []).find((p) => p.id === el.dataset.editPrompt);
        if (!qp) return;
        m.editingId = qp.id;
        m.label = qp.label;
        m.content = qp.content;
        render();
      };
    });
    document.querySelectorAll<HTMLElement>("[data-delete-prompt]").forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.deletePrompt!;
        void runAction(async () => {
          await api.deleteQuickPrompt(id);
          if (m.editingId === id) {
            m.editingId = null;
            m.label = "";
            m.content = "";
          }
          render();
        });
      };
    });
    document.getElementById("btn-submit-prompt")?.addEventListener("click", () => {
      const label = (document.getElementById("m-qp-label") as HTMLInputElement)?.value || "";
      const content = (document.getElementById("m-qp-content") as HTMLTextAreaElement)?.value || "";
      void runAction(async () => {
        await api.upsertQuickPrompt({ id: m.editingId || undefined, label, content });
        m.editingId = null;
        m.label = "";
        m.content = "";
        render();
      });
    });
  }

  if (modal?.kind === "shared_spaces") {
    const m = modal;
    const readDraft = () => {
      const urlEl = document.getElementById("m-space-url") as HTMLInputElement | null;
      const titleEl = document.getElementById("m-space-title") as HTMLInputElement | null;
      if (urlEl) m.urlDraft = urlEl.value;
      if (titleEl) m.titleDraft = titleEl.value;
    };
    document.getElementById("btn-save-space-bookmark")?.addEventListener("click", () => {
      readDraft();
      const norm = normalizeMuseSpaceUrl(m.urlDraft);
      if (!norm) {
        showToast(bi("请输入有效的 https://muse.ai 链接", "Please enter a valid https://muse.ai URL"), true);
        return;
      }
      const next = upsertSharedSpaceBookmark(loadSharedSpaceBookmarks(), {
        url: norm,
        title: m.titleDraft,
        sourceAccountId: snapshot?.activeAccountId || undefined,
      });
      saveSharedSpaceBookmarks(next);
      m.urlDraft = norm;
      m.titleDraft = deriveSpaceTitle(norm, m.titleDraft);
      showToast(bi("已收藏到共享空间列表", "Saved to Shared Spaces"));
      render();
    });
    document.getElementById("btn-bind-group-space")?.addEventListener("click", () => {
      readDraft();
      if (!m.groupId) return;
      const norm = normalizeMuseSpaceUrl(m.urlDraft);
      if (!norm) {
        showToast(bi("请输入有效的 https://muse.ai 链接", "Please enter a valid https://muse.ai URL"), true);
        return;
      }
      const title = deriveSpaceTitle(norm, m.titleDraft);
      setGroupBoundSpace(m.groupId, { title, url: norm, updatedAtMs: Date.now() });
      saveSharedSpaceBookmarks(
        upsertSharedSpaceBookmark(loadSharedSpaceBookmarks(), {
          url: norm,
          title,
          sourceAccountId: snapshot?.activeAccountId || undefined,
        })
      );
      showToast(bi(`已将「${title}」钉到群聊顶栏`, `Pinned "${title}" to group`));
      void openModal(null);
    });
    document.getElementById("btn-unbind-group-space")?.addEventListener("click", () => {
      if (!m.groupId) return;
      setGroupBoundSpace(m.groupId, null);
      showToast(bi("已解除群聊共享空间绑定", "Unpinned group Shared Space"));
      void openModal(null);
    });
    document.querySelectorAll<HTMLElement>("[data-handoff-draft-acc]").forEach((btn) => {
      btn.onclick = () => {
        readDraft();
        const accId = btn.dataset.handoffDraftAcc!;
        const norm = normalizeMuseSpaceUrl(m.urlDraft);
        if (!norm) {
          showToast(bi("请先填入有效的 https://muse.ai 链接", "Enter a valid https://muse.ai URL first"), true);
          return;
        }
        void runAction(async () => {
          await api.openAccountUrl(accId, norm);
          await openModal(null);
        }, bi("已在目标账号隔离容器内打开空间", "Opened space in target account"));
      };
    });
    document.querySelectorAll<HTMLElement>("[data-open-space-acc]").forEach((btn) => {
      btn.onclick = () => {
        const accId = btn.dataset.openSpaceAcc!;
        const url = btn.dataset.openSpaceUrl!;
        void runAction(async () => {
          await api.openAccountUrl(accId, url);
          await openModal(null);
        }, bi("已在目标账号隔离容器内打开空间", "Opened space in target account"));
      };
    });
    document.querySelectorAll<HTMLElement>("[data-pick-group-space-url]").forEach((btn) => {
      btn.onclick = () => {
        if (!m.groupId) return;
        const url = btn.dataset.pickGroupSpaceUrl!;
        const title = btn.dataset.pickGroupSpaceTitle || deriveSpaceTitle(url);
        setGroupBoundSpace(m.groupId, { title, url, updatedAtMs: Date.now() });
        showToast(bi(`已将「${title}」钉到群聊顶栏`, `Pinned "${title}" to group`));
        void openModal(null);
      };
    });
    document.querySelectorAll<HTMLElement>("[data-del-space-id]").forEach((btn) => {
      btn.onclick = () => {
        readDraft();
        const next = removeSharedSpaceBookmark(loadSharedSpaceBookmarks(), btn.dataset.delSpaceId!);
        saveSharedSpaceBookmarks(next);
        render();
      };
    });
  }

  if (modal?.kind === "group") {
    const m = modal;
    const syncOrderedMembers = (): MemberKey[] => {
      const validIds = new Set<string>();
      document.querySelectorAll<HTMLInputElement>("[data-grp-member]").forEach((cb) => {
        if (cb.dataset.grpMember) validIds.add(cb.dataset.grpMember);
      });
      return filterValidMembers(m.members, validIds);
    };
    const syncNameDraft = () => {
      const curNameInput = (document.getElementById("m-grp-name") as HTMLInputElement | null)?.value;
      if (typeof curNameInput === "string") m.name = curNameInput;
    };
    document.getElementById("btn-grp-select-all")?.addEventListener("click", () => {
      syncNameDraft();
      let next = m.members.slice();
      document.querySelectorAll<HTMLInputElement>("[data-grp-member]").forEach((cb) => {
        const raw = cb.dataset.grpMember;
        if (!raw) return;
        const [kind, id] = raw.split(":") as [MemberKind, string];
        next = toggleOrderedMember(next, { kind, id }, true);
      });
      m.members = next;
      render();
    });
    document.getElementById("btn-grp-clear-all")?.addEventListener("click", () => {
      syncNameDraft();
      m.members = [];
      render();
    });
    document.querySelectorAll<HTMLInputElement>("[data-grp-member]").forEach((cb) => {
      cb.addEventListener("change", () => {
        syncNameDraft();
        const [kind, id] = cb.dataset.grpMember!.split(":") as [MemberKind, string];
        m.members = toggleOrderedMember(m.members, { kind, id }, cb.checked);
        render();
      });
    });
    document.querySelectorAll<HTMLElement>("[data-promote-member]").forEach((btn) => {
      btn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        syncNameDraft();
        const [kind, id] = btn.dataset.promoteMember!.split(":") as [MemberKind, string];
        m.members = promoteOrderedMember(m.members, { kind, id });
        render();
      };
    });
    document.querySelectorAll<HTMLElement>("[data-quick-role]").forEach((btn) => {
      btn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        syncNameDraft();
        const mid = btn.dataset.quickRole!;
        const roleVal = btn.dataset.roleVal ?? "";
        m.memberRoles = { ...(m.memberRoles || {}), [mid]: roleVal };
        m.rolesDirty = true;
        render();
      };
    });
    document.querySelectorAll<HTMLElement>("[data-modal-tpl]").forEach((el) => {
      el.onclick = () => {
        const tpl = GROUP_SCENARIO_TEMPLATES.find((t) => t.id === el.dataset.modalTpl);
        if (!tpl) return;
        syncNameDraft();
        m.members = syncOrderedMembers();
        if (m.templateId === tpl.id) {
          m.templateId = null;
          m.workflowMode = "commander";
          m.sharedContext = undefined;
          m.memberRoles = {};
        } else {
          m.templateId = tpl.id;
          m.name = pickLocaleField(tpl.nameZh, tpl.nameEn);
          m.workflowMode = tpl.workflowMode;
          m.sharedContext = tpl.sharedContext;
          const mapped: Record<string, string> = {};
          for (const r of applyGroupTemplateToMembers(tpl, m.members)) {
            mapped[memberId(r.member)] = r.role;
          }
          m.memberRoles = mapped;
        }
        m.rolesDirty = true;
        render();
      };
    });
    document.getElementById("btn-submit-group")?.addEventListener("click", () => {
      const name = (document.getElementById("m-grp-name") as HTMLInputElement)?.value || "";
      const members = syncOrderedMembers();
      const tpl = m.templateId
        ? GROUP_SCENARIO_TEMPLATES.find((t) => t.id === m.templateId) || null
        : null;
      const customRoles = members
        .map((member) => ({
          member,
          role: (m.memberRoles?.[memberId(member)] || "").trim(),
        }))
        .filter((r) => r.role.length > 0);
      void runAction(async () => {
        if (m.editingId) {
          const existing = snapshot?.groupChats.find((x) => x.id === m.editingId);
          await api.updateGroupChat(m.editingId, name, members);
          if (m.rolesDirty && existing) {
            await api.updateGroupKnowledge({
              groupId: m.editingId,
              sharedContext: existing.sharedContext,
              sharedSkills: existing.sharedSkills,
              memberRoles: customRoles,
            });
          }
        } else {
          selectedGroupTargets = [];
          selectedAutoChannels = [];
          const nextSnap = await api.createGroupChat(name, members);
          const newId =
            nextSnap.activeGroupId || nextSnap.groupChats[nextSnap.groupChats.length - 1]?.id;
          if (newId) {
            if (tpl) {
              await api.updateGroupWorkflow(newId, tpl.workflowMode, 2);
              await api.updateGroupKnowledge({
                groupId: newId,
                sharedContext: tpl.sharedContext,
                sharedSkills: [],
                memberRoles:
                  customRoles.length > 0 || m.rolesDirty
                    ? customRoles
                    : applyGroupTemplateToMembers(tpl, members),
              });
            } else if (customRoles.length > 0) {
              await api.updateGroupKnowledge({
                groupId: newId,
                sharedContext: "",
                sharedSkills: [],
                memberRoles: customRoles,
              });
            }
          }
        }
        await openModal(null);
      });
    });
  }

  if (modal?.kind === "group_share") {
    const m = modal;
    document.querySelectorAll<HTMLElement>("[data-share-scope]").forEach((el) => {
      el.onclick = () => {
        const nextScope = el.dataset.shareScope as "latest_round" | "all";
        if (m.scope === nextScope) return;
        m.scope = nextScope;
        void refreshGroupSharePreview();
      };
    });
    document.querySelectorAll<HTMLElement>("[data-share-theme]").forEach((el) => {
      el.onclick = () => {
        const nextTheme = el.dataset.shareTheme as "light" | "dark";
        if (m.theme === nextTheme) return;
        m.theme = nextTheme;
        void refreshGroupSharePreview();
      };
    });
    document.getElementById("share-redact-cb")?.addEventListener("change", (e) => {
      m.redactEmails = (e.target as HTMLInputElement).checked;
      void refreshGroupSharePreview();
    });
    document.getElementById("btn-share-save-img")?.addEventListener("click", () => {
      if (m.rendering || !m.previewDataUrl) return;
      const g = snapshot?.groupChats.find((x) => x.id === m.groupId);
      const suggested = `${(g?.name || "muse-group").replace(/\s+/g, "-")}-${Date.now().toString().slice(-5)}.png`;
      void runAction(async () => {
        await api.saveGroupShareImage(m.previewDataUrl, suggested);
      });
    });
    document.getElementById("btn-share-copy-img")?.addEventListener("click", () => {
      if (m.rendering || !m.previewDataUrl) return;
      const snapshotDataUrl = m.previewDataUrl;
      void (async () => {
        try {
          const resp = await fetch(snapshotDataUrl);
          const blob = await resp.blob();
          const ClipboardItemCtor = (window as unknown as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem;
          if (ClipboardItemCtor && navigator.clipboard?.write) {
            await navigator.clipboard.write([new ClipboardItemCtor({ "image/png": blob })]);
            showToast(bi("已复制高清长图到剪贴板", "PNG copied to clipboard"));
          } else {
            showToast(bi("当前环境不支持直接复制图片，请点击「保存 PNG」", "Clipboard image write unavailable — use Save PNG"), true);
          }
        } catch {
          showToast(bi("复制图片失败，请点击「保存 PNG」直接保存", "Copy failed — use Save PNG instead"), true);
        }
      })();
    });
  }

  if (modal?.kind === "image_preview") {
    const m = modal;
    document.getElementById("btn-lightbox-save")?.addEventListener("click", () => {
      void runAction(async () => {
        const pngUrl = await convertDataUrlToPng(m.src);
        const suggested = (m.name || "muse-image.png").replace(/\.[a-z0-9]+$/i, "") + ".png";
        await api.saveGroupShareImage(pngUrl, suggested);
      });
    });
  }

  if (modal?.kind === "external_agents") {
    const m = modal;
    document.getElementById("m-ext-kind")?.addEventListener("change", (e) => {
      m.agentKind = (e.target as HTMLSelectElement).value as ExternalAgentKind;
      render();
    });
    document.querySelectorAll<HTMLElement>("[data-ext-preset]").forEach((el) => {
      el.onclick = () => {
        const p = el.dataset.extPreset;
        if (p === "openai") Object.assign(m, { agentKind: "openai_api", name: "GPT-4o", baseUrl: "https://api.openai.com/v1", model: "gpt-4o" });
        if (p === "deepseek") Object.assign(m, { agentKind: "openai_api", name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat" });
        if (p === "ollama") Object.assign(m, { agentKind: "openai_api", name: "Ollama-Qwen", baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5:14b" });
        if (p === "claude") Object.assign(m, { agentKind: "local_cli", name: "Claude-Code", command: "claude", args: "-p" });
        if (p === "codex") Object.assign(m, { agentKind: "local_cli", name: "Codex-CLI", command: "codex", args: "exec {prompt}" });
        render();
      };
    });
    document.querySelectorAll<HTMLElement>("[data-del-ext]").forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.delExt!;
        void runAction(async () => {
          await api.deleteExternalAgent(id);
          render();
        });
      };
    });
    document.getElementById("btn-submit-ext")?.addEventListener("click", () => {
      const name = (document.getElementById("m-ext-name") as HTMLInputElement)?.value || "";
      const baseUrl = (document.getElementById("m-ext-url") as HTMLInputElement)?.value || "";
      const model = (document.getElementById("m-ext-model") as HTMLInputElement)?.value || "";
      const apiKey = (document.getElementById("m-ext-key") as HTMLInputElement)?.value || "";
      const command = (document.getElementById("m-ext-cmd") as HTMLInputElement)?.value || "";
      const argsRaw = (document.getElementById("m-ext-args") as HTMLInputElement)?.value || "";
      const workdir = (document.getElementById("m-ext-workdir") as HTMLInputElement)?.value || "";
      void runAction(async () => {
        await api.upsertExternalAgent({
          kind: m.agentKind,
          name,
          baseUrl,
          apiKey,
          model,
          command,
          args: argsRaw.split(/\s+/).filter(Boolean),
          workdir: workdir || null,
        });
        m.name = "";
        render();
      }, "已添加外部 Agent");
    });
  }

  if (modal?.kind === "group_knowledge") {
    const m = modal;
    const syncDrafts = () => {
      const ctxEl = document.getElementById("m-gk-ctx") as HTMLTextAreaElement | null;
      if (ctxEl) m.sharedContext = ctxEl.value;
      document.querySelectorAll<HTMLInputElement>("[data-gk-role]").forEach((inp) => {
        m.memberRoles[inp.dataset.gkRole!] = inp.value;
      });
    };
    document.querySelectorAll<HTMLElement>("[data-gk-tab]").forEach((el) => {
      el.onclick = () => {
        syncDrafts();
        m.tab = el.dataset.gkTab as "context" | "skills" | "roles";
        render();
      };
    });
    document.querySelectorAll<HTMLElement>("[data-gk-import-skill]").forEach((el) => {
      el.onclick = () => {
        const sk = snapshot?.skills.find((s) => s.id === el.dataset.gkImportSkill);
        if (!sk) return;
        m.sharedSkills.push({
          id: crypto.randomUUID(),
          name: sk.name,
          description: sk.description,
          content: sk.content,
          enabled: true,
          globalSkillId: sk.id,
        });
        render();
      };
    });
    document.querySelectorAll<HTMLInputElement>("[data-gk-toggle-skill]").forEach((el) => {
      el.onchange = () => {
        const idx = Number(el.dataset.gkToggleSkill);
        if (m.sharedSkills[idx]) m.sharedSkills[idx].enabled = el.checked;
      };
    });
    document.querySelectorAll<HTMLElement>("[data-gk-del-skill]").forEach((el) => {
      el.onclick = () => {
        m.sharedSkills.splice(Number(el.dataset.gkDelSkill), 1);
        render();
      };
    });
    document.getElementById("btn-submit-gk")?.addEventListener("click", () => {
      syncDrafts();
      const memberRoles = Object.entries(m.memberRoles)
        .filter(([, role]) => role.trim())
        .map(([keyStr, role]) => {
          const [kind, id] = keyStr.split(":") as [MemberKind, string];
          return { member: { kind, id }, role };
        });
      void runAction(async () => {
        await api.updateGroupKnowledge({
          groupId: m.groupId,
          sharedContext: m.sharedContext,
          sharedSkills: m.sharedSkills,
          memberRoles,
        });
        await openModal(null);
      }, "已保存群聊知识与技能");
    });
  }

  if (modal?.kind === "skill_editor") {
    const m = modal;
    document.getElementById("btn-submit-skill")?.addEventListener("click", () => {
      void runAction(async () => {
        await api.upsertSkill({
          id: m.editingId || undefined,
          name: (document.getElementById("m-sk-name") as HTMLInputElement).value,
          slug: (document.getElementById("m-sk-slug") as HTMLInputElement).value,
          category: (document.getElementById("m-sk-cat") as HTMLInputElement).value,
          scope: (document.getElementById("m-sk-scope") as HTMLSelectElement).value as SkillScope,
          description: (document.getElementById("m-sk-desc") as HTMLInputElement).value,
          content: (document.getElementById("m-sk-content") as HTMLTextAreaElement).value,
        });
        await openModal(null);
      }, "已保存 Skill");
    });
  }

  if (modal?.kind === "plugin_install") {
    const m = modal;
    document.getElementById("btn-fill-sample-plugin")?.addEventListener("click", () => {
      m.rawJson = SAMPLE_CUSTOM_PLUGIN_MANIFEST;
      render();
    });
    document.getElementById("btn-submit-plugin")?.addEventListener("click", () => {
      const raw = (document.getElementById("m-pl-json") as HTMLTextAreaElement).value;
      void runAction(async () => {
        await api.installCustomPlugin(raw);
        await openModal(null);
      });
    });
  }

  if (modal?.kind === "plugin_config") {
    const m = modal;
    document.getElementById("btn-submit-plugin-cfg")?.addEventListener("click", () => {
      void runAction(async () => {
        if (m.pluginId === "builtin-auto-approve") {
          const cooldownMs = Number((document.getElementById("m-pc-cooldown") as HTMLInputElement).value || 4000);
          const extraDangerKeywords = (document.getElementById("m-pc-danger") as HTMLInputElement).value || "";
          const preferAlways = (document.getElementById("m-pc-prefer-always") as HTMLInputElement)?.checked ?? false;
          const allowAllPermissions = (document.getElementById("m-pc-allow-all") as HTMLInputElement)?.checked ?? false;
          await api.updatePluginConfig(m.pluginId, {
            cooldownMs,
            extraDangerKeywords,
            preferSingleAllow: !preferAlways,
            allowAllPermissions,
          });
        } else if (m.pluginId === "builtin-quota-keepalive") {
          const intervalMins = Number((document.getElementById("m-pc-interval") as HTMLInputElement).value || 15);
          await api.updatePluginConfig(m.pluginId, { intervalMins });
        } else {
          const css = (document.getElementById("m-pc-css") as HTMLTextAreaElement).value || "";
          await api.updatePluginConfig(m.pluginId, {}, css);
        }
        await openModal(null);
      });
    });
  }

  // ---- Muse Code Stage & Modal Events ----
  if (snapshot?.activeSection === "muse_code") {
    void ensureMcpGatewayStatus();
    void ensureMuseLinkStatus();
    const triggerWarmupAll = () => {
      if (warmupInProgress) return;
      warmupInProgress = true;
      render();
      void runAction(async () => {
        try {
          const res = await api.warmupAccounts();
          showToast(bi(`已完成 ${res.warmedCount} 个账号容器预热`, `Warmed up ${res.warmedCount} account container(s)`));
        } finally {
          warmupInProgress = false;
          render();
        }
      });
    };
    document.getElementById("btn-mcp-warmup-all")?.addEventListener("click", triggerWarmupAll);
    document.getElementById("btn-ml-warmup-all")?.addEventListener("click", triggerWarmupAll);
    document.getElementById("chk-auto-warmup")?.addEventListener("change", (ev) => {
      const checked = (ev.target as HTMLInputElement).checked;
      void runAction(
        () => api.updateSettings({ autoWarmupOnStart: checked }),
        checked ? bi("已开启启动时自动预热账号容器", "Auto-warmup on startup enabled") : bi("已关闭启动时自动预热", "Auto-warmup on startup disabled")
      );
    });
    document.getElementById("btn-ml-refresh")?.addEventListener("click", () => {
      void ensureMuseLinkStatus(true);
      showToast(bi("正在重新检测本机 MuseLink 状态…", "Re-checking MuseLink…"));
    });
    document.getElementById("btn-ml-open-repo")?.addEventListener("click", () => {
      void api.openExternalUrl(museLinkDetectCache?.repoUrl || MUSELINK_REPO_URL);
    });
    document.getElementById("sel-ml-account")?.addEventListener("change", (ev) => {
      museLinkSelectedAccountId = (ev.target as HTMLSelectElement).value;
      render();
    });
    document.getElementById("btn-ml-save-bind")?.addEventListener("click", () => {
      const accId = (document.getElementById("sel-ml-account") as HTMLSelectElement | null)?.value || museLinkSelectedAccountId;
      const urlVal = ((document.getElementById("inp-ml-url") as HTMLInputElement | null)?.value || "").trim();
      const tokVal = ((document.getElementById("inp-ml-token") as HTMLInputElement | null)?.value || "").trim();
      if (!accId) return;
      if (urlVal && !/^https?:\/\//i.test(urlVal)) {
        showToast(bi("连接器地址需以 https:// 或 http:// 开头", "Connector URL must start with https:// or http://"), true);
        return;
      }
      saveMuseLinkBinding(accId, urlVal, tokVal);
      render();
      showToast(bi("已保存该账号的 MuseLink 连接器备忘", "Saved MuseLink connector memo"));
    });
    document.querySelectorAll<HTMLElement>("[data-mc-subtab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.mcSubtab === "automation" ? "automation" : "cli";
        if (museCodeSubTab !== next) {
          museCodeSubTab = next;
          lastAnimatedSection = null;
          render();
        }
      });
    });
    document.getElementById("btn-ml-copy-url")?.addEventListener("click", () => {
      const b = loadMuseLinkBindings()[museLinkSelectedAccountId];
      if (!b?.connectorUrl) return;
      navigator.clipboard?.writeText(b.connectorUrl).catch(() => {});
      showToast(bi("已复制连接器地址", "Copied connector URL"));
    });
    document.getElementById("btn-ml-copy-token")?.addEventListener("click", () => {
      const b = loadMuseLinkBindings()[museLinkSelectedAccountId];
      if (!b?.tokenHint) return;
      navigator.clipboard?.writeText(b.tokenHint).catch(() => {});
      showToast(bi("已复制 Token 备忘", "Copied token memo"));
    });
    document.getElementById("btn-ml-del-bind")?.addEventListener("click", () => {
      if (!museLinkSelectedAccountId) return;
      deleteMuseLinkBinding(museLinkSelectedAccountId);
      render();
      showToast(bi("已清除该账号的连接器备忘", "Cleared connector memo"));
    });
    document.getElementById("btn-mcp-gw-toggle")?.addEventListener("click", () => {
      const nextEnabled = !mcpGatewayStatusCache?.enabled;
      const portEl = document.getElementById("inp-mcp-gw-port") as HTMLInputElement | null;
      const port = Number(portEl?.value || mcpGatewayStatusCache?.port || DEFAULT_MCP_GATEWAY_PORT);
      void runAction(async () => {
        mcpGatewayStatusCache = await api.updateMcpGatewayConfig({ enabled: nextEnabled, port });
        render();
      }, nextEnabled ? bi("已开启本地 MCP 直连网关", "Local MCP Gateway enabled") : bi("已关闭本地 MCP 直连网关", "Local MCP Gateway disabled"));
    });
    document.getElementById("btn-mcp-gw-save-port")?.addEventListener("click", () => {
      const portEl = document.getElementById("inp-mcp-gw-port") as HTMLInputElement | null;
      const port = Math.floor(Number(portEl?.value || DEFAULT_MCP_GATEWAY_PORT));
      if (!Number.isFinite(port) || port < 1024 || port > 65535) {
        showToast(bi("端口需在 1024–65535 之间", "Port must be between 1024 and 65535"), true);
        return;
      }
      void runAction(async () => {
        mcpGatewayStatusCache = await api.updateMcpGatewayConfig({
          port,
        });
        render();
      }, bi(`已保存端口 ${port}`, `Saved port ${port}`));
    });
    document.getElementById("btn-mcp-rotate-token")?.addEventListener("click", () => {
      void runAction(async () => {
        mcpGatewayStatusCache = await api.rotateMcpGatewayToken();
        render();
      }, bi("已重置网关 Token，请同步更新外部工具配置", "Gateway token rotated"));
    });
    document.getElementById("btn-mcp-copy-claude")?.addEventListener("click", () => {
      if (!mcpGatewayStatusCache?.token) return;
      navigator.clipboard?.writeText(buildClaudeCodeMcpCommand(mcpGatewayStatusCache.port, mcpGatewayStatusCache.token)).catch(() => {});
      showToast(bi("已复制 Claude Code 接入命令", "Copied Claude Code MCP command"));
    });
    document.getElementById("btn-mcp-copy-cursor")?.addEventListener("click", () => {
      if (!mcpGatewayStatusCache?.token) return;
      navigator.clipboard?.writeText(buildCursorMcpJson(mcpGatewayStatusCache.port, mcpGatewayStatusCache.token)).catch(() => {});
      showToast(bi("已复制 Cursor mcp.json 配置", "Copied Cursor mcp.json"));
    });
    document.getElementById("btn-mcp-copy-codex")?.addEventListener("click", () => {
      if (!mcpGatewayStatusCache?.token) return;
      navigator.clipboard?.writeText(buildCodexMcpToml(mcpGatewayStatusCache.port, mcpGatewayStatusCache.token)).catch(() => {});
      showToast(bi("已复制 Codex config.toml 配置", "Copied Codex config.toml"));
    });
    const currentLb = () => ({
      enabled: Boolean(snapshot?.settings.localBridge?.enabled),
      allowedDirs: [...(snapshot?.settings.localBridge?.allowedDirs || [])],
      autoApproveReads: Boolean(snapshot?.settings.localBridge?.autoApproveReads),
      allowShell: Boolean(snapshot?.settings.localBridge?.allowShell),
    });
    document.getElementById("btn-lb-toggle")?.addEventListener("click", () => {
      const next = currentLb();
      next.enabled = !next.enabled;
      void runAction(
        () => api.updateSettings({ localBridge: next }),
        next.enabled ? bi("已开启本机电脑桥接", "Local Computer Bridge enabled") : bi("已关闭本机电脑桥接", "Local Computer Bridge disabled")
      );
    });
    document.getElementById("cb-lb-auto-read")?.addEventListener("change", (e) => {
      const next = currentLb();
      next.autoApproveReads = (e.target as HTMLInputElement).checked;
      void runAction(() => api.updateSettings({ localBridge: next }));
    });
    document.getElementById("cb-lb-allow-shell")?.addEventListener("change", (e) => {
      const next = currentLb();
      next.allowShell = (e.target as HTMLInputElement).checked;
      void runAction(() => api.updateSettings({ localBridge: next }));
    });
    document.getElementById("btn-lb-add-dir")?.addEventListener("click", () => {
      void (async () => {
        const picked = await api.pickLocalBridgeDir();
        if (!picked?.path) return;
        const next = currentLb();
        if (!next.allowedDirs.includes(picked.path)) next.allowedDirs.push(picked.path);
        await runAction(() => api.updateSettings({ localBridge: next }), bi("已添加白名单目录", "Whitelisted folder added"));
      })();
    });
    document.querySelectorAll<HTMLElement>("[data-lb-remove-dir]").forEach((btn) => {
      btn.onclick = () => {
        const targetDir = btn.dataset.lbRemoveDir || "";
        const next = currentLb();
        next.allowedDirs = next.allowedDirs.filter((d) => d !== targetDir);
        void runAction(() => api.updateSettings({ localBridge: next }), bi("已移除白名单目录", "Folder removed"));
      };
    });
    document.getElementById("btn-lb-mount-active")?.addEventListener("click", () => {
      const activeId = snapshot?.activeAccountId;
      if (!activeId) {
        showToast(bi("请先在工作台选中一个 Muse 账号", "Select a Muse account first"), true);
        return;
      }
      const promptText = buildLocalBridgeSystemPrompt(currentLb(), !isChineseUi());
      void (async () => {
        await runAction(() => api.setSection("accounts"));
        const res = await api.injectTextToAccount(activeId, promptText, true);
        showToast(
          res?.ok
            ? bi("已将本机电脑桥接协议挂载到当前 Muse 对话，直接吩咐它干活即可", "Mounted Local Bridge into active Muse chat")
            : res?.error || bi("挂载失败，请确认当前账号页面已加载", "Failed to mount into active Muse chat"),
          !res?.ok
        );
      })();
    });
    document.getElementById("btn-mc-add")?.addEventListener("click", () => openMuseCodeProviderModal("openrouter"));
    document.getElementById("btn-mc-refresh")?.addEventListener("click", () => {
      void runAction(async () => {
        const st = await api.getMuseCodeStatus();
        if (snapshot) snapshot.museCodeStatus = st;
        render();
      }, bi("已刷新 Muse Code 本机配置状态", "Refreshed Muse Code status"));
    });
    document.getElementById("btn-mc-open-file")?.addEventListener("click", () => {
      void runAction(() => api.openMuseCodeSettingsFile());
    });
    document.getElementById("btn-mc-restore-bak")?.addEventListener("click", () => {
      void runAction(() => api.restoreMuseCodeBackup());
    });
    document.getElementById("btn-mc-open-usage")?.addEventListener("click", () => {
      void runAction(() => api.setSection("usage"));
    });
    document.getElementById("btn-mc-toggle-proxy")?.addEventListener("click", () => {
      const curEnabled = Boolean(snapshot?.museCodeStatus?.proxy?.enabled);
      void runAction(() => api.setMuseCodeProxyConfig({ enabled: !curEnabled }));
    });
    document.getElementById("btn-mc-copy-install")?.addEventListener("click", (e) => {
      const cmd = (e.currentTarget as HTMLElement).dataset.installCmd || "";
      if (cmd) {
        navigator.clipboard?.writeText(cmd).catch(() => {});
        showToast(bi("已复制 Muse Code 安装命令，去终端粘贴执行即可", "Copied Muse Code install command"));
      }
    });
    document.querySelectorAll<HTMLElement>("[data-mc-preset]").forEach((el) => {
      el.onclick = () => openMuseCodeProviderModal(el.dataset.mcPreset as MuseCodePresetKind);
    });
    document.querySelectorAll<HTMLElement>("[data-mc-apply]").forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.mcApply || "official";
        void runAction(() => api.applyMuseCodeProvider(id));
      };
    });
    document.querySelectorAll<HTMLElement>("[data-mc-edit]").forEach((el) => {
      el.onclick = () => {
        const rec = (snapshot?.museCodeProviders || []).find((p) => p.id === el.dataset.mcEdit);
        if (rec) openMuseCodeProviderModal(rec);
      };
    });
    document.querySelectorAll<HTMLElement>("[data-mc-del]").forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.mcDel!;
        void runAction(() => api.deleteMuseCodeProvider(id), bi("已删除供应商", "Provider deleted"));
      };
    });
    document.querySelectorAll<HTMLElement>("[data-mc-test]").forEach((el) => {
      el.onclick = () => {
        const rec = (snapshot?.museCodeProviders || []).find((p) => p.id === el.dataset.mcTest);
        if (!rec) return;
        void runAction(async () => {
          const res = await api.testMuseCodeProvider({
            id: rec.id,
            baseUrl: rec.baseUrl,
            apiKey: rec.apiKey,
            authMode: rec.authMode,
          });
          showToast(res.message, !res.ok);
        });
      };
    });
    document.querySelectorAll<HTMLElement>("[data-mc-sync-group]").forEach((el) => {
      el.onclick = () => {
        const rec = (snapshot?.museCodeProviders || []).find((p) => p.id === el.dataset.mcSyncGroup);
        if (!rec) return;
        void runAction(
          () =>
            api.upsertExternalAgent({
              kind: "openai_api",
              name: rec.name,
              baseUrl: rec.baseUrl,
              apiKey: rec.apiKey,
              model: rec.model || rec.availableModels[0] || "gpt-4.1",
            }),
          bi(`已将「${rec.name}」同步到群聊室外部成员`, `Synced "${rec.name}" to Group Chat agents`)
        );
      };
    });
  }

  if (snapshot?.activeSection === "usage") {
    document.querySelectorAll<HTMLElement>("[data-usage-range]").forEach((el) => {
      el.onclick = () => {
        usageRange = (el.dataset.usageRange as UsageRange) || "24h";
        render();
      };
    });
    document.querySelectorAll<HTMLElement>("[data-usage-detail-tab]").forEach((el) => {
      el.onclick = () => {
        usageDetailTab = el.dataset.usageDetailTab === "time" ? "time" : "breakdown";
        render();
      };
    });
    document.getElementById("btn-usage-copy-csv")?.addEventListener("click", () => {
      const summary = aggregateUsageLedger(snapshot?.usageLedger, usageRange);
      const csv = usageSummaryToCsv(summary);
      navigator.clipboard?.writeText(csv).catch(() => {});
      showToast(bi("已复制当前范围的 CSV 用量报表到剪贴板", "Copied usage CSV report to clipboard"));
    });
    document.getElementById("btn-usage-copy-json")?.addEventListener("click", () => {
      const summary = aggregateUsageLedger(snapshot?.usageLedger, usageRange);
      navigator.clipboard?.writeText(JSON.stringify(summary, null, 2)).catch(() => {});
      showToast(bi("已复制当前范围的 JSON 用量数据到剪贴板", "Copied usage JSON to clipboard"));
    });
    document.getElementById("btn-usage-reset")?.addEventListener("click", () => {
      if (!confirm(bi("确认清空全部本地用量统计记录吗？此操作不可撤销。", "Reset all local usage analytics? This cannot be undone."))) {
        return;
      }
      void runAction(() => api.resetUsageStats("all"));
    });
  }

  if (modal?.kind === "muse_code_provider") {
    const m = modal;
    const syncMcDraft = () => {
      const n = document.getElementById("m-mc-name") as HTMLInputElement | null;
      const u = document.getElementById("m-mc-url") as HTMLInputElement | null;
      const k = document.getElementById("m-mc-key") as HTMLInputElement | null;
      const mod = document.getElementById("m-mc-model") as HTMLInputElement | null;
      const auth = document.getElementById("m-mc-auth") as HTMLSelectElement | null;
      if (n) m.name = n.value;
      if (u) m.baseUrl = u.value;
      if (k) m.apiKey = k.value;
      if (mod) m.model = mod.value;
      if (auth) m.authMode = auth.value === "none" ? "none" : "bearer";
    };
    document.getElementById("m-mc-auth")?.addEventListener("change", () => {
      syncMcDraft();
      render();
    });
    document.querySelectorAll<HTMLElement>("[data-mc-m-preset]").forEach((el) => {
      el.onclick = () => {
        syncMcDraft();
        const p = MUSE_CODE_PRESETS.find((x) => x.preset === el.dataset.mcMPreset);
        if (!p) return;
        m.preset = p.preset;
        if (!m.editingId) {
          m.name = p.defaultName;
          m.baseUrl = p.baseUrl;
          m.model = p.defaultModel;
        } else {
          if (p.baseUrl) m.baseUrl = p.baseUrl;
          if (p.defaultModel) m.model = p.defaultModel;
        }
        m.authMode = p.authMode;
        m.testResult = null;
        render();
      };
    });
    document.querySelectorAll<HTMLElement>("[data-mc-pick-model]").forEach((el) => {
      el.onclick = () => {
        syncMcDraft();
        m.model = el.dataset.mcPickModel || "";
        render();
      };
    });
    document.getElementById("btn-mc-modal-test")?.addEventListener("click", () => {
      syncMcDraft();
      m.testing = true;
      m.testResult = null;
      render();
      void (async () => {
        try {
          const res = await api.testMuseCodeProvider({
            id: m.editingId || undefined,
            baseUrl: m.baseUrl,
            apiKey: m.apiKey,
            authMode: m.authMode,
          });
          if (modal !== m) return;
          m.testResult = res;
          if (res.models.length > 0) {
            m.availableModels = res.models;
            if (!m.model.trim()) m.model = res.models[0];
          }
        } catch (err) {
          if (modal !== m) return;
          m.testResult = {
            ok: false,
            latencyMs: 0,
            statusCode: null,
            models: [],
            message: err instanceof Error ? err.message : String(err),
          };
        } finally {
          m.testing = false;
          if (modal === m) render();
        }
      })();
    });
    document.getElementById("btn-submit-mc-provider")?.addEventListener("click", () => {
      syncMcDraft();
      void runAction(async () => {
        await api.upsertMuseCodeProvider({
          id: m.editingId || undefined,
          name: m.name,
          preset: m.preset,
          baseUrl: m.baseUrl,
          apiKey: m.apiKey,
          model: m.model,
          authMode: m.authMode,
          lastLatencyMs: m.testResult?.ok ? m.testResult.latencyMs : undefined,
          availableModels: m.availableModels,
        });
        await openModal(null);
      }, bi("已保存 Muse Code 供应商", "Saved Muse Code provider"));
    });
  }
}

// Global Native macOS Titlebar Drag, Double-Click Zoom & ⌘\ Sidebar Toggle
function setupNativeWindowInteractions(): void {
  const isInteractiveTarget = (target: EventTarget | null): boolean => {
    const el = target instanceof HTMLElement ? target : null;
    if (!el) return true;
    return Boolean(el.closest("button, a, input, select, textarea, [data-no-drag]"));
  };

  document.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || e.detail > 1) return;
    const el = e.target instanceof HTMLElement ? e.target : null;
    if (!el?.closest("[data-window-drag]")) return;
    if (isInteractiveTarget(el)) return;
    e.preventDefault();
    void api.startWindowDrag();
  });

  document.addEventListener("dblclick", (e) => {
    const el = e.target instanceof HTMLElement ? e.target : null;
    if (!el?.closest("[data-window-drag]")) return;
    if (isInteractiveTarget(el)) return;
    void api.toggleWindowZoom();
  });

  document.addEventListener("compositionstart", () => {
    isImeComposing = true;
  });
  const flushImePendingRender = () => {
    if (!isImeComposing && !pendingRenderAfterIme) return;
    isImeComposing = false;
    if (pendingRenderAfterIme) {
      pendingRenderAfterIme = false;
      window.setTimeout(() => render(), 0);
    }
  };
  document.addEventListener("compositionend", () => {
    // Defer render by one macrotask so WKWebView's post-compositionend `input` event updates drafts first.
    isImeComposing = false;
    if (pendingRenderAfterIme) {
      pendingRenderAfterIme = false;
      window.setTimeout(() => render(), 0);
    }
  });
  document.addEventListener("focusout", flushImePendingRender);
  window.addEventListener("blur", flushImePendingRender);

  (window as unknown as { __museOpenQuickSend?: () => void }).__museOpenQuickSend = () => {
    if (appLocked) return;
    void openModal({
      kind: "quick_send",
      accountId: "auto",
      prompt: "",
      capturedImageDataUrl: null,
      capturing: false,
      sending: false,
    });
  };

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal && !appLocked) {
      e.preventDefault();
      if (modal.kind === "local_bridge_approval" && modal.executing) return;
      if (modal.kind === "update" && snapshot?.updateState?.latestVersion) {
        rememberDismissedUpdateVersion(snapshot.updateState.latestVersion);
      }
      void openModal(null);
      return;
    }
    if (!appLocked && document.activeElement?.id !== "set-quick-send-hotkey" && matchesGlobalHotkeyEvent(e, snapshot?.settings.quickSendHotkey)) {
      e.preventDefault();
      if (modal?.kind === "quick_send") void openModal(null);
      else (window as unknown as { __museOpenQuickSend?: () => void }).__museOpenQuickSend?.();
      return;
    }
    const mod = e.metaKey || e.ctrlKey;
    if (!mod || e.altKey || appLocked) return;
    const k = e.key.toLowerCase();
    if (k === "s" && e.shiftKey && snapshot?.activeSection === "groups" && !modal) {
      e.preventDefault();
      document.getElementById("btn-group-share-img")?.click();
      return;
    }
    if (k === "k") {
      e.preventDefault();
      if (modal?.kind === "command_palette") void openModal(null);
      else void openModal({ kind: "command_palette", query: "" });
      return;
    }
    if (k === "m") {
      e.preventDefault();
      document.getElementById("btn-toggle-mini-mode")?.click();
      return;
    }
    if (e.key === "=" || e.key === "+") {
      e.preventDefault();
      void api.setActiveMuseZoom(0.1).then((r) => showToast(`${bi("页面缩放", "Zoom")}: ${r.zoomPercent}%`));
      return;
    }
    if (e.key === "-") {
      e.preventDefault();
      void api.setActiveMuseZoom(-0.1).then((r) => showToast(`${bi("页面缩放", "Zoom")}: ${r.zoomPercent}%`));
      return;
    }
    if (e.key === "0") {
      e.preventDefault();
      void api.setActiveMuseZoom(0).then((r) => showToast(`${bi("页面缩放", "Zoom")}: ${r.zoomPercent}%`));
      return;
    }
    if (e.key === "\\" || e.key === "|") {
      e.preventDefault();
      if (e.shiftKey) {
        if (isSplitViewActive()) void closeSplitView();
        else void openSplitView();
      } else {
        void toggleSidebar();
      }
      return;
    }
    if (usesCtrlShortcuts() && snapshot && snapshot.accounts.length > 0 && !modal) {
      const digitMatch = /^Digit([0-9])$/.exec(e.code || "");
      const digitChar = digitMatch ? digitMatch[1] : e.key >= "0" && e.key <= "9" ? e.key : null;
      if (digitChar !== null && !e.shiftKey) {
        const base = digitChar === "0" ? 9 : Number(digitChar) - 1;
        const idx = e.altKey ? base + 10 : base;
        if (idx >= 0 && idx < snapshot.accounts.length) {
          e.preventDefault();
          void runAction(() => api.selectAccount(snapshot!.accounts[idx].id));
        }
      } else if (e.key === "[" || e.key === "]") {
        const cur = snapshot.accounts.findIndex((a) => a.id === snapshot!.activeAccountId);
        const len = snapshot.accounts.length;
        const nextIdx = e.key === "[" ? (cur <= 0 ? len - 1 : cur - 1) : (cur < 0 ? 0 : (cur + 1) % len);
        e.preventDefault();
        void runAction(() => api.selectAccount(snapshot!.accounts[nextIdx].id));
      }
    }
  });
}

function patchUpdateProgressInPlace(next: ManagerSnapshot): boolean {
  const prevUpd = snapshot?.updateState;
  const nextUpd = next.updateState;
  if (!prevUpd || !nextUpd) return false;
  const bothUpdating =
    (prevUpd.status === "downloading" || prevUpd.status === "installing") &&
    (nextUpd.status === "downloading" || nextUpd.status === "installing");
  if (!bothUpdating) return false;
  if (snapshot?.activeSection !== next.activeSection) return false;
  if (snapshot?.notice !== next.notice) return false;

  const pct = Math.round((nextUpd.progress || 0) * 100);
  const bars = document.querySelectorAll<HTMLElement>("[data-upd-progress-bar]");
  if (bars.length === 0) return false;

  bars.forEach((bar) => {
    bar.style.width = `${pct}%`;
  });
  document.querySelectorAll<HTMLElement>("[data-upd-progress-pct]").forEach((el) => {
    el.textContent = `${pct}%`;
  });
  document.querySelectorAll<HTMLElement>("[data-upd-progress-msg]").forEach((el) => {
    el.textContent = nextUpd.message || "正在自动更新…";
  });
  const updatingLabel = bi("更新中", "Updating");
  const topPill = document.getElementById("btn-open-update-modal");
  if (topPill) topPill.innerHTML = `${ICO.download} ${updatingLabel} ${pct}%`;
  const setBtn = document.getElementById("btn-open-update-modal-settings");
  if (setBtn) setBtn.innerHTML = `${ICO.download} ${updatingLabel} ${pct}%`;
  return true;
}

function patchDownloadProgressInPlace(next: ManagerSnapshot): boolean {
  const prevDls = snapshot?.downloads || [];
  const nextDls = next.downloads || [];
  if (prevDls.length === 0 || prevDls.length !== nextDls.length) return false;
  if (snapshot?.activeSection !== next.activeSection) return false;
  if (snapshot?.notice !== next.notice) return false;
  if (snapshot?.activeAccountId !== next.activeAccountId) return false;
  const sameShape = prevDls.every((d, i) => d.id === nextDls[i].id && d.status === nextDls[i].status);
  if (!sameShape) return false;
  const hasActive = nextDls.some((d) => d.status === "downloading");
  if (!hasActive) return false;

  const summary = summarizeDownloads(nextDls);
  const metaEl = document.querySelector<HTMLElement>("[data-dl-pill-meta]");
  const barEl = document.querySelector<HTMLElement>("[data-dl-pill-bar]");
  const ringEl = document.querySelector<HTMLElement>("[data-dl-pill-ring]");
  const pillBtn = document.getElementById("btn-open-downloads-modal");
  if (metaEl) metaEl.textContent = summary.metaText;
  if (barEl) {
    barEl.classList.toggle("indeterminate", !summary.hasKnownTotal);
    barEl.style.width = `${summary.hasKnownTotal ? summary.pct.toFixed(1) : "38"}%`;
  }
  const pctNum = summary.hasKnownTotal ? Math.max(0, Math.min(100, Math.round(summary.pct))) : 38;
  if (pillBtn) pillBtn.style.setProperty("--dl-pct", String(pctNum));
  if (ringEl) ringEl.textContent = summary.hasKnownTotal ? `${pctNum}%` : "↓";

  for (const d of nextDls) {
    if (d.status !== "downloading") continue;
    const hasTot = (d.totalBytes || 0) > 0;
    const pct = hasTot ? Math.min(100, Math.round((d.receivedBytes / d.totalBytes) * 100)) : 0;
    const safeDlId = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(d.id) : d.id.replace(/["\\]/g, "\\$&");
    const itemMeta = document.querySelector<HTMLElement>(`[data-dl-item-meta="${safeDlId}"]`);
    if (itemMeta) {
      itemMeta.textContent = hasTot
        ? `${formatDownloadSize(d.receivedBytes)} / ${formatDownloadSize(d.totalBytes)} (${pct}%)`
        : `${formatDownloadSize(d.receivedBytes)} · 下载中…`;
    }
    const itemBar = document.querySelector<HTMLElement>(`[data-dl-item-bar="${safeDlId}"]`);
    if (itemBar) {
      itemBar.classList.toggle("syncing", !hasTot);
      itemBar.style.width = `${hasTot ? pct : 36}%`;
    }
  }
  return Boolean(metaEl || modal?.kind === "downloads");
}

let lastPendingAuthIds = new Set<string>();
const unreadAccountIds = new Set<string>();
const lastBotStatusByAccount = new Map<string, string>();
const lastVideoLimitHitIds = new Set<string>();
const seenDownloadStates = new Map<string, string>();
let downloadsInitialized = false;
let lastPendingChimeAt = 0;

function playPendingAuthChime(): void {
  const now = Date.now();
  if (now - lastPendingChimeAt < 8000) return;
  lastPendingChimeAt = now;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const playTone = (freq: number, startOffset: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.11, ctx.currentTime + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + startOffset);
      osc.stop(ctx.currentTime + startOffset + dur + 0.02);
    };
    playTone(659.25, 0, 0.14);
    playTone(880, 0.13, 0.18);
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 500);
  } catch {
    // Ignore audio autoplay restrictions
  }
}

async function init(): Promise<void> {
  setupNativeWindowInteractions();
  window.addEventListener("resize", () => requestAnimationFrame(() => reportStageLayout()));
  document.addEventListener("mouseleave", () => collapseRailIfHoverExpanded(false));
  window.addEventListener("blur", () => collapseRailIfHoverExpanded(false));
  document.addEventListener("mousemove", (ev) => {
    if (railHoverExpanded && ev.clientX > 292) {
      collapseRailIfHoverExpanded(false);
    }
  });
  api.onSnapshot((next) => {
    const nextPendingIds = new Set(
      (next.accountBotStates || []).filter((b) => b.status === "needs_auth").map((b) => b.accountId)
    );
    let hasNewlyPending = false;
    for (const id of nextPendingIds) {
      if (!lastPendingAuthIds.has(id)) {
        hasNewlyPending = true;
        break;
      }
    }
    lastPendingAuthIds = nextPendingIds;
    if (hasNewlyPending) {
      playPendingAuthChime();
    }

    // Surface clear toast feedback when downloads finish or fail (so tiny instant downloads never feel silent).
    const nextDownloads = next.downloads || [];
    let pendingDownloadToast: { text: string; isError: boolean } | null = null;
    if (downloadsInitialized) {
      for (const d of nextDownloads) {
        const prevSt = seenDownloadStates.get(d.id);
        if (d.status === "done" && prevSt !== "done") {
          pendingDownloadToast = {
            text: bi(`下载完成：${d.filename}`, `Downloaded: ${d.filename}`),
            isError: false,
          };
        } else if (d.status === "error" && prevSt !== "error") {
          pendingDownloadToast = {
            text: bi(`下载失败：${d.filename}`, `Download failed: ${d.filename}`),
            isError: true,
          };
        }
      }
    }
    seenDownloadStates.clear();
    for (const d of nextDownloads) seenDownloadStates.set(d.id, d.status);
    downloadsInitialized = true;

    // Track per-account unread replies when a background account finishes working
    // and auto-mark single-account video quota cooldown on false -> true edge transitions.
    const nextBotStatusMap = new Map<string, string>();
    const nextVideoLimitHitIds = new Set<string>();
    let liveVcMap: VideoCooldownMap | null = null;
    for (const b of next.accountBotStates || []) {
      nextBotStatusMap.set(b.accountId, b.status);
      if (b.videoLimitHit) {
        nextVideoLimitHitIds.add(b.accountId);
        if (!lastVideoLimitHitIds.has(b.accountId)) {
          if (!liveVcMap) liveVcMap = loadVideoCooldowns();
          if (!isVideoCooldownActive(b.accountId, liveVcMap)) {
            markAccountVideoCooldown(b.accountId, "auto_quota_limit");
            liveVcMap = loadVideoCooldowns();
          }
        }
      }
    }
    lastVideoLimitHitIds.clear();
    for (const id of nextVideoLimitHitIds) lastVideoLimitHitIds.add(id);
    const validAccIds = new Set(next.accounts.map((a) => a.id));
    for (const id of Array.from(unreadAccountIds)) {
      if (!validAccIds.has(id)) unreadAccountIds.delete(id);
    }
    for (const id of Array.from(lastBotStatusByAccount.keys())) {
      if (!validAccIds.has(id)) lastBotStatusByAccount.delete(id);
    }
    for (const acc of next.accounts) {
      const prevStatus = lastBotStatusByAccount.get(acc.id) || "idle";
      const curStatus = nextBotStatusMap.get(acc.id) || "idle";
      const isVisible =
        next.activeSection === "accounts" &&
        (next.activeAccountId === acc.id || splitSecondaryAccountId === acc.id);
      if (isVisible) {
        unreadAccountIds.delete(acc.id);
      } else if (prevStatus === "working" && curStatus === "idle") {
        unreadAccountIds.add(acc.id);
      }
      lastBotStatusByAccount.set(acc.id, curStatus);
    }

    const prevActiveId = snapshot?.activeAccountId ?? null;
    if (splitSecondaryAccountId) {
      if (!next.accounts.some((a) => a.id === splitSecondaryAccountId)) {
        splitSecondaryAccountId = null;
        splitDualSend = false;
      } else if (splitSecondaryAccountId === next.activeAccountId) {
        splitSecondaryAccountId = prevActiveId && prevActiveId !== next.activeAccountId ? prevActiveId : null;
      }
    }
    document.documentElement.dataset.platform = next.platform || "darwin";
    if (patchUpdateProgressInPlace(next) || patchDownloadProgressInPlace(next)) {
      snapshot = next;
      if (pendingDownloadToast) showToast(pendingDownloadToast.text, pendingDownloadToast.isError);
      return;
    }
    const prevSnap = snapshot;
    snapshot = next;
    scanSnapshotForRestrictions(next);
    // Never interrupt an active modal with unrelated background account/quota snapshots
    if (modal && modal.kind !== "update" && modal.kind !== "downloads") {
      if (modal.kind === "relay") {
        const relaySame =
          JSON.stringify(prevSnap?.relayState ?? null) === JSON.stringify(next.relayState ?? null) &&
          JSON.stringify(prevSnap?.settings?.relay ?? null) === JSON.stringify(next.settings?.relay ?? null);
        if (relaySame) return;
      } else {
        return;
      }
    }
    if (pendingDownloadToast) showToast(pendingDownloadToast.text, pendingDownloadToast.isError);
    render();
    maybeAutoPromptUpdate(next);
  });
  snapshot = await api.getSnapshot();
  for (const d of snapshot.downloads || []) seenDownloadStates.set(d.id, d.status);
  downloadsInitialized = true;
  scanSnapshotForRestrictions(snapshot);
  document.documentElement.dataset.platform = snapshot.platform || "darwin";
  render();
  maybeAutoPromptUpdate(snapshot);
  try {
    const seen = localStorage.getItem("muse_whats_new_seen_version");
    const curVer = normalizeVersionTag(snapshot.appVersion);
    if (!modal && shouldAutoShowWhatsNew(curVer, seen)) {
      localStorage.setItem("muse_whats_new_seen_version", curVer);
      void openModal({ kind: "whats_new", version: curVer });
    }
  } catch {}
}

void init();
