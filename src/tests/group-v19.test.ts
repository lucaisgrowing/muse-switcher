import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCommanderStageInstruction,
  buildDiscussionRoundInstruction,
} from "../shared/group-engine";
import {
  GROUP_SCENARIO_TEMPLATES,
  applyGroupTemplateToMembers,
  redactSensitiveText,
} from "../shared/group-templates";
import { renderGroupRichMarkdown } from "../renderer/group-markdown";
import {
  MAX_SHARE_CANVAS_HEIGHT,
  MAX_SHARE_MESSAGES_ALL,
  selectShareMessages,
  selectShareMessagesWithMeta,
} from "../renderer/group-share-card";
import { renderMermaidToSvg } from "../renderer/mermaid-lite";
import {
  computeShareCardFit,
  filterValidMembers,
  isSharePreviewCommitValid,
  mergeCompressedAttachment,
  promoteOrderedMember,
  toggleOrderedMember,
} from "../shared/group-ui-helpers";
import type { GroupChatAttachment, GroupChatRecord } from "../shared/types";

test("Commander workflow builds dispatch, execute, and synthesize instructions", () => {
  const peers = [
    { alias: "Claude", role: "安全审计" },
    { alias: "GPT", role: "性能优化" },
  ];
  const dispatch = buildCommanderStageInstruction("dispatch", "MuseLead", peers);
  assert.match(dispatch, /总指挥官（MuseLead）/);
  assert.match(dispatch, /@Claude（角色：安全审计）/);
  assert.match(dispatch, /@GPT（角色：性能优化）/);

  const execute = buildCommanderStageInstruction(
    "execute",
    "MuseLead",
    peers,
    "1. @Claude 查 XSS\n2. @GPT 查复杂度",
    "Claude",
    "安全审计"
  );
  assert.match(execute, /1\. @Claude 查 XSS/);
  assert.match(execute, /角色：安全审计/);

  const synth = buildCommanderStageInstruction(
    "synthesize",
    "MuseLead",
    peers,
    "分工方案",
    "",
    "",
    [
      { author: "Claude", content: "无高危 XSS" },
      { author: "GPT", content: "缓存命中率提升 40%" },
    ]
  );
  assert.match(synth, /汇总拍板/);
  assert.match(synth, /无高危 XSS/);
  assert.match(synth, /缓存命中率提升 40%/);
});

test("Multi-round discussion prompt formats intermediate and final rounds", () => {
  const prev = [
    { author: "Muse A", content: "建议优先做 MVP" },
    { author: "Muse B", content: "需要补安全门禁" },
  ];
  const r2 = buildDiscussionRoundInstruction(2, 4, "Muse A", prev);
  assert.match(r2, /第 2\/4 轮/);
  assert.match(r2, /建议优先做 MVP/);
  assert.doesNotMatch(r2, /这是最后一轮/);

  const r4 = buildDiscussionRoundInstruction(4, 4, "Muse A", prev);
  assert.match(r4, /第 4\/4 轮/);
  assert.match(r4, /这是最后一轮/);
});

test("4 scenario templates assign roles cleanly to arbitrary member counts", () => {
  assert.equal(GROUP_SCENARIO_TEMPLATES.length, 4);
  for (const tpl of GROUP_SCENARIO_TEMPLATES) {
    assert.equal(tpl.workflowMode, "commander");
    assert.ok(tpl.roles.length >= 3);
    assert.ok(tpl.sharedContext.length > 20);
  }
  const roles = applyGroupTemplateToMembers(GROUP_SCENARIO_TEMPLATES[0], [
    { kind: "muse", id: "a1" },
    { kind: "api", id: "e1" },
    { kind: "muse", id: "a2" },
    { kind: "cli", id: "c1" },
  ]);
  assert.equal(roles.length, 4);
  assert.match(roles[0].role, /总架构师/);
  assert.match(roles[1].role, /安全审计/);
  assert.match(roles[3].role, /性能与可靠性/);
});

test("redactSensitiveText masks emails, API keys, and Bearer tokens", () => {
  const input =
    "联系 alice.smith@gmail.com，使用 sk-proj-1234567890abcdef1234、github_pat_11ABCDEF1234567890、AKIAIOSFODNN7EXAMPLE 与 Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9";
  const redacted = redactSensitiveText(input);
  assert.ok(!redacted.includes("alice.smith@gmail.com"));
  assert.ok(redacted.includes("a***@gmail.com"));
  assert.ok(!redacted.includes("1234567890abcdef"));
  assert.ok(!redacted.includes("11ABCDEF1234567890"));
  assert.ok(!redacted.includes("AKIAIOSFODNN7EXAMPLE"));
  assert.ok(!redacted.includes("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9"));
  assert.ok(redacted.includes("sk-proj-••••••••"));
  assert.ok(redacted.includes("github_pat_••••••••"));
  assert.ok(redacted.includes("AKIA••••••••••••••••"));
  assert.ok(redacted.includes("Bearer ••••••••"));
});

test("renderMermaidToSvg renders flowchart, sequence, state, pie safely with zero foreignObject or XSS", () => {
  const flow = renderMermaidToSvg(
    `flowchart LR\n  A["<script>alert(1)</script>"] --> B{Approve?}\n  B -->|Yes| C[Deploy]\n  B -->|No| D[Fix]`,
    false
  );
  assert.equal(flow.ok, true);
  assert.equal(flow.kind, "flowchart");
  assert.ok(flow.svg.includes("<svg"));
  assert.ok(!flow.svg.includes("<foreignObject"));
  assert.ok(!flow.svg.includes("<script>"));
  assert.ok(flow.svg.includes("&lt;script&gt;"));

  const seq = renderMermaidToSvg(
    `sequenceDiagram\n  User->>Commander: Start Audit\n  Commander-->>Reviewer: Check Diff`,
    true
  );
  assert.equal(seq.ok, true);
  assert.equal(seq.kind, "sequenceDiagram");

  const st = renderMermaidToSvg(`stateDiagram-v2\n  [*] --> Queued\n  Queued --> Streaming\n  Streaming --> Done`, false);
  assert.equal(st.ok, true);
  assert.equal(st.kind, "stateDiagram");

  const pie = renderMermaidToSvg(`pie title Share\n  "Windows" : 68\n  "macOS" : 32`, false);
  assert.equal(pie.ok, true);
  assert.equal(pie.kind, "pie");

  // Two flowchart renders must use distinct marker IDs so hiding one SVG never breaks arrows in the other
  const flow2 = renderMermaidToSvg(`flowchart LR\n  X --> Y`, false);
  const id1 = flow.svg.match(/marker id="(m-arrow-\d+)"/)?.[1];
  const id2 = flow2.svg.match(/marker id="(m-arrow-\d+)"/)?.[1];
  assert.ok(id1 && id2 && id1 !== id2);
});

test("renderGroupRichMarkdown escapes XSS, blocks javascript: links, protects URLs with **, and handles lone surrogates", () => {
  const md = [
    "# 结论 <img src=x onerror=alert(1)>",
    "访问 [恶意](javascript:alert(1)) 与 [官网](https://museswitcher.org/a**b**c) 和 **加粗**",
    "```mermaid",
    "flowchart TD",
    "  A[需求] --> B[上线]",
    "```",
    "```ts",
    "const x = '<script>boom()</script>\uD800';",
    "```",
  ].join("\n");
  const html = renderGroupRichMarkdown(md, false);
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"));
  assert.ok(!html.includes('href="javascript:'));
  assert.ok(html.includes('data-open-ext-url="https://museswitcher.org/a**b**c"'));
  assert.ok(html.includes("<strong>加粗</strong>"));
  assert.ok(html.includes("gm-mermaid-card"));
  assert.ok(!html.includes("<script>boom()"));
  assert.ok(html.includes("&lt;script&gt;boom()"));
});

test("selectShareMessages scopes to latest round or all messages cleanly", () => {
  const group: GroupChatRecord = {
    id: "g1",
    name: "Review",
    members: [],
    createdAtMs: 1,
    sharedContext: "",
    sharedSkills: [],
    memberRoles: [],
    workflowMode: "commander",
    maxRelayHops: 2,
    threadBindings: [],
    messages: [
      { id: "u1", role: "user", sender: null, senderName: "我", content: "Q1", createdAtMs: 1, status: "done", targets: [], error: null },
      { id: "a1", role: "assistant", sender: { kind: "muse", id: "1" }, senderName: "M1", content: "A1", createdAtMs: 2, status: "done", targets: [], error: null },
      { id: "u2", role: "user", sender: null, senderName: "我", content: "Q2", createdAtMs: 3, status: "done", targets: [], error: null },
      { id: "a2", role: "assistant", sender: { kind: "muse", id: "1" }, senderName: "M1", content: "A2", createdAtMs: 4, status: "done", targets: [], error: null },
    ],
  };
  assert.deepEqual(
    selectShareMessages(group, "latest_round").map((m) => m.id),
    ["u2", "a2"]
  );
  assert.deepEqual(
    selectShareMessages(group, "all").map((m) => m.id),
    ["u1", "a1", "u2", "a2"]
  );
});

test("selectShareMessagesWithMeta and computeShareCardFit report >24 message and 10,000px truncation explicitly", () => {
  const manyMsgs = Array.from({ length: 30 }, (_, i) => ({
    id: `m${i + 1}`,
    role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
    sender: i % 2 === 0 ? null : { kind: "muse" as const, id: "1" },
    senderName: i % 2 === 0 ? "我" : "M1",
    content: `Message #${i + 1}`,
    createdAtMs: i + 1,
    status: "done" as const,
    targets: [],
    error: null,
  }));
  const group: GroupChatRecord = {
    id: "g-many",
    name: "Long Room",
    members: [],
    createdAtMs: 1,
    sharedContext: "",
    sharedSkills: [],
    memberRoles: [],
    workflowMode: "commander",
    maxRelayHops: 2,
    threadBindings: [],
    messages: manyMsgs,
  };

  const meta = selectShareMessagesWithMeta(group, "all");
  assert.equal(meta.totalEligibleCount, 30);
  assert.equal(meta.messages.length, MAX_SHARE_MESSAGES_ALL);
  assert.equal(meta.omittedEarlierCount, 6);
  assert.equal(meta.messages[0].id, "m7");
  assert.equal(meta.messages[meta.messages.length - 1].id, "m30");

  // Height overflow: 24 cards of 600px each cannot fit in 10,000px
  const fit = computeShareCardFit(
    Array.from({ length: 24 }, () => 600),
    {
      maxHeight: MAX_SHARE_CANVAS_HEIGHT,
      pad: 32,
      headerH: 98,
      footerH: 56,
      gap: 14,
      topNoticeH: 56,
      bottomNoticeH: 56,
    }
  );
  assert.equal(fit.hasBottomNotice, true);
  assert.ok(fit.renderedCount < 24 && fit.renderedCount > 0);
  assert.equal(fit.renderedCount + fit.omittedOverflowCount, 24);
  assert.ok(fit.totalHeight <= MAX_SHARE_CANVAS_HEIGHT);

  // Small set fits with no bottom truncation notice
  const smallFit = computeShareCardFit([180, 220, 190], {
    maxHeight: MAX_SHARE_CANVAS_HEIGHT,
    pad: 32,
    headerH: 98,
    footerH: 56,
    gap: 14,
    topNoticeH: 0,
    bottomNoticeH: 56,
  });
  assert.equal(smallFit.hasBottomNotice, false);
  assert.equal(smallFit.renderedCount, 3);
  assert.equal(smallFit.omittedOverflowCount, 0);
});

test("isSharePreviewCommitValid rejects stale out-of-order renders after redaction toggle", () => {
  const reqOld = { renderSeq: 1, scope: "all" as const, theme: "light" as const, redactEmails: false };
  const curState = { renderSeq: 2, scope: "all" as const, theme: "light" as const, redactEmails: true };
  assert.equal(isSharePreviewCommitValid(reqOld, curState), false);
  assert.equal(isSharePreviewCommitValid(curState, curState), true);
  assert.equal(
    isSharePreviewCommitValid({ ...curState, redactEmails: false }, curState),
    false
  );
});

test("mergeCompressedAttachment prevents stale resurrection on send and preserves concurrent adds", () => {
  const mkAtt = (id: string): GroupChatAttachment => ({
    id,
    kind: "image",
    name: `${id}.png`,
    mimeType: "image/png",
    dataUrl: "data:image/png;base64,iVBORw0KGgo=",
    sizeBytes: 12,
  });

  // Concurrent add #1 and #2 merge against live state without clobbering
  const r1 = mergeCompressedAttachment({
    liveAttachments: [],
    startEpoch: 0,
    currentEpoch: 0,
    incoming: mkAtt("a1"),
  });
  assert.equal(r1.status, "added");
  const r2 = mergeCompressedAttachment({
    liveAttachments: r1.next,
    startEpoch: 0,
    currentEpoch: 0,
    incoming: mkAtt("a2"),
  });
  assert.equal(r2.status, "added");
  assert.deepEqual(
    r2.next.map((a) => a.id),
    ["a1", "a2"]
  );

  // Send bumped epoch from 0 -> 1: in-flight compression from epoch 0 must be discarded
  const afterSend = mergeCompressedAttachment({
    liveAttachments: [],
    startEpoch: 0,
    currentEpoch: 1,
    incoming: mkAtt("a3"),
  });
  assert.equal(afterSend.status, "stale");
  assert.equal(afterSend.next.length, 0);

  // Max 4 images enforced against live state
  const full = [mkAtt("1"), mkAtt("2"), mkAtt("3"), mkAtt("4")];
  const over = mergeCompressedAttachment({
    liveAttachments: full,
    startEpoch: 1,
    currentEpoch: 1,
    incoming: mkAtt("5"),
  });
  assert.equal(over.status, "limit");
  assert.equal(over.next.length, 4);
});

test("toggleOrderedMember and promoteOrderedMember track user check order for Commander", () => {
  const mA = { kind: "muse" as const, id: "acc-a" };
  const mB = { kind: "muse" as const, id: "acc-b" };
  const mC = { kind: "api" as const, id: "ext-c" };

  // User checks B first, then C, then A -> Commander is B (not DOM order A)
  let list = toggleOrderedMember([], mB, true);
  list = toggleOrderedMember(list, mC, true);
  list = toggleOrderedMember(list, mA, true);
  assert.deepEqual(list, [mB, mC, mA]);

  // Promote A to #1 Commander
  list = promoteOrderedMember(list, mA);
  assert.deepEqual(list, [mA, mB, mC]);

  // Uncheck A -> B becomes #1
  list = toggleOrderedMember(list, mA, false);
  assert.deepEqual(list, [mB, mC]);

  // Prune deleted member C while preserving order
  const valid = filterValidMembers(list, new Set(["muse:acc-b"]));
  assert.deepEqual(valid, [mB]);
});
