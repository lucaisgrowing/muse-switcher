import { test } from "node:test";
import assert from "node:assert/strict";

import {
  loadMobileLangPref,
  MOBILE_LANG_KEY,
  resolveMobileLang,
  saveMobileLangPref,
} from "../mobile/lang";
import {
  MOBILE_EXACT_PHRASES_ID,
  MOBILE_REGEX_RULES_ID,
  translateMobileZhToId,
} from "../mobile/i18n-dom-id-mobile";

const CJK_RE = /[\u3400-\u9fff]/;

function createMapStorage(): Map<string, string> {
  return new Map<string, string>();
}

function makeStorageMock(initial: Map<string, string> = createMapStorage()) {
  const store = initial;
  return {
    getItem(key: string): string | null {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string): void {
      store.set(key, value);
    },
    removeItem(key: string): void {
      store.delete(key);
    },
    clear(): void {
      store.clear();
    },
    key(index: number): string | null {
      return Array.from(store.keys())[index] ?? null;
    },
    get length(): number {
      return store.size;
    },
  };
}

function assertNoCjk(value: string): void {
  assert.equal(
    CJK_RE.test(value),
    false,
    `Expected no CJK characters in: ${JSON.stringify(value)}`,
  );
}

function assertNoCjkExceptLanguageLabels(value: string): void {
  if (value === "简体中文" || value === "繁體中文") {
    return;
  }
  assertNoCjk(value);
}

test("mobile PWA language resolves id-ID and legacy in-ID and persists manual selection", () => {
  assert.equal(resolveMobileLang("auto", ["id-ID", "en-US"]), "id-ID");
  assert.equal(resolveMobileLang("auto", ["in-ID"]), "id-ID");
  assert.equal(resolveMobileLang("auto", ["en-US", "id"]), "id-ID");
  assert.equal(resolveMobileLang("auto", ["id-ID", "zh-TW"]), "id-ID");
  assert.equal(resolveMobileLang("auto", ["zh-CN", "id-ID"]), "zh-CN");
  assert.equal(resolveMobileLang("auto", ["zh-TW", "id-ID"]), "zh-TW");
  assert.equal(resolveMobileLang("id-ID", ["zh-CN"]), "id-ID");
  assert.equal(resolveMobileLang("zh-CN", ["id-ID"]), "zh-CN");

  const storage = makeStorageMock();

  saveMobileLangPref(storage as unknown as Storage, "id-ID");
  assert.equal(loadMobileLangPref(storage as unknown as Storage), "id-ID");
  assert.equal(storage.getItem(MOBILE_LANG_KEY), "id-ID");

  saveMobileLangPref(storage as unknown as Storage, "auto");
  assert.equal(loadMobileLangPref(storage as unknown as Storage), "auto");
  assert.equal(storage.getItem(MOBILE_LANG_KEY), null);

  saveMobileLangPref(storage as unknown as Storage, "zh-CN");
  assert.equal(loadMobileLangPref(storage as unknown as Storage), "zh-CN");
});

test("mobile Indonesian translation covers exact strings, regex templates, and special characters", () => {
  assert.ok(Object.keys(MOBILE_EXACT_PHRASES_ID).length >= 100);
  assert.ok(MOBILE_REGEX_RULES_ID.length >= 10);

  const requiredTranslations: string[] = [
    "Muse Switcher · 手机互联",
    "当前会话暂无消息，直接发一条消息开始吧",
    "↻ 重新同步历史记录",
    "已解除配对",
    "跟随系统",
    "配对令牌已失效，请在电脑端重新扫码配对",
    "基础满 · 额外 25%",
    "已用 40%",
    "请求失败 (502)",
  ];

  for (const source of requiredTranslations) {
    const translated = translateMobileZhToId(source);
    assertNoCjk(translated);
    assert.ok(translated.length > 0, `Expected translation for ${source}`);
  }

  assert.match(translateMobileZhToId("基础满 · 额外 25%"), /25/);
  assert.match(translateMobileZhToId("已用 40%"), /40/);
  assert.match(translateMobileZhToId("请求失败 (502)"), /502/);

  const specialCases = [
    "已用 40%",
    "基础满 · 额外 25%",
    "请求失败 (502)",
    "Muse Switcher · 手机互联",
    "↻ 重新同步历史记录",
  ];

  for (const source of specialCases) {
    const translated = translateMobileZhToId(source);
    assertNoCjk(translated);
    assert.ok(translated.length > 0);
  }

  for (const [source, value] of Object.entries(MOBILE_EXACT_PHRASES_ID)) {
    assert.equal(typeof value, "string");
    assert.ok(value.trim().length > 0, `Empty translation for ${source}`);
    assertNoCjkExceptLanguageLabels(value);
  }

  for (const [pattern, replacement] of MOBILE_REGEX_RULES_ID) {
    assert.ok(pattern instanceof RegExp);
    assert.equal(typeof replacement, "string");
    assert.ok(replacement.trim().length > 0, `Empty regex replacement for ${pattern}`);
    assertNoCjkExceptLanguageLabels(replacement);
  }

  const dollarBackreferenceSource = "已用 40%";
  const dollarBackreferenceResult = translateMobileZhToId(dollarBackreferenceSource);
  assertNoCjk(dollarBackreferenceResult);
  assert.match(dollarBackreferenceResult, /40/);

  const backslashGroupSource = "请求失败 (502)";
  const backslashGroupResult = translateMobileZhToId(backslashGroupSource);
  assertNoCjk(backslashGroupResult);
  assert.match(backslashGroupResult, /502/);
});

test("mobile Indonesian exact table has zero empty or untranslated CJK values", () => {
  for (const [source, value] of Object.entries(MOBILE_EXACT_PHRASES_ID)) {
    assert.equal(typeof value, "string");
    assert.ok(
      value.trim().length > 0,
      `Expected non-empty translation for ${JSON.stringify(source)}`,
    );
    assertNoCjkExceptLanguageLabels(value);
  }

  for (const [pattern, replacement] of MOBILE_REGEX_RULES_ID) {
    assert.ok(pattern instanceof RegExp);
    assert.equal(typeof replacement, "string");
    assert.ok(
      replacement.trim().length > 0,
      `Expected non-empty replacement for ${String(pattern)}`,
    );
    assertNoCjkExceptLanguageLabels(replacement);
  }
});
