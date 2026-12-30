import test from "node:test";
import assert from "node:assert/strict";
import {
  describeProxyShape,
  redactSensitiveText,
  buildRedactedDiagnostics,
  inferAccountLoginStage,
  buildQuotaHoverTooltip,
  formatProxyCheckBadge,
  PROXY_CHECK_STALE_MS,
} from "../shared/diagnostics.js";
import type { MuseAccountRecord } from "../shared/types.js";

test("describeProxyShape masks credentials and detects front chain", () => {
  const shape = describeProxyShape(
    "socks5://alice:supersecret@res.example.com:1080?front=http://u:p@127.0.0.1:7890&token=abc"
  );
  assert.equal(shape.configured, true);
  assert.equal(shape.protocol, "socks5");
  assert.equal(shape.host, "res.example.com");
  assert.equal(shape.port, "1080");
  assert.equal(shape.hasAuth, true);
  assert.equal(shape.hasFrontChain, true);
  assert.equal(shape.frontProtocol, "http");
  assert.equal(shape.frontHost, "127.0.0.1");
  const serialized = JSON.stringify(shape);
  assert.ok(!serialized.includes("supersecret"));
  assert.ok(!serialized.includes("alice"));
  assert.ok(!serialized.includes("abc"));
});

test("redactSensitiveText strips URL creds, bearer tokens and query secrets", () => {
  const out = redactSensitiveText(
    "Failed connecting socks5://user:p4ss@1.2.3.4:1080 with Bearer eyJhbGciOiJIUzI1NiJ9 and ?token=secret123"
  );
  assert.ok(!out.includes("p4ss"));
  assert.ok(!out.includes("eyJhbGciOiJIUzI1NiJ9"));
  assert.ok(!out.includes("secret123"));
  assert.ok(out.includes("socks5://***@1.2.3.4:1080"));
  assert.ok(out.includes("Bearer ***"));
});

test("buildRedactedDiagnostics redacts errors and proxy creds", () => {
  const diag = buildRedactedDiagnostics({
    snapshot: null,
    display: { platform: "Win32", devicePixelRatio: 1.25, viewportWidth: 1440, viewportHeight: 900, rootFontSizePx: 18, language: "en-US" },
    recentErrors: [{ atMs: 1_700_000_000_000, source: "test", message: "proxy http://bob:pw@proxy.local:8080 failed" }],
    nowMs: 1_700_000_000_000,
  });
  assert.equal(diag.display.textScalePercent, 113);
  assert.equal(diag.runtimeErrors.length, 1);
  assert.ok(!JSON.stringify(diag).includes("bob:pw"));
});

test("buildQuotaHoverTooltip includes used/remaining percent and reset countdown", () => {
  const now = Date.parse("2026-12-19T12:00:00Z");
  const acc: MuseAccountRecord = {
    id: "acc-1",
    alias: "Work",
    email: "work@example.com",
    displayName: null,
    note: "",
    createdAtMs: now - 10_000,
    autoAlias: false,
    proxyUrl: null,
    timezone: null,
    avatarUrl: null,
    quotaText: null,
    quotaPercent: 40,
    quotaDetail: {
      planLabel: "Weekly",
      planValue: "40% used",
      planSubtext: "2026-12-19 15:30Z",
      planUsedPercent: 40,
      extraLabel: "Top-up",
      extraValue: "10% used",
      extraSubtext: null,
      extraUsedPercent: 10,
    },
    authState: "authenticated",
    cookieExpiresAtMs: null,
    cookieSessionOnly: false,
    lastSyncedAtMs: now - 10 * 60_000,
  };
  const tip = buildQuotaHoverTooltip(acc, "en-US", now);
  assert.ok(tip.includes("40% used (60% left)"));
  assert.ok(tip.includes("3h 30m"));
  assert.ok(tip.includes("Top-up: 10% used (90% left)"));
  assert.ok(tip.includes("10m ago"));

  const accRelEn = {
    ...acc,
    quotaDetail: {
      ...acc.quotaDetail!,
      planSubtext: "Resets in 3h 20m",
    },
  };
  const tipRelEn = buildQuotaHoverTooltip(accRelEn, "en-US", now);
  assert.ok(tipRelEn.includes("3h 20m"));

  const tipKo = buildQuotaHoverTooltip({
    ...acc,
    quotaDetail: {
      ...acc.quotaDetail!,
      planLabel: "周限额",
      planValue: "已使用 40%",
      planSubtext: "3小时20分后重置",
      extraLabel: "Top-up",
      extraValue: "10% used",
    },
  }, "ko-KR", now);
  assert.ok(tipKo.includes("주간 한도: 40% 사용 (60% 남음)"));
  assert.ok(tipKo.includes("초기화: 3시간 20분 후"));
  assert.ok(tipKo.includes("추가 한도: 10% 사용 (90% 남음)"));
  assert.ok(tipKo.includes("동기화: 10분 전"));
  assert.doesNotMatch(tipKo, /[\u4e00-\u9fff]/);

  const tipRu = buildQuotaHoverTooltip({
    ...acc,
    quotaDetail: {
      ...acc.quotaDetail!,
      planLabel: "周限额",
      planValue: "已使用 40%",
      planSubtext: "3小时20分后重置",
      extraLabel: "Top-up",
      extraValue: "10% used",
    },
  }, "ru-RU", now);
  assert.ok(tipRu.includes("Недельный лимит: использовано 40% (осталось 60%)"));
  assert.ok(tipRu.includes("Сброс: через 3 ч 20 мин"));
  assert.ok(tipRu.includes("Доп. квота: использовано 10% (осталось 90%)"));
  assert.ok(tipRu.includes("Обновлено: 10 мин назад"));
  assert.doesNotMatch(tipRu, /[\u4e00-\u9fff]/);

  const tipVi = buildQuotaHoverTooltip({
    ...acc,
    quotaDetail: {
      ...acc.quotaDetail!,
      planLabel: "周限额",
      planValue: "已使用 40%",
      planSubtext: "3小时20分后重置",
      extraLabel: "Top-up",
      extraValue: "10% used",
    },
  }, "vi-VN", now);
  assert.ok(tipVi.includes("Hạn mức tuần: đã dùng 40% (còn 60%)"));
  assert.ok(tipVi.includes("Đặt lại: sau 3g 20p"));
  assert.ok(tipVi.includes("Quota bổ sung: đã dùng 10% (còn 90%)"));
  assert.ok(tipVi.includes("Cập nhật: 10 phút trước"));
  assert.doesNotMatch(tipVi, /[\u4e00-\u9fff]/);

  const tipId = buildQuotaHoverTooltip({
    ...acc,
    quotaDetail: {
      ...acc.quotaDetail!,
      planLabel: "周限额",
      planValue: "已使用 40%",
      planSubtext: "3小时20分后重置",
      extraLabel: "Top-up",
      extraValue: "10% used",
    },
  }, "id-ID", now);
  assert.ok(tipId.includes("Batas Mingguan: 40% digunakan (60% tersisa)"));
  assert.ok(tipId.includes("Diatur ulang: 3 j 20 mnt lagi"));
  assert.ok(tipId.includes("Kuota Tambahan: 10% digunakan (90% tersisa)"));
  assert.ok(tipId.includes("Diperbarui: 10 menit lalu"));
  assert.doesNotMatch(tipId, /[\u4e00-\u9fff]/);
});

test("formatProxyCheckBadge marks stale after 4 hours", () => {
  const now = 1_700_000_000_000;
  const fresh = formatProxyCheckBadge(
    { proxyKey: "http://a:1", ok: true, exitIp: "1.2.3.4", exitCountry: "US", latencyMs: 120, checkedAtMs: now - 15 * 60_000 },
    "en-US",
    now
  );
  assert.equal(fresh.stale, false);
  assert.ok(fresh.label.includes("1.2.3.4 US"));

  const stale = formatProxyCheckBadge(
    { proxyKey: "http://a:1", ok: true, exitIp: "1.2.3.4", exitCountry: "US", latencyMs: 120, checkedAtMs: now - PROXY_CHECK_STALE_MS - 60_000 },
    "en-US",
    now
  );
  assert.equal(stale.stale, true);
  assert.ok(stale.title.includes(">4h ago"));

  const freshRu = formatProxyCheckBadge(
    { proxyKey: "http://a:1", ok: true, exitIp: "1.2.3.4", exitCountry: "US", latencyMs: 120, checkedAtMs: now - 15 * 60_000 },
    "ru-RU",
    now
  );
  assert.equal(freshRu.stale, false);
  assert.ok(freshRu.label.includes("15 мин назад"));
  assert.ok(freshRu.title.includes("Последний тест прокси"));

  const staleRu = formatProxyCheckBadge(
    { proxyKey: "http://a:1", ok: true, exitIp: "1.2.3.4", exitCountry: "US", latencyMs: 120, checkedAtMs: now - PROXY_CHECK_STALE_MS - 60_000 },
    "ru-RU",
    now
  );
  assert.equal(staleRu.stale, true);
  assert.ok(staleRu.title.includes(">4 ч назад"));

  const freshVi = formatProxyCheckBadge(
    { proxyKey: "http://a:1", ok: true, exitIp: "1.2.3.4", exitCountry: "US", latencyMs: 120, checkedAtMs: now - 15 * 60_000 },
    "vi-VN",
    now
  );
  assert.equal(freshVi.stale, false);
  assert.ok(freshVi.label.includes("15 phút trước"));
  assert.ok(freshVi.title.includes("Lần đo proxy gần nhất"));

  const staleVi = formatProxyCheckBadge(
    { proxyKey: "http://a:1", ok: true, exitIp: "1.2.3.4", exitCountry: "US", latencyMs: 120, checkedAtMs: now - PROXY_CHECK_STALE_MS - 60_000 },
    "vi-VN",
    now
  );
  assert.equal(staleVi.stale, true);
  assert.ok(staleVi.title.includes(">4 giờ trước"));

  const freshId = formatProxyCheckBadge(
    { proxyKey: "http://a:1", ok: true, exitIp: "1.2.3.4", exitCountry: "US", latencyMs: 120, checkedAtMs: now - 15 * 60_000 },
    "id-ID",
    now
  );
  assert.equal(freshId.stale, false);
  assert.ok(freshId.label.includes("15 menit lalu"));
  assert.ok(freshId.title.includes("Tes proxy terakhir"));

  const staleId = formatProxyCheckBadge(
    { proxyKey: "http://a:1", ok: true, exitIp: "1.2.3.4", exitCountry: "US", latencyMs: 120, checkedAtMs: now - PROXY_CHECK_STALE_MS - 60_000 },
    "id-ID",
    now
  );
  assert.equal(staleId.stale, true);
  assert.ok(staleId.title.includes(">4 jam lalu"));
});

test("inferAccountLoginStage pinpoints proxy, page, loading, awaiting_login, and ready states", () => {
  assert.equal(inferAccountLoginStage({ authState: "authenticated", isWarm: true }), "ready");
  assert.equal(inferAccountLoginStage({ authState: "unknown", hasProxy: true, proxyCheckOk: false }), "proxy_error");
  assert.equal(inferAccountLoginStage({ authState: "logged_out", errorMessage: "ERR_TUNNEL_CONNECTION_FAILED" }), "proxy_error");
  assert.equal(inferAccountLoginStage({ authState: "logged_out", errorMessage: "HTTP 502 Bad Gateway" }), "page_error");
  assert.equal(inferAccountLoginStage({ authState: "unknown", isWarm: false }), "loading");
  assert.equal(inferAccountLoginStage({ authState: "logged_out", isWarm: true }), "awaiting_login");
});
