import type { ResolvedLang, SharedCapabilityItem } from "../shared/types";
import { translateZhToTw } from "../shared/zh-tw.js";

/** zh-TW sends the Chinese instructions in Traditional; user-provided content is never converted. */
function zhFor(lang: ResolvedLang, text: string): string {
  return lang === "zh-TW" ? translateZhToTw(text) : text;
}

export function buildAuditCapabilitiesPrompt(lang: ResolvedLang): string {
  if (lang === "en-US" || lang === "ko-KR" || lang === "ru-RU" || lang === "vi-VN" || lang === "id-ID") {
    return [
      "Please list all custom Skills (SKILL.md workflows) and custom MCP servers / Connectors currently configured in your account environment.",
      "Exclude built-in platform defaults, and NEVER output any API keys, tokens, cookies, passwords, or secrets.",
      "Reply ONLY with a single ```json code block containing a JSON array:",
      "```json",
      "[",
      "  {",
      '    "kind": "skill",',
      '    "name": "Skill Name",',
      '    "description": "One-line purpose",',
      '    "content": "Full SKILL.md or core instructions"',
      "  },",
      "  {",
      '    "kind": "mcp",',
      '    "name": "MCP / Connector Name",',
      '    "description": "One-line purpose",',
      '    "mcpUrl": "https://... (omit for local stdio tools)",',
      '    "mcpTransport": "streamable-http | sse | stdio",',
      '    "mcpCommand": "Install or launch command for local stdio tools"',
      "  }",
      "]",
      "```",
      "If none are installed, return `[]`.",
    ].join("\n");
  }
  return zhFor(lang, [
    "请盘点你当前账号环境下已安装或配置的全部自定义 Skill（技能文档）以及自定义 MCP / Connector 服务。",
    "不要包含官方默认能力，也绝不要输出任何 API Key、Token、Cookie、密码等敏感凭证。",
    "请严格仅用一个 ```json 代码块输出 JSON 数组：",
    "```json",
    "[",
    "  {",
    '    "kind": "skill",',
    '    "name": "技能名称",',
    '    "description": "一句话用途说明",',
    '    "content": "完整的 SKILL.md 或核心步骤指令"',
    "  },",
    "  {",
    '    "kind": "mcp",',
    '    "name": "MCP / Connector 名称",',
    '    "description": "一句话用途说明",',
    '    "mcpUrl": "远程服务填 https://...，本地工具留空",',
    '    "mcpTransport": "streamable-http | sse | stdio",',
    '    "mcpCommand": "本地 stdio 工具的安装或启动命令（远程留空）"',
    "  }",
    "]",
    "```",
    "若当前没有自定义 Skill 或 MCP，直接输出 `[]`。",
  ].join("\n"));
}

export function parseCapabilitiesReply(
  rawText: string,
  sourceAccountId: string,
  sourceAccountAlias: string
): SharedCapabilityItem[] {
  const trimmed = String(rawText || "").trim();
  if (!trimmed) return [];
  let candidate = "";
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    candidate = fenced[1].trim();
  } else {
    const s = trimmed.indexOf("[");
    const e = trimmed.lastIndexOf("]");
    if (s !== -1 && e > s) candidate = trimmed.slice(s, e + 1);
  }
  if (!candidate) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const now = Date.now();
  const out: SharedCapabilityItem[] = [];
  const seen = new Set<string>();
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const rawKind = String(rec.kind || "").toLowerCase();
    const kind: "skill" | "mcp" =
      rawKind === "mcp" || rec.mcpUrl || rec.mcpCommand ? "mcp" : "skill";
    const name = String(rec.name || "").trim().slice(0, 80);
    if (!name) continue;
    const key = `${kind}:${name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: `cap-${kind}-${name.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-").slice(0, 32)}-${now.toString(36)}`,
      kind,
      name,
      description: String(rec.description || "").trim().slice(0, 200),
      content: String(rec.content || rec.skillContent || "").trim().slice(0, 6000) || undefined,
      mcpUrl: String(rec.mcpUrl || "").trim().slice(0, 300) || undefined,
      mcpTransport: String(rec.mcpTransport || "").trim().slice(0, 40) || undefined,
      mcpCommand: String(rec.mcpCommand || "").trim().slice(0, 300) || undefined,
      sourceAccountId,
      sourceAccountAlias,
      syncedAccountIds: [sourceAccountId],
      updatedAtMs: now,
    });
  }
  return out;
}

export function buildBatchImportCapabilitiesPrompt(
  items: SharedCapabilityItem[],
  lang: ResolvedLang
): string {
  const blocks = items.map((it, i) => {
    if (it.kind === "mcp") {
      const lines = [`${i + 1}. [MCP] ${it.name}`];
      if (it.description) lines.push(`   Description: ${it.description}`);
      if (it.mcpUrl) lines.push(`   URL: ${it.mcpUrl}`);
      if (it.mcpTransport) lines.push(`   Transport: ${it.mcpTransport}`);
      if (it.mcpCommand) lines.push(`   Command: ${it.mcpCommand}`);
      return lines.join("\n");
    }
    return [
      `${i + 1}. [Skill] ${it.name}`,
      it.description ? `   Description: ${it.description}` : "",
      it.content ? `   Content:\n${it.content}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  });

  if (lang === "en-US" || lang === "ko-KR" || lang === "ru-RU" || lang === "vi-VN" || lang === "id-ID") {
    return [
      "Please install or register the following custom Skills and MCP/Connector tools in your environment so this account has the same capabilities. Confirm once each item is set up (skip any already installed):",
      "",
      blocks.join("\n\n"),
    ].join("\n");
  }
  return [
    zhFor(lang, "请在当前账号环境中依次安装或配置以下自定义 Skill 与 MCP/Connector 能力，使本账号具备相同工作流（已存在的跳过即可），完成后给我一个简短清单确认："),
    "",
    blocks.join("\n\n"),
  ].join("\n");
}

export function wrapGroupMemoryIsolationPrompt(content: string, lang: ResolvedLang): string {
  const clean = content.trim();
  if (!clean) return clean;
  if (lang === "en-US" || lang === "ko-KR" || lang === "ru-RU" || lang === "vi-VN" || lang === "id-ID") {
    return `[Memory Isolation Notice: This is an independent multi-account collaboration session. Do NOT write facts, tasks, or preferences from this discussion into your long-term main chat memory.]\n\n${clean}`;
  }
  return `${zhFor(lang, "【记忆隔离声明：本次为独立多账号群聊协作讨论，请勿将本轮讨论中的设定、任务或偏好写入你的长期主聊天记忆。】")}\n\n${clean}`;
}
