import { AUTO_ROUTE_COOLDOWN_MS, evaluateAccountQuota } from "./quota";
import type {
  ExternalAgentRecord,
  GroupChatRecord,
  GroupSharedSkill,
  MemberKey,
  MemberKind,
  MuseAccountRecord,
} from "./types";

export function memberKeyId(key: MemberKey): string {
  return `${key.kind}:${key.id}`;
}

export function memberKeysEqual(a: MemberKey, b: MemberKey): boolean {
  return a.kind === b.kind && a.id === b.id;
}

export interface EligibleMember {
  key: MemberKey;
  alias: string;
}

function startsWithIgnoreCase(haystack: string, needle: string): number | null {
  if (!needle) return null;
  if (haystack.slice(0, needle.length).toLowerCase() === needle.toLowerCase()) {
    return needle.length;
  }
  return null;
}

function isAsciiAlnum(ch: string | undefined): boolean {
  return Boolean(ch && /^[a-z0-9]$/i.test(ch));
}

/**
 * Parses @all / @全体 / @member mentions from message text.
 */
export function parseAtMentions(
  content: string,
  eligibleMembers: EligibleMember[]
): { mentionAll: boolean; mentionedKeys: MemberKey[]; mentionedChannels: MemberKind[] } {
  const sorted = [...eligibleMembers].sort((a, b) => b.alias.length - a.alias.length);
  const mentionedKeys: MemberKey[] = [];
  const mentionedChannels: MemberKind[] = [];
  let mentionAll = false;

  const channelAliases: Array<[string, MemberKind]> = [
    ["muse", "muse"],
    ["api", "api"],
    ["cli", "cli"],
  ];

  let idx = 0;
  while (idx < content.length) {
    const ch = content[idx];
    if (ch !== "@" && ch !== "＠") {
      idx += 1;
      continue;
    }
    const prev = idx > 0 ? content[idx - 1] : undefined;
    if (isAsciiAlnum(prev)) {
      idx += 1;
      continue;
    }
    const after = content.slice(idx + 1);
    if (
      after.startsWith("全体成员") ||
      after.startsWith("全体") ||
      after.startsWith("所有人") ||
      (startsWithIgnoreCase(after, "all") !== null && !isAsciiAlnum(after[3]))
    ) {
      mentionAll = true;
      idx += 1;
      continue;
    }

    let matchedMember = false;
    for (const item of sorted) {
      const mLen = startsWithIgnoreCase(after, item.alias);
      if (mLen !== null) {
        const lastChar = item.alias[item.alias.length - 1];
        const nextChar = after[mLen];
        if (isAsciiAlnum(lastChar) && isAsciiAlnum(nextChar)) continue;
        if (!mentionedKeys.some((k) => memberKeysEqual(k, item.key))) {
          mentionedKeys.push(item.key);
        }
        idx += 1 + mLen;
        matchedMember = true;
        break;
      }
    }
    if (matchedMember) continue;

    let matchedChannel = false;
    for (const [label, kind] of channelAliases) {
      const mLen = startsWithIgnoreCase(after, label);
      if (mLen !== null && !isAsciiAlnum(after[mLen])) {
        if (!mentionedChannels.includes(kind)) {
          mentionedChannels.push(kind);
        }
        idx += 1 + mLen;
        matchedChannel = true;
        break;
      }
    }
    if (!matchedChannel) idx += 1;
  }

  return { mentionAll, mentionedKeys, mentionedChannels };
}

export function stripRoutingMentions(
  content: string,
  eligibleMembers: EligibleMember[]
): string {
  const aliases = [...eligibleMembers.map((m) => m.alias), "全体成员", "全体", "所有人", "all", "muse", "api", "cli"].sort(
    (a, b) => b.length - a.length
  );

  let out = "";
  let i = 0;
  while (i < content.length) {
    const ch = content[i];
    if ((ch === "@" || ch === "＠") && !(i > 0 && isAsciiAlnum(content[i - 1]))) {
      const after = content.slice(i + 1);
      let matchLen: number | null = null;
      for (const alias of aliases) {
        const len = startsWithIgnoreCase(after, alias);
        if (len !== null) {
          const lastChar = alias[alias.length - 1];
          const nextChar = after[len];
          if (isAsciiAlnum(lastChar) && isAsciiAlnum(nextChar)) continue;
          matchLen = len;
          break;
        }
      }
      if (matchLen !== null) {
        i += 1 + matchLen;
        while (i < content.length && /[ \t、]/.test(content[i])) i += 1;
        continue;
      }
    }
    out += ch;
    i += 1;
  }

  const cleaned = out.replace(/^[\s，,、：:]+/, "").trim();
  return cleaned || content.trim();
}

export interface AutoRouteContext {
  accounts: MuseAccountRecord[];
  externalAgents: ExternalAgentRecord[];
  group: GroupChatRecord;
  busyMemberIds: Set<string>;
  cooldownUntilMs: Map<string, number>;
  videoCooldownUntilMs?: Record<string, number>;
  lastAssignedMs: Map<string, number>;
  stickyChannelAccount: Map<string, MemberKey>;
  nowMs?: number;
}

/**
 * Selects the best available account for a channel (e.g. "muse") by remaining quota,
 * skipping depleted/needs_auth/cooling-down/busy accounts when healthier options exist.
 */
export function selectAutoChannelAccount(
  ctx: AutoRouteContext,
  channel: MemberKind,
  eligibleMembers: EligibleMember[],
  excluded: MemberKey[]
): EligibleMember {
  const now = ctx.nowMs ?? Date.now();
  const channelLabel = channel === "muse" ? "Muse" : channel === "api" ? "OpenAI API" : "本地 CLI";
  const candidatesRaw = eligibleMembers.filter(
    (m) => m.key.kind === channel && !excluded.some((ex) => memberKeysEqual(ex, m.key))
  );

  if (candidatesRaw.length === 0) {
    throw new Error(`渠道「${channelLabel}」下暂无可用成员`);
  }

  const usable: Array<{
    member: EligibleMember;
    inCooldown: boolean;
    isBusy: boolean;
    tier: number;
    effectiveUsedPercent: number;
    stickyOk: boolean;
    lastAssigned: number;
  }> = [];

  for (const m of candidatesRaw) {
    const latestMsg = [...ctx.group.messages]
      .reverse()
      .find((msg) => msg.role === "assistant" && msg.sender && memberKeysEqual(msg.sender, m.key));
    if (latestMsg?.status === "needs_auth") continue;

    let evalQuota = { depleted: false, stickyOk: true, tier: 3, effectiveUsedPercent: 50 };
    if (m.key.kind === "muse") {
      const acc = ctx.accounts.find((a) => a.id === m.key.id);
      if (!acc || acc.authState === "logged_out") continue;
      evalQuota = evaluateAccountQuota(acc);
    }
    if (evalQuota.depleted) continue;

    const keyStr = memberKeyId(m.key);
    const isBusy =
      ctx.busyMemberIds.has(keyStr) ||
      ctx.group.messages.some(
        (msg) =>
          msg.sender &&
          memberKeysEqual(msg.sender, m.key) &&
          (msg.status === "queued" || msg.status === "sending" || msg.status === "streaming")
      );
    const videoCdUntil = m.key.kind === "muse" ? Number(ctx.videoCooldownUntilMs?.[m.key.id] ?? 0) : 0;
    const inCooldown = (ctx.cooldownUntilMs.get(keyStr) ?? 0) > now || (Number.isFinite(videoCdUntil) && videoCdUntil > now);
    const lastAssigned = ctx.lastAssignedMs.get(keyStr) ?? 0;

    usable.push({
      member: m,
      inCooldown,
      isBusy,
      tier: evalQuota.tier,
      effectiveUsedPercent: evalQuota.effectiveUsedPercent,
      stickyOk: evalQuota.stickyOk,
      lastAssigned,
    });
  }

  if (usable.length === 0) {
    throw new Error(`渠道「${channelLabel}」下所有账号额度已耗尽或待授权`);
  }

  const stickyKey = ctx.stickyChannelAccount.get(`${ctx.group.id}:${channel}`);
  if (stickyKey) {
    const sticky = usable.find((c) => memberKeysEqual(c.member.key, stickyKey));
    if (sticky && !sticky.isBusy && !sticky.inCooldown && sticky.stickyOk) {
      return sticky.member;
    }
  }

  usable.sort((a, b) => {
    if (a.inCooldown !== b.inCooldown) return a.inCooldown ? 1 : -1;
    if (a.isBusy !== b.isBusy) return a.isBusy ? 1 : -1;
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.effectiveUsedPercent !== b.effectiveUsedPercent) {
      return a.effectiveUsedPercent - b.effectiveUsedPercent;
    }
    return a.lastAssigned - b.lastAssigned;
  });

  return usable[0].member;
}

export function buildGroupMemberPrompt(params: {
  group: GroupChatRecord;
  memberKey: MemberKey;
  memberAlias: string;
  eligibleMembers: EligibleMember[];
  rawUserContent: string;
  stageInstruction?: string | null;
  includeKnowledge: boolean;
  hopDepth?: number;
  extraSkills?: GroupSharedSkill[];
}): { systemPrompt: string; userPrompt: string; combinedWebPrompt: string } {
  const {
    group,
    memberKey,
    memberAlias,
    eligibleMembers,
    rawUserContent,
    stageInstruction,
    includeKnowledge,
    hopDepth = 0,
    extraSkills = [],
  } = params;

  const cleanQuestion = stripRoutingMentions(rawUserContent, eligibleMembers);
  const myRole = group.memberRoles.find((r) => memberKeysEqual(r.member, memberKey))?.role.trim() || "";
  const allSkills = [...group.sharedSkills, ...extraSkills].filter((s) => s.enabled && s.content.trim());

  const sysSections: string[] = [];
  if (includeKnowledge) {
    if (myRole) {
      sysSections.push(`你的群聊角色：${myRole}（请侧重从该视角回答）。`);
    }
    if (group.sharedContext.trim()) {
      sysSections.push(`[共享上下文]\n${group.sharedContext.trim().slice(0, 3200)}`);
    }
    if (allSkills.length > 0) {
      const lines = allSkills.map((sk) => `- 《${sk.name.trim()}》：${sk.content.trim()}`);
      sysSections.push(`[已启用技能]\n${lines.join("\n").slice(0, 4200)}`);
    }
  }

  if (group.workflowMode === "a2a_relay") {
    const peers = eligibleMembers
      .filter((m) => !memberKeysEqual(m.key, memberKey))
      .map((m) => `@${m.alias}`);
    if (peers.length > 0 && hopDepth < group.maxRelayHops) {
      sysSections.push(
        `[A2A 接力规则] 你是「${memberAlias}」。若需要其他成员继续补充或验证，可在回复末尾用 ${peers.join(" / ")} 点名接力（剩余可接力 ${group.maxRelayHops - hopDepth} 跳）；若结论已完整则无需点名。`
      );
    }
  }

  const stageClean = (stageInstruction || "").trim();
  if (stageClean) {
    sysSections.push(`[阶段要求]\n${stageClean}`);
  }

  const systemPrompt = sysSections.join("\n\n");
  const userPrompt = cleanQuestion;

  if (!systemPrompt) {
    return { systemPrompt: "", userPrompt, combinedWebPrompt: userPrompt };
  }

  const combinedWebPrompt = [
    systemPrompt,
    `[当前问题]\n${userPrompt}`,
    "（请直接回答「当前问题」，不要复述上方方括号标题）",
  ].join("\n\n");

  return { systemPrompt, userPrompt, combinedWebPrompt };
}

export function buildReviewStageInstruction(
  stage: "draft" | "critique" | "synthesis",
  draftText: string,
  draftAuthor: string,
  critiques: Array<{ author: string; content: string }> = []
): string {
  if (stage === "draft") {
    return "你负责「方案初稿」阶段：请先给出一份结构清晰、可落地的首版方案或核心解答，供后续成员交叉评审。";
  }
  if (stage === "critique") {
    return [
      `你负责「交叉评审」阶段。以下是「${draftAuthor}」提交的方案初稿：`,
      "---",
      draftText.slice(0, 3500),
      "---",
      "请重点指出该初稿的遗漏、边界风险、假设漏洞或可优化点，并提出具体改进建议。",
    ].join("\n");
  }
  const critiqueSummary = critiques
    .map((c) => `【${c.author} 评审意见】\n${c.content.slice(0, 1800)}`)
    .join("\n\n");
  return [
    `你负责「综合定稿」阶段。以下是「${draftAuthor}」的方案初稿与评审意见：`,
    "--- 初稿 ---",
    draftText.slice(0, 2500),
    "--- 评审意见 ---",
    critiqueSummary.slice(0, 4000),
    "---",
    "请吸收合理建议、修正已发现问题，输出最终定稿结论。",
  ].join("\n");
}

export function buildCommanderStageInstruction(
  stage: "dispatch" | "execute" | "synthesize",
  commanderAlias: string,
  peers: Array<{ alias: string; role: string }>,
  planText = "",
  workerAlias = "",
  workerRole = "",
  workerResults: Array<{ author: string; content: string }> = []
): string {
  if (stage === "dispatch") {
    const roster = peers
      .map((p, idx) => `${idx + 1}. @${p.alias}${p.role ? `（角色：${p.role}）` : ""}`)
      .join("\n");
    return [
      `你担任本轮「总指挥官（${commanderAlias}）」，负责拆解任务并派活给以下专家成员：`,
      roster,
      "请输出清晰的任务拆解与分工方案，明确每位成员 @成员名 的子任务目标、关注边界与交付要求，篇幅精炼可执行。",
    ].join("\n");
  }
  if (stage === "execute") {
    return [
      `你正在执行总指挥官「${commanderAlias}」分配的专家子任务（你是「${workerAlias}」${workerRole ? `，角色：${workerRole}` : ""}）。`,
      "--- 指挥官分工方案 ---",
      planText.slice(0, 3200),
      "---",
      "请聚焦分配给你的子任务与专业视角，给出扎实、可验证的具体成果或分析，无需重复他人的部分。",
    ].join("\n");
  }
  const resultsText = workerResults
    .map((r) => `【${r.author} 交付成果】\n${r.content.slice(0, 2000)}`)
    .join("\n\n");
  return [
    `你是总指挥官「${commanderAlias}」，现进入「汇总拍板」阶段。`,
    "--- 你之前的分工方案 ---",
    planText.slice(0, 1600),
    "--- 各专家交付成果 ---",
    resultsText.slice(0, 4800),
    "---",
    "请整合所有专家交付内容，裁决分歧、补齐衔接，输出最终可执行的综合结论与行动清单。",
  ].join("\n");
}

export function buildDiscussionRoundInstruction(
  roundIndex: number,
  totalRounds: number,
  memberAlias: string,
  prevRoundReplies: Array<{ author: string; content: string }>
): string {
  const prevSummary = prevRoundReplies
    .map((r) => `【${r.author}】\n${r.content.slice(0, 1500)}`)
    .join("\n\n");
  const isFinal = roundIndex >= totalRounds;
  return [
    `当前进入多轮托管讨论第 ${roundIndex}/${totalRounds} 轮（你是「${memberAlias}」）。以下是上一轮各成员的观点：`,
    "---",
    prevSummary.slice(0, 4200),
    "---",
    isFinal
      ? "这是最后一轮：请直接针对分歧点收敛共识，给出你修正后的最终核心立场与落地建议（不要重复客套）。"
      : "请直接回应其他成员的观点：指出你认同/质疑的地方、补充关键遗漏，推动讨论向可执行结论收敛。",
  ].join("\n");
}

export function summarizeLatestRoundForContext(group: GroupChatRecord): string | null {
  let lastUserIdx = -1;
  for (let i = group.messages.length - 1; i >= 0; i -= 1) {
    if (group.messages[i].role === "user") {
      lastUserIdx = i;
      break;
    }
  }
  if (lastUserIdx < 0) return null;
  const userMsg = group.messages[lastUserIdx];
  const replies = group.messages
    .slice(lastUserIdx + 1)
    .filter((m) => m.role === "assistant" && m.status === "done" && m.content.trim());
  if (replies.length === 0) return null;

  const topic = userMsg.content.replace(/\s+/g, " ").trim().slice(0, 42);
  const lines = [`[本轮结论汇总 · ${topic}]`];
  for (const rep of replies) {
    const snippet = rep.content.replace(/\s+/g, " ").trim().slice(0, 320);
    const stageTag = rep.stageLabel ? `（${rep.stageLabel}）` : "";
    lines.push(`- ${rep.senderName}${stageTag}: ${snippet}`);
  }
  return lines.join("\n");
}

export { AUTO_ROUTE_COOLDOWN_MS };
