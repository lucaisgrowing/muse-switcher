import assert from "node:assert/strict";
import test from "node:test";
import {
  deriveSpaceTitle,
  normalizeMuseSpaceUrl,
  removeSharedSpaceBookmark,
  upsertSharedSpaceBookmark,
} from "../shared/shared-spaces";

test("shared-spaces normalizes valid muse.ai URLs and rejects external/non-HTTPS URLs", () => {
  assert.equal(normalizeMuseSpaceUrl("https://muse.ai/spaces/trip-plan"), "https://muse.ai/spaces/trip-plan");
  assert.equal(normalizeMuseSpaceUrl("  https://app.muse.ai/spaces/abc  "), "https://app.muse.ai/spaces/abc");
  assert.equal(normalizeMuseSpaceUrl("http://muse.ai/spaces/insecure"), null);
  assert.equal(normalizeMuseSpaceUrl("https://evil-muse.ai/spaces/phish"), null);
  assert.equal(normalizeMuseSpaceUrl("javascript:alert(1)"), null);
});

test("shared-spaces derives titles, deduplicates by URL, and removes entries cleanly", () => {
  assert.equal(deriveSpaceTitle("https://muse.ai/spaces/launch-roadmap"), "Space · launch-roadmap");
  assert.equal(deriveSpaceTitle("https://muse.ai/spaces/x", "  产品发布看板  "), "产品发布看板");

  const list1 = upsertSharedSpaceBookmark([], {
    url: "https://muse.ai/spaces/demo-1",
    title: "Demo 1",
    sourceAccountId: "acc-a",
    nowMs: 1000,
  });
  assert.equal(list1.length, 1);

  const list2 = upsertSharedSpaceBookmark(list1, {
    url: "https://muse.ai/spaces/demo-1",
    title: "Demo 1 Updated",
    nowMs: 2000,
  });
  assert.equal(list2.length, 1);
  assert.equal(list2[0].title, "Demo 1 Updated");
  assert.equal(list2[0].sourceAccountId, "acc-a");

  const list3 = removeSharedSpaceBookmark(list2, list2[0].id);
  assert.equal(list3.length, 0);
});
