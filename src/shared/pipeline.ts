import type { MuseAccountRecord, ResolvedLang } from "./types.js";
import { getAccountRemainingPercent } from "./relay-vault.js";
import { translateZhToTw } from "./zh-tw.js";

export type PipelineSplitMode = "lines" | "paragraphs" | "repeat";
export type PipelineDispatchStrategy = "best_quota" | "round_robin";
export type PipelineTaskStatus =
  | "queued"
  | "dispatching"
  | "running"
  | "done"
  | "requeued"
  | "failed"
  | "canceled";

export interface PipelineMediaItem {
  kind: "image" | "video";
  url: string;
  poster?: string;
  isBlob?: boolean;
}

export interface PipelineGalleryEntry extends PipelineMediaItem {
  key: string;
  taskId: string;
  taskIndex: number;
  accountId: string | null;
  accountAlias: string;
  prompt: string;
  finishedAtMs: number | null;
}

export interface PipelineTask {
  id: string;
  index: number;
  prompt: string;
  status: PipelineTaskStatus;
  accountId: string | null;
  accountAlias: string | null;
  attempts: number;
  triedAccountIds: string[];
  startedAtMs: number | null;
  finishedAtMs: number | null;
  error: string | null;
  sawWorking: boolean;
  preExistingError?: string | null;
  replySnippet?: string | null;
  media?: PipelineMediaItem[];
  sourceUrl?: string | null;
  userTurnIndex?: number | null;
}

export interface VideoCooldownEntry {
  untilMs: number;
  reason: string;
  markedAtMs: number;
  strikes?: number;
  mode?: "adaptive" | "manual_7d";
}

export type VideoCooldownMap = Record<string, VideoCooldownEntry>;

export const DEFAULT_VIDEO_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
export const VIDEO_COOLDOWN_STEPS_MS = [
  1 * 60 * 60 * 1000,   // 1st strike: 1h
  6 * 60 * 60 * 1000,   // 2nd strike: 6h
  24 * 60 * 60 * 1000,  // 3rd+ strike: 24h
];
export const MAX_PIPELINE_TASKS = 200;
export const MIN_AVAILABLE_QUOTA_PCT = 1;

export function computeNextAdaptiveCooldown(
  prevEntry: VideoCooldownEntry | undefined,
  reason: string = "auto_quota_limit",
  nowMs: number = Date.now(),
  limitText?: string | null
): VideoCooldownEntry {
  if (detectWeeklyVideoLimitText(limitText)) {
    return {
      untilMs: nowMs + DEFAULT_VIDEO_COOLDOWN_MS,
      reason: "weekly_video_limit",
      markedAtMs: nowMs,
      strikes: VIDEO_COOLDOWN_STEPS_MS.length,
      mode: "adaptive",
    };
  }
  const recentWindowMs = 24 * 60 * 60 * 1000;
  const prevStrikes =
    prevEntry &&
    typeof prevEntry.markedAtMs === "number" &&
    nowMs - prevEntry.markedAtMs <= recentWindowMs
      ? Math.max(1, Math.floor(prevEntry.strikes || 1))
      : 0;
  const nextStrikes = prevStrikes + 1;
  const stepIdx = Math.min(VIDEO_COOLDOWN_STEPS_MS.length - 1, nextStrikes - 1);
  const durationMs = VIDEO_COOLDOWN_STEPS_MS[stepIdx];
  return {
    untilMs: nowMs + durationMs,
    reason,
    markedAtMs: nowMs,
    strikes: nextStrikes,
    mode: "adaptive",
  };
}

let pipelineIdSeq = 0;

export function parseBatchPrompts(
  rawText: string,
  mode: PipelineSplitMode,
  repeatCount: number = 3
): string[] {
  const trimmed = String(rawText || "").trim();
  if (!trimmed) return [];

  if (mode === "repeat") {
    const n = Math.max(1, Math.min(MAX_PIPELINE_TASKS, Math.floor(Number(repeatCount)) || 1));
    return Array.from({ length: n }, () => trimmed);
  }

  if (mode === "paragraphs") {
    return trimmed
      .split(/\r?\n\s*\r?\n+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, MAX_PIPELINE_TASKS);
  }

  return trimmed
    .split(/\r?\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, MAX_PIPELINE_TASKS);
}

export function createPipelineTasks(prompts: string[], startIndex: number = 1): PipelineTask[] {
  const base = Date.now().toString(36);
  const start = Math.max(1, Math.floor(startIndex) || 1);
  return prompts.slice(0, MAX_PIPELINE_TASKS).map((prompt, idx) => {
    pipelineIdSeq += 1;
    return {
      id: `pipe-${base}-${pipelineIdSeq}`,
      index: start + idx,
      prompt,
      status: "queued",
      accountId: null,
      accountAlias: null,
      attempts: 0,
      triedAccountIds: [],
      startedAtMs: null,
      finishedAtMs: null,
      error: null,
      sawWorking: false,
      preExistingError: null,
    };
  });
}

export function isVideoCooldownActive(
  accountId: string,
  cooldowns: VideoCooldownMap,
  nowMs: number = Date.now()
): boolean {
  const entry = cooldowns[accountId];
  return Boolean(entry && typeof entry.untilMs === "number" && Number.isFinite(entry.untilMs) && entry.untilMs > nowMs);
}

export function pruneExpiredVideoCooldowns(
  cooldowns: VideoCooldownMap,
  nowMs: number = Date.now()
): VideoCooldownMap {
  const out: VideoCooldownMap = {};
  if (!cooldowns || typeof cooldowns !== "object" || Array.isArray(cooldowns)) return out;
  const adaptiveMemoryWindowMs = 24 * 60 * 60 * 1000;
  for (const [k, v] of Object.entries(cooldowns)) {
    if (!v || typeof v.untilMs !== "number" || !Number.isFinite(v.untilMs)) continue;
    const isActive = v.untilMs > nowMs;
    const keepAdaptiveMemory =
      v.mode === "adaptive" &&
      typeof v.markedAtMs === "number" &&
      Number.isFinite(v.markedAtMs) &&
      nowMs - v.markedAtMs <= adaptiveMemoryWindowMs;
    if (isActive || keepAdaptiveMemory) {
      out[k] = v;
    }
  }
  return out;
}

export function formatVideoCooldownRemaining(
  untilMs: number,
  locale: ResolvedLang,
  nowMs: number = Date.now()
): string {
  if (locale === "zh-TW") return translateZhToTw(formatVideoCooldownRemaining(untilMs, "zh-CN", nowMs));
  const diff = Math.max(0, untilMs - nowMs);
  if (diff <= 0) {
    if (locale === "ko-KR") return "사용 가능";
    if (locale === "ru-RU") return "Готово";
    if (locale === "vi-VN") return "Sẵn sàng";
    if (locale === "id-ID") return "Siap";
    if (locale === "zh-CN") return "已恢复";
    return "Ready";
  }
  const totalHours = Math.ceil(diff / (60 * 60 * 1000));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (locale === "ko-KR") {
    if (days > 0) return `${days}일${hours > 0 ? ` ${hours}시간` : ""}`;
    return `${totalHours}시간`;
  }
  if (locale === "ru-RU") {
    if (days > 0) return `${days}д ${hours}ч`;
    return `${totalHours}ч`;
  }
  if (locale === "vi-VN") {
    if (days > 0) return `${days}ng ${hours}g`;
    return `${totalHours}g`;
  }
  if (locale === "id-ID") {
    if (days > 0) return `${days}h ${hours}j`;
    return `${totalHours}j`;
  }
  if (locale === "zh-CN") {
    if (days > 0) return `${days}天${hours > 0 ? `${hours}h` : ""}`;
    return `${totalHours}小时`;
  }
  if (days > 0) return `${days}d ${hours}h`;
  return `${totalHours}h`;
}

const QUOTA_LIMIT_RE =
  /(?:video\s+(?:generation\s+)?limit|weekly\s+(?:video\s+)?(?:generation\s+)?limit|daily\s+(?:video\s+)?limit|24[- ]?hour\s+(?:video\s+)?limit|7[- ]?day\s+(?:video\s+)?limit|quota\s+(?:exceeded|reached|depleted|limit)|reached\s+your\s+(?:weekly\s+|daily\s+)?limit|out\s+of\s+(?:video\s+)?(?:credits|quota)|rate\s+limit|auto[- ]?generate\s+when\s+(?:quota|limit)\s+resets|视频额度(?:已用完|不足|达到上限|耗尽)|影片額度(?:已用完|不足|達到上限|耗盡)|每周.*视频.*(?:上限|限制|用完|额度)|每週.*(?:影片|視頻).*(?:上限|限制|用完|額度)|本周.*视频.*(?:上限|用完|额度)|本週.*(?:影片|視頻).*(?:上限|用完|額度)|额度(?:已用完|已满|耗尽|达到上限)|額度(?:已用完|已滿|耗盡|達到上限)|本周额度已用完|本週額度已用完|额度恢复后自动生成|주간\s*(?:동영상|비디오)\s*(?:생성\s*)?(?:한도|제한)|동영상\s*생성\s*한도|giới\s*hạn\s*tạo\s*video|hạn\s*mức\s*tạo\s*video|batas\s*(?:pembuatan\s*)?video|kuota\s*video\s*habis)/i;

const WEEKLY_VIDEO_LIMIT_RE =
  /(?:weekly\s+(?:video\s+)?(?:generation\s+)?limit|7[- ]?day\s+(?:video\s+)?(?:generation\s+)?limit|past\s+7\s+days.*video|每周.*视频.*(?:上限|限制|用完|额度)|每週.*(?:影片|視頻).*(?:上限|限制|用完|額度)|本周.*视频.*(?:上限|用完|额度)|本週.*(?:影片|視頻).*(?:上限|用完|額度)|本周额度已用完|本週額度已用完|过去\s*7\s*天.*视频|過去\s*7\s*天.*(?:影片|視頻)|7\s*天后重试|7\s*天後重試|주간\s*(?:동영상|비디오)\s*(?:생성\s*)?(?:한도|제한)|giới\s*hạn\s*tạo\s*video\s*h[àa]ng\s*tuần|hạn\s*mức\s*tạo\s*video\s*tuần|batas\s*(?:pembuatan\s*)?video\s*mingguan)/i;

export function detectQuotaLimitText(text: string | null | undefined): boolean {
  const s = String(text || "").trim();
  if (!s) return false;
  return QUOTA_LIMIT_RE.test(s) || WEEKLY_VIDEO_LIMIT_RE.test(s);
}

export function detectWeeklyVideoLimitText(text: string | null | undefined): boolean {
  const s = String(text || "").trim();
  if (!s) return false;
  return WEEKLY_VIDEO_LIMIT_RE.test(s);
}

export function filterAccountsForSidebar(
  accounts: MuseAccountRecord[],
  query: string,
  filterMode: "all" | "available" | "video_cooldown" | string,
  videoCooldowns: VideoCooldownMap,
  nowMs: number = Date.now()
): MuseAccountRecord[] {
  const q = String(query || "").trim().toLowerCase();
  return accounts.filter((acc) => {
    if (q) {
      const hay = [
        acc.alias,
        acc.email || "",
        acc.note || "",
        ...(acc.tags || []),
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filterMode === "available") {
      if (acc.authState === "logged_out") return false;
      if (isVideoCooldownActive(acc.id, videoCooldowns, nowMs)) return false;
      const rem = getAccountRemainingPercent(acc);
      if (rem !== null && rem <= MIN_AVAILABLE_QUOTA_PCT) return false;
      return true;
    }
    if (filterMode === "video_cooldown") {
      return isVideoCooldownActive(acc.id, videoCooldowns, nowMs);
    }
    if (filterMode && filterMode.startsWith("tag:")) {
      const tag = filterMode.slice(4).trim();
      return (acc.tags || []).some((t) => t.trim() === tag);
    }
    return true;
  });
}

export function selectNextPipelineAccount(params: {
  accounts: MuseAccountRecord[];
  /** null = all accounts selected; Set (including empty Set) = explicit selection */
  selectedAccountIds: Set<string> | null;
  busyAccountIds: Set<string>;
  triedAccountIds: string[];
  videoCooldowns: VideoCooldownMap;
  skipVideoCooldown: boolean;
  strategy: PipelineDispatchStrategy;
  roundRobinCursor: number;
  nowMs?: number;
}): { account: MuseAccountRecord | null; nextCursor: number } {
  const now = params.nowMs ?? Date.now();
  const triedSet = new Set(params.triedAccountIds || []);

  const isEligible = (acc: MuseAccountRecord): boolean => {
    if (params.selectedAccountIds !== null && !params.selectedAccountIds.has(acc.id)) return false;
    if (acc.authState === "logged_out") return false;
    if (params.busyAccountIds.has(acc.id)) return false;
    if (triedSet.has(acc.id)) return false;
    if (params.skipVideoCooldown && isVideoCooldownActive(acc.id, params.videoCooldowns, now)) {
      return false;
    }
    const rem = getAccountRemainingPercent(acc);
    if (rem !== null && rem <= MIN_AVAILABLE_QUOTA_PCT) return false;
    return true;
  };

  if (params.strategy === "best_quota") {
    const candidates = params.accounts.filter(isEligible);
    if (candidates.length === 0) {
      return { account: null, nextCursor: params.roundRobinCursor };
    }
    const sorted = [...candidates].sort((a, b) => {
      const ra = getAccountRemainingPercent(a) ?? 50;
      const rb = getAccountRemainingPercent(b) ?? 50;
      if (rb !== ra) return rb - ra;
      return a.createdAtMs - b.createdAtMs;
    });
    return { account: sorted[0], nextCursor: params.roundRobinCursor + 1 };
  }

  // Fair round-robin over stable params.accounts indices (prevents starvation when busyAccountIds fluctuates)
  const total = params.accounts.length;
  if (total === 0) {
    return { account: null, nextCursor: 0 };
  }
  const start = ((params.roundRobinCursor % total) + total) % total;
  for (let offset = 0; offset < total; offset++) {
    const idx = (start + offset) % total;
    const acc = params.accounts[idx];
    if (isEligible(acc)) {
      return { account: acc, nextCursor: (idx + 1) % total };
    }
  }
  return { account: null, nextCursor: params.roundRobinCursor };
}

export function computeStaggerDelayMs(minSec: number, maxSec: number, rand: () => number = Math.random): number {
  const lo = Math.max(0, Math.min(60, Number.isFinite(minSec) ? minSec : 3));
  const hi = Math.max(lo, Math.min(120, Number.isFinite(maxSec) ? maxSec : 8));
  return Math.round((lo + rand() * (hi - lo)) * 1000);
}

export function isSafePipelineMediaUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  const s = raw.trim();
  if (!s) return false;
  return /^https?:\/\//i.test(s) || /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(s);
}

export function normalizeSessionThreadUrl(raw: string | null | undefined): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    const path = u.pathname.replace(/\/+$/, "") || "/";
    return `${u.origin}${path}${u.search}`.toLowerCase();
  } catch {
    return s.replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase();
  }
}

export function isGenericNewThreadUrl(raw: string | null | undefined): boolean {
  const norm = normalizeSessionThreadUrl(raw);
  if (!norm) return true;
  try {
    const u = new URL(norm);
    const p = u.pathname.replace(/\/+$/, "") || "/";
    return p === "/" || p === "/chat" || p === "/new" || p === "/thread/new";
  } catch {
    return /\/(?:chat|new|thread\/new)?$/i.test(norm);
  }
}

export function selectTurnSliceFromMessages<T extends { role: string; content?: string; userOrdinal?: number }>(
  messages: readonly T[],
  opts: { matchPrompt?: string; userTurnIndex?: number | null }
): { matched: boolean; items: T[] } {
  const userIndices: number[] = [];
  for (let i = 0; i < messages.length; i++) {
    if (messages[i].role === "user") userIndices.push(i);
  }
  const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
  const promptNorm = norm(opts.matchPrompt || "");
  if (typeof opts.userTurnIndex === "number" && opts.userTurnIndex >= 0) {
    const hasOrdinals = userIndices.some((idx) => typeof messages[idx].userOrdinal === "number");
    const hitIdx = hasOrdinals
      ? userIndices.find((idx) => messages[idx].userOrdinal === opts.userTurnIndex)
      : userIndices[opts.userTurnIndex];
    if (hitIdx === undefined) return { matched: false, items: [] };
    if (promptNorm) {
      const actualNorm = norm(messages[hitIdx].content || "");
      const ok =
        actualNorm === promptNorm ||
        actualNorm.includes(promptNorm.slice(0, 60)) ||
        promptNorm.includes(actualNorm.slice(0, 60));
      if (!ok) return { matched: false, items: [] };
    }
    const nextUser = userIndices.find((idx) => idx > hitIdx);
    const endIdx = nextUser !== undefined ? nextUser : messages.length;
    return { matched: true, items: messages.slice(hitIdx + 1, endIdx) };
  }
  if (promptNorm) {
    const needle = promptNorm.slice(0, 60);
    for (let u = userIndices.length - 1; u >= 0; u--) {
      const hitIdx = userIndices[u];
      const actualNorm = norm(messages[hitIdx].content || "");
      if (actualNorm.includes(needle) || needle.includes(actualNorm.slice(0, 60))) {
        const endIdx = u + 1 < userIndices.length ? userIndices[u + 1] : messages.length;
        return { matched: true, items: messages.slice(hitIdx + 1, endIdx) };
      }
    }
    return { matched: false, items: [] };
  }
  if (userIndices.length > 0) {
    return { matched: true, items: messages.slice(userIndices[userIndices.length - 1] + 1) };
  }
  return { matched: true, items: [...messages] };
}

export function shouldAcceptGallerySnapshot(input: {
  task: Pick<PipelineTask, "sourceUrl" | "media">;
  pageUrl?: string | null;
  matchedTurn?: boolean;
  mediaCount: number;
  hasSnippet?: boolean;
}): boolean {
  if (input.matchedTurn === false) {
    return false;
  }
  const expected = normalizeSessionThreadUrl(input.task.sourceUrl);
  const actual = normalizeSessionThreadUrl(input.pageUrl);
  // Require a confirmed concrete thread URL (never bind a generic /thread/new task to an arbitrary thread)
  if (!expected || isGenericNewThreadUrl(expected)) {
    return false;
  }
  if (!actual || expected !== actual) {
    return false;
  }
  if (input.mediaCount === 0 && (input.task.media?.length || 0) > 0) {
    return false;
  }
  return input.mediaCount > 0 || Boolean(input.hasSnippet);
}

export function normalizeLatestAssistantMedia(payload: {
  text?: unknown;
  images?: unknown;
  videos?: unknown;
} | null | undefined): { replySnippet: string; media: PipelineMediaItem[] } {
  if (!payload || typeof payload !== "object") {
    return { replySnippet: "", media: [] };
  }
  const replySnippet = typeof payload.text === "string" ? payload.text.trim().slice(0, 260) : "";
  const media: PipelineMediaItem[] = [];
  const seen = new Set<string>();

  if (Array.isArray(payload.videos)) {
    for (const rawVid of payload.videos) {
      if (!rawVid || typeof rawVid !== "object") continue;
      const v = rawVid as { url?: unknown; poster?: unknown; isBlob?: unknown };
      const url = isSafePipelineMediaUrl(v.url) ? v.url.trim() : "";
      const poster = isSafePipelineMediaUrl(v.poster) ? v.poster.trim() : "";
      const isBlob = Boolean(v.isBlob);
      if (!url && !poster && !isBlob) continue;
      const key = `v:${url || poster || "blob"}`;
      if (seen.has(key)) continue;
      seen.add(key);
      media.push({ kind: "video", url, poster: poster || undefined, isBlob });
      if (media.length >= 6) break;
    }
  }

  if (Array.isArray(payload.images)) {
    for (const rawImg of payload.images) {
      if (!isSafePipelineMediaUrl(rawImg)) continue;
      const url = rawImg.trim();
      const key = `i:${url}`;
      if (seen.has(key)) continue;
      seen.add(key);
      media.push({ kind: "image", url });
      if (media.length >= 10) break;
    }
  }

  return { replySnippet, media };
}

export function collectPipelineGalleryItems(tasks: PipelineTask[]): PipelineGalleryEntry[] {
  const out: PipelineGalleryEntry[] = [];
  const seen = new Set<string>();
  for (const task of tasks) {
    if (!Array.isArray(task.media) || task.media.length === 0) continue;
    for (const item of task.media) {
      const safeUrl = isSafePipelineMediaUrl(item.url) ? item.url.trim() : "";
      const safePoster = isSafePipelineMediaUrl(item.poster) ? item.poster.trim() : "";
      if (!safeUrl && !safePoster && !item.isBlob) continue;
      const key = `${task.id}:${item.kind}:${safeUrl || safePoster || "blob"}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        key,
        kind: item.kind,
        url: safeUrl,
        poster: safePoster || undefined,
        isBlob: item.isBlob,
        taskId: task.id,
        taskIndex: task.index,
        accountId: task.accountId,
        accountAlias: task.accountAlias || "Muse",
        prompt: task.prompt,
        finishedAtMs: task.finishedAtMs,
      });
    }
  }
  return out;
}
