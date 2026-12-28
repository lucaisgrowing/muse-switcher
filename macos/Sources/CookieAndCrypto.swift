import CommonCrypto
import CryptoKit
import Foundation

struct AppError: LocalizedError {
  let message: String
  init(_ message: String) { self.message = message }
  var errorDescription: String? { message }
}

// MARK: - Muse Cookie Parsing, Export & Expiry

let MUSE_ALLOWED_COOKIE_DOMAINS: [String] = [
  "muse.ai", "meta.com", "meta.ai", "metaaiusercontent.com", "ecto1usercontent.com",
  "meta-agents-apps.workers.dev", "facebook.com", "fbsbx.com", "fbcdn.net", "fb.com",
  "instagram.com", "cdninstagram.com", "appleid.apple.com", "idmsa.apple.com",
]

func hostMatchesDomain(_ host: String, _ domain: String) -> Bool {
  let h = host.trimmingCharacters(in: .whitespacesAndNewlines).drop(while: { $0 == "." }).lowercased()
  let d = domain.trimmingCharacters(in: .whitespacesAndNewlines).drop(while: { $0 == "." }).lowercased()
  guard !h.isEmpty, !d.isEmpty else { return false }
  return h == d || h.hasSuffix(".\(d)")
}

func isMuseAllowedCookieDomain(_ domain: String) -> Bool {
  MUSE_ALLOWED_COOKIE_DOMAINS.contains { hostMatchesDomain(domain, $0) }
}

func parseCookieInput(_ rawText: String, defaultDomain: String = ".muse.ai") throws -> [CookieSpec] {
  let trimmed = rawText.trimmingCharacters(in: .whitespacesAndNewlines)
  guard !trimmed.isEmpty else { throw AppError("Cookie 内容为空") }
  let nowSec = Date().timeIntervalSince1970
  var rawSpecs: [CookieSpec] = []

  if trimmed.hasPrefix("[") || trimmed.hasPrefix("{") {
    guard let data = trimmed.data(using: .utf8),
          let obj = try? JSONSerialization.jsonObject(with: data) else {
      throw AppError("Cookie JSON 语法无效，请检查粘贴内容")
    }
    let arr: [[String: Any]]
    if let direct = obj as? [[String: Any]] {
      arr = direct
    } else if let dict = obj as? [String: Any], let inner = dict["cookies"] as? [[String: Any]] {
      arr = inner
    } else {
      throw AppError("JSON 必须是 Cookie 数组或包含 cookies 数组的对象")
    }
    for item in arr {
      guard let name = (item["name"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines), !name.isEmpty else { continue }
      let value = (item["value"] as? String) ?? "\(item["value"] ?? "")"
      var domain = ((item["domain"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
      if domain.isEmpty, let urlStr = item["url"] as? String, let u = URL(string: urlStr) {
        domain = u.host ?? ""
      }
      if domain.isEmpty { domain = defaultDomain }
      let rawPath = (item["path"] as? String) ?? "/"
      let path = name.hasPrefix("__Host-") ? "/" : (rawPath.hasPrefix("/") ? rawPath : "/")
      var exp: Double? = nil
      for k in ["expirationDate", "expires", "expiry"] {
        if let n = item[k] as? Double, n > 0 { exp = n > 1e11 ? n / 1000.0 : n; break }
        if let n = item[k] as? Int, n > 0 { exp = n > 100_000_000_000 ? Double(n) / 1000.0 : Double(n); break }
      }
      let hostOnly = (item["hostOnly"] as? Bool) ?? name.hasPrefix("__Host-")
      let cleanDomain = hostOnly ? String(domain.drop(while: { $0 == "." })) : domain
      rawSpecs.append(CookieSpec(
        name: name,
        value: value,
        domain: cleanDomain,
        path: path,
        secure: (item["secure"] as? Bool ?? false) || name.hasPrefix("__Host-") || name.hasPrefix("__Secure-"),
        httpOnly: item["httpOnly"] as? Bool ?? false,
        sameSite: ((item["sameSite"] as? String) ?? "unspecified").lowercased(),
        expirationDate: exp,
        hostOnly: hostOnly,
        session: (item["session"] as? Bool ?? false) || exp == nil
      ))
    }
  } else if trimmed.contains("\t") && trimmed.split(whereSeparator: \.isNewline).contains(where: {
    let s = String($0).replacingOccurrences(of: "#HttpOnly_", with: "", options: [.caseInsensitive, .anchored])
    return !s.hasPrefix("#") && s.components(separatedBy: "\t").count >= 7
  }) {
    for rawLine in trimmed.split(whereSeparator: \.isNewline) {
      let line = String(rawLine).trimmingCharacters(in: .whitespaces)
      if line.isEmpty { continue }
      let isHttpOnly = line.lowercased().hasPrefix("#httponly_")
      if line.hasPrefix("#") && !isHttpOnly { continue }
      let body = isHttpOnly ? String(line.dropFirst(10)) : line
      let parts = body.components(separatedBy: "\t")
      if parts.count < 7 { continue }
      let name = parts[5].trimmingCharacters(in: .whitespaces)
      if name.isEmpty { continue }
      let value = parts[6...].joined(separator: "\t")
      let includeSub = parts[1].trimmingCharacters(in: .whitespaces).uppercased() == "TRUE"
      let rawDom = parts[0].trimmingCharacters(in: .whitespaces)
      let hostOnly = name.hasPrefix("__Host-") || (!includeSub && !rawDom.hasPrefix("."))
      let domain = hostOnly ? String(rawDom.drop(while: { $0 == "." })) : rawDom
      let expVal = Double(parts[4].trimmingCharacters(in: .whitespaces))
      let exp: Double? = (expVal != nil && expVal! > 0) ? (expVal! > 1e11 ? expVal! / 1000.0 : expVal!) : nil
      rawSpecs.append(CookieSpec(
        name: name,
        value: value,
        domain: domain,
        path: name.hasPrefix("__Host-") ? "/" : (parts[2].trimmingCharacters(in: .whitespaces).isEmpty ? "/" : parts[2].trimmingCharacters(in: .whitespaces)),
        secure: parts[3].trimmingCharacters(in: .whitespaces).uppercased() == "TRUE" || name.hasPrefix("__Host-") || name.hasPrefix("__Secure-"),
        httpOnly: isHttpOnly,
        sameSite: "lax",
        expirationDate: exp,
        hostOnly: hostOnly,
        session: exp == nil
      ))
    }
  } else {
    var cleaned = trimmed
    if cleaned.lowercased().hasPrefix("cookie:") {
      cleaned = String(cleaned.dropFirst(7))
    }
    cleaned = cleaned.replacingOccurrences(of: "\r\n", with: "; ").replacingOccurrences(of: "\n", with: "; ")
    for seg in cleaned.split(separator: ";") {
      let s = seg.trimmingCharacters(in: .whitespaces)
      guard let eq = s.firstIndex(of: "=") else { continue }
      let name = String(s[..<eq]).trimmingCharacters(in: .whitespaces)
      let value = String(s[s.index(after: eq)...]).trimmingCharacters(in: .whitespaces)
      guard !name.isEmpty else { continue }
      let isHost = name.hasPrefix("__Host-")
      rawSpecs.append(CookieSpec(
        name: name,
        value: value,
        domain: isHost ? String(defaultDomain.drop(while: { $0 == "." })) : defaultDomain,
        path: "/",
        secure: true,
        httpOnly: false,
        sameSite: "lax",
        expirationDate: nil,
        hostOnly: isHost,
        session: true
      ))
    }
  }

  var skippedOutOfScope = 0
  var skippedExpired = 0
  var dedup: [String: CookieSpec] = [:]
  var order: [String] = []
  for spec in rawSpecs {
    if !isMuseAllowedCookieDomain(spec.domain) { skippedOutOfScope += 1; continue }
    if let exp = spec.expirationDate, exp <= nowSec { skippedExpired += 1; continue }
    let key = "\(spec.domain.lowercased())|\(spec.path)|\(spec.name)"
    if dedup[key] == nil { order.append(key) }
    dedup[key] = spec
  }
  let cookies = order.compactMap { dedup[$0] }
  if cookies.isEmpty {
    if skippedOutOfScope > 0 {
      throw AppError("未找到属于 muse.ai / meta.com 域名的有效 Cookie（已过滤 \(skippedOutOfScope) 个其他站点 Cookie）")
    }
    if skippedExpired > 0 {
      throw AppError("解析到的 \(skippedExpired) 个 Cookie 均已过期，请重新导出")
    }
    throw AppError("未能解析出有效 Cookie，支持 JSON、Netscape cookies.txt 或 Cookie 请求头")
  }
  return cookies
}

func makeHTTPCookie(from spec: CookieSpec) -> HTTPCookie? {
  var props: [HTTPCookiePropertyKey: Any] = [
    .name: spec.name,
    .value: spec.value,
    .path: spec.path.isEmpty ? "/" : spec.path,
  ]
  if spec.hostOnly == true || spec.name.hasPrefix("__Host-") {
    let host = String(spec.domain.drop(while: { $0 == "." })).trimmingCharacters(in: .whitespacesAndNewlines)
    let rawPath = spec.path.isEmpty ? "/" : spec.path
    var comps = URLComponents()
    comps.scheme = spec.secure ? "https" : "http"
    comps.host = host
    comps.path = rawPath.hasPrefix("/") ? rawPath : "/\(rawPath)"
    guard let origin = comps.url else { return nil }
    props[.originURL] = origin
  } else {
    props[.domain] = spec.domain
  }
  if spec.secure { props[.secure] = "TRUE" }
  if spec.httpOnly { props[HTTPCookiePropertyKey("HttpOnly")] = "TRUE" }
  if spec.session != true, let exp = spec.expirationDate {
    props[.expires] = Date(timeIntervalSince1970: exp)
  }
  if let ss = spec.sameSite?.lowercased() {
    if ss == "lax" { props[.sameSitePolicy] = HTTPCookieStringPolicy.sameSiteLax }
    else if ss == "strict" { props[.sameSitePolicy] = HTTPCookieStringPolicy.sameSiteStrict }
  }
  return HTTPCookie(properties: props)
}

func cookieSpec(from cookie: HTTPCookie) -> CookieSpec {
  CookieSpec(
    name: cookie.name,
    value: cookie.value,
    domain: cookie.domain,
    path: cookie.path,
    secure: cookie.isSecure,
    httpOnly: cookie.isHTTPOnly,
    sameSite: cookie.sameSitePolicy == .sameSiteStrict ? "strict" : (cookie.sameSitePolicy == .sameSiteLax ? "lax" : "unspecified"),
    expirationDate: cookie.expiresDate?.timeIntervalSince1970,
    hostOnly: !cookie.domain.hasPrefix("."),
    session: cookie.isSessionOnly
  )
}

func formatCookiesAsNetscape(_ cookies: [CookieSpec]) -> String {
  var lines = ["# Netscape HTTP Cookie File", "# Exported by Muse Switcher"]
  for c in cookies {
    let prefix = c.httpOnly ? "#HttpOnly_" : ""
    let includeSub = (c.hostOnly != true && c.domain.hasPrefix(".")) ? "TRUE" : "FALSE"
    let secure = c.secure ? "TRUE" : "FALSE"
    let exp = c.expirationDate != nil ? String(Int64(c.expirationDate!)) : "0"
    lines.append("\(prefix)\(c.domain)\t\(includeSub)\t\(c.path)\t\(secure)\t\(exp)\t\(c.name)\t\(c.value)")
  }
  return lines.joined(separator: "\n")
}

func formatCookiesAsHeader(_ cookies: [CookieSpec], targetHost: String = "muse.ai") -> String {
  let matched = cookies.filter { hostMatchesDomain(targetHost, $0.domain) }
  let list = matched.isEmpty ? cookies : matched
  return list.map { "\($0.name)=\($0.value)" }.joined(separator: "; ")
}

private func isNoiseCookieName(_ name: String) -> Bool {
  let lower = name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
  if lower.isEmpty { return true }
  let exact: Set<String> = [
    "_ga", "_gid", "_gat", "_fbp", "_fbc", "_ttclid", "_uetsid", "_uetvid", "_clck", "_clsk",
    "__cf_bm", "cf_clearance", "__cfduid", "_cfuvid", "__cflb", "ak_bmsc", "bm_sz", "bm_sv",
    "_abck", "aws-waf-token", "hubspotutk", "_rdt_uuid", "_pin_unauth", "muc_ads",
    "locale", "lang", "theme", "color_scheme", "tz", "timezone", "dpr", "wd", "viewport",
    "datr", "sb", "fr", "oai-did", "device_id", "did", "client_id", "guest_id", "anon_id",
  ]
  if exact.contains(lower) { return true }
  let prefixes = [
    "_ga_", "_gid_", "_gat_", "_gcl_", "_hj", "_pk_", "_ym_", "_dd_s",
    "ajs_", "amplitude_", "mp_", "ph_", "intercom-", "__hs", "__cf", "cf_",
    "incap_ses_", "visid_incap_",
  ]
  if prefixes.contains(where: { lower.hasPrefix($0) }) { return true }
  let substrings = ["csrf", "xsrf", "analytics", "telemetry", "sentry", "datadog", "intercom"]
  return substrings.contains(where: { lower.contains($0) })
}

private func isAuthCookieName(_ name: String) -> Bool {
  let lower = name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
  let authKw = ["session", "sess", "token", "auth", "jwt", "refresh", "oauth", "oidc", "sso", "login", "credential", "bearer"]
  if authKw.contains(where: { lower.contains($0) }) { return true }
  return ["sid", "c_user", "xs"].contains(lower) ||
    lower.hasSuffix(".sid") || lower.hasSuffix("_sid") || lower.hasSuffix("-sid") ||
    lower.hasPrefix("__secure-") || lower.hasPrefix("__host-")
}

func summarizeCookieExpiry(_ cookies: [CookieSpec], nowMs: Int64 = nowMs()) -> CookieExpirySummary {
  var valid: [(httpOnly: Bool, auth: Bool, expMs: Int64?)] = []
  for c in cookies {
    if isNoiseCookieName(c.name) { continue }
    let expMs: Int64? = (c.session == true || c.expirationDate == nil) ? nil : Int64(c.expirationDate! * 1000.0)
    if let e = expMs, e <= nowMs { continue }
    valid.append((c.httpOnly, isAuthCookieName(c.name), expMs))
  }
  guard !valid.isEmpty else { return CookieExpirySummary(expiresAtMs: nil, sessionOnly: false) }

  func pickTimed(_ pred: (Bool, Bool) -> Bool) -> CookieExpirySummary? {
    var maxExp: Int64? = nil
    for v in valid where pred(v.httpOnly, v.auth) {
      if let e = v.expMs { maxExp = maxExp == nil ? e : max(maxExp!, e) }
    }
    if let e = maxExp { return CookieExpirySummary(expiresAtMs: e, sessionOnly: false) }
    return nil
  }

  if let res = pickTimed({ $0 && $1 }) ?? pickTimed({ _, a in a }) ?? pickTimed({ h, _ in h }) ?? pickTimed({ _, _ in true }) {
    return res
  }
  return CookieExpirySummary(expiresAtMs: nil, sessionOnly: true)
}

func extractEmailHintFromCookies(_ cookies: [CookieSpec]) -> String? {
  let regex = try? NSRegularExpression(pattern: "[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}")
  let badPrefix = try? NSRegularExpression(pattern: "^(support|privacy|help|legal|press|noreply|no-reply|info|security|contact|abuse|feedback|sales|terms|hello|team|admin)@", options: [.caseInsensitive])
  let emailKeys: Set<String> = [
    "email", "user_email", "userEmail", "contact_email", "contactEmail",
    "primary_email", "primaryEmail", "email_address", "emailAddress",
    "billing_email", "billingEmail", "customer_email", "customerEmail",
    "login_email", "loginEmail", "account_email", "accountEmail",
    "verified_email", "verifiedEmail", "display_label", "displayLabel",
    "contact_point", "contactPoint", "sub", "preferred_username", "upn",
  ]
  var candidates: [String] = []
  func scan(_ s: String) {
    guard s.contains("@"), let regex else { return }
    let ns = s as NSString
    for m in regex.matches(in: s, range: NSRange(location: 0, length: ns.length)) {
      let email = ns.substring(with: m.range).lowercased()
      if email.hasSuffix("@example.com") || email.hasSuffix("@sentry.io") { continue }
      if let badPrefix, badPrefix.firstMatch(in: email, range: NSRange(location: 0, length: (email as NSString).length)) != nil { continue }
      if !candidates.contains(email) { candidates.append(email) }
    }
  }
  func scanJson(_ obj: Any, depth: Int) {
    guard depth <= 6 else { return }
    if let dict = obj as? [String: Any] {
      for (k, v) in dict {
        if emailKeys.contains(k), let s = v as? String { scan(s) }
        else if v is [String: Any] || v is [Any] { scanJson(v, depth: depth + 1) }
      }
    } else if let arr = obj as? [Any] {
      for item in arr.prefix(20) { scanJson(item, depth: depth + 1) }
    }
  }
  for c in cookies {
    let dec = c.value.removingPercentEncoding ?? c.value
    scan(c.value)
    if dec != c.value { scan(dec) }
    let trimmed = dec.trimmingCharacters(in: .whitespacesAndNewlines)
    let dotParts = trimmed.split(separator: ".")
    let segs: [String] = dotParts.count >= 3 ? [String(dotParts[1]), String(dotParts[2])] : (!trimmed.contains(".") ? [trimmed] : [])
    for seg in segs where seg.count >= 12 && seg.count <= 8192 {
      var b64 = seg.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
      let rem = b64.count % 4
      if rem > 0 { b64 += String(repeating: "=", count: 4 - rem) }
      if let data = Data(base64Encoded: b64) {
        if let json = try? JSONSerialization.jsonObject(with: data) {
          scanJson(json, depth: 0)
        } else if let txt = String(data: data, encoding: .utf8), txt.contains("@") {
          scan(txt)
        }
      }
    }
  }
  return candidates.first(where: { !$0.hasSuffix("@muse.ai") && !$0.hasSuffix("@meta.com") && !$0.hasSuffix("@facebook.com") }) ?? candidates.first
}

// MARK: - SKILL.md Parser / Serializer & Local Scanner

func parseSkillMarkdown(_ raw: String, fallbackName: String = "未命名技能", sourcePath: String? = nil) throws -> SkillRecord {
  let text = raw.replacingOccurrences(of: "\u{FEFF}", with: "").trimmingCharacters(in: .whitespacesAndNewlines)
  guard !text.isEmpty else { throw AppError("SKILL.md 内容为空") }
  var fm: [String: String] = [:]
  var body = text

  if text.hasPrefix("---") {
    let lines = text.components(separatedBy: .newlines)
    if let endIdx = lines.dropFirst().firstIndex(where: { $0.trimmingCharacters(in: .whitespaces) == "---" }) {
      for line in lines[1..<endIdx] {
        if let colon = line.firstIndex(of: ":") {
          let k = String(line[..<colon]).trimmingCharacters(in: .whitespaces).lowercased()
          var v = String(line[line.index(after: colon)...]).trimmingCharacters(in: .whitespaces)
          if (v.hasPrefix("\"") && v.hasSuffix("\"")) || (v.hasPrefix("'") && v.hasSuffix("'")) {
            v = String(v.dropFirst().dropLast())
          }
          fm[k] = v
        }
      }
      body = lines[(endIdx + 1)...].joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
    }
  }

  var name = (fm["name"] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
  if name.isEmpty {
    for line in body.components(separatedBy: .newlines) {
      let t = line.trimmingCharacters(in: .whitespaces)
      if t.hasPrefix("# ") { name = String(t.dropFirst(2)).trimmingCharacters(in: .whitespaces); break }
    }
  }
  if name.isEmpty { name = fallbackName }
  name = String(name.prefix(48))
  guard !body.isEmpty else { throw AppError("技能「\(name)」缺少指令正文") }

  let rawScope = (fm["scope"] ?? "global").lowercased()
  let scope = (rawScope == "muse_chat" || rawScope == "group_chat") ? rawScope : "global"
  return SkillRecord(
    id: UUID().uuidString.lowercased(),
    name: name,
    slug: slugifySkillName(fm["slug"] ?? name),
    description: String((fm["description"] ?? "").prefix(160)),
    category: String((fm["category"] ?? "自定义").prefix(24)),
    content: String(body.prefix(6000)),
    enabled: fm["enabled"] != "false",
    scope: scope,
    sourcePath: sourcePath,
    pluginId: nil,
    updatedAtMs: nowMs()
  )
}

func serializeSkillMarkdown(_ sk: SkillRecord) -> String {
  func esc(_ s: String) -> String {
    s.replacingOccurrences(of: "\n", with: " ").replacingOccurrences(of: "\"", with: "\\\"")
  }
  return [
    "---",
    "name: \"\(esc(sk.name))\"",
    "slug: \"\(esc(sk.slug))\"",
    "description: \"\(esc(sk.description))\"",
    "category: \"\(esc(sk.category))\"",
    "scope: \"\(sk.scope)\"",
    "enabled: \(sk.enabled ? "true" : "false")",
    "---",
    "",
    sk.content.trimmingCharacters(in: .whitespacesAndNewlines),
    "",
  ].joined(separator: "\n")
}

func scanLocalSkillsDirectory(_ dirURL: URL) -> [SkillRecord] {
  var results: [SkillRecord] = []
  func walk(_ cur: URL, depth: Int) {
    guard depth <= 3, results.count < 60 else { return }
    guard let items = try? FileManager.default.contentsOfDirectory(
      at: cur, includingPropertiesForKeys: [.isDirectoryKey], options: [.skipsHiddenFiles]
    ) else { return }
    for item in items {
      let name = item.lastPathComponent
      if name == "node_modules" { continue }
      let isDir = (try? item.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) ?? false
      if isDir {
        let skillMd = item.appendingPathComponent("SKILL.md")
        if FileManager.default.fileExists(atPath: skillMd.path),
           let raw = try? String(contentsOf: skillMd, encoding: .utf8),
           let rec = try? parseSkillMarkdown(raw, fallbackName: name, sourcePath: skillMd.path) {
          results.append(rec)
        } else {
          walk(item, depth: depth + 1)
        }
      } else if name.lowercased().hasSuffix(".md"),
                let raw = try? String(contentsOf: item, encoding: .utf8) {
        let fallback = name.lowercased() == "skill.md" ? cur.lastPathComponent : item.deletingPathExtension().lastPathComponent
        if let rec = try? parseSkillMarkdown(raw, fallbackName: fallback, sourcePath: item.path) {
          results.append(rec)
        }
      }
    }
  }
  walk(dirURL, depth: 0)
  return results
}

func validateCustomPluginManifest(_ rawJson: String) throws -> PluginRecord {
  guard let data = rawJson.trimmingCharacters(in: .whitespacesAndNewlines).data(using: .utf8),
        let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
    throw AppError("插件 JSON 语法无效，必须是合法 JSON 对象")
  }
  let name = ((obj["name"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
  guard !name.isEmpty else { throw AppError("插件缺少有效的 name 字段") }
  let rawId = ((obj["id"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
  let id: String
  if !rawId.isEmpty && !rawId.hasPrefix("builtin-") {
    id = String(rawId.replacingOccurrences(of: "[^a-zA-Z0-9._-]", with: "-", options: .regularExpression).prefix(48))
  } else {
    id = "plugin-\(slugifySkillName(name))-\(UUID().uuidString.prefix(6).lowercased())"
  }

  let customCss = (obj["customCss"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
  var slashCommands: [PluginSlashCommand] = []
  if let scArr = obj["slashCommands"] as? [[String: Any]] {
    for sc in scArr {
      let cmd = ((sc["command"] as? String) ?? "").trimmingCharacters(in: CharacterSet(charactersIn: "/ \t"))
      let tpl = ((sc["template"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
      guard !cmd.isEmpty, !tpl.isEmpty else { continue }
      slashCommands.append(PluginSlashCommand(
        command: String(cmd.prefix(32)),
        title: String(((sc["title"] as? String) ?? cmd).prefix(48)),
        description: String(((sc["description"] as? String) ?? "").prefix(120)),
        template: String(tpl.prefix(4000))
      ))
    }
  }

  var webhooks: [PluginWebhookAction] = []
  if let whArr = obj["webhooks"] as? [[String: Any]] {
    for wh in whArr {
      let wName = ((wh["name"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
      let wUrlStr = ((wh["url"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
      guard !wName.isEmpty, !wUrlStr.isEmpty else { continue }
      guard let parsed = URL(string: wUrlStr), let host = parsed.host?.lowercased() else {
        throw AppError("Webhook「\(wName)」URL 格式无效")
      }
      let isLocal = parsed.scheme == "http" && ["localhost", "127.0.0.1", "::1"].contains(host)
      guard parsed.scheme == "https" || isLocal else {
        throw AppError("Webhook「\(wName)」仅允许 https:// 或本机 http://localhost")
      }
      let headers = (wh["headers"] as? [String: String]) ?? [:]
      webhooks.append(PluginWebhookAction(
        id: ((wh["id"] as? String) ?? "").isEmpty ? "wh-\(UUID().uuidString.prefix(8).lowercased())" : (wh["id"] as! String),
        name: String(wName.prefix(48)),
        description: String(((wh["description"] as? String) ?? "").prefix(120)),
        url: parsed.absoluteString,
        method: ((wh["method"] as? String)?.uppercased() == "GET") ? "GET" : "POST",
        headers: headers,
        bodyTemplate: (wh["bodyTemplate"] as? String) ?? "{\"input\": \"{{input}}\", \"account\": \"{{account}}\"}",
        insertMode: (wh["insertMode"] as? String) ?? "append_composer"
      ))
    }
  }

  var bundledSkills: [BundledSkillDef] = []
  if let bsArr = obj["bundledSkills"] as? [[String: Any]] {
    for bs in bsArr {
      let sName = ((bs["name"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
      let sContent = ((bs["content"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
      guard !sName.isEmpty, !sContent.isEmpty else { continue }
      bundledSkills.append(BundledSkillDef(
        name: String(sName.prefix(48)),
        slug: slugifySkillName((bs["slug"] as? String) ?? sName),
        description: String(((bs["description"] as? String) ?? "").prefix(160)),
        category: (bs["category"] as? String) ?? name,
        content: String(sContent.prefix(6000))
      ))
    }
  }

  if (customCss ?? "").isEmpty && slashCommands.isEmpty && webhooks.isEmpty && bundledSkills.isEmpty {
    throw AppError("自定义插件至少需包含 customCss、slashCommands、webhooks 或 bundledSkills 之一")
  }

  return PluginRecord(
    id: id,
    name: String(name.prefix(48)),
    version: ((obj["version"] as? String) ?? "1.0.0"),
    description: String(((obj["description"] as? String) ?? "").prefix(240)),
    author: ((obj["author"] as? String) ?? "自定义"),
    builtin: false,
    enabled: (obj["enabled"] as? Bool) ?? true,
    category: ((obj["category"] as? String) ?? "bundle"),
    config: [:],
    customCss: (customCss ?? "").isEmpty ? nil : customCss,
    slashCommands: slashCommands.isEmpty ? nil : slashCommands,
    webhooks: webhooks.isEmpty ? nil : webhooks,
    bundledSkills: bundledSkills.isEmpty ? nil : bundledSkills,
    updatedAtMs: nowMs()
  )
}

// MARK: - AES-256-GCM Backup & WebDAV & Legacy Chrome Import

struct BackupPayload: Codable {
  var version: Int
  var exportedAtMs: Int64
  var accounts: [MuseAccountRecord]
  var accountCookies: [String: [CookieSpec]]
  var groupChats: [GroupChatRecord]
  var externalAgents: [ExternalAgentRecord]
  var museCodeProviders: [MuseCodeProviderRecord]?
  var quickPrompts: [QuickPromptRecord]? = nil
  var skills: [SkillRecord]
  var plugins: [PluginRecord]
  var siteAdapterOverrides: [SiteAdapterConfig]
}

struct EncryptedBackupEnvelope: Codable {
  struct Summary: Codable {
    var accountCount: Int
    var cookieAccountCount: Int
    var groupCount: Int
    var skillCount: Int
    var pluginCount: Int
  }
  var format: String
  var kdf: String
  var iterations: Int
  var salt: String
  var iv: String
  var tag: String
  var ciphertext: String
  var exportedAtMs: Int64
  var summary: Summary

  enum CodingKeys: String, CodingKey {
    case format, kdf, iterations, salt, iv, tag, ciphertext, exportedAtMs, createdAtMs, summary
  }

  init(
    format: String,
    kdf: String,
    iterations: Int,
    salt: String,
    iv: String,
    tag: String,
    ciphertext: String,
    exportedAtMs: Int64,
    summary: Summary
  ) {
    self.format = format
    self.kdf = kdf
    self.iterations = iterations
    self.salt = salt
    self.iv = iv
    self.tag = tag
    self.ciphertext = ciphertext
    self.exportedAtMs = exportedAtMs
    self.summary = summary
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    format = try c.decode(String.self, forKey: .format)
    kdf = (try? c.decode(String.self, forKey: .kdf)) ?? "pbkdf2-sha256"
    iterations = (try? c.decode(Int.self, forKey: .iterations)) ?? 120_000
    salt = try c.decode(String.self, forKey: .salt)
    iv = try c.decode(String.self, forKey: .iv)
    tag = try c.decode(String.self, forKey: .tag)
    ciphertext = try c.decode(String.self, forKey: .ciphertext)
    exportedAtMs = (try? c.decode(Int64.self, forKey: .exportedAtMs))
      ?? (try? c.decode(Int64.self, forKey: .createdAtMs))
      ?? nowMs()
    summary = (try? c.decode(Summary.self, forKey: .summary))
      ?? Summary(accountCount: 0, cookieAccountCount: 0, groupCount: 0, skillCount: 0, pluginCount: 0)
  }

  func encode(to encoder: Encoder) throws {
    var c = encoder.container(keyedBy: CodingKeys.self)
    try c.encode(format, forKey: .format)
    try c.encode(kdf, forKey: .kdf)
    try c.encode(iterations, forKey: .iterations)
    try c.encode(salt, forKey: .salt)
    try c.encode(iv, forKey: .iv)
    try c.encode(tag, forKey: .tag)
    try c.encode(ciphertext, forKey: .ciphertext)
    try c.encode(exportedAtMs, forKey: .exportedAtMs)
    try c.encode(summary, forKey: .summary)
  }
}

private func pbkdf2Sha256(password: String, salt: Data, iterations: Int) throws -> SymmetricKey {
  guard (10_000...1_000_000).contains(iterations) else {
    throw AppError("备份加密迭代次数超出安全允许范围（10,000 ~ 1,000,000）")
  }
  var derived = Data(count: 32)
  let pwData = Data(password.utf8)
  let status = derived.withUnsafeMutableBytes { outPtr in
    salt.withUnsafeBytes { saltPtr in
      pwData.withUnsafeBytes { pwPtr in
        CCKeyDerivationPBKDF(
          CCPBKDFAlgorithm(kCCPBKDF2),
          pwPtr.baseAddress?.assumingMemoryBound(to: Int8.self),
          pwData.count,
          saltPtr.baseAddress?.assumingMemoryBound(to: UInt8.self),
          salt.count,
          CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256),
          UInt32(iterations),
          outPtr.baseAddress?.assumingMemoryBound(to: UInt8.self),
          32
        )
      }
    }
  }
  guard status == kCCSuccess else { throw AppError("密钥派生失败") }
  return SymmetricKey(data: derived)
}

func encryptBackupPayload(_ payload: BackupPayload, passphrase: String) throws -> EncryptedBackupEnvelope {
  let pass = passphrase.trimmingCharacters(in: .whitespacesAndNewlines)
  guard pass.count >= 4 else { throw AppError("加密口令长度至少需要 4 位") }
  var salt = Data(count: 16)
  _ = salt.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, 16, $0.baseAddress!) }
  let iterations = 120_000
  let key = try pbkdf2Sha256(password: pass, salt: salt, iterations: iterations)
  let plaintext = try JSONEncoder().encode(payload)
  let nonce = AES.GCM.Nonce()
  let sealed = try AES.GCM.seal(plaintext, using: key, nonce: nonce)
  let cookieCount = payload.accountCookies.values.filter { !$0.isEmpty }.count
  return EncryptedBackupEnvelope(
    format: "muse-switcher-backup-v1",
    kdf: "pbkdf2-sha256",
    iterations: iterations,
    salt: salt.base64EncodedString(),
    iv: Data(nonce).base64EncodedString(),
    tag: sealed.tag.base64EncodedString(),
    ciphertext: sealed.ciphertext.base64EncodedString(),
    exportedAtMs: payload.exportedAtMs,
    summary: .init(
      accountCount: payload.accounts.count,
      cookieAccountCount: cookieCount,
      groupCount: payload.groupChats.count,
      skillCount: payload.skills.count,
      pluginCount: payload.plugins.filter { !$0.builtin }.count
    )
  )
}

func decryptBackupEnvelope(_ rawData: Data, passphrase: String) throws -> BackupPayload {
  let pass = passphrase.trimmingCharacters(in: .whitespacesAndNewlines)
  guard pass.count >= 4 else { throw AppError("请输入至少 4 位解密口令") }
  guard let env = try? JSONDecoder().decode(EncryptedBackupEnvelope.self, from: rawData),
        env.format == "muse-switcher-backup-v1" else {
    throw AppError("不支持的备份文件格式（需要 .musebackup）")
  }
  guard let salt = Data(base64Encoded: env.salt),
        let iv = Data(base64Encoded: env.iv),
        let tag = Data(base64Encoded: env.tag),
        let ct = Data(base64Encoded: env.ciphertext) else {
    throw AppError("备份文件数据损坏")
  }
  guard (10_000...1_000_000).contains(env.iterations) else {
    throw AppError("备份加密迭代次数超出安全允许范围（10,000 ~ 1,000,000）")
  }
  let key = try pbkdf2Sha256(password: pass, salt: salt, iterations: env.iterations)
  let plain: Data
  do {
    let box = try AES.GCM.SealedBox(nonce: AES.GCM.Nonce(data: iv), ciphertext: ct, tag: tag)
    plain = try AES.GCM.open(box, using: key)
  } catch {
    throw AppError("解密失败：口令不正确或文件已损坏")
  }
  do {
    return try JSONDecoder().decode(BackupPayload.self, from: plain)
  } catch {
    throw AppError("解密后备份内容解析失败：\(error.localizedDescription)")
  }
}

struct LegacyChromeAccount {
  var alias: String
  var note: String
  var savedAt: Int64
  var cookies: [CookieSpec]
}

func parseLegacyChromeExtensionExport(_ rawData: Data) throws -> [LegacyChromeAccount] {
  guard let obj = try? JSONSerialization.jsonObject(with: rawData) as? [String: Any],
        let profiles = obj["profiles"] as? [String: Any] else {
    throw AppError("未检测到旧版 Chrome 扩展的 profiles 字段")
  }
  var out: [LegacyChromeAccount] = []
  for val in profiles.values {
    guard let p = val as? [String: Any] else { continue }
    let rawCookies = (p["cookies"] as? [[String: Any]]) ?? []
    var cookies: [CookieSpec] = []
    for c in rawCookies {
      guard let name = c["name"] as? String, !name.isEmpty else { continue }
      let domain = (c["domain"] as? String) ?? ".muse.ai"
      guard isMuseAllowedCookieDomain(domain) else { continue }
      cookies.append(CookieSpec(
        name: name,
        value: (c["value"] as? String) ?? "",
        domain: domain,
        path: (c["path"] as? String) ?? "/",
        secure: c["secure"] as? Bool ?? true,
        httpOnly: c["httpOnly"] as? Bool ?? false,
        sameSite: c["sameSite"] as? String,
        expirationDate: c["expirationDate"] as? Double,
        hostOnly: c["hostOnly"] as? Bool,
        session: c["session"] as? Bool
      ))
    }
    let name = ((p["name"] as? String) ?? "导入账号").trimmingCharacters(in: .whitespacesAndNewlines)
    let note = (p["note"] as? String) ?? ""
    let savedAt = (p["savedAt"] as? Int64) ?? nowMs()
    out.append(LegacyChromeAccount(alias: name.isEmpty ? "导入账号" : name, note: note, savedAt: savedAt, cookies: cookies))
  }
  guard !out.isEmpty else { throw AppError("旧版扩展备份中没有可导入的账号") }
  return out
}

private final class NoRedirectWebDavDelegate: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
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

private func isStrictLanHost(_ host: String) -> Bool {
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

func resolveWebDavUrl(_ cfg: WebDavConfig) throws -> URL {
  let base = cfg.url.trimmingCharacters(in: .whitespacesAndNewlines)
  guard !base.isEmpty, let parsed = URL(string: base), let host = parsed.host?.lowercased(), !host.isEmpty else {
    throw AppError("WebDAV 地址格式无效")
  }
  let isLan = isStrictLanHost(host)
  guard parsed.scheme?.lowercased() == "https" || (parsed.scheme?.lowercased() == "http" && isLan) else {
    throw AppError("公网 WebDAV 仅支持 HTTPS（局域网地址支持 HTTP）")
  }
  let fname = (cfg.filename.isEmpty ? "muse-switcher-sync.musebackup" : cfg.filename).trimmingCharacters(in: CharacterSet(charactersIn: "/ "))
  let clean = parsed.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
  let finalStr = clean.hasSuffix("/\(fname)") ? clean : "\(clean)/\(fname)"
  guard let out = URL(string: finalStr) else { throw AppError("WebDAV 最终地址无效") }
  return out
}

func webDavAuthHeader(_ cfg: WebDavConfig) -> String? {
  guard !cfg.username.isEmpty || !cfg.password.isEmpty else { return nil }
  let raw = Data("\(cfg.username):\(cfg.password)".utf8).base64EncodedString()
  return "Basic \(raw)"
}

private func makeWebDavSession(timeout: TimeInterval) -> URLSession {
  let cfg = URLSessionConfiguration.ephemeral
  cfg.timeoutIntervalForRequest = timeout
  cfg.timeoutIntervalForResource = max(timeout, 30)
  return URLSession(configuration: cfg, delegate: NoRedirectWebDavDelegate(), delegateQueue: nil)
}

func testWebDavConnection(_ cfg: WebDavConfig) async throws -> WebDavTestResult {
  let url = try resolveWebDavUrl(cfg)
  var req = URLRequest(url: url)
  req.httpMethod = "HEAD"
  req.timeoutInterval = 12
  if let auth = webDavAuthHeader(cfg) { req.setValue(auth, forHTTPHeaderField: "Authorization") }
  let session = makeWebDavSession(timeout: 12)
  defer { session.finishTasksAndInvalidate() }
  do {
    let (_, resp) = try await session.data(for: req)
    let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
    if code == 200 || code == 204 {
      return WebDavTestResult(ok: true, remoteUrl: url.absoluteString, fileExists: true, message: "连接成功，云端已存在同步文件")
    }
    if code == 404 {
      return WebDavTestResult(ok: true, remoteUrl: url.absoluteString, fileExists: false, message: "连接成功，云端尚无备份文件（上传后自动创建）")
    }
    if code == 401 || code == 403 {
      return WebDavTestResult(ok: false, remoteUrl: url.absoluteString, fileExists: false, message: "认证失败（HTTP \(code)），请检查用户名与应用密码")
    }
    return WebDavTestResult(ok: false, remoteUrl: url.absoluteString, fileExists: false, message: "服务器返回 HTTP \(code)")
  } catch {
    return WebDavTestResult(ok: false, remoteUrl: url.absoluteString, fileExists: false, message: "无法连接 WebDAV：\(error.localizedDescription)")
  }
}

private func ensureWebDavParentDirs(_ fileUrl: URL, cfg: WebDavConfig, session: URLSession) async {
  guard var comps = URLComponents(url: fileUrl, resolvingAgainstBaseURL: false) else { return }
  let parts = comps.path.split(separator: "/").map(String.init)
  guard parts.count >= 2 else { return }
  let dirParts = Array(parts.dropLast())
  let startIdx = (dirParts.first?.lowercased() == "dav" && dirParts.count >= 2) ? 1 : 0
  for endIdx in startIdx..<dirParts.count {
    comps.path = "/" + dirParts[0...endIdx].joined(separator: "/") + "/"
    guard let dirUrl = comps.url else { continue }
    var mk = URLRequest(url: dirUrl)
    mk.httpMethod = "MKCOL"
    mk.timeoutInterval = 12
    if let auth = webDavAuthHeader(cfg) { mk.setValue(auth, forHTTPHeaderField: "Authorization") }
    _ = try? await session.data(for: mk)
  }
}

func pushEncryptedWebDav(_ cfg: WebDavConfig, payload: BackupPayload, passphrase: String) async throws -> WebDavPushResult {
  let url = try resolveWebDavUrl(cfg)
  let env = try encryptBackupPayload(payload, passphrase: passphrase)
  let enc = JSONEncoder()
  enc.outputFormatting = [.prettyPrinted]
  let body = try enc.encode(env)
  var req = URLRequest(url: url)
  req.httpMethod = "PUT"
  req.timeoutInterval = 30
  req.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
  if let auth = webDavAuthHeader(cfg) { req.setValue(auth, forHTTPHeaderField: "Authorization") }
  req.httpBody = body
  let session = makeWebDavSession(timeout: 30)
  defer { session.finishTasksAndInvalidate() }
  var (_, resp) = try await session.data(for: req)
  var code = (resp as? HTTPURLResponse)?.statusCode ?? 0
  if code == 409 || code == 404 {
    await ensureWebDavParentDirs(url, cfg: cfg, session: session)
    (_, resp) = try await session.data(for: req)
    code = (resp as? HTTPURLResponse)?.statusCode ?? 0
  }
  guard (200...299).contains(code) else { throw AppError("WebDAV 上传失败（HTTP \(code)）") }
  return WebDavPushResult(
    remoteUrl: url.absoluteString,
    accountCount: env.summary.accountCount,
    cookieAccountCount: env.summary.cookieAccountCount,
    sizeBytes: body.count
  )
}

func pullEncryptedWebDav(_ cfg: WebDavConfig, passphrase: String) async throws -> BackupPayload {
  let url = try resolveWebDavUrl(cfg)
  var req = URLRequest(url: url)
  req.httpMethod = "GET"
  req.timeoutInterval = 30
  if let auth = webDavAuthHeader(cfg) { req.setValue(auth, forHTTPHeaderField: "Authorization") }
  let session = makeWebDavSession(timeout: 30)
  defer { session.finishTasksAndInvalidate() }
  let (data, resp) = try await session.data(for: req)
  let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
  if code == 404 { throw AppError("云端尚未找到备份文件，请先上传") }
  guard (200...299).contains(code) else { throw AppError("WebDAV 拉取失败（HTTP \(code)）") }
  return try decryptBackupEnvelope(data, passphrase: passphrase)
}
