import { renderMermaidToSvg } from "./mermaid-lite";

function escHtml(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeHref(raw: string): string | null {
  const s = raw.trim();
  if (/^https?:\/\/[^\s"'<>]+$/i.test(s)) return s;
  return null;
}

function renderInlineMarkdown(raw: string): string {
  // Escape HTML first so zero raw markup can ever slip through
  let out = escHtml(raw);
  // Inline code: protect content from subsequent bold/link replacements
  const codeSlots: string[] = [];
  out = out.replace(/`([^`\n]+)`/g, (_m, code) => {
    const idx = codeSlots.length;
    codeSlots.push(`<code class="gm-inline-code">${code}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });
  // Markdown links [label](https://...)
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label, url) => {
    const safe = safeHref(url.replace(/&amp;/g, "&"));
    if (!safe) return `${label} (${url})`;
    return `<a class="gm-link" href="${escHtml(safe)}" data-open-ext-url="${escHtml(safe)}">${label}</a>`;
  });
  // Bold **text**
  out = out.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  // Restore code slots
  out = out.replace(/\u0000CODE(\d+)\u0000/g, (_m, i) => codeSlots[Number(i)] || "");
  return out;
}

function renderTextBlock(block: string): string {
  const lines = block.split("\n");
  const htmlParts: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      htmlParts.push("</ul>");
      inList = false;
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      closeList();
      continue;
    }
    const hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      closeList();
      const lvl = hMatch[1].length;
      htmlParts.push(`<div class="gm-h${lvl}">${renderInlineMarkdown(hMatch[2])}</div>`);
      continue;
    }
    const qMatch = trimmed.match(/^>\s?(.*)$/);
    if (qMatch) {
      closeList();
      htmlParts.push(`<div class="gm-quote">${renderInlineMarkdown(qMatch[1])}</div>`);
      continue;
    }
    const liMatch = trimmed.match(/^(?:[-*•]|\d+\.)\s+(.+)$/);
    if (liMatch) {
      if (!inList) {
        htmlParts.push('<ul class="gm-list">');
        inList = true;
      }
      htmlParts.push(`<li>${renderInlineMarkdown(liMatch[1])}</li>`);
      continue;
    }
    closeList();
    htmlParts.push(`<p class="gm-p">${renderInlineMarkdown(rawLine)}</p>`);
  }
  closeList();
  return htmlParts.join("");
}

/**
 * Safely renders Group Chat Markdown including fenced code blocks and pure-SVG Mermaid diagrams.
 */
export function renderGroupRichMarkdown(raw: string, dark = false): string {
  const text = String(raw || "").replace(/\r\n?/g, "\n");
  if (!text.trim()) return "";

  const fenceRe = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  const segments: string[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let mermaidCounter = 0;

  while ((match = fenceRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      segments.push(renderTextBlock(text.slice(lastIdx, match.index)));
    }
    const lang = (match[1] || "").trim().toLowerCase();
    const code = match[2].replace(/\n$/, "");

    if (lang === "mermaid") {
      mermaidCounter += 1;
      const res = renderMermaidToSvg(code, dark);
      const b64Src = typeof btoa === "function" ? btoa(unescape(encodeURIComponent(code))) : "";
      if (res.ok) {
        segments.push(`
          <div class="gm-mermaid-card" data-mermaid-id="m-${mermaidCounter}">
            <div class="gm-mermaid-head">
              <span class="gm-mermaid-tag">Mermaid · ${escHtml(res.kind)}</span>
              <div class="gm-mermaid-actions">
                <button class="btn xs ghost" data-mermaid-toggle="1">源码</button>
                <button class="btn xs ghost" data-mermaid-copy="${escHtml(b64Src)}">复制</button>
              </div>
            </div>
            <div class="gm-mermaid-svg">${res.svg}</div>
            <pre class="gm-mermaid-src" style="display:none"><code>${escHtml(code)}</code></pre>
          </div>
        `);
      } else {
        segments.push(`
          <div class="gm-code-wrap">
            <div class="gm-code-head">
              <span>mermaid${res.error ? ` · ${escHtml(res.error)}` : ""}</span>
              <button class="btn xs ghost" data-copy-code="${escHtml(b64Src)}">复制</button>
            </div>
            <pre class="gm-code"><code>${escHtml(code)}</code></pre>
          </div>
        `);
      }
    } else {
      const b64Code = typeof btoa === "function" ? btoa(unescape(encodeURIComponent(code))) : "";
      segments.push(`
        <div class="gm-code-wrap">
          <div class="gm-code-head">
            <span>${escHtml(lang || "code")}</span>
            <button class="btn xs ghost" data-copy-code="${escHtml(b64Code)}">复制</button>
          </div>
          <pre class="gm-code"><code>${escHtml(code)}</code></pre>
        </div>
      `);
    }
    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < text.length) {
    segments.push(renderTextBlock(text.slice(lastIdx)));
  }

  return segments.join("");
}
