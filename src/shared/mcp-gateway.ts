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

export interface MuseLinkDetectResult {
  installed: boolean;
  running: boolean;
  appPath?: string;
  repoUrl: string;
}

export interface WarmupAccountItem {
  id: string;
  alias: string;
  ready: boolean;
  botState?: string;
}

export interface WarmupAccountsResult {
  ok: boolean;
  warmedCount: number;
  accounts: WarmupAccountItem[];
  error?: string;
}

export interface MuseLinkAccountBinding {
  accountId: string;
  connectorUrl: string;
  tokenHint: string;
  updatedAt: number;
}

export const MUSELINK_REPO_URL = "https://github.com/Aenvo/MuseLink";
const MUSELINK_BINDINGS_KEY = "muse_muselink_bindings_v1";

export function normalizeMuseLinkConnectorUrl(raw: string): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    return u.toString();
  } catch {
    return "";
  }
}

export function loadMuseLinkBindings(): Record<string, MuseLinkAccountBinding> {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(MUSELINK_BINDINGS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, MuseLinkAccountBinding> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (!v || typeof v !== "object") continue;
      const obj = v as Record<string, unknown>;
      const accountId = String(obj.accountId || k).trim();
      const connectorUrl = normalizeMuseLinkConnectorUrl(String(obj.connectorUrl || ""));
      const tokenHint = String(obj.tokenHint || "").trim().slice(0, 128);
      if (!accountId || (!connectorUrl && !tokenHint)) continue;
      out[accountId] = {
        accountId,
        connectorUrl,
        tokenHint,
        updatedAt: Number(obj.updatedAt) || Date.now(),
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function saveMuseLinkBinding(
  accountId: string,
  connectorUrl: string,
  tokenHint: string
): Record<string, MuseLinkAccountBinding> {
  const id = String(accountId || "").trim();
  const map = loadMuseLinkBindings();
  if (!id) return map;
  const cleanUrl = normalizeMuseLinkConnectorUrl(connectorUrl);
  const cleanHint = String(tokenHint || "").trim().slice(0, 128);
  if (!cleanUrl && !cleanHint) {
    delete map[id];
  } else {
    map[id] = {
      accountId: id,
      connectorUrl: cleanUrl,
      tokenHint: cleanHint,
      updatedAt: Date.now(),
    };
  }
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(MUSELINK_BINDINGS_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore storage quota errors
  }
  return map;
}

export function deleteMuseLinkBinding(accountId: string): Record<string, MuseLinkAccountBinding> {
  return saveMuseLinkBinding(accountId, "", "");
}
