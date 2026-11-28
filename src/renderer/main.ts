import { formatRemainingExpiry } from "../shared/quota";
import { BUILTIN_SKILL_PRESETS, SAMPLE_CUSTOM_PLUGIN_MANIFEST } from "../shared/skills-plugins";
import type {
  AppSection,
  ExternalAgentKind,
  GroupChatRecord,
  GroupSharedSkill,
  GroupWorkflowMode,
  ManagerSnapshot,
  MemberKey,
  MemberKind,
  MuseAccountRecord,
  SkillScope,
} from "../shared/types";
import type { MuseDesktopApi } from "./bridge";
import { createNativeMuseApi } from "./bridge";
import { BRAND_LOGO_SVG, ICO } from "./icons";

const api: MuseDesktopApi = createNativeMuseApi();
let snapshot: ManagerSnapshot | null = null;
let localToast: { text: string; isError: boolean } | null = null;
let toastTimer: number | null = null;

// Local UI state
let skillsTab: "skills" | "plugins" = "skills";
let skillSearch = "";
let selectedGroupTargets: MemberKey[] = [];
let selectedAutoChannels: MemberKind[] = [];
let groupDraftInput = "";
let syncPassphrase = "";

const AVATAR_GRADIENTS = [
  "linear-gradient(135deg, #4f46e5, #7c3aed)",
  "linear-gradient(135deg, #0284c7, #2563eb)",
  "linear-gradient(135deg, #059669, #0d9488)",
  "linear-gradient(135deg, #d97706, #ea580c)",
  "linear-gradient(135deg, #db2777, #9333ea)",
  "linear-gradient(135deg, #0891b2, #4f46e5)",
];

function avatarGradientFor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
}

type ModalState =
  | null
  | {
      kind: "account";
      editingId: string | null;
      alias: string;
      note: string;
      proxyUrl: string;
      timezone: string;
      cookieText: string;
      proxyTestMsg: string;
    }
  | {
      kind: "group";
      editingId: string | null;
      name: string;
      members: MemberKey[];
    }
  | {
      kind: "external_agents";
      editingId: string | null;
      agentKind: ExternalAgentKind;
      name: string;
      baseUrl: string;
      apiKey: string;
      model: string;
      command: string;
      args: string;
      workdir: string;
    }
  | {
      kind: "group_knowledge";
      groupId: string;
      tab: "context" | "skills" | "roles";
      sharedContext: string;
      sharedSkills: GroupSharedSkill[];
      memberRoles: Record<string, string>;
    }
  | {
      kind: "skill_editor";
      editingId: string | null;
      name: string;
      slug: string;
      description: string;
      category: string;
      scope: SkillScope;
      content: string;
    }
  | {
      kind: "plugin_install";
      rawJson: string;
    }
  | {
      kind: "plugin_config";
      pluginId: string;
      customCss: string;
      extraDanger: string;
      cooldownMs: number;
      intervalMins: number;
    };

let modal: ModalState = null;

function esc(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(text: string, isError = false): void {
  localToast = { text, isError };
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    localToast = null;
    render();
  }, 4500);
  render();
}

function applyTheme(): void {
  if (snapshot?.platform) {
    document.documentElement.dataset.platform = snapshot.platform;
  }
  const mode = snapshot?.settings.theme ?? "system";
  const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  const resolved = mode === "system" ? (prefersDark ? "dark" : "light") : mode;
  document.documentElement.dataset.theme = resolved;
}

async function openModal(next: ModalState): Promise<void> {
  modal = next;
  await api.setModalOpen(Boolean(next));
  render();
}

async function runAction<T>(fn: () => Promise<T>, successMsg?: string): Promise<T | null> {
  try {
    const res = await fn();
    if (successMsg) showToast(successMsg, false);
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showToast(msg.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, ""), true);
    return null;
  }
}

function memberId(k: MemberKey): string {
  return `${k.kind}:${k.id}`;
}

function resolveMemberName(k: MemberKey): string {
  if (!snapshot) return k.id;
  if (k.kind === "muse") {
    return snapshot.accounts.find((a) => a.id === k.id)?.alias || "已删除 Muse 账号";
  }
  return snapshot.externalAgents.find((e) => e.id === k.id)?.name || "外部 Agent";
}

function getActiveGroup(): GroupChatRecord | null {
  if (!snapshot || !snapshot.activeGroupId) return null;
  return snapshot.groupChats.find((g) => g.id === snapshot!.activeGroupId) || null;
}

function getActiveAccount(): MuseAccountRecord | null {
  if (!snapshot || !snapshot.activeAccountId) return null;
  return snapshot.accounts.find((a) => a.id === snapshot!.activeAccountId) || null;
}

// ------------------------------------------------------------------ Render Sections

function renderRail(): string {
  const sec = snapshot?.activeSection ?? "accounts";
  const isDark = document.documentElement.dataset.theme === "dark";
  const navBtn = (section: AppSection, ico: string, label: string) => `
    <button class="rail-btn ${sec === section ? "active" : ""}" data-nav="${section}" title="${label}">
      <span class="rail-ico">${ico}</span>
      <span>${label}</span>
    </button>
  `;
  return `
    <aside class="rail">
      <div class="rail-logo" title="Muse Switcher">${BRAND_LOGO_SVG}</div>
      <div class="rail-divider"></div>
      ${navBtn("accounts", ICO.accounts, "账号")}
      ${navBtn("groups", ICO.groups, "群聊")}
      ${navBtn("skills_plugins", ICO.puzzle, "技能插件")}
      <div class="rail-spacer"></div>
      ${navBtn("sync", ICO.sync, "同步")}
      ${navBtn("settings", ICO.settings, "设置")}
      <button class="rail-btn" id="btn-toggle-theme" title="切换深浅色主题">
        <span class="rail-ico">${isDark ? ICO.sun : ICO.moon}</span>
        <span>${isDark ? "浅色" : "深色"}</span>
      </button>
    </aside>
  `;
}

function renderAccountCard(acc: MuseAccountRecord, idx: number): string {
  if (!snapshot) return "";
  const isActive = snapshot.activeAccountId === acc.id;
  const isWarm = snapshot.warmAccountIds.includes(acc.id);
  const pageErr = snapshot.accountErrors.find((e) => e.accountId === acc.id);
  const statusCls = pageErr
    ? "err"
    : acc.authState === "authenticated"
      ? "ok"
      : acc.authState === "logged_out"
        ? "err"
        : "warn";
  const expiry = formatRemainingExpiry(acc.cookieExpiresAtMs, acc.cookieSessionOnly);
  const initial = (acc.alias || "M").slice(0, 1).toUpperCase();
  const grad = avatarGradientFor(acc.id || acc.alias);

  let quotaHtml = "";
  if (acc.quotaDetail) {
    const d = acc.quotaDetail;
    const pct = d.planUsedPercent ?? 0;
    const fillCls = pct >= 95 ? "danger" : pct >= 80 ? "warn" : "";
    quotaHtml = `
      <div class="quota-box">
        <div class="quota-row">
          <span>${esc(d.planLabel)}</span>
          <strong>${esc(d.planValue)}</strong>
        </div>
        ${
          typeof d.planUsedPercent === "number"
            ? `<div class="quota-bar"><div class="quota-fill ${fillCls}" style="width:${pct}%"></div></div>`
            : ""
        }
        ${d.planSubtext ? `<div class="quota-row"><span style="color:var(--text-muted)">${esc(d.planSubtext)}</span></div>` : ""}
        ${
          d.extraLabel
            ? `<div class="quota-row" style="margin-top:2px;padding-top:4px;border-top:1px dashed var(--border)">
                <span>${esc(d.extraLabel)}</span>
                <strong>${esc(d.extraValue || "")}</strong>
              </div>`
            : ""
        }
      </div>
    `;
  } else if (acc.quotaText) {
    quotaHtml = `<div class="quota-box"><div class="quota-row"><span>额度</span><strong>${esc(acc.quotaText)}</strong></div></div>`;
  }

  return `
    <div class="acc-card ${isActive ? "active" : ""}" data-select-account="${esc(acc.id)}">
      <div class="acc-head">
        <div class="acc-avatar-wrap">
          <div class="acc-avatar" style="background:${grad}">
            ${acc.avatarUrl ? `<img src="${esc(acc.avatarUrl)}" alt="" />` : esc(initial)}
          </div>
          <span class="acc-status-ring ${statusCls}" title="${esc(pageErr?.message || acc.authState)}"></span>
        </div>
        <div class="acc-main">
          <div class="acc-name-row">
            <span class="acc-name">${esc(acc.alias)}</span>
            ${idx < 9 ? `<span class="kbd">⌘${idx + 1}</span>` : ""}
          </div>
          <div class="acc-sub">${esc(acc.email || acc.note || (acc.authState === "authenticated" ? "已登录（点邮箱图标可自动识别）" : "待登录"))}</div>
        </div>
      </div>

      ${pageErr ? `<div class="msg-err">${esc(pageErr.message)}</div>` : ""}
      ${quotaHtml}

      <div class="acc-meta-row">
        <span class="badge ${expiry.tone}">${esc(expiry.text)}</span>
        ${acc.proxyUrl ? `<span class="badge muted" title="${esc(acc.proxyUrl)}">独立代理</span>` : ""}
        ${isWarm ? `<span class="badge ok">在线</span>` : ""}
      </div>

      <div class="acc-ops" data-stop-prop="1">
        <button class="btn xs ghost" data-edit-account="${esc(acc.id)}" title="账号设置 / 代理 / Cookie 导入">${ICO.sliders} 设置</button>
        <div class="spacer"></div>
        <button class="icon-op" data-copy-cookie="${esc(acc.id)}" title="复制 Cookie (Netscape)">${ICO.cookie}</button>
        <button class="icon-op" data-meta-center="${esc(acc.id)}" title="打开 Meta 账户中心识别邮箱">${ICO.mail}</button>
        <button class="icon-op" data-clear-account="${esc(acc.id)}" title="清理容器并重新登录">${ICO.logout}</button>
        <button class="icon-op danger" data-delete-account="${esc(acc.id)}" title="删除账号">${ICO.trash}</button>
      </div>
    </div>
  `;
}

function renderSidebar(): string {
  if (!snapshot) return `<aside class="sidebar"></aside>`;
  const noticeHtml = localToast
    ? `<div class="notice-bar ${localToast.isError ? "error" : ""}">${esc(localToast.text)}</div>`
    : snapshot.notice
      ? `<div class="notice-bar">${esc(snapshot.notice)}</div>`
      : "";

  if (snapshot.activeSection === "accounts") {
    const cards =
      snapshot.accounts.length === 0
        ? `<div class="hint-text" style="padding:16px 6px">还没有 Muse 账号。点击右上角「新增」，可直接登录或粘贴 Cookie 导入。</div>`
        : snapshot.accounts.map((acc, i) => renderAccountCard(acc, i)).join("");
    return `
      <aside class="sidebar">
        <div class="sidebar-head">
          <div class="sidebar-title">Muse 账号 <span class="badge muted">${snapshot.accounts.length}</span></div>
          <div class="field-row" style="gap:5px">
            <button class="icon-op" id="btn-refresh-all" title="刷新所有在线账号额度">${ICO.refresh}</button>
            <button class="btn sm primary" id="btn-add-account">${ICO.plus} 新增</button>
          </div>
        </div>
        ${noticeHtml}
        <div class="sidebar-body">${cards}</div>
      </aside>
    `;
  }

  if (snapshot.activeSection === "groups") {
    const groupCards =
      snapshot.groupChats.length === 0
        ? `<div class="hint-text" style="padding:16px 6px">暂无群聊。点击「新建」将多个 Muse 账号及外部 API / CLI Agent 拉入同一群聊协作。</div>`
        : snapshot.groupChats
            .map((g) => {
              const active = snapshot!.activeGroupId === g.id;
              const modeLabel =
                g.workflowMode === "review"
                  ? "评审流"
                  : g.workflowMode === "a2a_relay"
                    ? "A2A接力"
                    : "并行";
              return `
                <div class="acc-card ${active ? "active" : ""}" data-select-group="${esc(g.id)}">
                  <div class="acc-name-row">
                    <span class="acc-name">${esc(g.name)}</span>
                    <span class="badge">${modeLabel}</span>
                    <span class="badge muted">${g.members.length}人</span>
                  </div>
                  <div class="acc-sub">${g.messages.length} 条消息 · ${g.sharedSkills.filter((s) => s.enabled).length} 技能已启用</div>
                  <div class="acc-ops" data-stop-prop="1">
                    <button class="btn xs ghost" data-edit-group="${esc(g.id)}">${ICO.edit} 编辑成员</button>
                    <div class="spacer"></div>
                    <button class="icon-op danger" data-delete-group="${esc(g.id)}" title="删除群聊">${ICO.trash}</button>
                  </div>
                </div>
              `;
            })
            .join("");

    return `
      <aside class="sidebar">
        <div class="sidebar-head">
          <div class="sidebar-title">多号群聊</div>
          <div class="field-row" style="gap:5px">
            <button class="btn sm" id="btn-manage-ext">${ICO.terminal} API/CLI</button>
            <button class="btn sm primary" id="btn-add-group">${ICO.plus} 新建</button>
          </div>
        </div>
        ${noticeHtml}
        <div class="sidebar-body">
          ${groupCards}
          <div class="panel-card" style="margin-top:auto;padding:12px">
            <div class="panel-card-title" style="font-size:12.5px">${ICO.terminal} 外部 Agent（${snapshot.externalAgents.length}）</div>
            <div class="hint-text">支持接入 OpenAI 兼容 API（DeepSeek / Ollama / GPT）与本地 CLI（Claude / Codex）参与混合群聊。</div>
          </div>
        </div>
      </aside>
    `;
  }

  if (snapshot.activeSection === "skills_plugins") {
    const enabledSkills = snapshot.skills.filter((s) => s.enabled).length;
    const enabledPlugins = snapshot.plugins.filter((p) => p.enabled).length;
    return `
      <aside class="sidebar">
        <div class="sidebar-head">
          <div class="sidebar-title">技能与插件中心</div>
        </div>
        ${noticeHtml}
        <div class="sidebar-body">
          <button class="sidebar-nav-item ${skillsTab === "skills" ? "active" : ""}" data-sp-tab="skills">
            <span class="sidebar-nav-left">${ICO.book}<span>Skill 技能库</span></span>
            <span class="badge muted">${enabledSkills}/${snapshot.skills.length}</span>
          </button>
          <button class="sidebar-nav-item ${skillsTab === "plugins" ? "active" : ""}" data-sp-tab="plugins">
            <span class="sidebar-nav-left">${ICO.puzzle}<span>Muse 插件管理</span></span>
            <span class="badge muted">${enabledPlugins}/${snapshot.plugins.length}</span>
          </button>
          <div class="rail-divider" style="width:100%"></div>
          <button class="btn" id="btn-new-skill" style="justify-content:flex-start">${ICO.plus} 新建自定义 Skill</button>
          <button class="btn" id="btn-import-skill-md" style="justify-content:flex-start">${ICO.fileText} 导入 SKILL.md 文件</button>
          <button class="btn" id="btn-scan-skill-dir" style="justify-content:flex-start">${ICO.folder} 扫描本地 Skills 目录</button>
          <button class="btn" id="btn-install-plugin" style="justify-content:flex-start">${ICO.zap} 安装自定义插件 JSON</button>
          <button class="btn" id="btn-import-plugin-file" style="justify-content:flex-start">${ICO.upload} 从文件导入插件</button>
          <div class="panel-card" style="margin-top:auto;padding:12px">
            <div class="panel-card-title" style="font-size:12.5px">${ICO.sparkles} 工作方式</div>
            <div class="hint-text">
              • <strong>Skill</strong>：兼容标准 <code>SKILL.md</code>，在 Muse 对话框输入 <code>/slug</code> 一键展开，或挂载至任意群聊。<br/>
              • <strong>Plugin</strong>：支持权限自动审批、对话导出、CSS 注入、Slash 宏指令与 Webhook 外部连接器。
            </div>
          </div>
        </div>
      </aside>
    `;
  }

  return `
    <aside class="sidebar">
      <div class="sidebar-head">
        <div class="sidebar-title">${snapshot.activeSection === "sync" ? "加密同步与备份" : "应用设置"}</div>
      </div>
      ${noticeHtml}
      <div class="sidebar-body">
        <div class="panel-card" style="padding:14px">
          <div class="field-row" style="gap:10px">
            <div class="rail-logo" style="width:36px;height:36px;margin:0">${BRAND_LOGO_SVG}</div>
            <div>
              <div style="font-weight:700;font-size:13.5px">Muse Switcher</div>
              <div class="hint-text">v${esc(snapshot.appVersion)} · Desktop GUI</div>
            </div>
          </div>
          <div class="hint-text">
            原生多账号 Chromium Partition 隔离、多号群聊编排（并行 / 评审流 / A2A接力）与 Skill/插件中心。
          </div>
        </div>
      </div>
    </aside>
  `;
}

function renderAccountsStage(): string {
  const acc = getActiveAccount();
  if (!acc || !snapshot) {
    return `
      <main class="stage">
        <div class="stage-topbar">
          <span class="stage-topbar-title">Muse Switcher</span>
        </div>
        <div class="stage-empty">
          <div class="hero-logo">${BRAND_LOGO_SVG}</div>
          <h2>欢迎使用 Muse Switcher</h2>
          <p>专注 Meta Muse（muse.ai）的多账号桌面客户端，支持原生容器隔离、自动识别邮箱与额度、多号群聊协作以及 Skill / 插件扩展。</p>
          <div class="hero-features">
            <div class="hero-feat">
              <div class="hero-feat-ico">${ICO.accounts}</div>
              <strong>原生容器隔离</strong>
              <span>每号独立 Cookie、代理与时区，瞬时无刷新切号</span>
            </div>
            <div class="hero-feat">
              <div class="hero-feat-ico">${ICO.groups}</div>
              <strong>多账号群聊协作</strong>
              <span>并行 / 评审流 / A2A接力，按额度智能路由选号</span>
            </div>
            <div class="hero-feat">
              <div class="hero-feat-ico">${ICO.puzzle}</div>
              <strong>技能与插件中心</strong>
              <span>兼容 SKILL.md、页内 /slash 补全与自动审批插件</span>
            </div>
          </div>
          <div class="field-row" style="margin-top:4px">
            <button class="btn primary" id="btn-empty-add">${ICO.plus} 新增 Muse 账号</button>
            <button class="btn" id="btn-empty-legacy">${ICO.upload} 导入旧版 Chrome 扩展备份</button>
          </div>
        </div>
      </main>
    `;
  }

  const enabledSkills = snapshot.skills.filter((s) => s.enabled && s.scope !== "group_chat");
  const skillOptions = enabledSkills
    .map((s) => `<option value="${esc(s.id)}">/${esc(s.slug)} · ${esc(s.name)}</option>`)
    .join("");
  const grad = avatarGradientFor(acc.id || acc.alias);
  const initial = (acc.alias || "M").slice(0, 1).toUpperCase();

  return `
    <main class="stage">
      <div class="stage-topbar">
        <div class="acc-avatar" style="width:24px;height:24px;border-radius:7px;font-size:11px;background:${grad}">
          ${acc.avatarUrl ? `<img src="${esc(acc.avatarUrl)}" alt="" />` : esc(initial)}
        </div>
        <span class="stage-topbar-title">${esc(acc.alias)}</span>
        ${acc.proxyUrl ? `<span class="badge muted">${esc(acc.proxyUrl)}</span>` : ""}
        <div class="spacer"></div>
        <select class="select" id="quick-inject-skill" style="width:190px;padding:4px 9px;font-size:12px;border-radius:7px">
          <option value="">快捷注入 Skill…</option>
          ${skillOptions}
        </select>
        <button class="btn sm" id="btn-open-spaces" title="打开 Muse Spaces">${ICO.layout} Spaces</button>
        <button class="btn sm" id="btn-export-md" title="导出当前 Muse 对话为 Markdown">${ICO.download} 导出</button>
        <button class="btn sm" id="btn-refresh-cur-quota" title="同步当前账号额度">${ICO.zap} 额度</button>
        <button class="icon-op" id="btn-reload-muse" title="刷新当前页面">${ICO.refresh}</button>
      </div>
      <div class="stage-empty" style="opacity:0.45;pointer-events:none">
        <p>正在呈现「${esc(acc.alias)}」的独立 Muse 会话容器…</p>
      </div>
    </main>
  `;
}

function renderGroupStage(): string {
  const g = getActiveGroup();
  if (!g || !snapshot) {
    return `
      <main class="stage">
        <div class="stage-topbar"><span class="stage-topbar-title">多账号群聊协作</span></div>
        <div class="stage-empty">
          <div class="hero-logo" style="width:60px;height:60px;background:var(--primary-soft);border-radius:18px;display:flex;align-items:center;justify-content:center;color:var(--primary);filter:none">${ICO.groups}</div>
          <h2>创建一个 Muse 协作群聊</h2>
          <p>将多个独立隔离的 Muse 账号（以及可选的 OpenAI 兼容 API / 本地 CLI Agent）拉入群聊，支持并行讨论、方案评审流、A2A 接力与按额度自动选号。</p>
          <button class="btn primary" id="btn-empty-group">${ICO.plus} 创建群聊</button>
        </div>
      </main>
    `;
  }

  const membersList = g.members.map((m) => ({ key: m, name: resolveMemberName(m) }));
  const isAllSelected = selectedGroupTargets.length === 0 && selectedAutoChannels.length === 0;
  const hasMuseMember = g.members.some((m) => m.kind === "muse");

  const messagesHtml =
    g.messages.length === 0
      ? `<div class="stage-empty"><p>在下方输入问题，可点名特定成员、使用「@Muse 自动选号」按剩余额度智能路由，或直接发给全体成员。</p></div>`
      : g.messages
          .map((msg) => {
            const statusText =
              msg.status === "queued"
                ? "排队中…"
                : msg.status === "sending"
                  ? "发送中…"
                  : msg.status === "streaming"
                    ? "生成中…"
                    : msg.status === "needs_auth"
                      ? "待授权"
                      : msg.status === "error"
                        ? "失败"
                        : "";
            return `
              <div class="msg-card ${msg.role}">
                <div class="msg-head">
                  <span>${esc(msg.senderName)}</span>
                  ${msg.stageLabel ? `<span class="badge">${esc(msg.stageLabel)}</span>` : ""}
                  ${msg.autoRoutedChannel ? `<span class="badge ok">自动选号:${esc(msg.autoRoutedChannel)}</span>` : ""}
                  ${statusText ? `<span class="badge ${msg.status === "error" || msg.status === "needs_auth" ? "danger" : "warn"}">${statusText}</span>` : ""}
                </div>
                <div class="msg-body">${esc(msg.content || (msg.status === "streaming" ? "正在等待回复…" : ""))}</div>
                ${msg.error ? `<div class="msg-err">${esc(msg.error)}</div>` : ""}
                ${
                  msg.role === "assistant"
                    ? `<div class="msg-foot">
                        ${msg.content ? `<button class="btn xs ghost" data-pin-msg="${esc(msg.id)}">${ICO.pin} 沉淀上下文</button>` : ""}
                        ${
                          msg.status === "error" || msg.status === "needs_auth"
                            ? `<button class="btn xs" data-retry-msg="${esc(msg.id)}">${ICO.refresh} 重试</button>`
                            : ""
                        }
                      </div>`
                    : ""
                }
              </div>
            `;
          })
          .join("");

  return `
    <main class="stage">
      <div class="group-wrap">
        <div class="stage-topbar">
          <span class="stage-topbar-title">${esc(g.name)}</span>
          <span class="badge muted">${g.members.length} 成员</span>
          <div class="spacer"></div>
          <button class="btn sm" id="btn-group-knowledge">${ICO.book} 知识与技能 (${g.sharedSkills.filter((s) => s.enabled).length})</button>
          <button class="btn sm" id="btn-group-pin-round">${ICO.pin} 沉淀本轮</button>
          <button class="btn sm" id="btn-group-new-topic">${ICO.sparkles} 新话题</button>
        </div>

        <div class="workflow-bar">
          <span style="color:var(--text-sub);font-weight:500">协作模式</span>
          <div class="seg-group">
            <button class="seg-btn ${g.workflowMode === "parallel" ? "active" : ""}" data-wf-mode="parallel">并行</button>
            <button class="seg-btn ${g.workflowMode === "review" ? "active" : ""}" data-wf-mode="review">评审流</button>
            <button class="seg-btn ${g.workflowMode === "a2a_relay" ? "active" : ""}" data-wf-mode="a2a_relay">A2A接力</button>
          </div>
          ${
            g.workflowMode === "a2a_relay"
              ? `<span style="color:var(--text-sub)">接力上限</span>
                 <div class="seg-group">
                   ${[1, 2, 3]
                     .map(
                       (h) =>
                         `<button class="seg-btn ${g.maxRelayHops === h ? "active" : ""}" data-wf-hops="${h}">${h}跳</button>`
                     )
                     .join("")}
                 </div>`
              : ""
          }
          <span class="hint-text">
            ${
              g.workflowMode === "review"
                ? "第1位出初稿 → 中间成员交叉评审 → 末位综合定稿"
                : g.workflowMode === "a2a_relay"
                  ? "成员可在回复中 @其他成员 自动接力"
                  : "所有目标成员并行响应"
            }
          </span>
        </div>

        <div class="chat-feed" id="chat-feed">${messagesHtml}</div>

        <div class="chat-composer">
          <div class="chip-row">
            <button class="chip ${isAllSelected ? "active" : ""}" id="chip-target-all">@全体成员</button>
            ${
              hasMuseMember
                ? `<button class="chip ${selectedAutoChannels.includes("muse") ? "active" : ""}" data-auto-channel="muse">${ICO.zap} @Muse 自动选号</button>`
                : ""
            }
            ${membersList
              .map((m) => {
                const active = selectedGroupTargets.some((t) => memberId(t) === memberId(m.key));
                return `<button class="chip ${active ? "active" : ""}" data-toggle-target="${esc(memberId(m.key))}">@${esc(m.name)}</button>`;
              })
              .join("")}
          </div>
          <div class="composer-box">
            <textarea id="group-input" rows="2" placeholder="输入群聊问题（⌘/Ctrl + Enter 发送，支持 @成员名 或 @Muse）…">${esc(groupDraftInput)}</textarea>
            <button class="btn primary" id="btn-group-send" style="height:38px;padding:0 16px">${ICO.send} 发送</button>
          </div>
        </div>
      </div>
    </main>
  `;
}

function renderSkillsPluginsStage(): string {
  if (!snapshot) return `<main class="stage"></main>`;

  if (skillsTab === "skills") {
    const q = skillSearch.trim().toLowerCase();
    const filtered = snapshot.skills.filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
    );

    const presetChips = BUILTIN_SKILL_PRESETS.map((p, idx) => {
      const exists = snapshot!.skills.some((s) => s.slug === p.slug);
      return `<button class="btn xs" data-add-preset-skill="${idx}" ${exists ? "disabled" : ""}>${exists ? "✓" : "+"} ${esc(p.name)}</button>`;
    }).join("");

    const groupOpts = snapshot.groupChats
      .map((g) => `<option value="${esc(g.id)}">${esc(g.name)}</option>`)
      .join("");

    const cards = filtered
      .map(
        (sk) => `
          <div class="panel-card ${sk.enabled ? "" : "disabled-card"}">
            <div class="panel-card-head">
              <div>
                <div class="panel-card-title">
                  <span>${esc(sk.name)}</span>
                  <span class="badge">/${esc(sk.slug)}</span>
                  <span class="badge muted">${esc(sk.category)}</span>
                  ${sk.pluginId ? `<span class="badge ok">插件附带</span>` : ""}
                </div>
                <div class="panel-card-desc">${esc(sk.description || "无说明")}</div>
              </div>
              <input type="checkbox" class="switch" data-toggle-skill="${esc(sk.id)}" ${sk.enabled ? "checked" : ""} />
            </div>
            <div class="skill-preview">${esc(sk.content)}</div>
            <div class="card-actions">
              <button class="btn xs primary" data-inject-skill="${esc(sk.id)}" title="填入当前 Muse 对话框">${ICO.send} 发给 Muse</button>
              ${
                snapshot!.groupChats.length > 0
                  ? `<button class="btn xs" data-attach-skill-group="${esc(sk.id)}">${ICO.plus} 挂到群聊</button>`
                  : ""
              }
              <div class="spacer"></div>
              <button class="icon-op" data-export-skill="${esc(sk.id)}" title="导出 SKILL.md">${ICO.download}</button>
              <button class="icon-op" data-edit-skill="${esc(sk.id)}" title="编辑">${ICO.edit}</button>
              <button class="icon-op danger" data-delete-skill="${esc(sk.id)}" title="删除">${ICO.trash}</button>
            </div>
          </div>
        `
      )
      .join("");

    return `
      <main class="stage">
        <div class="stage-topbar">
          <span class="stage-topbar-title">${ICO.book} Skill 技能库（兼容 SKILL.md）</span>
          <div class="spacer"></div>
          <input class="input" id="skill-search-input" style="width:220px;padding:5px 10px;font-size:12.5px" placeholder="搜索技能名 / slug / 分类…" value="${esc(skillSearch)}" />
          ${
            snapshot.groupChats.length > 0
              ? `<select class="select" id="attach-target-group" style="width:155px;padding:5px 9px;font-size:12px">${groupOpts}</select>`
              : ""
          }
        </div>
        <div class="stage-body">
          <div class="panel-card" style="margin-bottom:14px;padding:12px 14px">
            <div class="field-row" style="flex-wrap:wrap">
              <span style="font-weight:600;font-size:12.5px">内置预设：</span>
              ${presetChips}
              <div class="spacer"></div>
              <span class="hint-text">目录：<code>${esc(snapshot.settings.skillsWatchDir || snapshot.skillsDir)}</code></span>
            </div>
          </div>
          <div class="section-grid">${cards || `<div class="hint-text">没有匹配的技能。</div>`}</div>
        </div>
      </main>
    `;
  }

  const pluginCards = snapshot.plugins
    .map((pl) => {
      const featureBadges = [
        pl.builtin ? `<span class="badge">内置</span>` : `<span class="badge ok">自定义</span>`,
        `<span class="badge muted">v${esc(pl.version)}</span>`,
        pl.customCss ? `<span class="badge muted">CSS</span>` : "",
        pl.slashCommands?.length ? `<span class="badge muted">${pl.slashCommands.length} Slash</span>` : "",
        pl.webhooks?.length ? `<span class="badge muted">${pl.webhooks.length} Webhook</span>` : "",
        pl.bundledSkills?.length ? `<span class="badge muted">${pl.bundledSkills.length} 技能</span>` : "",
      ]
        .filter(Boolean)
        .join("");

      const webhooksHtml =
        pl.enabled && pl.webhooks?.length
          ? `<div style="display:flex;flex-direction:column;gap:6px;padding-top:8px;border-top:1px dashed var(--border)">
              ${pl.webhooks
                .map(
                  (wh) => `
                <div class="field-row">
                  <input class="input" data-wh-input="${esc(pl.id)}:${esc(wh.id)}" placeholder="输入参数传递给 ${esc(wh.name)}…" style="padding:5px 9px;font-size:12px" />
                  <button class="btn xs primary" data-run-wh="${esc(pl.id)}:${esc(wh.id)}">${ICO.play} ${esc(wh.name)}</button>
                </div>`
                )
                .join("")}
            </div>`
          : "";

      return `
        <div class="panel-card ${pl.enabled ? "" : "disabled-card"}">
          <div class="panel-card-head">
            <div>
              <div class="panel-card-title">
                <span>${esc(pl.name)}</span>
                ${featureBadges}
              </div>
              <div class="panel-card-desc">${esc(pl.description)}</div>
            </div>
            <input type="checkbox" class="switch" data-toggle-plugin="${esc(pl.id)}" ${pl.enabled ? "checked" : ""} />
          </div>
          ${webhooksHtml}
          <div class="card-actions">
            ${
              pl.id === "builtin-auto-approve" ||
              pl.id === "builtin-custom-theme-css" ||
              pl.id === "builtin-quota-keepalive" ||
              !pl.builtin
                ? `<button class="btn xs" data-config-plugin="${esc(pl.id)}">${ICO.sliders} 配置</button>`
                : ""
            }
            <div class="spacer"></div>
            <button class="icon-op" data-export-plugin="${esc(pl.id)}" title="导出插件 JSON">${ICO.download}</button>
            ${!pl.builtin ? `<button class="icon-op danger" data-delete-plugin="${esc(pl.id)}" title="卸载插件">${ICO.trash}</button>` : ""}
          </div>
        </div>
      `;
    })
    .join("");

  return `
    <main class="stage">
      <div class="stage-topbar">
        <span class="stage-topbar-title">${ICO.puzzle} Muse 插件管理</span>
        <div class="spacer"></div>
        <button class="btn sm primary" id="btn-top-install-plugin">${ICO.plus} 安装自定义插件</button>
      </div>
      <div class="stage-body">
        <div class="section-grid">${pluginCards}</div>
      </div>
    </main>
  `;
}

function renderSyncStage(): string {
  if (!snapshot) return `<main class="stage"></main>`;
  const wd = snapshot.settings.webdav;
  return `
    <main class="stage">
      <div class="stage-topbar"><span class="stage-topbar-title">${ICO.sync} 端到端加密备份与 WebDAV 云同步</span></div>
      <div class="stage-body" style="display:flex;flex-direction:column;gap:16px;max-width:860px">
        <div class="panel-card">
          <div class="panel-card-title">${ICO.lock} 加密备份文件（.musebackup · AES-256-GCM）</div>
          <div class="panel-card-desc">完整打包所有 Muse 账号、隔离容器 Cookie、代理配置、群聊记录、Skill 技能库与自定义插件；口令仅在本地加解密，绝不上传。导入采用增量合并，不覆盖本地已有数据。</div>
          <div class="field">
            <label>加密 / 解密口令（至少 4 位）</label>
            <input id="sync-passphrase" class="input" type="password" placeholder="输入自定义口令…" value="${esc(syncPassphrase)}" />
          </div>
          <div class="field-row">
            <button class="btn primary" id="btn-export-backup">${ICO.download} 导出加密备份</button>
            <button class="btn" id="btn-import-backup">${ICO.upload} 导入并增量合并</button>
          </div>
        </div>

        <div class="panel-card">
          <div class="panel-card-title">${ICO.sync} WebDAV 端到端加密云同步</div>
          <div class="panel-card-desc">支持坚果云、Nextcloud、AList / OpenList、NAS 等标准 WebDAV 服务（公网强制 HTTPS，局域网支持 HTTP）。使用上方同一加密口令在本地加密后上传。</div>
          <div class="field">
            <label>WebDAV 目录地址</label>
            <input id="wd-url" class="input" placeholder="例如 https://dav.jianguoyun.com/dav/muse-switcher/" value="${esc(wd.url)}" />
          </div>
          <div class="field-row">
            <div class="field" style="flex:1">
              <label>用户名</label>
              <input id="wd-user" class="input" value="${esc(wd.username)}" />
            </div>
            <div class="field" style="flex:1">
              <label>应用密码</label>
              <input id="wd-pass" class="input" type="password" value="${esc(wd.password)}" />
            </div>
            <div class="field" style="flex:1">
              <label>同步文件名</label>
              <input id="wd-file" class="input" value="${esc(wd.filename)}" />
            </div>
          </div>
          <div class="field-row">
            <button class="btn" id="btn-wd-test">测试连接</button>
            <button class="btn primary" id="btn-wd-push">${ICO.upload} 加密上传</button>
            <button class="btn" id="btn-wd-pull">${ICO.download} 拉取合并</button>
          </div>
        </div>

        <div class="panel-card">
          <div class="panel-card-title">${ICO.puzzle} 从旧版 muse-switcher Chrome 扩展迁移</div>
          <div class="panel-card-desc">如果你之前使用过 Chrome 扩展版 <code>muse-switcher</code>，可直接选择其导出的 <code>muse-accounts-YYYY-MM-DD.json</code>，一键迁移全部账号与登录态到独立桌面容器。</div>
          <div><button class="btn" id="btn-import-legacy-chrome">${ICO.upload} 导入旧版扩展 JSON</button></div>
        </div>
      </div>
    </main>
  `;
}

function renderSettingsStage(): string {
  if (!snapshot) return `<main class="stage"></main>`;
  const st = snapshot.settings;
  return `
    <main class="stage">
      <div class="stage-topbar"><span class="stage-topbar-title">${ICO.settings} 偏好设置与站点适配</span></div>
      <div class="stage-body" style="display:flex;flex-direction:column;gap:16px;max-width:860px">
        <div class="panel-card">
          <div class="panel-card-title">常规与保活</div>
          <div class="toggle-row">
            <div>
              <strong>工具权限自动审批（Muse 前台与后台保活账号）</strong>
              <small>自动点击单次授权按钮（「允许一次」「允许」等），严格拦截删除、退出、支付、改密等高危操作。</small>
            </div>
            <input type="checkbox" class="switch" id="set-auto-approve" ${st.autoApprove ? "checked" : ""} />
          </div>
          <div class="toggle-row">
            <div>
              <strong>同代理仅保活当前账号（防多号同 IP 限流）</strong>
              <small>共用同一代理或均走系统默认代理的 Muse 账号，切号时自动释放旧窗口；为各账号配置独立代理后可关闭。</small>
            </div>
            <input type="checkbox" class="switch" id="set-isolate-proxy" ${st.isolateSameProxyKeepAlive ? "checked" : ""} />
          </div>
          <div class="toggle-row">
            <div>
              <strong>关闭窗口时最小化到系统托盘</strong>
              <small>保持后台保活与全局快捷键呼出响应。</small>
            </div>
            <input type="checkbox" class="switch" id="set-tray" ${st.minimizeToTray ? "checked" : ""} />
          </div>
          <div class="toggle-row">
            <div>
              <strong>后台静默保活 / 额度巡检间隔</strong>
              <small>设为 0 表示仅手动刷新。</small>
            </div>
            <select id="set-sync-interval" class="select" style="width:140px">
              ${[0, 5, 15, 30, 60]
                .map(
                  (m) =>
                    `<option value="${m}" ${st.silentSyncIntervalMins === m ? "selected" : ""}>${m === 0 ? "仅手动 (0)" : `每 ${m} 分钟`}</option>`
                )
                .join("")}
            </select>
          </div>
          <div class="toggle-row">
            <div>
              <strong>全局呼出 / 隐藏快捷键</strong>
              <small>${snapshot.globalShortcutError ? `<span style="color:var(--danger)">${esc(snapshot.globalShortcutError)}</span>` : snapshot.globalShortcutActive ? "已生效（窗口内支持 ⌘1~9 与 ⌘[/] 切号）" : "未启用"}</small>
            </div>
            <div class="field-row">
              <input id="set-shortcut" class="input" style="width:215px" value="${esc(st.globalShortcut)}" placeholder="CommandOrControl+Shift+M" />
              <button class="btn sm" id="btn-save-shortcut">应用</button>
            </div>
          </div>
          <div class="toggle-row">
            <div>
              <strong>界面主题</strong>
              <small>跟随系统或手动固定浅色/深色主题。</small>
            </div>
            <select id="set-theme" class="select" style="width:140px">
              <option value="system" ${st.theme === "system" ? "selected" : ""}>跟随系统</option>
              <option value="light" ${st.theme === "light" ? "selected" : ""}>浅色模式</option>
              <option value="dark" ${st.theme === "dark" ? "selected" : ""}>深色模式</option>
            </select>
          </div>
        </div>

        <div class="panel-card">
          <div class="panel-card-title">Muse 站点选择器适配器覆盖（高级）</div>
          <div class="panel-card-desc">当 muse.ai 前端 DOM 更新导致群聊无法定位输入框或回复区域时，可在此覆盖选择器配置（JSON 数组）。</div>
          <textarea id="site-adapters-json" class="textarea mono" rows="8" placeholder="留空表示使用内置 Muse 适配规则…">${esc(snapshot.siteAdapters.overrideJson || JSON.stringify(snapshot.siteAdapters.adapters[0], null, 2))}</textarea>
          <div class="field-row">
            <button class="btn primary" id="btn-save-adapters">保存适配覆盖</button>
            <button class="btn" id="btn-reset-adapters">恢复默认</button>
          </div>
        </div>

        <div class="panel-card">
          <div class="panel-card-title">本地数据目录</div>
          <div class="hint-text">数据目录：<code>${esc(snapshot.userDataDir)}</code><br/>Skills 目录：<code>${esc(snapshot.skillsDir)}</code></div>
        </div>
      </div>
    </main>
  `;
}

// ------------------------------------------------------------------ Modals

function renderModal(): string {
  if (!modal || !snapshot) return "";

  if (modal.kind === "account") {
    return `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-box">
          <div class="modal-head">
            <span>${modal.editingId ? "账号设置与 Cookie 导入" : "新增 Muse 账号"}</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            <div class="field">
              <label>账号名称 / 备注名（留空则自动识别邮箱）</label>
              <input id="m-acc-alias" class="input" placeholder="例如 Muse 主号 / work@gmail.com" value="${esc(modal.alias)}" />
            </div>
            <div class="field">
              <label>备注说明（选填）</label>
              <input id="m-acc-note" class="input" placeholder="如：Plus 订阅 / 备用号" value="${esc(modal.note)}" />
            </div>
            <div class="field">
              <label>独立代理（选填，支持 HTTP / SOCKS5，如 http://127.0.0.1:7890）</label>
              <div class="field-row">
                <input id="m-acc-proxy" class="input" placeholder="留空则跟随系统代理" value="${esc(modal.proxyUrl)}" />
                <button class="btn sm" id="btn-test-proxy">测试连接</button>
              </div>
              ${modal.proxyTestMsg ? `<div class="hint-text">${esc(modal.proxyTestMsg)}</div>` : ""}
            </div>
            <div class="field">
              <label>自定义时区（选填，如 America/Los_Angeles、Asia/Shanghai）</label>
              <input id="m-acc-tz" class="input" placeholder="留空跟随系统时区" value="${esc(modal.timezone)}" />
            </div>
            <div class="field">
              <label>导入 Cookie（可选，支持 JSON 数组 / Netscape cookies.txt / HTTP Cookie 请求头）</label>
              <textarea id="m-acc-cookie" class="textarea mono" rows="4" placeholder="粘贴 muse.ai（及可选 meta.com）Cookie，系统自动过滤其他域名…">${esc(modal.cookieText)}</textarea>
              <div class="hint-text">提示：同时包含 .muse.ai 与 .meta.com Cookie 时，可自动识别真实邮箱。</div>
            </div>
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">取消</button>
            <button class="btn primary" id="btn-submit-account">${modal.editingId ? "保存修改" : "创建并打开"}</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "group") {
    const allCandidates: Array<{ key: MemberKey; label: string; tag: string }> = [
      ...snapshot.accounts.map((a) => ({
        key: { kind: "muse" as const, id: a.id },
        label: a.alias,
        tag: "Muse",
      })),
      ...snapshot.externalAgents.map((e) => ({
        key: { kind: (e.kind === "openai_api" ? "api" : "cli") as MemberKind, id: e.id },
        label: e.name,
        tag: e.kind === "openai_api" ? "API" : "CLI",
      })),
    ];

    return `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-box">
          <div class="modal-head">
            <span>${modal.editingId ? "编辑群聊" : "新建群聊"}</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            <div class="field">
              <label>群聊名称</label>
              <input id="m-grp-name" class="input" placeholder="例如：架构评审组 / Muse 讨论群" value="${esc(modal.name)}" />
            </div>
            <div class="field">
              <label>选择群成员（可多选 Muse 账号与外部 API/CLI Agent）</label>
              <div class="member-check-list">
                ${
                  allCandidates.length === 0
                    ? `<div class="hint-text">暂无可选账号或外部 Agent，请先添加。</div>`
                    : allCandidates
                        .map((c) => {
                          const mid = memberId(c.key);
                          const checked = modal!.kind === "group" && modal!.members.some((m) => memberId(m) === mid);
                          return `
                            <label class="member-check-item">
                              <input type="checkbox" data-grp-member="${esc(mid)}" ${checked ? "checked" : ""} />
                              <span>${esc(c.label)}</span>
                              <span class="badge muted">${c.tag}</span>
                            </label>
                          `;
                        })
                        .join("")
                }
              </div>
            </div>
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">取消</button>
            <button class="btn primary" id="btn-submit-group">保存群聊</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "external_agents") {
    const existingHtml =
      snapshot.externalAgents.length === 0
        ? `<div class="hint-text">尚未添加外部 API 或 CLI Agent。</div>`
        : snapshot.externalAgents
            .map(
              (e) => `
            <div class="field-row" style="padding:7px 10px;border:1px solid var(--border);border-radius:9px;background:var(--panel-subtle)">
              <span class="badge">${e.kind === "openai_api" ? "API" : "CLI"}</span>
              <strong style="flex:1">${esc(e.name)}</strong>
              <span class="hint-text">${esc(e.kind === "openai_api" ? e.model : `${e.command} ${e.args.join(" ")}`)}</span>
              <button class="icon-op danger" data-del-ext="${esc(e.id)}" title="删除">${ICO.trash}</button>
            </div>
          `
            )
            .join("");

    return `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-box">
          <div class="modal-head">
            <span>外部 API / 本地 CLI Agent 管理</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            <div style="display:flex;flex-direction:column;gap:6px">${existingHtml}</div>
            <div class="rail-divider" style="width:100%"></div>
            <div class="field-row" style="flex-wrap:wrap">
              <span style="font-size:12px;font-weight:600">快速填充：</span>
              <button class="btn xs" data-ext-preset="openai">OpenAI</button>
              <button class="btn xs" data-ext-preset="deepseek">DeepSeek</button>
              <button class="btn xs" data-ext-preset="ollama">Ollama 本地</button>
              <button class="btn xs" data-ext-preset="claude">Claude CLI</button>
              <button class="btn xs" data-ext-preset="codex">Codex CLI</button>
            </div>
            <div class="field-row">
              <div class="field" style="flex:1">
                <label>类型</label>
                <select id="m-ext-kind" class="select">
                  <option value="openai_api" ${modal.agentKind === "openai_api" ? "selected" : ""}>OpenAI 兼容 API</option>
                  <option value="local_cli" ${modal.agentKind === "local_cli" ? "selected" : ""}>本地 CLI 工具</option>
                </select>
              </div>
              <div class="field" style="flex:1">
                <label>成员名称</label>
                <input id="m-ext-name" class="input" value="${esc(modal.name)}" placeholder="如 DeepSeek / Claude-Code" />
              </div>
            </div>
            ${
              modal.agentKind === "openai_api"
                ? `
              <div class="field">
                <label>API Base URL</label>
                <input id="m-ext-url" class="input" value="${esc(modal.baseUrl)}" placeholder="https://api.openai.com/v1" />
              </div>
              <div class="field-row">
                <div class="field" style="flex:1">
                  <label>Model</label>
                  <input id="m-ext-model" class="input" value="${esc(modal.model)}" placeholder="gpt-4o / deepseek-chat" />
                </div>
                <div class="field" style="flex:1">
                  <label>API Key</label>
                  <input id="m-ext-key" class="input" type="password" value="${esc(modal.apiKey)}" placeholder="sk-..." />
                </div>
              </div>
            `
                : `
              <div class="field-row">
                <div class="field" style="flex:1">
                  <label>CLI 命令</label>
                  <input id="m-ext-cmd" class="input" value="${esc(modal.command)}" placeholder="claude / codex" />
                </div>
                <div class="field" style="flex:1">
                  <label>参数（空格分隔，可用 {prompt}）</label>
                  <input id="m-ext-args" class="input" value="${esc(modal.args)}" placeholder="-p 或 exec {prompt}" />
                </div>
              </div>
              <div class="field">
                <label>工作目录（选填）</label>
                <input id="m-ext-workdir" class="input" value="${esc(modal.workdir)}" placeholder="/path/to/project" />
              </div>
            `
            }
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">关闭</button>
            <button class="btn primary" id="btn-submit-ext">${ICO.plus} 添加成员</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "group_knowledge") {
    const gkModal = modal;
    const g = snapshot.groupChats.find((x) => x.id === gkModal.groupId) || getActiveGroup();
    const tabContent =
      gkModal.tab === "context"
        ? `
          <div class="field">
            <label>共享背景上下文（自动同步给所有群成员）</label>
            <textarea id="m-gk-ctx" class="textarea" rows="8" placeholder="输入项目背景、目标约束或已沉淀的讨论结论…">${esc(gkModal.sharedContext)}</textarea>
          </div>
        `
        : gkModal.tab === "skills"
          ? `
            <div class="field-row" style="flex-wrap:wrap">
              <span style="font-size:12px;font-weight:600">从全局 Skill 库一键引入：</span>
              ${snapshot.skills
                .map((sk) => {
                  const added = gkModal.sharedSkills.some((s) => s.name === sk.name);
                  return `<button class="btn xs" data-gk-import-skill="${esc(sk.id)}" ${added ? "disabled" : ""}>${added ? "✓" : "+"} ${esc(sk.name)}</button>`;
                })
                .join("")}
            </div>
            <div style="display:flex;flex-direction:column;gap:8px">
              ${
                gkModal.sharedSkills.length === 0
                  ? `<div class="hint-text">当前群聊暂未挂载技能，点击上方按钮从 Skill 库引入。</div>`
                  : gkModal.sharedSkills
                      .map(
                        (s, idx) => `
                      <div class="panel-card" style="padding:11px">
                        <div class="panel-card-head">
                          <label class="field-row">
                            <input type="checkbox" class="switch" data-gk-toggle-skill="${idx}" ${s.enabled ? "checked" : ""} />
                            <strong>${esc(s.name)}</strong>
                          </label>
                          <button class="icon-op danger" data-gk-del-skill="${idx}" title="移除">${ICO.trash}</button>
                        </div>
                        <div class="hint-text">${esc(s.content.slice(0, 140))}</div>
                      </div>
                    `
                      )
                      .join("")
              }
            </div>
          `
          : `
            <div style="display:flex;flex-direction:column;gap:8px">
              ${(g?.members || [])
                .map((m) => {
                  const mid = memberId(m);
                  return `
                    <div class="field">
                      <label>${esc(resolveMemberName(m))}</label>
                      <input class="input" data-gk-role="${esc(mid)}" placeholder="例如：资深架构师 / 安全审计官 / 产品经理" value="${esc(gkModal.memberRoles[mid] || "")}" />
                    </div>
                  `;
                })
                .join("")}
            </div>
          `;

    return `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-box">
          <div class="modal-head">
            <span>群聊知识库、技能与角色</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            <div class="tabs-row">
              <button class="btn sm ${gkModal.tab === "context" ? "primary" : ""}" data-gk-tab="context">共享上下文</button>
              <button class="btn sm ${gkModal.tab === "skills" ? "primary" : ""}" data-gk-tab="skills">群聊技能 (${gkModal.sharedSkills.filter((s) => s.enabled).length})</button>
              <button class="btn sm ${gkModal.tab === "roles" ? "primary" : ""}" data-gk-tab="roles">成员角色</button>
            </div>
            ${tabContent}
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">取消</button>
            <button class="btn primary" id="btn-submit-gk">保存配置</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "skill_editor") {
    return `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-box">
          <div class="modal-head">
            <span>${modal.editingId ? "编辑 Skill" : "新建自定义 Skill"}</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            <div class="field-row">
              <div class="field" style="flex:1">
                <label>技能名称</label>
                <input id="m-sk-name" class="input" placeholder="如：代码安全审查" value="${esc(modal.name)}" />
              </div>
              <div class="field" style="flex:1">
                <label>Slash 触发词 (/slug)</label>
                <input id="m-sk-slug" class="input" placeholder="如：sec-review" value="${esc(modal.slug)}" />
              </div>
            </div>
            <div class="field-row">
              <div class="field" style="flex:1">
                <label>分类</label>
                <input id="m-sk-cat" class="input" placeholder="工程 / 调研 / 写作" value="${esc(modal.category)}" />
              </div>
              <div class="field" style="flex:1">
                <label>生效范围</label>
                <select id="m-sk-scope" class="select">
                  <option value="global" ${modal.scope === "global" ? "selected" : ""}>全局（Muse 对话 + 群聊）</option>
                  <option value="muse_chat" ${modal.scope === "muse_chat" ? "selected" : ""}>仅 Muse 对话</option>
                  <option value="group_chat" ${modal.scope === "group_chat" ? "selected" : ""}>仅群聊</option>
                </select>
              </div>
            </div>
            <div class="field">
              <label>简短描述</label>
              <input id="m-sk-desc" class="input" value="${esc(modal.description)}" placeholder="一句话说明这个技能做什么" />
            </div>
            <div class="field">
              <label>技能指令正文（支持 {{input}} 占位符）</label>
              <textarea id="m-sk-content" class="textarea" rows="6" placeholder="输入详细的提示词或工作流指令…">${esc(modal.content)}</textarea>
            </div>
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">取消</button>
            <button class="btn primary" id="btn-submit-skill">保存 Skill</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "plugin_install") {
    return `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-box">
          <div class="modal-head">
            <span>安装自定义 Muse 插件（JSON 清单）</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            <div class="field-row">
              <span class="hint-text" style="flex:1">支持声明 <code>customCss</code>、<code>slashCommands</code>、<code>webhooks</code> 与 <code>bundledSkills</code>。</span>
              <button class="btn xs" id="btn-fill-sample-plugin">填入示例插件</button>
            </div>
            <textarea id="m-pl-json" class="textarea mono" rows="13" placeholder="粘贴插件清单 JSON…">${esc(modal.rawJson)}</textarea>
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">取消</button>
            <button class="btn primary" id="btn-submit-plugin">验证并安装</button>
          </div>
        </div>
      </div>
    `;
  }

  if (modal.kind === "plugin_config") {
    const pcModal = modal;
    const pl = snapshot.plugins.find((p) => p.id === pcModal.pluginId);
    return `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-box">
          <div class="modal-head">
            <span>配置插件：${esc(pl?.name || pcModal.pluginId)}</span>
            <button class="icon-op" id="btn-close-modal">${ICO.close}</button>
          </div>
          <div class="modal-body">
            ${
              pcModal.pluginId === "builtin-auto-approve"
                ? `
              <div class="field">
                <label>点击冷却时间（毫秒）</label>
                <input id="m-pc-cooldown" class="input" type="number" value="${pcModal.cooldownMs}" />
              </div>
              <div class="field">
                <label>额外拦截高危关键词（逗号分隔，命中则绝不自动点击）</label>
                <input id="m-pc-danger" class="input" value="${esc(pcModal.extraDanger)}" placeholder="例如：drop table, 生产环境, 格式化" />
              </div>
            `
                : pcModal.pluginId === "builtin-quota-keepalive"
                  ? `
              <div class="field">
                <label>后台巡检间隔（分钟，0 为仅手动）</label>
                <input id="m-pc-interval" class="input" type="number" min="0" max="120" value="${pcModal.intervalMins}" />
              </div>
            `
                  : `
              <div class="field">
                <label>注入到 Muse 页面的自定义 CSS</label>
                <textarea id="m-pc-css" class="textarea mono" rows="8">${esc(pcModal.customCss)}</textarea>
              </div>
            `
            }
          </div>
          <div class="modal-foot">
            <button class="btn" id="btn-cancel-modal">取消</button>
            <button class="btn primary" id="btn-submit-plugin-cfg">保存配置</button>
          </div>
        </div>
      </div>
    `;
  }

  return "";
}

function render(): void {
  applyTheme();
  const root = document.getElementById("app");
  if (!root || !snapshot) return;

  let stageHtml = "";
  if (snapshot.activeSection === "accounts") stageHtml = renderAccountsStage();
  else if (snapshot.activeSection === "groups") stageHtml = renderGroupStage();
  else if (snapshot.activeSection === "skills_plugins") stageHtml = renderSkillsPluginsStage();
  else if (snapshot.activeSection === "sync") stageHtml = renderSyncStage();
  else stageHtml = renderSettingsStage();

  root.innerHTML = `
    <div class="shell">
      ${renderRail()}
      ${renderSidebar()}
      ${stageHtml}
    </div>
    ${renderModal()}
  `;

  bindEvents();

  const feed = document.getElementById("chat-feed");
  if (feed) feed.scrollTop = feed.scrollHeight;
}

// ------------------------------------------------------------------ Event Binding

function bindEvents(): void {
  document.querySelectorAll<HTMLElement>("[data-nav]").forEach((el) => {
    el.onclick = () => {
      const sec = el.dataset.nav as AppSection;
      void runAction(() => api.setSection(sec));
    };
  });

  document.getElementById("btn-toggle-theme")?.addEventListener("click", () => {
    const isDark = document.documentElement.dataset.theme === "dark";
    void runAction(() => api.updateSettings({ theme: isDark ? "light" : "dark" }));
  });

  const openAddAccountModal = () =>
    openModal({
      kind: "account",
      editingId: null,
      alias: "",
      note: "",
      proxyUrl: "",
      timezone: "",
      cookieText: "",
      proxyTestMsg: "",
    });
  document.getElementById("btn-add-account")?.addEventListener("click", openAddAccountModal);
  document.getElementById("btn-empty-add")?.addEventListener("click", openAddAccountModal);
  document.getElementById("btn-empty-legacy")?.addEventListener("click", () => {
    void runAction(() => api.importLegacyChromeExport());
  });
  document.getElementById("btn-refresh-all")?.addEventListener("click", () => {
    void runAction(() => api.refreshAccountQuota());
  });

  document.querySelectorAll<HTMLElement>("[data-stop-prop]").forEach((el) => {
    el.addEventListener("click", (e) => e.stopPropagation());
  });

  document.querySelectorAll<HTMLElement>("[data-select-account]").forEach((el) => {
    el.onclick = () => {
      void runAction(() => api.selectAccount(el.dataset.selectAccount!));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-edit-account]").forEach((el) => {
    el.onclick = () => {
      const acc = snapshot?.accounts.find((a) => a.id === el.dataset.editAccount);
      if (!acc) return;
      void openModal({
        kind: "account",
        editingId: acc.id,
        alias: acc.alias,
        note: acc.note,
        proxyUrl: acc.proxyUrl || "",
        timezone: acc.timezone || "",
        cookieText: "",
        proxyTestMsg: "",
      });
    };
  });

  document.querySelectorAll<HTMLElement>("[data-copy-cookie]").forEach((el) => {
    el.onclick = () => {
      void runAction(() => api.copyAccountCookies(el.dataset.copyCookie!, "netscape"));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-meta-center]").forEach((el) => {
    el.onclick = () => {
      void runAction(() => api.openMetaAccountCenter(el.dataset.metaCenter!));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-clear-account]").forEach((el) => {
    el.onclick = () => {
      if (!confirm("确定清理该账号隔离容器内的所有登录态并重新登录？")) return;
      void runAction(() => api.clearAccountSession(el.dataset.clearAccount!));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-delete-account]").forEach((el) => {
    el.onclick = () => {
      if (!confirm("确定删除该账号及其隔离容器数据？")) return;
      void runAction(() => api.deleteAccount(el.dataset.deleteAccount!));
    };
  });

  document.getElementById("btn-reload-muse")?.addEventListener("click", () => {
    void runAction(() => api.reloadActiveMuse());
  });
  document.getElementById("btn-refresh-cur-quota")?.addEventListener("click", () => {
    if (snapshot?.activeAccountId) void runAction(() => api.refreshAccountQuota(snapshot!.activeAccountId!));
  });
  document.getElementById("btn-open-spaces")?.addEventListener("click", () => {
    if (snapshot?.activeAccountId) void runAction(() => api.openMuseSpaces(snapshot!.activeAccountId!));
  });
  document.getElementById("btn-export-md")?.addEventListener("click", () => {
    void runAction(() => api.exportActiveConversation());
  });
  document.getElementById("quick-inject-skill")?.addEventListener("change", (e) => {
    const sel = e.target as HTMLSelectElement;
    const sk = snapshot?.skills.find((s) => s.id === sel.value);
    sel.value = "";
    if (!sk) return;
    void runAction(async () => {
      const res = await api.injectTextToActiveMuse(sk.content, false);
      if (!res.ok) throw new Error(res.error || "注入失败");
    }, `已将技能「${sk.name}」填入 Muse 输入框`);
  });

  const openCreateGroupModal = () =>
    openModal({
      kind: "group",
      editingId: null,
      name: "",
      members: snapshot?.accounts.slice(0, 2).map((a) => ({ kind: "muse", id: a.id })) || [],
    });
  document.getElementById("btn-add-group")?.addEventListener("click", openCreateGroupModal);
  document.getElementById("btn-empty-group")?.addEventListener("click", openCreateGroupModal);

  document.getElementById("btn-manage-ext")?.addEventListener("click", () => {
    void openModal({
      kind: "external_agents",
      editingId: null,
      agentKind: "openai_api",
      name: "",
      baseUrl: "https://api.openai.com/v1",
      apiKey: "",
      model: "gpt-4o",
      command: "claude",
      args: "-p",
      workdir: "",
    });
  });

  document.querySelectorAll<HTMLElement>("[data-select-group]").forEach((el) => {
    el.onclick = () => {
      selectedGroupTargets = [];
      selectedAutoChannels = [];
      void runAction(() => api.selectGroupChat(el.dataset.selectGroup!));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-edit-group]").forEach((el) => {
    el.onclick = () => {
      const g = snapshot?.groupChats.find((x) => x.id === el.dataset.editGroup);
      if (!g) return;
      void openModal({
        kind: "group",
        editingId: g.id,
        name: g.name,
        members: [...g.members],
      });
    };
  });

  document.querySelectorAll<HTMLElement>("[data-delete-group]").forEach((el) => {
    el.onclick = () => {
      if (!confirm("确定删除该群聊？")) return;
      void runAction(() => api.deleteGroupChat(el.dataset.deleteGroup!));
    };
  });

  document.getElementById("btn-group-knowledge")?.addEventListener("click", () => {
    const g = getActiveGroup();
    if (!g) return;
    const roles: Record<string, string> = {};
    for (const r of g.memberRoles) roles[memberId(r.member)] = r.role;
    void openModal({
      kind: "group_knowledge",
      groupId: g.id,
      tab: "context",
      sharedContext: g.sharedContext,
      sharedSkills: g.sharedSkills.map((s) => ({ ...s })),
      memberRoles: roles,
    });
  });

  document.getElementById("btn-group-pin-round")?.addEventListener("click", () => {
    const g = getActiveGroup();
    if (g) void runAction(() => api.pinLatestRoundConclusion(g.id));
  });

  document.getElementById("btn-group-new-topic")?.addEventListener("click", () => {
    const g = getActiveGroup();
    if (!g) return;
    const keep = confirm("开启新话题：点击「确定」保留共享上下文，点击「取消」同时清空共享上下文。");
    void runAction(() => api.startGroupNewTopic(g.id, keep));
  });

  document.querySelectorAll<HTMLElement>("[data-wf-mode]").forEach((el) => {
    el.onclick = () => {
      const g = getActiveGroup();
      if (!g) return;
      void runAction(() =>
        api.updateGroupWorkflow(g.id, el.dataset.wfMode as GroupWorkflowMode, g.maxRelayHops)
      );
    };
  });

  document.querySelectorAll<HTMLElement>("[data-wf-hops]").forEach((el) => {
    el.onclick = () => {
      const g = getActiveGroup();
      if (!g) return;
      void runAction(() =>
        api.updateGroupWorkflow(g.id, g.workflowMode, Number(el.dataset.wfHops))
      );
    };
  });

  document.getElementById("chip-target-all")?.addEventListener("click", () => {
    selectedGroupTargets = [];
    selectedAutoChannels = [];
    render();
  });

  document.querySelectorAll<HTMLElement>("[data-auto-channel]").forEach((el) => {
    el.onclick = () => {
      const ch = el.dataset.autoChannel as MemberKind;
      selectedAutoChannels = selectedAutoChannels.includes(ch)
        ? selectedAutoChannels.filter((x) => x !== ch)
        : [...selectedAutoChannels, ch];
      render();
    };
  });

  document.querySelectorAll<HTMLElement>("[data-toggle-target]").forEach((el) => {
    el.onclick = () => {
      const [kind, id] = el.dataset.toggleTarget!.split(":") as [MemberKind, string];
      const key: MemberKey = { kind, id };
      const exists = selectedGroupTargets.some((t) => memberId(t) === memberId(key));
      selectedGroupTargets = exists
        ? selectedGroupTargets.filter((t) => memberId(t) !== memberId(key))
        : [...selectedGroupTargets, key];
      render();
    };
  });

  const groupInput = document.getElementById("group-input") as HTMLTextAreaElement | null;
  if (groupInput) {
    groupInput.addEventListener("input", () => {
      groupDraftInput = groupInput.value;
    });
    groupInput.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        document.getElementById("btn-group-send")?.click();
      }
    });
  }

  document.getElementById("btn-group-send")?.addEventListener("click", () => {
    const g = getActiveGroup();
    if (!g) return;
    const text = groupDraftInput.trim();
    if (!text) return;
    groupDraftInput = "";
    void runAction(() =>
      api.sendGroupMessage({
        groupId: g.id,
        content: text,
        targetMembers: selectedGroupTargets.length > 0 ? selectedGroupTargets : undefined,
        autoChannels: selectedAutoChannels.length > 0 ? selectedAutoChannels : undefined,
      })
    );
  });

  document.querySelectorAll<HTMLElement>("[data-pin-msg]").forEach((el) => {
    el.onclick = () => {
      const g = getActiveGroup();
      const msg = g?.messages.find((m) => m.id === el.dataset.pinMsg);
      if (!g || !msg) return;
      void runAction(() =>
        api.appendGroupSharedContext(g.id, `[${msg.senderName}] ${msg.content.slice(0, 600)}`)
      );
    };
  });

  document.querySelectorAll<HTMLElement>("[data-retry-msg]").forEach((el) => {
    el.onclick = () => {
      const g = getActiveGroup();
      if (g) void runAction(() => api.retryGroupMessage(g.id, el.dataset.retryMsg!));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-sp-tab]").forEach((el) => {
    el.onclick = () => {
      skillsTab = el.dataset.spTab as "skills" | "plugins";
      render();
    };
  });

  document.getElementById("skill-search-input")?.addEventListener("input", (e) => {
    skillSearch = (e.target as HTMLInputElement).value;
    render();
    const inp = document.getElementById("skill-search-input") as HTMLInputElement | null;
    if (inp) {
      inp.focus();
      inp.setSelectionRange(skillSearch.length, skillSearch.length);
    }
  });

  document.getElementById("btn-new-skill")?.addEventListener("click", () => {
    void openModal({
      kind: "skill_editor",
      editingId: null,
      name: "",
      slug: "",
      description: "",
      category: "自定义",
      scope: "global",
      content: "",
    });
  });

  document.getElementById("btn-import-skill-md")?.addEventListener("click", () => {
    void runAction(() => api.importSkillMarkdownFiles());
  });
  document.getElementById("btn-scan-skill-dir")?.addEventListener("click", () => {
    void runAction(() => api.scanLocalSkillsFolder());
  });

  const openInstallPlugin = () => openModal({ kind: "plugin_install", rawJson: "" });
  document.getElementById("btn-install-plugin")?.addEventListener("click", openInstallPlugin);
  document.getElementById("btn-top-install-plugin")?.addEventListener("click", openInstallPlugin);
  document.getElementById("btn-import-plugin-file")?.addEventListener("click", () => {
    void runAction(() => api.importPluginJsonFile());
  });

  document.querySelectorAll<HTMLElement>("[data-add-preset-skill]").forEach((el) => {
    el.onclick = () => {
      const preset = BUILTIN_SKILL_PRESETS[Number(el.dataset.addPresetSkill)];
      if (!preset) return;
      void runAction(() => api.upsertSkill(preset), `已添加预设技能「${preset.name}」`);
    };
  });

  document.querySelectorAll<HTMLInputElement>("[data-toggle-skill]").forEach((el) => {
    el.onchange = () => {
      void runAction(() => api.toggleSkill(el.dataset.toggleSkill!, el.checked));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-inject-skill]").forEach((el) => {
    el.onclick = () => {
      const sk = snapshot?.skills.find((s) => s.id === el.dataset.injectSkill);
      if (!sk) return;
      void runAction(async () => {
        await api.setSection("accounts");
        const res = await api.injectTextToActiveMuse(sk.content, false);
        if (!res.ok) throw new Error(res.error || "请先选中并打开一个 Muse 账号");
      }, `已将「${sk.name}」填入 Muse 输入框`);
    };
  });

  document.querySelectorAll<HTMLElement>("[data-attach-skill-group]").forEach((el) => {
    el.onclick = () => {
      const sel = document.getElementById("attach-target-group") as HTMLSelectElement | null;
      const gid = sel?.value || snapshot?.groupChats[0]?.id;
      if (!gid) return;
      void runAction(() => api.attachSkillToGroup(el.dataset.attachSkillGroup!, gid));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-export-skill]").forEach((el) => {
    el.onclick = () => {
      void runAction(() => api.exportSkillMarkdown(el.dataset.exportSkill!));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-edit-skill]").forEach((el) => {
    el.onclick = () => {
      const sk = snapshot?.skills.find((s) => s.id === el.dataset.editSkill);
      if (!sk) return;
      void openModal({
        kind: "skill_editor",
        editingId: sk.id,
        name: sk.name,
        slug: sk.slug,
        description: sk.description,
        category: sk.category,
        scope: sk.scope,
        content: sk.content,
      });
    };
  });

  document.querySelectorAll<HTMLElement>("[data-delete-skill]").forEach((el) => {
    el.onclick = () => {
      if (!confirm("确定删除该 Skill？")) return;
      void runAction(() => api.deleteSkill(el.dataset.deleteSkill!));
    };
  });

  document.querySelectorAll<HTMLInputElement>("[data-toggle-plugin]").forEach((el) => {
    el.onchange = () => {
      void runAction(() => api.togglePlugin(el.dataset.togglePlugin!, el.checked));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-config-plugin]").forEach((el) => {
    el.onclick = () => {
      const pl = snapshot?.plugins.find((p) => p.id === el.dataset.configPlugin);
      if (!pl) return;
      void openModal({
        kind: "plugin_config",
        pluginId: pl.id,
        customCss: pl.customCss || "",
        extraDanger: String(pl.config?.extraDangerKeywords ?? ""),
        cooldownMs: Number(pl.config?.cooldownMs ?? 4000),
        intervalMins: Number(pl.config?.intervalMins ?? snapshot?.settings.silentSyncIntervalMins ?? 15),
      });
    };
  });

  document.querySelectorAll<HTMLElement>("[data-export-plugin]").forEach((el) => {
    el.onclick = () => {
      void runAction(() => api.exportPluginJson(el.dataset.exportPlugin!));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-delete-plugin]").forEach((el) => {
    el.onclick = () => {
      if (!confirm("确定卸载该自定义插件及其附带技能？")) return;
      void runAction(() => api.deletePlugin(el.dataset.deletePlugin!));
    };
  });

  document.querySelectorAll<HTMLElement>("[data-run-wh]").forEach((el) => {
    el.onclick = () => {
      const [pid, wid] = el.dataset.runWh!.split(":");
      const inp = document.querySelector<HTMLInputElement>(`[data-wh-input="${pid}:${wid}"]`);
      void runAction(() => api.runPluginWebhook(pid, wid, inp?.value || ""));
    };
  });

  const syncPassInp = document.getElementById("sync-passphrase") as HTMLInputElement | null;
  if (syncPassInp) {
    syncPassInp.addEventListener("input", () => {
      syncPassphrase = syncPassInp.value;
    });
  }
  const readWebDavForm = () => ({
    url: (document.getElementById("wd-url") as HTMLInputElement)?.value || "",
    username: (document.getElementById("wd-user") as HTMLInputElement)?.value || "",
    password: (document.getElementById("wd-pass") as HTMLInputElement)?.value || "",
    filename: (document.getElementById("wd-file") as HTMLInputElement)?.value || "muse-switcher-sync.musebackup",
  });

  document.getElementById("btn-export-backup")?.addEventListener("click", () => {
    void runAction(() => api.exportEncryptedBackup(syncPassphrase));
  });
  document.getElementById("btn-import-backup")?.addEventListener("click", () => {
    void runAction(() => api.importEncryptedBackup(syncPassphrase));
  });
  document.getElementById("btn-wd-test")?.addEventListener("click", () => {
    void runAction(async () => {
      const res = await api.testWebDav(readWebDavForm());
      showToast(res.message, !res.ok);
    });
  });
  document.getElementById("btn-wd-push")?.addEventListener("click", () => {
    void runAction(() => api.pushWebDav(readWebDavForm(), syncPassphrase));
  });
  document.getElementById("btn-wd-pull")?.addEventListener("click", () => {
    void runAction(() => api.pullWebDav(readWebDavForm(), syncPassphrase));
  });
  document.getElementById("btn-import-legacy-chrome")?.addEventListener("click", () => {
    void runAction(() => api.importLegacyChromeExport());
  });

  document.getElementById("set-auto-approve")?.addEventListener("change", (e) => {
    void runAction(() => api.updateSettings({ autoApprove: (e.target as HTMLInputElement).checked }));
  });
  document.getElementById("set-isolate-proxy")?.addEventListener("change", (e) => {
    void runAction(() =>
      api.updateSettings({ isolateSameProxyKeepAlive: (e.target as HTMLInputElement).checked })
    );
  });
  document.getElementById("set-tray")?.addEventListener("change", (e) => {
    void runAction(() => api.updateSettings({ minimizeToTray: (e.target as HTMLInputElement).checked }));
  });
  document.getElementById("set-sync-interval")?.addEventListener("change", (e) => {
    void runAction(() =>
      api.updateSettings({ silentSyncIntervalMins: Number((e.target as HTMLSelectElement).value) })
    );
  });
  document.getElementById("btn-save-shortcut")?.addEventListener("click", () => {
    const val = (document.getElementById("set-shortcut") as HTMLInputElement)?.value || "";
    void runAction(() => api.updateSettings({ globalShortcut: val }), "已更新全局快捷键");
  });
  document.getElementById("set-theme")?.addEventListener("change", (e) => {
    void runAction(() =>
      api.updateSettings({ theme: (e.target as HTMLSelectElement).value as "system" | "light" | "dark" })
    );
  });
  document.getElementById("btn-save-adapters")?.addEventListener("click", () => {
    const raw = (document.getElementById("site-adapters-json") as HTMLTextAreaElement)?.value || "";
    void runAction(() => api.saveSiteAdapterOverrides(raw));
  });
  document.getElementById("btn-reset-adapters")?.addEventListener("click", () => {
    void runAction(() => api.resetSiteAdapterOverrides());
  });

  document.getElementById("btn-close-modal")?.addEventListener("click", () => void openModal(null));
  document.getElementById("btn-cancel-modal")?.addEventListener("click", () => void openModal(null));
  document.getElementById("modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) void openModal(null);
  });

  if (modal?.kind === "account") {
    const m = modal;
    document.getElementById("btn-test-proxy")?.addEventListener("click", () => {
      const proxy = (document.getElementById("m-acc-proxy") as HTMLInputElement)?.value || "";
      m.alias = (document.getElementById("m-acc-alias") as HTMLInputElement)?.value || "";
      m.note = (document.getElementById("m-acc-note") as HTMLInputElement)?.value || "";
      m.proxyUrl = proxy;
      m.timezone = (document.getElementById("m-acc-tz") as HTMLInputElement)?.value || "";
      m.cookieText = (document.getElementById("m-acc-cookie") as HTMLTextAreaElement)?.value || "";
      m.proxyTestMsg = "正在测速…";
      render();
      void runAction(async () => {
        const res = await api.testProxy(proxy);
        m.proxyTestMsg = res.message;
        render();
      });
    });

    document.getElementById("btn-submit-account")?.addEventListener("click", () => {
      const alias = (document.getElementById("m-acc-alias") as HTMLInputElement)?.value || "";
      const note = (document.getElementById("m-acc-note") as HTMLInputElement)?.value || "";
      const proxyUrl = (document.getElementById("m-acc-proxy") as HTMLInputElement)?.value || "";
      const timezone = (document.getElementById("m-acc-tz") as HTMLInputElement)?.value || "";
      const cookieText = (document.getElementById("m-acc-cookie") as HTMLTextAreaElement)?.value || "";
      void runAction(async () => {
        if (m.editingId) {
          await api.updateAccount({
            accountId: m.editingId,
            alias,
            note,
            proxyUrl: proxyUrl || null,
            timezone: timezone || null,
            cookieText: cookieText || undefined,
          });
        } else {
          await api.createAccount({ alias, note, proxyUrl, timezone, cookieText });
        }
        await openModal(null);
      });
    });
  }

  if (modal?.kind === "group") {
    const m = modal;
    document.getElementById("btn-submit-group")?.addEventListener("click", () => {
      const name = (document.getElementById("m-grp-name") as HTMLInputElement)?.value || "";
      const members: MemberKey[] = [];
      document.querySelectorAll<HTMLInputElement>("[data-grp-member]:checked").forEach((cb) => {
        const [kind, id] = cb.dataset.grpMember!.split(":") as [MemberKind, string];
        members.push({ kind, id });
      });
      void runAction(async () => {
        if (m.editingId) await api.updateGroupChat(m.editingId, name, members);
        else await api.createGroupChat(name, members);
        await openModal(null);
      });
    });
  }

  if (modal?.kind === "external_agents") {
    const m = modal;
    document.getElementById("m-ext-kind")?.addEventListener("change", (e) => {
      m.agentKind = (e.target as HTMLSelectElement).value as ExternalAgentKind;
      render();
    });
    document.querySelectorAll<HTMLElement>("[data-ext-preset]").forEach((el) => {
      el.onclick = () => {
        const p = el.dataset.extPreset;
        if (p === "openai") Object.assign(m, { agentKind: "openai_api", name: "GPT-4o", baseUrl: "https://api.openai.com/v1", model: "gpt-4o" });
        if (p === "deepseek") Object.assign(m, { agentKind: "openai_api", name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat" });
        if (p === "ollama") Object.assign(m, { agentKind: "openai_api", name: "Ollama-Qwen", baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5:14b" });
        if (p === "claude") Object.assign(m, { agentKind: "local_cli", name: "Claude-Code", command: "claude", args: "-p" });
        if (p === "codex") Object.assign(m, { agentKind: "local_cli", name: "Codex-CLI", command: "codex", args: "exec {prompt}" });
        render();
      };
    });
    document.querySelectorAll<HTMLElement>("[data-del-ext]").forEach((el) => {
      el.onclick = () => {
        void runAction(() => api.deleteExternalAgent(el.dataset.delExt!));
      };
    });
    document.getElementById("btn-submit-ext")?.addEventListener("click", () => {
      const name = (document.getElementById("m-ext-name") as HTMLInputElement)?.value || "";
      const baseUrl = (document.getElementById("m-ext-url") as HTMLInputElement)?.value || "";
      const model = (document.getElementById("m-ext-model") as HTMLInputElement)?.value || "";
      const apiKey = (document.getElementById("m-ext-key") as HTMLInputElement)?.value || "";
      const command = (document.getElementById("m-ext-cmd") as HTMLInputElement)?.value || "";
      const argsRaw = (document.getElementById("m-ext-args") as HTMLInputElement)?.value || "";
      const workdir = (document.getElementById("m-ext-workdir") as HTMLInputElement)?.value || "";
      void runAction(async () => {
        await api.upsertExternalAgent({
          kind: m.agentKind,
          name,
          baseUrl,
          apiKey,
          model,
          command,
          args: argsRaw.split(/\s+/).filter(Boolean),
          workdir: workdir || null,
        });
        m.name = "";
        render();
      }, "已添加外部 Agent");
    });
  }

  if (modal?.kind === "group_knowledge") {
    const m = modal;
    const syncDrafts = () => {
      const ctxEl = document.getElementById("m-gk-ctx") as HTMLTextAreaElement | null;
      if (ctxEl) m.sharedContext = ctxEl.value;
      document.querySelectorAll<HTMLInputElement>("[data-gk-role]").forEach((inp) => {
        m.memberRoles[inp.dataset.gkRole!] = inp.value;
      });
    };
    document.querySelectorAll<HTMLElement>("[data-gk-tab]").forEach((el) => {
      el.onclick = () => {
        syncDrafts();
        m.tab = el.dataset.gkTab as "context" | "skills" | "roles";
        render();
      };
    });
    document.querySelectorAll<HTMLElement>("[data-gk-import-skill]").forEach((el) => {
      el.onclick = () => {
        const sk = snapshot?.skills.find((s) => s.id === el.dataset.gkImportSkill);
        if (!sk) return;
        m.sharedSkills.push({
          id: crypto.randomUUID(),
          name: sk.name,
          description: sk.description,
          content: sk.content,
          enabled: true,
          globalSkillId: sk.id,
        });
        render();
      };
    });
    document.querySelectorAll<HTMLInputElement>("[data-gk-toggle-skill]").forEach((el) => {
      el.onchange = () => {
        const idx = Number(el.dataset.gkToggleSkill);
        if (m.sharedSkills[idx]) m.sharedSkills[idx].enabled = el.checked;
      };
    });
    document.querySelectorAll<HTMLElement>("[data-gk-del-skill]").forEach((el) => {
      el.onclick = () => {
        m.sharedSkills.splice(Number(el.dataset.gkDelSkill), 1);
        render();
      };
    });
    document.getElementById("btn-submit-gk")?.addEventListener("click", () => {
      syncDrafts();
      const memberRoles = Object.entries(m.memberRoles)
        .filter(([, role]) => role.trim())
        .map(([keyStr, role]) => {
          const [kind, id] = keyStr.split(":") as [MemberKind, string];
          return { member: { kind, id }, role };
        });
      void runAction(async () => {
        await api.updateGroupKnowledge({
          groupId: m.groupId,
          sharedContext: m.sharedContext,
          sharedSkills: m.sharedSkills,
          memberRoles,
        });
        await openModal(null);
      }, "已保存群聊知识与技能");
    });
  }

  if (modal?.kind === "skill_editor") {
    const m = modal;
    document.getElementById("btn-submit-skill")?.addEventListener("click", () => {
      void runAction(async () => {
        await api.upsertSkill({
          id: m.editingId || undefined,
          name: (document.getElementById("m-sk-name") as HTMLInputElement).value,
          slug: (document.getElementById("m-sk-slug") as HTMLInputElement).value,
          category: (document.getElementById("m-sk-cat") as HTMLInputElement).value,
          scope: (document.getElementById("m-sk-scope") as HTMLSelectElement).value as SkillScope,
          description: (document.getElementById("m-sk-desc") as HTMLInputElement).value,
          content: (document.getElementById("m-sk-content") as HTMLTextAreaElement).value,
        });
        await openModal(null);
      }, "已保存 Skill");
    });
  }

  if (modal?.kind === "plugin_install") {
    const m = modal;
    document.getElementById("btn-fill-sample-plugin")?.addEventListener("click", () => {
      m.rawJson = SAMPLE_CUSTOM_PLUGIN_MANIFEST;
      render();
    });
    document.getElementById("btn-submit-plugin")?.addEventListener("click", () => {
      const raw = (document.getElementById("m-pl-json") as HTMLTextAreaElement).value;
      void runAction(async () => {
        await api.installCustomPlugin(raw);
        await openModal(null);
      });
    });
  }

  if (modal?.kind === "plugin_config") {
    const m = modal;
    document.getElementById("btn-submit-plugin-cfg")?.addEventListener("click", () => {
      void runAction(async () => {
        if (m.pluginId === "builtin-auto-approve") {
          const cooldownMs = Number((document.getElementById("m-pc-cooldown") as HTMLInputElement).value || 4000);
          const extraDangerKeywords = (document.getElementById("m-pc-danger") as HTMLInputElement).value || "";
          await api.updatePluginConfig(m.pluginId, { cooldownMs, extraDangerKeywords });
        } else if (m.pluginId === "builtin-quota-keepalive") {
          const intervalMins = Number((document.getElementById("m-pc-interval") as HTMLInputElement).value || 15);
          await api.updatePluginConfig(m.pluginId, { intervalMins });
        } else {
          const css = (document.getElementById("m-pc-css") as HTMLTextAreaElement).value || "";
          await api.updatePluginConfig(m.pluginId, {}, css);
        }
        await openModal(null);
      });
    });
  }
}

async function init(): Promise<void> {
  api.onSnapshot((next) => {
    snapshot = next;
    render();
  });
  snapshot = await api.getSnapshot();
  render();
}

void init();
