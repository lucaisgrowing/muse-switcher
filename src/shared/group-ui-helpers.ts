import type { GroupChatAttachment, MemberKey } from "./types";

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
