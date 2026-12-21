export const DEFAULT_MCP_GATEWAY_PORT = 18422;

export interface McpGatewayStatus {
  enabled: boolean;
  running: boolean;
  port: number;
  endpointUrl: string;
  token: string;
  requestsHandled: number;
  lastError?: string | null;
}

export function normalizeMcpGatewayPort(port: unknown): number {
  const n = Math.floor(Number(port));
  if (!Number.isFinite(n) || n < 1024 || n > 65535) return DEFAULT_MCP_GATEWAY_PORT;
  return n;
}

export function maskMcpGatewayToken(token: string): string {
  const t = String(token || "").trim();
  if (t.length <= 8) return t ? "••••••••" : "";
  return `${t.slice(0, 4)}••••••••${t.slice(-4)}`;
}

export function buildClaudeCodeMcpCommand(port: number, token: string): string {
  const p = normalizeMcpGatewayPort(port);
  const url = `http://127.0.0.1:${p}/mcp`;
  return `claude mcp add --transport http muse-switcher "${url}" --header "Authorization: Bearer ${token}"`;
}

export function buildCursorMcpJson(port: number, token: string): string {
  const p = normalizeMcpGatewayPort(port);
  return JSON.stringify(
    {
      mcpServers: {
        "muse-switcher": {
          url: `http://127.0.0.1:${p}/mcp`,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2
  );
}

export function buildCodexMcpToml(port: number, token: string): string {
  const p = normalizeMcpGatewayPort(port);
  return [
    "[mcp_servers.muse_switcher]",
    `url = "http://127.0.0.1:${p}/mcp"`,
    `http_headers = { Authorization = "Bearer ${token}" }`,
  ].join("\n");
}
