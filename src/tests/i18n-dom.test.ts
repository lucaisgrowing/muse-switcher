import assert from "node:assert/strict";
import test from "node:test";
import { translateZhToEn, translateZhToKo } from "../renderer/i18n-dom";

test("translateZhToEn translates core Settings, Sidebar, and dynamic quota strings", () => {
  assert.equal(translateZhToEn("软件更新与自动升级"), "Software Updates");
  assert.equal(translateZhToEn("检查更新"), "Check for Updates");
  assert.equal(translateZhToEn("常规与保活"), "General & Memory");
  assert.equal(translateZhToEn("释放内存"), "Free RAM");
  assert.equal(translateZhToEn("剩余 77 天"), "77d left");
  assert.equal(translateZhToEn("已使用 100%"), "100% used");
  assert.equal(translateZhToEn("3 账号 · 2 已预热"), "3 accounts · 2 warm");
  assert.equal(translateZhToEn("已释放 2 个后台容器内存"), "Freed 2 background WebView(s)");
  assert.equal(translateZhToEn("Jenny"), "Jenny");
  assert.equal(translateZhToEn("Muse Switcher"), "Muse Switcher");
});

test("translateZhToKo translates core Settings, Sidebar, and dynamic quota strings", () => {
  assert.equal(translateZhToKo("软件更新与自动升级"), "소프트웨어 업데이트");
  assert.equal(translateZhToKo("检查更新"), "업데이트 확인");
  assert.equal(translateZhToKo("剩余 77 天"), "77일 남음");
  assert.equal(translateZhToKo("3 账号 · 2 已预热"), "3개 계정 · 2개 준비됨");
  assert.equal(translateZhToKo("前往收割 →"), "계정에서 확인하기 →");
});