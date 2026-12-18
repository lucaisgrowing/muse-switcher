import { redactSensitiveText } from "../shared/group-templates";
import type { GroupChatMessage, GroupChatRecord } from "../shared/types";

export interface ShareCardOptions {
  group: GroupChatRecord;
  scope: "latest_round" | "all";
  theme: "light" | "dark";
  redactEmails: boolean;
}

export function selectShareMessages(
  group: GroupChatRecord,
  scope: "latest_round" | "all"
): GroupChatMessage[] {
  const msgs = group.messages.filter((m) => m.content.trim() || (m.attachments && m.attachments.length > 0));
  if (scope === "all") return msgs.slice(-24);
  let lastUserIdx = -1;
  for (let i = msgs.length - 1; i >= 0; i -= 1) {
    if (msgs[i].role === "user") {
      lastUserIdx = i;
      break;
    }
  }
  if (lastUserIdx < 0) return msgs.slice(-8);
  return msgs.slice(lastUserIdx);
}

function workflowModeLabel(mode: string): string {
  if (mode === "commander") return "指挥官模式";
  if (mode === "review") return "评审流水线";
  if (mode === "a2a_relay") return "A2A 接力";
  return "并行讨论";
}

function ellipsizeLine(s: string): string {
  const chars = Array.from(s);
  return (chars.length > 1 ? chars.slice(0, -1).join("") : s) + "…";
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const out: string[] = [];
  const paragraphs = text.replace(/\r\n?/g, "\n").split("\n");
  for (const para of paragraphs) {
    if (!para.trim()) {
      if (out.length > 0 && out[out.length - 1] !== "") out.push("");
      continue;
    }
    let cur = "";
    for (const ch of para) {
      const candidate = cur + ch;
      if (ctx.measureText(candidate).width > maxWidth && cur.length > 0) {
        out.push(cur);
        cur = ch;
        if (out.length >= maxLines) {
          out[out.length - 1] = ellipsizeLine(out[out.length - 1]);
          return out;
        }
      } else {
        cur = candidate;
      }
    }
    if (cur) out.push(cur);
    if (out.length >= maxLines) {
      out[out.length - 1] = ellipsizeLine(out[out.length - 1]);
      return out;
    }
  }
  return out;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Renders a crisp 2x Retina shareable PNG long-image of a Group Chat conversation.
 */
export async function renderGroupShareCardPng(opts: ShareCardOptions): Promise<string> {
  const { group, scope, theme, redactEmails } = opts;
  const dark = theme === "dark";
  const messages = selectShareMessages(group, scope);
  if (messages.length === 0) {
    throw new Error("当前群聊暂无可导出的消息");
  }

  const W = 760;
  const DPR = 2;
  const PAD = 32;
  const CARD_W = W - PAD * 2;
  const INNER_W = CARD_W - 44;

  const pal = dark
    ? {
        bg: "#0e131d",
        cardBg: "#151c29",
        userBg: "#192a47",
        userBorder: "#2c4c82",
        border: "#273144",
        text: "#edf2fb",
        sub: "#94a3b8",
        accent: "#60a5fa",
        badgeBg: "#1e2c44",
        quoteBg: "#1b2436",
      }
    : {
        bg: "#f5f3ee",
        cardBg: "#ffffff",
        userBg: "#eef5ff",
        userBorder: "#bfdbfe",
        border: "#e5e1d8",
        text: "#151923",
        sub: "#64748b",
        accent: "#0064e0",
        badgeBg: "#edf4ff",
        quoteBg: "#f8f7f4",
      };

  // Offscreen measure context
  const measureCanvas = document.createElement("canvas");
  measureCanvas.width = W;
  measureCanvas.height = 100;
  const mctx = measureCanvas.getContext("2d");
  if (!mctx) throw new Error("当前环境无法初始化画布渲染上下文");
  const bodyFont = '400 14.5px -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", sans-serif';
  const boldFont = '700 14px -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", sans-serif';
  const smallFont = '500 12px -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", sans-serif';

  interface LayoutItem {
    msg: GroupChatMessage;
    senderLabel: string;
    quoteLines: string[];
    bodyLines: string[];
    loadedImages: HTMLImageElement[];
    cardH: number;
  }

  const items: LayoutItem[] = [];
  for (const msg of messages) {
    const senderRaw = msg.role === "user" ? "提问" : msg.senderName;
    const senderLabel = redactEmails ? redactSensitiveText(senderRaw) : senderRaw;
    const bodyRaw = redactEmails ? redactSensitiveText(msg.content || "") : msg.content || "";
    const quoteRaw = msg.quote
      ? redactEmails
        ? redactSensitiveText(`回复 ${msg.quote.senderName}：${msg.quote.snippet}`)
        : `回复 ${msg.quote.senderName}：${msg.quote.snippet}`
      : "";

    mctx.font = smallFont;
    const quoteLines = quoteRaw ? wrapCanvasText(mctx, quoteRaw, INNER_W - 22, 2) : [];

    mctx.font = bodyFont;
    const bodyLines = wrapCanvasText(mctx, bodyRaw, INNER_W, 42);

    const loadedImages: HTMLImageElement[] = [];
    if (Array.isArray(msg.attachments)) {
      for (const att of msg.attachments.slice(0, 2)) {
        if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(att.dataUrl)) {
          const img = await loadImage(att.dataUrl);
          if (img) loadedImages.push(img);
        }
      }
    }

    let h = 22 + 24; // top pad + sender row
    if (quoteLines.length > 0) h += quoteLines.length * 18 + 18;
    if (bodyLines.length > 0) h += bodyLines.length * 22 + 8;
    if (loadedImages.length > 0) h += 146;
    h += 18; // bottom pad
    items.push({ msg, senderLabel, quoteLines, bodyLines, loadedImages, cardH: h });
  }

  const HEADER_H = 98;
  const FOOTER_H = 56;
  const GAP = 14;
  const contentH = items.reduce((acc, it) => acc + it.cardH + GAP, 0);
  const totalH = Math.min(10000, PAD + HEADER_H + contentH + FOOTER_H + PAD);
  const effDpr = totalH > 5800 ? 1 : DPR;

  const canvas = document.createElement("canvas");
  canvas.width = W * effDpr;
  canvas.height = totalH * effDpr;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("长图画布超出内存上限，请切换为「仅最后一轮」后重试");
  ctx.scale(effDpr, effDpr);

  // Background
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, W, totalH);

  // Subtle dot grid
  ctx.fillStyle = dark ? "rgba(255,255,255,0.035)" : "rgba(20,25,35,0.045)";
  for (let gx = 20; gx < W; gx += 24) {
    for (let gy = 20; gy < totalH; gy += 24) {
      ctx.fillRect(gx, gy, 1.5, 1.5);
    }
  }

  // Header card
  let y = PAD;
  drawRoundedRect(ctx, PAD, y, CARD_W, HEADER_H - 12, 16);
  ctx.fillStyle = pal.cardBg;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Brand dot + Group Title
  ctx.fillStyle = pal.accent;
  drawRoundedRect(ctx, PAD + 22, y + 22, 10, 10, 3);
  ctx.fill();

  const groupTitle = redactEmails ? redactSensitiveText(group.name) : group.name;
  ctx.font = '700 20px -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", sans-serif';
  ctx.fillStyle = pal.text;
  ctx.fillText(groupTitle.slice(0, 34), PAD + 40, y + 33);

  const metaLine = `${workflowModeLabel(group.workflowMode)} · ${group.members.length} 位协作专家 · ${new Date().toLocaleDateString("zh-CN")}`;
  ctx.font = smallFont;
  ctx.fillStyle = pal.sub;
  ctx.fillText(metaLine, PAD + 22, y + 62);

  // Right badge
  const badgeText = "Muse Switcher";
  ctx.font = '600 11.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  const bw = ctx.measureText(badgeText).width + 20;
  drawRoundedRect(ctx, PAD + CARD_W - bw - 20, y + 20, bw, 24, 999);
  ctx.fillStyle = pal.badgeBg;
  ctx.fill();
  ctx.fillStyle = pal.accent;
  ctx.fillText(badgeText, PAD + CARD_W - bw - 10, y + 36);

  y += HEADER_H;

  // Message cards
  for (const it of items) {
    if (y + it.cardH > totalH - FOOTER_H) break;
    const isUser = it.msg.role === "user";
    drawRoundedRect(ctx, PAD, y, CARD_W, it.cardH, 14);
    ctx.fillStyle = isUser ? pal.userBg : pal.cardBg;
    ctx.fill();
    ctx.strokeStyle = isUser ? pal.userBorder : pal.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    let cy = y + 28;
    ctx.font = boldFont;
    ctx.fillStyle = isUser ? pal.accent : pal.text;
    ctx.fillText(it.senderLabel, PAD + 22, cy);

    if (it.msg.stageLabel) {
      const nameW = ctx.measureText(it.senderLabel).width;
      ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      const sw = ctx.measureText(it.msg.stageLabel).width + 14;
      drawRoundedRect(ctx, PAD + 22 + nameW + 10, cy - 12, sw, 19, 999);
      ctx.fillStyle = pal.badgeBg;
      ctx.fill();
      ctx.fillStyle = pal.accent;
      ctx.fillText(it.msg.stageLabel, PAD + 22 + nameW + 17, cy + 1);
    }

    cy += 18;

    if (it.quoteLines.length > 0) {
      const qh = it.quoteLines.length * 18 + 10;
      drawRoundedRect(ctx, PAD + 22, cy - 4, INNER_W, qh, 8);
      ctx.fillStyle = pal.quoteBg;
      ctx.fill();
      ctx.fillStyle = pal.accent;
      ctx.fillRect(PAD + 22, cy - 4, 3, qh);
      ctx.font = smallFont;
      ctx.fillStyle = pal.sub;
      let qy = cy + 12;
      for (const ql of it.quoteLines) {
        ctx.fillText(ql, PAD + 34, qy);
        qy += 18;
      }
      cy += qh + 10;
    }

    ctx.font = bodyFont;
    ctx.fillStyle = pal.text;
    for (const ln of it.bodyLines) {
      if (ln) ctx.fillText(ln, PAD + 22, cy + 10);
      cy += 22;
    }

    if (it.loadedImages.length > 0) {
      cy += 6;
      let ix = PAD + 22;
      for (const img of it.loadedImages) {
        const aspect = img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1.4;
        const ih = 128;
        const iw = Math.min(260, Math.round(ih * aspect));
        ctx.save();
        drawRoundedRect(ctx, ix, cy, iw, ih, 8);
        ctx.clip();
        ctx.drawImage(img, ix, cy, iw, ih);
        ctx.restore();
        ix += iw + 12;
      }
    }

    y += it.cardH + GAP;
  }

  // Footer watermark
  const footY = totalH - PAD - 12;
  ctx.font = '500 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.fillStyle = pal.sub;
  ctx.fillText("Generated by Muse Switcher · 多号群聊协作", PAD + 6, footY);
  const rightMark = "museswitcher.org";
  const rw = ctx.measureText(rightMark).width;
  ctx.fillStyle = pal.accent;
  ctx.fillText(rightMark, PAD + CARD_W - rw - 6, footY);

  const dataUrl = canvas.toDataURL("image/png");
  if (!dataUrl.startsWith("data:image/png;base64,") || dataUrl.length <= 64) {
    throw new Error("长图导出失败（内容过长），请切换为「仅最后一轮」后重试");
  }
  return dataUrl;
}
