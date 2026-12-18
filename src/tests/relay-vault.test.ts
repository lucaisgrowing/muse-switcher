import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAccountVaultDocuments,
  buildEmergencyHandoffMarkdown,
  buildPeerSharePrompt,
  isSafeVaultFileName,
  parseEmergencyTaskMarkdown,
  pickNextRelayAccount,
  sanitizeVaultSlug,
  sanitizeVaultSubdir,
  shouldTriggerAutoRelay,
} from "../shared/relay-vault";
import type { MuseAccountRecord } from "../shared/types";

function mkAcc(
  id: string,
  alias: string,
  rem: number | null,
  authState: MuseAccountRecord["authState"] = "authenticated"
): MuseAccountRecord {
  return {
    id,
    alias,
    email: null,
    displayName: null,
    avatarUrl: null,
    note: "",
    createdAtMs: 1,
    autoAlias: false,
    authState,
    quotaText: rem === null ? null : `${100 - rem}%`,
    quotaPercent: rem,
    quotaDetail:
      rem === null
        ? null
        : {
            planLabel: "Plan",
            planValue: `${100 - rem}% used`,
            planSubtext: null,
            planUsedPercent: 100 - rem,
            extraLabel: null,
            extraValue: null,
            extraSubtext: null,
            extraUsedPercent: null,
          },
    cookieExpiresAtMs: null,
    cookieSessionOnly: false,
    lastSyncedAtMs: null,
    proxyUrl: null,
    timezone: null,
    tags: [],
    pinned: false,
  };
}

test("sanitizeVaultSlug, isSafeVaultFileName, and sanitizeVaultSubdir block path traversal", () => {
  assert.equal(sanitizeVaultSlug("Main Account #1", "acc-12345678"), "main-account-1-acc12345");
  assert.equal(sanitizeVaultSlug("主力中文账号", "a1b2c3d4-99"), "muse-a1b2c3d4");
  assert.equal(isSafeVaultFileName("handoff-01.md"), true);
  assert.equal(isSafeVaultFileName("../evil.md"), false);
  assert.equal(isSafeVaultFileName("sub/file.md"), false);
  assert.equal(isSafeVaultFileName("file.txt"), false);
  assert.equal(isSafeVaultFileName("CON.md"), false);
  assert.equal(isSafeVaultFileName("nul.backup.md"), false);
  assert.equal(isSafeVaultFileName("COM1.md"), false);
  assert.equal(sanitizeVaultSubdir("../My Vault/../../etc"), "My Vault/etc");
  assert.equal(sanitizeVaultSubdir("   "), "Muse-Relay-Vault");
});

test("buildAccountVaultDocuments and buildPeerSharePrompt assemble clean Markdown snapshots", () => {
  const acc = mkAcc("a1", "Alpha", 42);
  const docs = buildAccountVaultDocuments({
    account: acc,
    soulMd: "# Soul\nAlways verify with unit tests.",
    skills: [
      {
        id: "s1",
        slug: "audit",
        name: "Code Audit",
        description: "Audit diffs carefully",
        category: "Dev",
        scope: "global",
        enabled: true,
        content: "Check P0/P1 first.",
        sourcePath: null,
        pluginId: null,
        updatedAtMs: 1,
      },
      {
        id: "s2",
        slug: "off",
        name: "Disabled Skill",
        description: "Should not appear",
        category: "Dev",
        scope: "global",
        enabled: false,
        content: "Hidden",
        sourcePath: null,
        pluginId: null,
        updatedAtMs: 1,
      },
    ],
    agents: [],
    quickPrompts: [{ id: "q1", label: "Summary", content: "Summarize findings" }],
    recentConversationMd: "User: Audit v1.9.1\nAssistant: Reviewing files...",
    exportedAtIso: "2026-12-19T00:00:00.000Z",
  });

  assert.ok(docs.soulMd.includes("Always verify with unit tests."));
  assert.ok(docs.skillsMd.includes("Code Audit"));
  assert.ok(!docs.skillsMd.includes("Disabled Skill"));
  assert.ok(docs.agentsMd.includes("Summary"));
  assert.ok(docs.tasksMd.includes("Remaining Quota: 42%"));

  const prompt = buildPeerSharePrompt({
    sourceAlias: "Alpha",
    rule: { includeSoul: true, includeSkills: true, includeAgents: false, includeTasks: true },
    docs,
  });
  assert.ok(prompt.includes("soul.md"));
  assert.ok(prompt.includes("skills.md"));
  assert.ok(!prompt.includes("agents.md"));
  assert.ok(prompt.includes("tasks.md"));
});

test("emergency handoff Markdown round-trips frontmatter cleanly", () => {
  const md = buildEmergencyHandoffMarkdown({
    taskId: "relay-42",
    sourceAccountId: "a1",
    sourceAccountAlias: "账号1",
    targetAccountId: "a2",
    reason: "剩余额度 3% <= 阈值 5%",
    soulMd: "Keep answers concise.",
    skillsSummary: "- Code Audit",
    conversationContext: "Step 1 done, step 2 pending.",
    createdAtMs: 1_766_100_000_000,
  });
  const parsed = parseEmergencyTaskMarkdown("relay-42.md", md, "pending");
  assert.equal(parsed.id, "relay-42");
  assert.equal(parsed.sourceAccountId, "a1");
  assert.equal(parsed.sourceAccountAlias, "账号1");
  assert.equal(parsed.targetAccountId, "a2");
  assert.equal(parsed.status, "pending");
  assert.ok(parsed.preview.includes("Step 1 done"));
});

test("pickNextRelayAccount skips depleted/logged-out accounts and wraps around the 5-account ring", () => {
  const accounts = [
    mkAcc("a1", "账号1", 2), // depleted
    mkAcc("a2", "账号2", 4), // depleted
    mkAcc("a3", "账号3", 90, "logged_out"), // logged out
    mkAcc("a4", "账号4", 65), // healthy!
    mkAcc("a5", "账号5", 80), // healthy!
  ];
  const chain = ["a1", "a2", "a3", "a4", "a5"];

  const nextFrom1 = pickNextRelayAccount({
    chainIds: chain,
    sourceAccountId: "a1",
    accounts,
    thresholdRemainingPct: 5,
  });
  assert.equal(nextFrom1?.id, "a4");

  const nextFrom5 = pickNextRelayAccount({
    chainIds: chain,
    sourceAccountId: "a5",
    accounts,
    thresholdRemainingPct: 5,
  });
  assert.equal(nextFrom5?.id, "a4");

  // External handoff (no sourceAccountId) picks first healthy account in chain
  const nextExternal = pickNextRelayAccount({
    chainIds: chain,
    sourceAccountId: null,
    accounts,
    thresholdRemainingPct: 5,
  });
  assert.equal(nextExternal?.id, "a4");
});

test("shouldTriggerAutoRelay enforces threshold and 10-minute cooldown against loops", () => {
  const acc = mkAcc("a1", "账号1", 4);
  const now = 1_766_100_000_000;
  assert.equal(
    shouldTriggerAutoRelay({
      account: acc,
      chainIds: ["a1", "a2"],
      thresholdRemainingPct: 5,
      lastTriggeredAtMs: null,
      nowMs: now,
    }),
    true
  );
  // Within 10-min cooldown -> blocked
  assert.equal(
    shouldTriggerAutoRelay({
      account: acc,
      chainIds: ["a1", "a2"],
      thresholdRemainingPct: 5,
      lastTriggeredAtMs: now - 3 * 60 * 1000,
      nowMs: now,
    }),
    false
  );
  // Healthy quota (20%) -> does not trigger
  assert.equal(
    shouldTriggerAutoRelay({
      account: mkAcc("a1", "账号1", 20),
      chainIds: ["a1", "a2"],
      thresholdRemainingPct: 5,
      lastTriggeredAtMs: null,
      nowMs: now,
    }),
    false
  );
});
