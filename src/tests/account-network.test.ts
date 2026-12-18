import assert from "node:assert/strict";
import test from "node:test";
import {
  COMMON_TIMEZONE_PRESETS,
  LOCAL_PROXY_PRESETS,
  normalizeProxyInput,
} from "../shared/account-network";

test("normalizeProxyInput preserves full proxy URLs including ?front chains", () => {
  assert.equal(normalizeProxyInput(""), "");
  assert.equal(normalizeProxyInput("  http://127.0.0.1:7890  "), "http://127.0.0.1:7890");
  assert.equal(
    normalizeProxyInput("socks5://u:p@proxy.example.com:8001?front=127.0.0.1:10808"),
    "socks5://u:p@proxy.example.com:8001?front=127.0.0.1:10808"
  );
});

test("normalizeProxyInput converts shorthand host:port:user:pass, user:pass@host:port, and host:port", () => {
  assert.equal(
    normalizeProxyInput("1.2.3.4:1080:alice:p@ss:123"),
    "socks5://alice:p%40ss%3A123@1.2.3.4:1080"
  );
  assert.equal(
    normalizeProxyInput("alice:p@ss@proxy.example.com:9000"),
    "socks5://alice:p%40ss@proxy.example.com:9000"
  );
  assert.equal(normalizeProxyInput("127.0.0.1:7890"), "http://127.0.0.1:7890");
  // Out-of-range port left untouched so backend validation reports error
  assert.equal(normalizeProxyInput("127.0.0.1:99999"), "127.0.0.1:99999");
});

test("COMMON_TIMEZONE_PRESETS and LOCAL_PROXY_PRESETS have valid unique entries", () => {
  const tzVals = new Set(COMMON_TIMEZONE_PRESETS.map((z) => z.value));
  assert.equal(tzVals.size, COMMON_TIMEZONE_PRESETS.length);
  assert.ok(tzVals.has(""));
  assert.ok(tzVals.has("America/Los_Angeles"));
  assert.ok(tzVals.has("Asia/Shanghai"));
  assert.ok(tzVals.has("UTC"));
  assert.ok(LOCAL_PROXY_PRESETS.length >= 5);
});
