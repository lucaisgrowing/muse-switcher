import test from "node:test";
import assert from "node:assert/strict";
import { renderReleaseNotesMarkdown } from "../shared/markdown";

test("renderReleaseNotesMarkdown formats headings, bullets, bold, inline code, and links", () => {
  const md = [
    "## 中文更新说明",
    "",
    "### 核心新功能",
    "- **顶栏更新中心**：支持 `v1.9.8` 升级，详见 [Release](https://github.com/lucaisgrowing/muse-switcher/releases)",
    "  - 子条目 *斜体*",
    "",
    "> 提示：支持双端",
  ].join("\n");

  const html = renderReleaseNotesMarkdown(md);
  assert.match(html, /<h3 class="rn-h2">中文更新说明<\/h3>/);
  assert.match(html, /<h4 class="rn-h3">核心新功能<\/h4>/);
  assert.match(html, /<strong>顶栏更新中心<\/strong>/);
  assert.match(html, /<code class="rn-code">v1\.9\.8<\/code>/);
  assert.match(html, /<a class="rn-link" href="#" data-open-url="https:\/\/github\.com\/lucaisgrowing\/muse-switcher\/releases"/);
  assert.match(html, /<li class="rn-sub-item">子条目 <em>斜体<\/em><\/li>/);
  assert.match(html, /<blockquote class="rn-quote">提示：支持双端<\/blockquote>/);
});

test("renderReleaseNotesMarkdown escapes raw HTML and blocks javascript: links", () => {
  const md = `<img src=x onerror=alert(1)> [bad](javascript:alert(1)) \`**not bold**\``;
  const html = renderReleaseNotesMarkdown(md);
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"));
  assert.ok(!html.includes("href=\"javascript:"));
  assert.ok(html.includes('<code class="rn-code">**not bold**</code>'));

  // URLs containing __ or * must not be mangled by bold/italic expansion
  const urlMd = `[init](https://example.com/__init__/a*b)`;
  const urlHtml = renderReleaseNotesMarkdown(urlMd);
  assert.ok(urlHtml.includes('data-open-url="https://example.com/__init__/a*b"'));
  assert.ok(!urlHtml.includes("<strong>init</strong>"));
  assert.ok(!urlHtml.includes("<em>"));
});

test("renderReleaseNotesMarkdown renders semantic pills for tagged changelog items", () => {
  const md = [
    "- [新增] 支持极简模式，可一键隐藏顶栏多余模块",
    "- 改进：前 20 个账号支持快捷键直切",
    "- **修复** Windows 下载 `.js` 文件后一直显示下载中",
    "- [Fixed] Android microphone permission in voice calls",
    "- 普通条目保持原有圆点",
  ].join("\n");

  const html = renderReleaseNotesMarkdown(md);
  assert.match(html, /<li class="rn-tagged-item"><span class="rn-tag rn-tag-new">新增<\/span><span class="rn-item-text">支持极简模式，可一键隐藏顶栏多余模块<\/span><\/li>/);
  assert.match(html, /<li class="rn-tagged-item"><span class="rn-tag rn-tag-improve">改进<\/span><span class="rn-item-text">前 20 个账号支持快捷键直切<\/span><\/li>/);
  assert.match(html, /<li class="rn-tagged-item"><span class="rn-tag rn-tag-fix">修复<\/span><span class="rn-item-text">Windows 下载 <code class="rn-code">\.js<\/code> 文件后一直显示下载中<\/span><\/li>/);
  assert.match(html, /<li class="rn-tagged-item"><span class="rn-tag rn-tag-fix">Fixed<\/span><span class="rn-item-text">Android microphone permission in voice calls<\/span><\/li>/);
  assert.match(html, /<li>普通条目保持原有圆点<\/li>/);
});
