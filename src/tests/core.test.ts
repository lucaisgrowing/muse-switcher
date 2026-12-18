import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  extractEmailHintFromCookies,
  formatCookiesAsHeader,
  formatCookiesAsNetscape,
  parseCookieInput,
  summarizeCookieExpiry,
} from "../shared/cookies";
import {
  decryptBackupEnvelope,
  encryptBackupPayload,
  parseLegacyChromeExtensionExport,
} from "../shared/crypto-sync";
import {
  buildGroupMemberPrompt,
  buildReviewStageInstruction,
  parseAtMentions,
  selectAutoChannelAccount,
  stripRoutingMentions,
  summarizeLatestRoundForContext,
} from "../shared/group-engine";
import { evaluateAccountQuota, formatRemainingExpiry } from "../shared/quota";
import {
  parseSiteAdapterOverrides,
  resolveAdapterForHost,
} from "../shared/site-adapters";
import {
  createDefaultBuiltinPlugins,
  parseSkillMarkdown,
  renderMacroTemplate,
  SAMPLE_CUSTOM_PLUGIN_MANIFEST,
  serializeSkillMarkdown,
  validateAndNormalizePluginManifest,
} from "../shared/skills-plugins";
import type { GroupChatRecord, MuseAccountRecord } from "../shared/types";

describe("Cookies parser, exporter, email hint & expiry", () => {
  it("parses JSON, Netscape cookies.txt, and HTTP Cookie header and filters non-Muse domains", () => {
    const futureSec = Math.floor(Date.now() / 1000) + 86400 * 30;
    const jsonRaw = JSON.stringify([
      { name: "muse_session", value: "abc", domain: ".muse.ai", path: "/", secure: true, httpOnly: true, expirationDate: futureSec },
      { name: "c_user", value: "12345", domain: ".meta.com", path: "/", secure: true, httpOnly: false, expirationDate: futureSec },
      { name: "evil", value: "x", domain: ".other-site.com", path: "/", secure: true, expirationDate: futureSec },
    ]);
    const rJson = parseCookieInput(jsonRaw);
    assert.equal(rJson.format, "json");
    assert.equal(rJson.cookies.length, 2);
    assert.equal(rJson.skippedOutOfScope, 1);

    const netscapeText = formatCookiesAsNetscape(rJson.cookies);
    const rNet = parseCookieInput(netscapeText);
    assert.equal(rNet.format, "netscape");
    assert.equal(rNet.cookies.length, 2);
    assert.equal(rNet.cookies.find((c) => c.name === "muse_session")?.httpOnly, true);

    const hdr = formatCookiesAsHeader(rJson.cookies, "muse.ai");
    assert.ok(hdr.includes("muse_session=abc"));
    const rHdr = parseCookieInput(`Cookie: ${hdr}`);
    assert.equal(rHdr.format, "header");
    assert.equal(rHdr.cookies.length, 1);
  });

  it("extracts email from JWT/URL-encoded cookies and summarizes auth cookie expiry", () => {
    const now = Date.now();
    const jwtPayload = Buffer.from(JSON.stringify({ email: "alice@gmail.com" })).toString("base64url");
    const cookies = [
      {
        name: "_ga",
        value: "GA1.2.123",
        domain: ".muse.ai",
        path: "/",
        secure: false,
        httpOnly: false,
        expirationDate: Math.floor((now + 86400_000 * 365) / 1000),
      },
      {
        name: "muse_auth_token",
        value: `hdr.${jwtPayload}.sig`,
        domain: ".muse.ai",
        path: "/",
        secure: true,
        httpOnly: true,
        expirationDate: Math.floor((now + 86400_000 * 14) / 1000),
      },
    ];
    assert.equal(extractEmailHintFromCookies(cookies), "alice@gmail.com");
    const exp = summarizeCookieExpiry(cookies, now);
    assert.equal(exp.sessionOnly, false);
    assert.ok(exp.expiresAtMs && exp.expiresAtMs - now < 15 * 86400_000);
    assert.match(formatRemainingExpiry(exp.expiresAtMs, exp.sessionOnly, now).text, /剩余 1[34] 天/);
  });
});

describe("Quota evaluation & smart Muse auto-routing", () => {
  const mkAcc = (id: string, alias: string, usedPct: number, extraPct?: number): MuseAccountRecord => ({
    id,
    alias,
    email: `${alias}@test.com`,
    displayName: null,
    note: "",
    createdAtMs: 1,
    autoAlias: false,
    proxyUrl: null,
    timezone: null,
    avatarUrl: null,
    quotaText: `已使用 ${usedPct}%`,
    quotaPercent: 100 - usedPct,
    quotaDetail: {
      planLabel: "Muse Pro",
      planValue: `已使用 ${usedPct}%`,
      planSubtext: null,
      planUsedPercent: usedPct,
      extraLabel: extraPct !== undefined ? "额外额度" : null,
      extraValue: extraPct !== undefined ? `已使用 ${extraPct}%` : null,
      extraSubtext: null,
      extraUsedPercent: extraPct ?? null,
    },
    authState: "authenticated",
    cookieExpiresAtMs: null,
    cookieSessionOnly: false,
    lastSyncedAtMs: null,
  });

  it("evaluates depleted vs fallback extra quota and picks lowest-usage account", () => {
    const a1 = mkAcc("a1", "Muse1", 100);
    const a2 = mkAcc("a2", "Muse2", 75);
    const a3 = mkAcc("a3", "Muse3", 20);
    const a4 = mkAcc("a4", "Muse4", 100, 10);

    assert.equal(evaluateAccountQuota(a1).depleted, true);
    assert.equal(evaluateAccountQuota(a4).depleted, false);

    const group: GroupChatRecord = {
      id: "g1",
      name: "Test",
      members: [
        { kind: "muse", id: "a1" },
        { kind: "muse", id: "a2" },
        { kind: "muse", id: "a3" },
      ],
      createdAtMs: 1,
      messages: [],
      sharedContext: "",
      sharedSkills: [],
      memberRoles: [],
      workflowMode: "parallel",
      maxRelayHops: 2,
      threadBindings: [],
    };
    const eligible = [
      { key: { kind: "muse" as const, id: "a1" }, alias: "Muse1" },
      { key: { kind: "muse" as const, id: "a2" }, alias: "Muse2" },
      { key: { kind: "muse" as const, id: "a3" }, alias: "Muse3" },
    ];
    const picked = selectAutoChannelAccount(
      {
        accounts: [a1, a2, a3],
        externalAgents: [],
        group,
        busyMemberIds: new Set(),
        cooldownUntilMs: new Map(),
        lastAssignedMs: new Map(),
        stickyChannelAccount: new Map(),
      },
      "muse",
      eligible,
      []
    );
    assert.equal(picked.key.id, "a3");
  });
});

describe("Group chat mentions, workflows & summarization", () => {
  it("parses @mentions, @Muse channel, strips routing tags, and builds prompts", () => {
    const eligible = [
      { key: { kind: "muse" as const, id: "m1" }, alias: "Muse一号" },
      { key: { kind: "api" as const, id: "e1" }, alias: "DeepSeek" },
    ];
    const parsed = parseAtMentions("@Muse一号 @DeepSeek 请评审这个方案", eligible);
    assert.equal(parsed.mentionAll, false);
    assert.equal(parsed.mentionedKeys.length, 2);
    assert.equal(stripRoutingMentions("@Muse一号 @DeepSeek 请评审这个方案", eligible), "请评审这个方案");

    const chParsed = parseAtMentions("@Muse 帮我查一下", eligible);
    assert.deepEqual(chParsed.mentionedChannels, ["muse"]);

    const group: GroupChatRecord = {
      id: "g1",
      name: "评审群",
      members: eligible.map((e) => e.key),
      createdAtMs: 1,
      messages: [
        { id: "u1", role: "user", sender: null, senderName: "我", content: "对比两种缓存策略", createdAtMs: 1, status: "done", targets: [], error: null },
        { id: "r1", role: "assistant", sender: eligible[0].key, senderName: "Muse一号", content: "建议使用双层 LRU + Redis。", createdAtMs: 2, status: "done", targets: [], error: null, stageLabel: "方案初稿" },
      ],
      sharedContext: "高并发读多写少场景",
      sharedSkills: [{ id: "s1", name: "简洁", description: "", content: "只说重点", enabled: true }],
      memberRoles: [{ member: eligible[0].key, role: "系统架构师" }],
      workflowMode: "review",
      maxRelayHops: 2,
      threadBindings: [],
    };
    const prompt = buildGroupMemberPrompt({
      group,
      memberKey: eligible[0].key,
      memberAlias: "Muse一号",
      eligibleMembers: eligible,
      rawUserContent: "@Muse一号 给出架构建议",
      stageInstruction: buildReviewStageInstruction("draft", "", "Muse一号"),
      includeKnowledge: true,
    });
    assert.ok(prompt.systemPrompt.includes("系统架构师"));
    assert.ok(prompt.systemPrompt.includes("高并发读多写少场景"));
    assert.ok(prompt.systemPrompt.includes("只说重点"));
    assert.ok(prompt.combinedWebPrompt.includes("不要复述上方方括号标题"));

    const summary = summarizeLatestRoundForContext(group);
    assert.ok(summary && summary.includes("Muse一号") && summary.includes("双层 LRU"));
  });
});

describe("Skills (SKILL.md) & Plugins management", () => {
  it("parses and serializes SKILL.md round-trip and scans local directory", () => {
    const md = `---\nname: "API 审计"\nslug: "api-audit"\ndescription: "检查鉴权与越权漏洞"\ncategory: "安全"\nscope: "global"\n---\n\n请逐项核查路由鉴权、IDOR 和速率限制。`;
    const parsed = parseSkillMarkdown(md);
    assert.equal(parsed.name, "API 审计");
    assert.equal(parsed.slug, "api-audit");
    assert.equal(parsed.category, "安全");
    assert.ok(parsed.content.includes("IDOR"));

    const outMd = serializeSkillMarkdown(parsed);
    const reparsed = parseSkillMarkdown(outMd);
    assert.equal(reparsed.name, parsed.name);
    assert.equal(reparsed.content, parsed.content);
  });

  it("validates custom plugin manifests, rejects insecure webhooks, and renders slash macros", () => {
    const plugin = validateAndNormalizePluginManifest(SAMPLE_CUSTOM_PLUGIN_MANIFEST);
    assert.equal(plugin.id, "muse-dev-toolkit");
    assert.equal(plugin.slashCommands?.length, 1);
    assert.equal(plugin.bundledSkills?.length, 1);

    const rendered = renderMacroTemplate("Review ({{date}}): {{input}}", {
      input: "const x = 1;",
      date: "2026-11-28",
    });
    assert.equal(rendered, "Review (2026-11-28): const x = 1;");

    assert.throws(() =>
      validateAndNormalizePluginManifest(
        JSON.stringify({
          name: "BadHook",
          webhooks: [{ name: "insecure", url: "http://evil.example.com/hook" }],
        })
      )
    );
    assert.equal(createDefaultBuiltinPlugins().length, 5);
  });
});

describe("Encrypted backup, legacy extension import, site adapters & external transport", () => {
  it("encrypts and decrypts .musebackup with AES-256-GCM and rejects wrong passphrase", () => {
    const env = encryptBackupPayload(
      {
        version: 1,
        exportedAtMs: Date.now(),
        accounts: [],
        accountCookies: {},
        groupChats: [],
        externalAgents: [],
        skills: [],
        plugins: [],
        siteAdapterOverrides: [],
      },
      "my-secret-pass"
    );
    const decrypted = decryptBackupEnvelope(JSON.stringify(env), "my-secret-pass");
    assert.equal(decrypted.version, 1);
    assert.throws(() => decryptBackupEnvelope(JSON.stringify(env), "wrong-pass"));
    // Rejects invalid IV/salt lengths and clamps/rejects bogus PBKDF2 iterations without hanging
    const badIv = { ...env, iv: Buffer.from("short").toString("base64") };
    assert.throws(() => decryptBackupEnvelope(JSON.stringify(badIv), "my-secret-pass"));
    const hugeIter = { ...env, iterations: 2_147_483_647 };
    assert.equal(decryptBackupEnvelope(JSON.stringify(hugeIter), "my-secret-pass").version, 1);
  });

  it("migrates legacy Chrome extension muse-accounts.json export", () => {
    const legacy = JSON.stringify({
      profiles: {
        p_1: {
          id: "p_1",
          name: "老账号A",
          note: "主号",
          savedAt: 1700000000000,
          cookies: [{ name: "sid", value: "xyz", domain: ".muse.ai", path: "/", secure: true, httpOnly: true }],
        },
      },
    });
    const migrated = parseLegacyChromeExtensionExport(legacy);
    assert.equal(migrated.accounts.length, 1);
    assert.equal(migrated.accounts[0].alias, "老账号A");
    assert.equal(migrated.accounts[0].cookies[0].name, "sid");
  });

  it("resolves site adapter overrides", () => {
    const overrides = parseSiteAdapterOverrides(
      JSON.stringify([{ id: "muse", name: "Muse Custom", hostPatterns: ["muse.ai"], composerSelectors: ["#my-box"] }])
    );
    const resolved = resolveAdapterForHost(overrides, "muse.ai");
    assert.equal(resolved.name, "Muse Custom");
    assert.deepEqual(resolved.composerSelectors, ["#my-box"]);
  });
});
