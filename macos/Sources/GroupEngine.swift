import Foundation

struct EligibleMember {
  var key: MemberKey
  var alias: String
}

struct AccountQuotaEval {
  var depleted: Bool
  var stickyOk: Bool
  var tier: Int
  var effectiveUsedPercent: Int
}

let AUTO_ROUTE_STICKY_MAX_USED_PCT = 85
let AUTO_ROUTE_COOLDOWN_MS: Int64 = 120_000

func evaluateAccountQuota(_ acc: MuseAccountRecord) -> AccountQuotaEval {
  func isDepleted(_ s: String?) -> Bool {
    let v = (s ?? "").lowercased()
    return v.contains("已用尽") || v.contains("耗尽") || v.contains("depleted") || v == "0%" || v == "已使用 100%"
  }
  func isLow(_ s: String?) -> Bool {
    let v = (s ?? "").lowercased()
    return v.contains("偏低") || v.contains("low")
  }
  func isUnlimited(_ s: String?) -> Bool {
    let v = (s ?? "").lowercased()
    return v.contains("无限") || v.contains("unlimited")
  }

  if let d = acc.quotaDetail {
    if isUnlimited(d.planValue) { return AccountQuotaEval(depleted: false, stickyOk: true, tier: 0, effectiveUsedPercent: 0) }
    let planDepleted = (d.planUsedPercent ?? -1) >= 100 || isDepleted(d.planValue)
    let planLow = !planDepleted && ((d.planUsedPercent ?? -1) >= AUTO_ROUTE_STICKY_MAX_USED_PCT || isLow(d.planValue))
    let hasExtra = d.extraLabel != nil || d.extraValue != nil || d.extraUsedPercent != nil
    let extraDepleted = hasExtra && ((d.extraUsedPercent ?? -1) >= 100 || isDepleted(d.extraValue))
    let extraLow = hasExtra && !extraDepleted && ((d.extraUsedPercent ?? -1) >= AUTO_ROUTE_STICKY_MAX_USED_PCT || isLow(d.extraValue))
    if planDepleted {
      if hasExtra && !extraDepleted {
        return AccountQuotaEval(depleted: false, stickyOk: !extraLow, tier: extraLow ? 4 : 2, effectiveUsedPercent: d.extraUsedPercent ?? (extraLow ? 90 : 35))
      }
      return AccountQuotaEval(depleted: true, stickyOk: false, tier: 9, effectiveUsedPercent: 100)
    }
    return AccountQuotaEval(depleted: false, stickyOk: !planLow, tier: planLow ? 4 : 1, effectiveUsedPercent: d.planUsedPercent ?? (planLow ? 90 : 40))
  }
  if isDepleted(acc.quotaText) { return AccountQuotaEval(depleted: true, stickyOk: false, tier: 9, effectiveUsedPercent: 100) }
  if let rem = acc.quotaPercent {
    let used = max(0, min(100, 100 - rem))
    if used >= 100 { return AccountQuotaEval(depleted: true, stickyOk: false, tier: 9, effectiveUsedPercent: 100) }
    let low = used >= AUTO_ROUTE_STICKY_MAX_USED_PCT || isLow(acc.quotaText)
    return AccountQuotaEval(depleted: false, stickyOk: !low, tier: low ? 4 : 2, effectiveUsedPercent: used)
  }
  return AccountQuotaEval(depleted: false, stickyOk: true, tier: 3, effectiveUsedPercent: 50)
}

func parseAtMentions(_ content: String, eligible: [EligibleMember]) -> (mentionAll: Bool, keys: [MemberKey], channels: [String]) {
  let sorted = eligible.sorted { $0.alias.count > $1.alias.count }
  var keys: [MemberKey] = []
  var channels: [String] = []
  var mentionAll = false
  let chars = Array(content)
  var i = 0

  func isAlnum(_ c: Character?) -> Bool {
    guard let c else { return false }
    return c.isASCII && (c.isLetter || c.isNumber)
  }

  while i < chars.count {
    let ch = chars[i]
    if ch != "@" && ch != "＠" { i += 1; continue }
    if i > 0 && isAlnum(chars[i - 1]) { i += 1; continue }
    let after = String(chars[(i + 1)...])
    let lowerAfter = after.lowercased()
    if after.hasPrefix("全体成员") || after.hasPrefix("全体") || after.hasPrefix("所有人") ||
      (lowerAfter.hasPrefix("all") && !isAlnum(after.dropFirst(3).first)) {
      mentionAll = true
      i += 1
      continue
    }
    var matched = false
    for m in sorted {
      if lowerAfter.hasPrefix(m.alias.lowercased()) {
        if !keys.contains(m.key) { keys.append(m.key) }
        i += 1 + m.alias.count
        matched = true
        break
      }
    }
    if matched { continue }
    for chKind in ["muse", "api", "cli"] {
      if lowerAfter.hasPrefix(chKind) && !isAlnum(after.dropFirst(chKind.count).first) {
        if !channels.contains(chKind) { channels.append(chKind) }
        i += 1 + chKind.count
        matched = true
        break
      }
    }
    if !matched { i += 1 }
  }
  return (mentionAll, keys, channels)
}

func stripRoutingMentions(_ content: String, eligible: [EligibleMember]) -> String {
  let aliases = (eligible.map(\.alias) + ["全体成员", "全体", "所有人", "all", "muse", "api", "cli"]).sorted { $0.count > $1.count }
  let chars = Array(content)
  var out = ""
  var i = 0
  while i < chars.count {
    let ch = chars[i]
    if ch == "@" || ch == "＠" {
      let after = String(chars[(i + 1)...])
      let lowerAfter = after.lowercased()
      if let hit = aliases.first(where: { lowerAfter.hasPrefix($0.lowercased()) }) {
        i += 1 + hit.count
        while i < chars.count && (chars[i] == " " || chars[i] == "\t" || chars[i] == "、") { i += 1 }
        continue
      }
    }
    out.append(ch)
    i += 1
  }
  let cleaned = out.trimmingCharacters(in: CharacterSet(charactersIn: " \t\n\r，,、：:"))
  return cleaned.isEmpty ? content.trimmingCharacters(in: .whitespacesAndNewlines) : cleaned
}

func buildGroupMemberPrompt(
  group: GroupChatRecord,
  memberKey: MemberKey,
  memberAlias: String,
  eligible: [EligibleMember],
  rawUserContent: String,
  stageInstruction: String?,
  includeKnowledge: Bool,
  hopDepth: Int = 0
) -> (systemPrompt: String, userPrompt: String, combinedWebPrompt: String) {
  let cleanQ = stripRoutingMentions(rawUserContent, eligible: eligible)
  let myRole = group.memberRoles.first(where: { $0.member == memberKey })?.role.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
  let enabledSkills = group.sharedSkills.filter { $0.enabled && !$0.content.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

  var sys: [String] = []
  if includeKnowledge {
    if !myRole.isEmpty { sys.append("你的群聊角色：\(myRole)（请侧重从该视角回答）。") }
    let ctx = group.sharedContext.trimmingCharacters(in: .whitespacesAndNewlines)
    if !ctx.isEmpty { sys.append("[共享上下文]\n\(ctx.prefix(3200))") }
    if !enabledSkills.isEmpty {
      let lines = enabledSkills.map { "- 《\($0.name)》：\($0.content)" }.joined(separator: "\n")
      sys.append("[已启用技能]\n\(lines.prefix(4200))")
    }
  }
  if group.workflowMode == "a2a_relay" && hopDepth < group.maxRelayHops {
    let peers = eligible.filter { $0.key != memberKey }.map { "@\($0.alias)" }
    if !peers.isEmpty {
      sys.append("[A2A 接力规则] 你是「\(memberAlias)」。若需要其他成员补充或验证，可在回复末尾用 \(peers.joined(separator: " / ")) 点名接力（剩余 \(group.maxRelayHops - hopDepth) 跳）。")
    }
  }
  if let st = stageInstruction?.trimmingCharacters(in: .whitespacesAndNewlines), !st.isEmpty {
    sys.append("[阶段要求]\n\(st)")
  }
  let sysPrompt = sys.joined(separator: "\n\n")
  if sysPrompt.isEmpty { return ("", cleanQ, cleanQ) }
  let combined = [sysPrompt, "[当前问题]\n\(cleanQ)", "（请直接回答「当前问题」，不要复述上方方括号标题）"].joined(separator: "\n\n")
  return (sysPrompt, cleanQ, combined)
}

func buildReviewStageInstruction(stage: String, draftText: String, draftAuthor: String, critiques: [(String, String)] = []) -> String {
  if stage == "draft" {
    return "你负责「方案初稿」阶段：请先给出一份结构清晰、可落地的首版方案或核心解答，供后续成员交叉评审。"
  }
  if stage == "critique" {
    return "你负责「交叉评审」阶段。以下是「\(draftAuthor)」提交的方案初稿：\n---\n\(draftText.prefix(3500))\n---\n请重点指出遗漏、边界风险或可优化点，并提出具体改进建议。"
  }
  let summary = critiques.map { "【\($0.0) 评审意见】\n\($0.1.prefix(1800))" }.joined(separator: "\n\n")
  return "你负责「综合定稿」阶段。以下是「\(draftAuthor)」初稿与评审意见：\n--- 初稿 ---\n\(draftText.prefix(2500))\n--- 评审意见 ---\n\(summary.prefix(4000))\n---\n请吸收合理建议输出最终定稿结论。"
}

func summarizeLatestRound(_ group: GroupChatRecord) -> String? {
  guard let lastUserIdx = group.messages.lastIndex(where: { $0.role == "user" }) else { return nil }
  let userMsg = group.messages[lastUserIdx]
  let replies = group.messages[(lastUserIdx + 1)...].filter { $0.role == "assistant" && $0.status == "done" && !$0.content.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
  guard !replies.isEmpty else { return nil }
  let topic = userMsg.content.replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression).prefix(42)
  var lines = ["[本轮结论汇总 · \(topic)]"]
  for r in replies {
    let snip = r.content.replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression).prefix(320)
    let st = r.stageLabel.map { "（\($0)）" } ?? ""
    lines.append("- \(r.senderName)\(st): \(snip)")
  }
  return lines.joined(separator: "\n")
}
