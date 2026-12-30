import assert from "node:assert/strict";
import test from "node:test";
import { translateZhPromptToTw, translateZhToTw } from "../shared/zh-tw";
import { loadMobileLangPref, MOBILE_LANG_KEY, resolveMobileLang, saveMobileLangPref } from "../mobile/lang";
import { GROUP_PENDING_PLACEHOLDER, groupBubbleBody } from "../mobile/group-bubble";
import { ZH_TW_CHARS } from "../shared/zh-tw-data";
import { pickLocalizedReleaseNotes, translateZhForLang } from "../renderer/i18n-dom";
import { buildAuditCapabilitiesPrompt, buildBatchImportCapabilitiesPrompt, wrapGroupMemoryIsolationPrompt } from "../renderer/capability-sync";
import { formatVideoCooldownRemaining } from "../shared/pipeline";
import { buildQuotaHoverTooltip, formatDurationCompact, formatProxyCheckBadge } from "../shared/diagnostics";
import type { MuseAccountRecord } from "../shared/types";

/** True when the text still contains a Simplified-only character. */
function hasSimplified(text: string): boolean {
  // 台 is kept as-is on purpose (Taiwan usage); every other mapped character is Simplified-only.
  return [...text].some((c) => c !== "台" && ZH_TW_CHARS[c] !== undefined);
}

test("translateZhToTw converts UI text with Taiwan IT terminology and leaves other text alone", () => {
  assert.equal(translateZhToTw("暂无 Muse 账号。"), "暫無 Muse 帳號。");
  assert.equal(translateZhToTw("检查更新"), "檢查更新");
  assert.equal(translateZhToTw("默认端口"), "預設連接埠");
  assert.equal(translateZhToTw("筛选账号 / 邮箱 / 标签…"), "篩選帳號 / 電子郵件 / 標籤…");
  assert.equal(translateZhToTw("登录或导入 Muse 账号"), "登入或匯入 Muse 帳號");
  assert.equal(translateZhToTw("加密备份与 WebDAV 同步"), "加密備份與 WebDAV 同步");
  assert.equal(translateZhToTw("2. 读取回复并入库"), "2. 讀取回覆並存入庫");
  assert.equal(translateZhToTw("本周视频额度已用完，请7天后重试"), "本週影片額度已用完，請7天後重試");
  assert.equal(translateZhToTw("请求时间戳偏差超过 90 秒"), "請求時間戳記偏差超過 90 秒");
  assert.equal(translateZhToTw("Muse Switcher v1.9.11"), "Muse Switcher v1.9.11");
  assert.equal(translateZhToTw(""), "");
  assert.equal(translateZhToTw("已删除账号「今天$&」"), "已刪除帳號「今天$&」");
  assert.equal(translateZhForLang("检查更新", "zh-TW"), "檢查更新");
});

test("zh-TW is selectable, follows Traditional Chinese system locales and has a complete dictionary", async () => {
  const { loadLanguagePref, resolveLang, saveLanguagePref, t, isNonZhLang } = await import("../renderer/i18n");
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let saved: string | null = null;
  try {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
      getItem: () => saved,
      setItem: (_key: string, value: string) => { saved = value; },
    } });
    for (const [locale, expected] of [
      ["zh-TW", "zh-TW"], ["zh-HK", "zh-TW"], ["zh-MO", "zh-TW"], ["zh-Hant", "zh-TW"], ["zh-Hant-TW", "zh-TW"],
      ["zh-CN", "zh-CN"], ["zh", "zh-CN"], ["zh-Hans", "zh-CN"], ["zh-SG", "zh-CN"], ["en-US", "en-US"],
    ]) {
      Object.defineProperty(globalThis, "navigator", { configurable: true, value: { language: locale } });
      assert.equal(resolveLang("auto"), expected, locale);
    }
    saveLanguagePref("zh-TW");
    assert.equal(loadLanguagePref(), "zh-TW");
    assert.equal(resolveLang(), "zh-TW");
    assert.equal(isNonZhLang(), false);
    assert.equal(t("addAccount"), "新增帳號");
    assert.equal(t("settingsLangAuto"), "跟隨系統");
    assert.match(t("cmdLang"), /繁/);

    // The zh-TW dictionary is the converted zh-CN dictionary (regenerate it when adding keys).
    saveLanguagePref("zh-CN");
    const keys = ["navAccounts", "addAccount", "cmdBestQuota", "settingsLangDesc", "capEmpty", "lockWrong"] as const;
    for (const key of keys) {
      const zh = t(key, "zh-CN");
      const tw = t(key, "zh-TW");
      assert.equal(tw, translateZhToTw(zh), key);
      assert.equal(hasSimplified(tw), false, `${key}: ${tw}`);
    }
  } finally {
    if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
    else Reflect.deleteProperty(globalThis, "navigator");
    if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

test("zh-TW release notes prefer a Traditional section and otherwise convert the Chinese one", () => {
  assert.equal(
    pickLocalizedReleaseNotes("## 中文\n新增越南语界面\n## English\nVietnamese UI\n## 繁體中文\n新增越南語介面", "zh-TW"),
    "新增越南語介面",
  );
  assert.equal(pickLocalizedReleaseNotes("## 中文\n修复账号代理\n## English\nFix proxy", "zh-TW"), "修復帳號代理");
  assert.equal(pickLocalizedReleaseNotes("修复账号代理", "zh-TW"), "修復帳號代理");
});

test("zh-TW shared formatters return Traditional text built from the Chinese output", () => {
  const now = Date.UTC(2026, 11, 20, 12, 0, 0);
  assert.equal(formatVideoCooldownRemaining(now - 1000, "zh-TW", now), "已恢復");
  assert.equal(formatVideoCooldownRemaining(now + 5 * 3600 * 1000, "zh-TW", now), "5小時");
  assert.equal(formatDurationCompact(3 * 3600_000 + 20 * 60_000, "zh-TW"), "3小時20分");

  const acc = {
    id: "a1",
    alias: "主号",
    quotaPercent: 40,
    quotaText: null,
    quotaUpdatedAtMs: now - 10 * 60_000,
    quotaDetail: {
      planLabel: "周限额",
      planValue: "已使用 40%",
      planSubtext: "3小时20分后重置",
      planUsedPercent: 40,
      extraLabel: null,
      extraValue: null,
      extraSubtext: null,
      extraUsedPercent: null,
    },
  } as unknown as MuseAccountRecord;
  const tipZh = buildQuotaHoverTooltip(acc, "zh-CN", now);
  const tipTw = buildQuotaHoverTooltip(acc, "zh-TW", now);
  assert.equal(tipTw, translateZhToTw(tipZh));
  assert.equal(hasSimplified(tipTw), false, tipTw);

  const entry = { proxyKey: "http://a:1", ok: true, exitIp: "1.2.3.4", exitCountry: "US", latencyMs: 120, checkedAtMs: now - 15 * 60_000 };
  const badgeZh = formatProxyCheckBadge(entry, "zh-CN", now);
  const badgeTw = formatProxyCheckBadge(entry, "zh-TW", now);
  assert.equal(badgeTw.stale, badgeZh.stale);
  assert.equal(badgeTw.label, translateZhToTw(badgeZh.label));
  assert.equal(badgeTw.title, translateZhToTw(badgeZh.title));
});

test("zh-TW prompts sent to Muse are Traditional but never rewrite user-provided content", () => {
  const audit = buildAuditCapabilitiesPrompt("zh-TW");
  assert.equal(audit, translateZhToTw(buildAuditCapabilitiesPrompt("zh-CN")));
  assert.match(audit, /"kind": "skill"/);
  assert.equal(hasSimplified(audit), false);

  const userContent = "这是用户自己写的内容：账号设置";
  const wrapped = wrapGroupMemoryIsolationPrompt(userContent, "zh-TW");
  assert.ok(wrapped.startsWith("【記憶隔離"));
  assert.equal(hasSimplified(wrapped.slice(0, wrapped.length - userContent.length)), false);
  assert.ok(wrapped.endsWith(userContent));

  const batch = buildBatchImportCapabilitiesPrompt(
    [{ id: "s1", kind: "skill", name: "简报助手", description: "生成简报", content: "按步骤输出报告" } as never],
    "zh-TW",
  );
  assert.ok(batch.startsWith("請在目前帳號環境中"));
  assert.ok(batch.includes("简报助手") && batch.includes("按步骤输出报告"));
});

test("zh-TW prompt text asks Muse for Traditional Chinese; UI labels keep 簡體中文", () => {
  assert.equal(translateZhPromptToTw("统一使用简体中文回复；直接给结论。"), "統一使用繁體中文回覆；直接給結論。");
  assert.equal(
    translateZhPromptToTw("请将以下内容自然地道地翻译成英文（若为英文则译为简体中文）："),
    "請將以下內容自然地道地翻譯成英文（若為英文則譯為繁體中文）：",
  );
  assert.equal(translateZhToTw("简体中文"), "簡體中文");
});

test("mobile PWA language follows the phone and remembers a manual choice", () => {
  assert.equal(resolveMobileLang("auto", ["zh-TW", "en-US"]), "zh-TW");
  assert.equal(resolveMobileLang("auto", ["zh-Hant-TW"]), "zh-TW");
  assert.equal(resolveMobileLang("auto", ["en-US", "zh-HK"]), "zh-TW");
  assert.equal(resolveMobileLang("auto", ["zh-MO"]), "zh-TW");
  assert.equal(resolveMobileLang("auto", ["zh-CN", "zh-TW"]), "zh-CN");
  assert.equal(resolveMobileLang("auto", ["zh-Hans-HK"]), "zh-CN");
  assert.equal(resolveMobileLang("auto", ["zh"]), "zh-CN");
  assert.equal(resolveMobileLang("auto", ["en-US"]), "zh-CN");
  assert.equal(resolveMobileLang("auto", []), "zh-CN");
  assert.equal(resolveMobileLang("zh-TW", ["zh-CN"]), "zh-TW");
  assert.equal(resolveMobileLang("zh-CN", ["zh-TW"]), "zh-CN");

  const store = new Map<string, string>();
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  assert.equal(loadMobileLangPref(storage), "auto");
  saveMobileLangPref(storage, "zh-TW");
  assert.equal(store.get(MOBILE_LANG_KEY), "zh-TW");
  assert.equal(loadMobileLangPref(storage), "zh-TW");
  saveMobileLangPref(storage, "auto");
  assert.equal(store.has(MOBILE_LANG_KEY), false);
  store.set(MOBILE_LANG_KEY, "fr-FR");
  assert.equal(loadMobileLangPref(storage), "auto");
  assert.equal(loadMobileLangPref({ getItem: () => { throw new Error("blocked"); } }), "auto");
  assert.equal(loadMobileLangPref(null), "auto");
});

test("mobile group bubbles keep member replies original but translate Muse Switcher's own text", () => {
  // A member reply is content: kept as written (rendered inside data-no-i18n).
  assert.deepEqual(groupBubbleBody({ content: "这是成员的回复", status: "done" }), { text: "这是成员的回复", isSystemText: false });
  assert.deepEqual(groupBubbleBody({ content: "部分回复", status: "error", error: "等待回复超时" }), { text: "部分回复", isSystemText: false });
  // No reply yet: the error or the pending placeholder is UI text and follows the UI language.
  const timeout = groupBubbleBody({ content: "", status: "error", error: "等待回复超时" });
  assert.deepEqual(timeout, { text: "等待回复超时", isSystemText: true });
  assert.equal(translateZhToTw(timeout.text), "等待回覆逾時");
  const pending = groupBubbleBody({ content: "", status: "pending" });
  assert.deepEqual(pending, { text: GROUP_PENDING_PLACEHOLDER, isSystemText: true });
  assert.equal(translateZhToTw(pending.text), "等待回應…");
  assert.deepEqual(groupBubbleBody({ content: "", status: "streaming" }), { text: "", isSystemText: false });
});
