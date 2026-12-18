import type { GroupMemberRole, GroupWorkflowMode, MemberKey } from "./types";

export interface GroupScenarioTemplate {
  id: string;
  nameZh: string;
  nameEn: string;
  badgeZh: string;
  badgeEn: string;
  descZh: string;
  descEn: string;
  workflowMode: GroupWorkflowMode;
  roles: string[];
  sharedContext: string;
}

export const GROUP_SCENARIO_TEMPLATES: GroupScenarioTemplate[] = [
  {
    id: "code_review",
    nameZh: "代码评审团",
    nameEn: "Code Review Squad",
    badgeZh: "指挥官派活",
    badgeEn: "Commander",
    descZh: "总架构师拆解审查面，安全审计与性能专家并行排雷，最后汇总修复清单。",
    descEn: "Lead architect dispatches security & performance reviewers in parallel, then synthesizes fixes.",
    workflowMode: "commander",
    roles: [
      "总架构师（指挥官：拆解评审维度并汇总最终修复清单）",
      "安全审计专家（专注鉴权、注入、SSRF、并发竞态与边界漏洞）",
      "性能与可靠性专家（专注内存泄漏、复杂度、错误处理与兼容性）",
    ],
    sharedContext:
      "评审原则：只输出基于代码证据的实锤问题，按 P1/P2/P3 分级，每条包含具体位置、复现场景与最小修复方案，不写空泛建议。",
  },
  {
    id: "product_debate",
    nameZh: "产品需求辩论",
    nameEn: "Product Debate Room",
    badgeZh: "多视角拍板",
    badgeEn: "Debate",
    descZh: "产品负责人控盘，技术架构与增长体验正面交锋，快速收敛 MVP 优先级。",
    descEn: "PM frames goals while engineering & growth challenge scope to converge on a sharp MVP.",
    workflowMode: "commander",
    roles: [
      "产品负责人（指挥官：框定目标、裁决取舍并输出 MVP 路线图）",
      "技术负责人（评估工程复杂度、维护成本与风险边界）",
      "增长与体验专家（聚焦留存、转化路径、上手门槛与传播点）",
    ],
    sharedContext:
      "讨论原则：直指核心假设，给出可量化指标或反例；优先做 20% 投入带来 80% 价值的高杠杆方案。",
  },
  {
    id: "paper_reading",
    nameZh: "科研与论文精读",
    nameEn: "Paper Deep-Dive",
    badgeZh: "拆解 + 审稿",
    badgeEn: "Research",
    descZh: "主笔拆解核心贡献，审稿人挑刺实验局限，工程师评估复现与落地价值。",
    descEn: "Lead breaks down contributions, critical reviewer probes limitations, engineer evaluates reproduction.",
    workflowMode: "commander",
    roles: [
      "学术主笔（指挥官：梳理核心创新点并汇总精读报告）",
      "严格审稿人（质疑实验基线、消融完整性、统计显著性与边界假设）",
      "算法工程专家（评估算力成本、复现路径与实际业务迁移价值）",
    ],
    sharedContext:
      "精读输出要求：区分论文声称的结论与实验真正证明的结论，关键公式与流程图尽量用结构化要点或 Mermaid 表达。",
  },
  {
    id: "content_studio",
    nameZh: "出海内容创作部",
    nameEn: "Global Content Studio",
    badgeZh: "选题到爆款",
    badgeEn: "Content",
    descZh: "主编定切入点，技术深度文案与 X/Twitter 爆款改写并行出稿，统一润色交付。",
    descEn: "Editor picks angle, technical writer & X/Twitter growth copywriter draft in parallel, editor polishes.",
    workflowMode: "commander",
    roles: [
      "内容主编（指挥官：定调受众与钩子，汇总终稿）",
      "技术深度文案（提炼硬核差异化卖点、实测数据与对比案例）",
      "X / Twitter 爆款改写（打磨首句 Hook、短句节奏与中英双语传播感）",
    ],
    sharedContext:
      "写作原则：去 AI 模板味，少用空洞形容词，多用具体数字、真实痛点与截图/代码示例；保持口语自然克制。",
  },
];

export function applyGroupTemplateToMembers(
  template: GroupScenarioTemplate,
  members: MemberKey[]
): GroupMemberRole[] {
  if (members.length === 0) return [];
  return members.map((member, idx) => ({
    member,
    role: template.roles[idx] || template.roles[template.roles.length - 1] || "",
  }));
}

/**
 * Redacts email addresses and common bearer/API key strings before exporting shareable group-chat images.
 */
export function redactSensitiveText(raw: string): string {
  let out = String(raw || "");
  // Redact email addresses: alice.smith@gmail.com -> a***@gmail.com
  out = out.replace(
    /\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g,
    "$1***@$2"
  );
  // Redact common API keys (sk-..., AIza..., ghp_..., github_pat_..., xoxb-..., AWS AKIA...)
  out = out.replace(
    /\b(sk-(?:proj-|or-v1-|ant-)?|AIza|ghp_|gho_|github_pat_|xox[baprs]-)[A-Za-z0-9_-]{12,}\b/g,
    "$1••••••••"
  );
  out = out.replace(/\b(AKIA|ASIA)[0-9A-Z]{16}\b/g, "$1••••••••••••••••");
  // Redact explicit Bearer tokens
  out = out.replace(/(Bearer\s+)[A-Za-z0-9._-]{16,}/gi, "$1••••••••");
  return out;
}
