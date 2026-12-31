import AppKit
import Foundation

enum MuseCodeManager {
  static func settingsFileURL() -> URL {
    let env = ProcessInfo.processInfo.environment
    if let xdg = env["XDG_CONFIG_HOME"]?.trimmingCharacters(in: .whitespacesAndNewlines), !xdg.isEmpty {
      return URL(fileURLWithPath: xdg, isDirectory: true)
        .appendingPathComponent("muse", isDirectory: true)
        .appendingPathComponent("settings.json")
    }
    return FileManager.default.homeDirectoryForCurrentUser
      .appendingPathComponent(".config", isDirectory: true)
      .appendingPathComponent("muse", isDirectory: true)
      .appendingPathComponent("settings.json")
  }

  static func backupFileURL() -> URL {
    let settings = settingsFileURL()
    return settings.deletingLastPathComponent().appendingPathComponent("settings.json.muse-switcher.bak")
  }

  static func detectCliPath() -> String? {
    let fm = FileManager.default
    let home = fm.homeDirectoryForCurrentUser.path
    var candidates: [String] = [
      "\(home)/.local/bin/muse",
      "\(home)/.muse/bin/muse",
      "/opt/homebrew/bin/muse",
      "/usr/local/bin/muse",
    ]
    if let pathEnv = ProcessInfo.processInfo.environment["PATH"] {
      for dir in pathEnv.split(separator: ":") {
        let p = "\(dir)/muse"
        if !candidates.contains(p) {
          candidates.append(p)
        }
      }
    }
    for path in candidates {
      if fm.isExecutableFile(atPath: path) {
        return path
      }
    }
    return nil
  }

  static func normalizeBaseUrl(_ raw: String) -> String {
    var trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    while trimmed.hasSuffix("/") {
      trimmed.removeLast()
    }
    return trimmed
  }

  static func readStatus(
    providers: [MuseCodeProviderRecord],
    savedActiveId: String?,
    proxyStatus: MuseCodeProxyStatus? = nil
  ) -> MuseCodeStatus {
    let fm = FileManager.default
    let settingsURL = settingsFileURL()
    let backupURL = backupFileURL()
    let cliPath = detectCliPath()
    let settingsExists = fm.fileExists(atPath: settingsURL.path)
    let hasBackup = fm.fileExists(atPath: backupURL.path)

    var currentBaseUrl: String? = nil
    var currentAuth: String? = nil
    var currentModel: String? = nil

    if settingsExists,
       let data = try? Data(contentsOf: settingsURL),
       let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
      if let transport = obj["endpoint_transport"] as? [String: Any] {
        if let bu = transport["base_url"] as? String, !bu.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
          currentBaseUrl = bu.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        if let auth = transport["auth"] as? String, !auth.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
          currentAuth = auth.trimmingCharacters(in: .whitespacesAndNewlines)
        }
      }
      if let m = obj["model"] as? String, !m.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
        currentModel = m.trimmingCharacters(in: .whitespacesAndNewlines)
      }
    }

    var activeId: String? = "official"
    var usingProxy = false
    if let curBase = currentBaseUrl {
      let normCur = normalizeBaseUrl(curBase)
      if let pBase = proxyStatus?.baseUrl, normalizeBaseUrl(pBase) == normCur {
        usingProxy = true
        if let saved = savedActiveId, providers.contains(where: { $0.id == saved }) {
          activeId = saved
        } else if let pActive = proxyStatus?.activeProviderId {
          activeId = pActive
        } else {
          activeId = nil
        }
      } else if let saved = savedActiveId,
         let match = providers.first(where: { $0.id == saved && normalizeBaseUrl($0.baseUrl) == normCur }) {
        activeId = match.id
      } else if let match = providers.first(where: {
        normalizeBaseUrl($0.baseUrl) == normCur && (currentModel == nil || $0.model == currentModel)
      }) {
        activeId = match.id
      } else if let match = providers.first(where: { normalizeBaseUrl($0.baseUrl) == normCur }) {
        activeId = match.id
      } else {
        activeId = nil
      }
    }

    // Mask Bearer token in returned status for UI safety
    var maskedAuth = currentAuth
    if let a = currentAuth, a.lowercased().hasPrefix("bearer ") && a.count > 14 {
      maskedAuth = "Bearer ••••" + String(a.suffix(4))
    }

    return MuseCodeStatus(
      cliInstalled: cliPath != nil,
      cliPath: cliPath,
      settingsPath: settingsURL.path,
      settingsExists: settingsExists,
      hasBackup: hasBackup,
      backupPath: backupURL.path,
      activeProviderId: activeId,
      currentBaseUrl: currentBaseUrl,
      currentAuth: maskedAuth,
      currentModel: currentModel,
      usingProxy: usingProxy,
      proxy: proxyStatus
    )
  }

  static func applyProvider(_ provider: MuseCodeProviderRecord?, proxyBaseUrl: String? = nil) throws {
    let fm = FileManager.default
    let settingsURL = settingsFileURL()
    let backupURL = backupFileURL()
    let dirURL = settingsURL.deletingLastPathComponent()

    try fm.createDirectory(at: dirURL, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])

    var root: [String: Any] = [:]
    if fm.fileExists(atPath: settingsURL.path) {
      if !fm.fileExists(atPath: backupURL.path) {
        try? fm.copyItem(at: settingsURL, to: backupURL)
        try? fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: backupURL.path)
      }
      if let data = try? Data(contentsOf: settingsURL),
         let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
        root = obj
      }
    }

    root["schema_version"] = 1

    if let p = provider {
      let cleanBase = normalizeBaseUrl(p.baseUrl)
      if cleanBase.isEmpty {
        throw NSError(domain: "MuseCode", code: 1, userInfo: [NSLocalizedDescriptionKey: "Base URL 不能为空"])
      }
      if let pBase = proxyBaseUrl, !pBase.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
        root["endpoint_transport"] = [
          "base_url": normalizeBaseUrl(pBase),
          "auth": "none",
        ]
      } else {
        let authVal: String
        if p.authMode == "none" {
          authVal = "none"
        } else {
          let key = p.apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
          authVal = key.isEmpty ? "bearer" : "Bearer \(key)"
        }
        root["endpoint_transport"] = [
          "base_url": cleanBase,
          "auth": authVal,
        ]
      }
      let cleanModel = p.model.trimmingCharacters(in: .whitespacesAndNewlines)
      if !cleanModel.isEmpty {
        root["model"] = cleanModel
      } else {
        root.removeValue(forKey: "model")
      }
    } else {
      // Restore Meta official mode
      root.removeValue(forKey: "endpoint_transport")
      root.removeValue(forKey: "model")
    }

    let encoded = try JSONSerialization.data(withJSONObject: root, options: [.prettyPrinted, .sortedKeys])
    try encoded.write(to: settingsURL, options: .atomic)
    try? fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: settingsURL.path)
  }

  static func restoreBackup() throws {
    let fm = FileManager.default
    let settingsURL = settingsFileURL()
    let backupURL = backupFileURL()
    guard fm.fileExists(atPath: backupURL.path) else {
      throw NSError(domain: "MuseCode", code: 2, userInfo: [NSLocalizedDescriptionKey: "未找到自动备份文件"])
    }
    let data = try Data(contentsOf: backupURL)
    try fm.createDirectory(at: settingsURL.deletingLastPathComponent(), withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    try data.write(to: settingsURL, options: .atomic)
    try? fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: settingsURL.path)
  }

  static func openSettingsFile() -> (Bool, String) {
    let settingsURL = settingsFileURL()
    let fm = FileManager.default
    if fm.fileExists(atPath: settingsURL.path) {
      NSWorkspace.shared.activateFileViewerSelecting([settingsURL])
      return (true, settingsURL.path)
    }
    let dirURL = settingsURL.deletingLastPathComponent()
    try? fm.createDirectory(at: dirURL, withIntermediateDirectories: true)
    NSWorkspace.shared.open(dirURL)
    return (true, dirURL.path)
  }

  static func testProvider(baseUrl: String, apiKey: String, authMode: String) async -> MuseCodeTestResult {
    let cleanBase = normalizeBaseUrl(baseUrl)
    guard isCompatibleProviderBaseURL(cleanBase),
          let url = URL(string: "\(cleanBase)/models") else {
      return MuseCodeTestResult(ok: false, latencyMs: 0, statusCode: nil, models: [], message: "Base URL 须使用 HTTPS 或本机/局域网 HTTP，不得含凭据")
    }
    var req = URLRequest(url: url)
    req.httpMethod = "GET"
    req.timeoutInterval = 12
    req.setValue("application/json", forHTTPHeaderField: "Accept")
    let cleanKey = apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
    if authMode != "none" && !cleanKey.isEmpty {
      req.setValue("Bearer \(cleanKey)", forHTTPHeaderField: "Authorization")
    }

    let start = Date()
    do {
      let session = makeCompatibleProviderSession()
      defer { session.invalidateAndCancel() }
      let (bytes, resp) = try await session.bytes(for: req)
      var data = Data()
      for try await byte in bytes {
        try Task.checkCancellation()
        guard data.count < 2 * 1024 * 1024 else { throw AppError("模型列表响应过大") }
        data.append(byte)
      }
      let elapsed = max(1, Int(Date().timeIntervalSince(start) * 1000.0))
      let code = (resp as? HTTPURLResponse)?.statusCode
      guard let statusCode = code, (200...299).contains(statusCode) else {
        return MuseCodeTestResult(
          ok: false,
          latencyMs: elapsed,
          statusCode: code,
          models: [],
          message: "HTTP \(code ?? 0)"
        )
      }
      guard let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
            let list = obj["data"] as? [[String: Any]] else {
        return MuseCodeTestResult(ok: false, latencyMs: elapsed, statusCode: statusCode, models: [], message: "API 未返回有效模型列表")
      }
      var models: [String] = []
      do {
        var seen = Set<String>()
        for item in list {
          if let mid = item["id"] as? String, !mid.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, mid.utf8.count <= 256, !seen.contains(mid) {
            seen.insert(mid)
            models.append(mid)
          }
        }
        models.sort()
        if models.count > 200 {
          models = Array(models.prefix(200))
        }
      }
      let msg = models.isEmpty
        ? "连接成功（\(elapsed)ms），未返回模型列表"
        : "连接成功（\(elapsed)ms），拉取到 \(models.count) 个模型"
      return MuseCodeTestResult(ok: true, latencyMs: elapsed, statusCode: statusCode, models: models, message: msg)
    } catch {
      let elapsed = max(1, Int(Date().timeIntervalSince(start) * 1000.0))
      return MuseCodeTestResult(
        ok: false,
        latencyMs: elapsed,
        statusCode: nil,
        models: [],
        message: "API 连接或响应验证失败"
      )
    }
  }
}
