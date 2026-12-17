#!/usr/bin/env node
/**
 * Muse Switcher Official Telegram Community Bot (@MuseSwitcherBot)
 * Zero external dependencies (requires Node.js 20+).
 *
 * Features:
 * - Commands: /start, /download, /faq, /release, /relay, /issue, /rules
 * - Auto welcome message for new members (auto-cleans after 2 minutes)
 * - Lightweight anti-spam / anti-account-seller filter for non-admins
 *
 * Usage:
 *   cp tools/tg-bot/.env.example tools/tg-bot/.env  # set TELEGRAM_BOT_TOKEN
 *   node tools/tg-bot/index.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.join(__dirname, ".env");

if (fs.existsSync(envPath)) {
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

const TOKEN = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
if (!TOKEN) {
  console.error("[tg-bot] Missing TELEGRAM_BOT_TOKEN (set in env or tools/tg-bot/.env)");
  process.exit(1);
}

const REPO = "lucaisgrowing/muse-switcher";
const REPO_URL = `https://github.com/${REPO}`;
const SITE_URL = "https://lucaisgrowing.github.io/muse-switcher/zh.html";
const DOCS_URL = "https://lucaisgrowing.github.io/muse-switcher/guide-zh.html";
const SPONSOR_URL = "https://lucaisgrowing.github.io/muse-switcher/sponsor-zh.html";
const SPONSOR_EN_URL = "https://lucaisgrowing.github.io/muse-switcher/sponsor.html";
const ADMIN_USERNAME = (process.env.TELEGRAM_ADMIN_USERNAME || "autumal").replace(/^@/, "");
const ADMIN_CHAT_ID = (process.env.TELEGRAM_ADMIN_CHAT_ID || "").trim();
const API_BASE = `https://api.telegram.org/bot${TOKEN}`;

const SPAM_PATTERNS = [
  /(?:出售|出号|收号|代充|低价.{0,4}(?:账号|会员|独享|api|中转)|成品号|批发.{0,4}号|接码|代实名)/i,
  /(?:全网最低.{0,6}(?:中转|api|额度|代理)|无限额度.{0,6}(?:购买|联系|私聊))/i,
  /(?:兼职日结|刷单|博彩|棋牌|USDT.{0,8}(?:跑分|承兑|搬砖))/i,
];

let botUsername = "";
let cachedRelease = { fetchedAt: 0, text: "" };
const adminCache = new Map(); // chatId -> { fetchedAt, ids: Set<number> }

async function tgCall(method, payload = {}) {
  const res = await fetch(`${API_BASE}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }));
  if (!data.ok) {
    console.warn(`[tg-bot] ${method} failed:`, data.description || data);
  }
  return data;
}

async function isGroupAdmin(chatId, userId) {
  if (!userId) return false;
  const cached = adminCache.get(chatId);
  if (cached && Date.now() - cached.fetchedAt < 5 * 60_000) {
    return cached.ids.has(userId);
  }
  const res = await tgCall("getChatAdministrators", { chat_id: chatId });
  if (!res.ok || !Array.isArray(res.result)) return false;
  const ids = new Set(res.result.map((m) => m.user?.id).filter(Boolean));
  adminCache.set(chatId, { fetchedAt: Date.now(), ids });
  return ids.has(userId);
}

async function fetchLatestReleaseText() {
  if (cachedRelease.text && Date.now() - cachedRelease.fetchedAt < 5 * 60_000) {
    return cachedRelease.text;
  }
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "muse-switcher-tg-bot" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rel = await res.json();
    const tag = rel.tag_name || "latest";
    const name = rel.name || `Muse Switcher ${tag}`;
    const body = String(rel.body || "").trim().slice(0, 900);
    const text =
      `📦 最新版本：${name}\n\n` +
      `${body}${String(rel.body || "").length > 900 ? "\n…" : ""}\n\n` +
      `🔗 下载与完整说明：${rel.html_url || `${REPO_URL}/releases`}`;
    cachedRelease = { fetchedAt: Date.now(), text };
    return text;
  } catch (err) {
    return `📦 最新版本请前往 GitHub Releases 查看：\n${REPO_URL}/releases\n（拉取失败：${err.message}）`;
  }
}

const RESPONSES = {
  download:
    `📥 Muse Switcher 最新版下载（macOS & Windows）\n\n` +
    `• GitHub Releases（推荐）：${REPO_URL}/releases/latest\n` +
    `• 官网（含国内网盘镜像与安装避坑）：${SITE_URL}\n\n` +
    `💡 macOS 首次打开如提示「已损坏」，在终端运行：\n` +
    `xattr -cr "/Applications/Muse Switcher.app"`,

  faq:
    `❓ 常见问题速查\n\n` +
    `1. Windows 带账密 SOCKS5 代理连不上？\n` +
    `   请升级到 v1.8.0+，已内置本地回环认证中继，直接填 socks5://user:pass@host:port 即可。\n\n` +
    `2. Mac 与 Windows 之间如何迁移账号？\n` +
    `   在右上角「云同步 / 备份」导出 AES-256-GCM 加密的 .musebackup 文件（或配 WebDAV），到另一台导入即可。\n\n` +
    `3. 如何用自己的 Gemini / GPT / Claude / Magpie 额度跑 Muse Code？\n` +
    `   点击顶栏「Muse Code」标签页，套用预设并开启本机回环代理，Key 不落盘且自动统计精确 Token。\n\n` +
    `4. 有安卓/iOS 版吗？\n` +
    `   暂不单独出 APK，请用右上角「手机互联（Muse Relay）」扫码并「添加到主屏幕」，端到端加密同步。`,

  relay:
    `📱 手机互联（Muse Relay）配对教程\n\n` +
    `1. 点击桌面端右上角的「手机图标」开启 Muse Relay；\n` +
    `2. 同一 Wi-Fi 下直接扫「局域网二维码」，出门在外可切到「远程中继（E2EE）」或 Tailscale；\n` +
    `3. 手机浏览器打开后点「添加到主屏幕」，即可像原生 App 一样切号、对话、看 Spaces 和审批。`,

  issue:
    `🐛 反馈 Bug 或提功能建议\n\n` +
    `欢迎直接提交 GitHub Issue（请尽量附带系统版本、App 版本号和报错截图）：\n` +
    `${REPO_URL}/issues/new`,

  docs:
    `📚 Muse Switcher 官方使用文档\n\n` +
    `• 中文文档（安装避坑 / 独立代理 / 跨端同步 / Muse Relay / Muse Code）：\n  ${DOCS_URL}\n` +
    `• English Docs：\n  https://lucaisgrowing.github.io/muse-switcher/guide.html`,

  sponsor:
    `🤝 Muse Switcher 开放生态与商务合作（Media Kit）\n\n` +
    `我们坚持核心开源免费，欢迎合规稳定的住宅代理、AI API 聚合网关与云基础设施伙伴共建生态：\n` +
    `• 客户端 Muse Code 内置合作预设位（高转化推荐）\n` +
    `• 官网「推荐生态」与中英 README 联盟合作（CPS/CPA）\n` +
    `• 联合实战演示与 Release 版本鸣谢\n\n` +
    `📊 实时项目数据与合作方案：\n` +
    `• 中文：${SPONSOR_URL}\n` +
    `• English：${SPONSOR_EN_URL}\n\n` +
    `💬 洽谈合作请直接私聊群主 @${ADMIN_USERNAME}，或私聊本机器人发送 /partner 留下您的产品名称与合作方式。`,

  rules:
    `📌 Muse Switcher 社区群规\n\n` +
    `1. 禁止发任何账号买卖、号商推广、中转站/机场硬广与无关引流链接（违者自动删帖或移出）。\n` +
    `2. 提问请尽量附上系统（Mac/Win）、版本号与复现步骤，方便大家快速定位。\n` +
    `3. 严禁分享他人 Cookie、API Key 或隐私备份文件。\n` +
    `4. 友善交流，欢迎分享好用的 Skill、群聊玩法与 Muse Code 实践！\n` +
    `5. 正规生态合作/赞助请走 /sponsor 官方通道，切勿在群内直接刷广告。`,
};

async function handleMessage(msg) {
  const chatId = msg.chat?.id;
  if (!chatId) return;
  const isGroup = msg.chat.type === "group" || msg.chat.type === "supergroup";

  // 1. Welcome new members (auto-delete after 2 minutes to keep group tidy)
  if (Array.isArray(msg.new_chat_members) && msg.new_chat_members.length > 0) {
    const humans = msg.new_chat_members.filter((u) => !u.is_bot);
    if (humans.length > 0) {
      const names = humans.map((u) => u.first_name || u.username || "新朋友").join("、");
      const welcomeText =
        `欢迎 ${names} 加入 Muse Switcher 交流群！\n\n` +
        `• 最新版下载：/download\n` +
        `• 常见问题速查：/faq\n` +
        `• 手机互联教程：/relay\n` +
        `• 本群群规（禁号商/中转广告）：/rules`;
      const sent = await tgCall("sendMessage", {
        chat_id: chatId,
        text: welcomeText,
        disable_web_page_preview: true,
      });
      if (sent.ok && sent.result?.message_id) {
        setTimeout(() => {
          tgCall("deleteMessage", { chat_id: chatId, message_id: sent.result.message_id }).catch(() => {});
        }, 120_000);
      }
    }
    return;
  }

  const text = (msg.text || msg.caption || "").trim();
  if (!text) return;

  // 2. Anti-spam check for non-admin messages in groups
  if (isGroup && !text.startsWith("/")) {
    const senderId = msg.from?.id;
    const hitSpam = SPAM_PATTERNS.some((re) => re.test(text));
    if (hitSpam && !(await isGroupAdmin(chatId, senderId))) {
      await tgCall("deleteMessage", { chat_id: chatId, message_id: msg.message_id });
      const warn = await tgCall("sendMessage", {
        chat_id: chatId,
        text: `⚠️ 已自动移除疑似广告/交易信息。本群禁止买卖账号、中转站与无关推广，请遵守 /rules。`,
      });
      if (warn.ok && warn.result?.message_id) {
        setTimeout(() => {
          tgCall("deleteMessage", { chat_id: chatId, message_id: warn.result.message_id }).catch(() => {});
        }, 30_000);
      }
      return;
    }
  }

  // 3. Slash commands
  const match = text.match(/^\/([a-z0-9_]+)(?:@([a-z0-9_]+))?/i);
  if (!match) return;
  const cmd = match[1].toLowerCase();
  const targetBot = (match[2] || "").toLowerCase();
  if (targetBot && botUsername && targetBot !== botUsername.toLowerCase()) return;

  let replyText = "";
  if (cmd === "start" || cmd === "help") {
    replyText =
      `👋 你好！我是 Muse Switcher 官方助手。\n\n` +
      `可用指令：\n` +
      `• /download — 下载 macOS / Windows 最新版\n` +
      `• /release — 查看最新 GitHub Release 更新日志\n` +
      `• /docs — 官方使用文档与排障手册\n` +
      `• /faq — 常见问题速查\n` +
      `• /relay — 手机互联配对教程\n` +
      `• /sponsor — 开放生态、赞助与商务合作（Media Kit）\n` +
      `• /issue — 反馈 Bug 或提建议\n` +
      `• /rules — 查看本群群规`;
  } else if (cmd === "release") {
    replyText = await fetchLatestReleaseText();
  } else if (cmd === "partner") {
    const detail = text.replace(/^\/partner(?:@[a-z0-9_]+)?\s*/i, "").trim();
    if (!detail) {
      replyText = RESPONSES.sponsor;
    } else {
      if (ADMIN_CHAT_ID) {
        const fromUser = msg.from?.username ? `@${msg.from.username}` : `${msg.from?.first_name || "用户"} (id:${msg.from?.id})`;
        await tgCall("sendMessage", {
          chat_id: ADMIN_CHAT_ID,
          text: `📩 收到新的生态合作意向\n来自：${fromUser}\n内容：${detail}`,
          disable_web_page_preview: true,
        });
      }
      replyText = `✅ 已收到您的合作意向！您也可以直接私聊群主 @${ADMIN_USERNAME} 加快对接。\n\n实时 Media Kit：${SPONSOR_URL}`;
    }
  } else if (RESPONSES[cmd]) {
    replyText = RESPONSES[cmd];
  } else {
    return;
  }

  await tgCall("sendMessage", {
    chat_id: chatId,
    text: replyText,
    reply_to_message_id: isGroup ? msg.message_id : undefined,
    disable_web_page_preview: true,
  });
}

async function registerCommands() {
  await tgCall("setMyCommands", {
    commands: [
      { command: "download", description: "下载 macOS / Windows 最新版" },
      { command: "release", description: "查看最新 Release 更新日志" },
      { command: "docs", description: "官方使用文档与排障手册" },
      { command: "faq", description: "常见问题速查" },
      { command: "relay", description: "手机互联配对教程" },
      { command: "sponsor", description: "开放生态与商务合作 (Media Kit)" },
      { command: "issue", description: "反馈 Bug 或提建议" },
      { command: "rules", description: "查看本群群规" },
    ],
  });
}

async function pinEcosystemNotice(chatId) {
  const text =
    `📌 <b>Muse Switcher 官方导航 &amp; 开放生态合作</b>\n\n` +
    `• 官网与下载：<a href="${SITE_URL}">项目官网</a> ｜ <a href="${DOCS_URL}">使用文档</a> ｜ <a href="${REPO_URL}/releases/latest">GitHub Releases</a>\n` +
    `• 快捷指令：发送 <code>/download</code>、<code>/docs</code>、<code>/faq</code>、<code>/sponsor</code>\n\n` +
    `🤝 <b>开放生态与商务合作（早期红利窗口期）</b>\n` +
    `欢迎合规稳定的 <b>住宅代理 / AI API 聚合网关 / 云基础设施</b> 伙伴共建生态，支持客户端 <code>Muse Code</code> 内置合作预设位、官网生态推荐与联盟合作（CPS/CPA）。\n\n` +
    `如需洽谈赞助或生态合作，请查看实时 Media Kit，或直接私聊管理员 @${ADMIN_USERNAME} / 私聊本机器人发送 <code>/partner</code>。`;

  const sent = await tgCall("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    reply_markup: {
      inline_keyboard: [
        [
          { text: "📊 开放生态 & Media Kit", url: SPONSOR_URL },
          { text: "📚 使用文档", url: DOCS_URL },
        ],
        [
          { text: `💬 联系管理员 @${ADMIN_USERNAME} 洽谈合作`, url: `https://t.me/${ADMIN_USERNAME}` },
        ],
      ],
    },
  });
  if (!sent.ok || !sent.result?.message_id) {
    throw new Error(`sendMessage failed: ${JSON.stringify(sent)}`);
  }
  const pinned = await tgCall("pinChatMessage", {
    chat_id: chatId,
    message_id: sent.result.message_id,
    disable_notification: true,
  });
  console.log(`[tg-bot] Posted message ${sent.result.message_id} and pinned=${pinned.ok} in ${chatId}`);
}

async function main() {
  const me = await tgCall("getMe");
  if (!me.ok) {
    console.error("[tg-bot] Invalid bot token or network error.");
    process.exit(1);
  }
  botUsername = me.result.username || "";
  await registerCommands();

  const pinIdx = process.argv.indexOf("--pin-ecosystem");
  if (pinIdx !== -1) {
    const targetChat = process.argv[pinIdx + 1] || process.env.TELEGRAM_CHAT_ID;
    if (!targetChat) {
      console.error("[tg-bot] Usage: node tools/tg-bot/index.mjs --pin-ecosystem <chat_id>");
      process.exit(1);
    }
    await pinEcosystemNotice(targetChat);
    return;
  }

  console.log(`[tg-bot] Running as @${botUsername} (id=${me.result.id}) — long polling started.`);

  let offset = 0;
  while (true) {
    try {
      const res = await fetch(`${API_BASE}/getUpdates?timeout=30&offset=${offset}`);
      const data = await res.json();
      if (data.ok && Array.isArray(data.result)) {
        for (const upd of data.result) {
          offset = Math.max(offset, upd.update_id + 1);
          if (upd.message) {
            await handleMessage(upd.message);
          }
        }
      }
    } catch (err) {
      console.warn("[tg-bot] Polling error, retrying in 3s:", err.message);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

main();
