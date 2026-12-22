import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_MCP_GATEWAY_PORT,
  normalizeMcpGatewayPort,
  maskMcpGatewayToken,
  buildClaudeCodeMcpCommand,
  buildCursorMcpJson,
  buildCodexMcpToml,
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

test("mcp-gateway normalizes ports, masks tokens, and generates CLI client configs", () => {
  assert.equal(normalizeMcpGatewayPort(18422), 18422);
  assert.equal(normalizeMcpGatewayPort(80), DEFAULT_MCP_GATEWAY_PORT);
  assert.equal(normalizeMcpGatewayPort(99999), DEFAULT_MCP_GATEWAY_PORT);
  assert.equal(normalizeMcpGatewayPort("bad"), DEFAULT_MCP_GATEWAY_PORT);

  assert.equal(maskMcpGatewayToken("abcdef1234567890"), "abcd••••••••7890");
  assert.equal(maskMcpGatewayToken("short"), "••••••••");
  assert.equal(maskMcpGatewayToken(""), "");

  const claudeCmd = buildClaudeCodeMcpCommand(18422, "tok_1234567890ab");
  assert.ok(claudeCmd.includes("http://127.0.0.1:18422/mcp"));
  assert.ok(claudeCmd.includes("Bearer tok_1234567890ab"));

  const cursorObj = JSON.parse(buildCursorMcpJson(18422, "tok_1234567890ab"));
  assert.equal(cursorObj.mcpServers["muse-switcher"].url, "http://127.0.0.1:18422/mcp");
  assert.equal(cursorObj.mcpServers["muse-switcher"].headers.Authorization, "Bearer tok_1234567890ab");

  const codexToml = buildCodexMcpToml(18422, "tok_1234567890ab");
  assert.ok(codexToml.includes("[mcp_servers.muse_switcher]"));
  assert.ok(codexToml.includes('url = "http://127.0.0.1:18422/mcp"'));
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
  expectBinding(loaded["acc-1"], "https://my-pc.ts.net/agent/v1", "tok_hint_01");

  deleteMuseLinkBinding("acc-1");
  assert.equal(loadMuseLinkBindings()["acc-1"], undefined);
});

function expectBinding(
  b: { connectorUrl: string; tokenHint: string } | undefined,
  url: string,
  hint: string
): void {
  assert.ok(b);
  assert.equal(b.connectorUrl, url);
  assert.equal(b.tokenHint, hint);
}
