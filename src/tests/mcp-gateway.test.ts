import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_MCP_GATEWAY_PORT,
  normalizeMcpGatewayPort,
  maskMcpGatewayToken,
  normalizeMuseLinkConnectorUrl,
  loadMuseLinkBindings,
  saveMuseLinkBinding,
  deleteMuseLinkBinding,
} from "../shared/mcp-gateway";

function installMockStorage(): void {
  const store: Record<string, string> = {};
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = String(v);
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      for (const k of Object.keys(store)) delete store[k];
    },
    key: (i: number) => Object.keys(store)[i] ?? null,
    get length() {
      return Object.keys(store).length;
    },
  };
}

test("mcp-gateway normalizes ports and masks tokens safely", () => {
  assert.equal(normalizeMcpGatewayPort(18422), 18422);
  assert.equal(normalizeMcpGatewayPort(80), DEFAULT_MCP_GATEWAY_PORT);
  assert.equal(normalizeMcpGatewayPort(99999), DEFAULT_MCP_GATEWAY_PORT);
  assert.equal(normalizeMcpGatewayPort("bad"), DEFAULT_MCP_GATEWAY_PORT);

  assert.equal(maskMcpGatewayToken("abcdef1234567890"), "abcd••••••••7890");
  assert.equal(maskMcpGatewayToken("short"), "••••••••");
  assert.equal(maskMcpGatewayToken(""), "");
});

test("muselink validates connector URLs and persists per-account bindings", () => {
  installMockStorage();
  assert.equal(
    normalizeMuseLinkConnectorUrl("https://my-pc.ts.net/agent/v1"),
    "https://my-pc.ts.net/agent/v1"
  );
  assert.equal(normalizeMuseLinkConnectorUrl("javascript:alert(1)"), "");
  assert.equal(normalizeMuseLinkConnectorUrl("file:///etc/passwd"), "");

  saveMuseLinkBinding("acc-1", "https://my-pc.ts.net/agent/v1", "tok_hint_01");
  const loaded = loadMuseLinkBindings();
  assert.equal(loaded["acc-1"]?.connectorUrl, "https://my-pc.ts.net/agent/v1");
  assert.equal(loaded["acc-1"]?.tokenHint, "tok_hint_01");

  deleteMuseLinkBinding("acc-1");
  assert.equal(loadMuseLinkBindings()["acc-1"], undefined);
});
