import Foundation

private final class NoRedirectRelayVaultDelegate: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
  func urlSession(
    _ session: URLSession,
    task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest,
    completionHandler: @escaping (URLRequest?) -> Void
  ) {
    completionHandler(nil)
  }
}

struct AccountVaultDocuments {
  let slug: String
  let soulMd: String
  let skillsMd: String
  let agentsMd: String
  let tasksMd: String
}

struct EmergencyTaskWithContent {
  let meta: RelayVaultEmergencyTask
  let rawMarkdown: String
}

enum RelayVaultService {
  static let maxFileBytes = 512 * 1024
  static let autoRelayCooldownMs: Int64 = 10 * 60 * 1000
  private static let googleDriveApiBase = "https://www.googleapis.com/drive/v3/files"
  private static let googleDriveUploadBase = "https://www.googleapis.com/upload/drive/v3/files"

  private static func makeSession(timeout: TimeInterval = 20) -> URLSession {
    let cfg = URLSessionConfiguration.ephemeral
    cfg.timeoutIntervalForRequest = timeout
    cfg.timeoutIntervalForResource = max(timeout, 35)
    return URLSession(configuration: cfg, delegate: NoRedirectRelayVaultDelegate(), delegateQueue: nil)
  }

  static func redactToken(_ text: String, token: String) -> String {
    var out = text
    let trimmed = token.trimmingCharacters(in: .whitespacesAndNewlines)
    if trimmed.count >= 6 {
      out = out.replacingOccurrences(of: trimmed, with: "[REDACTED]")
    }
    return out
  }

  static func sanitizeVaultSlug(alias: String, accountId: String) -> String {
    let ascii = alias.lowercased()
      .replacingOccurrences(of: "[^a-z0-9]+", with: "-", options: .regularExpression)
      .trimmingCharacters(in: CharacterSet(charactersIn: "-"))
    let shortAlias = String(ascii.prefix(32))
    let idClean = accountId.lowercased()
      .replacingOccurrences(of: "[^a-z0-9]", with: "", options: .regularExpression)
    let suffix = idClean.isEmpty ? "acct" : String(idClean.prefix(8))
    return shortAlias.isEmpty ? "muse-\(suffix)" : "\(shortAlias)-\(suffix)"
  }

  static func isSafeVaultFileName(_ name: String) -> Bool {
    guard !name.isEmpty, name.count <= 120 else { return false }
    if name.contains("..") || name.contains("/") || name.contains("\\") || name.contains("\0") {
      return false
    }
    return name.range(of: "^[a-zA-Z0-9._-]+\\.md$", options: .regularExpression) != nil
  }

  static func sanitizeVaultSubdir(_ raw: String) -> String {
    let segments = raw.trimmingCharacters(in: .whitespacesAndNewlines)
      .replacingOccurrences(of: "\\", with: "/")
      .split(separator: "/")
      .map { String($0).trimmingCharacters(in: .whitespacesAndNewlines) }
      .filter { seg in
        !seg.isEmpty && seg != "." && seg != ".." &&
        seg.range(of: "^[a-zA-Z0-9._\\-\\u{4e00}-\\u{9fff}]+$", options: .regularExpression) != nil
      }
    let joined = segments.prefix(3).joined(separator: "/")
    return joined.isEmpty ? "Muse-Relay-Vault" : joined
  }

  static func remainingQuotaPercent(_ acc: MuseAccountRecord) -> Int? {
    if let d = acc.quotaDetail {
      if d.planValue.contains("无限") { return 100 }
      if let p = d.planUsedPercent {
        return max(0, min(100, 100 - p))
      }
    }
    if let pct = acc.quotaPercent {
      return max(0, min(100, pct))
    }
    return nil
  }

  static func pickNextRelayAccount(
    chainIds: [String],
    sourceAccountId: String?,
    accounts: [MuseAccountRecord],
    thresholdRemainingPct: Int
  ) -> MuseAccountRecord? {
    let byId = Dictionary(uniqueKeysWithValues: accounts.map { ($0.id, $0) })
    let ordered = chainIds.compactMap { byId[$0] }
    guard !ordered.isEmpty else { return nil }
    let startIdx = sourceAccountId.flatMap { sid in ordered.firstIndex(where: { $0.id == sid }) } ?? -1
    let threshold = max(0, min(50, thresholdRemainingPct))

    for step in 1...ordered.count {
      let candidate = ordered[(startIdx + step) % ordered.count]
      if let sid = sourceAccountId, candidate.id == sid { continue }
      if candidate.authState == "logged_out" { continue }
      if let rem = remainingQuotaPercent(candidate), rem <= threshold { continue }
      return candidate
    }
    return nil
  }

  static func shouldTriggerAutoRelay(
    account: MuseAccountRecord,
    chainIds: [String],
    thresholdRemainingPct: Int,
    lastTriggeredAtMs: Int64?,
    now: Int64 = nowMs()
  ) -> Bool {
    guard chainIds.contains(account.id) else { return false }
    guard account.authState != "logged_out" else { return false }
    if let last = lastTriggeredAtMs, now - last < autoRelayCooldownMs { return false }
    guard let rem = remainingQuotaPercent(account) else { return false }
    return rem <= max(0, min(50, thresholdRemainingPct))
  }

  static func isoNow(_ tsMs: Int64 = nowMs()) -> String {
    let fmt = ISO8601DateFormatter()
    fmt.formatOptions = [.withInternetDateTime]
    return fmt.string(from: Date(timeIntervalSince1970: TimeInterval(tsMs) / 1000.0))
  }

  static func localDateString(_ date: Date = Date()) -> String {
    let fmt = DateFormatter()
    fmt.locale = Locale(identifier: "en_US_POSIX")
    fmt.dateFormat = "yyyy-MM-dd"
    return fmt.string(from: date)
  }

  static func buildAccountVaultDocuments(
    account: MuseAccountRecord,
    soulMd: String,
    skills: [SkillRecord],
    agents: [ExternalAgentRecord],
    quickPrompts: [QuickPromptRecord],
    recentConversationMd: String
  ) -> AccountVaultDocuments {
    let iso = isoNow()
    let slug = sanitizeVaultSlug(alias: account.alias, accountId: account.id)
    let trimmedSoul = soulMd.trimmingCharacters(in: .whitespacesAndNewlines)
    let soulBody = trimmedSoul.isEmpty
      ? "# Soul · \(account.alias)\n\n- 账号别名：\(account.alias)\n- 备注：\(account.note.isEmpty ? "无" : account.note)\n- 角色定位：通用 AI 协作助手（可在 Muse Switcher 共享接力库中自定义人设与长期记忆）\n"
      : (trimmedSoul + "\n")

    let enabledSkills = skills.filter { $0.enabled }
    var skillsLines = [
      "# Skills Snapshot · \(account.alias)",
      "> Updated: \(iso) · Enabled: \(enabledSkills.count)/\(skills.count)",
      "",
    ]
    if enabledSkills.isEmpty {
      skillsLines.append("_No enabled skills._")
    } else {
      for sk in enabledSkills.prefix(40) {
        skillsLines.append("## \(sk.name) (`\(sk.slug)`)")
        if !sk.description.isEmpty { skillsLines.append(sk.description) }
        let body = sk.content.trimmingCharacters(in: .whitespacesAndNewlines)
        if !body.isEmpty {
          skillsLines.append("")
          skillsLines.append(String(body.prefix(2000)))
        }
        skillsLines.append("")
      }
    }

    var agentsLines = [
      "# Agents & Prompts · \(account.alias)",
      "> Updated: \(iso)",
      "",
      "## External Agents",
    ]
    if agents.isEmpty {
      agentsLines.append("_No external agents configured._")
    } else {
      for ag in agents.prefix(30) {
        let desc = ag.kind == "openai_api" ? "API · \(ag.model)" : "CLI · \(ag.command)"
        agentsLines.append("- **\(ag.name)** (\(desc))")
      }
    }
    agentsLines.append("")
    agentsLines.append("## Quick Prompts")
    if quickPrompts.isEmpty {
      agentsLines.append("_No quick prompts configured._")
    } else {
      for qp in quickPrompts.prefix(30) {
        let oneLine = qp.content.replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression).trimmingCharacters(in: .whitespacesAndNewlines)
        agentsLines.append("- **\(qp.label)**: \(String(oneLine.prefix(240)))")
      }
    }

    let remPct = remainingQuotaPercent(account)
    let remPart = remPct.map { " · Remaining Quota: \($0)%" } ?? ""
    let convBody = recentConversationMd.trimmingCharacters(in: .whitespacesAndNewlines)
    let tasksLines = [
      "# Tasks & Conversation Snapshot · \(account.alias)",
      "> Account ID: \(account.id) · Updated: \(iso)\(remPart)",
      "",
      convBody.isEmpty ? "_暂无最近会话摘录（打开该账号页面后再次备份可自动抓取最新对话进度）。_" : String(convBody.prefix(8000)),
      "",
    ]

    return AccountVaultDocuments(
      slug: slug,
      soulMd: soulBody,
      skillsMd: skillsLines.joined(separator: "\n") + "\n",
      agentsMd: agentsLines.joined(separator: "\n") + "\n",
      tasksMd: tasksLines.joined(separator: "\n")
    )
  }

  static func buildPeerSharePrompt(
    sourceAlias: String,
    rule: RelayVaultPeerRule,
    soulMd: String?,
    skillsMd: String?,
    agentsMd: String?,
    tasksMd: String?
  ) -> String {
    var sections = [
      "【跨账号共享记忆同步 · 来源：\(sourceAlias)】",
      "请先吸收以下来自协作账号的最新共享档案，再结合当前会话继续执行任务：",
      "",
    ]
    if rule.includeSoul, let s = soulMd?.trimmingCharacters(in: .whitespacesAndNewlines), !s.isEmpty {
      sections.append("## 1. 共享人设与记忆 (soul.md)")
      sections.append(String(s.prefix(2800)))
      sections.append("")
    }
    if rule.includeSkills, let s = skillsMd?.trimmingCharacters(in: .whitespacesAndNewlines), !s.isEmpty {
      sections.append("## 2. 共享技能清单 (skills.md)")
      sections.append(String(s.prefix(2800)))
      sections.append("")
    }
    if rule.includeAgents, let s = agentsMd?.trimmingCharacters(in: .whitespacesAndNewlines), !s.isEmpty {
      sections.append("## 3. 共享 Agent 与指令 (agents.md)")
      sections.append(String(s.prefix(1800)))
      sections.append("")
    }
    if rule.includeTasks, let s = tasksMd?.trimmingCharacters(in: .whitespacesAndNewlines), !s.isEmpty {
      sections.append("## 4. 最新任务进度 (tasks.md)")
      sections.append(String(s.prefix(4000)))
      sections.append("")
    }
    sections.append("请简短确认你已接收到以上共享上下文，并准备接手或协同推进下一步工作。")
    return sections.joined(separator: "\n")
  }

  static func buildEmergencyHandoffMarkdown(
    taskId: String,
    sourceAccountId: String,
    sourceAccountAlias: String,
    targetAccountId: String?,
    reason: String,
    soulMd: String,
    skillsSummary: String,
    conversationContext: String,
    createdAtMs: Int64 = nowMs()
  ) -> String {
    let safeAlias = sourceAccountAlias.replacingOccurrences(of: "[\\r\\n]+", with: " ", options: .regularExpression)
    let safeReason = reason.replacingOccurrences(of: "[\\r\\n]+", with: " ", options: .regularExpression)
    let sSoul = soulMd.trimmingCharacters(in: .whitespacesAndNewlines)
    let sSkills = skillsSummary.trimmingCharacters(in: .whitespacesAndNewlines)
    let sConv = conversationContext.trimmingCharacters(in: .whitespacesAndNewlines)
    return [
      "---",
      "taskId: \(taskId)",
      "sourceAccountId: \(sourceAccountId)",
      "sourceAccountAlias: \(safeAlias)",
      "targetAccountId: \(targetAccountId ?? "")",
      "createdAtMs: \(createdAtMs)",
      "createdAt: \(isoNow(createdAtMs))",
      "reason: \(safeReason)",
      "---",
      "",
      "# 紧急任务接力包 · 来自「\(safeAlias)」",
      "",
      "> 触发原因：\(safeReason)",
      "",
      "## 账号人设与原则 (soul.md)",
      sSoul.isEmpty ? "_未配置自定义 soul.md_" : String(sSoul.prefix(2400)),
      "",
      "## 关联技能 (skills)",
      sSkills.isEmpty ? "_无附加技能_" : String(sSkills.prefix(2000)),
      "",
      "## 当前任务上下文与未完成进度",
      sConv.isEmpty ? "_未抓取到正文，请根据提示继续执行_" : String(sConv.prefix(6000)),
      "",
      "---",
      "请作为接棒账号立即无缝承接上述未完成任务，从断点处继续推进并直接输出下一步进展。",
      "",
    ].joined(separator: "\n")
  }

  static func parseEmergencyTaskMarkdown(fileName: String, raw: String, status: String = "pending") -> RelayVaultEmergencyTask {
    var meta: [String: String] = [:]
    var body = raw
    if raw.hasPrefix("---\n") || raw.hasPrefix("---\r\n") {
      let lines = raw.components(separatedBy: .newlines)
      if let endIdx = lines.dropFirst().firstIndex(where: { $0.trimmingCharacters(in: .whitespaces) == "---" }) {
        for line in lines[1..<endIdx] {
          if let colon = line.firstIndex(of: ":") {
            let k = String(line[..<colon]).trimmingCharacters(in: .whitespaces)
            let v = String(line[line.index(after: colon)...]).trimmingCharacters(in: .whitespaces)
            if !k.isEmpty { meta[k] = v }
          }
        }
        body = lines[(endIdx + 1)...].joined(separator: "\n")
      }
    }
    let stem = fileName.hasSuffix(".md") ? String(fileName.dropLast(3)) : fileName
    var heading = stem
    for line in body.components(separatedBy: .newlines) {
      let t = line.trimmingCharacters(in: .whitespaces)
      if t.hasPrefix("# ") {
        heading = String(t.dropFirst(2)).trimmingCharacters(in: .whitespaces)
        break
      }
    }
    let previewLines = body.components(separatedBy: .newlines)
      .map { $0.trimmingCharacters(in: .whitespaces) }
      .filter { !$0.isEmpty && !$0.hasPrefix("#") }
      .joined(separator: " ")
    let targetRaw = (meta["targetAccountId"] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    return RelayVaultEmergencyTask(
      id: (meta["taskId"]?.isEmpty == false ? meta["taskId"]! : stem),
      fileName: fileName,
      sourceAccountId: meta["sourceAccountId"] ?? "",
      sourceAccountAlias: (meta["sourceAccountAlias"]?.isEmpty == false ? meta["sourceAccountAlias"]! : "外部投递"),
      targetAccountId: targetRaw.isEmpty ? nil : targetRaw,
      title: heading,
      createdAtMs: Int64(meta["createdAtMs"] ?? "") ?? nowMs(),
      status: status,
      preview: String(previewLines.prefix(160))
    )
  }

  // MARK: - Local Folder Validation & IO

  static func resolveSafeLocalVaultRoot(_ rawPath: String) throws -> URL {
    let trimmed = rawPath.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else {
      throw AppError("请先选择一个本地共享目录（如 Google Drive / iCloud 同步文件夹）")
    }
    let expanded = (trimmed as NSString).expandingTildeInPath
    let url = URL(fileURLWithPath: expanded, isDirectory: true).standardizedFileURL
    let homePath = URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true).standardizedFileURL.resolvingSymlinksInPath().path
    let forbidden: Set<String> = [
      "/", "/System", "/Library", "/Applications", "/usr", "/bin", "/sbin",
      "/etc", "/var", "/private", "/private/etc", "/private/var", homePath,
    ]
    let resolved = FileManager.default.fileExists(atPath: url.path)
      ? url.resolvingSymlinksInPath()
      : url
    if forbidden.contains(resolved.path) || resolved.path.hasPrefix("/System/") || resolved.path.hasPrefix("/usr/") {
      throw AppError("不能选择系统目录或用户根目录作为共享库路径，请选择专用子目录")
    }
    try FileManager.default.createDirectory(at: resolved, withIntermediateDirectories: true)
    return resolved.resolvingSymlinksInPath()
  }

  private static func ensureLocalChild(_ root: URL, components: [String]) throws -> URL {
    var cur = root
    for comp in components {
      guard !comp.isEmpty, comp != ".", comp != "..", !comp.contains("/"), !comp.contains("\\"), !comp.contains("\0") else {
        throw AppError("检测到非法路径段：\(comp)")
      }
      cur = cur.appendingPathComponent(comp)
    }
    let parent = cur.deletingLastPathComponent()
    try FileManager.default.createDirectory(at: parent, withIntermediateDirectories: true)
    let canonicalRoot = root.resolvingSymlinksInPath().path
    let canonicalParent = parent.resolvingSymlinksInPath().path
    guard canonicalParent == canonicalRoot || canonicalParent.hasPrefix(canonicalRoot + "/") else {
      throw AppError("目标路径超出共享库目录边界")
    }
    return parent.resolvingSymlinksInPath().appendingPathComponent(cur.lastPathComponent)
  }

  private static func readLimitedFile(_ url: URL) throws -> String {
    let attrs = try FileManager.default.attributesOfItem(atPath: url.path)
    if let sz = attrs[.size] as? Int, sz > maxFileBytes {
      throw AppError("共享文件超过 512KB 安全上限：\(url.lastPathComponent)")
    }
    let data = try Data(contentsOf: url)
    guard data.count <= maxFileBytes else {
      throw AppError("共享文件超过 512KB 安全上限")
    }
    return String(decoding: data, as: UTF8.self)
  }

  // MARK: - WebDAV Helpers

  private static func isStrictLanHost(_ host: String) -> Bool {
    let h = host.trimmingCharacters(in: CharacterSet(charactersIn: "[]")).lowercased()
    if h == "localhost" || h.hasSuffix(".local") || h == "::1" { return true }
    let parts = h.split(separator: ".").compactMap { Int($0) }
    guard parts.count == 4, parts.allSatisfy({ $0 >= 0 && $0 <= 255 }),
          parts.map(String.init).joined(separator: ".") == h else {
      return false
    }
    let (a, b) = (parts[0], parts[1])
    return a == 127 || a == 10 || (a == 192 && b == 168) || (a == 172 && (16...31).contains(b)) || (a == 100 && (64...127).contains(b))
  }

  private static func resolveWebDavRoot(_ webdav: WebDavConfig, subdir: String) throws -> URL {
    let base = webdav.url.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !base.isEmpty, let parsed = URL(string: base), let host = parsed.host?.lowercased(), !host.isEmpty else {
      throw AppError("请先在「加密备份与云同步」中配置有效的 WebDAV 地址")
    }
    let scheme = parsed.scheme?.lowercased() ?? ""
    guard scheme == "https" || (scheme == "http" && isStrictLanHost(host)) else {
      throw AppError("公网 WebDAV 仅支持 HTTPS（局域网地址支持 HTTP）")
    }
    var url = parsed
    let safeSub = sanitizeVaultSubdir(subdir)
    for seg in safeSub.split(separator: "/") {
      url = url.appendingPathComponent(String(seg))
    }
    return url
  }

  private static func webDavEnsureDirs(base: URL, segments: [String], webdav: WebDavConfig, session: URLSession) async {
    var cur = base
    for seg in [""] + segments {
      if !seg.isEmpty { cur = cur.appendingPathComponent(seg) }
      var req = URLRequest(url: cur)
      req.httpMethod = "MKCOL"
      if let auth = webDavAuthHeader(webdav) { req.setValue(auth, forHTTPHeaderField: "Authorization") }
      _ = try? await session.data(for: req)
    }
  }

  private static func webDavPut(url: URL, text: String, webdav: WebDavConfig, session: URLSession) async throws {
    var req = URLRequest(url: url)
    req.httpMethod = "PUT"
    req.setValue("text/markdown; charset=utf-8", forHTTPHeaderField: "Content-Type")
    if let auth = webDavAuthHeader(webdav) { req.setValue(auth, forHTTPHeaderField: "Authorization") }
    req.httpBody = Data(text.utf8)
    let (_, resp) = try await session.data(for: req)
    let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
    guard (200...299).contains(code) else {
      throw AppError("WebDAV 写入失败（HTTP \(code)）")
    }
  }

  private static func webDavGet(url: URL, webdav: WebDavConfig, session: URLSession) async throws -> String? {
    var req = URLRequest(url: url)
    req.httpMethod = "GET"
    if let auth = webDavAuthHeader(webdav) { req.setValue(auth, forHTTPHeaderField: "Authorization") }
    let (data, resp) = try await session.data(for: req)
    let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
    if code == 404 { return nil }
    guard (200...299).contains(code) else {
      throw AppError("WebDAV 读取失败（HTTP \(code)）")
    }
    guard data.count <= maxFileBytes else {
      throw AppError("WebDAV 文件超过 512KB 安全上限")
    }
    return String(decoding: data, as: UTF8.self)
  }

  private static func webDavListPendingFiles(pendingDir: URL, webdav: WebDavConfig, session: URLSession) async throws -> [String] {
    var req = URLRequest(url: pendingDir)
    req.httpMethod = "PROPFIND"
    req.setValue("1", forHTTPHeaderField: "Depth")
    req.setValue("application/xml; charset=utf-8", forHTTPHeaderField: "Content-Type")
    if let auth = webDavAuthHeader(webdav) { req.setValue(auth, forHTTPHeaderField: "Authorization") }
    req.httpBody = Data(#"<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:displayname/></d:prop></d:propfind>"#.utf8)
    let (data, resp) = try await session.data(for: req)
    let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
    if code == 404 { return [] }
    guard (200...299).contains(code) || code == 207 else {
      throw AppError("WebDAV 列举目录失败（HTTP \(code)）")
    }
    let xml = String(decoding: data, as: UTF8.self)
    guard let rx = try? NSRegularExpression(pattern: "<[^>]*href[^>]*>([^<]+)</[^>]*href>", options: [.caseInsensitive]) else {
      return []
    }
    var files: [String] = []
    var seen: Set<String> = []
    let ns = xml as NSString
    for m in rx.matches(in: xml, range: NSRange(location: 0, length: ns.length)) {
      let href = ns.substring(with: m.range(at: 1)).trimmingCharacters(in: .whitespacesAndNewlines)
      let decoded = href.removingPercentEncoding ?? href
      let last = decoded.trimmingCharacters(in: CharacterSet(charactersIn: "/")).split(separator: "/").last.map(String.init) ?? ""
      if isSafeVaultFileName(last) && !seen.contains(last) {
        seen.insert(last)
        files.append(last)
      }
    }
    return files.sorted()
  }

  // MARK: - Google Drive Direct API (Strictly pinned to www.googleapis.com)

  private static func escapeDriveQuery(_ value: String) -> String {
    value.replacingOccurrences(of: "\\", with: "\\\\")
      .replacingOccurrences(of: "'", with: "\\'")
  }

  private static func requireDriveToken(_ cfg: RelayVaultConfig) throws -> String {
    let tok = cfg.googleDriveAccessToken.trimmingCharacters(in: .whitespacesAndNewlines)
    guard tok.count >= 12 else {
      throw AppError("请先填写有效的 Google Drive OAuth Access Token（或改用「本地同步目录」直接指向 Google Drive 桌面版文件夹）")
    }
    return tok
  }

  private static func driveQueryFirstId(query: String, token: String, session: URLSession) async throws -> String? {
    var comps = URLComponents(string: googleDriveApiBase)!
    comps.queryItems = [
      URLQueryItem(name: "q", value: query),
      URLQueryItem(name: "fields", value: "files(id,name)"),
      URLQueryItem(name: "pageSize", value: "1"),
      URLQueryItem(name: "spaces", value: "drive"),
    ]
    var req = URLRequest(url: comps.url!)
    req.httpMethod = "GET"
    req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    let (data, resp) = try await session.data(for: req)
    let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
    if code == 401 || code == 403 {
      throw AppError("Google Drive Token 无效或已过期（HTTP \(code)），请更新 Access Token")
    }
    guard (200...299).contains(code) else {
      throw AppError("Google Drive 查询失败（HTTP \(code)）")
    }
    let obj = (try? JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
    let files = (obj["files"] as? [[String: Any]]) ?? []
    return files.first?["id"] as? String
  }

  private static func driveEnsureFolder(name: String, parentId: String?, token: String, session: URLSession) async throws -> String {
    let safeName = escapeDriveQuery(name)
    var q = "name='\(safeName)' and mimeType='application/vnd.google-apps.folder' and trashed=false"
    if let p = parentId, !p.isEmpty {
      q += " and '\(escapeDriveQuery(p))' in parents"
    }
    if let existing = try await driveQueryFirstId(query: q, token: token, session: session) {
      return existing
    }
    var req = URLRequest(url: URL(string: googleDriveApiBase)!)
    req.httpMethod = "POST"
    req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    req.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
    var body: [String: Any] = [
      "name": name,
      "mimeType": "application/vnd.google-apps.folder",
    ]
    if let p = parentId, !p.isEmpty { body["parents"] = [p] }
    req.httpBody = try JSONSerialization.data(withJSONObject: body)
    let (data, resp) = try await session.data(for: req)
    let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
    guard (200...299).contains(code),
          let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
          let id = obj["id"] as? String, !id.isEmpty else {
      throw AppError("Google Drive 创建目录失败（HTTP \(code)）")
    }
    return id
  }

  private static func driveResolveRootId(cfg: RelayVaultConfig, token: String, session: URLSession) async throws -> String {
    let customId = cfg.googleDriveFolderId.trimmingCharacters(in: .whitespacesAndNewlines)
    if !customId.isEmpty {
      guard customId.range(of: "^[a-zA-Z0-9_-]{8,128}$", options: .regularExpression) != nil else {
        throw AppError("Google Drive Folder ID 格式无效")
      }
      return customId
    }
    let name = sanitizeVaultSubdir(cfg.googleDriveFolderName).replacingOccurrences(of: "/", with: "-")
    return try await driveEnsureFolder(name: name, parentId: nil, token: token, session: session)
  }

  private static func driveUpsertMarkdown(name: String, parentId: String, text: String, token: String, session: URLSession) async throws {
    let q = "name='\(escapeDriveQuery(name))' and '\(escapeDriveQuery(parentId))' in parents and trashed=false"
    if let existingId = try await driveQueryFirstId(query: q, token: token, session: session) {
      let url = URL(string: "\(googleDriveUploadBase)/\(existingId)?uploadType=media")!
      var req = URLRequest(url: url)
      req.httpMethod = "PATCH"
      req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
      req.setValue("text/markdown; charset=utf-8", forHTTPHeaderField: "Content-Type")
      req.httpBody = Data(text.utf8)
      let (_, resp) = try await session.data(for: req)
      let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
      guard (200...299).contains(code) else {
        throw AppError("Google Drive 更新文件失败（HTTP \(code)）")
      }
      return
    }

    let boundary = "muse-vault-\(UUID().uuidString.replacingOccurrences(of: "-", with: ""))"
    let metaJson = try JSONSerialization.data(withJSONObject: [
      "name": name,
      "parents": [parentId],
      "mimeType": "text/markdown",
    ])
    var payload = Data()
    payload.append(Data("--\(boundary)\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n".utf8))
    payload.append(metaJson)
    payload.append(Data("\r\n--\(boundary)\r\nContent-Type: text/markdown; charset=UTF-8\r\n\r\n".utf8))
    payload.append(Data(text.utf8))
    payload.append(Data("\r\n--\(boundary)--\r\n".utf8))

    var req = URLRequest(url: URL(string: "\(googleDriveUploadBase)?uploadType=multipart")!)
    req.httpMethod = "POST"
    req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    req.setValue("multipart/related; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
    req.httpBody = payload
    let (_, resp) = try await session.data(for: req)
    let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
    guard (200...299).contains(code) else {
      throw AppError("Google Drive 上传文件失败（HTTP \(code)）")
    }
  }

  private static func driveReadMarkdown(name: String, parentId: String, token: String, session: URLSession) async throws -> String? {
    let q = "name='\(escapeDriveQuery(name))' and '\(escapeDriveQuery(parentId))' in parents and trashed=false"
    guard let fileId = try await driveQueryFirstId(query: q, token: token, session: session) else { return nil }
    var req = URLRequest(url: URL(string: "\(googleDriveApiBase)/\(fileId)?alt=media")!)
    req.httpMethod = "GET"
    req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    let (data, resp) = try await session.data(for: req)
    let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
    guard (200...299).contains(code) else { return nil }
    guard data.count <= maxFileBytes else { throw AppError("Google Drive 文件超过 512KB 安全上限") }
    return String(decoding: data, as: UTF8.self)
  }

  private static func driveListMarkdownFiles(parentId: String, token: String, session: URLSession) async throws -> [(id: String, name: String)] {
    var comps = URLComponents(string: googleDriveApiBase)!
    comps.queryItems = [
      URLQueryItem(name: "q", value: "'\(escapeDriveQuery(parentId))' in parents and trashed=false and mimeType!='application/vnd.google-apps.folder'"),
      URLQueryItem(name: "fields", value: "files(id,name)"),
      URLQueryItem(name: "pageSize", value: "30"),
      URLQueryItem(name: "spaces", value: "drive"),
    ]
    var req = URLRequest(url: comps.url!)
    req.httpMethod = "GET"
    req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    let (data, resp) = try await session.data(for: req)
    let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
    guard (200...299).contains(code) else {
      throw AppError("Google Drive 列举任务失败（HTTP \(code)）")
    }
    let obj = (try? JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
    let files = (obj["files"] as? [[String: Any]]) ?? []
    return files.compactMap { item in
      guard let id = item["id"] as? String, let name = item["name"] as? String, isSafeVaultFileName(name) else { return nil }
      return (id: id, name: name)
    }.sorted { $0.name < $1.name }
  }

  // MARK: - Unified Storage Operations

  static func writeAccountDocuments(
    _ docs: AccountVaultDocuments,
    cfg: RelayVaultConfig,
    webdav: WebDavConfig
  ) async throws -> String {
    switch cfg.storageMode {
    case "webdav":
      let root = try resolveWebDavRoot(webdav, subdir: cfg.webdavSubdir)
      let session = makeSession()
      defer { session.finishTasksAndInvalidate() }
      await webDavEnsureDirs(base: root, segments: ["profiles", docs.slug], webdav: webdav, session: session)
      let dir = root.appendingPathComponent("profiles").appendingPathComponent(docs.slug)
      try await webDavPut(url: dir.appendingPathComponent("soul.md"), text: docs.soulMd, webdav: webdav, session: session)
      try await webDavPut(url: dir.appendingPathComponent("skills.md"), text: docs.skillsMd, webdav: webdav, session: session)
      try await webDavPut(url: dir.appendingPathComponent("agents.md"), text: docs.agentsMd, webdav: webdav, session: session)
      try await webDavPut(url: dir.appendingPathComponent("tasks.md"), text: docs.tasksMd, webdav: webdav, session: session)
      return "WebDAV/\(sanitizeVaultSubdir(cfg.webdavSubdir))/profiles/\(docs.slug)"

    case "google_drive":
      let token = try requireDriveToken(cfg)
      let session = makeSession()
      defer { session.finishTasksAndInvalidate() }
      do {
        let rootId = try await driveResolveRootId(cfg: cfg, token: token, session: session)
        let profilesId = try await driveEnsureFolder(name: "profiles", parentId: rootId, token: token, session: session)
        let slugId = try await driveEnsureFolder(name: docs.slug, parentId: profilesId, token: token, session: session)
        try await driveUpsertMarkdown(name: "soul.md", parentId: slugId, text: docs.soulMd, token: token, session: session)
        try await driveUpsertMarkdown(name: "skills.md", parentId: slugId, text: docs.skillsMd, token: token, session: session)
        try await driveUpsertMarkdown(name: "agents.md", parentId: slugId, text: docs.agentsMd, token: token, session: session)
        try await driveUpsertMarkdown(name: "tasks.md", parentId: slugId, text: docs.tasksMd, token: token, session: session)
        return "Google Drive/\(cfg.googleDriveFolderName)/profiles/\(docs.slug)"
      } catch {
        throw AppError(redactToken(error.localizedDescription, token: token))
      }

    default:
      let root = try resolveSafeLocalVaultRoot(cfg.localFolderPath)
      for (name, content) in [("soul.md", docs.soulMd), ("skills.md", docs.skillsMd), ("agents.md", docs.agentsMd), ("tasks.md", docs.tasksMd)] {
        let dest = try ensureLocalChild(root, components: ["profiles", docs.slug, name])
        try content.write(to: dest, atomically: true, encoding: .utf8)
      }
      return root.appendingPathComponent("profiles").appendingPathComponent(docs.slug).path
    }
  }

  static func readAccountDocuments(
    slug: String,
    cfg: RelayVaultConfig,
    webdav: WebDavConfig
  ) async throws -> (soul: String?, skills: String?, agents: String?, tasks: String?) {
    switch cfg.storageMode {
    case "webdav":
      let root = try resolveWebDavRoot(webdav, subdir: cfg.webdavSubdir)
      let session = makeSession()
      defer { session.finishTasksAndInvalidate() }
      let dir = root.appendingPathComponent("profiles").appendingPathComponent(slug)
      let soul = try await webDavGet(url: dir.appendingPathComponent("soul.md"), webdav: webdav, session: session)
      let skills = try await webDavGet(url: dir.appendingPathComponent("skills.md"), webdav: webdav, session: session)
      let agents = try await webDavGet(url: dir.appendingPathComponent("agents.md"), webdav: webdav, session: session)
      let tasks = try await webDavGet(url: dir.appendingPathComponent("tasks.md"), webdav: webdav, session: session)
      return (soul, skills, agents, tasks)

    case "google_drive":
      let token = try requireDriveToken(cfg)
      let session = makeSession()
      defer { session.finishTasksAndInvalidate() }
      do {
        let rootId = try await driveResolveRootId(cfg: cfg, token: token, session: session)
        let profilesId = try await driveEnsureFolder(name: "profiles", parentId: rootId, token: token, session: session)
        let slugId = try await driveEnsureFolder(name: slug, parentId: profilesId, token: token, session: session)
        let soul = try await driveReadMarkdown(name: "soul.md", parentId: slugId, token: token, session: session)
        let skills = try await driveReadMarkdown(name: "skills.md", parentId: slugId, token: token, session: session)
        let agents = try await driveReadMarkdown(name: "agents.md", parentId: slugId, token: token, session: session)
        let tasks = try await driveReadMarkdown(name: "tasks.md", parentId: slugId, token: token, session: session)
        return (soul, skills, agents, tasks)
      } catch {
        throw AppError(redactToken(error.localizedDescription, token: token))
      }

    default:
      let root = try resolveSafeLocalVaultRoot(cfg.localFolderPath)
      func load(_ name: String) throws -> String? {
        let p = try ensureLocalChild(root, components: ["profiles", slug, name])
        guard FileManager.default.fileExists(atPath: p.path) else { return nil }
        return try readLimitedFile(p)
      }
      return (try load("soul.md"), try load("skills.md"), try load("agents.md"), try load("tasks.md"))
    }
  }

  static func writeEmergencyTask(
    fileName: String,
    markdown: String,
    cfg: RelayVaultConfig,
    webdav: WebDavConfig
  ) async throws {
    guard isSafeVaultFileName(fileName) else {
      throw AppError("非法的接力任务文件名")
    }
    switch cfg.storageMode {
    case "webdav":
      let root = try resolveWebDavRoot(webdav, subdir: cfg.webdavSubdir)
      let session = makeSession()
      defer { session.finishTasksAndInvalidate() }
      await webDavEnsureDirs(base: root, segments: ["emergency-handoff", "pending"], webdav: webdav, session: session)
      let dest = root.appendingPathComponent("emergency-handoff").appendingPathComponent("pending").appendingPathComponent(fileName)
      try await webDavPut(url: dest, text: markdown, webdav: webdav, session: session)

    case "google_drive":
      let token = try requireDriveToken(cfg)
      let session = makeSession()
      defer { session.finishTasksAndInvalidate() }
      do {
        let rootId = try await driveResolveRootId(cfg: cfg, token: token, session: session)
        let handoffId = try await driveEnsureFolder(name: "emergency-handoff", parentId: rootId, token: token, session: session)
        let pendingId = try await driveEnsureFolder(name: "pending", parentId: handoffId, token: token, session: session)
        try await driveUpsertMarkdown(name: fileName, parentId: pendingId, text: markdown, token: token, session: session)
      } catch {
        throw AppError(redactToken(error.localizedDescription, token: token))
      }

    default:
      let root = try resolveSafeLocalVaultRoot(cfg.localFolderPath)
      let dest = try ensureLocalChild(root, components: ["emergency-handoff", "pending", fileName])
      try markdown.write(to: dest, atomically: true, encoding: .utf8)
    }
  }

  static func listPendingEmergencyTasks(
    cfg: RelayVaultConfig,
    webdav: WebDavConfig
  ) async throws -> [EmergencyTaskWithContent] {
    switch cfg.storageMode {
    case "webdav":
      let root = try resolveWebDavRoot(webdav, subdir: cfg.webdavSubdir)
      let session = makeSession()
      defer { session.finishTasksAndInvalidate() }
      let pendingDir = root.appendingPathComponent("emergency-handoff").appendingPathComponent("pending")
      let names = try await webDavListPendingFiles(pendingDir: pendingDir, webdav: webdav, session: session)
      var out: [EmergencyTaskWithContent] = []
      for name in names.prefix(20) {
        if let raw = try await webDavGet(url: pendingDir.appendingPathComponent(name), webdav: webdav, session: session) {
          out.append(EmergencyTaskWithContent(meta: parseEmergencyTaskMarkdown(fileName: name, raw: raw, status: "pending"), rawMarkdown: raw))
        }
      }
      return out

    case "google_drive":
      let token = try requireDriveToken(cfg)
      let session = makeSession()
      defer { session.finishTasksAndInvalidate() }
      do {
        let rootId = try await driveResolveRootId(cfg: cfg, token: token, session: session)
        let handoffId = try await driveEnsureFolder(name: "emergency-handoff", parentId: rootId, token: token, session: session)
        let pendingId = try await driveEnsureFolder(name: "pending", parentId: handoffId, token: token, session: session)
        let items = try await driveListMarkdownFiles(parentId: pendingId, token: token, session: session)
        var out: [EmergencyTaskWithContent] = []
        for item in items.prefix(20) {
          var req = URLRequest(url: URL(string: "\(googleDriveApiBase)/\(item.id)?alt=media")!)
          req.httpMethod = "GET"
          req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
          let (data, resp) = try await session.data(for: req)
          let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
          if (200...299).contains(code), data.count <= maxFileBytes {
            let raw = String(decoding: data, as: UTF8.self)
            out.append(EmergencyTaskWithContent(meta: parseEmergencyTaskMarkdown(fileName: item.name, raw: raw, status: "pending"), rawMarkdown: raw))
          }
        }
        return out
      } catch {
        throw AppError(redactToken(error.localizedDescription, token: token))
      }

    default:
      let root = try resolveSafeLocalVaultRoot(cfg.localFolderPath)
      let pendingDir = try ensureLocalChild(root, components: ["emergency-handoff", "pending", ".keep"]).deletingLastPathComponent()
      let names = ((try? FileManager.default.contentsOfDirectory(atPath: pendingDir.path)) ?? [])
        .filter { isSafeVaultFileName($0) }
        .sorted()
      var out: [EmergencyTaskWithContent] = []
      for name in names.prefix(20) {
        let fileUrl = pendingDir.appendingPathComponent(name)
        if let raw = try? readLimitedFile(fileUrl) {
          out.append(EmergencyTaskWithContent(meta: parseEmergencyTaskMarkdown(fileName: name, raw: raw, status: "pending"), rawMarkdown: raw))
        }
      }
      return out
    }
  }

  static func archiveEmergencyTask(
    fileName: String,
    markdown: String,
    cfg: RelayVaultConfig,
    webdav: WebDavConfig
  ) async throws {
    guard isSafeVaultFileName(fileName) else { return }
    switch cfg.storageMode {
    case "webdav":
      let root = try resolveWebDavRoot(webdav, subdir: cfg.webdavSubdir)
      let session = makeSession()
      defer { session.finishTasksAndInvalidate() }
      await webDavEnsureDirs(base: root, segments: ["emergency-handoff", "done"], webdav: webdav, session: session)
      let doneUrl = root.appendingPathComponent("emergency-handoff").appendingPathComponent("done").appendingPathComponent(fileName)
      let pendUrl = root.appendingPathComponent("emergency-handoff").appendingPathComponent("pending").appendingPathComponent(fileName)
      try await webDavPut(url: doneUrl, text: markdown, webdav: webdav, session: session)
      var del = URLRequest(url: pendUrl)
      del.httpMethod = "DELETE"
      if let auth = webDavAuthHeader(webdav) { del.setValue(auth, forHTTPHeaderField: "Authorization") }
      _ = try? await session.data(for: del)

    case "google_drive":
      let token = try requireDriveToken(cfg)
      let session = makeSession()
      defer { session.finishTasksAndInvalidate() }
      do {
        let rootId = try await driveResolveRootId(cfg: cfg, token: token, session: session)
        let handoffId = try await driveEnsureFolder(name: "emergency-handoff", parentId: rootId, token: token, session: session)
        let pendingId = try await driveEnsureFolder(name: "pending", parentId: handoffId, token: token, session: session)
        let doneId = try await driveEnsureFolder(name: "done", parentId: handoffId, token: token, session: session)
        let q = "name='\(escapeDriveQuery(fileName))' and '\(escapeDriveQuery(pendingId))' in parents and trashed=false"
        if let fileId = try await driveQueryFirstId(query: q, token: token, session: session) {
          var comps = URLComponents(string: "\(googleDriveApiBase)/\(fileId)")!
          comps.queryItems = [
            URLQueryItem(name: "addParents", value: doneId),
            URLQueryItem(name: "removeParents", value: pendingId),
          ]
          var req = URLRequest(url: comps.url!)
          req.httpMethod = "PATCH"
          req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
          _ = try? await session.data(for: req)
        }
      } catch {
        throw AppError(redactToken(error.localizedDescription, token: token))
      }

    default:
      let root = try resolveSafeLocalVaultRoot(cfg.localFolderPath)
      let src = try ensureLocalChild(root, components: ["emergency-handoff", "pending", fileName])
      let dst = try ensureLocalChild(root, components: ["emergency-handoff", "done", fileName])
      if FileManager.default.fileExists(atPath: dst.path) {
        try? FileManager.default.removeItem(at: dst)
      }
      if FileManager.default.fileExists(atPath: src.path) {
        try FileManager.default.moveItem(at: src, to: dst)
      } else {
        try markdown.write(to: dst, atomically: true, encoding: .utf8)
      }
    }
  }
}
