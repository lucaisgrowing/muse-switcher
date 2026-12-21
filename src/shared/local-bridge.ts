import type { LocalBridgeConfig } from "./types.js";

export type LocalBridgeToolName =
  | "fs_list_dir"
  | "fs_read_file"
  | "fs_write_file"
  | "sys_open_path"
  | "shell_run";

export interface LocalBridgeToolCall {
  id: string;
  tool: LocalBridgeToolName;
  args: Record<string, unknown>;
  rawBlock: string;
}

export interface LocalBridgeExecResult {
  ok: boolean;
  tool: string;
  output?: string;
  error?: string;
}

const ALLOWED_TOOLS = new Set<LocalBridgeToolName>([
  "fs_list_dir",
  "fs_read_file",
  "fs_write_file",
  "sys_open_path",
  "shell_run",
]);

export function isReadOnlyLocalTool(tool: LocalBridgeToolName): boolean {
  return tool === "fs_list_dir" || tool === "fs_read_file";
}

export function buildLocalBridgeSystemPrompt(cfg: LocalBridgeConfig, isEn: boolean): string {
  const dirs = (cfg.allowedDirs || []).map((d) => d.trim()).filter(Boolean);
  const dirList = dirs.length > 0 ? dirs.map((d) => `- ${d}`).join("\n") : "- (none)";
  const shellLine = cfg.allowShell
    ? isEn
      ? '- `shell_run`: `{ "command": "...", "cwd": "<whitelisted dir>" }` (always requires user confirmation)'
      : '- `shell_run`: `{ "command": "要执行的命令", "cwd": "白名单内的工作目录" }`（每次执行均需用户手动确认）'
    : isEn
      ? "- `shell_run`: disabled by user"
      : "- `shell_run`：当前未开启";

  if (isEn) {
    return [
      "[Muse Switcher Local Computer Bridge Enabled]",
      "You can request local computer actions strictly inside the whitelisted directories below by outputting a single block in this exact format:",
      '<<<MUSE_LOCAL_TOOL {"tool":"fs_list_dir","args":{"path":"<dir>"}} >>>',
      "",
      "Whitelisted directories:",
      dirList,
      "",
      "Available tools:",
      '- `fs_list_dir`: `{ "path": "<whitelisted dir>" }`',
      '- `fs_read_file`: `{ "path": "<whitelisted file>" }`',
      '- `fs_write_file`: `{ "path": "<whitelisted file>", "content": "<full text>" }` (requires user confirmation)',
      '- `sys_open_path`: `{ "path": "<whitelisted file or folder>" }`',
      shellLine,
      "",
      "Rules: Output at most ONE `<<<MUSE_LOCAL_TOOL ... >>>` block per reply and wait for the `[LOCAL_TOOL_RESULT]` response before continuing.",
    ].join("\n");
  }

  return [
    "【已挂载 Muse Switcher 本机电脑桥接】",
    "你现在可以在下方白名单目录范围内请求操作我的本机电脑。需要调用时，请在回复末尾输出如下精确格式的单条指令块：",
    '<<<MUSE_LOCAL_TOOL {"tool":"fs_list_dir","args":{"path":"目录路径"}} >>>',
    "",
    "已授权白名单目录：",
    dirList,
    "",
    "可用本机工具：",
    '- `fs_list_dir`：`{ "path": "白名单内目录路径" }`（列出目录文件）',
    '- `fs_read_file`：`{ "path": "白名单内文件路径" }`（读取文本文件）',
    '- `fs_write_file`：`{ "path": "白名单内文件路径", "content": "完整文件内容" }`（写入/修改文件，需用户审批）',
    '- `sys_open_path`：`{ "path": "白名单内文件或文件夹" }`（用系统默认应用打开）',
    shellLine,
    "",
    "规则：每次回复最多输出 1 个 `<<<MUSE_LOCAL_TOOL ... >>>` 调用块，然后等待我回传 `[LOCAL_TOOL_RESULT]` 后再继续下一步。",
  ].join("\n");
}

const TOOL_BLOCK_RE = /<<<MUSE_LOCAL_TOOL\s+(\{[\s\S]*?\})\s*>>>/g;

export function parseLatestLocalToolCall(text: string): LocalBridgeToolCall | null {
  if (!text || !text.includes("<<<MUSE_LOCAL_TOOL")) return null;
  let lastMatch: RegExpExecArray | null = null;
  TOOL_BLOCK_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOOL_BLOCK_RE.exec(text)) !== null) {
    lastMatch = m;
  }
  if (!lastMatch) return null;
  try {
    const parsed = JSON.parse(lastMatch[1]) as { tool?: unknown; args?: unknown };
    const tool = typeof parsed.tool === "string" ? (parsed.tool.trim() as LocalBridgeToolName) : null;
    if (!tool || !ALLOWED_TOOLS.has(tool)) return null;
    const args =
      parsed.args && typeof parsed.args === "object" && !Array.isArray(parsed.args)
        ? (parsed.args as Record<string, unknown>)
        : {};
    // Deterministic fingerprint so the same assistant message doesn't re-prompt endlessly
    const rawBlock = lastMatch[0];
    let hash = 2166136261;
    for (let i = 0; i < rawBlock.length; i++) {
      hash ^= rawBlock.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return {
      id: `ltc-${(hash >>> 0).toString(36)}`,
      tool,
      args,
      rawBlock,
    };
  } catch {
    return null;
  }
}

export function formatLocalToolResultMessage(call: LocalBridgeToolCall, result: LocalBridgeExecResult): string {
  const MAX_OUT = 16000;
  const body = result.ok
    ? String(result.output || "(empty output)")
    : `ERROR: ${result.error || "execution failed"}`;
  const clipped = body.length > MAX_OUT ? `${body.slice(0, MAX_OUT)}\n...[truncated ${body.length - MAX_OUT} chars]` : body;
  return [
    `[LOCAL_TOOL_RESULT tool="${call.tool}" ok=${result.ok ? "true" : "false"}]`,
    "```text",
    clipped,
    "```",
  ].join("\n");
}
