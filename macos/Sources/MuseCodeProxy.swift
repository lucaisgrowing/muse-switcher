import Foundation
import Network

/// Local loopback OpenAI-compatible forwarding proxy for Muse Code CLI.
/// Binds strictly to 127.0.0.1, injects active provider API Key, supports hot-switching
/// without writing plaintext keys to settings.json, and records exact/estimated token usage.
final class MuseCodeProxyServer: @unchecked Sendable {
  private let lock = NSLock()
  private let queue = DispatchQueue(label: "com.museswitcher.musecode.proxy", qos: .userInitiated)
  private var listener: NWListener?
  private var enabled: Bool = true
  private var running: Bool = false
  private var port: Int = 18421
  private var activeProvider: MuseCodeProviderRecord? = nil
  private var requestsHandled: Int = 0
  private var lastError: String? = nil

  var onUsageRecorded: ((_ provider: MuseCodeProviderRecord, _ model: String, _ usage: ExternalApiUsage) -> Void)?
  var onStatusChanged: (() -> Void)?

  func status() -> MuseCodeProxyStatus {
    lock.lock()
    defer { lock.unlock() }
    return MuseCodeProxyStatus(
      enabled: enabled,
      running: running,
      port: port,
      baseUrl: "http://127.0.0.1:\(port)/v1",
      activeProviderId: activeProvider?.id,
      activeProviderName: activeProvider?.name,
      activeModel: activeProvider?.model.isEmpty == false ? activeProvider?.model : nil,
      requestsHandled: requestsHandled,
      lastError: lastError
    )
  }

  func setActiveProvider(_ provider: MuseCodeProviderRecord?) {
    lock.lock()
    activeProvider = provider
    lock.unlock()
  }

  func configure(enabled: Bool, port: Int, activeProvider: MuseCodeProviderRecord?) {
    let validPort = (1024...65535).contains(port) ? port : 18421
    lock.lock()
    let needRestart = (self.enabled != enabled) || (self.port != validPort) || (enabled && !self.running)
    self.enabled = enabled
    self.port = validPort
    self.activeProvider = activeProvider
    lock.unlock()

    if !enabled {
      stop()
      return
    }
    if needRestart {
      stop()
      start(port: validPort)
    }
  }

  func stop() {
    lock.lock()
    let l = listener
    listener = nil
    running = false
    lock.unlock()
    l?.cancel()
  }

  private func start(port requestedPort: Int) {
    do {
      let params = NWParameters.tcp
      params.allowLocalEndpointReuse = true
      guard let nwPort = NWEndpoint.Port(rawValue: UInt16(requestedPort)) else {
        throw AppError("代理端口无效")
      }
      params.requiredLocalEndpoint = NWEndpoint.hostPort(host: .ipv4(.loopback), port: nwPort)
      let l = try NWListener(using: params)
      l.stateUpdateHandler = { [weak self] state in
        guard let self else { return }
        switch state {
        case .ready:
          self.lock.lock()
          if let actual = l.port?.rawValue { self.port = Int(actual) }
          self.running = true
          self.lastError = nil
          self.lock.unlock()
          self.onStatusChanged?()
        case .failed(let err):
          self.lock.lock()
          self.running = false
          self.lastError = err.localizedDescription
          self.lock.unlock()
          self.onStatusChanged?()
        case .cancelled:
          self.lock.lock()
          self.running = false
          self.lock.unlock()
        default:
          break
        }
      }
      l.newConnectionHandler = { [weak self] conn in
        self?.handleConnection(conn)
      }
      lock.lock()
      self.listener = l
      lock.unlock()
      l.start(queue: queue)
    } catch {
      lock.lock()
      self.running = false
      self.lastError = error.localizedDescription
      lock.unlock()
      onStatusChanged?()
    }
  }

  private func handleConnection(_ conn: NWConnection) {
    conn.start(queue: queue)
    readHttpRequest(conn: conn, buffer: Data()) { [weak self] req in
      guard let self, let req else {
        conn.cancel()
        return
      }
      Task.detached { [weak self] in
        guard let self else { conn.cancel(); return }
        await self.forwardRequest(req, on: conn)
      }
    }
  }

  private struct ParsedHttpRequest {
    let method: String
    let path: String
    let headers: [String: String]
    let body: Data
  }

  private static let maxRequestHeaderBytes = 64 * 1024
  private static let maxRequestBodyBytes = 20 * 1024 * 1024
  private static let maxResponseBodyBytes = 16 * 1024 * 1024
  private static let maxSseEstimateChars = 256 * 1024

  private func readHttpRequest(
    conn: NWConnection,
    buffer: Data,
    deadline: DispatchTime = .now() + .seconds(30),
    completion: @escaping (ParsedHttpRequest?) -> Void
  ) {
    var done = false
    let timer = DispatchSource.makeTimerSource(queue: queue)
    let finish: (ParsedHttpRequest?) -> Void = { req in
      guard !done else { return }
      done = true
      timer.cancel()
      completion(req)
    }
    timer.schedule(deadline: deadline)
    timer.setEventHandler {
      conn.cancel()
      finish(nil)
    }
    timer.resume()

    conn.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isComplete, error in
      guard let self else { finish(nil); return }
      guard !done else { return }
      timer.cancel()
      var buf = buffer
      if let data, !data.isEmpty {
        if buf.count + data.count > Self.maxRequestHeaderBytes + Self.maxRequestBodyBytes {
          finish(nil)
          return
        }
        buf.append(data)
      }

      if let headerRange = buf.range(of: Data("\r\n\r\n".utf8)) {
        if headerRange.lowerBound > Self.maxRequestHeaderBytes {
          finish(nil)
          return
        }
        let headerData = buf.subdata(in: 0..<headerRange.lowerBound)
        let bodyStart = headerRange.upperBound
        guard let headerStr = String(data: headerData, encoding: .utf8) else {
          finish(nil); return
        }
        let lines = headerStr.components(separatedBy: "\r\n")
        guard let firstLine = lines.first else { finish(nil); return }
        let parts = firstLine.split(separator: " ")
        guard parts.count >= 2 else { finish(nil); return }
        let method = String(parts[0])
        let path = String(parts[1])
        var headers: [String: String] = [:]
        for line in lines.dropFirst() {
          if let idx = line.firstIndex(of: ":") {
            let k = line[..<idx].trimmingCharacters(in: .whitespaces).lowercased()
            let v = line[line.index(after: idx)...].trimmingCharacters(in: .whitespaces)
            headers[k] = v
          }
        }

        let isChunked = (headers["transfer-encoding"] ?? "").lowercased().contains("chunked")
        if isChunked {
          let rawBody = buf.subdata(in: bodyStart..<buf.count)
          switch self.tryDecodeChunked(rawBody) {
          case .complete(let decoded):
            finish(ParsedHttpRequest(method: method, path: path, headers: headers, body: decoded))
            return
          case .invalid:
            finish(nil)
            return
          case .incomplete:
            break
          }
        } else {
          let clRaw = headers["content-length"] ?? "0"
          guard let contentLen = Int(clRaw), contentLen >= 0, contentLen <= Self.maxRequestBodyBytes else {
            finish(nil); return
          }
          let (bodyEnd, overflow) = bodyStart.addingReportingOverflow(contentLen)
          guard !overflow else { finish(nil); return }
          let haveLen = buf.count - bodyStart
          if haveLen >= contentLen {
            let body = contentLen > 0 ? buf.subdata(in: bodyStart..<bodyEnd) : Data()
            finish(ParsedHttpRequest(method: method, path: path, headers: headers, body: body))
            return
          }
        }
      } else if buf.count > Self.maxRequestHeaderBytes {
        finish(nil)
        return
      }

      if error != nil || isComplete || buf.count > Self.maxRequestHeaderBytes + Self.maxRequestBodyBytes {
        finish(nil)
        return
      }
      done = true
      self.readHttpRequest(conn: conn, buffer: buf, deadline: deadline, completion: completion)
    }
  }

  private enum ChunkDecodeResult {
    case complete(Data)
    case incomplete
    case invalid
  }

  private func tryDecodeChunked(_ raw: Data) -> ChunkDecodeResult {
    var out = Data()
    var idx = raw.startIndex
    let crlf = Data("\r\n".utf8)
    while idx < raw.endIndex {
      guard let lineEnd = raw.range(of: crlf, in: idx..<raw.endIndex) else { return .incomplete }
      guard let sizeStr = String(data: raw.subdata(in: idx..<lineEnd.lowerBound), encoding: .utf8)?
        .split(separator: ";").first?
        .trimmingCharacters(in: .whitespaces),
        !sizeStr.isEmpty,
        !sizeStr.hasPrefix("-"),
        !sizeStr.hasPrefix("+"),
        let size = Int(sizeStr, radix: 16),
        size >= 0 else { return .invalid }
      if size > Self.maxRequestBodyBytes || out.count > Self.maxRequestBodyBytes - size {
        return .invalid
      }
      idx = lineEnd.upperBound
      if size == 0 {
        let (endWithCrlf, ov0) = idx.addingReportingOverflow(2)
        guard !ov0 else { return .invalid }
        if raw.endIndex >= endWithCrlf { return .complete(out) }
        return .incomplete
      }
      let (chunkEnd, ov1) = idx.addingReportingOverflow(size)
      guard !ov1 else { return .invalid }
      let (nextIdx, ov2) = chunkEnd.addingReportingOverflow(2)
      guard !ov2 else { return .invalid }
      guard raw.endIndex >= nextIdx else { return .incomplete }
      out.append(raw.subdata(in: idx..<chunkEnd))
      idx = nextIdx
    }
    return .incomplete
  }

  private func sendRaw(_ conn: NWConnection, data: Data) async {
    await withCheckedContinuation { (cont: CheckedContinuation<Void, Never>) in
      conn.send(content: data, completion: .contentProcessed { _ in
        cont.resume()
      })
    }
  }

  private func sendJsonError(_ conn: NWConnection, status: Int, message: String) async {
    let payload: [String: Any] = ["error": ["message": message, "type": "muse_switcher_proxy_error"]]
    let body = (try? JSONSerialization.data(withJSONObject: payload)) ?? Data("{\"error\":\"proxy_error\"}".utf8)
    let head = "HTTP/1.1 \(status) Error\r\nContent-Type: application/json\r\nContent-Length: \(body.count)\r\nConnection: close\r\n\r\n"
    var full = Data(head.utf8)
    full.append(body)
    await sendRaw(conn, data: full)
    conn.cancel()
  }

  private func resolveUpstreamURL(baseUrl: String, requestPath: String) -> URL? {
    let cleanBase = MuseCodeManager.normalizeBaseUrl(baseUrl)
    guard !cleanBase.isEmpty else { return nil }
    var subPath = requestPath
    if subPath.hasPrefix("/v1/") {
      subPath = String(subPath.dropFirst(3))
    } else if subPath == "/v1" {
      subPath = ""
    }
    if cleanBase.hasSuffix("/v1") && requestPath.hasPrefix("/v1") {
      return URL(string: cleanBase + subPath)
    }
    if subPath.isEmpty {
      return URL(string: cleanBase)
    }
    if subPath.hasPrefix("/") {
      return URL(string: cleanBase + subPath)
    }
    return URL(string: cleanBase + "/" + subPath)
  }

  private func isAllowedLoopbackHost(_ rawHost: String?) -> Bool {
    guard let raw = rawHost?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased(), !raw.isEmpty else {
      return true
    }
    let hostOnly: String
    if raw.hasPrefix("[") {
      hostOnly = raw.split(separator: "]").first.map { String($0.dropFirst()) } ?? ""
    } else {
      hostOnly = raw.split(separator: ":").first.map(String.init) ?? ""
    }
    return hostOnly == "127.0.0.1" || hostOnly == "localhost" || hostOnly == "::1"
  }

  private func forwardRequest(_ req: ParsedHttpRequest, on conn: NWConnection) async {
    // Block DNS rebinding and cross-origin browser requests to loopback proxy
    if req.headers["origin"] != nil || !isAllowedLoopbackHost(req.headers["host"]) {
      await sendJsonError(conn, status: 403, message: "Forbidden: loopback CLI requests only")
      return
    }

    if req.path == "/health" || req.path == "/v1/health" {
      let body = Data("{\"ok\":true,\"service\":\"muse-switcher-proxy\"}".utf8)
      let head = "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: \(body.count)\r\nConnection: close\r\n\r\n"
      var full = Data(head.utf8)
      full.append(body)
      await sendRaw(conn, data: full)
      conn.cancel()
      return
    }

    let provider = lock.withLock { activeProvider }

    guard let provider else {
      await sendJsonError(conn, status: 503, message: "Muse Switcher 本地代理未选定激活的第三方供应商，请先在 Muse Code 标签页启用一个供应商。")
      return
    }

    guard let targetURL = resolveUpstreamURL(baseUrl: provider.baseUrl, requestPath: req.path) else {
      await sendJsonError(conn, status: 500, message: "上游 Base URL 无效：\(provider.baseUrl)")
      return
    }

    let isChatOrComp = req.method.uppercased() == "POST" && (
      req.path.contains("/chat/completions") ||
      req.path.contains("/responses") ||
      req.path.contains("/completions")
    )

    var requestedModel = provider.model
    var isStreamRequest = false
    var injectedStreamOptions = false
    var bodyToSend = req.body
    var estimatedInputChars = ""

    if isChatOrComp,
       var json = (try? JSONSerialization.jsonObject(with: req.body)) as? [String: Any] {
      if let m = json["model"] as? String, !m.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
        requestedModel = m.trimmingCharacters(in: .whitespacesAndNewlines)
      } else if !provider.model.isEmpty {
        json["model"] = provider.model
      }
      if let s = json["stream"] as? Bool { isStreamRequest = s }
      if let msgs = json["messages"] as? [[String: Any]] {
        estimatedInputChars = msgs.compactMap { $0["content"] as? String }.joined(separator: "\n")
      } else if let inp = json["input"] as? String {
        estimatedInputChars = inp
      } else if let pr = json["prompt"] as? String {
        estimatedInputChars = pr
      }
      if isStreamRequest && req.path.contains("/chat/completions") && json["stream_options"] == nil {
        json["stream_options"] = ["include_usage": true]
        if let encoded = try? JSONSerialization.data(withJSONObject: json) {
          bodyToSend = encoded
          injectedStreamOptions = true
        }
      }
    }

    func buildUpstreamReq(body: Data) -> URLRequest {
      var ureq = URLRequest(url: targetURL)
      ureq.httpMethod = req.method
      ureq.timeoutInterval = 300
      for (k, v) in req.headers {
        if ["host", "authorization", "content-length", "connection", "transfer-encoding", "accept-encoding"].contains(k) {
          continue
        }
        ureq.setValue(v, forHTTPHeaderField: k)
      }
      ureq.setValue("identity", forHTTPHeaderField: "Accept-Encoding")
      if provider.authMode != "none" {
        let key = provider.apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
        if !key.isEmpty {
          ureq.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization")
        } else if let incomingAuth = req.headers["authorization"], !incomingAuth.isEmpty {
          ureq.setValue(incomingAuth, forHTTPHeaderField: "Authorization")
        }
      }
      if !body.isEmpty {
        ureq.httpBody = body
      }
      return ureq
    }

    do {
      var ureq = buildUpstreamReq(body: bodyToSend)
      var (bytes, response) = try await URLSession.shared.bytes(for: ureq)
      var httpResp = response as? HTTPURLResponse
      var status = httpResp?.statusCode ?? 502

      // If upstream rejected our injected stream_options, transparently retry once with original body.
      if status == 400 && injectedStreamOptions {
        var errPeek = ""
        for try await line in bytes.lines {
          errPeek += line
          if errPeek.count > 512 { break }
        }
        if errPeek.lowercased().contains("stream_options") {
          ureq = buildUpstreamReq(body: req.body)
          let retry = try await URLSession.shared.bytes(for: ureq)
          bytes = retry.0
          response = retry.1
          httpResp = response as? HTTPURLResponse
          status = httpResp?.statusCode ?? 502
        } else {
          let errData = Data(errPeek.utf8)
          let head = "HTTP/1.1 400 Bad Request\r\nContent-Type: application/json\r\nContent-Length: \(errData.count)\r\nConnection: close\r\n\r\n"
          var full = Data(head.utf8)
          full.append(errData)
          await sendRaw(conn, data: full)
          conn.cancel()
          return
        }
      }

      let ct = httpResp?.value(forHTTPHeaderField: "Content-Type") ?? (isStreamRequest ? "text/event-stream" : "application/json")
      let isEventStream = ct.lowercased().contains("event-stream")

      if isEventStream {
        let head = "HTTP/1.1 \(status) OK\r\nContent-Type: \(ct)\r\nCache-Control: no-cache\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n"
        await sendRaw(conn, data: Data(head.utf8))

        var exactIn: Int64 = 0
        var exactOut: Int64 = 0
        var exactTot: Int64 = 0
        var sawExactUsage = false
        var outputTextAcc = ""
        var resolvedModel = requestedModel

        for try await line in bytes.lines {
          let outLine = line + "\n"
          let chunkData = Data(outLine.utf8)
          let chunkFrame = Data(String(format: "%x\r\n", chunkData.count).utf8) + chunkData + Data("\r\n".utf8)
          await sendRaw(conn, data: chunkFrame)

          let trimmed = line.trimmingCharacters(in: .whitespaces)
          if trimmed.hasPrefix("data:") {
            let payload = String(trimmed.dropFirst(5)).trimmingCharacters(in: .whitespaces)
            if !payload.isEmpty && payload != "[DONE]",
               let pData = payload.data(using: .utf8),
               let obj = try? JSONSerialization.jsonObject(with: pData) as? [String: Any] {
              if let m = obj["model"] as? String, !m.isEmpty { resolvedModel = m }
              if let u = obj["usage"] as? [String: Any] {
                let pTok = (u["prompt_tokens"] as? NSNumber)?.int64Value ?? (u["input_tokens"] as? NSNumber)?.int64Value ?? 0
                let cTok = (u["completion_tokens"] as? NSNumber)?.int64Value ?? (u["output_tokens"] as? NSNumber)?.int64Value ?? 0
                let tTok = (u["total_tokens"] as? NSNumber)?.int64Value ?? (pTok + cTok)
                if tTok > 0 || pTok > 0 || cTok > 0 {
                  exactIn = pTok; exactOut = cTok; exactTot = max(pTok + cTok, tTok)
                  sawExactUsage = true
                }
              }
              if let choices = obj["choices"] as? [[String: Any]],
                 let delta = choices.first?["delta"] as? [String: Any],
                 let content = delta["content"] as? String {
                if outputTextAcc.count < Self.maxSseEstimateChars {
                  outputTextAcc += content.prefix(Self.maxSseEstimateChars - outputTextAcc.count)
                }
              }
            }
          }
        }
        await sendRaw(conn, data: Data("0\r\n\r\n".utf8))
        conn.cancel()

        if (200...299).contains(status) && isChatOrComp {
          let usage: ExternalApiUsage
          if sawExactUsage {
            usage = ExternalApiUsage(inputTokens: exactIn, outputTokens: exactOut, totalTokens: exactTot, exact: true)
          } else {
            let estIn = UsageTracker.estimateTokens(estimatedInputChars)
            let estOut = UsageTracker.estimateTokens(outputTextAcc)
            usage = ExternalApiUsage(inputTokens: estIn, outputTokens: estOut, totalTokens: estIn + estOut, exact: false)
          }
          lock.withLock { requestsHandled += 1; lastError = nil }
          onUsageRecorded?(provider, resolvedModel, usage)
        }
      } else {
        var respData = Data()
        respData.reserveCapacity(min(65536, max(0, Int(httpResp?.expectedContentLength ?? 0))))
        for try await byte in bytes {
          if respData.count >= Self.maxResponseBodyBytes {
            await sendJsonError(conn, status: 502, message: "上游响应体超过 16MB 安全上限")
            return
          }
          respData.append(byte)
        }
        let head = "HTTP/1.1 \(status) OK\r\nContent-Type: \(ct)\r\nContent-Length: \(respData.count)\r\nConnection: close\r\n\r\n"
        var full = Data(head.utf8)
        full.append(respData)
        await sendRaw(conn, data: full)
        conn.cancel()

        if (200...299).contains(status) && isChatOrComp {
          var resolvedModel = requestedModel
          var usage: ExternalApiUsage? = nil
          if let obj = try? JSONSerialization.jsonObject(with: respData) as? [String: Any] {
            if let m = obj["model"] as? String, !m.isEmpty { resolvedModel = m }
            if let u = obj["usage"] as? [String: Any] {
              let pTok = (u["prompt_tokens"] as? NSNumber)?.int64Value ?? (u["input_tokens"] as? NSNumber)?.int64Value ?? 0
              let cTok = (u["completion_tokens"] as? NSNumber)?.int64Value ?? (u["output_tokens"] as? NSNumber)?.int64Value ?? 0
              let tTok = (u["total_tokens"] as? NSNumber)?.int64Value ?? (pTok + cTok)
              if tTok > 0 || pTok > 0 || cTok > 0 {
                usage = ExternalApiUsage(inputTokens: pTok, outputTokens: cTok, totalTokens: max(pTok + cTok, tTok), exact: true)
              }
            }
            if usage == nil {
              var outText = ""
              if let choices = obj["choices"] as? [[String: Any]],
                 let msg = choices.first?["message"] as? [String: Any],
                 let content = msg["content"] as? String {
                outText = content
              }
              let estIn = UsageTracker.estimateTokens(estimatedInputChars)
              let estOut = UsageTracker.estimateTokens(outText)
              usage = ExternalApiUsage(inputTokens: estIn, outputTokens: estOut, totalTokens: estIn + estOut, exact: false)
            }
          }
          if let usage {
            lock.withLock { requestsHandled += 1; lastError = nil }
            onUsageRecorded?(provider, resolvedModel, usage)
          }
        }
      }
    } catch {
      lock.withLock { lastError = error.localizedDescription }
      await sendJsonError(conn, status: 502, message: "上游请求失败：\(error.localizedDescription)")
    }
  }
}
