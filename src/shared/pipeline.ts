import type { MuseAccountRecord } from "./types.js";
import { getAccountRemainingPercent } from "./relay-vault.js";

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
}

export interface VideoCooldownEntry {
  untilMs: number;
  reason: string;
  markedAtMs: number;
}

export type VideoCooldownMap = Record<string, VideoCooldownEntry>;

export const DEFAULT_VIDEO_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_PIPELINE_TASKS = 200;
export const MIN_AVAILABLE_QUOTA_PCT = 1;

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
  for (const [k, v] of Object.entries(cooldowns)) {
    if (v && typeof v.untilMs === "number" && Number.isFinite(v.untilMs) && v.untilMs > nowMs) {
      out[k] = v;
    }
  }
  return out;
}

export function formatVideoCooldownRemaining(
  untilMs: number,
  isEn: boolean,
  nowMs: number = Date.now()
): string {
  const diff = Math.max(0, untilMs - nowMs);
  if (diff <= 0) return isEn ? "Ready" : "已恢复";
  const totalHours = Math.ceil(diff / (60 * 60 * 1000));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days > 0) {
    return isEn
      ? `${days}d ${hours}h`
      : `${days}天${hours > 0 ? `${hours}h` : ""}`;
  }
  return isEn ? `${totalHours}h` : `${totalHours}小时`;
}

const QUOTA_LIMIT_RE =
  /(?:video\s+(?:generation\s+)?limit|weekly\s+(?:video\s+)?limit|quota\s+(?:exceeded|reached|depleted|limit)|reached\s+your\s+(?:weekly\s+)?limit|out\s+of\s+(?:video\s+)?(?:credits|quota)|rate\s+limit|视频额度(?:已用完|不足|达到上限|耗尽)|每周.*视频.*(?:上限|限制|用完)|额度(?:已用完|已满|耗尽|达到上限)|本周额度已用完)/i;

export function detectQuotaLimitText(text: string | null | undefined): boolean {
  const s = String(text || "").trim();
  if (!s) return false;
  return QUOTA_LIMIT_RE.test(s);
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
