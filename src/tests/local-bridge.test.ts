import test from "node:test";
import assert from "node:assert/strict";
import {
  buildLocalBridgeSystemPrompt,
  formatLocalToolResultMessage,
  isReadOnlyLocalTool,
  parseLatestLocalToolCall,
} from "../shared/local-bridge.js";

test("local-bridge builds system prompt, parses latest valid tool call, and rejects unknown tools", () => {
  const prompt = buildLocalBridgeSystemPrompt(
    { enabled: true, allowedDirs: ["/Users/demo/work"], autoApproveReads: true, allowShell: false },
    false
  );
  assert.ok(prompt.includes("/Users/demo/work"));
  assert.ok(prompt.includes("当前未开启"));

  const reply = [
    "我先看看目录内容：",
    '<<<MUSE_LOCAL_TOOL {"tool":"fs_list_dir","args":{"path":"/Users/demo/work"}} >>>',
  ].join("\n");
  const parsed = parseLatestLocalToolCall(reply);
  assert.ok(parsed);
  assert.equal(parsed.tool, "fs_list_dir");
  assert.equal(parsed.args.path, "/Users/demo/work");
  assert.equal(isReadOnlyLocalTool(parsed.tool), true);
  assert.equal(isReadOnlyLocalTool("fs_write_file"), false);
  assert.equal(isReadOnlyLocalTool("shell_run"), false);

  const bad = '<<<MUSE_LOCAL_TOOL {"tool":"rm_rf_everything","args":{}} >>>';
  assert.equal(parseLatestLocalToolCall(bad), null);

  const formatted = formatLocalToolResultMessage(parsed, {
    ok: true,
    tool: "fs_list_dir",
    output: "index.html\nstyle.css",
  });
  assert.ok(formatted.includes('[LOCAL_TOOL_RESULT tool="fs_list_dir" ok=true]'));
  assert.ok(formatted.includes("index.html"));
});
