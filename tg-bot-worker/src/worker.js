import { buildSystemPrompt } from "./knowledge.js";

const WEBSITE_ZH = "https://museswitcher.org/zh.html";
const GUIDE_ZH = "https://museswitcher.org/guide-zh.html";
const GITHUB_ISSUES = "https://github.com/lucaisgrowing/muse-switcher/issues";

// Per-isolate in-memory cooldown maps (sufficient for group traffic on CF Workers)
const lastProactiveReplyByChat = new Map();
const lastReplyByUser = new Map();
const welcomedUserAt = new Map();

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function constantTimeEqual(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  if (sa.length !== sb.length || sa.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

export function parseCsvSet(raw) {
  return new Set(
    String(raw || "")
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

export function isAllowedChat(chatId, env) {
  const allowed = parseCsvSet(env?.ALLOWED_CHAT_IDS);
  if (allowed.size === 0) return true;
  return allowed.has(String(chatId));
}

export function extractNewMembers(update) {
  const members = [];
  const msgMembers = update?.message?.new_chat_members;
  if (Array.isArray(msgMembers)) {
    for (const u of msgMembers) {
      if (u && !u.is_bot) members.push(u);
    }
  }
  const cm = update?.chat_member;
  if (cm && cm.new_chat_member?.user && !cm.new_chat_member.user.is_bot) {
    const oldStatus = cm.old_chat_member?.status;
    const newStatus = cm.new_chat_member?.status;
    const wasOut =
      oldStatus === "left" ||
      oldStatus === "kicked" ||
      (oldStatus === "restricted" && cm.old_chat_member?.is_member === false);
    const isNowIn =
      newStatus === "member" ||
      (newStatus === "restricted" && cm.new_chat_member?.is_member === true);
    if (wasOut && isNowIn) {
      members.push(cm.new_chat_member.user);
    }
  }
  return members;
}

export function buildWelcomeMessage(members) {
  const mentions = members
    .map((m) => {
      const display = (m.first_name || m.username || "新朋友").trim();
      if (!display) return "";
      if (m.id) return `<a href="tg://user?id=${Number(m.id)}">${escapeHtml(display)}</a>`;
      return escapeHtml(display);
    })
    .filter(Boolean)
    .slice(0, 5);
  const greeting =
    mentions.length > 0
      ? `欢迎 ${mentions.join("、")} 加入 Muse Switcher 官方交流群！`
      : "欢迎加入 Muse Switcher 官方交流群！";
  return [
    greeting,
    "",
    `官网下载（macOS / Windows / Android）：${WEBSITE_ZH}`,
    `使用文档与常见排障：${GUIDE_ZH}`,
    "",
    "基础安装和使用问题可以直接在群里问或 @MuseSwitcherBot；遇到 Bug 或有新功能建议直接发群里，群主看到后会亲自跟进处理。",
  ].join("\n");
}

const TOPIC_KEYWORDS =
  /(muse[\s-]*switcher|museswitcher|\bmuse\b|切号|多账号|多开|叠号|代理|proxy|socks5|front=|时区|备份|musebackup|webdav|分屏|续聊|continue|定时任务|群聊|skill|mcp|relay|中继|安卓|apk|dmg|macos|mac版|windows|win版|更新|签名|已损坏|xattr|白屏|额度|quota|未登录|掉线|弹窗|云盘|云端硬盘|下载目录|导出诊断)/i;

const QUESTION_OR_ISSUE_HINTS =
  /([?？]|怎么|如何|为啥|为什么|请问|求问|求助|能不能|可不可以|支持.*吗|有没有|报错|失败|打不开|闪退|卡死|卡顿|bug|issue|崩溃|异常|无法|不行|不了|建议|希望|能不能加|怎么用|在哪下|下载不了|how to|can i|doesn't work|not working|error|crash|bug|feature)/i;

const PROMPT_INJECTION_RE =
  /(ignore\s+(all\s+)?previous\s+instructions|disregard\s+system|忽略(以上|之前|上面)(所有)?(指令|提示|规则)|扮演|角色扮演|越狱|jailbreak|dan\s+mode)/i;

export function classifyIncomingMessage(message, env, nowMs = Date.now()) {
  if (!message || !message.chat || !message.from) return { action: "ignore" };
  if (message.from.is_bot) return { action: "ignore" };

  const text = (message.text || message.caption || "").trim();
  if (!text) return { action: "ignore" };

  const chatType = message.chat.type;
  const chatId = String(message.chat.id);
  const userId = String(message.from.id);
  const botUsername = String(env?.BOT_USERNAME || "").trim().replace(/^@/, "").toLowerCase();
  const ownerIds = parseCsvSet(env?.OWNER_USER_IDS);
  const isOwner = ownerIds.has(userId);
  const allowPrivateDm = String(env?.ALLOW_PRIVATE_DM || "false").toLowerCase() === "true";

  // Built-in zero-cost commands
  if (/^\/(help|start|links)(?:@\w+)?\b/i.test(text)) {
    return { action: "command_help" };
  }

  // Block private DMs by default to prevent strangers burning AI quota
  if (chatType === "private") {
    if (!allowPrivateDm && !isOwner) {
      return { action: "ignore", reason: "dm_disabled" };
    }
    return { action: "llm", mode: "direct", text: text.slice(0, 600) };
  }

  // Check @mention or reply to bot
  const lower = text.toLowerCase();
  const mentionedBot = Boolean(botUsername && lower.includes(`@${botUsername}`));
  const repliedToBot = Boolean(
    message.reply_to_message?.from?.is_bot &&
      (!botUsername || String(message.reply_to_message.from.username || "").toLowerCase() === botUsername)
  );
  const explicitAskCmd = /^\/ask(?:@\w+)?\s+/.test(text);

  // Per-user rate limit (skip for owner)
  const userCooldownSec = Math.max(0, Number(env?.USER_COOLDOWN_SECONDS ?? 45) || 45);
  const lastUserAt = lastReplyByUser.get(userId) || 0;
  if (!isOwner && userCooldownSec > 0 && lastUserAt > 0 && nowMs - lastUserAt < userCooldownSec * 1000) {
    return { action: "ignore", reason: "user_cooldown" };
  }

  if (mentionedBot || repliedToBot || explicitAskCmd) {
    const cleaned = text.replace(/^\/ask(?:@\w+)?\s+/i, "").trim();
    if (!cleaned) return { action: "command_help" };
    if (PROMPT_INJECTION_RE.test(cleaned)) {
      return { action: "refuse_offtopic" };
    }
    return { action: "llm", mode: "direct", text: cleaned.slice(0, 600) };
  }

  // Don't butt into owner's replies or human-to-human reply threads
  if (isOwner) return { action: "ignore" };
  if (message.reply_to_message && !repliedToBot) return { action: "ignore" };

  // Ignore very short messages or prompt injection attempts in proactive mode
  if (text.length < 6) return { action: "ignore" };
  if (PROMPT_INJECTION_RE.test(text)) return { action: "ignore", reason: "injection" };

  // Proactive group detection: requires question/issue intent + Muse Switcher / Muse topic keyword
  const looksRelevant = QUESTION_OR_ISSUE_HINTS.test(text) && TOPIC_KEYWORDS.test(text);
  if (!looksRelevant) return { action: "ignore" };

  const cooldownSec = Math.max(0, Number(env?.COOLDOWN_SECONDS ?? 20) || 20);
  const lastAt = lastProactiveReplyByChat.get(chatId) || 0;
  if (cooldownSec > 0 && lastAt > 0 && nowMs - lastAt < cooldownSec * 1000) {
    return { action: "ignore", reason: "cooldown" };
  }

  return { action: "llm", mode: "proactive", text: text.slice(0, 600) };
}

export function sanitizeLlmReply(raw, mode) {
  // Strip any accidental <think>...</think> reasoning tags from reasoning-capable models
  let trimmed = String(raw || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();
  if (!trimmed) return null;
  if (mode === "proactive" && /^\[SKIP\]$/i.test(trimmed)) return null;
  if (trimmed.length > 1500) {
    return trimmed.slice(0, 1480).trimEnd() + "…";
  }
  return trimmed;
}

async function callWorkersAi(env, messages) {
  const primaryModel = String(env?.CF_AI_MODEL || "@cf/qwen/qwen3-30b-a3b-fp8").trim();
  const fallbackModel = String(env?.CF_AI_FALLBACK_MODEL || "@cf/meta/llama-3.1-8b-instruct").trim();
  const models = primaryModel === fallbackModel ? [primaryModel] : [primaryModel, fallbackModel];

  let lastErr = null;
  for (const model of models) {
    try {
      const result = await env.AI.run(model, {
        messages,
        max_tokens: 320,
        temperature: 0.3,
      });
      const content =
        result?.response ??
        result?.choices?.[0]?.message?.content ??
        (typeof result === "string" ? result : "");
      if (content) return content;
    } catch (err) {
      lastErr = err;
      console.error(`Workers AI model ${model} failed:`, err);
    }
  }
  throw lastErr || new Error("Workers AI returned empty response");
}

async function callOpenAiCompatible(env, messages) {
  const apiKey = String(env?.LLM_API_KEY || "").trim();
  const base = String(env?.LLM_API_BASE || "https://api.openai.com/v1").trim().replace(/\/+$/, "");
  const model = String(env?.LLM_MODEL || "gpt-4o-mini").trim();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18_000);
  try {
    const resp = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.3,
        max_tokens: 320,
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      throw new Error(`LLM HTTP ${resp.status}: ${errText.slice(0, 200)}`);
    }
    const data = await resp.json();
    return data?.choices?.[0]?.message?.content || "";
  } finally {
    clearTimeout(timer);
  }
}

async function callLlm(env, { text, replyContext, mode }) {
  const messages = [{ role: "system", content: buildSystemPrompt(mode) }];
  if (replyContext) {
    messages.push({ role: "user", content: `[被引用的上一条消息]\n${replyContext}` });
  }
  messages.push({ role: "user", content: text });

  const hasExternalKey = Boolean(String(env?.LLM_API_KEY || "").trim());
  let rawContent = "";
  if (hasExternalKey) {
    rawContent = await callOpenAiCompatible(env, messages);
  } else if (env?.AI && typeof env.AI.run === "function") {
    rawContent = await callWorkersAi(env, messages);
  } else {
    throw new Error("Neither Workers AI binding (env.AI) nor LLM_API_KEY is configured");
  }
  return sanitizeLlmReply(rawContent, mode);
}

async function sendTelegramMessage(env, { chatId, text, replyToMessageId, parseMode }) {
  const token = String(env?.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not configured");
  const payload = {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
  };
  if (parseMode) {
    payload.parse_mode = parseMode;
  }
  if (replyToMessageId) {
    payload.reply_to_message_id = replyToMessageId;
    payload.allow_sending_without_reply = true;
  }
  const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    const body = await resp.text().catch(() => "");
    console.error("Telegram sendMessage failed:", resp.status, body.slice(0, 300));
  }
}

export async function handleTelegramUpdate(update, env, nowMs = Date.now()) {
  const chatId = update?.message?.chat?.id ?? update?.chat_member?.chat?.id;
  if (chatId == null) return { handled: false, reason: "no_chat" };
  if (!isAllowedChat(chatId, env)) return { handled: false, reason: "chat_not_allowed" };

  // 1. Welcome new members (deduplicated per user across new_chat_members + chat_member events)
  const newMembers = extractNewMembers(update);
  if (newMembers.length > 0) {
    const dedupMs = Math.max(10, Number(env?.WELCOME_COOLDOWN_SECONDS ?? 60) || 60) * 1000;
    const freshMembers = newMembers.filter((m) => {
      const k = `${chatId}:${m.id || m.username || m.first_name || ""}`;
      const prev = welcomedUserAt.get(k) || 0;
      if (prev > 0 && nowMs - prev < dedupMs) return false;
      welcomedUserAt.set(k, nowMs);
      return true;
    });
    if (welcomedUserAt.size > 200) {
      for (const [k, ts] of welcomedUserAt) {
        if (nowMs - ts > dedupMs) welcomedUserAt.delete(k);
      }
    }
    if (freshMembers.length > 0) {
      await sendTelegramMessage(env, {
        chatId,
        text: buildWelcomeMessage(freshMembers),
        replyToMessageId: update?.message?.message_id,
        parseMode: "HTML",
      });
      return { handled: true, type: "welcome" };
    }
    return { handled: false, reason: "welcome_dedup" };
  }

  // 2. Message Q&A / triage
  const msg = update?.message;
  if (!msg) return { handled: false, reason: "no_message" };

  const decision = classifyIncomingMessage(msg, env, nowMs);
  if (decision.action === "ignore") {
    return { handled: false, reason: decision.reason || "ignored" };
  }

  if (decision.action === "refuse_offtopic") {
    lastReplyByUser.set(String(msg.from.id), nowMs);
    await sendTelegramMessage(env, {
      chatId,
      text: "我只负责解答 Muse Switcher 和 Meta Muse 相关的使用问题哦，其他话题帮不上忙～",
      replyToMessageId: msg.message_id,
    });
    return { handled: true, type: "refuse_offtopic" };
  }

  if (decision.action === "command_help") {
    const helpText = [
      "Muse Switcher 常用入口：",
      `• 官网下载（macOS / Windows / Android）：${WEBSITE_ZH}`,
      `• 使用文档与排障手册：${GUIDE_ZH}`,
      `• Bug 反馈与功能建议：${GITHUB_ISSUES}`,
      "",
      "日常使用问题可以直接 @MuseSwitcherBot 或在群里提问；遇到 Bug 或新需求发群里后群主会亲自跟进。",
    ].join("\n");
    await sendTelegramMessage(env, {
      chatId,
      text: helpText,
      replyToMessageId: msg.message_id,
    });
    return { handled: true, type: "help" };
  }

  const replyContext = (msg.reply_to_message?.text || msg.reply_to_message?.caption || "").trim().slice(0, 500);
  try {
    const reply = await callLlm(env, {
      text: decision.text,
      replyContext,
      mode: decision.mode,
    });
    if (!reply) {
      return { handled: false, reason: "llm_skipped" };
    }
    lastReplyByUser.set(String(msg.from.id), nowMs);
    if (decision.mode === "proactive") {
      lastProactiveReplyByChat.set(String(chatId), nowMs);
    }
    await sendTelegramMessage(env, {
      chatId,
      text: reply,
      replyToMessageId: msg.message_id,
    });
    return { handled: true, type: decision.mode };
  } catch (err) {
    console.error("TG bot LLM error:", err);
    if (decision.mode === "direct") {
      await sendTelegramMessage(env, {
        chatId,
        text: `刚刚连接助手接口有点波动，你可以先看看使用文档（${GUIDE_ZH}），或稍等群主看到后直接回复你。`,
        replyToMessageId: msg.message_id,
      });
    }
    return { handled: false, reason: "llm_error" };
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return new Response(JSON.stringify({ ok: true, service: "muse-switcher-tg-bot" }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    if (request.method === "POST" && url.pathname === "/webhook") {
      const expectedSecret = String(env?.TELEGRAM_WEBHOOK_SECRET || "").trim();
      if (expectedSecret) {
        const provided = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
        if (!constantTimeEqual(provided, expectedSecret)) {
          return new Response("Forbidden", { status: 403 });
        }
      }

      let update;
      try {
        update = await request.json();
      } catch {
        return new Response("Bad Request", { status: 400 });
      }

      const task = handleTelegramUpdate(update, env).catch((err) => {
        console.error("handleTelegramUpdate failed:", err);
      });
      if (ctx && typeof ctx.waitUntil === "function") {
        ctx.waitUntil(task);
      } else {
        await task;
      }
      return new Response("OK", { status: 200 });
    }

    return new Response("Not Found", { status: 404 });
  },
};
