import type {
  GroupChatAttachment,
  GroupChatMessage,
  GroupChatRecord,
  MemberKey,
  MuseAccountRecord,
} from "./types";
import { evaluateAccountQuota } from "./quota";
import { redactSensitiveText } from "./group-templates";

function keyOf(m: MemberKey): string {
  return `${m.kind}:${m.id}`;
}

/**
 * Updates an ordered member list while preserving the exact sequence in which
 * the user checked members (so members[0] is always the first checked member / Commander).
 */
export function toggleOrderedMember(
  members: readonly MemberKey[],
  target: MemberKey,
  checked: boolean
): MemberKey[] {
  const tid = keyOf(target);
  const filtered = members.filter((m) => keyOf(m) !== tid);
  if (!checked) return filtered;
  if (members.some((m) => keyOf(m) === tid)) return [...members];
  return [...members, { kind: target.kind, id: target.id }];
}

/**
 * Promotes an already-selected member to index 0 (Commander) while preserving
 * the relative order of all remaining members.
 */
export function promoteOrderedMember(
  members: readonly MemberKey[],
  target: MemberKey
): MemberKey[] {
  const tid = keyOf(target);
  const found = members.find((m) => keyOf(m) === tid);
  if (!found) return [{ kind: target.kind, id: target.id }, ...members];
  return [found, ...members.filter((m) => keyOf(m) !== tid)];
}

/**
 * Drops members whose backing account/agent no longer exists while preserving order.
 */
export function filterValidMembers(
  members: readonly MemberKey[],
  validMemberIds: ReadonlySet<string>
): MemberKey[] {
  const seen = new Set<string>();
  const out: MemberKey[] = [];
  for (const m of members) {
    const id = keyOf(m);
    if (!validMemberIds.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({ kind: m.kind, id: m.id });
  }
  return out;
}

/**
 * Merges a newly compressed attachment into the live attachment array ONLY when
 * the group's epoch has not been invalidated (e.g. by sending, deleting, or
 * starting a new topic) and the per-message limit has not been reached.
 */
export function mergeCompressedAttachment(params: {
  liveAttachments: readonly GroupChatAttachment[];
  startEpoch: number;
  currentEpoch: number;
  incoming: GroupChatAttachment;
  maxCount?: number;
}): { next: GroupChatAttachment[]; status: "added" | "stale" | "limit" } {
  const { liveAttachments, startEpoch, currentEpoch, incoming, maxCount = 4 } = params;
  if (currentEpoch !== startEpoch) {
    return { next: [...liveAttachments], status: "stale" };
  }
  if (liveAttachments.length >= maxCount) {
    return { next: [...liveAttachments], status: "limit" };
  }
  if (liveAttachments.some((a) => a.id === incoming.id)) {
    return { next: [...liveAttachments], status: "added" };
  }
  return { next: [...liveAttachments, incoming], status: "added" };
}

export interface ShareRenderSnapshot {
  renderSeq: number;
  scope: "latest_round" | "all";
  theme: "light" | "dark";
  redactEmails: boolean;
}

/**
 * Returns true only if the completed share-card render still matches the active
 * modal's latest sequence number and exact options (preventing stale unredacted
 * renders from overwriting a newly checked privacy toggle).
 */
export function isSharePreviewCommitValid(
  request: ShareRenderSnapshot,
  current: ShareRenderSnapshot
): boolean {
  return (
    request.renderSeq === current.renderSeq &&
    request.scope === current.scope &&
    request.theme === current.theme &&
    request.redactEmails === current.redactEmails
  );
}

export interface ShareCardFitResult {
  renderedCount: number;
  omittedOverflowCount: number;
  totalHeight: number;
  hasBottomNotice: boolean;
}

/**
 * Computes how many message cards fit inside maxHeight without silently clipping.
 * When overflow occurs, reserves space for an explicit bottom truncation notice
 * banner so the exported image transparently tells the reader how many messages
 * were omitted.
 */
export function computeShareCardFit(
  cardHeights: readonly number[],
  opts: {
    maxHeight: number;
    pad: number;
    headerH: number;
    footerH: number;
    gap: number;
    topNoticeH: number;
    bottomNoticeH: number;
  }
): ShareCardFitResult {
  const { maxHeight, pad, headerH, footerH, gap, topNoticeH, bottomNoticeH } = opts;
  const baseH = pad + headerH + topNoticeH + footerH + pad;
  const fullContentH = cardHeights.reduce((acc, h) => acc + h + gap, 0);

  if (baseH + fullContentH <= maxHeight) {
    return {
      renderedCount: cardHeights.length,
      omittedOverflowCount: 0,
      totalHeight: baseH + fullContentH,
      hasBottomNotice: false,
    };
  }

  // Reserve space for the bottom truncation notice so it never collides with cards or footer.
  const budgetForCards = Math.max(0, maxHeight - baseH - bottomNoticeH);
  let used = 0;
  let rendered = 0;
  for (const h of cardHeights) {
    if (used + h + gap > budgetForCards) break;
    used += h + gap;
    rendered += 1;
  }
  const omittedOverflowCount = Math.max(0, cardHeights.length - rendered);
  const totalHeight = Math.min(maxHeight, baseH + used + bottomNoticeH);
  return {
    renderedCount: rendered,
    omittedOverflowCount,
    totalHeight,
    hasBottomNotice: omittedOverflowCount > 0,
  };
}

export interface GroupTurn {
  userMessage: GroupChatMessage | null;
  replies: GroupChatMessage[];
}

/**
 * Groups flat chat messages into logical turns (each user prompt + its assistant replies)
 * so side-by-side Compare View can align parallel replies cleanly.
 */
export function groupMessagesIntoTurns(messages: readonly GroupChatMessage[]): GroupTurn[] {
  const turns: GroupTurn[] = [];
  let current: GroupTurn | null = null;
  for (const msg of messages) {
    if (msg.role === "user") {
      current = { userMessage: msg, replies: [] };
      turns.push(current);
    } else {
      if (!current) {
        current = { userMessage: null, replies: [] };
        turns.push(current);
      }
      current.replies.push(msg);
    }
  }
  return turns;
}

/**
 * Picks the healthiest alternative Muse account for one-click single-message rerouting,
 * skipping logged-out, depleted, current sender, and (when possible) video-cooled or busy accounts.
 */
export function pickRerouteMuseAccount(params: {
  accounts: readonly MuseAccountRecord[];
  currentAccountId: string | null;
  videoCooldownUntilMs?: Readonly<Record<string, number>>;
  busyAccountIds?: ReadonlySet<string>;
  preferredMemberIds?: ReadonlySet<string>;
  restrictedAccountIds?: ReadonlySet<string>;
  nowMs?: number;
}): MuseAccountRecord | null {
  const {
    accounts,
    currentAccountId,
    videoCooldownUntilMs = {},
    busyAccountIds = new Set<string>(),
    preferredMemberIds,
    restrictedAccountIds,
    nowMs = Date.now(),
  } = params;

  const candidates = accounts
    .filter(
      (a) =>
        a.id !== currentAccountId &&
        a.authState !== "logged_out" &&
        !restrictedAccountIds?.has(a.id)
    )
    .map((a) => {
      const q = evaluateAccountQuota(a);
      const cdUntil = Number(videoCooldownUntilMs[a.id] ?? 0);
      const inVideoCooldown = Number.isFinite(cdUntil) && cdUntil > nowMs;
      const isBusy = busyAccountIds.has(a.id);
      const inGroup = preferredMemberIds ? preferredMemberIds.has(a.id) : false;
      return { account: a, q, inVideoCooldown, isBusy, inGroup };
    })
    .filter((c) => !c.q.depleted);

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (a.inVideoCooldown !== b.inVideoCooldown) return a.inVideoCooldown ? 1 : -1;
    if (a.isBusy !== b.isBusy) return a.isBusy ? 1 : -1;
    if (a.q.tier !== b.q.tier) return a.q.tier - b.q.tier;
    if (a.q.effectiveUsedPercent !== b.q.effectiveUsedPercent) {
      return a.q.effectiveUsedPercent - b.q.effectiveUsedPercent;
    }
    if (a.inGroup !== b.inGroup) return a.inGroup ? -1 : 1;
    return a.account.createdAtMs - b.account.createdAtMs;
  });

  return candidates[0].account;
}

/**
 * Extracts clean prompt items from a group assistant reply so users can send
 * brainstormed storyboard prompts / script variants directly into the Batch Production Pipeline.
 */
export function extractPromptsFromGroupReply(content: string, maxItems = 200): string[] {
  const raw = String(content || "").replace(/\r\n/g, "\n").trim();
  if (!raw) return [];
  const cap = Math.max(1, Math.min(200, Math.floor(maxItems)));

  // 1. Check fenced code blocks labeled prompt/text (if >= 2 blocks)
  const fenceRe = /```(?:prompt|text|txt)?\s*\n([\s\S]*?)```/gi;
  const fenced: string[] = [];
  let fm: RegExpExecArray | null;
  while ((fm = fenceRe.exec(raw)) !== null) {
    const body = fm[1].trim();
    if (body.length >= 6) fenced.push(body);
  }
  if (fenced.length >= 2) {
    return fenced.slice(0, cap);
  }

  // 2. Parse numbered or bulleted list items (ignoring code fences; stopping at headings/HRs)
  const lines = raw.split("\n");
  const listMarkerRe = /^\s*(?:(?:\d{1,3}|[一二三四五六七八九十]+)[.)、:：]|[-*•])\s+(.*)$/;
  const headingOrHrRe = /^\s*(?:#{1,6}\s+\S|[-*_]{3,}\s*$)/;
  const items: string[] = [];
  let currentItem: string[] | null = null;
  let listCount = 0;
  let inFence = false;

  const flushCurrent = () => {
    if (!currentItem) return;
    const joined = currentItem.join("\n").trim();
    if (joined) items.push(joined);
    currentItem = null;
  };

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      if (inFence) flushCurrent();
      continue;
    }
    if (inFence) continue;
    if (headingOrHrRe.test(line)) {
      flushCurrent();
      continue;
    }
    const m = line.match(listMarkerRe);
    if (m) {
      flushCurrent();
      listCount += 1;
      const body = m[1].trim();
      const boldMatch = body.match(/^\*\*(.+?)\*\*\s*[:：]?\s*(.*)$/);
      let cleaned = body;
      if (boldMatch) {
        const title = boldMatch[1].replace(/[:：]\s*$/, "").trim();
        const rest = boldMatch[2].trim();
        cleaned = rest ? (title ? `${title}: ${rest}` : rest) : title;
      }
      currentItem = cleaned ? [cleaned] : [];
    } else if (currentItem) {
      if (!line.trim()) {
        flushCurrent();
      } else {
        currentItem.push(line.trim());
      }
    }
  }
  flushCurrent();

  if (listCount >= 2 && items.length >= 2) {
    return items.slice(0, cap);
  }

  // 3. Fallback: single prompt from the full reply
  return [raw];
}

/**
 * Case-insensitive filter over group messages matching content, senderName, or stageLabel.
 */
export function filterGroupMessagesByQuery(
  messages: readonly GroupChatMessage[],
  query: string
): GroupChatMessage[] {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return [...messages];
  return messages.filter((m) => {
    const hay = `${m.senderName || ""}\n${m.stageLabel || ""}\n${m.content || ""}\n${m.error || ""}`.toLowerCase();
    return hay.includes(q);
  });
}

/**
 * Exports a group chat conversation to clean, portable Markdown.
 */
export function exportGroupChatToMarkdown(
  group: GroupChatRecord,
  opts?: { redact?: boolean }
): string {
  const redact = opts?.redact === true;
  const clean = (s: string) => (redact ? redactSensitiveText(s) : s);
  const lines: string[] = [];
  lines.push(`# ${clean(group.name)}`);
  lines.push("");
  lines.push(`- **Workflow Mode**: \`${group.workflowMode}\``);
  lines.push(`- **Members**: ${group.members.length}`);
  lines.push(`- **Messages**: ${group.messages.length}`);
  lines.push("");

  if (group.sharedContext && group.sharedContext.trim()) {
    lines.push("## Shared Context");
    lines.push("");
    lines.push(clean(group.sharedContext.trim()));
    lines.push("");
  }

  lines.push("## Conversation");
  lines.push("");
  for (const m of group.messages) {
    const ts =
      typeof m.createdAtMs === "number" && Number.isFinite(m.createdAtMs)
        ? new Date(m.createdAtMs).toISOString().replace("T", " ").slice(0, 19)
        : "unknown time";
    const roleTag = m.role === "user" ? "User" : clean(m.senderName || "Assistant");
    const stage = m.stageLabel ? ` · ${m.stageLabel}` : "";
    const status = m.status && m.status !== "done" ? ` [${m.status}]` : "";
    lines.push(`### ${roleTag}${stage}${status} (${ts})`);
    lines.push("");
    if (m.quote?.snippet) {
      const qLines = clean(m.quote.snippet).replace(/\r\n/g, "\n").split("\n");
      lines.push(`> Replying to ${clean(m.quote.senderName)}: ${qLines[0]}`);
      for (let qi = 1; qi < qLines.length; qi++) {
        lines.push(`> ${qLines[qi]}`);
      }
      lines.push("");
    }
    if (m.content && m.content.trim()) {
      lines.push(clean(m.content.trim()));
      lines.push("");
    }
    if (m.error) {
      lines.push(`> Error: ${clean(m.error)}`);
      lines.push("");
    }
  }
  return lines.join("\n").trim() + "\n";
}

/**
 * Compacts prior group messages into a bounded summary block suitable for appending
 * to sharedContext before clearing the message feed (preventing context bloat).
 */
export function buildCompactHistorySummary(
  messages: readonly GroupChatMessage[],
  maxChars = 2400
): string {
  const turns = groupMessagesIntoTurns(messages);
  if (turns.length === 0) return "";

  const header = `【历史轮次压缩摘要 · 共 ${turns.length} 轮】`;
  const parts: string[] = [header];
  let budget = Math.max(400, maxChars) - header.length - 2;

  for (let i = 0; i < turns.length; i++) {
    const turn = turns[i];
    const turnLines: string[] = [];
    if (turn.userMessage?.content?.trim()) {
      const q = turn.userMessage.content.replace(/\s+/g, " ").trim().slice(0, 160);
      turnLines.push(`Q${i + 1}: ${q}`);
    }
    for (const r of turn.replies) {
      if (!r.content || !r.content.trim()) continue;
      const snippet = r.content.replace(/\s+/g, " ").trim().slice(0, 220);
      turnLines.push(`- ${r.senderName}: ${snippet}`);
    }
    if (turnLines.length === 0) continue;
    const block = turnLines.join("\n");
    if (block.length + 2 > budget) {
      if (budget > 80) {
        parts.push(block.slice(0, budget - 3) + "...");
      }
      break;
    }
    parts.push(block);
    budget -= block.length + 2;
  }

  return parts.length > 1 ? parts.join("\n\n") : "";
}
