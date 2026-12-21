import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_QUICK_SEND_HOTKEY,
  normalizeGlobalHotkey,
  formatHotkeyDisplay,
  hotkeyFromKeyboardEvent,
  matchesGlobalHotkeyEvent,
} from "../shared/hotkeys.js";

test("hotkeys normalize, reject forbidden combos, and format per OS", () => {
  assert.equal(normalizeGlobalHotkey("option+shift+m"), "Alt+Shift+M");
  assert.equal(normalizeGlobalHotkey("cmd+shift+k"), "Shift+Meta+K");
  assert.equal(normalizeGlobalHotkey("ctrl+space"), "Ctrl+Space");
  assert.equal(normalizeGlobalHotkey("Shift+M"), null); // requires primary modifier
  assert.equal(normalizeGlobalHotkey("Meta+Shift+Q"), null); // macOS logout
  assert.equal(normalizeGlobalHotkey("Alt+F4"), null); // Windows close

  assert.equal(formatHotkeyDisplay(DEFAULT_QUICK_SEND_HOTKEY, true), "⌥⇧M");
  assert.equal(formatHotkeyDisplay(DEFAULT_QUICK_SEND_HOTKEY, false), "Alt+Shift+M");

  const ev = { ctrlKey: false, altKey: true, shiftKey: true, metaKey: false, code: "KeyM", key: "M" };
  assert.equal(hotkeyFromKeyboardEvent(ev), "Alt+Shift+M");
  assert.equal(matchesGlobalHotkeyEvent(ev, "Alt+Shift+M"), true);
  assert.equal(matchesGlobalHotkeyEvent(ev, "Ctrl+Shift+M"), false);
});
