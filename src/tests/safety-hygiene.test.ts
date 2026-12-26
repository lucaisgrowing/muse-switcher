import test from "node:test";
import assert from "node:assert/strict";
import {
  detectAccountRestrictionText,
  isNavTabVisible,
  isSafeLowFreqPresetActive,
  isTimezoneMismatchedForCountry,
  normalizeCompactNavPrefs,
  runAccountHygieneAudit,
  SAFE_LOW_FREQ_PRESET_PATCH,
} from "../shared/safety-hygiene";
import type { AppSettings, MuseAccountRecord } from "../shared/types";

function makeAccount(overrides: Partial<MuseAccountRecord> = {}): MuseAccountRecord {
  return {
    id: overrides.id ?? "acc-1",
    alias: overrides.alias ?? "Account 1",
    email: null,
    displayName: null,
    note: "",
    createdAtMs: 1,
    autoAlias: false,
    proxyUrl: null,
    timezone: null,
    avatarUrl: null,
    quotaText: null,
    quotaPercent: null,
    quotaDetail: null,
    authState: "authenticated",
    cookieExpiresAtMs: null,
    cookieSessionOnly: false,
    lastSyncedAtMs: 1,
    pinned: false,
    tags: [],
    ...overrides,
  };
}

function makeSettings(overrides: Partial<AppSettings> = {}): AppSettings {
  return {
    theme: "system",
    minimizeToTray: true,
    globalShortcut: "CommandOrControl+Shift+M",
    autoApprove: false,
    isolateSameProxyKeepAlive: false,
    sameProxyWarmLimit: 2,
    proxyConflictAlertMode: "soft",
    pauseBackgroundConnections: true,
    silentSyncIntervalMins: 15,
    skillsWatchDir: "",
    webdav: { url: "", username: "", password: "", filename: "sync.musebackup" },
    ...overrides,
  };
}

test("detectAccountRestrictionText flags account-level restriction but ignores ordinary content refusal and negated text", () => {
  assert.equal(detectAccountRestrictionText("Your account has been temporarily suspended due to unusual activity.").restricted, true);
  assert.equal(detectAccountRestrictionText("We suspended your account because of policy violations.").restricted, true);
  assert.equal(detectAccountRestrictionText("Your account was permanently deactivated.").restricted, true);
  assert.equal(detectAccountRestrictionText("您的账号已被停用，请前往申诉。").restricted, true);
  assert.equal(detectAccountRestrictionText("未检测到账号限制，一切正常").restricted, false);
  assert.equal(detectAccountRestrictionText("如何避免账号封禁的注意事项").restricted, false);
  assert.equal(detectAccountRestrictionText("抱歉，我暂时无法帮你完成这一请求。还有其他问题需要帮助吗？").restricted, false);
  assert.equal(detectAccountRestrictionText("I'm sorry, I can't assist with that request.").restricted, false);
});

test("compact nav prefs hide all optional tabs in minimalMode and individual tabs otherwise", () => {
  const minimal = normalizeCompactNavPrefs({ minimalMode: true });
  assert.equal(isNavTabVisible("groups", minimal), false);
  assert.equal(isNavTabVisible("skills_plugins", minimal), false);
  assert.equal(isNavTabVisible("muse_code", minimal), false);

  const custom = normalizeCompactNavPrefs({ minimalMode: false, hideGroups: true, hideMuseCode: false });
  assert.equal(isNavTabVisible("groups", custom), false);
  assert.equal(isNavTabVisible("skills_plugins", custom), true);
  assert.equal(isNavTabVisible("muse_code", custom), true);
});

test("isTimezoneMismatchedForCountry catches clear mismatches and allows matching regions", () => {
  assert.equal(isTimezoneMismatchedForCountry("Asia/Shanghai", "US"), true);
  assert.equal(isTimezoneMismatchedForCountry("America/Los_Angeles", "US"), false);
  assert.equal(isTimezoneMismatchedForCountry("Asia/Tokyo", "JP"), false);
  assert.equal(isTimezoneMismatchedForCountry("", "US"), false);
});

test("runAccountHygieneAudit detects shared IP, unproxied multi-warm, timezone mismatch, and safe preset", () => {
  const accounts = [
    makeAccount({ id: "a1", alias: "A1", proxyUrl: "http://1.2.3.4:8080", timezone: "Asia/Shanghai" }),
    makeAccount({ id: "a2", alias: "A2", proxyUrl: "http://5.6.7.8:8080", timezone: "America/New_York" }),
    makeAccount({ id: "a3", alias: "A3", proxyUrl: null }),
    makeAccount({ id: "a4", alias: "A4", proxyUrl: null }),
  ];
  const now = 1_700_000_000_000;
  const findings = runAccountHygieneAudit({
    accounts,
    settings: makeSettings({ sameProxyWarmLimit: 3, pauseBackgroundConnections: false }),
    proxyChecks: {
      a1: { proxyKey: "http://1.2.3.4:8080", ok: true, latencyMs: 80, exitIp: "9.9.9.9", exitCountry: "US", checkedAtMs: now - 1000 },
      a2: { proxyKey: "http://5.6.7.8:8080", ok: true, latencyMs: 90, exitIp: "9.9.9.9", exitCountry: "US", checkedAtMs: now - 1000 },
    },
    restrictedAccounts: { a1: { sinceMs: 1, reason: "restricted" } },
    nowMs: now,
  });

  const codes = new Set(findings.map((f) => f.code));
  assert.ok(codes.has("restricted_accounts"));
  assert.ok(codes.has("shared_exit_ip"));
  assert.ok(codes.has("unproxied_multi_warm"));
  assert.ok(codes.has("bg_sleep_disabled"));
  assert.ok(codes.has("timezone_mismatch"));

  // Rotating proxy with distinct fresh exit IPs should not trigger shared_proxy_url
  const rotatingFindings = runAccountHygieneAudit({
    accounts: [
      makeAccount({ id: "r1", alias: "R1", proxyUrl: "http://127.0.0.1:7890" }),
      makeAccount({ id: "r2", alias: "R2", proxyUrl: "http://127.0.0.1:7890" }),
    ],
    settings: makeSettings(SAFE_LOW_FREQ_PRESET_PATCH),
    proxyChecks: {
      r1: { proxyKey: "http://127.0.0.1:7890", ok: true, latencyMs: 50, exitIp: "1.1.1.1", exitCountry: "US", checkedAtMs: now - 1000 },
      r2: { proxyKey: "http://127.0.0.1:7890", ok: true, latencyMs: 50, exitIp: "2.2.2.2", exitCountry: "US", checkedAtMs: now - 1000 },
    },
    restrictedAccounts: {},
    nowMs: now,
  });
  assert.equal(rotatingFindings.length, 0);

  // Stale exit IP (> 4h old) must be ignored
  const staleFindings = runAccountHygieneAudit({
    accounts: [
      makeAccount({ id: "s1", alias: "S1", proxyUrl: "http://1.2.3.4:8080" }),
      makeAccount({ id: "s2", alias: "S2", proxyUrl: "http://5.6.7.8:8080" }),
    ],
    settings: makeSettings(SAFE_LOW_FREQ_PRESET_PATCH),
    proxyChecks: {
      s1: { proxyKey: "http://1.2.3.4:8080", ok: true, latencyMs: 50, exitIp: "9.9.9.9", exitCountry: "US", checkedAtMs: now - 5 * 3600_000 },
      s2: { proxyKey: "http://5.6.7.8:8080", ok: true, latencyMs: 50, exitIp: "9.9.9.9", exitCountry: "US", checkedAtMs: now - 5 * 3600_000 },
    },
    restrictedAccounts: {},
    nowMs: now,
  });
  assert.equal(staleFindings.length, 0);

  assert.equal(isSafeLowFreqPresetActive(makeSettings()), false);
  assert.equal(isSafeLowFreqPresetActive(makeSettings(SAFE_LOW_FREQ_PRESET_PATCH)), true);
});
