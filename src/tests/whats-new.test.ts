import test from "node:test";
import assert from "node:assert/strict";
import {
  getLatestWhatsNew,
  getWhatsNewForVersion,
  normalizeVersionTag,
  shouldAutoShowWhatsNew,
} from "../shared/whats-new";

test("whats-new matches normalized version tags and shows once per release", () => {
  assert.equal(normalizeVersionTag("v1.9.3"), "1.9.3");
  assert.equal(normalizeVersionTag(" 1.9.3 "), "1.9.3");

  const entry = getWhatsNewForVersion("v1.9.3");
  assert.ok(entry);
  assert.equal(entry!.version, "1.9.3");
  assert.ok(entry!.items.length >= 3);

  assert.equal(shouldAutoShowWhatsNew("1.9.3", null), true);
  assert.equal(shouldAutoShowWhatsNew("v1.9.3", "1.9.2"), true);
  assert.equal(shouldAutoShowWhatsNew("1.9.3", "1.9.3"), false);
  assert.equal(shouldAutoShowWhatsNew("1.9.3", "v1.9.3"), false);
  assert.equal(shouldAutoShowWhatsNew("9.9.9", null), false);

  assert.equal(getLatestWhatsNew().version, "1.9.15");
  assert.equal(shouldAutoShowWhatsNew("1.9.15", "1.9.14"), true);
  assert.equal(shouldAutoShowWhatsNew("1.9.15", "v1.9.15"), false);
  assert.equal(shouldAutoShowWhatsNew("1.9.14", "1.9.13"), true);
  assert.equal(shouldAutoShowWhatsNew("1.9.14", "v1.9.14"), false);
  assert.equal(shouldAutoShowWhatsNew("1.9.13", "1.9.12"), true);
  assert.equal(shouldAutoShowWhatsNew("1.9.13", "v1.9.13"), false);
  assert.equal(shouldAutoShowWhatsNew("1.9.12", "1.9.11"), true);
  assert.equal(shouldAutoShowWhatsNew("1.9.12", "v1.9.12"), false);
  assert.equal(shouldAutoShowWhatsNew("1.9.11", "1.9.10"), true);
  assert.equal(shouldAutoShowWhatsNew("1.9.11", "v1.9.11"), false);
  assert.equal(shouldAutoShowWhatsNew("1.9.10", "1.9.9"), true);
  assert.equal(shouldAutoShowWhatsNew("1.9.10", "v1.9.10"), false);
  assert.equal(shouldAutoShowWhatsNew("1.9.9", "1.9.8"), true);
  assert.equal(shouldAutoShowWhatsNew("1.9.9", "v1.9.9"), false);
  assert.equal(shouldAutoShowWhatsNew("1.9.8", "1.9.7"), true);
  assert.equal(shouldAutoShowWhatsNew("1.9.8", "v1.9.8"), false);
  assert.equal(shouldAutoShowWhatsNew("1.9.6", "1.9.5"), true);
  assert.equal(shouldAutoShowWhatsNew("1.9.6", "v1.9.6"), false);
  assert.equal(shouldAutoShowWhatsNew("1.9.5", "1.9.4"), true);
  assert.equal(shouldAutoShowWhatsNew("1.9.5", "v1.9.5"), false);
  assert.equal(shouldAutoShowWhatsNew("1.9.4", "1.9.3"), true);
  assert.equal(shouldAutoShowWhatsNew("1.9.4", "v1.9.4"), false);
});
