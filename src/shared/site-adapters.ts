import type { SiteAdapterConfig } from "./types";

export function builtinSiteAdapters(): SiteAdapterConfig[] {
  return [
    {
      id: "muse",
      name: "Muse · Meta",
      hostPatterns: ["muse.ai", "*.muse.ai"],
      composerSelectors: ['textarea[placeholder*="消息"]', 'textarea[placeholder*="訊息"]', 'textarea[placeholder*="Message" i]', "textarea"],
      sendButtonSelectors: [
        'button[aria-label*="发送"]',
        'button[title*="发送"]',
        'button[aria-label*="傳送"]',
        'button[title*="傳送"]',
        'button[aria-label*="送出"]',
        'button[title*="送出"]',
        'button[aria-label*="發送"]',
        'button[title*="發送"]',
        'button[aria-label*="보내기"]',
        'button[title*="보내기"]',
        'button[aria-label*="전송"]',
        'button[title*="전송"]',
        'button[aria-label*="Send" i]',
        'button[title*="Send" i]',
        'button[type="submit"]',
      ],
      stopButtonSelectors: [
        'button[aria-label*="停止"]',
        'button[aria-label*="Stop" i]',
        'button[data-testid*="stop" i]',
      ],
      messageListSelectors: ['[data-testid="message-list"]'],
      assistantMessageSelectors: [
        '[data-message-author-role="assistant"]',
        '[data-testid*="assistant" i]',
      ],
      newChatSelectors: [
        'button[aria-label*="新对话"]',
        'button[aria-label*="新對話"]',
        'button[aria-label*="开始旁聊"]',
        'button[aria-label*="開始旁聊"]',
        'button[aria-label*="发起旁聊"]',
        'button[aria-label*="發起旁聊"]',
        'button[aria-label*="新建旁聊"]',
        'button[aria-label*="建立旁聊"]',
        'button[aria-label*="新增旁聊"]',
        'button[aria-label*="開啟旁聊"]',
        'button[aria-label*="New side chat" i]',
        'button[aria-label*="New chat" i]',
        'a[aria-label*="新對話"]',
        'a[aria-label*="New chat" i]',
        'button[aria-label*="新副聊天室"]',
        'button[aria-label*="新增副聊天室"]',
        'button[aria-label*="建立副聊天室"]',
        'button[aria-label*="開始副聊天室"]',
        'button[aria-label*="開啟副聊天室"]',
        'button[title*="新副聊天室"]',
        'button[title*="建立副聊天室"]',
        'a[aria-label*="新副聊天室"]',
        'a[aria-label*="建立副聊天室"]',
      ],
      newChatUrl: "https://muse.ai/",
      threadUrlPatterns: ["/c/", "/chat/", "/thread/", "/s/"],
      transientStatusWords: [
        "正在预热",
        "预热中",
        "空闲中",
        "已连接",
        "连接中",
        "正在连接",
        "仍在发送中",
        "发送中",
        "仍在傳送中",
        "傳送中",
        "送出中",
        "正在傳送",
        "正在送出",
        "正在發送",
        "仍在發送中",
        "努力工作中",
        "工作中",
        "努力思考中",
        "检索中",
        "正在检索",
        "正在回复",
        "回复中",
        "正在分析",
        "分析中",
        "正在查询",
        "查询中",
        "正在处理",
        "处理中",
        "正在生成",
        "生成中",
        "正在准备",
        "准备中",
        "搜索中",
        "正在搜索",
        "正在搜索网页",
        "正在联网搜索",
        "Researching channels",
        "Researching",
        "Searching",
        "加载中",
        "待命中",
      ],
      chatApiPatterns: ["/api/", "/events", "/chat", "/view"],
      preferEnterSubmit: false,
      asyncAgent: true,
    },
    {
      id: "generic",
      name: "通用适配兜底",
      hostPatterns: ["*"],
      composerSelectors: ["textarea", '[contenteditable="true"]', '[role="textbox"]'],
      sendButtonSelectors: [
        'button[data-testid*="send" i]',
        'button[aria-label*="Send" i]',
        'button[aria-label*="发送"]',
        'button[aria-label*="傳送"]',
        'button[aria-label*="送出"]',
        'button[aria-label*="發送"]',
        'button[aria-label*="보내기"]',
        'button[title*="보내기"]',
        'button[aria-label*="전송"]',
        'button[title*="전송"]',
        'button[type="submit"]',
      ],
      stopButtonSelectors: [
        'button[aria-label*="Stop" i]',
        'button[aria-label*="停止"]',
        'button[data-testid*="stop" i]',
        '[aria-busy="true"]',
      ],
      messageListSelectors: [
        '[data-testid="message-list"]',
        '[data-testid*="chat-messages" i]',
        '[data-testid*="message-feed" i]',
      ],
      assistantMessageSelectors: [
        '[data-message-author-role="assistant"]',
        '[data-role="assistant"]',
        '[data-testid*="assistant" i]',
      ],
      newChatSelectors: [
        'button[aria-label*="New chat" i]',
        'button[aria-label*="新对话"]',
        'button[aria-label*="新建"]',
      ],
      newChatUrl: null,
      threadUrlPatterns: ["/c/", "/chat/", "/app/", "/s/", "cid="],
      transientStatusWords: [],
      chatApiPatterns: ["/api/", "/chat", "/conversation", "/completion", "/generate", "/stream"],
      preferEnterSubmit: false,
      asyncAgent: false,
    },
  ];
}

export function hostMatchesPattern(host: string, pattern: string): boolean {
  const h = host.trim().toLowerCase();
  const p = pattern.trim().toLowerCase();
  if (!p) return false;
  if (p === "*") return true;
  if (p.startsWith("*.")) {
    const suffix = p.slice(2);
    return h === suffix || h.endsWith(`.${suffix}`);
  }
  return h === p;
}

export function parseSiteAdapterOverrides(rawJson: string): SiteAdapterConfig[] {
  const trimmed = rawJson.trim();
  if (!trimmed) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    throw new Error(`站点适配 JSON 语法错误: ${err instanceof Error ? err.message : String(err)}`);
  }
  const arr = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as Record<string, unknown>).adapters)
      ? ((parsed as Record<string, unknown>).adapters as unknown[])
      : null;
  if (!arr) {
    throw new Error("站点适配 JSON 必须是数组或包含 adapters 数组的对象");
  }

  const out: SiteAdapterConfig[] = [];
  for (const item of arr) {
    if (!item || typeof item !== "object") {
      throw new Error("站点适配规则条目必须是对象");
    }
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === "string" ? obj.id.trim() : "";
    const name = typeof obj.name === "string" ? obj.name.trim() : "";
    const hostPatterns = Array.isArray(obj.hostPatterns)
      ? obj.hostPatterns.map((s) => String(s).trim()).filter(Boolean)
      : [];
    if (!id || !name) {
      throw new Error("每个站点适配规则都必须包含非空的 id 和 name");
    }
    if (hostPatterns.length === 0) {
      throw new Error(`站点规则「${id}」至少需要一个 hostPatterns`);
    }
    const strList = (v: unknown) =>
      Array.isArray(v) ? v.map((s) => String(s).trim()).filter(Boolean) : [];
    out.push({
      id,
      name,
      hostPatterns,
      composerSelectors: strList(obj.composerSelectors),
      sendButtonSelectors: strList(obj.sendButtonSelectors),
      stopButtonSelectors: strList(obj.stopButtonSelectors),
      messageListSelectors: strList(obj.messageListSelectors),
      assistantMessageSelectors: strList(obj.assistantMessageSelectors),
      newChatSelectors: strList(obj.newChatSelectors),
      newChatUrl: typeof obj.newChatUrl === "string" && obj.newChatUrl.trim() ? obj.newChatUrl.trim() : null,
      threadUrlPatterns: strList(obj.threadUrlPatterns),
      transientStatusWords: strList(obj.transientStatusWords),
      chatApiPatterns: strList(obj.chatApiPatterns),
      preferEnterSubmit: Boolean(obj.preferEnterSubmit),
      asyncAgent: Boolean(obj.asyncAgent),
    });
  }
  return out;
}

export function mergeSiteAdapters(overrides: SiteAdapterConfig[]): SiteAdapterConfig[] {
  const result = builtinSiteAdapters();
  for (const ov of overrides) {
    const idx = result.findIndex((b) => b.id === ov.id);
    if (idx >= 0) {
      result[idx] = ov;
    } else {
      const genericIdx = result.findIndex((b) => b.id === "generic");
      if (genericIdx >= 0) result.splice(genericIdx, 0, ov);
      else result.push(ov);
    }
  }
  return result;
}

export function resolveAdapterForHost(
  overrides: SiteAdapterConfig[],
  host: string
): SiteAdapterConfig {
  const adapters = mergeSiteAdapters(overrides);
  for (const adapter of adapters) {
    if (adapter.id === "generic") continue;
    if (adapter.hostPatterns.some((pat) => hostMatchesPattern(host, pat))) {
      return adapter;
    }
  }
  return adapters.find((a) => a.id === "generic") || builtinSiteAdapters()[1];
}
