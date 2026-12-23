import Foundation
import Network

/// Opt-in local loopback MCP Streamable HTTP gateway (127.0.0.1:18422).
/// Allows local developer tools (Claude Code, Cursor, Codex, etc.) to query
/// signed-in Muse accounts, dispatch prompts, and read latest outputs securely
/// with Bearer token authentication.
final class McpGatewayServer: @unchecked Sendable {
  private let lock = NSLock()
  private let queue = DispatchQueue(label: "com.museswitcher.mcp.gateway", qos: .userInitiated)
  private var listener: NWListener?
  private var enabled: Bool = false
  private var running: Bool = false
  private var port: Int = 18422
  private var token: String = McpGatewayServer.generateToken()
  private var requestsHandled: Int = 0
  private var lastError: String? = nil

  var onToolCall: ((_ name: String, _ arguments: [String: Any]) async -> [String: Any])?
  var onStatusChanged: (() -> Void)?

  static func generateToken() -> String {
    var bytes = [UInt8](repeating: 0, count: 16)
    let status = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
    if status == errSecSuccess {
      return bytes.map { String(format: "%02x", $0) }.joined()
    }
    return UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()
  }

  func status() -> [String: Any] {
    lock.lock()
    defer { lock.unlock() }
    var obj: [String: Any] = [
      "enabled": enabled,
      "running": running,
      "port": port,
      "endpointUrl": "http://127.0.0.1:\(port)/mcp",
      "token": token,
      "requestsHandled": requestsHandled
    ]
    if let err = lastError { obj["lastError"] = err }
    return obj
  }

  func currentToken() -> String {
    lock.lock()
    defer { lock.unlock() }
    return token
  }

  func rotateToken() -> String {
    let next = Self.generateToken()
    lock.lock()
    token = next
    lock.unlock()
    onStatusChanged?()
    return next
  }

  func configure(enabled: Bool, port: Int, token: String? = nil) {
    let validPort = (1024...65535).contains(port) ? port : 18422
    lock.lock()
    if let t = token?.trimmingCharacters(in: .whitespacesAndNewlines), t.count >= 12 {
      self.token = t
    }
    let needRestart = (self.enabled != enabled) || (self.port != validPort) || (enabled && !self.running)
    self.enabled = enabled
    self.port = validPort
    lock.unlock()

    if !enabled {
      stop()
      return
    }
    if needRestart {
      restart(port: validPort)
    }
  }

  func stop() {
    lock.lock()
    let l = listener
    listener = nil
    running = false
    lastError = nil
    lock.unlock()
    l?.cancel()
    onStatusChanged?()
  }

  private func restart(port: Int) {
    stop()
    do {
      guard let nwPort = NWEndpoint.Port(rawValue: UInt16(port)) else {
        setError("无效端口: \(port)")
        return
      }
      let params = NWParameters.tcp
      params.allowLocalEndpointReuse = true
      params.requiredLocalEndpoint = NWEndpoint.hostPort(host: .ipv4(.loopback), port: nwPort)
      let l = try NWListener(using: params)
      l.stateUpdateHandler = { [weak self, weak l] state in
        guard let self, let l else { return }
        switch state {
        case .ready:
          self.lock.lock()
          let isCurrent = (self.listener === l)
          if isCurrent {
            self.running = true
            self.lastError = nil
          }
          self.lock.unlock()
          if isCurrent { self.onStatusChanged?() }
        case .failed(let err):
          self.lock.lock()
          let isCurrent = (self.listener === l)
          if isCurrent {
            self.running = false
            self.lastError = err.localizedDescription
          }
          self.lock.unlock()
          if isCurrent { self.onStatusChanged?() }
        case .cancelled:
          self.lock.lock()
          let isCurrent = (self.listener === l)
          if isCurrent {
            self.running = false
          }
          self.lock.unlock()
          if isCurrent { self.onStatusChanged?() }
        default:
          break
        }
      }
      l.newConnectionHandler = { [weak self] conn in
        self?.handleConnection(conn)
      }
      lock.lock()
      listener = l
      lock.unlock()
      l.start(queue: queue)
    } catch {
      setError(error.localizedDescription)
    }
  }

  private func setError(_ msg: String) {
    lock.lock()
    running = false
    lastError = msg
    lock.unlock()
    onStatusChanged?()
  }

  private func constantTimeEqual(_ a: String, _ b: String) -> Bool {
    let ab = Array(a.utf8)
    let bb = Array(b.utf8)
    guard ab.count == bb.count, !ab.isEmpty else { return false }
    var diff: UInt8 = 0
    for i in 0..<ab.count { diff |= ab[i] ^ bb[i] }
    return diff == 0
  }

  private func handleConnection(_ conn: NWConnection) {
    conn.start(queue: queue)
    readHttpRequest(conn: conn, buffer: Data())
  }

  private func readHttpRequest(conn: NWConnection, buffer: Data) {
    conn.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isComplete, error in
      guard let self else { conn.cancel(); return }
      if error != nil { conn.cancel(); return }
      var buf = buffer
      if let data { buf.append(data) }
      if buf.count > 2 * 1024 * 1024 {
        self.sendJson(conn, status: "413 Payload Too Large", body: ["error": "payload too large"])
        return
      }
      let sep = Data("\r\n\r\n".utf8)
      if let range = buf.range(of: sep) {
        let headData = buf[..<range.lowerBound]
        let bodyStart = range.upperBound
        let headStr = String(data: headData, encoding: .utf8) ?? ""
        var contentLength: Int? = nil
        var isChunked = false
        for line in headStr.split(separator: "\r\n").dropFirst() {
          if let idx = line.firstIndex(of: ":") {
            let k = line[..<idx].trimmingCharacters(in: .whitespaces).lowercased()
            let v = line[line.index(after: idx)...].trimmingCharacters(in: .whitespaces)
            if k == "content-length" {
              contentLength = Int(v) ?? 0
            } else if k == "transfer-encoding" && v.lowercased().contains("chunked") {
              isChunked = true
            }
          }
        }
        if let cl = contentLength, cl > 2 * 1024 * 1024 {
          self.sendJson(conn, status: "413 Payload Too Large", body: ["error": "payload too large"])
          return
        }
        let bodyBytes = Data(buf[bodyStart...])
        if isChunked {
          if let decoded = Self.decodeChunkedBody(bodyBytes) {
            Task { await self.processRequest(conn: conn, headStr: headStr, bodyData: decoded) }
            return
          }
          if isComplete {
            self.sendJson(conn, status: "400 Bad Request", body: ["error": "incomplete chunked body"])
            return
          }
        } else {
          let expectedLen = max(0, contentLength ?? 0)
          if bodyBytes.count >= expectedLen || isComplete {
            let bodyData = Data(bodyBytes.prefix(expectedLen))
            Task {
              await self.processRequest(conn: conn, headStr: headStr, bodyData: bodyData)
            }
            return
          }
        }
      }
      if isComplete {
        conn.cancel()
        return
      }
      self.readHttpRequest(conn: conn, buffer: buf)
    }
  }

  private static func decodeChunkedBody(_ data: Data) -> Data? {
    var out = Data()
    var idx = data.startIndex
    let crlf = Data("\r\n".utf8)
    while idx < data.endIndex {
      guard let lineEnd = data.range(of: crlf, in: idx..<data.endIndex) else { return nil }
      let sizeLine = String(data: data[idx..<lineEnd.lowerBound], encoding: .ascii)?
        .split(separator: ";").first?
        .trimmingCharacters(in: .whitespaces) ?? ""
      guard let chunkSize = Int(sizeLine, radix: 16), chunkSize >= 0 else { return nil }
      idx = lineEnd.upperBound
      if chunkSize == 0 {
        return out
      }
      guard data.distance(from: idx, to: data.endIndex) >= chunkSize + 2 else { return nil }
      let chunkEnd = data.index(idx, offsetBy: chunkSize)
      out.append(data[idx..<chunkEnd])
      if out.count > 2 * 1024 * 1024 { return nil }
      idx = data.index(chunkEnd, offsetBy: 2)
    }
    return nil
  }

  private func incrementRequestsHandled() {
    lock.lock()
    requestsHandled += 1
    lock.unlock()
  }

  private func processRequest(conn: NWConnection, headStr: String, bodyData: Data) async {
    let lines = headStr.split(separator: "\r\n", omittingEmptySubsequences: false)
    guard let reqLine = lines.first else {
      sendJson(conn, status: "400 Bad Request", body: ["error": "bad request"])
      return
    }
    let parts = reqLine.split(separator: " ")
    let method = parts.count > 0 ? String(parts[0]).uppercased() : ""
    let path = parts.count > 1 ? String(parts[1]).split(separator: "?").first.map(String.init) ?? "/" : "/"

    if path == "/health" && method == "GET" {
      sendJson(conn, status: "200 OK", body: ["ok": true])
      return
    }

    var authHeader = ""
    for line in lines.dropFirst() {
      if let idx = line.firstIndex(of: ":") {
        let k = line[..<idx].trimmingCharacters(in: .whitespaces).lowercased()
        if k == "authorization" {
          authHeader = line[line.index(after: idx)...].trimmingCharacters(in: .whitespaces)
        }
      }
    }
    let expected = "Bearer \(currentToken())"
    guard constantTimeEqual(authHeader, expected) else {
      sendJson(conn, status: "401 Unauthorized", body: ["error": "unauthorized"])
      return
    }

    guard path == "/mcp" && method == "POST" else {
      sendJson(conn, status: "404 Not Found", body: ["error": "not found"])
      return
    }

    guard let rpc = (try? JSONSerialization.jsonObject(with: bodyData)) as? [String: Any] else {
      sendJson(conn, status: "400 Bad Request", body: [
        "jsonrpc": "2.0",
        "id": NSNull(),
        "error": ["code": -32700, "message": "Parse error"]
      ])
      return
    }

    incrementRequestsHandled()

    let rpcId = rpc["id"] ?? NSNull()
    let rpcMethod = (rpc["method"] as? String) ?? ""
    let params = (rpc["params"] as? [String: Any]) ?? [:]

    switch rpcMethod {
    case "initialize":
      sendJson(conn, status: "200 OK", body: [
        "jsonrpc": "2.0",
        "id": rpcId,
        "result": [
          "protocolVersion": "2024-11-05",
          "capabilities": ["tools": [:]],
          "serverInfo": ["name": "muse-switcher-mcp-gateway", "version": "1.0.0"]
        ]
      ])
    case "notifications/initialized":
      sendEmpty(conn, status: "202 Accepted")
    case "ping":
      sendJson(conn, status: "200 OK", body: ["jsonrpc": "2.0", "id": rpcId, "result": [:]])
    case "tools/list":
      sendJson(conn, status: "200 OK", body: [
        "jsonrpc": "2.0",
        "id": rpcId,
        "result": ["tools": Self.toolDefinitions()]
      ])
    case "tools/call":
      let toolName = (params["name"] as? String) ?? ""
      let toolArgs = (params["arguments"] as? [String: Any]) ?? [:]
      guard let handler = onToolCall else {
        sendJson(conn, status: "200 OK", body: [
          "jsonrpc": "2.0",
          "id": rpcId,
          "error": ["code": -32603, "message": "Gateway handler unavailable"]
        ])
        return
      }
      let out = await handler(toolName, toolArgs)
      let jsonText = (try? JSONSerialization.data(withJSONObject: out, options: [.prettyPrinted]))
        .flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
      sendJson(conn, status: "200 OK", body: [
        "jsonrpc": "2.0",
        "id": rpcId,
        "result": [
          "content": [["type": "text", "text": jsonText]],
          "isError": (out["ok"] as? Bool) == false
        ]
      ])
    default:
      sendJson(conn, status: "200 OK", body: [
        "jsonrpc": "2.0",
        "id": rpcId,
        "error": ["code": -32601, "message": "Method not found: \(rpcMethod)"]
      ])
    }
  }

  static func toolDefinitions() -> [[String: Any]] {
    return [
      [
        "name": "muse_list_accounts",
        "description": "List signed-in Meta Muse accounts in Muse Switcher with remaining quota and current status.",
        "inputSchema": ["type": "object", "properties": [:]]
      ],
      [
        "name": "muse_send_prompt",
        "description": "Send a prompt to a Muse account container (auto-picks highest remaining quota account if accountId is omitted).",
        "inputSchema": [
          "type": "object",
          "properties": [
            "prompt": ["type": "string", "description": "Prompt text to send to Muse."],
            "accountId": ["type": "string", "description": "Optional target account ID."],
            "autoSubmit": ["type": "boolean", "description": "Whether to submit immediately (default true)."]
          ],
          "required": ["prompt"]
        ]
      ],
      [
        "name": "muse_read_latest_output",
        "description": "Read the latest Muse assistant reply text and generated media URLs from a warm account container.",
        "inputSchema": [
          "type": "object",
          "properties": [
            "accountId": ["type": "string", "description": "Target account ID (defaults to active account)."]
          ]
        ]
      ],
      [
        "name": "muse_switch_account",
        "description": "Switch the active foreground account in Muse Switcher.",
        "inputSchema": [
          "type": "object",
          "properties": [
            "accountId": ["type": "string", "description": "Target account ID to activate."]
          ],
          "required": ["accountId"]
        ]
      ],
      [
        "name": "muse_upload_file",
        "description": "Upload a local file (inside a configured Local Bridge whitelisted directory, max 20 MB) into a Muse account's chat composer, optionally with a prompt.",
        "inputSchema": [
          "type": "object",
          "properties": [
            "filePath": ["type": "string", "description": "Absolute local path to the file inside a whitelisted Local Bridge directory."],
            "accountId": ["type": "string", "description": "Optional target account ID (defaults to active or highest remaining quota account)."],
            "prompt": ["type": "string", "description": "Optional prompt text to send along with the file."],
            "autoSubmit": ["type": "boolean", "description": "Whether to submit automatically after attaching (default true when prompt is provided, else false)."]
          ],
          "required": ["filePath"]
        ]
      ],
      [
        "name": "muse_download_media",
        "description": "Download full-resolution original images (.webp/.png) and videos (.mp4) from the latest Muse reply via Muse's native Save menu (with direct-URL fallback), and return the saved local file paths.",
        "inputSchema": [
          "type": "object",
          "properties": [
            "accountId": ["type": "string", "description": "Target account ID (defaults to active account)."],
            "triggerDownload": ["type": "boolean", "description": "Whether to trigger download into the configured download directory (default true)."],
            "preferOriginal": ["type": "boolean", "description": "Prefer triggering Muse's native 'More options -> Save' menu for full-res original images/videos (default true)."],
            "waitSeconds": ["type": "integer", "description": "Max seconds to wait for downloads to finish and return savedFiles paths (1-30, default 12)."],
            "maxItems": ["type": "integer", "description": "Maximum media items to download (1-8, default 4)."]
          ]
        ]
      ],
      [
        "name": "muse_warmup_account",
        "description": "Pre-warm one or all signed-in Muse account containers in the background so subsequent calls or external connectors (e.g. MuseLink) respond without cold-start delay.",
        "inputSchema": [
          "type": "object",
          "properties": [
            "accountId": ["type": "string", "description": "Optional specific account ID to warm up."],
            "all": ["type": "boolean", "description": "If true (or accountId omitted), warm up all signed-in accounts."]
          ]
        ]
      ]
    ]
  }

  private func sendEmpty(_ conn: NWConnection, status: String) {
    let head = "HTTP/1.1 \(status)\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
    conn.send(content: Data(head.utf8), completion: .contentProcessed { _ in conn.cancel() })
  }

  private func sendJson(_ conn: NWConnection, status: String, body: [String: Any]) {
    let payload = (try? JSONSerialization.data(withJSONObject: body)) ?? Data("{}".utf8)
    let head = "HTTP/1.1 \(status)\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: \(payload.count)\r\nConnection: close\r\n\r\n"
    var full = Data(head.utf8)
    full.append(payload)
    conn.send(content: full, completion: .contentProcessed { _ in conn.cancel() })
  }
}
