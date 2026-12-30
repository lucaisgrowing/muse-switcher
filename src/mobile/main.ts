import {
  buildPairingShareUrl,
  clearConnection,
  consumeUrlPairing,
  loadSavedConnection,
  parsePairingInput,
  RelayTransport,
  saveConnection,
  syncUrlHash,
  type ConnectionConfig,
  type TransportStatus,
} from "./transport";
import { initials } from "./initials";
import { setTaiwanLiveConversion } from "../renderer/i18n-dom-zh-tw";
import { setMobileIndonesianLiveConversion } from "./i18n-dom-id-mobile";
import { loadMobileLangPref, resolveMobileLang, saveMobileLangPref, type MobileLangPref } from "./lang";
import { groupBubbleBody } from "./group-bubble";

interface QuotaDetail {
  planLabel: string;
  planValue: string;
  planSubtext: string | null;
  planUsedPercent: number | null;
  extraLabel: string | null;
  extraValue: string | null;
  extraSubtext: string | null;
  extraUsedPercent: number | null;
}

interface MobileAccount {
  id: string;
  alias: string;
  email: string | null;
  avatarUrl: string | null;
  authState: "unknown" | "authenticated" | "logged_out";
  botState: "idle" | "working" | "needs_auth";
  quotaText: string | null;
  quotaPercent: number | null;
  quotaDetail: QuotaDetail | null;
  pinned?: boolean;
  tags?: string[];
  warm?: boolean;
}

interface MobileGroupMember {
  kind: string;
  id: string;
  name: string;
}

interface MobileGroupMessage {
  id: string;
  role: "user" | "member";
  senderName: string;
  content: string;
  status: string;
  error?: string | null;
  createdAtMs: number;
}

interface MobileGroup {
  id: string;
  name: string;
  workflowMode: string;
  members: MobileGroupMember[];
  messageCount: number;
  lastPreview: string;
  messages?: MobileGroupMessage[];
}

interface QuickPrompt {
  id: string;
  label: string;
  content: string;
}

interface RelaySnapshot {
  hostName: string;
  platform: string;
  appVersion: string;
  activeAccountId: string | null;
  accounts: MobileAccount[];
  groups: MobileGroup[];
  quickPrompts: QuickPrompt[];
  ts: number;
}

interface ChatVideo {
  poster?: string;
  url?: string;
  isBlob?: boolean;
}

interface ChatLink {
  label: string;
  url: string;
}

interface ChatCard {
  kind: "space" | "file" | "card";
  title: string;
  subtitle?: string;
  badge?: string;
  href?: string;
}

interface ChatAudio {
  url?: string;
  durationSec?: number;
  isBlob?: boolean;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  images?: string[];
  videos?: ChatVideo[];
  audios?: ChatAudio[];
  links?: ChatLink[];
  cards?: ChatCard[];
  options?: string[];
}

interface RelayChatData {
  accountId: string;
  title: string;
  url: string;
  isGenerating: boolean;
  hasPendingApproval: boolean;
  approvalDetail?: string;
  messages: ChatMessage[];
}

interface PendingPhotoAttachment {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
}

interface RelayThreadItem {
  id: string;
  title: string;
  preview?: string;
  href?: string;
  active?: boolean;
  unread?: boolean;
  isSideChat?: boolean;
}

interface RelayNavTab {
  label: string;
  href?: string;
  pathname?: string;
  active?: boolean;
  unread?: boolean;
}

interface RelayThreadsData {
  accountId: string;
  url: string;
  title: string;
  threads: RelayThreadItem[];
  sideChats?: RelayThreadItem[];
  spaces?: RelayThreadItem[];
  navTabs: RelayNavTab[];
  newSideChatLabel?: string;
  newSpaceLabel?: string;
}

interface RelaySpacesListData {
  accountId: string;
  title: string;
  url: string;
  spaces: RelayThreadItem[];
  items?: RelaySectionItem[];
  actions?: { label: string }[];
  navTabs?: RelayNavTab[];
  newSpaceLabel?: string;
  summaryText?: string;
}

interface RelaySpaceDetailData {
  accountId: string;
  title: string;
  url: string;
  tabs?: RelaySectionTab[];
  items: RelaySectionItem[];
  actions: { label: string }[];
  summaryText?: string;
  spaceHtml?: string;
  spaceCss?: string;
  spaceLinks?: string[];
  spaceBaseUrl?: string;
  spaceHtmlClass?: string;
  spaceHtmlTheme?: string;
  spaceHtmlStyle?: string;
  spaceIsFullDoc?: boolean;
  visibleTextLen?: number;
  spaceBg?: string;
  spaceColor?: string;
  spaceSource?: string;
  hasIframe?: boolean;
  hasCrossOriginIframe?: boolean;
  snapshotDataUrl?: string;
  cropRect?: { x: number; y: number; w: number; h: number } | null;
  hasComposer?: boolean;
  isGenerating?: boolean;
  messages?: ChatMessage[];
  diag?: {
    iframeCount?: number;
    childFrames?: number;
    hasSrcdoc?: boolean;
    mainIsChatLike?: boolean;
    source?: string;
  };
}

interface RelaySectionTab {
  label: string;
  href?: string;
  active?: boolean;
}

interface RelaySectionItem {
  title: string;
  subtitle?: string;
  href?: string;
  isToggle?: boolean;
  checked?: boolean;
}

interface RelaySectionData {
  accountId: string;
  section: string;
  isDialog?: boolean;
  title: string;
  url: string;
  tabs?: RelaySectionTab[];
  items: RelaySectionItem[];
  actions: { label: string }[];
  navTabs?: RelayNavTab[];
  summaryText?: string;
}

interface RelayMobileMirrorData {
  accountId: string;
  title: string;
  url: string;
  width: number;
  height: number;
  snapshotDataUrl?: string;
  frameHash?: string;
  unchanged?: boolean;
}

type ViewMode = "account_chat" | "spaces" | "groups" | "group_chat" | "account_settings" | "relay_settings";

const LAST_ACC_KEY = "muse_mobile_last_account_v1";
const GITHUB_REPO_URL = "https://github.com/lucaisgrowing/muse-switcher";
const GITHUB_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55v-1.94c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.13v3.16c0 .31.21.66.79.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/></svg>`;

let transport: RelayTransport | null = null;
let transportStatus: TransportStatus = { connected: false, hostOnline: false, latencyMs: null, error: null };
let snapshot: RelaySnapshot | null = null;
let viewMode: ViewMode = "account_chat";
let openAccountId: string | null = null;
let openGroupId: string | null = null;
let switcherOpen = false;
let threadsDrawerOpen = false;
let threadsLoading = false;
let sectionLoading = false;
let quickPromptsOpen = false;
let chatCache = new Map<string, RelayChatData>();
let threadsCache = new Map<string, RelayThreadsData>();
let spacesListCache = new Map<string, RelaySpacesListData>();
let mobileMirrorCache = new Map<string, RelayMobileMirrorData>();
let mobileMirrorSupported: boolean | null = null;
let mobileMirrorBusy = false;
let mobileMirrorInFlight = false;
let mobileMirrorSeq = 0;
let mobileMirrorFollowupTimer: number | null = null;
let activeSpaceDetail: RelaySpaceDetailData | null = null;
let spaceViewMode: "native" | "snapshot" = "native";
let spaceInteracting = false;
let spaceOpenSeq = 0;
let spaceInteractSeq = 0;
let spaceBridgeNonce = "";

function resetSpaceUiState(): void {
  spaceOpenSeq += 1;
  spaceInteractSeq += 1;
  activeSpaceDetail = null;
  sectionLoading = false;
  spaceInteracting = false;
}
let sectionCache = new Map<string, RelaySectionData>();
let optimisticUserMsg = new Map<string, { text: string; atMs: number }>();
let groupCache = new Map<string, MobileGroup>();
let sending = false;
let toastMsg: string | null = null;
let toastTimer: number | null = null;
let pollTimer: number | null = null;
let lastRenderedChatFp = "";
let lastRenderedGroupFp = "";
let lastRenderedSnapFp = "";
let pendingPhotos: PendingPhotoAttachment[] = [];
let lightboxImageSrc: string | null = null;

function esc(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeImageDataUrl(raw?: string | null): string {
  const s = String(raw || "").trim();
  return /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(s) ? s : "";
}

function safeChatImageUrl(raw?: string | null): string {
  const s = String(raw || "").trim();
  if (/^https?:\/\/[^\s"'<>]+$/i.test(s)) return s;
  return safeImageDataUrl(s);
}

function sanitizeCssValue(raw?: string | null): string {
  const s = String(raw || "").trim();
  if (!s || /[<>;{}()\\]|url\s*\(|expression\s*\(/i.test(s)) return "";
  return s.slice(0, 64);
}

function sanitizeSpaceHtml(raw: string, isFullDoc: boolean): string {
  const cleaned = String(raw || "").replace(/\[\[hatch_widget:[^\]]+\]\]/gi, "");
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(cleaned, "text/html");
    doc.querySelectorAll("script, iframe, object, embed, applet, frame, frameset, meta[http-equiv], base").forEach((el) => el.remove());
    doc.querySelectorAll("*").forEach((el) => {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value.trim();
        if (name.startsWith("on") || name === "srcdoc") {
          el.removeAttribute(attr.name);
        } else if (
          (name === "href" || name === "src" || name === "action" || name === "formaction" || name === "xlink:href") &&
          /^(?:javascript|vbscript|data:text\/html):/i.test(val.replace(/[\s\u0000-\u001f]+/g, ""))
        ) {
          el.removeAttribute(attr.name);
        }
      }
    });
    if (isFullDoc) {
      return `<!doctype html>\n${doc.documentElement.outerHTML}`;
    }
    return doc.body.innerHTML;
  } catch {
    return esc(cleaned);
  }
}

function nextSpaceBridgeNonce(): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("") || String(Date.now());
}

function renderMarkdownLite(raw: string): string {
  const cleaned = String(raw || "").replace(/\[\[hatch_widget:[^\]]+\]\]/gi, "").trim();
  const placeholders: string[] = [];
  const hold = (snippet: string): string => {
    const idx = placeholders.length;
    placeholders.push(snippet);
    return `\u0000HOLD${idx}\u0000`;
  };
  let html = esc(cleaned);
  html = html.replace(/```([\s\S]*?)```/g, (_m, code) => hold(`<pre><code>${code.trim()}</code></pre>`));
  html = html.replace(/`([^`\n]+)`/g, (_m, code) => hold(`<code>${code}</code>`));
  html = html.replace(/\[([^\]]{1,120})\]\((https?:\/\/[^\s<>"')]+)\)/g, (_m, label, url) =>
    hold(`<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`)
  );
  html = html.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(
    /(https?:\/\/[^\s<>"')]+)/g,
    '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'
  );
  return html.replace(/\u0000HOLD(\d+)\u0000/g, (_m, idx) => placeholders[Number(idx)] ?? "");
}

function renderApprovalBannerHtml(needsApproval: boolean, detail?: string): string {
  if (!needsApproval) return "";
  const cleanDetail = String(detail || "").trim().slice(0, 220);
  return `<div class="approval-banner">
    <div class="approval-info">
      <div class="approval-title">⚠️ 该账号有待确认的工具授权</div>
      ${cleanDetail ? `<div class="approval-detail">${esc(cleanDetail)}</div>` : ""}
    </div>
    <div class="approval-actions">
      <button class="btn sm" id="btn-deny-pending">拒绝</button>
      <button class="btn sm primary" id="btn-approve-pending">允许</button>
    </div>
  </div>`;
}

async function compressPhotoFile(file: File): Promise<PendingPhotoAttachment | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(null);
      img.onload = () => {
        try {
          const maxSide = 1200;
          const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
          const cw = Math.max(1, Math.round((img.width || 1) * scale));
          const ch = Math.max(1, Math.round((img.height || 1) * scale));
          const canvas = document.createElement("canvas");
          canvas.width = cw;
          canvas.height = ch;
          const ctx = canvas.getContext("2d");
          if (!ctx) { resolve(null); return; }
          ctx.drawImage(img, 0, 0, cw, ch);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
          if (!dataUrl || !dataUrl.startsWith("data:image/")) { resolve(null); return; }
          resolve({
            id: `mob_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
            name: (file.name || "photo.jpg").replace(/\.[^.]+$/, "") + ".jpg",
            mimeType: "image/jpeg",
            dataUrl,
          });
        } catch {
          resolve(null);
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

function showToast(msg: string, ms = 2200): void {
  toastMsg = msg;
  renderToast();
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastMsg = null;
    renderToast();
  }, ms);
}

function renderToast(): void {
  let el = document.getElementById("muse-mobile-toast");
  if (!toastMsg) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement("div");
    el.id = "muse-mobile-toast";
    el.className = "toast";
    document.body.appendChild(el);
  }
  el.textContent = toastMsg;
}

function saveLastAccountId(id: string): void {
  try {
    localStorage.setItem(LAST_ACC_KEY, id);
  } catch {
    // ignore
  }
}

function loadLastAccountId(): string | null {
  try {
    return localStorage.getItem(LAST_ACC_KEY);
  } catch {
    return null;
  }
}

function getSortedAccounts(): MobileAccount[] {
  const accounts = snapshot?.accounts ?? [];
  return [...accounts].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
}

function ensureActiveAccountSelected(): void {
  const accounts = getSortedAccounts();
  if (accounts.length === 0) {
    openAccountId = null;
    return;
  }
  if (openAccountId && accounts.some((a) => a.id === openAccountId)) return;
  const saved = loadLastAccountId();
  if (saved && accounts.some((a) => a.id === saved)) {
    openAccountId = saved;
    return;
  }
  if (snapshot?.activeAccountId && accounts.some((a) => a.id === snapshot!.activeAccountId)) {
    openAccountId = snapshot.activeAccountId;
    return;
  }
  openAccountId = accounts[0].id;
}

function connDotClass(): string {
  if (!transport) return "";
  if (transportStatus.connected && transportStatus.hostOnline) return "ok";
  if (transportStatus.connected) return "warn";
  return "err";
}

function accountDotClass(acc: MobileAccount): string {
  if (acc.botState === "needs_auth") return "warn";
  if (acc.botState === "working") return "working";
  if (acc.authState === "authenticated") return "ok";
  if (acc.authState === "logged_out") return "err";
  return "";
}

function accountQuotaBrief(acc: MobileAccount): { pct: number; label: string; isExtra: boolean } {
  const q = acc.quotaDetail;
  if (q) {
    const basePct = q.planUsedPercent ?? acc.quotaPercent ?? 0;
    if (basePct >= 99 && q.extraLabel) {
      return {
        pct: q.extraUsedPercent ?? 0,
        label: `基础满 · 额外 ${q.extraUsedPercent ?? 0}%`,
        isExtra: true,
      };
    }
    return {
      pct: basePct,
      label: `${q.planLabel || "基础"} ${basePct}%`,
      isExtra: false,
    };
  }
  const p = acc.quotaPercent ?? 0;
  return { pct: p, label: acc.quotaText || (acc.quotaPercent != null ? `已用 ${p}%` : "在线"), isExtra: false };
}

function autoResizeTextarea(el: HTMLTextAreaElement): void {
  el.style.height = "auto";
  el.style.height = `${Math.min(118, Math.max(32, el.scrollHeight))}px`;
}

function buildAccountMessagesHtml(acc: MobileAccount): { html: string; fp: string; isWorking: boolean; needsApproval: boolean; approvalDetail: string } {
  const chat = chatCache.get(acc.id);
  const opt = optimisticUserMsg.get(acc.id);
  const msgs: ChatMessage[] = [...(chat?.messages ?? [])];
  if (opt && Date.now() - opt.atMs < 45000) {
    const alreadyIn = msgs.some((m) => m.role === "user" && m.content.trim() === opt.text.trim());
    if (!alreadyIn) msgs.push({ role: "user", content: opt.text });
  }
  const isWorking = Boolean(chat?.isGenerating || acc.botState === "working");
  const needsApproval = Boolean(chat?.hasPendingApproval || acc.botState === "needs_auth");
  const approvalDetail = String(chat?.approvalDetail || "").trim();
  const mediaSig = msgs
    .map(
      (m) =>
        `${m.images?.length || 0}:${m.videos?.length || 0}:${m.audios?.length || 0}/${m.audios?.filter((a) => Boolean(a.url)).length || 0}:${m.cards?.length || 0}:${m.options?.length || 0}:${m.links?.length || 0}`
    )
    .join(",");
  const fp = `${acc.id}|${isWorking ? 1 : 0}|${needsApproval ? 1 : 0}|${approvalDetail.slice(0, 40)}|${msgs.length}|${mediaSig}|${msgs[msgs.length - 1]?.content.slice(-80) || ""}|${chat ? 1 : 0}`;

  if (!chat && msgs.length === 0) {
    return {
      fp,
      isWorking,
      needsApproval,
      approvalDetail,
      html: `
        <div class="skeleton-wrap">
          <div class="skel-bubble" style="width:68%;align-self:flex-start"></div>
          <div class="skel-bubble" style="width:52%;align-self:flex-end"></div>
          <div class="skel-bubble" style="width:76%;align-self:flex-start;height:66px"></div>
        </div>
      `,
    };
  }

  const body =
    msgs.length === 0
      ? `<div class="empty-state">
          <div>当前会话暂无消息，直接发一条消息开始吧</div>
          <button class="btn sm" id="btn-sync-history-empty" style="margin-top:12px">↻ 重新同步历史记录</button>
        </div>`
      : `<div class="history-top-bar">
            <button class="history-pill-btn" id="btn-load-earlier">↑ 加载更早历史</button>
          </div>` +
        msgs
          .map((m, idx) => {
            const prevRole = idx > 0 ? msgs[idx - 1].role : null;
            const showSender = prevRole !== m.role;
            const imgsHtml =
              Array.isArray(m.images) && m.images.length > 0
                ? `<div class="msg-imgs">${m.images
                    .map((src) => safeChatImageUrl(src))
                    .filter(Boolean)
                    .map((src) => `<img class="msg-img" src="${esc(src)}" alt="" loading="lazy" />`)
                    .join("")}</div>`
                : "";
            const videosHtml =
              Array.isArray(m.videos) && m.videos.length > 0
                ? `<div class="msg-videos">${m.videos
                    .map((v) => {
                      const poster = safeChatImageUrl(v.poster);
                      const vUrl = v.url && /^https?:\/\/[^\s"'<>]+$/i.test(v.url) ? v.url : "";
                      if (vUrl) {
                        return `<div class="msg-video-card"><video class="msg-video" controls playsinline preload="metadata"${poster ? ` poster="${esc(poster)}"` : ""} src="${esc(vUrl)}"></video></div>`;
                      }
                      return `<div class="msg-video-card">${poster ? `<img class="msg-img" src="${esc(poster)}" alt="" loading="lazy" />` : ""}<div class="msg-video-badge">🎬 视频已生成 · 可在电脑端查看或下载原片</div></div>`;
                    })
                    .join("")}</div>`
                : "";
            const audiosHtml =
              Array.isArray(m.audios) && m.audios.length > 0
                ? `<div class="msg-audios">${m.audios
                    .map((a) => {
                      const aUrl =
                        a.url &&
                        (/^https?:\/\/[^\s"'<>]+$/i.test(a.url) ||
                          /^data:audio\/[a-z0-9.+-]+(?:;[a-z0-9.=_-]+)*;base64,[A-Za-z0-9+/=]+$/i.test(a.url))
                          ? a.url
                          : "";
                      const durLabel = a.durationSec && a.durationSec > 0 ? `${a.durationSec}"` : "";
                      if (aUrl) {
                        return `<div class="msg-audio-card"><audio class="msg-audio" controls preload="metadata" src="${esc(aUrl)}"></audio></div>`;
                      }
                      return `<div class="msg-audio-card fallback"><span class="msg-audio-wave">${VOICE_WAVE_SVG}</span><span>语音消息${durLabel ? ` · ${durLabel}` : ""} · 可在电脑端收听</span></div>`;
                    })
                    .join("")}</div>`
                : "";
            const linksHtml =
              Array.isArray(m.links) && m.links.length > 0
                ? `<div class="msg-links">${m.links
                    .filter((l) => l && typeof l.url === "string" && /^https?:\/\/[^\s"'<>]+$/i.test(l.url))
                    .map((l) => `<a class="msg-link-chip" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">🔗 ${esc(l.label || l.url)}</a>`)
                    .join("")}</div>`
                : "";
            const cardsHtml =
              Array.isArray(m.cards) && m.cards.length > 0
                ? `<div class="msg-cards">${m.cards
                    .map((c) => {
                      const isSpace = c.kind === "space";
                      const badge = esc(c.badge || (isSpace ? "Space" : "FILE"));
                      const safeHref = c.href && /^https?:\/\/[^\s"'<>]+$/i.test(c.href) ? c.href : "";
                      const sub = c.subtitle ? `<div class="msg-card-sub">${esc(c.subtitle)}</div>` : "";
                      if (isSpace) {
                        return `<button type="button" class="msg-rich-card is-space" data-relay-open-space-href="${esc(safeHref)}" data-relay-open-space-title="${esc(c.title)}"><span class="msg-card-badge space">${badge}</span><span class="msg-card-body"><span class="msg-card-title">${esc(c.title)}</span>${sub}</span><span class="msg-card-arrow">›</span></button>`;
                      }
                      return `<div class="msg-rich-card is-file"><span class="msg-card-badge file">${badge}</span><span class="msg-card-body"><span class="msg-card-title">${esc(c.title)}</span>${sub}</span></div>`;
                    })
                    .join("")}</div>`
                : "";
            const optionsHtml =
              m.role === "assistant" && Array.isArray(m.options) && m.options.length > 0
                ? `<div class="msg-options">${m.options
                    .map((opt) => `<button type="button" class="msg-option-pill" data-relay-option="${esc(opt)}">${esc(opt)}</button>`)
                    .join("")}</div>`
                : "";
            const textHtml = m.content ? renderMarkdownLite(m.content) : "";
            const roleCls = m.role === "user" ? "user" : "assistant";
            const senderHtml = showSender
              ? roleCls === "assistant"
                ? `<div class="msg-sender">
                    <span class="msg-mini-av">${acc.avatarUrl ? `<img src="${esc(acc.avatarUrl)}" alt="" />` : esc(initials(acc.alias))}</span>
                    <span>${esc(acc.alias)}</span>
                  </div>`
                : `<div class="msg-sender user-side"><span>我</span></div>`
              : "";
            return `
            <div class="msg-row ${roleCls}">
              ${senderHtml}
              <div class="bubble" data-no-i18n="1">${textHtml}${imgsHtml}${videosHtml}${audiosHtml}${cardsHtml}${linksHtml}${optionsHtml}</div>
            </div>
          `;
          })
          .join("");

  const workingHtml = isWorking
    ? `<div class="msg-row assistant">
        <div class="bubble" style="display:inline-flex;align-items:center;gap:9px;color:var(--text-muted)">
          <span class="typing-dots"><i></i><i></i><i></i></span>
          <span style="font-size:13.5px">Muse 正在思考回复…</span>
          <button class="btn-stop-gen" id="btn-stop-generation" type="button">■ 停止</button>
        </div>
      </div>`
    : "";

  return { fp, isWorking, needsApproval, approvalDetail, html: body + workingHtml };
}

function buildGroupMessagesHtml(grp: MobileGroup | undefined): { html: string; fp: string } {
  const msgs = grp?.messages ?? [];
  const last = msgs[msgs.length - 1];
  const fp = `${grp?.id || ""}|${msgs.length}|${last?.status || ""}|${last?.content.slice(-80) || ""}`;
  if (msgs.length === 0) {
    return { fp, html: `<div class="empty-state">群聊还没有消息，点下方 @成员 或直接发送</div>` };
  }
  const html = msgs
    .map((m) => {
      const isUser = m.role === "user";
      const statusTag =
        m.status === "streaming" || m.status === "pending"
          ? `<span class="badge working"><span class="pulse-dot"></span>回复中</span>`
          : m.status === "error" || m.status === "needs_auth"
            ? `<span class="badge err">${m.status === "needs_auth" ? "待授权" : "失败"}</span>`
            : "";
      // Member replies keep their original text; Muse Switcher's own placeholder / error text
      // follows the UI language (zh-TW converts it).
      const body = groupBubbleBody(m);
      return `
        <div class="msg-row ${isUser ? "user" : "assistant"}">
          ${!isUser ? `<div class="msg-sender">${esc(m.senderName)} ${statusTag}</div>` : ""}
          <div class="bubble"${body.isSystemText ? "" : ' data-no-i18n="1"'}>${renderMarkdownLite(body.text)}</div>
        </div>
      `;
    })
    .join("");
  return { fp, html };
}

function renderBrandBar(): string {
  const modeTxt = !transport
    ? "手机互联"
    : transportStatus.hostOnline
      ? `${transport.config.mode === "relay" ? "E2EE" : "LAN"}${transportStatus.latencyMs != null ? ` · ${transportStatus.latencyMs}ms` : ""}`
      : transportStatus.error
        ? "重连中"
        : "连接中";
  return `
    <div class="brand-bar">
      <div class="brand-bar-left">
        <img class="brand-mini-ico" src="./icon-192.png" alt="" />
        <span class="brand-title">Muse Switcher</span>
      </div>
      <div class="brand-bar-right">
        ${
          transport
            ? `<button class="brand-status-pill ${viewMode === "relay_settings" ? "active" : ""}" id="btn-open-relay-settings" title="Relay 手机互联连接设置" aria-label="Relay 连接设置">
                <span class="conn-dot ${connDotClass()}"></span>
                <span id="brand-status-text">${esc(modeTxt)}</span>
              </button>`
            : `<span class="brand-status-pill">
                <span class="conn-dot ${connDotClass()}"></span>
                <span>${esc(modeTxt)}</span>
              </span>`
        }
        <a class="brand-gh-link" href="${GITHUB_REPO_URL}" target="_blank" rel="noopener noreferrer" title="Muse Switcher GitHub" aria-label="GitHub 开源仓库">
          ${GITHUB_SVG}
        </a>
      </div>
    </div>
  `;
}

function renderBottomTabBar(): string {
  if (!transport) return "";
  const grpCount = snapshot?.groups.length ?? 0;
  const isChat = viewMode === "account_chat";
  const isSpaces = viewMode === "spaces";
  const isGroups = viewMode === "groups" || viewMode === "group_chat";
  const isAccSettings = viewMode === "account_settings";
  return `
    <nav class="bottom-tabbar" aria-label="Muse 导航">
      <button class="tabbar-btn ${isChat ? "active" : ""}" data-nav-tab="account_chat">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
        <span>对话</span>
      </button>
      <button class="tabbar-btn ${isSpaces ? "active" : ""}" data-nav-tab="spaces">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="7" x="3" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="14" rx="1.5"/><rect width="7" height="7" x="3" y="14" rx="1.5"/></svg>
        <span>空间</span>
      </button>
      <button class="tabbar-btn ${isGroups ? "active" : ""}" data-nav-tab="groups">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        ${grpCount > 0 ? `<span class="tabbar-badge">${grpCount}</span>` : ""}
        <span>群聊</span>
      </button>
      <button class="tabbar-btn ${isAccSettings ? "active" : ""}" data-nav-tab="account_settings">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
        <span>账号设置</span>
      </button>
    </nav>
  `;
}

function renderThreadsDrawerSheet(): string {
  if (!threadsDrawerOpen) return "";
  const acc = openAccountId ? snapshot?.accounts.find((a) => a.id === openAccountId) : null;
  const tData = openAccountId ? threadsCache.get(openAccountId) : null;
  const threads = tData?.threads ?? [];
  const newLabel = tData?.newSideChatLabel ? `+ ${tData.newSideChatLabel.replace(/^\+\s*/, "")}` : "+ 新对话";

  return `
    <div class="switcher-backdrop" id="threads-backdrop"></div>
    <div class="switcher-sheet" role="dialog" aria-modal="true" aria-label="旁聊列表">
      <div class="sheet-grabber-wrap" id="btn-close-threads">
        <div class="sheet-grabber"></div>
      </div>
      <div class="switcher-panel-head">
        <div class="switcher-panel-title">
          <span>旁聊 · ${esc(acc?.alias || "Muse")}</span>
        </div>
        <div style="display:flex;gap:6px;align-items:center">
          <button class="btn sm" id="btn-drawer-new-chat" data-new-side-label="${esc(tData?.newSideChatLabel || "")}">${esc(newLabel)}</button>
          <button class="icon-btn" id="btn-drawer-refresh-threads" style="width:30px;height:30px" title="刷新旁聊列表" aria-label="刷新旁聊">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </div>
      <div class="switcher-list">
        ${
          threadsLoading && threads.length === 0
            ? `<div class="empty-state" style="padding:24px 12px">正在从电脑端同步旁聊列表…</div>`
            : threads.length === 0
              ? `<div class="empty-state" style="padding:20px 12px">
                  <div>当前账号暂无旁聊，点右上角可新建或刷新</div>
                </div>`
              : threads
                  .map(
                    (t, i) => `
                  <button class="thread-item ${t.active ? "active" : ""}" data-select-thread-idx="${i}" data-thread-href="${esc(t.href || "")}" data-thread-label="${esc(t.title)}">
                    <div class="thread-ico">
                      ${
                        t.isSideChat
                          ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>`
                          : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`
                      }
                      ${t.unread ? `<span class="unread-dot" style="top:-2px;right:-2px"></span>` : ""}
                    </div>
                    <div class="thread-meta">
                      <div class="thread-title">${esc(t.title)}</div>
                      ${t.preview ? `<div class="thread-sub">${esc(t.preview)}</div>` : ""}
                    </div>
                    ${
                      t.active
                        ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`
                        : ""
                    }
                  </button>
                `
                  )
                  .join("")
        }
      </div>
      <div class="switcher-foot">
        <button class="sw-foot-btn" id="btn-drawer-go-main">💬 主聊天</button>
        <button class="sw-foot-btn" id="btn-drawer-go-spaces">🗂️ 空间</button>
        <button class="sw-foot-btn" id="btn-drawer-go-acc-settings">⚙️ 账号设置</button>
      </div>
    </div>
  `;
}

function renderPairingScreen(): string {
  return `
    <header class="app-header">
      ${renderBrandBar()}
      <div class="header-main-row">
        <div class="header-left">
          <div class="avatar sm" style="background:transparent"><img src="./icon-192.png" alt="Muse Switcher" /></div>
          <div>
            <div class="header-title">手机互联 · 配对电脑</div>
            <div class="header-sub">通过一个移动端管理电脑上的全部 Muse 账号</div>
          </div>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      <div class="card">
        <h2>扫码或粘贴配对链接</h2>
        <p>在电脑端 Muse Switcher 打开顶栏「手机互联」开启服务，直接用手机相机扫描二维码即可自动连接；也可以复制配对链接粘贴在下方：</p>
        <div class="field">
          <label for="pair-url-input">完整配对链接（请从电脑端点「复制配对链接」）</label>
          <textarea id="pair-url-input" rows="3" autocapitalize="none" autocorrect="off" placeholder="粘贴电脑端复制的完整链接（必须包含 #pair=... 或 #relay=...&room=...&key=...）"></textarea>
        </div>
        <button id="btn-pair-submit" class="btn primary" style="width:100%">连接电脑端</button>
      </div>
      <div class="card">
        <h2>提示</h2>
        <p>• <strong>局域网 / Tailscale 直连</strong>：手机和电脑在同一 Wi-Fi（或 Tailscale）下零配置直连。</p>
        <p>• <strong>出门 4G/5G 远程连接</strong>：可在电脑端配置免费的 Cloudflare Worker 中继地址，所有对话经 AES-256-GCM 端到端加密传输。</p>
        <p style="margin-bottom:0">• <strong>凭证安全提示</strong>：为兼容主屏幕 PWA，配对密钥保存在当前浏览器本地存储（<code>localStorage</code>）中；共享设备或录屏后，请在电脑端点击「重置配对密钥」立即作废旧令牌。</p>
      </div>
    </main>
  `;
}

function renderAccountSwitcherSheet(): string {
  if (!switcherOpen) return "";
  const sorted = getSortedAccounts();

  return `
    <div class="switcher-backdrop" id="switcher-backdrop"></div>
    <div class="switcher-sheet" role="dialog" aria-modal="true" aria-label="切换 Muse 账号">
      <div class="sheet-grabber-wrap" id="btn-close-sheet">
        <div class="sheet-grabber"></div>
      </div>
      <div class="switcher-panel-head">
        <div class="switcher-panel-title">
          <span class="conn-dot ${connDotClass()}"></span>
          <span>切换 Muse 账号 (${sorted.length})</span>
        </div>
        <button class="icon-btn" id="btn-sw-refresh" style="width:30px;height:30px" title="同步状态与额度" aria-label="同步状态">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
      ${
        sorted.length > 0
          ? `<div class="avatar-rail">
              ${sorted
                .map((acc) => {
                  const isCur = viewMode === "account_chat" && openAccountId === acc.id;
                  return `
                    <button class="avatar-rail-btn ${isCur ? "active" : ""}" data-switch-account="${esc(acc.id)}">
                      <div class="sw-av-wrap">
                        <div class="avatar lg">${
                          acc.avatarUrl ? `<img src="${esc(acc.avatarUrl)}" alt="" />` : esc(initials(acc.alias))
                        }</div>
                        <span class="sw-status-dot ${accountDotClass(acc)}"></span>
                      </div>
                      <span class="avatar-rail-name">${esc(acc.alias)}</span>
                    </button>
                  `;
                })
                .join("")}
            </div>`
          : ""
      }
      <div class="switcher-list">
        ${
          sorted.length === 0
            ? `<div class="empty-state" style="padding:20px 10px">暂无账号，请先在电脑端添加</div>`
            : sorted
                .map((acc) => {
                  const isCur = viewMode === "account_chat" && openAccountId === acc.id;
                  const qb = accountQuotaBrief(acc);
                  const statusLabel =
                    acc.botState === "needs_auth"
                      ? `<span class="badge warn">待授权</span>`
                      : acc.botState === "working"
                        ? `<span class="badge working"><span class="pulse-dot"></span>工作中</span>`
                        : "";
                  return `
                    <button class="switcher-item ${isCur ? "active" : ""}" data-switch-account="${esc(acc.id)}">
                      <div class="sw-meta">
                        <div class="sw-name-row">
                          <span class="sw-name">${acc.pinned ? "📌 " : ""}${esc(acc.alias)}</span>
                          ${statusLabel}
                        </div>
                        <div class="sw-quota-mini">
                          <div class="quota-bar"><div class="quota-fill ${qb.isExtra ? "extra" : qb.pct >= 98 ? "full" : ""}" style="width:${Math.min(100, Math.max(0, qb.pct))}%"></div></div>
                          <span>${esc(qb.label)}</span>
                        </div>
                      </div>
                      ${
                        isCur
                          ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`
                          : ""
                      }
                    </button>
                  `;
                })
                .join("")
        }
      </div>
      <div class="switcher-foot">
        <button class="sw-foot-btn" id="btn-sw-best">⚡ 最充裕</button>
        <button class="sw-foot-btn ${viewMode === "account_settings" ? "active" : ""}" id="btn-sw-acc-settings">⚙️ 账号设置</button>
        <button class="sw-foot-btn ${viewMode === "relay_settings" ? "active" : ""}" id="btn-sw-relay-conn">🔗 Relay 连接</button>
      </div>
    </div>
  `;
}

function renderComposerAccountBtn(): string {
  const sorted = getSortedAccounts();
  const activeAcc = sorted.find((a) => a.id === openAccountId) || sorted[0] || null;
  const hasAnyNeedsAuth = sorted.some((a) => a.botState === "needs_auth");
  const count = sorted.length;
  return `
    <button class="composer-av-btn" data-open-switcher="1" aria-expanded="${switcherOpen ? "true" : "false"}" aria-label="切换 Muse 账号">
      <div class="composer-av-circle">
        ${activeAcc?.avatarUrl ? `<img src="${esc(activeAcc.avatarUrl)}" alt="" />` : esc(initials(activeAcc?.alias || "M"))}
      </div>
      ${
        hasAnyNeedsAuth
          ? `<span class="composer-av-badge warn">!</span>`
          : count > 1
            ? `<span class="composer-av-badge">${count}</span>`
            : ""
      }
    </button>
  `;
}

function renderAccountChatScreen(accountId: string | null): string {
  const acc = accountId ? snapshot?.accounts.find((a) => a.id === accountId) : null;
  if (!acc) {
    return `
      <header class="app-header">
        ${renderBrandBar()}
        <div class="header-main-row">
          <div class="header-left">
            <span class="conn-dot ${connDotClass()}"></span>
            <div>
              <div class="header-title">正在同步账号</div>
              <div class="header-sub">${esc(transportStatus.error || "正在连接电脑端…")}</div>
            </div>
          </div>
          <div class="header-actions">
            <button class="icon-btn" id="btn-refresh-snapshot" aria-label="刷新">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            </button>
          </div>
        </div>
      </header>
      <main class="main-scroll">
        <div class="empty-state">${snapshot ? "电脑端还没有添加 Muse 账号" : "正在连接电脑端 Muse Switcher…"}</div>
      </main>
      ${renderBottomTabBar()}
      ${renderAccountSwitcherSheet()}
    `;
  }

  const built = buildAccountMessagesHtml(acc);
  lastRenderedChatFp = built.fp;
  const quickPrompts = snapshot?.quickPrompts ?? [];
  const qb = accountQuotaBrief(acc);
  const tData = threadsCache.get(acc.id);
  const hasUnreadThread = Boolean(tData?.threads?.some((t) => t.unread));
  const subText = built.isWorking
    ? "Muse 正在回复…"
    : transportStatus.error
      ? transportStatus.error
      : qb.label;

  return `
    <header class="app-header">
      ${renderBrandBar()}
      <div class="header-main-row">
        <button class="icon-btn hamburger-btn" id="btn-open-threads" title="旁聊与会话列表" aria-label="旁聊列表">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="16" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          ${hasUnreadThread ? `<span class="unread-dot"></span>` : ""}
        </button>
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${acc.avatarUrl ? `<img src="${esc(acc.avatarUrl)}" alt="" />` : esc(initials(acc.alias))}</div>
            <span class="sw-status-dot ${accountDotClass(acc)}"></span>
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${esc(acc.alias)}</span>
              <svg class="header-chevron ${switcherOpen ? "open" : ""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub" id="chat-header-sub">${esc(subText)}</div>
          </div>
        </button>
        <div class="header-actions">
          <button class="btn sm" id="btn-handoff-chat" title="带上下文切到最充裕号继续聊">↪ 续聊</button>
          <button class="icon-btn" id="btn-new-chat" title="新对话" aria-label="新对话">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          </button>
          <button class="icon-btn" id="btn-refresh-chat" title="刷新消息" aria-label="刷新消息">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </div>
    </header>
    <div id="approval-banner-slot">
      ${renderApprovalBannerHtml(built.needsApproval, built.approvalDetail)}
    </div>
    <div class="chat-messages" id="chat-messages-scroll">${built.html}</div>
    ${
      quickPromptsOpen && quickPrompts.length
        ? `<div class="quick-chips">
            ${quickPrompts
              .map((qp) => `<button class="chip" data-quick-prompt="${esc(qp.content)}">${esc(qp.label)}</button>`)
              .join("")}
          </div>`
        : ""
    }
    ${
      pendingPhotos.length > 0
        ? `<div class="pending-photos-bar">
            ${pendingPhotos
              .map(
                (ph, idx) => `<div class="pending-photo-item">
                  <img src="${esc(ph.dataUrl)}" alt="" />
                  <button type="button" class="pending-photo-del" data-remove-photo="${idx}" aria-label="移除图片">✕</button>
                </div>`
              )
              .join("")}
          </div>`
        : ""
    }
    <div class="composer-bar">
      ${renderComposerAccountBtn()}
      <div class="composer-pill">
        <input type="file" id="chat-photo-input" accept="image/*" multiple hidden />
        <button class="composer-inline-btn voice-wave-btn ${voiceListeningTarget === "chat-input" ? "listening" : ""}" id="btn-voice-chat" type="button" title="语音转文字输入" aria-label="语音输入">
          ${VOICE_WAVE_SVG}
        </button>
        <button class="composer-inline-btn" id="btn-pick-photo" type="button" title="发送图片" aria-label="发送图片">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
        </button>
        ${
          quickPrompts.length
            ? `<button class="composer-inline-btn ${quickPromptsOpen ? "active" : ""}" id="btn-toggle-prompts" title="快捷指令" aria-label="快捷指令">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z"/></svg>
              </button>`
            : ""
        }
        <textarea id="chat-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="给 ${esc(acc.alias)} 发消息…"></textarea>
        <button id="btn-send-chat" class="send-btn" ${sending ? "disabled" : ""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${
      lightboxImageSrc
        ? `<div class="img-lightbox" id="img-lightbox">
            <button type="button" class="img-lightbox-close" id="btn-close-lightbox" aria-label="关闭预览">✕</button>
            <img src="${esc(lightboxImageSrc)}" alt="" />
          </div>`
        : ""
    }
    ${renderBottomTabBar()}
    ${renderThreadsDrawerSheet()}
    ${renderAccountSwitcherSheet()}
  `;
}

function buildSpaceSrcDoc(sp: RelaySpaceDetailData): string {
  spaceBridgeNonce = nextSpaceBridgeNonce();
  const nonceLiteral = JSON.stringify(spaceBridgeNonce);
  const clickBridgeScript = `<script>
(function(){
var __nonce = ${nonceLiteral};
document.addEventListener("click", function(ev) {
  var t = ev.target && ev.target.closest ? ev.target.closest('[data-muse-act-id], a, button, [role="button"], [role="tab"], [role="switch"], input[type="checkbox"]') : null;
  if (!t) return;
  var actId = t.getAttribute("data-muse-act-id") || "";
  var label = ((t.innerText || t.getAttribute("aria-label") || t.getAttribute("title") || "") + "").replace(/\\s+/g, " ").trim().slice(0, 80);
  if (actId || label) {
    ev.preventDefault();
    ev.stopPropagation();
    window.parent.postMessage({ type: "__muse_phone_space_act__", nonce: __nonce, actId: actId, label: label }, "*");
  }
}, true);
})();
</script>`;
  const mobileResponsiveCss = `<style>
  *, *::before, *::after { box-sizing: border-box !important; }
  html, body {
    margin: 0 !important;
    padding: 12px 14px 36px !important;
    width: 100% !important;
    max-width: 100vw !important;
    height: auto !important;
    min-height: 100% !important;
    overflow-x: hidden !important;
    overflow-y: auto !important;
    -webkit-overflow-scrolling: touch !important;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
  }
  .sr-only, .visually-hidden, [hidden] { display: none !important; }
  img, video, svg, canvas, table, pre { max-width: 100% !important; height: auto; }
  table { display: block; overflow-x: auto; -webkit-overflow-scrolling: touch; }
  pre { overflow-x: auto; white-space: pre-wrap; word-break: break-word; }
  @media (max-width: 600px) {
    [style*="min-width"] { min-width: 0 !important; }
    [style*="grid-template-columns"] { grid-template-columns: minmax(0, 1fr) !important; }
  }
  a, button, [role="button"], [role="tab"], [data-muse-act-id] {
    cursor: pointer !important;
    -webkit-tap-highlight-color: rgba(0, 100, 224, 0.14);
  }
</style>`;

  // Full srcdoc HTML document from Muse Space iframe: sanitize untrusted scripts/handlers before injecting our nonce-bound click bridge
  if (sp.spaceIsFullDoc && sp.spaceHtml) {
    let doc = sanitizeSpaceHtml(sp.spaceHtml, true);
    const viewportMeta = `<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=yes" />`;
    if (/<head[^>]*>/i.test(doc)) {
      doc = doc.replace(/<head([^>]*)>/i, `<head$1>${viewportMeta}${mobileResponsiveCss}`);
    } else {
      doc = `${viewportMeta}${mobileResponsiveCss}${doc}`;
    }
    if (/<\/body>/i.test(doc)) {
      doc = doc.replace(/<\/body>/i, `${clickBridgeScript}</body>`);
    } else {
      doc += clickBridgeScript;
    }
    return doc;
  }

  const safeCss = (sp.spaceCss || "").replace(/<\/style/gi, "<\\/style");
  const safeHtml = sanitizeSpaceHtml(sp.spaceHtml || "", false);
  const linkTags = (sp.spaceLinks ?? [])
    .filter((u) => /^https?:\/\//i.test(u))
    .slice(0, 16)
    .map((u) => `<link rel="stylesheet" href="${esc(u)}" />`)
    .join("\n");
  const baseHref = /^https?:\/\//i.test(sp.spaceBaseUrl || "")
    ? sp.spaceBaseUrl!
    : /^https?:\/\//i.test(sp.url || "")
      ? sp.url
      : "https://muse.ai/";
  const htmlClassAttr = sp.spaceHtmlClass ? ` class="${esc(sp.spaceHtmlClass)}"` : "";
  const htmlThemeAttr = sp.spaceHtmlTheme ? ` data-theme="${esc(sp.spaceHtmlTheme)}"` : "";
  const htmlStyleAttr = sp.spaceHtmlStyle ? ` style="${esc(sp.spaceHtmlStyle)}"` : "";
  const safeBg = sanitizeCssValue(sp.spaceBg);
  const safeColor = sanitizeCssValue(sp.spaceColor);
  const isTransparent = !safeBg || safeBg === "rgba(0, 0, 0, 0)" || safeBg === "transparent";
  const bgStyle = isTransparent ? "" : `background:${safeBg};`;
  const colorStyle = safeColor ? `color:${safeColor};` : "";
  return `<!doctype html>
<html${htmlClassAttr}${htmlThemeAttr}${htmlStyleAttr}>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=yes" />
<base href="${esc(baseHref)}" target="_blank" />
${linkTags}
<style>${safeCss}</style>
${mobileResponsiveCss}
<style>
  html, body { ${bgStyle} ${colorStyle} }
  body > div, body > main, body > section {
    max-width: 100% !important;
    height: auto !important;
    min-height: 0 !important;
    position: static !important;
    transform: none !important;
  }
</style>
</head>
<body>
${safeHtml}
${clickBridgeScript}
</body>
</html>`;
}

function renderSpacesScreen(): string {
  const acc = openAccountId ? snapshot?.accounts.find((a) => a.id === openAccountId) : null;

  // Primary mode (macOS v1.7.1+): Real 390px Muse Mobile Web live interactive mirror!
  if (mobileMirrorSupported !== false && openAccountId) {
    const mirror = mobileMirrorCache.get(openAccountId);
    const safeMirrorUrl = safeImageDataUrl(mirror?.snapshotDataUrl);
    const hasImg = Boolean(safeMirrorUrl);
    return `
      <header class="app-header">
        ${renderBrandBar()}
        <div class="header-main-row">
          <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
            <div class="sw-av-wrap">
              <div class="avatar sm">${acc?.avatarUrl ? `<img src="${esc(acc.avatarUrl)}" alt="" />` : esc(initials(acc?.alias || "M"))}</div>
              ${acc ? `<span class="sw-status-dot ${accountDotClass(acc)}"></span>` : ""}
            </div>
            <div style="min-width:0;text-align:left">
              <div class="header-title-row">
                <span class="header-title">空间 · ${esc(acc?.alias || "Muse")}</span>
                <svg class="header-chevron ${switcherOpen ? "open" : ""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
              </div>
              <div class="header-sub">Muse 手机网页同步 · 点按与滑动直控</div>
            </div>
          </button>
          <div class="header-actions">
            <button class="icon-btn" id="btn-mirror-back" title="返回上一页" aria-label="返回">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <button class="icon-btn" id="btn-mirror-refresh" title="刷新画面" aria-label="刷新画面">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            </button>
          </div>
        </div>
      </header>
      <div class="space-full-wrap" style="background:#f5f7fa;touch-action:none">
        ${
          hasImg
            ? `<div id="mobile-mirror-stage" style="position:relative;width:100%;height:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none">
                <img id="mobile-mirror-img" src="${esc(safeMirrorUrl)}" alt="Muse 空间" draggable="false" style="max-width:100%;max-height:100%;width:auto;height:auto;display:block;pointer-events:none;background:#fff" />
              </div>`
            : `<div class="empty-state" style="padding:36px 20px">
                <div style="font-size:14px;font-weight:600;margin-bottom:6px">正在加载 ${esc(acc?.alias || "Muse")} 手机空间…</div>
                <div style="font-size:12px;color:var(--text-muted)">首次打开会同步该账号的 Muse 手机网页，约需 2–3 秒</div>
              </div>`
        }
        <div id="mobile-mirror-busy" class="space-mirror-progress" style="display:${mobileMirrorBusy ? "block" : "none"}">
          <div class="space-mirror-progress-bar"></div>
        </div>
      </div>
      ${renderBottomTabBar()}
      ${renderAccountSwitcherSheet()}
    `;
  }

  // Detail screen when a Space is opened (fallback for hosts without mobileMirror)
  if (activeSpaceDetail && activeSpaceDetail.accountId === openAccountId) {
    const sp = activeSpaceDetail;
    const tabs = sp.tabs ?? [];
    const items = sp.items ?? [];
    const actions = sp.actions ?? [];
    const msgs = sp.messages ?? [];
    const rawHtml = (sp.spaceHtml || "").trim();
    const hasVisualHtml = /<(?:img|svg|table|canvas|h1|h2|h3|article|section|button)/i.test(rawHtml);
    const visLen = typeof sp.visibleTextLen === "number" ? sp.visibleTextLen : rawHtml.replace(/<[^>]+>/g, "").trim().length;
    const hasHtml = rawHtml.length >= 40 && (visLen >= 10 || hasVisualHtml || Boolean(sp.spaceIsFullDoc));
    const safeSpaceSnapUrl = safeImageDataUrl(sp.snapshotDataUrl);
    const hasSnapshot = Boolean(safeSpaceSnapUrl);
    const diagText = sp.diag
      ? `来源: ${sp.diag.source || "main"} · 子帧: ${sp.diag.childFrames ?? 0}/${sp.diag.iframeCount ?? 0}`
      : "";

    return `
      <header class="app-header">
        ${renderBrandBar()}
        <div class="header-main-row">
          <div class="header-left">
            <button class="icon-btn" id="btn-back-spaces-list" aria-label="返回空间列表">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <div style="min-width:0">
              <div class="header-title">${esc(sp.title)}</div>
              <div class="header-sub">${esc(acc?.alias || "Muse")} · 空间</div>
            </div>
          </div>
          <div class="header-actions">
            ${sp.hasComposer || msgs.length > 0 ? `<button class="btn sm primary" id="btn-space-open-chat">💬 对话</button>` : ""}
            <button class="icon-btn" id="btn-refresh-space-detail" title="刷新空间" aria-label="刷新空间">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            </button>
          </div>
        </div>
      </header>
      ${
        hasHtml
          ? `<div class="space-full-wrap">
              <iframe id="space-live-iframe" class="space-full-iframe" sandbox="allow-scripts"></iframe>
              ${
                spaceInteracting || sectionLoading
                  ? `<div class="space-mirror-busy"><span class="space-mirror-busy-pill">正在同步空间…</span></div>`
                  : ""
              }
            </div>`
          : hasSnapshot
            ? `<div class="space-full-wrap" style="overflow-y:auto;-webkit-overflow-scrolling:touch">
                <div class="space-snap-stage" id="space-mirror-stage" style="width:100%">
                  <img class="space-mirror-img" id="space-mirror-img" src="${esc(safeSpaceSnapUrl)}" alt="${esc(sp.title)}" draggable="false" />
                </div>
                ${
                  spaceInteracting || sectionLoading
                    ? `<div class="space-mirror-busy"><span class="space-mirror-busy-pill">正在同步空间…</span></div>`
                    : ""
                }
              </div>`
            : `<main class="main-scroll">
                ${
                  tabs.length > 0
                    ? `<div class="sub-tabs">
                        ${tabs
                          .map(
                            (t) =>
                              `<button class="sub-tab ${t.active ? "active" : ""}" data-open-space-href="${esc(t.href || "")}" data-open-space-label="${esc(t.label)}">${esc(t.label)}</button>`
                          )
                          .join("")}
                      </div>`
                    : ""
                }
                ${
                  actions.length > 0
                    ? `<div class="action-pills">
                        ${actions
                          .slice(0, 6)
                          .map((a) => `<button class="chip" data-space-action="${esc(a.label)}">${esc(a.label)}</button>`)
                          .join("")}
                      </div>`
                    : ""
                }
                ${
                  items.length > 0
                    ? `<div class="spaces-list" style="margin-bottom:12px">
                        ${items
                          .map(
                            (it) => `
                          <button class="space-card" data-open-space-href="${esc(it.href || "")}" data-open-space-label="${esc(it.title)}">
                            <div class="space-card-meta">
                              <div class="space-card-title">${esc(it.title)}</div>
                              ${it.subtitle ? `<div class="space-card-sub">${esc(it.subtitle)}</div>` : ""}
                            </div>
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>
                          </button>
                        `
                          )
                          .join("")}
                      </div>`
                    : ""
                }
                <div class="card">
                  <h2>${esc(sp.title)}</h2>
                  <p style="margin-bottom:10px">空间内容正在电脑端加载，点击下方重新同步，或先在电脑端打开该空间。</p>
                  ${diagText ? `<p style="font-size:11px;color:var(--text-muted);margin-bottom:10px">${esc(diagText)}</p>` : ""}
                  <div style="display:flex;gap:8px">
                    <button class="btn primary sm" id="btn-refresh-space-empty" style="flex:1">↻ 重新同步</button>
                    <button class="btn sm" id="btn-spaces-focus-desktop" style="flex:1">🖥️ 电脑端显示</button>
                  </div>
                </div>
              </main>`
      }
      ${renderBottomTabBar()}
      ${renderAccountSwitcherSheet()}
    `;
  }

  // Spaces list screen
  const spListData = openAccountId ? spacesListCache.get(openAccountId) : null;
  const fallbackSpaces = openAccountId ? threadsCache.get(openAccountId)?.spaces ?? [] : [];
  const itemFallbackSpaces: RelayThreadItem[] =
    spListData?.items && spListData.items.length > 0
      ? spListData.items
          .filter((it) => !it.isToggle && it.title && it.title.length >= 2)
          .slice(0, 24)
          .map((it, i) => ({
            id: it.href || `sp_item_${i}`,
            title: it.title,
            preview: it.subtitle || "",
            href: it.href || "",
          }))
      : [];
  const spaces =
    (spListData?.spaces && spListData.spaces.length > 0
      ? spListData.spaces
      : fallbackSpaces.length > 0
        ? fallbackSpaces
        : itemFallbackSpaces) ?? [];
  const newSpaceLabel = spListData?.newSpaceLabel || "";

  return `
    <header class="app-header">
      ${renderBrandBar()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${acc?.avatarUrl ? `<img src="${esc(acc.avatarUrl)}" alt="" />` : esc(initials(acc?.alias || "M"))}</div>
            ${acc ? `<span class="sw-status-dot ${accountDotClass(acc)}"></span>` : ""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">空间 · ${esc(acc?.alias || "Muse")}</span>
              <svg class="header-chevron ${switcherOpen ? "open" : ""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub">${spaces.length > 0 ? `共 ${spaces.length} 个空间 · 点击同步网页` : "同步当前账号的 Muse 空间"}</div>
          </div>
        </button>
        <div class="header-actions">
          ${newSpaceLabel ? `<button class="btn sm" id="btn-new-space" data-new-space-label="${esc(newSpaceLabel)}">+ 新建</button>` : ""}
          <button class="icon-btn" id="btn-refresh-spaces" title="刷新空间列表" aria-label="刷新空间">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      ${
        sectionLoading && spaces.length === 0
          ? `<div class="skeleton-wrap">
              <div class="skel-bubble" style="width:100%;height:64px"></div>
              <div class="skel-bubble" style="width:100%;height:64px"></div>
              <div class="skel-bubble" style="width:100%;height:64px"></div>
            </div>`
          : spaces.length > 0
            ? `<div class="spaces-list">
                ${spaces
                  .map(
                    (it) => `
                  <button class="space-card" data-open-space-href="${esc(it.href || "")}" data-open-space-label="${esc(it.title)}">
                    <div class="thread-ico">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="7" x="3" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="14" rx="1.5"/><rect width="7" height="7" x="3" y="14" rx="1.5"/></svg>
                      ${it.unread ? `<span class="unread-dot" style="top:-2px;right:-2px"></span>` : ""}
                    </div>
                    <div class="space-card-meta">
                      <div class="space-card-title">${esc(it.title)}</div>
                      ${it.preview ? `<div class="space-card-sub">${esc(it.preview)}</div>` : ""}
                    </div>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                  </button>
                `
                  )
                  .join("")}
              </div>`
            : `<div class="card">
                <h2>${esc(acc?.alias || "当前账号")} · 空间</h2>
                <p>暂未扫描到左侧空间列表，你可以重新同步，或直接查看电脑端当前打开的网页实景。</p>
                <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
                  <button class="btn primary sm" id="btn-spaces-reload" style="flex:1">↻ 重新同步列表</button>
                  <button class="btn sm" id="btn-spaces-live-current" style="flex:1">🖥️ 看当前网页实景</button>
                </div>
                <div style="margin-top:8px">
                  <button class="btn sm" id="btn-spaces-focus-desktop" style="width:100%">在电脑端切到该账号前台</button>
                </div>
              </div>`
      }
    </main>
    ${renderBottomTabBar()}
    ${renderAccountSwitcherSheet()}
  `;
}

function renderGroupsScreen(): string {
  const groups = snapshot?.groups ?? [];
  return `
    <header class="app-header">
      ${renderBrandBar()}
      <div class="header-main-row">
        <div class="header-left">
          <div>
            <div class="header-title">多账号群聊</div>
            <div class="header-sub">支持 @成员 与 @Muse 自动选号</div>
          </div>
        </div>
        <div class="header-actions">
          <button class="icon-btn" id="btn-refresh-snapshot" aria-label="刷新">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      ${
        groups.length === 0
          ? `<div class="empty-state">电脑端还没有创建群聊，可在电脑端「群聊室」新建</div>`
          : `<div class="section-list">
              ${groups
                .map(
                  (g) => `
                  <article class="group-card" data-open-group="${esc(g.id)}">
                    <div class="acc-top">
                      <div class="avatar" style="background:linear-gradient(135deg,#6366f1,#8b5cf6)">群</div>
                      <div class="acc-meta">
                        <div class="acc-name-row">
                          <span class="acc-name">${esc(g.name)}</span>
                          <span class="badge">${g.members.length} 成员</span>
                        </div>
                        <div class="acc-email">${esc(g.lastPreview || `${g.messageCount} 条消息`)}</div>
                      </div>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                    </div>
                  </article>
                `
                )
                .join("")}
            </div>`
      }
    </main>
    ${renderBottomTabBar()}
    ${renderAccountSwitcherSheet()}
  `;
}

function renderGroupChatScreen(groupId: string): string {
  const grp = groupCache.get(groupId) || snapshot?.groups.find((g) => g.id === groupId);
  const built = buildGroupMessagesHtml(grp);
  lastRenderedGroupFp = built.fp;
  const members = grp?.members ?? [];

  return `
    <header class="app-header">
      ${renderBrandBar()}
      <div class="header-main-row">
        <div class="header-left">
          <button class="icon-btn" id="btn-back-groups" aria-label="返回群聊列表">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <div style="min-width:0">
            <div class="header-title">${esc(grp?.name || "群聊")}</div>
            <div class="header-sub">${members.length} 位成员 · ${esc(grp?.workflowMode || "parallel")}</div>
          </div>
        </div>
        <div class="header-actions">
          <button class="icon-btn" id="btn-refresh-group" aria-label="刷新群聊">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </div>
    </header>
    <div class="chat-messages" id="chat-messages-scroll">${built.html}</div>
    <div class="quick-chips">
      <button class="chip" data-mention="@Muse ">@Muse 自动选号</button>
      ${members.map((m) => `<button class="chip" data-mention="@${esc(m.name)} ">@${esc(m.name)}</button>`).join("")}
    </div>
    <div class="composer-bar">
      ${renderComposerAccountBtn()}
      <div class="composer-pill">
        <button class="composer-inline-btn voice-wave-btn ${voiceListeningTarget === "group-input" ? "listening" : ""}" id="btn-voice-group" type="button" title="语音转文字输入" aria-label="语音输入">
          ${VOICE_WAVE_SVG}
        </button>
        <textarea id="group-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="在群里发言，可 @成员 或 @Muse…"></textarea>
        <button id="btn-send-group" class="send-btn" ${sending ? "disabled" : ""} aria-label="发送">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
        </button>
      </div>
    </div>
    ${renderBottomTabBar()}
    ${renderAccountSwitcherSheet()}
  `;
}

function renderAccountSettingsScreen(): string {
  const acc = openAccountId ? snapshot?.accounts.find((a) => a.id === openAccountId) : null;
  const q = acc?.quotaDetail;
  const qb = acc ? accountQuotaBrief(acc) : null;
  const webSettings = sectionCache.get(`${openAccountId || ""}:settings`);
  const tabs = webSettings?.tabs ?? [];
  const items = webSettings?.items ?? [];
  const actions = webSettings?.actions ?? [];

  return `
    <header class="app-header">
      ${renderBrandBar()}
      <div class="header-main-row">
        <button class="header-account-btn" data-open-switcher="1" aria-label="切换 Muse 账号">
          <div class="sw-av-wrap">
            <div class="avatar sm">${acc?.avatarUrl ? `<img src="${esc(acc.avatarUrl)}" alt="" />` : esc(initials(acc?.alias || "M"))}</div>
            ${acc ? `<span class="sw-status-dot ${accountDotClass(acc)}"></span>` : ""}
          </div>
          <div style="min-width:0;text-align:left">
            <div class="header-title-row">
              <span class="header-title">${esc(acc?.alias || "Muse")} · 账号设置</span>
              <svg class="header-chevron ${switcherOpen ? "open" : ""}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <div class="header-sub">${esc(acc?.email || "单账号 Muse 网页设置与额度同步")}</div>
          </div>
        </button>
        <div class="header-actions">
          <button class="icon-btn" id="btn-set-open-muse-settings" title="重新同步 Muse 设置" aria-label="同步设置">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
          </button>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      ${
        acc
          ? `<div class="card">
              <h2>${esc(acc.alias)} · 额度与快捷控制</h2>
              ${acc.email ? `<div class="kv-row"><span>绑定邮箱</span><span>${esc(acc.email)}</span></div>` : ""}
              <div class="kv-row"><span>${esc(q?.planLabel || "基础额度")}</span><span>${esc(q?.planValue || qb?.label || "-")}</span></div>
              ${q?.planSubtext ? `<div class="kv-row"><span>重置时间</span><span>${esc(q.planSubtext)}</span></div>` : ""}
              ${q?.extraLabel ? `<div class="kv-row"><span>${esc(q.extraLabel)}</span><span>${esc(q.extraValue || `${q.extraUsedPercent ?? 0}%`)}</span></div>` : ""}
              <div class="settings-quick-grid">
                <button class="settings-quick-btn" id="btn-set-refresh-quota">⚡ 同步额度</button>
                <button class="settings-quick-btn" id="btn-set-reload-web">🔄 刷新网页</button>
                <button class="settings-quick-btn" id="btn-set-focus-desktop">🖥️ 电脑端显示</button>
                <button class="settings-quick-btn" id="btn-set-go-chat">💬 返回对话</button>
              </div>
            </div>`
          : ""
      }
      <div class="card">
        <h2>${esc(acc?.alias || "当前账号")} · Muse 网页设置</h2>
        <p>${esc(webSettings?.url ? webSettings.url.replace(/^https?:\/\//, "") : "正在从电脑端同步该账号的 Muse 网页设置…")}</p>
        ${
          tabs.length > 0
            ? `<div class="sub-tabs">
                ${tabs
                  .map(
                    (t) =>
                      `<button class="sub-tab ${t.active ? "active" : ""}" data-open-settings-href="${esc(t.href || "")}" data-open-settings-label="${esc(t.label)}">${esc(t.label)}</button>`
                  )
                  .join("")}
              </div>`
            : ""
        }
        ${
          actions.length > 0
            ? `<div class="action-pills">
                ${actions
                  .slice(0, 6)
                  .map((a) => `<button class="chip" data-open-settings-label="${esc(a.label)}">${esc(a.label)}</button>`)
                  .join("")}
              </div>`
            : ""
        }
        ${
          sectionLoading && !webSettings
            ? `<div class="skeleton-wrap">
                <div class="skel-bubble" style="width:100%;height:54px"></div>
                <div class="skel-bubble" style="width:100%;height:54px"></div>
              </div>`
            : items.length > 0
              ? `<div class="spaces-list">
                  ${items
                    .slice(0, 20)
                    .map(
                      (it) => `
                    <button class="space-card" data-open-settings-href="${esc(it.href || "")}" data-open-settings-label="${esc(it.title)}">
                      <div class="space-card-meta">
                        <div class="space-card-title">${esc(it.title)}</div>
                        ${it.subtitle ? `<div class="space-card-sub">${esc(it.subtitle)}</div>` : ""}
                      </div>
                      ${
                        it.isToggle
                          ? `<span class="badge ${it.checked ? "ok" : ""}">${it.checked ? "已开启" : "已关闭"}</span>`
                          : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>`
                      }
                    </button>
                  `
                    )
                    .join("")}
                </div>`
              : webSettings?.summaryText
                ? `<div class="summary-pre">${esc(webSettings.summaryText)}</div>`
                : `<p style="margin-bottom:0">暂未读取到该账号的网页设置项，请点右上角 ↻ 重试或点上方「电脑端显示」直接查看。</p>`
        }
      </div>
    </main>
    ${renderBottomTabBar()}
    ${renderAccountSwitcherSheet()}
  `;
}

function renderRelaySettingsScreen(): string {
  const cfg = transport?.config;
  return `
    <header class="app-header">
      ${renderBrandBar()}
      <div class="header-main-row">
        <div class="header-left">
          <button class="icon-btn" id="btn-back-from-relay" aria-label="返回">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <div>
            <div class="header-title">Muse Relay 互联设置</div>
            <div class="header-sub">${esc(transportStatus.hostOnline ? "电脑端在线" : transportStatus.error || "等待连接")}</div>
          </div>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      <div class="card">
        <h2>手机互联连接状态</h2>
        <div class="kv-row"><span>连接方式</span><span>${cfg?.mode === "relay" ? "公网端到端加密 Relay" : "局域网 / Tailscale 直连"}</span></div>
        <div class="kv-row"><span>目标地址</span><span>${esc(cfg?.mode === "relay" ? cfg.relayUrl : cfg?.hostUrl || "-")}</span></div>
        <div class="kv-row"><span>电脑端主机</span><span>${esc(snapshot?.hostName || "-")} (${esc(snapshot?.platform || "-")})</span></div>
        <div class="kv-row"><span>桌面端版本</span><span>${snapshot?.appVersion ? `v${esc(snapshot.appVersion)}` : "-"}</span></div>
        <div class="kv-row"><span>往返延迟</span><span>${transportStatus.latencyMs != null ? `${transportStatus.latencyMs} ms` : "-"}</span></div>
        <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
          <button id="btn-copy-pair-url" class="btn" style="flex:1">复制配对链接</button>
          <button id="btn-reconnect" class="btn primary" style="flex:1">重新连接</button>
          <button id="btn-unpair" class="btn danger" style="flex:1">解除配对</button>
        </div>
      </div>
      <div class="card">
        <h2>界面语言</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn${mobileLangPref === "auto" ? " primary" : ""}" data-mobile-lang="auto" style="flex:1">跟随系统</button>
          <button class="btn${mobileLangPref === "zh-CN" ? " primary" : ""}" data-mobile-lang="zh-CN" style="flex:1">简体中文</button>
          <button class="btn${mobileLangPref === "zh-TW" ? " primary" : ""}" data-mobile-lang="zh-TW" style="flex:1">繁體中文</button>
          <button class="btn${mobileLangPref === "id-ID" ? " primary" : ""}" data-mobile-lang="id-ID" style="flex:1">Bahasa Indonesia</button>
        </div>
      </div>
      <div class="card">
        <h2>关于 Muse Switcher</h2>
        <p style="margin-bottom:0">• <strong>iPhone Safari</strong>：点底部「分享」→「添加到主屏幕」，即可全屏秒开并记住配对。<br/>• <strong>开源项目</strong>：<a href="${GITHUB_REPO_URL}" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:600">github.com/lucaisgrowing/muse-switcher</a></p>
      </div>
    </main>
    ${renderBottomTabBar()}
    ${renderAccountSwitcherSheet()}
  `;
}

function patchAccountChatInPlace(accountId: string): boolean {
  if (viewMode !== "account_chat" || openAccountId !== accountId) return false;
  const acc = snapshot?.accounts.find((a) => a.id === accountId);
  const scrollBox = document.getElementById("chat-messages-scroll");
  if (!acc || !scrollBox) return false;

  const built = buildAccountMessagesHtml(acc);
  if (built.fp === lastRenderedChatFp) return true;
  // Avoid interrupting an actively playing <audio>/<video> element during background poll refreshes
  const playingMedia = Array.from(scrollBox.querySelectorAll<HTMLMediaElement>("audio, video")).some(
    (el) => !el.paused && !el.ended
  );
  if (playingMedia) return true;
  const nearBottom = scrollBox.scrollHeight - scrollBox.scrollTop - scrollBox.clientHeight < 120;
  lastRenderedChatFp = built.fp;
  scrollBox.innerHTML = built.html;
  bindChatStreamButtons();
  if (nearBottom) scrollBox.scrollTop = scrollBox.scrollHeight;

  const subEl = document.getElementById("chat-header-sub");
  if (subEl) {
    const qb = accountQuotaBrief(acc);
    subEl.textContent = built.isWorking
      ? "Muse 正在回复…"
      : `${qb.label}${transportStatus.latencyMs != null ? ` · ${transportStatus.latencyMs}ms` : ""}`;
  }

  const slot = document.getElementById("approval-banner-slot");
  if (slot) {
    slot.innerHTML = renderApprovalBannerHtml(built.needsApproval, built.approvalDetail);
    document.getElementById("btn-approve-pending")?.addEventListener("click", () => void approvePendingNow("allow"));
    document.getElementById("btn-deny-pending")?.addEventListener("click", () => void approvePendingNow("deny"));
  }
  document.getElementById("btn-stop-generation")?.addEventListener("click", () => void stopGenerationNow());
  bindChatImageLightbox(scrollBox);
  bindChatRichInteractions(scrollBox);
  return true;
}

function patchGroupChatInPlace(groupId: string): boolean {
  if (viewMode !== "group_chat" || openGroupId !== groupId) return false;
  const scrollBox = document.getElementById("chat-messages-scroll");
  if (!scrollBox) return false;
  const grp = groupCache.get(groupId) || snapshot?.groups.find((g) => g.id === groupId);
  const built = buildGroupMessagesHtml(grp);
  if (built.fp === lastRenderedGroupFp) return true;
  const nearBottom = scrollBox.scrollHeight - scrollBox.scrollTop - scrollBox.clientHeight < 120;
  lastRenderedGroupFp = built.fp;
  scrollBox.innerHTML = built.html;
  if (nearBottom) scrollBox.scrollTop = scrollBox.scrollHeight;
  return true;
}

let lastRenderedMobileHtml = "";

let mobileLangPref: MobileLangPref = loadMobileLangPref(typeof localStorage !== "undefined" ? localStorage : null);

/** Applies the UI language: zh-TW and id-ID convert rendered strings for display (Simplified source kept). */
function applyMobileLanguage(): void {
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language || ""];
  const lang = resolveMobileLang(mobileLangPref, langs);
  document.documentElement.lang = lang;
  if (lang !== "zh-TW") setTaiwanLiveConversion(false);
  if (lang !== "id-ID") setMobileIndonesianLiveConversion(false);
  if (lang === "zh-TW") setTaiwanLiveConversion(true);
  else if (lang === "id-ID") setMobileIndonesianLiveConversion(true);
}

function setMobileLanguage(pref: MobileLangPref): void {
  if (pref === mobileLangPref) return;
  mobileLangPref = pref;
  saveMobileLangPref(typeof localStorage !== "undefined" ? localStorage : null, pref);
  applyMobileLanguage();
  // Re-render from the Simplified source so switching back to zh-CN restores it.
  lastRenderedMobileHtml = "";
  lastRenderedChatFp = "";
  render(false);
}

function render(scrollToBottom = false): void {
  const root = document.getElementById("app");
  if (!root) return;

  const activeEl = document.activeElement as HTMLTextAreaElement | HTMLInputElement | null;
  const activeId = activeEl?.id || "";
  const draftIds = ["chat-input", "group-input", "pair-url-input"] as const;
  const savedDrafts = new Map<string, string>();
  for (const did of draftIds) {
    const el = document.getElementById(did) as HTMLTextAreaElement | HTMLInputElement | null;
    if (el && el.value) savedDrafts.set(did, el.value);
  }

  let nextHtml = "";
  if (!transport) {
    nextHtml = renderPairingScreen();
  } else if (viewMode === "group_chat" && openGroupId) {
    nextHtml = renderGroupChatScreen(openGroupId);
  } else if (viewMode === "groups") {
    nextHtml = renderGroupsScreen();
  } else if (viewMode === "spaces") {
    ensureActiveAccountSelected();
    nextHtml = renderSpacesScreen();
  } else if (viewMode === "account_settings") {
    ensureActiveAccountSelected();
    nextHtml = renderAccountSettingsScreen();
  } else if (viewMode === "relay_settings") {
    nextHtml = renderRelaySettingsScreen();
  } else {
    ensureActiveAccountSelected();
    nextHtml = renderAccountChatScreen(openAccountId);
  }

  if (nextHtml === lastRenderedMobileHtml) {
    if (scrollToBottom) {
      const sb = document.getElementById("chat-messages-scroll");
      if (sb) sb.scrollTop = sb.scrollHeight;
    }
    return;
  }
  lastRenderedMobileHtml = nextHtml;
  root.innerHTML = nextHtml;

  for (const [did, val] of savedDrafts) {
    const restored = document.getElementById(did) as HTMLTextAreaElement | HTMLInputElement | null;
    if (restored) {
      restored.value = val;
      if (restored instanceof HTMLTextAreaElement) autoResizeTextarea(restored);
      if (did === activeId) restored.focus();
    }
  }

  const scrollBox = document.getElementById("chat-messages-scroll");
  if (scrollBox && scrollToBottom) {
    scrollBox.scrollTop = scrollBox.scrollHeight;
  }

  bindEvents();
}

async function fetchSnapshot(silent = true): Promise<void> {
  if (!transport) return;
  try {
    const prevId = openAccountId;
    const nextSnap = await transport.rpc<RelaySnapshot>("relay.snapshot");
    const fp = JSON.stringify({
      a: nextSnap.accounts.map((x) => [x.id, x.alias, x.authState, x.botState, x.quotaPercent, x.quotaText]),
      g: nextSnap.groups.map((x) => [x.id, x.messageCount]),
    });
    snapshot = nextSnap;
    ensureActiveAccountSelected();
    const switchedFirstTime = !prevId && Boolean(openAccountId);
    if (switchedFirstTime || (!switcherOpen && fp !== lastRenderedSnapFp && viewMode !== "account_chat")) {
      lastRenderedSnapFp = fp;
      render(switchedFirstTime);
    } else if (fp !== lastRenderedSnapFp) {
      lastRenderedSnapFp = fp;
      if (openAccountId && !patchAccountChatInPlace(openAccountId) && !switcherOpen) {
        render(false);
      }
    }
    if (viewMode === "account_chat" && openAccountId && (!chatCache.has(openAccountId) || openAccountId !== prevId)) {
      void fetchAccountChat(openAccountId, true);
    }
  } catch (e) {
    if (!silent) showToast(e instanceof Error ? e.message : "刷新失败");
  }
}

async function fetchAccountChat(accountId: string, silent = true): Promise<void> {
  if (!transport) return;
  try {
    const hadCache = chatCache.has(accountId);
    const data = await transport.rpc<RelayChatData>("relay.getChat", { accountId });
    chatCache.set(accountId, data);
    if (viewMode === "account_chat" && openAccountId === accountId) {
      if (!patchAccountChatInPlace(accountId)) {
        render(!hadCache);
      } else if (!hadCache) {
        const box = document.getElementById("chat-messages-scroll");
        if (box) box.scrollTop = box.scrollHeight;
      }
    }
  } catch (e) {
    if (!silent) showToast(e instanceof Error ? e.message : "读取对话失败");
  }
}

async function fetchGroupDetail(groupId: string, silent = true): Promise<void> {
  if (!transport) return;
  try {
    const hadCache = groupCache.has(groupId);
    const data = await transport.rpc<MobileGroup>("relay.getGroup", { groupId });
    groupCache.set(groupId, data);
    if (viewMode === "group_chat" && openGroupId === groupId) {
      if (!patchGroupChatInPlace(groupId)) render(!hadCache);
    }
  } catch (e) {
    if (!silent) showToast(e instanceof Error ? e.message : "读取群聊失败");
  }
}

function schedulePolling(): void {
  if (pollTimer) window.clearInterval(pollTimer);
  let tick = 0;
  pollTimer = window.setInterval(() => {
    if (!transport || document.hidden) return;
    tick += 1;
    if (viewMode === "account_chat" && openAccountId) {
      void fetchAccountChat(openAccountId, true);
      if (tick % 4 === 0) void fetchSnapshot(true);
    } else if (viewMode === "spaces" && openAccountId && mobileMirrorSupported !== false && !mobileMirrorBusy && !mobileMirrorInFlight) {
      if (tick % 2 === 0) {
        void runMobileMirror(openAccountId, "refresh", undefined, true);
      }
    } else if (viewMode === "group_chat" && openGroupId) {
      void fetchGroupDetail(openGroupId, true);
    } else {
      void fetchSnapshot(true);
    }
  }, 2400);
}

async function initConnection(cfg: ConnectionConfig): Promise<void> {
  syncUrlHash(cfg);
  transport?.destroy();
  transport = new RelayTransport(cfg, (s) => {
    transportStatus = s;
    const txtEl = document.getElementById("brand-status-text");
    const pillBtn = document.getElementById("btn-open-relay-settings");
    if (txtEl && pillBtn) {
      const modeTxt = s.hostOnline
        ? `${cfg.mode === "relay" ? "E2EE" : "LAN"}${s.latencyMs != null ? ` · ${s.latencyMs}ms` : ""}`
        : s.error
          ? "重连中"
          : "连接中";
      txtEl.textContent = modeTxt;
      const dot = pillBtn.querySelector(".conn-dot");
      if (dot) dot.className = `conn-dot ${connDotClass()}`;
    } else {
      const dot = document.querySelector(".conn-dot");
      if (dot) dot.className = `conn-dot ${connDotClass()}`;
    }
  });
  render(false);
  await transport.connect();
  if (cfg.mode === "relay") {
    window.setTimeout(() => void fetchSnapshot(true), 450);
  } else {
    await fetchSnapshot(false);
  }
  schedulePolling();
}

function switchToAccount(id: string): void {
  stopVoiceDictation();
  openAccountId = id;
  saveLastAccountId(id);
  switcherOpen = false;
  threadsDrawerOpen = false;
  quickPromptsOpen = false;
  pendingPhotos = [];
  lightboxImageSrc = null;
  resetSpaceUiState();
  if (viewMode === "spaces") {
    render(false);
    if (mobileMirrorSupported !== false) {
      void runMobileMirror(id, "openSpaces");
    } else {
      void fetchSpacesList(id, false);
    }
    return;
  }
  if (viewMode === "account_settings") {
    render(false);
    void fetchSectionView(id, "settings", false, { targetBucket: "settings" });
    return;
  }
  viewMode = "account_chat";
  lastRenderedChatFp = "";
  render(true);
  void fetchAccountChat(id, false);
}

async function runMobileMirror(
  accountId: string,
  action: "openSpaces" | "tap" | "scroll" | "refresh" | "back" | "reload",
  extra?: { rx?: number; ry?: number; deltaY?: number },
  silent = false
): Promise<void> {
  if (!transport) return;
  if (silent && (mobileMirrorBusy || mobileMirrorInFlight)) return;
  if (mobileMirrorFollowupTimer) {
    window.clearTimeout(mobileMirrorFollowupTimer);
    mobileMirrorFollowupTimer = null;
  }
  const seq = ++mobileMirrorSeq;
  const setBusy = (on: boolean) => {
    mobileMirrorBusy = on;
    const el = document.getElementById("mobile-mirror-busy");
    if (el) el.style.display = on ? "block" : "none";
  };
  mobileMirrorInFlight = true;
  if (!silent) setBusy(true);
  try {
    const prev = mobileMirrorCache.get(accountId);
    const timeoutMs = action === "openSpaces" || action === "reload" ? 18000 : 11000;
    const data = await transport.rpc<RelayMobileMirrorData>(
      "relay.mobileMirror",
      {
        accountId,
        action,
        rx: extra?.rx,
        ry: extra?.ry,
        deltaY: extra?.deltaY,
        lastHash: action === "refresh" ? prev?.frameHash : undefined,
      },
      timeoutMs
    );
    mobileMirrorSupported = true;
    // Ignore stale silent poll if a newer interactive tap/scroll was issued
    if (silent && seq < mobileMirrorSeq) return;
    if (data.unchanged && prev) {
      mobileMirrorCache.set(accountId, { ...prev, title: data.title || prev.title, url: data.url || prev.url });
      return;
    }
    const hadImg = Boolean(prev?.snapshotDataUrl);
    const merged: RelayMobileMirrorData = data.snapshotDataUrl
      ? data
      : { ...data, snapshotDataUrl: prev?.snapshotDataUrl, frameHash: data.frameHash || prev?.frameHash };
    mobileMirrorCache.set(accountId, merged);
    if (!silent && seq === mobileMirrorSeq) setBusy(false);
    if (viewMode === "spaces" && openAccountId === accountId) {
      const img = document.getElementById("mobile-mirror-img") as HTMLImageElement | null;
      const safeNextUrl = safeImageDataUrl(merged.snapshotDataUrl);
      if (img && hadImg && safeNextUrl) {
        img.style.transition = "";
        img.style.transform = "";
        img.src = safeNextUrl;
      } else {
        render(false);
      }
    }
    if (action === "tap" || action === "openSpaces" || action === "back") {
      mobileMirrorFollowupTimer = window.setTimeout(() => {
        mobileMirrorFollowupTimer = null;
        if (viewMode === "spaces" && openAccountId === accountId && !mobileMirrorBusy && !mobileMirrorInFlight) {
          void runMobileMirror(accountId, "refresh", undefined, true);
        }
      }, 950);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/未知 Relay 指令|unknown/i.test(msg)) {
      mobileMirrorSupported = false;
      if (viewMode === "spaces" && openAccountId === accountId) {
        if (seq === mobileMirrorSeq) setBusy(false);
        render(false);
        void fetchSpacesList(accountId, false);
      }
    } else if (!silent && seq === mobileMirrorSeq) {
      showToast(msg || "空间同步超时，请重试");
    }
  } finally {
    if (seq === mobileMirrorSeq) {
      mobileMirrorInFlight = false;
      if (!silent) setBusy(false);
    }
  }
}

async function fetchThreads(accountId: string, silent = true): Promise<void> {
  if (!transport) return;
  threadsLoading = true;
  if (threadsDrawerOpen) render(false);
  try {
    const data = await transport.rpc<RelayThreadsData>("relay.listThreads", { accountId }, 18000);
    threadsCache.set(accountId, data);
    if (Array.isArray(data.spaces) && data.spaces.length > 0) {
      spacesListCache.set(accountId, {
        accountId,
        title: "空间",
        url: data.url,
        spaces: data.spaces,
        navTabs: data.navTabs,
        newSpaceLabel: data.newSpaceLabel,
      });
    }
  } catch (e) {
    if (!silent) showToast(e instanceof Error ? e.message : "同步旁聊列表失败");
  } finally {
    threadsLoading = false;
    if (threadsDrawerOpen || viewMode === "account_chat") render(false);
  }
}

async function fetchSpacesList(accountId: string, silent = true): Promise<void> {
  if (!transport) return;
  sectionLoading = true;
  if (viewMode === "spaces") render(false);
  try {
    const data = await transport.rpc<RelaySpacesListData>("relay.listSpaces", { accountId }, 20000);
    spacesListCache.set(accountId, data);
  } catch (e) {
    if (!silent) showToast(e instanceof Error ? e.message : "同步空间列表失败");
  } finally {
    sectionLoading = false;
    if (viewMode === "spaces") render(false);
  }
}

async function openSpaceNow(href: string, label: string): Promise<void> {
  if (!transport || !openAccountId) return;
  const targetId = openAccountId;
  const openSeq = ++spaceOpenSeq;
  // Cancel any stale in-flight interaction from a previously viewed Space so spaceInteracting can never stick
  spaceInteractSeq += 1;
  spaceInteracting = false;
  sectionLoading = true;
  spaceViewMode = "native";
  showToast(label ? `正在打开「${label}」…` : "正在同步当前空间…", 1600);
  if (activeSpaceDetail) render(false);
  try {
    const detail = await transport.rpc<RelaySpaceDetailData>(
      "relay.openSpace",
      { accountId: targetId, href: href || undefined, label: label || undefined, wantSnapshot: false },
      30000
    );
    if (openSeq !== spaceOpenSeq || openAccountId !== targetId || viewMode !== "spaces") return;
    activeSpaceDetail = detail;
    if (detail.messages && detail.messages.length > 0) {
      chatCache.set(targetId, {
        accountId: targetId,
        title: detail.title,
        url: detail.url,
        isGenerating: Boolean(detail.isGenerating),
        hasPendingApproval: false,
        messages: detail.messages,
      });
    }
  } catch (e) {
    if (openSeq === spaceOpenSeq) {
      showToast(e instanceof Error ? e.message : "打开空间失败");
    }
  } finally {
    if (openSeq === spaceOpenSeq) {
      sectionLoading = false;
      render(false);
    }
  }
}

async function interactSpaceNow(
  action: "tap" | "scroll" | "refresh" | "clickAct" | "snapshot",
  extra?: { rx?: number; ry?: number; deltaY?: number; actId?: string; label?: string; wantSnapshot?: boolean }
): Promise<void> {
  if (!transport || !openAccountId || !activeSpaceDetail || spaceInteracting) return;
  const targetId = openAccountId;
  const interactSeq = ++spaceInteractSeq;
  const prevTitle = activeSpaceDetail.title;
  const cropRect = activeSpaceDetail.cropRect || undefined;
  spaceInteracting = true;
  render(false);
  try {
    const detail = await transport.rpc<RelaySpaceDetailData>(
      "relay.interactSpace",
      {
        accountId: targetId,
        action,
        title: prevTitle,
        cropRect,
        rx: extra?.rx,
        ry: extra?.ry,
        deltaY: extra?.deltaY,
        actId: extra?.actId,
        label: extra?.label,
        wantSnapshot: extra?.wantSnapshot ?? (spaceViewMode === "snapshot" || action === "snapshot"),
      },
      26000
    );
    if (interactSeq !== spaceInteractSeq || openAccountId !== targetId || viewMode !== "spaces") return;
    activeSpaceDetail = detail;
    if (detail.messages && detail.messages.length > 0) {
      chatCache.set(targetId, {
        accountId: targetId,
        title: detail.title,
        url: detail.url,
        isGenerating: Boolean(detail.isGenerating),
        hasPendingApproval: false,
        messages: detail.messages,
      });
    }
  } catch (e) {
    if (interactSeq === spaceInteractSeq) {
      showToast(e instanceof Error ? e.message : "同步网页操作失败");
    }
  } finally {
    if (interactSeq === spaceInteractSeq) {
      spaceInteracting = false;
      render(false);
    }
  }
}

async function selectThreadNow(href: string, label: string): Promise<void> {
  if (!transport || !openAccountId) return;
  const targetId = openAccountId;
  threadsDrawerOpen = false;
  viewMode = "account_chat";
  showToast(`正在切换到「${label || "会话"}」…`, 1400);
  render(false);
  try {
    const data = await transport.rpc<RelayChatData>(
      "relay.selectThread",
      { accountId: targetId, href: href || undefined, label: label || undefined },
      22000
    );
    chatCache.set(targetId, data);
    lastRenderedChatFp = "";
    if (openAccountId === targetId && viewMode === "account_chat") {
      render(true);
    }
  } catch (e) {
    showToast(e instanceof Error ? e.message : "切换旁聊失败");
  }
}

async function fetchSectionView(
  accountId: string,
  section: string,
  silent = true,
  extra?: { url?: string; clickLabel?: string; targetBucket?: "spaces" | "settings" }
): Promise<void> {
  if (!transport) return;
  sectionLoading = true;
  if (viewMode === "spaces" || viewMode === "account_settings") render(false);
  try {
    const data = await transport.rpc<RelaySectionData>(
      "relay.navigateSection",
      { accountId, section, url: extra?.url, clickLabel: extra?.clickLabel },
      22000
    );
    const cacheBucket =
      extra?.targetBucket ??
      (section === "settings" || viewMode === "account_settings" ? "settings" : "spaces");
    sectionCache.set(`${accountId}:${cacheBucket}`, data);
  } catch (e) {
    if (!silent) showToast(e instanceof Error ? e.message : "读取页面失败");
  } finally {
    sectionLoading = false;
    render(false);
  }
}

function navigateTab(tab: ViewMode): void {
  stopVoiceDictation();
  switcherOpen = false;
  threadsDrawerOpen = false;
  quickPromptsOpen = false;
  lightboxImageSrc = null;
  if (tab === "groups") {
    viewMode = "groups";
    openGroupId = null;
    render(false);
    void fetchSnapshot(true);
    return;
  }
  if (tab === "spaces") {
    ensureActiveAccountSelected();
    resetSpaceUiState();
    viewMode = "spaces";
    render(false);
    if (openAccountId) {
      if (mobileMirrorSupported !== false) {
        void runMobileMirror(openAccountId, "openSpaces");
      } else {
        void fetchSpacesList(openAccountId, false);
      }
    }
    return;
  }
  if (tab === "account_settings") {
    ensureActiveAccountSelected();
    viewMode = "account_settings";
    render(false);
    if (openAccountId) void fetchSectionView(openAccountId, "settings", false, { targetBucket: "settings" });
    return;
  }
  if (tab === "relay_settings") {
    viewMode = "relay_settings";
    render(false);
    return;
  }
  ensureActiveAccountSelected();
  viewMode = "account_chat";
  lastRenderedChatFp = "";
  render(true);
  if (openAccountId) {
    const targetId = openAccountId;
    void transport?.rpc("relay.navigateSection", { accountId: targetId, section: "chat" }).catch(() => {});
    void fetchAccountChat(targetId, true);
  }
}

const VOICE_WAVE_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><circle cx="8.2" cy="12" r="0.9" fill="currentColor" stroke="none"/><path d="M11 9.6a3.4 3.4 0 0 1 0 4.8"/><path d="M13.8 7.6a6.2 6.2 0 0 1 0 8.8"/></svg>`;

let voiceRecognition: any = null;
let voiceListeningTarget: string | null = null;

function stopVoiceDictation(): void {
  if (voiceRecognition) {
    const prev = voiceRecognition;
    voiceRecognition = null;
    try {
      prev.onresult = null;
      prev.onerror = null;
      prev.onend = null;
      prev.stop();
    } catch {}
  }
  voiceListeningTarget = null;
  document.querySelectorAll(".voice-wave-btn.listening").forEach((el) => el.classList.remove("listening"));
}

function toggleVoiceDictation(inputId: string, btn: HTMLButtonElement): void {
  if (voiceListeningTarget === inputId) {
    stopVoiceDictation();
    return;
  }
  stopVoiceDictation();
  const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!SR) {
    showToast("当前浏览器暂不支持网页语音识别，可直接点键盘上的语音键输入", 2600);
    return;
  }
  const inputEl = document.getElementById(inputId) as HTMLTextAreaElement | null;
  if (!inputEl) return;
  const baseText = inputEl.value;
  try {
    const rec = new SR();
    const langs = navigator.languages?.length ? navigator.languages : [navigator.language || ""];
    const resolvedLang = resolveMobileLang(mobileLangPref, langs);
    rec.lang = mobileLangPref !== "auto" ? resolvedLang : (navigator.language || resolvedLang);
    rec.interimResults = true;
    rec.continuous = false;
    voiceRecognition = rec;
    voiceListeningTarget = inputId;
    btn.classList.add("listening");
    showToast("正在聆听，请说话…", 1800);
    rec.onresult = (ev: any) => {
      if (voiceRecognition !== rec) return;
      let transcript = "";
      for (let i = 0; i < ev.results.length; i++) {
        transcript += ev.results[i][0]?.transcript || "";
      }
      const cur = document.getElementById(inputId) as HTMLTextAreaElement | null;
      if (cur && transcript) {
        cur.value = baseText ? `${baseText}${baseText.endsWith(" ") ? "" : " "}${transcript}` : transcript;
        cur.style.height = "auto";
        cur.style.height = `${Math.min(cur.scrollHeight, 118)}px`;
      }
    };
    rec.onerror = (ev: any) => {
      if (voiceRecognition !== rec) return;
      stopVoiceDictation();
      if (ev?.error && ev.error !== "aborted" && ev.error !== "no-speech") {
        showToast("语音识别未授权或失败，请检查麦克风权限", 2400);
      }
    };
    rec.onend = () => {
      if (voiceRecognition !== rec) return;
      stopVoiceDictation();
    };
    rec.start();
  } catch {
    stopVoiceDictation();
    showToast("无法启动语音输入，请检查浏览器麦克风权限", 2400);
  }
}

function bindChatRichInteractions(root: ParentNode): void {
  root.querySelectorAll<HTMLButtonElement>("[data-relay-option]").forEach((btn) => {
    if (btn.dataset.optBound === "1") return;
    btn.dataset.optBound = "1";
    btn.addEventListener("click", () => {
      const label = (btn.dataset.relayOption || "").trim();
      if (!label || !openAccountId || !transport) return;
      const groupBtns = Array.from(
        (btn.closest(".msg-options") || btn.parentElement || document).querySelectorAll<HTMLButtonElement>("[data-relay-option]")
      );
      groupBtns.forEach((b) => { b.disabled = true; });
      btn.classList.add("picked");
      const accId = openAccountId;
      void (async () => {
        try {
          await transport.rpc("relay.clickOption", { accountId: accId, label });
          showToast(`已选择：${label}`);
          window.setTimeout(() => openAccountId === accId && void fetchAccountChat(accId, true), 850);
        } catch (err) {
          groupBtns.forEach((b) => { b.disabled = false; });
          btn.classList.remove("picked");
          showToast(err instanceof Error ? err.message : "选项点击失败", 2400);
        }
      })();
    });
  });
  root.querySelectorAll<HTMLButtonElement>("[data-relay-open-space-title]").forEach((btn) => {
    if (btn.dataset.spBound === "1") return;
    btn.dataset.spBound = "1";
    btn.addEventListener("click", () => {
      const href = (btn.dataset.relayOpenSpaceHref || "").trim();
      const title = (btn.dataset.relayOpenSpaceTitle || "Space").trim();
      if (!openAccountId) return;
      viewMode = "spaces";
      render();
      void openSpaceNow(href, title);
    });
  });
}

function bindChatImageLightbox(root: ParentNode): void {
  root.querySelectorAll<HTMLImageElement>(".msg-img").forEach((img) => {
    img.addEventListener("click", () => {
      const src = safeChatImageUrl(img.getAttribute("src"));
      if (!src) return;
      lightboxImageSrc = src;
      render(false);
    });
  });
}

async function approvePendingNow(decision: "allow" | "deny" = "allow"): Promise<void> {
  if (!openAccountId || !transport) return;
  try {
    const res = await transport.rpc<{ approved?: boolean; denied?: boolean }>("relay.approvePending", {
      accountId: openAccountId,
      decision,
    });
    if (decision === "deny") {
      showToast(res?.denied ? "已拒绝本次授权" : "已发送拒绝指令");
    } else {
      showToast(res?.approved ? "已允许本次授权" : "已发送允许指令");
    }
    window.setTimeout(() => openAccountId && void fetchAccountChat(openAccountId, true), 900);
  } catch (e) {
    showToast(e instanceof Error ? e.message : "授权操作失败");
  }
}

async function stopGenerationNow(): Promise<void> {
  if (!openAccountId || !transport) return;
  const targetId = openAccountId;
  try {
    await transport.rpc("relay.stopGeneration", { accountId: targetId });
    showToast("已发送停止指令");
    window.setTimeout(() => openAccountId === targetId && void fetchAccountChat(targetId, true), 600);
  } catch (e) {
    showToast(e instanceof Error ? e.message : "停止失败");
  }
}

async function loadEarlierChatNow(): Promise<void> {
  if (!openAccountId || !transport) return;
  const targetId = openAccountId;
  const btn = document.getElementById("btn-load-earlier") as HTMLButtonElement | null;
  if (btn) {
    btn.disabled = true;
    btn.textContent = "正在加载更早历史…";
  }
  try {
    const data = await transport.rpc<RelayChatData>("relay.loadEarlierChat", { accountId: targetId }, 20000);
    chatCache.set(targetId, data);
    if (viewMode === "account_chat" && openAccountId === targetId) {
      lastRenderedChatFp = "";
      patchAccountChatInPlace(targetId);
    }
  } catch (e) {
    showToast(e instanceof Error ? e.message : "加载更早历史失败");
    if (btn) {
      btn.disabled = false;
      btn.textContent = "↑ 加载更早历史";
    }
  }
}

function bindChatStreamButtons(): void {
  document.getElementById("btn-load-earlier")?.addEventListener("click", () => void loadEarlierChatNow());
  document.getElementById("btn-sync-history-empty")?.addEventListener("click", () => {
    if (!openAccountId) return;
    showToast("正在同步当前账号历史记录…", 1600);
    lastRenderedChatFp = "";
    void fetchAccountChat(openAccountId, false);
  });
}

function bindEvents(): void {
  bindChatStreamButtons();
  document.getElementById("btn-pair-submit")?.addEventListener("click", () => {
    const raw = (document.getElementById("pair-url-input") as HTMLTextAreaElement | null)?.value || "";
    const parsed = parsePairingInput(raw, window.location.origin);
    if (!parsed) {
      if (/^wss?:\/\//i.test(raw.trim()) || raw.includes(".workers.dev")) {
        showToast("这是裸中继地址，请回到电脑端点击「复制外网配对链接」（含房间号与密钥）再粘贴", 4000);
      } else {
        showToast("无法识别配对链接，请从电脑端点击「复制配对链接」粘贴完整链接", 3200);
      }
      return;
    }
    saveConnection(parsed);
    void initConnection(parsed);
    showToast("配对成功，正在连接电脑端…");
  });

  document.querySelectorAll<HTMLElement>("[data-open-switcher]").forEach((btn) => {
    btn.addEventListener("click", () => {
      threadsDrawerOpen = false;
      switcherOpen = !switcherOpen;
      render(false);
    });
  });
  document.getElementById("btn-open-threads")?.addEventListener("click", () => {
    switcherOpen = false;
    threadsDrawerOpen = !threadsDrawerOpen;
    render(false);
    if (threadsDrawerOpen && openAccountId) {
      void fetchThreads(openAccountId, false);
    }
  });
  document.getElementById("threads-backdrop")?.addEventListener("click", () => {
    threadsDrawerOpen = false;
    render(false);
  });
  document.getElementById("btn-close-threads")?.addEventListener("click", () => {
    threadsDrawerOpen = false;
    render(false);
  });
  document.getElementById("btn-drawer-refresh-threads")?.addEventListener("click", () => {
    if (openAccountId) void fetchThreads(openAccountId, false);
  });
  document.getElementById("btn-open-relay-settings")?.addEventListener("click", () => {
    navigateTab("relay_settings");
  });
  document.getElementById("btn-back-from-relay")?.addEventListener("click", () => {
    navigateTab("account_chat");
  });
  document.getElementById("btn-drawer-new-chat")?.addEventListener("click", async (ev) => {
    if (!openAccountId || !transport) return;
    const newSideLabel = (ev.currentTarget as HTMLElement | null)?.dataset.newSideLabel || "";
    threadsDrawerOpen = false;
    try {
      if (newSideLabel) {
        await selectThreadNow("", newSideLabel);
        showToast("已发起新旁聊");
      } else {
        await transport.rpc("relay.newChat", { accountId: openAccountId });
        chatCache.delete(openAccountId);
        optimisticUserMsg.delete(openAccountId);
        lastRenderedChatFp = "";
        showToast("已开启新对话");
        render(true);
        window.setTimeout(() => openAccountId && void fetchAccountChat(openAccountId, true), 1200);
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : "开启新对话失败");
    }
  });
  document.querySelectorAll<HTMLElement>("[data-select-thread-idx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      void selectThreadNow(btn.dataset.threadHref || "", btn.dataset.threadLabel || "");
    });
  });
  document.querySelectorAll<HTMLElement>("[data-open-muse-nav-label]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!openAccountId) return;
      const href = btn.dataset.openMuseNavHref || "";
      const label = btn.dataset.openMuseNavLabel || "";
      threadsDrawerOpen = false;
      if (/spaces|空间/i.test(href + " " + label)) {
        navigateTab("spaces");
      } else if (/settings|设置/i.test(href + " " + label)) {
        navigateTab("account_settings");
      } else {
        viewMode = "spaces";
        render(false);
        await fetchSectionView(openAccountId, "openItem", false, { url: href, clickLabel: label, targetBucket: "spaces" });
      }
    });
  });
  document.getElementById("btn-drawer-go-main")?.addEventListener("click", () => {
    void selectThreadNow("https://muse.ai/", "主对话");
  });
  document.getElementById("btn-drawer-go-spaces")?.addEventListener("click", () => navigateTab("spaces"));
  document.getElementById("btn-drawer-go-acc-settings")?.addEventListener("click", () => navigateTab("account_settings"));

  document.querySelectorAll<HTMLElement>("[data-nav-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.navTab as ViewMode | undefined;
      if (tab) navigateTab(tab);
    });
  });

  document.getElementById("btn-refresh-spaces")?.addEventListener("click", () => {
    if (openAccountId) void fetchSpacesList(openAccountId, false);
  });
  document.getElementById("btn-spaces-reload")?.addEventListener("click", () => {
    if (openAccountId) void fetchSpacesList(openAccountId, false);
  });
  document.getElementById("btn-spaces-live-current")?.addEventListener("click", () => {
    void openSpaceNow("", "");
  });
  document.getElementById("btn-new-space")?.addEventListener("click", (ev) => {
    const lbl = (ev.currentTarget as HTMLElement | null)?.dataset.newSpaceLabel || "新建空间";
    void openSpaceNow("", lbl);
  });
  document.getElementById("btn-back-spaces-list")?.addEventListener("click", () => {
    resetSpaceUiState();
    render(false);
  });
  document.getElementById("btn-refresh-space-detail")?.addEventListener("click", () => {
    if (activeSpaceDetail) {
      void interactSpaceNow("refresh");
    }
  });
  document.getElementById("btn-refresh-space-empty")?.addEventListener("click", () => {
    if (activeSpaceDetail) {
      void openSpaceNow(activeSpaceDetail.url || "", activeSpaceDetail.title || "");
    }
  });
  document.getElementById("btn-toggle-space-view")?.addEventListener("click", () => {
    if (!activeSpaceDetail) return;
    if (spaceViewMode === "snapshot") {
      spaceViewMode = "native";
      render(false);
    } else {
      spaceViewMode = "snapshot";
      if (!activeSpaceDetail.snapshotDataUrl) {
        void interactSpaceNow("snapshot", { wantSnapshot: true });
      } else {
        render(false);
      }
    }
  });
  document.getElementById("btn-mirror-back")?.addEventListener("click", () => {
    if (openAccountId) void runMobileMirror(openAccountId, "back");
  });
  document.getElementById("btn-mirror-refresh")?.addEventListener("click", () => {
    if (openAccountId) void runMobileMirror(openAccountId, "reload");
  });
  const mirrorStage = document.getElementById("mobile-mirror-stage");
  if (mirrorStage) {
    let touchStartX = 0;
    let touchStartY = 0;
    let touchActive = false;
    let lastTouchAt = 0;
    const calcRel = (clientX: number, clientY: number) => {
      const img = document.getElementById("mobile-mirror-img");
      const rect = (img || mirrorStage).getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) return null;
      return {
        rx: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
        ry: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
        rect,
      };
    };
    const showRipple = (clientX: number, clientY: number) => {
      const sRect = mirrorStage.getBoundingClientRect();
      const dot = document.createElement("span");
      dot.className = "space-tap-dot";
      dot.style.left = `${clientX - sRect.left}px`;
      dot.style.top = `${clientY - sRect.top}px`;
      mirrorStage.appendChild(dot);
      window.setTimeout(() => dot.remove(), 420);
    };
    mirrorStage.addEventListener(
      "touchstart",
      (ev) => {
        if (ev.touches.length !== 1) return;
        touchActive = true;
        touchStartX = ev.touches[0].clientX;
        touchStartY = ev.touches[0].clientY;
        const img = document.getElementById("mobile-mirror-img");
        if (img) img.style.transition = "none";
      },
      { passive: true }
    );
    mirrorStage.addEventListener(
      "touchmove",
      (ev) => {
        if (!touchActive || ev.touches.length !== 1) return;
        ev.preventDefault();
        const dy = ev.touches[0].clientY - touchStartY;
        const dx = ev.touches[0].clientX - touchStartX;
        if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) {
          const img = document.getElementById("mobile-mirror-img");
          if (img) {
            const shift = Math.max(-68, Math.min(68, Math.round(dy * 0.35)));
            img.style.transform = `translateY(${shift}px)`;
          }
        }
      },
      { passive: false }
    );
    mirrorStage.addEventListener("touchend", (ev) => {
      if (!touchActive || !openAccountId) return;
      touchActive = false;
      lastTouchAt = Date.now();
      const img = document.getElementById("mobile-mirror-img");
      const t = ev.changedTouches[0];
      if (!t) {
        if (img) {
          img.style.transition = "transform 160ms ease";
          img.style.transform = "";
        }
        return;
      }
      const dx = t.clientX - touchStartX;
      const dy = t.clientY - touchStartY;
      const rel = calcRel(t.clientX, t.clientY);
      if (!rel) {
        if (img) {
          img.style.transition = "transform 160ms ease";
          img.style.transform = "";
        }
        return;
      }
      if (Math.abs(dy) >= 20 && Math.abs(dy) >= Math.abs(dx)) {
        const scrollDelta = Math.round(-dy * 1.8);
        if (img) {
          img.style.transition = "transform 180ms ease";
          img.style.transform = "";
        }
        void runMobileMirror(openAccountId, "scroll", { rx: rel.rx, ry: rel.ry, deltaY: scrollDelta });
      } else {
        if (img) {
          img.style.transition = "transform 120ms ease";
          img.style.transform = "";
        }
        if (Math.hypot(dx, dy) < 18) {
          showRipple(t.clientX, t.clientY);
          void runMobileMirror(openAccountId, "tap", { rx: rel.rx, ry: rel.ry });
        }
      }
    });
    mirrorStage.addEventListener("click", (ev) => {
      if (Date.now() - lastTouchAt < 500 || !openAccountId) return;
      const rel = calcRel(ev.clientX, ev.clientY);
      if (!rel) return;
      showRipple(ev.clientX, ev.clientY);
      void runMobileMirror(openAccountId, "tap", { rx: rel.rx, ry: rel.ry });
    });
    let wheelTimer: number | null = null;
    let wheelAccum = 0;
    mirrorStage.addEventListener(
      "wheel",
      (ev) => {
        ev.preventDefault();
        if (!openAccountId) return;
        wheelAccum += ev.deltaY;
        const rel = calcRel(ev.clientX, ev.clientY) || { rx: 0.5, ry: 0.5 };
        if (wheelTimer) window.clearTimeout(wheelTimer);
        wheelTimer = window.setTimeout(() => {
          const dy = Math.round(wheelAccum);
          wheelAccum = 0;
          if (openAccountId && Math.abs(dy) >= 10) {
            void runMobileMirror(openAccountId, "scroll", { rx: rel.rx, ry: rel.ry, deltaY: dy });
          }
        }, 120);
      },
      { passive: false }
    );
  }
  const liveSpaceFrame = document.getElementById("space-live-iframe") as HTMLIFrameElement | null;
  if (liveSpaceFrame && activeSpaceDetail && activeSpaceDetail.spaceHtml) {
    liveSpaceFrame.srcdoc = buildSpaceSrcDoc(activeSpaceDetail);
  }
  document.getElementById("btn-space-snap-refresh")?.addEventListener("click", () => {
    void interactSpaceNow("snapshot", { wantSnapshot: true });
  });
  document.getElementById("btn-space-scroll-up")?.addEventListener("click", () => {
    void interactSpaceNow("scroll", { deltaY: -440, wantSnapshot: true });
  });
  document.getElementById("btn-space-scroll-down")?.addEventListener("click", () => {
    void interactSpaceNow("scroll", { deltaY: 440, wantSnapshot: true });
  });
  document.getElementById("space-mirror-stage")?.addEventListener("click", (ev) => {
    if (spaceInteracting) return;
    const stage = ev.currentTarget as HTMLElement | null;
    const img = document.getElementById("space-mirror-img");
    if (!stage || !img) return;
    const rect = img.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;
    const rx = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
    const ry = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
    const dot = document.createElement("span");
    dot.className = "space-tap-dot";
    dot.style.left = `${rx * 100}%`;
    dot.style.top = `${ry * 100}%`;
    stage.appendChild(dot);
    window.setTimeout(() => dot.remove(), 480);
    void interactSpaceNow("tap", { rx, ry, wantSnapshot: true });
  });
  document.getElementById("btn-space-open-chat")?.addEventListener("click", () => {
    viewMode = "account_chat";
    lastRenderedChatFp = "";
    render(true);
    if (openAccountId) void fetchAccountChat(openAccountId, true);
  });
  document.getElementById("btn-spaces-focus-desktop")?.addEventListener("click", async () => {
    if (!openAccountId || !transport) return;
    try {
      await transport.rpc("relay.navigateSection", { accountId: openAccountId, section: "focusDesktop" });
      showToast("已在电脑端切到该账号前台");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "切到电脑端前台失败");
    }
  });
  document.querySelectorAll<HTMLElement>("[data-open-space-label]").forEach((btn) => {
    btn.addEventListener("click", () => {
      void openSpaceNow(btn.dataset.openSpaceHref || "", btn.dataset.openSpaceLabel || "");
    });
  });
  document.querySelectorAll<HTMLElement>("[data-space-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      void openSpaceNow("", btn.dataset.spaceAction || "");
    });
  });
  document.getElementById("btn-set-refresh-quota")?.addEventListener("click", async () => {
    showToast("正在同步全部账号额度…", 1400);
    try { await transport?.rpc("relay.refreshQuota", {}); } catch { /* ignore */ }
    lastRenderedSnapFp = "";
    await fetchSnapshot(false);
    render(false);
  });
  document.getElementById("btn-set-reload-web")?.addEventListener("click", async () => {
    if (!openAccountId || !transport) return;
    showToast("正在刷新该账号的 Muse 网页…", 1500);
    try {
      await transport.rpc("relay.navigateSection", { accountId: openAccountId, section: "reload" });
      showToast("网页已刷新");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "刷新网页失败");
    }
  });
  document.getElementById("btn-set-open-muse-settings")?.addEventListener("click", () => {
    if (!openAccountId) return;
    showToast("正在同步该账号的 Muse 网页设置…", 1500);
    void fetchSectionView(openAccountId, "settings", false, { targetBucket: "settings" });
  });
  document.getElementById("btn-set-focus-desktop")?.addEventListener("click", async () => {
    if (!openAccountId || !transport) return;
    try {
      await transport.rpc("relay.navigateSection", { accountId: openAccountId, section: "focusDesktop" });
      showToast("已在电脑端切到该账号前台");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "切到电脑端前台失败");
    }
  });
  document.getElementById("btn-set-go-chat")?.addEventListener("click", () => navigateTab("account_chat"));
  document.querySelectorAll<HTMLElement>("[data-open-settings-label]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!openAccountId) return;
      const href = btn.dataset.openSettingsHref || "";
      const label = btn.dataset.openSettingsLabel || "";
      showToast(`正在同步「${label}」…`, 1400);
      await fetchSectionView(openAccountId, "openItem", false, { url: href, clickLabel: label, targetBucket: "settings" });
    });
  });
  document.getElementById("switcher-backdrop")?.addEventListener("click", () => {
    switcherOpen = false;
    render(false);
  });
  document.getElementById("btn-close-sheet")?.addEventListener("click", () => {
    switcherOpen = false;
    render(false);
  });
  document.querySelectorAll<HTMLElement>("[data-switch-account]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.switchAccount;
      if (id) switchToAccount(id);
    });
  });
  document.getElementById("btn-sw-refresh")?.addEventListener("click", async () => {
    showToast("正在同步全部账号状态…", 1200);
    try {
      await transport?.rpc("relay.refreshQuota", {});
    } catch {
      // ignore
    }
    lastRenderedSnapFp = "";
    await fetchSnapshot(false);
    render(false);
  });
  document.getElementById("btn-sw-best")?.addEventListener("click", async () => {
    if (!transport) return;
    switcherOpen = false;
    render(false);
    try {
      const res = await transport.rpc<{ accountId: string; alias?: string }>("relay.switchBest", { handoff: false });
      if (res?.accountId) {
        showToast(`已切至最充裕号：${res.alias || ""}`);
        switchToAccount(res.accountId);
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : "切换失败");
      render(false);
    }
  });
  document.getElementById("btn-sw-acc-settings")?.addEventListener("click", () => navigateTab("account_settings"));
  document.getElementById("btn-sw-relay-conn")?.addEventListener("click", () => navigateTab("relay_settings"));

  document.getElementById("btn-refresh-snapshot")?.addEventListener("click", async () => {
    showToast("正在同步电脑端状态…", 1200);
    lastRenderedSnapFp = "";
    await fetchSnapshot(false);
    render(false);
  });

  document.querySelectorAll<HTMLElement>("[data-open-group]").forEach((card) => {
    card.addEventListener("click", () => {
      const id = card.dataset.openGroup;
      if (!id) return;
      openGroupId = id;
      viewMode = "group_chat";
      lastRenderedGroupFp = "";
      render(true);
      void fetchGroupDetail(id, false);
    });
  });

  document.getElementById("btn-back-groups")?.addEventListener("click", () => {
    openGroupId = null;
    viewMode = "groups";
    render(false);
    void fetchSnapshot(true);
  });

  document.getElementById("btn-refresh-chat")?.addEventListener("click", () => {
    if (openAccountId) {
      lastRenderedChatFp = "";
      void fetchAccountChat(openAccountId, false);
    }
  });

  document.getElementById("btn-refresh-group")?.addEventListener("click", () => {
    if (openGroupId) {
      lastRenderedGroupFp = "";
      void fetchGroupDetail(openGroupId, false);
    }
  });

  document.getElementById("btn-new-chat")?.addEventListener("click", async () => {
    if (!openAccountId || !transport) return;
    try {
      await transport.rpc("relay.newChat", { accountId: openAccountId });
      chatCache.delete(openAccountId);
      optimisticUserMsg.delete(openAccountId);
      lastRenderedChatFp = "";
      showToast("已开启新对话");
      render(true);
      window.setTimeout(() => openAccountId && void fetchAccountChat(openAccountId, true), 1200);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "开启新对话失败");
    }
  });

  document.getElementById("btn-handoff-chat")?.addEventListener("click", async () => {
    if (!openAccountId || !transport) return;
    showToast("正在提取上下文并切换最充裕号…");
    try {
      const res = await transport.rpc<{ accountId: string; alias?: string }>("relay.switchBest", {
        currentAccountId: openAccountId,
        handoff: true,
      });
      if (res?.accountId) {
        showToast(`已续聊切换至 ${res.alias || "最充裕号"}`);
        switchToAccount(res.accountId);
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : "跨号续聊失败");
    }
  });

  document.getElementById("btn-approve-pending")?.addEventListener("click", () => void approvePendingNow("allow"));
  document.getElementById("btn-deny-pending")?.addEventListener("click", () => void approvePendingNow("deny"));
  document.getElementById("btn-stop-generation")?.addEventListener("click", () => void stopGenerationNow());
  document.getElementById("btn-voice-chat")?.addEventListener("click", (e) => {
    toggleVoiceDictation("chat-input", e.currentTarget as HTMLButtonElement);
  });
  document.getElementById("btn-voice-group")?.addEventListener("click", (e) => {
    toggleVoiceDictation("group-input", e.currentTarget as HTMLButtonElement);
  });
  const msgScrollEl = document.getElementById("chat-messages-scroll");
  if (msgScrollEl) {
    bindChatImageLightbox(msgScrollEl);
    bindChatRichInteractions(msgScrollEl);
  }
  document.getElementById("btn-close-lightbox")?.addEventListener("click", () => {
    lightboxImageSrc = null;
    render(false);
  });
  document.getElementById("img-lightbox")?.addEventListener("click", (ev) => {
    if (ev.target === ev.currentTarget) {
      lightboxImageSrc = null;
      render(false);
    }
  });
  document.getElementById("btn-pick-photo")?.addEventListener("click", () => {
    (document.getElementById("chat-photo-input") as HTMLInputElement | null)?.click();
  });
  document.getElementById("chat-photo-input")?.addEventListener("change", async (ev) => {
    const inp = ev.target as HTMLInputElement;
    const files = Array.from(inp.files || []).slice(0, 2);
    inp.value = "";
    for (const f of files) {
      if (pendingPhotos.length >= 2) break;
      const compressed = await compressPhotoFile(f);
      if (compressed) pendingPhotos.push(compressed);
    }
    render(false);
  });
  document.querySelectorAll<HTMLElement>("[data-remove-photo]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.removePhoto);
      if (Number.isInteger(idx) && idx >= 0 && idx < pendingPhotos.length) {
        pendingPhotos.splice(idx, 1);
        render(false);
      }
    });
  });

  document.getElementById("btn-toggle-prompts")?.addEventListener("click", () => {
    quickPromptsOpen = !quickPromptsOpen;
    render(false);
  });

  document.querySelectorAll<HTMLElement>("[data-quick-prompt]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const input = document.getElementById("chat-input") as HTMLTextAreaElement | null;
      if (!input) return;
      input.value = chip.dataset.quickPrompt || "";
      autoResizeTextarea(input);
      quickPromptsOpen = false;
      render(false);
      const next = document.getElementById("chat-input") as HTMLTextAreaElement | null;
      if (next) {
        next.value = chip.dataset.quickPrompt || "";
        autoResizeTextarea(next);
        next.focus();
      }
    });
  });

  document.querySelectorAll<HTMLElement>("[data-mention]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const input = document.getElementById("group-input") as HTMLTextAreaElement | null;
      if (!input) return;
      const m = chip.dataset.mention || "";
      input.value = input.value ? `${input.value.trimEnd()} ${m}` : m;
      autoResizeTextarea(input);
      input.focus();
    });
  });

  const chatInput = document.getElementById("chat-input") as HTMLTextAreaElement | null;
  chatInput?.addEventListener("input", () => autoResizeTextarea(chatInput));
  const groupInput = document.getElementById("group-input") as HTMLTextAreaElement | null;
  groupInput?.addEventListener("input", () => autoResizeTextarea(groupInput));
  const appEl = document.getElementById("app");
  const setKb = (open: boolean) => { appEl?.classList.toggle("kb-open", open); };
  chatInput?.addEventListener("focus", () => setKb(true));
  chatInput?.addEventListener("blur", () => window.setTimeout(() => setKb(false), 120));
  groupInput?.addEventListener("focus", () => setKb(true));
  groupInput?.addEventListener("blur", () => window.setTimeout(() => setKb(false), 120));

  const sendChatNow = async () => {
    stopVoiceDictation();
    const input = document.getElementById("chat-input") as HTMLTextAreaElement | null;
    if (!input || !openAccountId || !transport || sending) return;
    const text = input.value.trim();
    const atts = pendingPhotos.slice(0, 2);
    if (!text && atts.length === 0) return;
    const targetId = openAccountId;
    sending = true;
    input.value = "";
    pendingPhotos = [];
    autoResizeTextarea(input);
    optimisticUserMsg.set(targetId, { text: text || "[图片]", atMs: Date.now() });
    render(true);
    const sendBtn = document.getElementById("btn-send-chat") as HTMLButtonElement | null;
    if (sendBtn) sendBtn.disabled = true;
    try {
      await transport.rpc(
        "relay.sendChat",
        atts.length > 0 ? { accountId: targetId, text, attachments: atts } : { accountId: targetId, text },
        35000
      );
      window.setTimeout(() => openAccountId === targetId && void fetchAccountChat(targetId, true), 900);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "发送失败");
    } finally {
      sending = false;
      const btn = document.getElementById("btn-send-chat") as HTMLButtonElement | null;
      if (btn) btn.disabled = false;
    }
  };

  document.getElementById("btn-send-chat")?.addEventListener("click", () => void sendChatNow());
  chatInput?.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      void sendChatNow();
    }
  });

  const sendGroupNow = async () => {
    stopVoiceDictation();
    const input = document.getElementById("group-input") as HTMLTextAreaElement | null;
    if (!input || !openGroupId || !transport || sending) return;
    const text = input.value.trim();
    if (!text) return;
    const gid = openGroupId;
    sending = true;
    input.value = "";
    autoResizeTextarea(input);
    const sendBtn = document.getElementById("btn-send-group") as HTMLButtonElement | null;
    if (sendBtn) sendBtn.disabled = true;
    try {
      await transport.rpc("relay.sendGroup", { groupId: gid, text }, 35000);
      await fetchGroupDetail(gid, true);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "群聊发送失败");
    } finally {
      sending = false;
      const btn = document.getElementById("btn-send-group") as HTMLButtonElement | null;
      if (btn) btn.disabled = false;
    }
  };

  document.getElementById("btn-send-group")?.addEventListener("click", () => void sendGroupNow());
  groupInput?.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      void sendGroupNow();
    }
  });

  document.querySelectorAll<HTMLButtonElement>("[data-mobile-lang]").forEach((btn) => {
    btn.addEventListener("click", () => setMobileLanguage((btn.dataset.mobileLang as MobileLangPref) || "auto"));
  });

  document.getElementById("btn-copy-pair-url")?.addEventListener("click", async () => {
    if (!transport) return;
    const url = buildPairingShareUrl(transport.config);
    try {
      await navigator.clipboard.writeText(url);
      showToast("已复制完整配对链接，可在 Safari 直接打开");
    } catch {
      showToast("请直接复制浏览器地址栏链接即可", 2800);
    }
  });

  document.getElementById("btn-reconnect")?.addEventListener("click", () => {
    if (transport) {
      void initConnection(transport.config);
      showToast("正在重新连接…");
    }
  });

  document.getElementById("btn-unpair")?.addEventListener("click", () => {
    transport?.destroy();
    transport = null;
    snapshot = null;
    chatCache.clear();
    threadsCache.clear();
    spacesListCache.clear();
    resetSpaceUiState();
    sectionCache.clear();
    groupCache.clear();
    openAccountId = null;
    openGroupId = null;
    switcherOpen = false;
    threadsDrawerOpen = false;
    pendingPhotos = [];
    lightboxImageSrc = null;
    clearConnection();
    showToast("已解除配对");
    render(false);
  });
}

window.addEventListener("message", (ev) => {
  const liveFrame = document.getElementById("space-live-iframe") as HTMLIFrameElement | null;
  if (!liveFrame || !liveFrame.contentWindow || ev.source !== liveFrame.contentWindow) return;
  const data = ev.data as { type?: string; nonce?: string; actId?: string; label?: string } | null;
  if (!data || data.type !== "__muse_phone_space_act__") return;
  if (!spaceBridgeNonce || data.nonce !== spaceBridgeNonce) return;
  if (viewMode !== "spaces" || !activeSpaceDetail || spaceInteracting) return;
  void interactSpaceNow("clickAct", {
    actId: typeof data.actId === "string" ? data.actId : "",
    label: typeof data.label === "string" ? data.label : "",
    wantSnapshot: false,
  });
});

if ("serviceWorker" in navigator && window.location.protocol !== "file:") {
  let swReloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (swReloaded) return;
    swReloaded = true;
    window.location.reload();
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js", { updateViaCache: "none" })
      .then((reg) => {
        void reg.update().catch(() => {});
        document.addEventListener("visibilitychange", () => {
          if (!document.hidden) void reg.update().catch(() => {});
        });
      })
      .catch(() => {});
  });
}

applyMobileLanguage();
window.addEventListener("languagechange", () => {
  if (mobileLangPref === "auto") {
    applyMobileLanguage();
    lastRenderedMobileHtml = "";
    lastRenderedChatFp = "";
    render(false);
  }
});

const fromHash = consumeUrlPairing();
const saved = fromHash || loadSavedConnection();
if (saved) {
  void initConnection(saved);
} else {
  render(false);
}
