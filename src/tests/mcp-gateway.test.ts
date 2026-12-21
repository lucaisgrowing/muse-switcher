import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_MCP_GATEWAY_PORT,
  normalizeMcpGatewayPort,
  maskMcpGatewayToken,
  buildClaudeCodeMcpCommand,
  buildCursorMcpJson,
  buildCodexMcpToml,
} from "../shared/mcp-gateway.js";

test("mcp-gateway normalizes ports, masks tokens, and builds valid client configs", () => {
  assert.equal(normalizeMcpGatewayPort(18422), 18422);
  assert.equal(normalizeMcpGatewayPort(80), DEFAULT_MCP_GATEWAY_PORT);
  assert.equal(normalizeMcpGatewayPort(99999), DEFAULT_MCP_GATEWAY_PORT);
  assert.equal(normalizeMcpGatewayPort("bad"), DEFAULT_MCP_GATEWAY_PORT);

  assert.equal(maskMcpGatewayToken("abcd12345678wxyz"), "abcd••••••••wxyz");
  assert.equal(maskMcpGatewayToken("short"), "••••••••");

  const cli = buildClaudeCodeMcpCommand(18422, "tok_abc");
  assert.ok(cli.includes("http://127.0.0.1:18422/mcp"));
  assert.ok(cli.includes("Bearer tok_abc"));

  const cursor = JSON.parse(buildCursorMcpJson(18422, "tok_abc"));
  assert.equal(cursor.mcpServers["muse-switcher"].url, "http://127.0.0.1:18422/mcp");
  assert.equal(cursor.mcpServers["muse-switcher"].headers.Authorization, "Bearer tok_abc");

  const codex = buildCodexMcpToml(18422, "tok_abc");
  assert.ok(codex.includes("[mcp_servers.muse_switcher]"));
  assert.ok(codex.includes("http://127.0.0.1:18422/mcp"));
});
