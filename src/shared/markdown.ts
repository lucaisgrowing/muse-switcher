function escapeHtml(raw: string): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderInlineMarkdown(rawText: string): string {
  const escaped = escapeHtml(rawText);
  const codeTokens: string[] = [];
  const linkTokens: string[] = [];

  // 1. Protect inline code spans first so ** or * inside code are untouched
  let text = escaped.replace(/`([^`\n]+)`/g, (_m, code: string) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code class="rn-code">${code}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  // 2. Protect safe external links before bold/italic expansion so URLs with * or __ are never mangled;
  //    use href="#" so middle-click/Cmd-click cannot bypass data-open-url external handler.
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label: string, url: string) => {
    const idx = linkTokens.length;
    const formattedLabel = label
      .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
      .replace(/__([^_\n]+)__/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
    linkTokens.push(
      `<a class="rn-link" href="#" data-open-url="${url}" rel="noopener noreferrer">${formattedLabel}</a>`
    );
    return `\u0000LINK${idx}\u0000`;
  });

  // 3. Bold (**text** or __text__)
  text = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/__([^_\n]+)__/g, "<strong>$1</strong>");

  // 4. Italic (*text*)
  text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");

  // 5. Restore protected link and inline code tokens
  text = text.replace(/\u0000LINK(\d+)\u0000/g, (_m, idxStr: string) => linkTokens[Number(idxStr)] ?? "");
  text = text.replace(/\u0000CODE(\d+)\u0000/g, (_m, idxStr: string) => codeTokens[Number(idxStr)] ?? "");
  return text;
}

type ReleaseTagKind = "new" | "improve" | "fix";

interface ParsedTaggedBullet {
  kind: ReleaseTagKind;
  label: string;
  body: string;
}

const TAGGED_BULLET_RE =
  /^(?:\[\s*|\*\*\s*)?(新增|新功能|改进|优化|修复|New|Added|Feat|Improved|Perf|Fixed|Fix|신규|개선|수정)(?:\s*\]|\s*\*\*)?(?:\s*[:：\-—]\s*|\s+)(.+)$/i;

function parseTaggedBullet(rawItem: string): ParsedTaggedBullet | null {
  const m = rawItem.match(TAGGED_BULLET_RE);
  if (!m) return null;
  const rawLabel = m[1].trim();
  const body = m[2].trim();
  if (!body) return null;
  const lower = rawLabel.toLowerCase();
  let kind: ReleaseTagKind;
  if (lower === "新增" || lower === "新功能" || lower === "new" || lower === "added" || lower === "feat" || lower === "신규") {
    kind = "new";
  } else if (lower === "修复" || lower === "fixed" || lower === "fix" || lower === "수정") {
    kind = "fix";
  } else {
    kind = "improve";
  }
  return { kind, label: rawLabel, body };
}

/**
 * Safely renders GitHub Release Notes Markdown into clean HTML for the in-app Update Hub.
 * All raw text is HTML-escaped before Markdown tokens are expanded, and only http(s) links are allowed.
 */
export function renderReleaseNotesMarkdown(raw: string): string {
  const lines = String(raw ?? "").replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let listType: "ul" | "ol" | null = null;
  let inCodeFence = false;
  let codeFenceLines: string[] = [];

  const closeList = () => {
    if (listType) {
      out.push(`</${listType}>`);
      listType = null;
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();

    if (/^```/.test(trimmed)) {
      closeList();
      if (!inCodeFence) {
        inCodeFence = true;
        codeFenceLines = [];
      } else {
        out.push(`<pre class="rn-pre"><code>${escapeHtml(codeFenceLines.join("\n"))}</code></pre>`);
        inCodeFence = false;
        codeFenceLines = [];
      }
      continue;
    }

    if (inCodeFence) {
      codeFenceLines.push(line);
      continue;
    }

    if (!trimmed) {
      closeList();
      continue;
    }

    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      closeList();
      out.push('<hr class="rn-hr" />');
      continue;
    }

    const heading = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      closeList();
      const level = heading[1].length;
      const cls = level <= 2 ? "rn-h2" : level === 3 ? "rn-h3" : "rn-h4";
      const tag = level <= 2 ? "h3" : level === 3 ? "h4" : "h5";
      out.push(`<${tag} class="${cls}">${renderInlineMarkdown(heading[2].trim())}</${tag}>`);
      continue;
    }

    const quote = trimmed.match(/^>\s?(.*)$/);
    if (quote) {
      closeList();
      out.push(`<blockquote class="rn-quote">${renderInlineMarkdown(quote[1].trim())}</blockquote>`);
      continue;
    }

    const ulMatch = line.match(/^(\s*)[-*•]\s+(.+)$/);
    if (ulMatch) {
      if (listType !== "ul") {
        closeList();
        listType = "ul";
        out.push('<ul class="rn-list">');
      }
      const isSub = ulMatch[1].length >= 2;
      const itemRaw = ulMatch[2].trim();
      const tagged = !isSub ? parseTaggedBullet(itemRaw) : null;
      if (tagged) {
        out.push(
          `<li class="rn-tagged-item"><span class="rn-tag rn-tag-${tagged.kind}">${escapeHtml(tagged.label)}</span><span class="rn-item-text">${renderInlineMarkdown(tagged.body)}</span></li>`
        );
      } else {
        const subCls = isSub ? ' class="rn-sub-item"' : "";
        out.push(`<li${subCls}>${renderInlineMarkdown(itemRaw)}</li>`);
      }
      continue;
    }

    const olMatch = line.match(/^(\s*)\d+\.\s+(.+)$/);
    if (olMatch) {
      if (listType !== "ol") {
        closeList();
        listType = "ol";
        out.push('<ol class="rn-list rn-ol">');
      }
      const subCls = olMatch[1].length >= 2 ? ' class="rn-sub-item"' : "";
      out.push(`<li${subCls}>${renderInlineMarkdown(olMatch[2].trim())}</li>`);
      continue;
    }

    closeList();
    out.push(`<p class="rn-p">${renderInlineMarkdown(trimmed)}</p>`);
  }

  if (inCodeFence && codeFenceLines.length > 0) {
    out.push(`<pre class="rn-pre"><code>${escapeHtml(codeFenceLines.join("\n"))}</code></pre>`);
  }
  closeList();
  return out.join("\n");
}
