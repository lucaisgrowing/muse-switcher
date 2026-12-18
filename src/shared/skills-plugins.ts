import type {
  PluginRecord,
  PluginSlashCommand,
  PluginWebhookAction,
  SkillRecord,
  SkillScope,
} from "./types";

function shortRandHex(len = 6): string {
  return Math.random().toString(16).slice(2, 2 + len).padEnd(len, "0");
}

export function slugifySkillName(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.slice(0, 32) || "skill";
}

export const BUILTIN_SKILL_PRESETS: Array<{
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  scope: SkillScope;
  content: string;
}> = [
  {
    id: "preset-concise-zh",
    name: "极致简洁中文",
    slug: "concise",
    description: "约束回复直接给结论和关键点，禁止寒暄和铺垫。",
    category: "通用",
    scope: "global",
    content: "统一使用简体中文回复；直接给结论、关键依据和可执行方案，禁止客套和冗余铺垫。",
  },
  {
    id: "preset-arch-review",
    name: "架构与风险评审",
    slug: "arch-review",
    description: "从稳定性、边界情况、安全性和性能四个维度输出意见。",
    category: "工程",
    scope: "global",
    content:
      "分析技术方案时优先检查边界情况、并发竞争、权限安全与资源占用，明确指出取舍、潜在风险和可落地的修复建议。",
  },
  {
    id: "preset-fact-check",
    name: "交叉事实核查",
    slug: "fact-check",
    description: "要求先指出前序发言或前提中的漏洞，再补充新结论。",
    category: "评审",
    scope: "group_chat",
    content:
      "若共享上下文或前序成员发言存在事实错误、逻辑矛盾、假设漏洞或遗漏，请先逐条指出并修正，再给出补充判断。",
  },
  {
    id: "preset-deep-research",
    name: "深度调研报告",
    slug: "research",
    description: "结构化输出背景、多维对比表、核心结论与来源标注。",
    category: "调研",
    scope: "global",
    content:
      "请以结构化调研报告格式回答：1) 核心结论摘要（3条以内）；2) 关键维度对比表；3) 风险与盲区；4) 推荐下一步行动。",
  },
  {
    id: "preset-code-refactor",
    name: "代码重构专家",
    slug: "refactor",
    description: "聚焦可读性、模块化、类型安全与最小变更原则。",
    category: "工程",
    scope: "muse_chat",
    content:
      "审查或重构代码时遵循最小变更原则：优先消除隐蔽 bug、边界漏洞和重复逻辑，保持接口向后兼容，并附上关键改动说明与测试建议。",
  },
];

export function createDefaultBuiltinPlugins(nowMs = Date.now()): PluginRecord[] {
  return [
    {
      id: "builtin-auto-approve",
      name: "工具权限自动审批",
      version: "1.0.0",
      description:
        "自动识别 Muse 页面中的工具/命令单次授权弹窗并点击「允许」，严格拦截删除、退出登录、支付、改密等高危操作。",
      author: "Muse Switcher",
      builtin: true,
      enabled: false,
      category: "automation",
      config: {
        preferSingleAllow: true,
        allowAllPermissions: false,
        cooldownMs: 4000,
        extraDangerKeywords: "",
      },
      updatedAtMs: nowMs,
    },
    {
      id: "builtin-quick-skill-palette",
      name: "页内 Skill 快捷指令 (/slash)",
      version: "1.0.0",
      description:
        "在 Muse 对话框中输入 / 触发全局 Skill 与插件快捷指令补全，一键展开技能模板，并支持右上角快速注入。",
      author: "Muse Switcher",
      builtin: true,
      enabled: true,
      category: "prompt",
      config: {
        triggerPrefix: "/",
        showFloatingHint: true,
      },
      slashCommands: [
        {
          command: "summary",
          title: "总结要点",
          description: "将当前内容提炼为 3-5 条核心结论",
          template: "请将以下内容提炼为 3~5 条核心结论，并列出待办事项：\n\n{{input}}",
        },
        {
          command: "translate",
          title: "中英互译（信达雅）",
          description: "自动识别语言并给出自然流畅的译文",
          template: "请将以下内容自然流畅地翻译（中文翻英文，其他语言翻简体中文），保留术语准确性：\n\n{{input}}",
        },
      ],
      updatedAtMs: nowMs,
    },
    {
      id: "builtin-conversation-exporter",
      name: "Muse 对话导出 Markdown",
      version: "1.0.0",
      description: "一键提取当前 Muse 会话的完整消息记录，导出为结构化 Markdown 文件或复制到剪贴板。",
      author: "Muse Switcher",
      builtin: true,
      enabled: true,
      category: "automation",
      config: {
        includeTimestamp: true,
        includeUrlHeader: true,
      },
      updatedAtMs: nowMs,
    },
    {
      id: "builtin-custom-theme-css",
      name: "Muse 页面布局与样式增强",
      version: "1.0.0",
      description: "向 Muse 页面安全注入自定义 CSS（如宽屏对话、紧凑排版、隐藏冗余横幅等）。",
      author: "Muse Switcher",
      builtin: true,
      enabled: false,
      category: "ui",
      config: {
        wideChat: true,
        maxWidthPx: 1080,
      },
      customCss:
        "/* Muse 宽屏阅读增强 */\nmain [class*='max-w-'] { max-width: 1080px !important; }",
      updatedAtMs: nowMs,
    },
    {
      id: "builtin-quota-keepalive",
      name: "后台保活与额度自动巡检",
      version: "1.0.0",
      description: "定时检测已登录 Muse 账号的会话有效性与订阅/额外额度，支持同代理防限流隔离。",
      author: "Muse Switcher",
      builtin: true,
      enabled: true,
      category: "automation",
      config: {
        intervalMins: 15,
        isolateSameProxy: true,
      },
      updatedAtMs: nowMs,
    },
  ];
}

export function ensureBuiltinPlugins(existing: PluginRecord[]): PluginRecord[] {
  const defaults = createDefaultBuiltinPlugins();
  const byId = new Map(existing.map((p) => [p.id, p]));
  const result: PluginRecord[] = [];
  for (const def of defaults) {
    const prev = byId.get(def.id);
    if (prev) {
      result.push({
        ...def,
        ...prev,
        builtin: true,
        config: { ...def.config, ...(prev.config || {}) },
      });
      byId.delete(def.id);
    } else {
      result.push(def);
    }
  }
  for (const custom of byId.values()) {
    if (!custom.builtin) {
      result.push(custom);
    }
  }
  return result;
}

/**
 * Parses a standard SKILL.md document with optional YAML frontmatter:
 * ---
 * name: Code Review
 * description: Review PRs carefully
 * slug: code-review
 * category: 工程
 * scope: global
 * ---
 * # Instructions ...
 */
export function parseSkillMarkdown(
  raw: string,
  fallbackName = "未命名技能",
  sourcePath: string | null = null
): Omit<SkillRecord, "id" | "updatedAtMs"> {
  const text = raw.replace(/^\uFEFF/, "").trim();
  if (!text) {
    throw new Error("SKILL.md 内容为空");
  }

  let frontmatter: Record<string, string> = {};
  let body = text;

  const fmMatch = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (fmMatch) {
    const yamlBlock = fmMatch[1];
    body = fmMatch[2].trim();
    for (const line of yamlBlock.split(/\r?\n/)) {
      const m = line.match(/^\s*([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
      if (!m) continue;
      const key = m[1].toLowerCase();
      let val = m[2].trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      frontmatter[key] = val;
    }
  }

  let name = (frontmatter.name || "").trim();
  if (!name) {
    const h1 = body.match(/^#\s+(.+)$/m);
    name = h1 ? h1[1].trim() : fallbackName;
  }
  name = name.slice(0, 48);

  const description = (frontmatter.description || "").trim().slice(0, 160);
  const category = (frontmatter.category || "自定义").trim().slice(0, 24);
  const rawScope = (frontmatter.scope || "global").trim().toLowerCase();
  const scope: SkillScope =
    rawScope === "muse_chat" || rawScope === "group_chat" ? rawScope : "global";
  const slug = slugifySkillName(frontmatter.slug || name);
  const content = body.slice(0, 6000);
  if (!content) {
    throw new Error(`技能「${name}」缺少指令正文`);
  }

  return {
    name,
    slug,
    description,
    category,
    content,
    enabled: frontmatter.enabled !== "false",
    scope,
    sourcePath,
    pluginId: null,
  };
}

export function serializeSkillMarkdown(skill: Pick<SkillRecord, "name" | "slug" | "description" | "category" | "scope" | "enabled" | "content">): string {
  const esc = (s: string) => s.replace(/\r?\n/g, " ").replace(/"/g, '\\"');
  return [
    "---",
    `name: "${esc(skill.name)}"`,
    `slug: "${esc(skill.slug)}"`,
    `description: "${esc(skill.description)}"`,
    `category: "${esc(skill.category)}"`,
    `scope: "${skill.scope}"`,
    `enabled: ${skill.enabled ? "true" : "false"}`,
    "---",
    "",
    skill.content.trim(),
    "",
  ].join("\n");
}

export function renderMacroTemplate(
  template: string,
  vars: {
    input?: string;
    selection?: string;
    url?: string;
    account?: string;
    date?: string;
  }
): string {
  const nowDate = vars.date || new Date().toISOString().slice(0, 10);
  return template
    .replace(/\{\{\s*input\s*\}\}/gi, vars.input ?? "")
    .replace(/\{\{\s*selection\s*\}\}/gi, vars.selection ?? "")
    .replace(/\{\{\s*url\s*\}\}/gi, vars.url ?? "")
    .replace(/\{\{\s*account\s*\}\}/gi, vars.account ?? "")
    .replace(/\{\{\s*date\s*\}\}/gi, nowDate);
}

export function validateAndNormalizePluginManifest(rawJson: string): PluginRecord {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson.trim());
  } catch (err) {
    throw new Error(`插件 JSON 语法无效: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("插件清单必须是 JSON 对象");
  }
  const obj = parsed as Record<string, unknown>;
  const name = typeof obj.name === "string" ? obj.name.trim().slice(0, 48) : "";
  if (!name) throw new Error("插件缺少有效的 name 字段");

  const rawId = typeof obj.id === "string" ? obj.id.trim() : "";
  const id =
    rawId && !rawId.startsWith("builtin-")
      ? rawId.replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 48)
      : `plugin-${slugifySkillName(name)}-${shortRandHex(6)}`;

  const version = typeof obj.version === "string" && obj.version.trim() ? obj.version.trim().slice(0, 24) : "1.0.0";
  const description = typeof obj.description === "string" ? obj.description.trim().slice(0, 240) : "";
  const author = typeof obj.author === "string" && obj.author.trim() ? obj.author.trim().slice(0, 48) : "自定义";

  const rawCat = typeof obj.category === "string" ? obj.category.trim().toLowerCase() : "bundle";
  const category: PluginRecord["category"] =
    rawCat === "automation" || rawCat === "ui" || rawCat === "prompt" || rawCat === "connector"
      ? rawCat
      : "bundle";

  const customCss =
    typeof obj.customCss === "string" && obj.customCss.trim()
      ? obj.customCss.slice(0, 20_000)
      : undefined;

  const slashCommands: PluginSlashCommand[] = [];
  if (Array.isArray(obj.slashCommands)) {
    for (const item of obj.slashCommands) {
      if (!item || typeof item !== "object") continue;
      const sc = item as Record<string, unknown>;
      const command = String(sc.command ?? "")
        .trim()
        .replace(/^\/+/, "")
        .replace(/\s+/g, "-")
        .slice(0, 32);
      const template = String(sc.template ?? "").trim().slice(0, 4000);
      if (!command || !template) continue;
      slashCommands.push({
        command,
        title: String(sc.title ?? command).trim().slice(0, 48),
        description: String(sc.description ?? "").trim().slice(0, 120),
        template,
      });
    }
  }

  const webhooks: PluginWebhookAction[] = [];
  if (Array.isArray(obj.webhooks)) {
    for (const item of obj.webhooks) {
      if (!item || typeof item !== "object") continue;
      const wh = item as Record<string, unknown>;
      const wName = String(wh.name ?? "").trim().slice(0, 48);
      const wUrl = String(wh.url ?? "").trim();
      if (!wName || !wUrl) continue;
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(wUrl);
      } catch {
        throw new Error(`Webhook「${wName}」URL 格式无效`);
      }
      const isLocalHttp =
        parsedUrl.protocol === "http:" &&
        ["localhost", "127.0.0.1", "::1", "[::1]"].includes(parsedUrl.hostname.toLowerCase());
      if (parsedUrl.protocol !== "https:" && !isLocalHttp) {
        throw new Error(`Webhook「${wName}」仅允许 https:// 或本机 http://localhost`);
      }
      const method = String(wh.method ?? "POST").toUpperCase() === "GET" ? "GET" : "POST";
      const insertRaw = String(wh.insertMode ?? "append_composer");
      const insertMode: PluginWebhookAction["insertMode"] =
        insertRaw === "copy" || insertRaw === "notify" ? insertRaw : "append_composer";
      const headers: Record<string, string> = {};
      if (wh.headers && typeof wh.headers === "object" && !Array.isArray(wh.headers)) {
        for (const [k, v] of Object.entries(wh.headers as Record<string, unknown>)) {
          if (k.trim() && typeof v === "string") headers[k.trim()] = v;
        }
      }
      webhooks.push({
        id:
          typeof wh.id === "string" && wh.id.trim()
            ? wh.id.trim().slice(0, 48)
            : `wh-${shortRandHex(8)}`,
        name: wName,
        description: String(wh.description ?? "").trim().slice(0, 120),
        url: parsedUrl.toString(),
        method,
        headers,
        bodyTemplate:
          typeof wh.bodyTemplate === "string"
            ? wh.bodyTemplate.slice(0, 4000)
            : '{"input": "{{input}}", "account": "{{account}}"}',
        insertMode,
      });
    }
  }

  const bundledSkills: PluginRecord["bundledSkills"] = [];
  if (Array.isArray(obj.bundledSkills)) {
    for (const item of obj.bundledSkills) {
      if (!item || typeof item !== "object") continue;
      const sk = item as Record<string, unknown>;
      const sName = String(sk.name ?? "").trim().slice(0, 48);
      const sContent = String(sk.content ?? "").trim().slice(0, 6000);
      if (!sName || !sContent) continue;
      bundledSkills.push({
        name: sName,
        slug: typeof sk.slug === "string" && sk.slug.trim() ? slugifySkillName(sk.slug) : slugifySkillName(sName),
        description: String(sk.description ?? "").trim().slice(0, 160),
        category: typeof sk.category === "string" && sk.category.trim() ? sk.category.trim().slice(0, 24) : name,
        content: sContent,
      });
    }
  }

  if (!customCss && slashCommands.length === 0 && webhooks.length === 0 && bundledSkills.length === 0) {
    throw new Error("自定义插件至少需包含 customCss、slashCommands、webhooks 或 bundledSkills 之一");
  }

  return {
    id,
    name,
    version,
    description,
    author,
    builtin: false,
    enabled: obj.enabled !== false,
    category,
    config:
      obj.config && typeof obj.config === "object" && !Array.isArray(obj.config)
        ? (obj.config as Record<string, unknown>)
        : {},
    customCss,
    slashCommands: slashCommands.length > 0 ? slashCommands : undefined,
    webhooks: webhooks.length > 0 ? webhooks : undefined,
    bundledSkills: bundledSkills.length > 0 ? bundledSkills : undefined,
    updatedAtMs: Date.now(),
  };
}

export const SAMPLE_CUSTOM_PLUGIN_MANIFEST = JSON.stringify(
  {
    id: "muse-dev-toolkit",
    name: "Muse 开发者效率套件",
    version: "1.0.0",
    author: "Community",
    category: "bundle",
    description: "包含代码审查快捷指令、紧凑阅读 CSS 以及 PR 评审技能包。",
    customCss: "/* 更紧凑的对话行高 */\nmain p { line-height: 1.62; }",
    slashCommands: [
      {
        command: "pr-review",
        title: "PR 变更审查",
        description: "按严重度输出 Code Review 意见",
        template:
          "请审查以下代码变更，按 [阻塞问题 / 潜在风险 / 风格建议] 分类输出，并给出修复代码：\n\n{{input}}",
      },
    ],
    bundledSkills: [
      {
        name: "严格类型检查思维",
        slug: "strict-types",
        description: "回答编程问题时显式校验空值、错误路径与边界类型。",
        category: "工程",
        content: "编写或分析代码时，显式检查 null/undefined、异步异常和并发竞态，不省略错误处理。",
      },
    ],
  },
  null,
  2
);
