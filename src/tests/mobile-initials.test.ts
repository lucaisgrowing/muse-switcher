import assert from "node:assert/strict";
import test from "node:test";
import { initials } from "../mobile/initials";

test("mobile initials keep the first Unicode code point intact", () => {
  assert.equal(initials("😀 Smith"), "😀");
  assert.equal(initials("  🚀 Pilot  "), "🚀");
  assert.equal(initials("𐐨 name"), "𐐀");
  assert.equal(initials("👩‍💻 Engineer"), "👩");
});

test("mobile initials retain existing text and fallback behavior", () => {
  assert.equal(initials("smith"), "S");
  assert.equal(initials(" Émile"), "É");
  assert.equal(initials("ßeta"), "SS");
  assert.equal(initials("e\u0301"), "E");
  assert.equal(initials("x😀"), "X");
  assert.equal(initials(""), "M");
  assert.equal(initials("   "), "");
  assert.equal(initials("-999999"), "-");
  assert.equal(initials("1000000"), "1");
  assert.equal(initials("x".repeat(100_000)), "X");
});
