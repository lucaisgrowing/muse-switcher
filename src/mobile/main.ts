import {
  buildPairingShareUrl,
  clearConnection,
  consumeUrlPairing,
  loadSavedConnection,
  parsePairingInput,
  RelayTransport,
  saveConnection,
  syncUrlHash,
  type ConnectionConfig,
  type TransportStatus,
} from "./transport";

interface QuotaDetail {
  planLabel: string;
  planValue: string;
  planSubtext: string | null;
  planUsedPercent: number | null;
  extraLabel: string | null;
  extraValue: string | null;
  extraSubtext: string | null;
  extraUsedPercent: number | null;
}

interface MobileAccount {
  id: string;
  alias: string;
  email: string | null;
  avatarUrl: string | null;
  authState: "unknown" | "authenticated" | "logged_out";
  botState: "idle" | "working" | "needs_auth";
  quotaText: string | null;
  quotaPercent: number | null;
  quotaDetail: QuotaDetail | null;
  pinned?: boolean;
  tags?: string[];
  warm?: boolean;
}

interface MobileGroupMember {
  kind: string;
  id: string;
  name: string;
}

interface MobileGroupMessage {
  id: string;
  role: "user" | "member";
  senderName: string;
  content: string;
  status: string;
  error?: string | null;
  createdAtMs: number;
}

interface MobileGroup {
  id: string;
  name: string;
  workflowMode: string;
  members: MobileGroupMember[];
  messageCount: number;
  lastPreview: string;
  messages?: MobileGroupMessage[];
}

interface QuickPrompt {
  id: string;
  label: string;
  content: string;
}

interface RelaySnapshot {
  hostName: string;
  platform: string;
  appVersion: string;
  activeAccountId: string | null;
  accounts: MobileAccount[];
  groups: MobileGroup[];
  quickPrompts: QuickPrompt[];
  ts: number;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface RelayChatData {
  accountId: string;
  title: string;
  url: string;
  isGenerating: boolean;
  hasPendingApproval: boolean;
  messages: ChatMessage[];
}

type TabKey = "accounts" | "groups" | "connection";

let transport: RelayTransport | null = null;
let transportStatus: TransportStatus = { connected: false, hostOnline: false, latencyMs: null, error: null };
let snapshot: RelaySnapshot | null = null;
let activeTab: TabKey = "accounts";
let openAccountId: string | null = null;
let openGroupId: string | null = null;
let chatCache = new Map<string, RelayChatData>();
let optimisticUserMsg = new Map<string, { text: string; atMs: number }>();
let groupCache = new Map<string, MobileGroup>();
let sending = false;
let toastMsg: string | null = null;
let toastTimer: number | null = null;
let pollTimer: number | null = null;
let lastRenderedMsgCount = 0;

function esc(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderMarkdownLite(raw: string): string {
  let html = esc(raw);
  html = html.replace(/```([\s\S]*?)```/g, (_m, code) => `<pre><code>${code.trim()}</code></pre>`);
  html = html.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  html = html.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  return html;
}

function showToast(msg: string, ms = 2400): void {
  toastMsg = msg;
  renderToast();
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastMsg = null;
    renderToast();
  }, ms);
}

function renderToast(): void {
  let el = document.getElementById("muse-mobile-toast");
  if (!toastMsg) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement("div");
    el.id = "muse-mobile-toast";
    el.className = "toast";
    document.body.appendChild(el);
  }
  el.textContent = toastMsg;
}

function initials(name: string): string {
  const s = (name || "M").trim();
  return s.slice(0, 1).toUpperCase();
}

function statusBadgeHtml(acc: MobileAccount): string {
  if (acc.botState === "needs_auth") {
    return `<span class="badge warn"><span class="pulse-dot"></span>待授权</span>`;
  }
  if (acc.botState === "working") {
    return `<span class="badge working"><span class="pulse-dot"></span>工作中</span>`;
  }
  if (acc.authState === "authenticated") {
    return `<span class="badge ok">在线</span>`;
  }
  if (acc.authState === "logged_out") {
    return `<span class="badge err">需登录</span>`;
  }
  return `<span class="badge">待同步</span>`;
}

function quotaHtml(acc: MobileAccount): string {
  const q = acc.quotaDetail;
  if (!q && !acc.quotaText && acc.quotaPercent == null) return "";
  if (q) {
    const p = q.planUsedPercent ?? acc.quotaPercent ?? 0;
    const extraLine = q.extraLabel
      ? `<div class="quota-row"><span>${esc(q.extraLabel)}</span><strong>${esc(q.extraValue || "")}</strong></div>${
          q.extraUsedPercent != null
            ? `<div class="quota-bar"><div class="quota-fill extra" style="width:${Math.min(100, Math.max(0, q.extraUsedPercent))}%"></div></div>`
            : ""
        }`
      : "";
    return `
      <div class="quota-box">
        <div class="quota-row">
          <span>${esc(q.planLabel || "套餐额度")}</span>
          <strong>${esc(q.planValue || `${p}%`)}</strong>
        </div>
        <div class="quota-bar"><div class="quota-fill ${p >= 98 ? "full" : ""}" style="width:${Math.min(100, Math.max(0, p))}%"></div></div>
        ${q.planSubtext ? `<div class="quota-row"><span>${esc(q.planSubtext)}</span></div>` : ""}
        ${extraLine}
      </div>
    `;
  }
  const p = acc.quotaPercent ?? 0;
  return `
    <div class="quota-box">
      <div class="quota-row"><span>使用额度</span><strong>${esc(acc.quotaText || `${p}%`)}</strong></div>
      ${acc.quotaPercent != null ? `<div class="quota-bar"><div class="quota-fill ${p >= 98 ? "full" : ""}" style="width:${Math.min(100, Math.max(0, p))}%"></div></div>` : ""}
    </div>
  `;
}

function connDotClass(): string {
  if (!transport) return "";
  if (transportStatus.connected && transportStatus.hostOnline) return "ok";
  if (transportStatus.connected) return "warn";
  return "err";
}

function renderPairingScreen(): string {
  return `
    <header class="app-header">
      <div class="header-left">
        <div class="avatar sm" style="background:transparent"><img src="./icon-192.png" alt="Muse Switcher" /></div>
        <div>
          <div class="header-title">Muse Switcher 手机互联</div>
          <div class="header-sub">通过一个移动端管理电脑上的全部 Muse 账号</div>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      <div class="card">
        <h2>扫码或粘贴配对链接</h2>
        <p>在电脑端 Muse Switcher 打开顶栏「手机互联」开启服务，直接用手机相机扫描二维码即可自动连接；也可以复制配对链接粘贴在下方：</p>
        <div class="field">
          <label for="pair-url-input">完整配对链接（请从电脑端点「复制配对链接」）</label>
          <textarea id="pair-url-input" rows="3" autocapitalize="none" autocorrect="off" placeholder="粘贴电脑端复制的完整链接（必须包含 #pair=... 或 #relay=...&room=...&key=...）"></textarea>
        </div>
        <button id="btn-pair-submit" class="btn primary" style="width:100%">连接电脑端</button>
      </div>
      <div class="card">
        <h2>提示</h2>
        <p>• <strong>局域网 / Tailscale 直连</strong>：手机和电脑在同一 Wi-Fi（或 Tailscale）下零配置直连。</p>
        <p style="margin-bottom:0">• <strong>出门 4G/5G 远程连接</strong>：可在电脑端配置免费的 Cloudflare Worker 中继地址，所有对话经 AES-256-GCM 端到端加密传输。</p>
      </div>
    </main>
  `;
}

function renderBottomTabs(): string {
  const accCount = snapshot?.accounts.length ?? 0;
  const grpCount = snapshot?.groups.length ?? 0;
  return `
    <nav class="tab-bar" aria-label="主导航">
      <button class="tab-btn ${activeTab === "accounts" ? "active" : ""}" data-tab="accounts">
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        <span>账号${accCount ? ` (${accCount})` : ""}</span>
      </button>
      <button class="tab-btn ${activeTab === "groups" ? "active" : ""}" data-tab="groups">
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
        <span>群聊${grpCount ? ` (${grpCount})` : ""}</span>
      </button>
      <button class="tab-btn ${activeTab === "connection" ? "active" : ""}" data-tab="connection">
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>
        <span>连接</span>
      </button>
    </nav>
  `;
}

function renderAccountsTab(): string {
  const accounts = snapshot?.accounts ?? [];
  const sorted = [...accounts].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  const statusSub = transportStatus.error
    ? transportStatus.error
    : transport?.config.mode === "relay"
      ? `公网端到端加密${transportStatus.latencyMs != null ? ` · ${transportStatus.latencyMs}ms` : ""}`
      : `局域网直连${transportStatus.latencyMs != null ? ` · ${transportStatus.latencyMs}ms` : ""}`;

  return `
    <header class="app-header">
      <div class="header-left">
        <span class="conn-dot ${connDotClass()}"></span>
        <div style="min-width:0">
          <div class="header-title">Muse 账号</div>
          <div class="header-sub">${esc(statusSub)}</div>
        </div>
      </div>
      <div class="header-actions">
        <button class="btn sm" id="btn-best-account" title="打开最充裕账号">⚡ 最充裕</button>
        <button class="icon-btn" id="btn-refresh-snapshot" aria-label="刷新状态">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
    </header>
    <main class="main-scroll">
      ${
        sorted.length === 0
          ? `<div class="empty-state">${snapshot ? "电脑端还没有添加 Muse 账号" : "正在连接电脑端 Muse Switcher…"}</div>`
          : `<div class="section-list">
              ${sorted
                .map((acc) => {
                  const av = acc.avatarUrl
                    ? `<img src="${esc(acc.avatarUrl)}" alt="" />`
                    : esc(initials(acc.alias));
                  const isActive = snapshot?.activeAccountId === acc.id;
                  return `
                    <article class="account-card ${isActive ? "active-desktop" : ""}" data-open-account="${esc(acc.id)}">
                      <div class="acc-top">
                        <div class="avatar">${av}</div>
                        <div class="acc-meta">
                          <div class="acc-name-row">
                            <span class="acc-name">${acc.pinned ? "📌 " : ""}${esc(acc.alias)}</span>
                            ${statusBadgeHtml(acc)}
                          </div>
                          <div class="acc-email">${esc(acc.email || "点击进入对话")}</div>
                        </div>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                      </div>
                      ${quotaHtml(acc)}
                    </article>
                  `;
                })
                .join("")}
            </div>`
      }
    </main>
    ${renderBottomTabs()}
  `;
}

function renderAccountChatScreen(accountId: string): string {
  const acc = snapshot?.accounts.find((a) => a.id === accountId);
  const chat = chatCache.get(accountId);
  const opt = optimisticUserMsg.get(accountId);
  const msgs: ChatMessage[] = [...(chat?.messages ?? [])];
  if (opt && Date.now() - opt.atMs < 45000) {
    const alreadyIn = msgs.some((m) => m.role === "user" && m.content.trim() === opt.text.trim());
    if (!alreadyIn) msgs.push({ role: "user", content: opt.text });
  }
  const isWorking = Boolean(chat?.isGenerating || acc?.botState === "working");
  const needsApproval = Boolean(chat?.hasPendingApproval || acc?.botState === "needs_auth");
  const quickPrompts = snapshot?.quickPrompts ?? [];

  return `
    <header class="app-header">
      <div class="header-left">
        <button class="icon-btn" id="btn-back-list" aria-label="返回">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <div class="avatar sm">${acc?.avatarUrl ? `<img src="${esc(acc.avatarUrl)}" alt="" />` : esc(initials(acc?.alias || "M"))}</div>
        <div style="min-width:0">
          <div class="header-title" style="font-size:16px">${esc(acc?.alias || "Muse")}</div>
          <div class="header-sub">${isWorking ? "Muse 正在生成回复…" : esc(chat?.title || acc?.email || "已连接")}</div>
        </div>
      </div>
      <div class="header-actions">
        <button class="btn sm" id="btn-handoff-chat" title="带上下文切到最充裕号继续聊">↪ 续聊</button>
        <button class="icon-btn" id="btn-new-chat" title="新对话" aria-label="新对话">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        </button>
        <button class="icon-btn" id="btn-refresh-chat" title="刷新消息" aria-label="刷新消息">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
    </header>
    ${
      needsApproval
        ? `<div class="approval-banner">
            <span>⚠️ 该账号有待确认的工具授权</span>
            <button class="btn sm primary" id="btn-approve-pending">一键允许</button>
          </div>`
        : ""
    }
    <div class="chat-messages" id="chat-messages-scroll">
      ${
        msgs.length === 0
          ? `<div class="empty-state">${chat ? "当前会话暂无消息，直接发一条消息开始吧" : "正在从电脑端读取当前对话…"}</div>`
          : msgs
              .map(
                (m) => `
                <div class="msg-row ${m.role}">
                  <div class="bubble">${renderMarkdownLite(m.content)}</div>
                </div>
              `
              )
              .join("")
      }
      ${
        isWorking
          ? `<div class="msg-row assistant">
              <div class="bubble" style="display:flex;align-items:center;gap:8px;color:var(--text-muted)">
                <span class="pulse-dot" style="color:var(--primary)"></span>
                <span>Muse 正在处理中…</span>
              </div>
            </div>`
          : ""
      }
    </div>
    ${
      quickPrompts.length
        ? `<div class="quick-chips">
            ${quickPrompts
              .map((qp) => `<button class="chip" data-quick-prompt="${esc(qp.content)}">${esc(qp.label)}</button>`)
              .join("")}
          </div>`
        : ""
    }
    <div class="composer-bar">
      <textarea id="chat-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="给 ${esc(acc?.alias || "Muse")} 发消息…"></textarea>
      <button id="btn-send-chat" class="send-btn" ${sending ? "disabled" : ""} aria-label="发送">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
      </button>
    </div>
  `;
}

function renderGroupsTab(): string {
  const groups = snapshot?.groups ?? [];
  return `
    <header class="app-header">
      <div class="header-left">
        <span class="conn-dot ${connDotClass()}"></span>
        <div>
          <div class="header-title">多账号群聊</div>
          <div class="header-sub">支持 @成员 与 @Muse 自动选号</div>
        </div>
      </div>
      <div class="header-actions">
        <button class="icon-btn" id="btn-refresh-snapshot" aria-label="刷新">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
    </header>
    <main class="main-scroll">
      ${
        groups.length === 0
          ? `<div class="empty-state">电脑端还没有创建群聊，可在电脑端「群聊室」新建</div>`
          : `<div class="section-list">
              ${groups
                .map(
                  (g) => `
                  <article class="group-card" data-open-group="${esc(g.id)}">
                    <div class="acc-top">
                      <div class="avatar" style="background:linear-gradient(135deg,#6366f1,#8b5cf6)">群</div>
                      <div class="acc-meta">
                        <div class="acc-name-row">
                          <span class="acc-name">${esc(g.name)}</span>
                          <span class="badge">${g.members.length} 成员</span>
                        </div>
                        <div class="acc-email">${esc(g.lastPreview || `${g.messageCount} 条消息`)}</div>
                      </div>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                    </div>
                  </article>
                `
                )
                .join("")}
            </div>`
      }
    </main>
    ${renderBottomTabs()}
  `;
}

function renderGroupChatScreen(groupId: string): string {
  const grp = groupCache.get(groupId) || snapshot?.groups.find((g) => g.id === groupId);
  const msgs = grp?.messages ?? [];
  const members = grp?.members ?? [];

  return `
    <header class="app-header">
      <div class="header-left">
        <button class="icon-btn" id="btn-back-list" aria-label="返回">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <div style="min-width:0">
          <div class="header-title" style="font-size:16px">${esc(grp?.name || "群聊")}</div>
          <div class="header-sub">${members.length} 位成员 · ${esc(grp?.workflowMode || "parallel")}</div>
        </div>
      </div>
      <div class="header-actions">
        <button class="icon-btn" id="btn-refresh-group" aria-label="刷新群聊">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
    </header>
    <div class="chat-messages" id="chat-messages-scroll">
      ${
        msgs.length === 0
          ? `<div class="empty-state">群聊还没有消息，点下方 @成员 或直接发送</div>`
          : msgs
              .map((m) => {
                const isUser = m.role === "user";
                const statusTag =
                  m.status === "streaming" || m.status === "pending"
                    ? `<span class="badge working"><span class="pulse-dot"></span>回复中</span>`
                    : m.status === "error" || m.status === "needs_auth"
                      ? `<span class="badge err">${m.status === "needs_auth" ? "待授权" : "失败"}</span>`
                      : "";
                return `
                  <div class="msg-row ${isUser ? "user" : "assistant"}">
                    ${!isUser ? `<div class="msg-sender">${esc(m.senderName)} ${statusTag}</div>` : ""}
                    <div class="bubble">${renderMarkdownLite(m.content || m.error || (m.status === "pending" ? "等待响应…" : ""))}</div>
                  </div>
                `;
              })
              .join("")
      }
    </div>
    <div class="quick-chips">
      <button class="chip" data-mention="@Muse ">@Muse 自动选号</button>
      ${members.map((m) => `<button class="chip" data-mention="@${esc(m.name)} ">@${esc(m.name)}</button>`).join("")}
    </div>
    <div class="composer-bar">
      <textarea id="group-input" class="composer-input" rows="1" enterkeyhint="send" placeholder="在群里发言，可 @成员 或 @Muse…"></textarea>
      <button id="btn-send-group" class="send-btn" ${sending ? "disabled" : ""} aria-label="发送">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
      </button>
    </div>
  `;
}

function renderConnectionTab(): string {
  const cfg = transport?.config;
  return `
    <header class="app-header">
      <div class="header-left">
        <span class="conn-dot ${connDotClass()}"></span>
        <div>
          <div class="header-title">连接状态</div>
          <div class="header-sub">${transportStatus.hostOnline ? "电脑端在线" : transportStatus.error || "等待连接"}</div>
        </div>
      </div>
    </header>
    <main class="main-scroll">
      <div class="card">
        <h2>当前配对信息</h2>
        <div class="kv-row"><span>连接方式</span><span>${cfg?.mode === "relay" ? "公网端到端加密 Relay" : "局域网 / Tailscale 直连"}</span></div>
        <div class="kv-row"><span>目标地址</span><span>${esc(cfg?.mode === "relay" ? cfg.relayUrl : cfg?.hostUrl || "-")}</span></div>
        <div class="kv-row"><span>电脑端主机</span><span>${esc(snapshot?.hostName || "-")} (${esc(snapshot?.platform || "-")})</span></div>
        <div class="kv-row"><span>桌面端版本</span><span>${snapshot?.appVersion ? `v${esc(snapshot.appVersion)}` : "-"}</span></div>
        <div class="kv-row"><span>往返延迟</span><span>${transportStatus.latencyMs != null ? `${transportStatus.latencyMs} ms` : "-"}</span></div>
        <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
          <button id="btn-copy-pair-url" class="btn" style="flex:1">复制配对链接</button>
          <button id="btn-reconnect" class="btn primary" style="flex:1">重新连接</button>
          <button id="btn-unpair" class="btn danger" style="flex:1">解除配对</button>
        </div>
      </div>
      <div class="card">
        <h2>添加到手机主屏幕</h2>
        <p style="margin-bottom:0">• <strong>iPhone Safari</strong>：点底部「分享」按钮 →「添加到主屏幕」，即可像原生 App 一样全屏打开。<br/>• <strong>Android Chrome</strong>：点右上角菜单 →「安装应用 / 添加到主屏幕」。</p>
      </div>
    </main>
    ${renderBottomTabs()}
  `;
}

function render(): void {
  const root = document.getElementById("app");
  if (!root) return;

  // Preserve active input value/selection during background poll re-renders
  const activeEl = document.activeElement as HTMLTextAreaElement | HTMLInputElement | null;
  const activeId = activeEl?.id || "";
  const savedInputVal = activeEl && (activeId === "chat-input" || activeId === "group-input" || activeId === "pair-url-input") ? activeEl.value : null;

  if (!transport) {
    root.innerHTML = renderPairingScreen();
  } else if (openAccountId) {
    root.innerHTML = renderAccountChatScreen(openAccountId);
  } else if (openGroupId) {
    root.innerHTML = renderGroupChatScreen(openGroupId);
  } else if (activeTab === "groups") {
    root.innerHTML = renderGroupsTab();
  } else if (activeTab === "connection") {
    root.innerHTML = renderConnectionTab();
  } else {
    root.innerHTML = renderAccountsTab();
  }

  if (savedInputVal !== null && activeId) {
    const restored = document.getElementById(activeId) as HTMLTextAreaElement | HTMLInputElement | null;
    if (restored) {
      restored.value = savedInputVal;
      restored.focus();
    }
  }

  // Auto-scroll chat to bottom when message count increases
  const scrollBox = document.getElementById("chat-messages-scroll");
  if (scrollBox) {
    const curCount = scrollBox.querySelectorAll(".msg-row").length;
    if (curCount !== lastRenderedMsgCount) {
      scrollBox.scrollTop = scrollBox.scrollHeight;
      lastRenderedMsgCount = curCount;
    }
  } else {
    lastRenderedMsgCount = 0;
  }

  bindEvents();
}

async function fetchSnapshot(silent = true): Promise<void> {
  if (!transport) return;
  try {
    snapshot = await transport.rpc<RelaySnapshot>("relay.snapshot");
    render();
  } catch (e) {
    if (!silent) showToast(e instanceof Error ? e.message : "刷新失败");
    render();
  }
}

async function fetchAccountChat(accountId: string, silent = true): Promise<void> {
  if (!transport) return;
  try {
    const data = await transport.rpc<RelayChatData>("relay.getChat", { accountId });
    chatCache.set(accountId, data);
    if (openAccountId === accountId) render();
  } catch (e) {
    if (!silent) showToast(e instanceof Error ? e.message : "读取对话失败");
  }
}

async function fetchGroupDetail(groupId: string, silent = true): Promise<void> {
  if (!transport) return;
  try {
    const data = await transport.rpc<MobileGroup>("relay.getGroup", { groupId });
    groupCache.set(groupId, data);
    if (openGroupId === groupId) render();
  } catch (e) {
    if (!silent) showToast(e instanceof Error ? e.message : "读取群聊失败");
  }
}

function schedulePolling(): void {
  if (pollTimer) window.clearInterval(pollTimer);
  pollTimer = window.setInterval(() => {
    if (!transport || document.hidden) return;
    if (openAccountId) {
      void fetchAccountChat(openAccountId, true);
    } else if (openGroupId) {
      void fetchGroupDetail(openGroupId, true);
    } else {
      void fetchSnapshot(true);
    }
  }, 2400);
}

async function initConnection(cfg: ConnectionConfig): Promise<void> {
  syncUrlHash(cfg);
  transport?.destroy();
  transport = new RelayTransport(cfg, (s) => {
    transportStatus = s;
    const dot = document.querySelector(".conn-dot");
    if (dot) dot.className = `conn-dot ${connDotClass()}`;
  });
  render();
  await transport.connect();
  if (cfg.mode === "relay") {
    window.setTimeout(() => void fetchSnapshot(true), 600);
  } else {
    await fetchSnapshot(false);
  }
  schedulePolling();
}

function bindEvents(): void {
  document.getElementById("btn-pair-submit")?.addEventListener("click", () => {
    const raw = (document.getElementById("pair-url-input") as HTMLTextAreaElement | null)?.value || "";
    const parsed = parsePairingInput(raw, window.location.origin);
    if (!parsed) {
      if (/^wss?:\/\//i.test(raw.trim()) || raw.includes(".workers.dev")) {
        showToast("这是裸中继地址，请回到电脑端点击「复制外网配对链接」（含房间号与密钥）再粘贴", 4000);
      } else {
        showToast("无法识别配对链接，请从电脑端点击「复制配对链接」粘贴完整链接", 3200);
      }
      return;
    }
    saveConnection(parsed);
    void initConnection(parsed);
    showToast("配对成功，正在连接电脑端…");
  });

  document.querySelectorAll<HTMLElement>("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTab = (btn.dataset.tab as TabKey) || "accounts";
      openAccountId = null;
      openGroupId = null;
      render();
      void fetchSnapshot(true);
    });
  });

  document.getElementById("btn-refresh-snapshot")?.addEventListener("click", async () => {
    showToast("正在同步电脑端状态…", 1200);
    try {
      await transport?.rpc("relay.refreshQuota", {});
    } catch {
      // fallback to snapshot
    }
    await fetchSnapshot(false);
  });

  document.getElementById("btn-best-account")?.addEventListener("click", async () => {
    if (!transport) return;
    try {
      const res = await transport.rpc<{ accountId: string; alias?: string }>("relay.switchBest", { handoff: false });
      if (res?.accountId) {
        openAccountId = res.accountId;
        lastRenderedMsgCount = 0;
        showToast(`已切换至最充裕号：${res.alias || ""}`);
        render();
        await fetchAccountChat(res.accountId, false);
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : "切换失败");
    }
  });

  document.querySelectorAll<HTMLElement>("[data-open-account]").forEach((card) => {
    card.addEventListener("click", () => {
      const id = card.dataset.openAccount;
      if (!id) return;
      openAccountId = id;
      lastRenderedMsgCount = 0;
      render();
      void fetchAccountChat(id, false);
    });
  });

  document.querySelectorAll<HTMLElement>("[data-open-group]").forEach((card) => {
    card.addEventListener("click", () => {
      const id = card.dataset.openGroup;
      if (!id) return;
      openGroupId = id;
      lastRenderedMsgCount = 0;
      render();
      void fetchGroupDetail(id, false);
    });
  });

  document.getElementById("btn-back-list")?.addEventListener("click", () => {
    openAccountId = null;
    openGroupId = null;
    render();
    void fetchSnapshot(true);
  });

  document.getElementById("btn-refresh-chat")?.addEventListener("click", () => {
    if (openAccountId) void fetchAccountChat(openAccountId, false);
  });

  document.getElementById("btn-refresh-group")?.addEventListener("click", () => {
    if (openGroupId) void fetchGroupDetail(openGroupId, false);
  });

  document.getElementById("btn-new-chat")?.addEventListener("click", async () => {
    if (!openAccountId || !transport) return;
    try {
      await transport.rpc("relay.newChat", { accountId: openAccountId });
      chatCache.delete(openAccountId);
      optimisticUserMsg.delete(openAccountId);
      showToast("已开启新对话");
      render();
      window.setTimeout(() => openAccountId && void fetchAccountChat(openAccountId, true), 1200);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "开启新对话失败");
    }
  });

  document.getElementById("btn-handoff-chat")?.addEventListener("click", async () => {
    if (!openAccountId || !transport) return;
    showToast("正在提取上下文并切换最充裕号…");
    try {
      const res = await transport.rpc<{ accountId: string; alias?: string }>("relay.switchBest", {
        currentAccountId: openAccountId,
        handoff: true,
      });
      if (res?.accountId) {
        openAccountId = res.accountId;
        lastRenderedMsgCount = 0;
        showToast(`已续聊切换至 ${res.alias || "最充裕号"}`);
        render();
        window.setTimeout(() => openAccountId && void fetchAccountChat(openAccountId, true), 1000);
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : "跨号续聊失败");
    }
  });

  document.getElementById("btn-approve-pending")?.addEventListener("click", async () => {
    if (!openAccountId || !transport) return;
    try {
      await transport.rpc("relay.approvePending", { accountId: openAccountId });
      showToast("已发送允许指令");
      window.setTimeout(() => openAccountId && void fetchAccountChat(openAccountId, true), 900);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "授权操作失败");
    }
  });

  document.querySelectorAll<HTMLElement>("[data-quick-prompt]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const input = document.getElementById("chat-input") as HTMLTextAreaElement | null;
      if (!input) return;
      input.value = chip.dataset.quickPrompt || "";
      input.focus();
    });
  });

  document.querySelectorAll<HTMLElement>("[data-mention]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const input = document.getElementById("group-input") as HTMLTextAreaElement | null;
      if (!input) return;
      const m = chip.dataset.mention || "";
      input.value = input.value ? `${input.value.trimEnd()} ${m}` : m;
      input.focus();
    });
  });

  const sendChatNow = async () => {
    const input = document.getElementById("chat-input") as HTMLTextAreaElement | null;
    if (!input || !openAccountId || !transport || sending) return;
    const text = input.value.trim();
    if (!text) return;
    const targetId = openAccountId;
    sending = true;
    input.value = "";
    optimisticUserMsg.set(targetId, { text, atMs: Date.now() });
    render();
    try {
      await transport.rpc("relay.sendChat", { accountId: targetId, text }, 35000);
      showToast("已发送，等待 Muse 回复…", 1500);
      window.setTimeout(() => openAccountId === targetId && void fetchAccountChat(targetId, true), 900);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "发送失败");
    } finally {
      sending = false;
      render();
    }
  };

  document.getElementById("btn-send-chat")?.addEventListener("click", () => void sendChatNow());
  document.getElementById("chat-input")?.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey && !(ev as KeyboardEvent).isComposing) {
      ev.preventDefault();
      void sendChatNow();
    }
  });

  const sendGroupNow = async () => {
    const input = document.getElementById("group-input") as HTMLTextAreaElement | null;
    if (!input || !openGroupId || !transport || sending) return;
    const text = input.value.trim();
    if (!text) return;
    const gid = openGroupId;
    sending = true;
    input.value = "";
    render();
    try {
      await transport.rpc("relay.sendGroup", { groupId: gid, text }, 35000);
      await fetchGroupDetail(gid, true);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "群聊发送失败");
    } finally {
      sending = false;
      render();
    }
  };

  document.getElementById("btn-send-group")?.addEventListener("click", () => void sendGroupNow());
  document.getElementById("group-input")?.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey && !(ev as KeyboardEvent).isComposing) {
      ev.preventDefault();
      void sendGroupNow();
    }
  });

  document.getElementById("btn-copy-pair-url")?.addEventListener("click", async () => {
    if (!transport) return;
    const url = buildPairingShareUrl(transport.config);
    try {
      await navigator.clipboard.writeText(url);
      showToast("已复制完整配对链接，可在 Safari 直接打开");
    } catch {
      showToast("请直接复制浏览器地址栏链接即可", 2800);
    }
  });

  document.getElementById("btn-reconnect")?.addEventListener("click", () => {
    if (transport) {
      void initConnection(transport.config);
      showToast("正在重新连接…");
    }
  });

  document.getElementById("btn-unpair")?.addEventListener("click", () => {
    transport?.destroy();
    transport = null;
    snapshot = null;
    chatCache.clear();
    groupCache.clear();
    openAccountId = null;
    openGroupId = null;
    clearConnection();
    showToast("已解除配对");
    render();
  });
}

// Register PWA service worker when supported
if ("serviceWorker" in navigator && window.location.protocol !== "file:") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

// Bootstrap
const fromHash = consumeUrlPairing();
const saved = fromHash || loadSavedConnection();
if (saved) {
  void initConnection(saved);
} else {
  render();
}
