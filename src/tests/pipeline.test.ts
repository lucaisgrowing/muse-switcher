import test from "node:test";
import assert from "node:assert/strict";
import {
  collectPipelineGalleryItems,
  computeNextAdaptiveCooldown,
  parseBatchPrompts,
  createPipelineTasks,
  isSafePipelineMediaUrl,
  isVideoCooldownActive,
  normalizeLatestAssistantMedia,
  normalizeSessionThreadUrl,
  pruneExpiredVideoCooldowns,
  formatVideoCooldownRemaining,
  detectQuotaLimitText,
  detectWeeklyVideoLimitText,
  filterAccountsForSidebar,
  selectNextPipelineAccount,
  selectTurnSliceFromMessages,
  shouldAcceptGallerySnapshot,
  computeStaggerDelayMs,
  DEFAULT_VIDEO_COOLDOWN_MS,
  MAX_PIPELINE_TASKS,
} from "../shared/pipeline.js";
import type { MuseAccountRecord } from "../shared/types.js";

function makeAcc(id: string, alias: string, usedPct: number | null, extra: Partial<MuseAccountRecord> = {}): MuseAccountRecord {
  return {
    id,
    alias,
    email: `${id}@example.com`,
    displayName: null,
    note: "",
    createdAtMs: 1000,
    autoAlias: false,
    proxyUrl: null,
    timezone: null,
    avatarUrl: null,
    quotaText: null,
    quotaPercent: usedPct,
    quotaDetail: usedPct === null ? null : {
      planLabel: "Weekly",
      planValue: `${usedPct}%`,
      planSubtext: null,
      planUsedPercent: usedPct,
      extraLabel: null,
      extraValue: null,
      extraSubtext: null,
      extraUsedPercent: null,
    },
    authState: "authenticated",
    cookieExpiresAtMs: null,
    cookieSessionOnly: false,
    lastSyncedAtMs: null,
    ...extra,
  };
}

test("parseBatchPrompts supports lines, paragraphs, repeat modes, and boundary limits", () => {
  assert.deepEqual(parseBatchPrompts("Prompt A\n\nPrompt B\nPrompt C", "lines"), ["Prompt A", "Prompt B", "Prompt C"]);
  assert.deepEqual(parseBatchPrompts("Line 1\nLine 2\n\nPara 2", "paragraphs"), ["Line 1\nLine 2", "Para 2"]);
  assert.deepEqual(parseBatchPrompts("Make a 30s video", "repeat", 3), [
    "Make a 30s video",
    "Make a 30s video",
    "Make a 30s video",
  ]);
  assert.equal(parseBatchPrompts("x", "repeat", 0).length, 1);
  assert.equal(parseBatchPrompts("x", "repeat", -5).length, 1);
  assert.equal(parseBatchPrompts("x", "repeat", Number.NaN).length, 1);
  assert.equal(parseBatchPrompts("x", "repeat", 999).length, MAX_PIPELINE_TASKS);
  assert.deepEqual(parseBatchPrompts("   ", "lines"), []);
});

test("video cooldown lifecycle, pruning (including NaN/array guard), and formatting", () => {
  const now = 1_700_000_000_000;
  const map = {
    a1: { untilMs: now + DEFAULT_VIDEO_COOLDOWN_MS, reason: "manual", markedAtMs: now },
    a2: { untilMs: now - 1000, reason: "expired", markedAtMs: now - 5000 },
    a3: { untilMs: Number.NaN, reason: "corrupt", markedAtMs: now },
  };
  assert.equal(isVideoCooldownActive("a1", map, now), true);
  assert.equal(isVideoCooldownActive("a2", map, now), false);
  assert.equal(isVideoCooldownActive("a3", map, now), false);
  const pruned = pruneExpiredVideoCooldowns(map, now);
  assert.deepEqual(Object.keys(pruned), ["a1"]);
  assert.equal(formatVideoCooldownRemaining(now + 3 * 24 * 3600 * 1000 + 2 * 3600 * 1000, "zh-CN", now), "3天2h");
  assert.equal(formatVideoCooldownRemaining(now + 5 * 3600 * 1000, "en-US", now), "5h");
  assert.equal(formatVideoCooldownRemaining(now - 1000, "ru-RU", now), "Готово");
  assert.equal(formatVideoCooldownRemaining(now + 3 * 24 * 3600 * 1000 + 2 * 3600 * 1000, "ru-RU", now), "3д 2ч");
  assert.equal(formatVideoCooldownRemaining(now + 5 * 3600 * 1000, "ru-RU", now), "5ч");
  assert.equal(formatVideoCooldownRemaining(now - 1000, "vi-VN", now), "Sẵn sàng");
  assert.equal(formatVideoCooldownRemaining(now + 3 * 24 * 3600 * 1000 + 2 * 3600 * 1000, "vi-VN", now), "3ng 2g");
  assert.equal(formatVideoCooldownRemaining(now + 5 * 3600 * 1000, "vi-VN", now), "5g");
  assert.equal(formatVideoCooldownRemaining(now - 1000, "id-ID", now), "Siap");
  assert.equal(formatVideoCooldownRemaining(now + 3 * 24 * 3600 * 1000 + 2 * 3600 * 1000, "id-ID", now), "3h 2j");
  assert.equal(formatVideoCooldownRemaining(now + 5 * 3600 * 1000, "id-ID", now), "5j");
});

test("selectNextPipelineAccount skips busy, tried, logged-out, depleted, cooldown, and respects empty Set vs null", () => {
  const now = 1_700_000_000_000;
  const accounts = [
    makeAcc("a1", "Acc 1", 99), // depleted (1% left)
    makeAcc("a2", "Acc 2", 20), // video cooldown
    makeAcc("a3", "Acc 3", 50), // busy
    makeAcc("a4", "Acc 4", 40), // eligible (60% left)
    makeAcc("a5", "Acc 5", 10), // eligible (90% left)
    makeAcc("a6", "Acc 6", 5, { authState: "logged_out" }), // logged out
  ];
  const cooldowns = { a2: { untilMs: now + 3600_000, reason: "video", markedAtMs: now } };

  // null = all accounts allowed
  const best = selectNextPipelineAccount({
    accounts,
    selectedAccountIds: null,
    busyAccountIds: new Set(["a3"]),
    triedAccountIds: [],
    videoCooldowns: cooldowns,
    skipVideoCooldown: true,
    strategy: "best_quota",
    roundRobinCursor: 0,
    nowMs: now,
  });
  assert.equal(best.account?.id, "a5");

  // Empty Set = 0 accounts selected (must return null, NOT all accounts!)
  const noneSelected = selectNextPipelineAccount({
    accounts,
    selectedAccountIds: new Set(),
    busyAccountIds: new Set(),
    triedAccountIds: [],
    videoCooldowns: {},
    skipVideoCooldown: true,
    strategy: "best_quota",
    roundRobinCursor: 0,
    nowMs: now,
  });
  assert.equal(noneSelected.account, null);

  // If a5 already tried, falls back to a4
  const next = selectNextPipelineAccount({
    accounts,
    selectedAccountIds: null,
    busyAccountIds: new Set(["a3"]),
    triedAccountIds: ["a5"],
    videoCooldowns: cooldowns,
    skipVideoCooldown: true,
    strategy: "best_quota",
    roundRobinCursor: best.nextCursor,
    nowMs: now,
  });
  assert.equal(next.account?.id, "a4");
});

test("selectNextPipelineAccount round_robin stays fair without starving accounts when busy set changes", () => {
  const accounts = [makeAcc("A", "A", 10), makeAcc("B", "B", 10), makeAcc("C", "C", 10)];
  // Tick 1: none busy -> picks A, cursor -> 1
  const r1 = selectNextPipelineAccount({
    accounts,
    selectedAccountIds: null,
    busyAccountIds: new Set(),
    triedAccountIds: [],
    videoCooldowns: {},
    skipVideoCooldown: true,
    strategy: "round_robin",
    roundRobinCursor: 0,
  });
  assert.equal(r1.account?.id, "A");
  assert.equal(r1.nextCursor, 1);

  // Tick 2: A busy -> picks B (not C!), cursor -> 2
  const r2 = selectNextPipelineAccount({
    accounts,
    selectedAccountIds: null,
    busyAccountIds: new Set(["A"]),
    triedAccountIds: [],
    videoCooldowns: {},
    skipVideoCooldown: true,
    strategy: "round_robin",
    roundRobinCursor: r1.nextCursor,
  });
  assert.equal(r2.account?.id, "B");
  assert.equal(r2.nextCursor, 2);

  // Tick 3: A & B busy -> picks C, cursor -> 0
  const r3 = selectNextPipelineAccount({
    accounts,
    selectedAccountIds: null,
    busyAccountIds: new Set(["A", "B"]),
    triedAccountIds: [],
    videoCooldowns: {},
    skipVideoCooldown: true,
    strategy: "round_robin",
    roundRobinCursor: r2.nextCursor,
  });
  assert.equal(r3.account?.id, "C");
  assert.equal(r3.nextCursor, 0);
});

test("filterAccountsForSidebar handles trimmed tags, aligned quota threshold, and cooldowns", () => {
  const now = 1_700_000_000_000;
  const accounts = [
    makeAcc("a1", "视频主力1", 20, { tags: [" 视频号 "] }),
    makeAcc("a2", "视频主力2", 30, { tags: ["视频号"] }),
    makeAcc("a3", "写稿号", 99, { tags: ["文案"] }), // 1% left -> excluded from available
  ];
  const cooldowns = { a2: { untilMs: now + 86400_000, reason: "video", markedAtMs: now } };

  assert.equal(filterAccountsForSidebar(accounts, "视频", "all", cooldowns, now).length, 2);
  assert.equal(filterAccountsForSidebar(accounts, "", "available", cooldowns, now).map((a) => a.id).join(","), "a1");
  assert.equal(filterAccountsForSidebar(accounts, "", "video_cooldown", cooldowns, now).map((a) => a.id).join(","), "a2");
  assert.equal(filterAccountsForSidebar(accounts, "", "tag:视频号", cooldowns, now).length, 2);
});

test("detectQuotaLimitText, computeStaggerDelayMs, and createPipelineTasks unique IDs/indices", () => {
  assert.equal(detectQuotaLimitText("You have reached your weekly video generation limit"), true);
  assert.equal(detectQuotaLimitText("本周视频额度已用完，请7天后重试"), true);
  assert.equal(detectQuotaLimitText("视频已生成完毕，点击下载"), false);
  assert.equal(computeStaggerDelayMs(3, 8, () => 0), 3000);
  assert.equal(computeStaggerDelayMs(3, 8, () => 1), 8000);
  const t1 = createPipelineTasks(["A", "B"], 1);
  const t2 = createPipelineTasks(["C"], 3);
  assert.equal(t1[0].index, 1);
  assert.equal(t2[0].index, 3);
  assert.notEqual(t1[0].id, t2[0].id);
});

test("normalizeLatestAssistantMedia & collectPipelineGalleryItems filter unsafe URLs and deduplicate", () => {
  assert.equal(isSafePipelineMediaUrl("https://cdn.muse.ai/out.mp4"), true);
  assert.equal(isSafePipelineMediaUrl("data:image/jpeg;base64,AAAA"), true);
  assert.equal(isSafePipelineMediaUrl("javascript:alert(1)"), false);
  assert.equal(isSafePipelineMediaUrl("file:///etc/passwd"), false);

  const norm = normalizeLatestAssistantMedia({
    text: "  视频已生成完毕  ",
    videos: [
      { url: "https://cdn.muse.ai/v1.mp4", poster: "data:image/jpeg;base64,P1", isBlob: false },
      { url: "https://cdn.muse.ai/v1.mp4", poster: "data:image/jpeg;base64,P1", isBlob: false },
      { url: "javascript:evil()", poster: "", isBlob: false },
    ],
    images: [
      "data:image/png;base64,IMG1",
      "javascript:alert(1)",
      "data:image/png;base64,IMG1",
    ],
  });
  assert.equal(norm.replySnippet, "视频已生成完毕");
  assert.equal(norm.media.length, 2);
  assert.equal(norm.media[0].kind, "video");
  assert.equal(norm.media[1].kind, "image");

  const tasks = createPipelineTasks(["赛博朋克夜景"], 1);
  tasks[0].accountId = "acc-1";
  tasks[0].accountAlias = "主力号";
  tasks[0].status = "done";
  tasks[0].media = norm.media;

  const gallery = collectPipelineGalleryItems(tasks);
  assert.equal(gallery.length, 2);
  assert.equal(gallery[0].accountAlias, "主力号");
  assert.equal(gallery[0].taskIndex, 1);
});

test("computeNextAdaptiveCooldown escalates 1h -> 6h -> 24h and resets after 24h", () => {
  const t0 = 1_700_000_000_000;
  const s1 = computeNextAdaptiveCooldown(undefined, "auto_quota_limit", t0);
  assert.equal(s1.strikes, 1);
  assert.equal(s1.untilMs - t0, 1 * 3600_000);
  // After 1h cooldown expires, account is eligible again, but prune keeps adaptive strike memory for 24h
  const afterExpiry = t0 + 2 * 3600_000;
  assert.equal(isVideoCooldownActive("a1", { a1: s1 }, afterExpiry), false);
  const pruned = pruneExpiredVideoCooldowns({ a1: s1 }, afterExpiry);
  assert.ok(pruned.a1);
  const s2 = computeNextAdaptiveCooldown(pruned.a1, "auto_quota_limit", afterExpiry);
  assert.equal(s2.strikes, 2);
  assert.equal(s2.untilMs - afterExpiry, 6 * 3600_000);
  const s3 = computeNextAdaptiveCooldown(s2, "auto_quota_limit", afterExpiry + 7 * 3600_000);
  assert.equal(s3.strikes, 3);
  assert.equal(s3.untilMs - (afterExpiry + 7 * 3600_000), 24 * 3600_000);
  const reset = computeNextAdaptiveCooldown(s3, "auto_quota_limit", afterExpiry + 40 * 3600_000);
  assert.equal(reset.strikes, 1);
  assert.equal(detectQuotaLimitText("额度恢复后自动生成"), true);
  assert.equal(detectWeeklyVideoLimitText("You have reached your weekly video generation limit"), true);
  assert.equal(detectWeeklyVideoLimitText("每週影片生成上限已達，請 7 天後重試"), true);
  assert.equal(detectWeeklyVideoLimitText("주간 동영상 생성 한도에 도달했습니다"), true);
  assert.equal(detectWeeklyVideoLimitText("本周额度已用完"), true);
  assert.equal(detectQuotaLimitText("过去 7 天视频生成已达上限"), true);
  assert.equal(detectWeeklyVideoLimitText("rate limit exceeded, try again in 5 minutes"), false);
  const weekly = computeNextAdaptiveCooldown(undefined, "auto_quota_limit", t0, "本周视频生成额度已达上限");
  assert.equal(weekly.reason, "weekly_video_limit");
  assert.equal(weekly.untilMs - t0, DEFAULT_VIDEO_COOLDOWN_MS);
});

test("shouldAcceptGallerySnapshot isolates threads on the same account and preserves existing media", () => {
  assert.equal(
    normalizeSessionThreadUrl("https://muse.ai/thread/abc/#bottom"),
    normalizeSessionThreadUrl("https://muse.ai/thread/abc")
  );
  const taskA = {
    sourceUrl: "https://muse.ai/thread/batch-a",
    media: [{ kind: "image" as const, url: "https://cdn.muse.ai/a.png" }],
  };
  assert.equal(
    shouldAcceptGallerySnapshot({
      task: taskA,
      pageUrl: "https://muse.ai/thread/batch-b",
      mediaCount: 2,
      hasSnippet: true,
    }),
    false
  );
  assert.equal(
    shouldAcceptGallerySnapshot({
      task: taskA,
      pageUrl: "https://muse.ai/thread/batch-a/",
      mediaCount: 0,
      hasSnippet: true,
    }),
    false
  );
  // Same thread with updated media -> accept
  assert.equal(
    shouldAcceptGallerySnapshot({
      task: taskA,
      pageUrl: "https://muse.ai/thread/batch-a",
      matchedTurn: true,
      mediaCount: 2,
      hasSnippet: true,
    }),
    true
  );
  // Same thread, but matchedTurn === false (subsequent batch in same thread) -> reject
  assert.equal(
    shouldAcceptGallerySnapshot({
      task: taskA,
      pageUrl: "https://muse.ai/thread/batch-a",
      matchedTurn: false,
      mediaCount: 2,
      hasSnippet: true,
    }),
    false
  );
  // Concrete sourceUrl but missing pageUrl -> reject
  assert.equal(
    shouldAcceptGallerySnapshot({
      task: taskA,
      pageUrl: "",
      matchedTurn: true,
      mediaCount: 2,
      hasSnippet: true,
    }),
    false
  );
  // Unresolved generic /thread/new task must NOT bind to an arbitrary concrete thread
  assert.equal(
    shouldAcceptGallerySnapshot({
      task: { sourceUrl: "https://muse.ai/thread/new", media: [] },
      pageUrl: "https://muse.ai/thread/other-same-prompt",
      matchedTurn: true,
      mediaCount: 1,
      hasSnippet: true,
    }),
    false
  );

  // Duplicate identical prompts in the same thread must be isolated by userTurnIndex
  const msgs = [
    { role: "user", content: "生成一只橘猫视频" },
    { role: "assistant", content: "batch-1-output" },
    { role: "user", content: "生成一只橘猫视频" },
    { role: "assistant", content: "batch-2-output" },
  ];
  const turn0 = selectTurnSliceFromMessages(msgs, { matchPrompt: "生成一只橘猫视频", userTurnIndex: 0 });
  const turn1 = selectTurnSliceFromMessages(msgs, { matchPrompt: "生成一只橘猫视频", userTurnIndex: 1 });
  assert.equal(turn0.matched, true);
  assert.equal(turn0.items[0].content, "batch-1-output");
  assert.equal(turn1.matched, true);
  assert.equal(turn1.items[0].content, "batch-2-output");

  // Rolled 80-message window: userOrdinal starts at 40 (earlier turns dropped by slice(-80))
  const rolledWindow = [
    { role: "user", content: "生成一只橘猫视频", userOrdinal: 40 },
    { role: "assistant", content: "rolled-turn-40-output" },
    { role: "user", content: "生成一只橘猫视频", userOrdinal: 41 },
    { role: "assistant", content: "rolled-turn-41-output" },
  ];
  const rolled40 = selectTurnSliceFromMessages(rolledWindow, { matchPrompt: "生成一只橘猫视频", userTurnIndex: 40 });
  assert.equal(rolled40.matched, true);
  assert.equal(rolled40.items[0].content, "rolled-turn-40-output");
  const rolledDropped = selectTurnSliceFromMessages(rolledWindow, { matchPrompt: "生成一只橘猫视频", userTurnIndex: 10 });
  assert.equal(rolledDropped.matched, false);
});
