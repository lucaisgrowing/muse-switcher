import Foundation
import Network

func normalizeAccountProxy(_ raw: String?) throws -> String? {
  let trimmed = (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
  guard !trimmed.isEmpty else { return nil }
  guard let u = URL(string: trimmed),
        let scheme = u.scheme?.lowercased(),
        ["http", "https", "socks5"].contains(scheme),
        let host = u.host, !host.isEmpty,
        let port = u.port, (1...65535).contains(port) else {
    throw AppError("代理格式无效，示例：http://127.0.0.1:7890 或 socks5://127.0.0.1:7890")
  }
  return "\(scheme)://\(host):\(port)"
}

func makeProxyConfiguration(from proxyUrl: String) -> ProxyConfiguration? {
  guard let u = URL(string: proxyUrl),
        let host = u.host,
        let portNum = u.port,
        let port = NWEndpoint.Port(rawValue: UInt16(portNum)) else {
    return nil
  }
  let endpoint = NWEndpoint.hostPort(host: NWEndpoint.Host(host), port: port)
  if u.scheme?.lowercased() == "socks5" {
    return ProxyConfiguration(socksv5Proxy: endpoint)
  }
  return ProxyConfiguration(httpCONNECTProxy: endpoint)
}

func testAccountProxy(_ rawProxy: String?) async throws -> ProxyTestResult {
  let proxyUrl = try normalizeAccountProxy(rawProxy)
  let targetHost = "muse.ai"
  let start = Date()

  if proxyUrl == nil {
    var req = URLRequest(url: URL(string: "https://muse.ai/")!)
    req.httpMethod = "HEAD"
    req.timeoutInterval = 8
    do {
      let (_, resp) = try await URLSession.shared.data(for: req)
      let ms = Int(Date().timeIntervalSince(start) * 1000)
      let code = (resp as? HTTPURLResponse)?.statusCode
      return ProxyTestResult(ok: true, latencyMs: ms, statusCode: code, targetHost: targetHost, usedProxy: false, message: "系统网络连通 · \(ms) ms (HTTP \(code ?? 200))")
    } catch {
      let ms = Int(Date().timeIntervalSince(start) * 1000)
      return ProxyTestResult(ok: false, latencyMs: ms, statusCode: nil, targetHost: targetHost, usedProxy: false, message: "连接失败（\(error.localizedDescription)，耗时 \(ms) ms）")
    }
  }

  let cfg = URLSessionConfiguration.ephemeral
  cfg.timeoutIntervalForRequest = 8
  cfg.timeoutIntervalForResource = 10
  // Fail closed: if the proxy somehow can't be turned into a proxy
  // dictionary, don't quietly test over a direct session and call the
  // result the proxy's. normalizeAccountProxy already guarantees a host
  // and port, so this is a guard rather than an expected path.
  guard let p = proxyUrl, let u = URL(string: p), let host = u.host, let port = u.port else {
    return ProxyTestResult(ok: false, latencyMs: 0, statusCode: nil, targetHost: targetHost, usedProxy: true, message: "代理配置无效，未发起连接")
  }
  if u.scheme?.lowercased() == "socks5" {
    cfg.connectionProxyDictionary = [
      kCFNetworkProxiesSOCKSEnable as String: 1,
      kCFNetworkProxiesSOCKSProxy as String: host,
      kCFNetworkProxiesSOCKSPort as String: port,
    ]
  } else {
    cfg.connectionProxyDictionary = [
      kCFNetworkProxiesHTTPEnable as String: 1,
      kCFNetworkProxiesHTTPProxy as String: host,
      kCFNetworkProxiesHTTPPort as String: port,
      kCFNetworkProxiesHTTPSEnable as String: 1,
      kCFNetworkProxiesHTTPSProxy as String: host,
      kCFNetworkProxiesHTTPSPort as String: port,
    ]
  }

  let session = URLSession(configuration: cfg)
  defer { session.invalidateAndCancel() }
  var req = URLRequest(url: URL(string: "https://muse.ai/")!)
  req.httpMethod = "HEAD"
  var result: ProxyTestResult
  do {
    let (_, resp) = try await session.data(for: req)
    let ms = Int(Date().timeIntervalSince(start) * 1000)
    let code = (resp as? HTTPURLResponse)?.statusCode
    result = ProxyTestResult(ok: true, latencyMs: ms, statusCode: code, targetHost: targetHost, usedProxy: true, message: "代理连通 · \(ms) ms (HTTP \(code ?? 200))")
  } catch {
    let ms = Int(Date().timeIntervalSince(start) * 1000)
    result = ProxyTestResult(ok: false, latencyMs: ms, statusCode: nil, targetHost: targetHost, usedProxy: true, message: "代理不可用（\(error.localizedDescription)，耗时 \(ms) ms）")
  }
  // Same session, so the same proxy — see lookupExitIp. Runs after the
  // latency above was captured and even when muse.ai failed, since
  // "proxy works, muse.ai doesn't" needs a different fix than "proxy is
  // down". normalizeAccountProxy has already dropped any credentials and
  // ?front= chain by this point, so this is the exit of the host:port the
  // test actually used; that limitation predates this lookup.
  let exit = await lookupExitIp(session: session)
  result.exitIp = exit.ip
  result.exitCountry = exit.country
  result.exitIpError = exit.error
  return result
}

/// Cloudflare's trace endpoint echoes back the address it saw the request
/// come from (`ip=`) plus that address's country (`loc=`), as plain
/// `key=value` lines. One HTTPS request, no API key, no new dependency.
/// `colo=` is ignored on purpose: it's the Cloudflare data centre that
/// answered, not where the exit is.
private let exitIpTraceUrl = URL(string: "https://www.cloudflare.com/cdn-cgi/trace")!

private func parseCloudflareTrace(_ body: String) -> (ip: String, country: String?)? {
  var ip: String?
  var country: String?
  for line in body.split(separator: "\n") {
    guard let eq = line.firstIndex(of: "=") else { continue }
    let key = line[line.startIndex..<eq].trimmingCharacters(in: .whitespacesAndNewlines)
    let value = line[line.index(after: eq)...].trimmingCharacters(in: .whitespacesAndNewlines)
    switch key {
    case "ip":
      // Validate it as an address rather than trusting the text, so a
      // captive portal or a hijacked response can't put its own text in
      // the UI as if it were an IP.
      var v4 = in_addr()
      var v6 = in6_addr()
      if inet_pton(AF_INET, value, &v4) == 1 || inet_pton(AF_INET6, value, &v6) == 1 {
        ip = value
      }
    case "loc":
      // loc is a country code, but Cloudflare also sends XX (unknown) and
      // T1 (Tor). Only surface a real two-letter code.
      if value.count == 2, value.allSatisfy({ $0.isASCII && $0.isLetter }) {
        let code = value.uppercased()
        if code != "XX" { country = code }
      }
    default:
      break
    }
  }
  guard let ip else { return nil }
  return (ip, country)
}

/// Look up the exit IP through the session the caller configured for the
/// proxy. Taking that session is the whole point: there is no second
/// session and no retry without the proxy, because a direct fallback would
/// both expose the machine's real IP and report it as if it were the
/// proxy's. The no-proxy case never calls this at all.
private func lookupExitIp(session: URLSession) async -> (ip: String?, country: String?, error: String?) {
  var req = URLRequest(url: exitIpTraceUrl)
  req.httpMethod = "GET"
  req.timeoutInterval = 10
  do {
    let (data, resp) = try await session.data(for: req)
    let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
    guard code == 200 else { return (nil, nil, "查询端点返回 HTTP \(code)") }
    guard data.count <= 8 * 1024 else { return (nil, nil, "查询端点响应过大，已放弃解析") }
    guard let parsed = parseCloudflareTrace(String(decoding: data, as: UTF8.self)) else {
      return (nil, nil, "响应里没有有效的出口 IP")
    }
    return (parsed.ip, parsed.country, nil)
  } catch {
    // No credentials to redact here: normalizeAccountProxy strips them
    // before the session is built, so the session never held any.
    return (nil, nil, error.localizedDescription)
  }
}

func renderMacroTemplate(_ template: String, input: String, account: String, url: String) -> String {
  let formatter = DateFormatter()
  formatter.dateFormat = "yyyy-MM-dd"
  let dateStr = formatter.string(from: Date())
  return template
    .replacingOccurrences(of: "{{input}}", with: input)
    .replacingOccurrences(of: "{{selection}}", with: "")
    .replacingOccurrences(of: "{{account}}", with: account)
    .replacingOccurrences(of: "{{url}}", with: url)
    .replacingOccurrences(of: "{{date}}", with: dateStr)
}

func isValidGroupImageDataUrl(_ raw: String) -> Bool {
  let s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
  guard s.count >= 32, s.count <= 6_000_000 else { return false }
  let lower = s.lowercased()
  return lower.hasPrefix("data:image/png;base64,")
    || lower.hasPrefix("data:image/jpeg;base64,")
    || lower.hasPrefix("data:image/jpg;base64,")
    || lower.hasPrefix("data:image/webp;base64,")
    || lower.hasPrefix("data:image/gif;base64,")
}

// Shared policy for explicitly configured API providers. Never reuse website cookies.
// Public endpoints require HTTPS; loopback and private RFC1918 LAN hosts may use HTTP (e.g. Ollama/vLLM).
private func isPrivateLanOrLoopbackHost(_ host: String) -> Bool {
  if ["localhost", "127.0.0.1", "::1", "[::1]"].contains(host) || host.hasSuffix(".local") {
    return true
  }
  let parts = host.split(separator: ".")
  if parts.count == 4, let a = Int(parts[0]), let b = Int(parts[1]),
     let c = Int(parts[2]), let d = Int(parts[3]),
     (0...255).contains(a), (0...255).contains(b), (0...255).contains(c), (0...255).contains(d) {
    if a == 127 || a == 10 { return true }
    if a == 192 && b == 168 { return true }
    if a == 172 && (16...31).contains(b) { return true }
  }
  return false
}

func isCompatibleProviderBaseURL(_ raw: String) -> Bool {
  guard let url = URLComponents(string: raw),
        let scheme = url.scheme?.lowercased(),
        let host = url.host?.lowercased(), !host.isEmpty,
        url.user == nil, url.password == nil,
        url.query == nil, url.fragment == nil else { return false }
  return scheme == "https" || (scheme == "http" && isPrivateLanOrLoopbackHost(host))
}

func makeCompatibleProviderSession() -> URLSession {
  let config = URLSessionConfiguration.ephemeral
  config.httpShouldSetCookies = false
  config.httpCookieStorage = nil
  config.urlCredentialStorage = nil
  return URLSession(configuration: config, delegate: NoRedirectDelegate(), delegateQueue: nil)
}

// Retain exact streaming usage for the canonical OpenAI endpoint only.
// Other compatible providers may reject this extension; do not guess or retry.
@discardableResult
func addKnownStreamingUsage(_ body: inout [String: Any], endpoint: URL) -> Bool {
  guard let url = URLComponents(url: endpoint, resolvingAgainstBaseURL: false),
        url.scheme?.lowercased() == "https", url.host?.lowercased() == "api.openai.com",
        url.port == nil || url.port == 443,
        url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
        url.path == "/v1/chat/completions", body["stream"] as? Bool == true,
        body["stream_options"] == nil else { return false }
  body["stream_options"] = ["include_usage": true]
  return true
}

func isEstimatedProviderUsage(_ response: HTTPURLResponse?) -> Bool {
  let marker = response?.value(forHTTPHeaderField: "X-Muse2api-Usage") ?? ""
  return marker.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "estimated"
}

// Reject malformed, boolean, or negative token values and guard against signed overflow.
private func nonBoolInt64(_ val: Any?) -> Int64? {
  guard let num = val as? NSNumber, CFGetTypeID(num) != CFBooleanGetTypeID() else { return nil }
  return num.int64Value
}

func compatibleProviderReportedUsage(_ json: [String: Any], estimated: Bool) -> ExternalApiUsage? {
  guard let u = json["usage"] as? [String: Any] else { return nil }
  let p = nonBoolInt64(u["prompt_tokens"]) ?? nonBoolInt64(u["input_tokens"]) ?? 0
  let c = nonBoolInt64(u["completion_tokens"]) ?? nonBoolInt64(u["output_tokens"]) ?? 0
  let (sum, overflow) = p.addingReportingOverflow(c)
  guard !overflow, p >= 0, c >= 0 else { return nil }
  let total = nonBoolInt64(u["total_tokens"]) ?? sum
  guard total >= 0, p > 0 || c > 0 || total > 0 else { return nil }
  return ExternalApiUsage(inputTokens: p, outputTokens: c, totalTokens: max(sum, total), exact: !estimated)
}

private func hasProviderValue(_ value: Any?) -> Bool {
  guard let value, !(value is NSNull) else { return false }
  if let list = value as? [Any] { return !list.isEmpty }
  return true
}

func executeOpenAiApiTurn(
  agent: ExternalAgentRecord,
  systemPrompt: String,
  userPrompt: String,
  attachments: [GroupChatAttachment] = [],
  onProgress: @escaping @Sendable (String) -> Void,
  onUsage: (@Sendable (ExternalApiUsage) -> Void)? = nil
) async throws -> String {
  let cleanBase = MuseCodeManager.normalizeBaseUrl(agent.baseUrl)
  let endpointStr = cleanBase.hasSuffix("/chat/completions") ? cleanBase : "\(cleanBase)/chat/completions"
  guard isCompatibleProviderBaseURL(cleanBase), let endpoint = URL(string: endpointStr) else {
    throw AppError("API Base URL 须使用 HTTPS 或本机/局域网 HTTP，且不得含凭据、查询或片段")
  }

  var messages: [[String: Any]] = []
  if !systemPrompt.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
    messages.append(["role": "system", "content": systemPrompt.trimmingCharacters(in: .whitespacesAndNewlines)])
  }
  let validAttachments = attachments.filter { isValidGroupImageDataUrl($0.dataUrl) }
  if validAttachments.isEmpty {
    messages.append(["role": "user", "content": userPrompt])
  } else {
    var parts: [[String: Any]] = [["type": "text", "text": userPrompt]]
    for att in validAttachments {
      parts.append(["type": "image_url", "image_url": ["url": att.dataUrl]])
    }
    messages.append(["role": "user", "content": parts])
  }

  var bodyObj: [String: Any] = [
    "model": agent.model,
    "stream": true,
    "messages": messages,
  ]
  var req = URLRequest(url: endpoint)
  req.httpMethod = "POST"
  req.timeoutInterval = 120
  req.setValue("application/json", forHTTPHeaderField: "Content-Type")
  if !agent.apiKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
    req.setValue("Bearer \(agent.apiKey.trimmingCharacters(in: .whitespacesAndNewlines))", forHTTPHeaderField: "Authorization")
  }
  addKnownStreamingUsage(&bodyObj, endpoint: endpoint)
  req.httpBody = try JSONSerialization.data(withJSONObject: bodyObj)

  // Never replay a generation POST in response to compatibility errors.
  let session = makeCompatibleProviderSession()
  defer { session.invalidateAndCancel() }
  let (bytes, response) = try await session.bytes(for: req)
  let httpResp = response as? HTTPURLResponse
  let status = httpResp?.statusCode ?? 0
  guard (200...299).contains(status) else { throw AppError("API HTTP \(status)") }
  let estimatedByProvider = isEstimatedProviderUsage(httpResp)

  let ct = (httpResp?.value(forHTTPHeaderField: "Content-Type") ?? "").lowercased()
  if !ct.contains("event-stream") && ct.contains("json") {
    var data = Data()
    for try await byte in bytes {
      try Task.checkCancellation()
      guard data.count < 2 * 1024 * 1024 else { throw AppError("API 响应超过 2 MiB") }
      data.append(byte)
    }
    if let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
       !hasProviderValue(json["error"]),
       let choices = json["choices"] as? [[String: Any]],
       let msg = choices.first?["message"] as? [String: Any],
       let content = msg["content"] as? String {
      guard !hasProviderValue(msg["tool_calls"]) else { throw AppError("群聊文字 API 不支持自动执行工具") }
      let clean = content.trimmingCharacters(in: .whitespacesAndNewlines)
      guard !clean.isEmpty else { throw AppError("模型 API 未返回有效回复") }
      if let usage = compatibleProviderReportedUsage(json, estimated: estimatedByProvider) {
        onUsage?(usage)
      } else {
        let estIn = UsageTracker.estimateTokens(systemPrompt + "\n" + userPrompt)
        let estOut = UsageTracker.estimateTokens(clean)
        onUsage?(ExternalApiUsage(inputTokens: estIn, outputTokens: estOut, totalTokens: estIn + estOut, exact: false))
      }
      onProgress(clean)
      return clean
    }
    throw AppError("API 返回 JSON 缺少有效回复内容")
  }

  guard ct.contains("event-stream") else { throw AppError("API 未返回兼容的 JSON 或 SSE") }
  var completed = false
  var sawDone = false
  var receivedBytes = 0
  var acc = ""
  var lastEmit = Date.distantPast
  var reportedUsage: ExternalApiUsage?
  var pending = Data()
  func handleSseLine(_ rawBytes: Data) throws -> Bool {
    guard let rawLine = String(data: rawBytes, encoding: .utf8) else { throw AppError("API SSE UTF-8 无效") }
    let line = rawLine.trimmingCharacters(in: .whitespacesAndNewlines)
    guard line.hasPrefix("data:") else { return false }
    let payload = String(line.dropFirst(5)).trimmingCharacters(in: .whitespaces)
    if payload == "[DONE]" { completed = true; sawDone = true; return true }
    if payload.isEmpty { return false }
    guard payload.utf8.count <= 256 * 1024 else { throw AppError("API SSE 事件过大") }
    if let data = payload.data(using: .utf8),
       let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
      if hasProviderValue(json["error"]) { throw AppError("API 流报告错误") }
      if let usage = compatibleProviderReportedUsage(json, estimated: estimatedByProvider) {
        reportedUsage = usage
      }
      if let choices = json["choices"] as? [[String: Any]],
         let c0 = choices.first {
        if let delta = c0["delta"] as? [String: Any], hasProviderValue(delta["tool_calls"]) {
          throw AppError("群聊文字 API 不支持自动执行工具")
        }
        if let finish = c0["finish_reason"] as? String, !finish.isEmpty { completed = true }
        let piece = ((c0["delta"] as? [String: Any])?["content"] as? String)
          ?? ((c0["message"] as? [String: Any])?["content"] as? String)
          ?? (c0["text"] as? String)
        if let p = piece, !p.isEmpty {
          acc += p
          if Date().timeIntervalSince(lastEmit) >= 0.16 {
            lastEmit = Date()
            onProgress(acc.trimmingCharacters(in: .whitespacesAndNewlines))
          }
        }
      }
    } else {
      throw AppError("API SSE JSON 无效")
    }
    return false
  }
  for try await byte in bytes {
    try Task.checkCancellation()
    receivedBytes += 1
    guard receivedBytes <= 2 * 1024 * 1024 else { throw AppError("API 流超过 2 MiB") }
    if byte != 10 {
      guard pending.count < 256 * 1024 else { throw AppError("API SSE 事件过大") }
      pending.append(byte)
      continue
    }
    let lineBytes = pending
    pending.removeAll(keepingCapacity: true)
    if try handleSseLine(lineBytes) { break }
  }
  if !pending.isEmpty && !sawDone {
    _ = try handleSseLine(pending)
  }
  guard completed else { throw AppError("API 流未收到完成标记") }
  let finalOut = acc.trimmingCharacters(in: .whitespacesAndNewlines)
  guard !finalOut.isEmpty else { throw AppError("模型 API 未返回有效回复") }
  if let usage = reportedUsage {
    onUsage?(usage)
  } else {
    let estIn = UsageTracker.estimateTokens(systemPrompt + "\n" + userPrompt)
    let estOut = UsageTracker.estimateTokens(finalOut)
    onUsage?(ExternalApiUsage(inputTokens: estIn, outputTokens: estOut, totalTokens: estIn + estOut, exact: false))
  }
  onProgress(finalOut)
  return finalOut
}

func executeLocalCliTurn(
  agent: ExternalAgentRecord,
  fullPrompt: String,
  onProgress: @escaping @Sendable (String) -> Void
) async throws -> String {
  final class ProcBox: @unchecked Sendable {
    private let lock = NSLock()
    private var proc: Process?
    private var cancelled = false

    func attach(_ p: Process) -> Bool {
      lock.lock()
      defer { lock.unlock() }
      if cancelled { return false }
      proc = p
      return true
    }

    func cancel() {
      lock.lock()
      cancelled = true
      let p = proc
      lock.unlock()
      if let p, p.isRunning { p.terminate() }
    }

    var isCancelled: Bool {
      lock.lock()
      defer { lock.unlock() }
      return cancelled
    }
  }
  let box = ProcBox()
  return try await withTaskCancellationHandler {
    try await withCheckedThrowingContinuation { cont in
      DispatchQueue.global(qos: .userInitiated).async {
        let proc = Process()
        let usesPlaceholder = agent.args.contains(where: { $0.contains("{prompt}") })
        let finalArgs = usesPlaceholder ? agent.args.map { $0.replacingOccurrences(of: "{prompt}", with: fullPrompt) } : agent.args
        proc.executableURL = URL(fileURLWithPath: "/usr/bin/env")
        proc.arguments = ["--", agent.command] + finalArgs
        if let wd = agent.workdir, !wd.isEmpty {
          proc.currentDirectoryURL = URL(fileURLWithPath: wd)
        }
        var env = ProcessInfo.processInfo.environment
        let home = NSHomeDirectory()
        let extras = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "\(home)/.local/bin", "\(home)/.npm-global/bin", "\(home)/.cargo/bin"]
        env["PATH"] = ([env["PATH"] ?? ""] + extras).filter { !$0.isEmpty }.joined(separator: ":")
        proc.environment = env

        let outPipe = Pipe()
        let errPipe = Pipe()
        let inPipe = Pipe()
        proc.standardOutput = outPipe
        proc.standardError = errPipe
        if !usesPlaceholder { proc.standardInput = inPipe }

        var stdoutData = Data()
        var stderrData = Data()
        let lock = NSLock()

        let maxCliStdoutBytes = 4 * 1024 * 1024
        outPipe.fileHandleForReading.readabilityHandler = { fh in
          let chunk = fh.availableData
          guard !chunk.isEmpty else { return }
          lock.lock()
          if stdoutData.count < maxCliStdoutBytes {
            let remaining = maxCliStdoutBytes - stdoutData.count
            stdoutData.append(chunk.prefix(remaining))
          }
          let str = String(data: stdoutData, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
          lock.unlock()
          if !str.isEmpty { onProgress(str) }
        }
        errPipe.fileHandleForReading.readabilityHandler = { fh in
          let chunk = fh.availableData
          guard !chunk.isEmpty else { return }
          lock.lock()
          if stderrData.count < 4096 { stderrData.append(chunk) }
          lock.unlock()
        }

        if box.isCancelled {
          outPipe.fileHandleForReading.readabilityHandler = nil
          errPipe.fileHandleForReading.readabilityHandler = nil
          cont.resume(throwing: CancellationError())
          return
        }

        do {
          try proc.run()
        } catch {
          outPipe.fileHandleForReading.readabilityHandler = nil
          errPipe.fileHandleForReading.readabilityHandler = nil
          cont.resume(throwing: AppError("启动本地 CLI「\(agent.command)」失败：\(error.localizedDescription)"))
          return
        }

        if !box.attach(proc) {
          if proc.isRunning { proc.terminate() }
          outPipe.fileHandleForReading.readabilityHandler = nil
          errPipe.fileHandleForReading.readabilityHandler = nil
          cont.resume(throwing: CancellationError())
          return
        }

        if !usesPlaceholder {
          if let d = fullPrompt.data(using: .utf8) { try? inPipe.fileHandleForWriting.write(contentsOf: d) }
          try? inPipe.fileHandleForWriting.close()
        }

        let deadline = DispatchTime.now() + .seconds(120)
        let waitGroup = DispatchGroup()
        waitGroup.enter()
        DispatchQueue.global().async { proc.waitUntilExit(); waitGroup.leave() }
        if waitGroup.wait(timeout: deadline) == .timedOut {
          outPipe.fileHandleForReading.readabilityHandler = nil
          errPipe.fileHandleForReading.readabilityHandler = nil
          proc.terminate()
          cont.resume(throwing: AppError("本地 CLI 执行超时（120 秒）"))
          return
        }
        outPipe.fileHandleForReading.readabilityHandler = nil
        errPipe.fileHandleForReading.readabilityHandler = nil

        if box.isCancelled {
          cont.resume(throwing: CancellationError())
          return
        }

        lock.lock()
        let outText = (String(data: stdoutData, encoding: .utf8) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let errText = (String(data: stderrData, encoding: .utf8) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        lock.unlock()

        if !outText.isEmpty {
          onProgress(outText)
          cont.resume(returning: outText)
        } else {
          let msg = errText.isEmpty ? "本地 CLI 退出码 \(proc.terminationStatus)，未输出有效内容" : String(errText.prefix(240))
          cont.resume(throwing: AppError(msg))
        }
      }
    }
  } onCancel: {
    box.cancel()
  }
}

private final class NoRedirectDelegate: NSObject, URLSessionTaskDelegate {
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

private func escapeJsonStringInner(_ s: String) -> String {
  if let data = try? JSONSerialization.data(withJSONObject: [s]),
     let arr = String(data: data, encoding: .utf8),
     arr.count >= 4 {
    return String(arr.dropFirst(2).dropLast(2))
  }
  return s
    .replacingOccurrences(of: "\\", with: "\\\\")
    .replacingOccurrences(of: "\"", with: "\\\"")
    .replacingOccurrences(of: "\n", with: "\\n")
    .replacingOccurrences(of: "\r", with: "\\r")
}

private func isForbiddenIPv4Bytes(_ o: (UInt8, UInt8, UInt8, UInt8)) -> Bool {
  let (a, b, c, _) = o
  if a == 0 || a == 10 || a == 127 { return true }
  if a == 169 && b == 254 { return true }
  if a == 172 && (16...31).contains(b) { return true }
  if a == 192 && b == 168 { return true }
  if a == 100 && (64...127).contains(b) { return true }
  if a == 198 && (b == 18 || b == 19) { return true }
  if a == 192 && b == 0 && c == 0 { return true }
  if a == 192 && b == 0 && c == 2 { return true }
  if a == 198 && b == 51 && c == 100 { return true }
  if a == 203 && b == 0 && c == 113 { return true }
  if a >= 224 { return true }
  return false
}

private func isForbiddenSockaddr(_ sa: UnsafePointer<sockaddr>) -> Bool {
  let family = Int32(sa.pointee.sa_family)
  if family == AF_INET {
    return sa.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { sin in
      let ip = UInt32(bigEndian: sin.pointee.sin_addr.s_addr)
      let bytes = (
        UInt8((ip >> 24) & 0xff),
        UInt8((ip >> 16) & 0xff),
        UInt8((ip >> 8) & 0xff),
        UInt8(ip & 0xff)
      )
      return isForbiddenIPv4Bytes(bytes)
    }
  }
  if family == AF_INET6 {
    return sa.withMemoryRebound(to: sockaddr_in6.self, capacity: 1) { sin6 in
      var addr = sin6.pointee.sin6_addr
      let bytes = withUnsafeBytes(of: &addr) { Array($0) }
      guard bytes.count == 16 else { return true }
      // Unspecified :: or loopback ::1
      let allZeroPrefix15 = bytes[0..<15].allSatisfy { $0 == 0 }
      if allZeroPrefix15 && (bytes[15] == 0 || bytes[15] == 1) { return true }
      // IPv4-mapped ::ffff:a.b.c.d
      if bytes[0..<10].allSatisfy({ $0 == 0 }) && bytes[10] == 0xff && bytes[11] == 0xff {
        return isForbiddenIPv4Bytes((bytes[12], bytes[13], bytes[14], bytes[15]))
      }
      // NAT64 well-known prefix 64:ff9b::/96
      if bytes[0] == 0x00 && bytes[1] == 0x64 && bytes[2] == 0xff && bytes[3] == 0x9b && bytes[4..<12].allSatisfy({ $0 == 0 }) {
        return isForbiddenIPv4Bytes((bytes[12], bytes[13], bytes[14], bytes[15]))
      }
      // ULA fc00::/7, link-local fe80::/10, multicast ff00::/8
      if (bytes[0] & 0xfe) == 0xfc { return true }
      if bytes[0] == 0xfe && (bytes[1] & 0xc0) == 0x80 { return true }
      if bytes[0] == 0xff { return true }
      return false
    }
  }
  return true
}

private func isForbiddenWebhookHost(_ host: String) -> Bool {
  let h = host.trimmingCharacters(in: CharacterSet(charactersIn: "[]")).trimmingCharacters(in: CharacterSet(charactersIn: ".")).lowercased()
  if h.isEmpty || h == "localhost" || h.hasSuffix(".localhost") || h.hasSuffix(".local") || h.hasSuffix(".internal") {
    return true
  }
  // Check numeric IP literals via inet_pton first
  var v4 = in_addr()
  if inet_pton(AF_INET, h, &v4) == 1 {
    let ip = UInt32(bigEndian: v4.s_addr)
    return isForbiddenIPv4Bytes((UInt8((ip >> 24) & 0xff), UInt8((ip >> 16) & 0xff), UInt8((ip >> 8) & 0xff), UInt8(ip & 0xff)))
  }
  var v6 = in6_addr()
  if inet_pton(AF_INET6, h, &v6) == 1 {
    var sin6 = sockaddr_in6()
    sin6.sin6_family = sa_family_t(AF_INET6)
    sin6.sin6_addr = v6
    return withUnsafePointer(to: &sin6) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { isForbiddenSockaddr($0) }
    }
  }
  return false
}

private func validateResolvedWebhookHost(_ host: String, port: Int) throws {
  let cleanHost = host.trimmingCharacters(in: CharacterSet(charactersIn: "[]")).trimmingCharacters(in: CharacterSet(charactersIn: ".")).lowercased()
  if isForbiddenWebhookHost(cleanHost) {
    throw AppError("出于 SSRF 安全限制，Webhook 仅允许公网 HTTPS 地址")
  }
  var hints = addrinfo()
  hints.ai_socktype = SOCK_STREAM
  hints.ai_family = AF_UNSPEC
  var res: UnsafeMutablePointer<addrinfo>?
  let rc = getaddrinfo(cleanHost, String(port), &hints, &res)
  guard rc == 0, let head = res else {
    throw AppError("Webhook 域名解析失败，已拒绝请求")
  }
  defer { freeaddrinfo(head) }
  var resolvedCount = 0
  var cursor: UnsafeMutablePointer<addrinfo>? = head
  while let info = cursor {
    if let sa = info.pointee.ai_addr {
      resolvedCount += 1
      if isForbiddenSockaddr(sa) {
        throw AppError("出于 SSRF 安全限制，Webhook 解析到内网或保留地址，已拒绝请求")
      }
    }
    cursor = info.pointee.ai_next
  }
  if resolvedCount == 0 {
    throw AppError("Webhook 未解析到任何公网地址")
  }
}

func executePluginWebhook(action: PluginWebhookAction, input: String, account: String, url: String) async throws -> String {
  // Reject template placeholders inside the scheme/authority portion of action.url
  guard let templateBase = URL(string: action.url.replacingOccurrences(of: "{{", with: "x").replacingOccurrences(of: "}}", with: "x")),
        templateBase.scheme?.lowercased() == "https",
        let templateHost = templateBase.host,
        !action.url.prefix(while: { $0 != "/" && $0 != "?" && $0 != "#" }).contains("{{") else {
    throw AppError("出于 SSRF 安全限制，Webhook 仅允许固定公网 HTTPS 主机")
  }
  let encodedInput = input.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
  let encodedAccount = account.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
  let encodedUrl = url.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
  let renderedUrlStr = renderMacroTemplate(action.url, input: encodedInput, account: encodedAccount, url: encodedUrl)
  guard let endpoint = URL(string: renderedUrlStr),
        endpoint.scheme?.lowercased() == "https",
        let host = endpoint.host,
        host.lowercased() == templateHost.lowercased() else {
    throw AppError("出于 SSRF 安全限制，Webhook 仅允许公网 HTTPS 地址")
  }
  let port = endpoint.port ?? 443
  try await Task.detached(priority: .userInitiated) {
    try validateResolvedWebhookHost(host, port: port)
  }.value
  var req = URLRequest(url: endpoint)
  req.httpMethod = action.method
  req.timeoutInterval = 30
  for (k, v) in action.headers { req.setValue(v, forHTTPHeaderField: k) }
  if action.method.uppercased() == "POST" {
    if req.value(forHTTPHeaderField: "Content-Type") == nil {
      req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    }
    let bodyStr = renderMacroTemplate(
      action.bodyTemplate,
      input: escapeJsonStringInner(input),
      account: escapeJsonStringInner(account),
      url: escapeJsonStringInner(url)
    )
    req.httpBody = Data(bodyStr.utf8)
  }
  let noRedirect = NoRedirectDelegate()
  let session = URLSession(configuration: .ephemeral, delegate: noRedirect, delegateQueue: nil)
  defer { session.finishTasksAndInvalidate() }
  let (data, resp) = try await session.data(for: req)
  let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
  if (300...399).contains(code) {
    throw AppError("Webhook 返回重定向（HTTP \(code)），出于安全策略禁止自动跟随")
  }
  let text = String(data: data, encoding: .utf8) ?? ""
  guard (200...299).contains(code) else { throw AppError("Webhook HTTP \(code): \(text.prefix(200))") }
  if let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
    for k in ["result", "output", "text", "message"] {
      if let s = obj[k] as? String { return s }
    }
  }
  return text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "Webhook 执行成功" : text.trimmingCharacters(in: .whitespacesAndNewlines)
}
