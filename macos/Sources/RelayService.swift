import CryptoKit
import Darwin
import Foundation
import Network

/// Built-in LAN HTTP server (hosting mobile PWA + `/api/rpc`) and optional
/// remote E2EE WebSocket Relay client (Cloudflare Worker / custom WSS).
final class RelayService: @unchecked Sendable {
  typealias RpcHandler = @MainActor (_ method: String, _ params: [String: Any]) async -> (ok: Bool, data: Any?, error: String?)
  typealias StateChangeHandler = @MainActor (_ state: RelayState) -> Void

  private let queue = DispatchQueue(label: "com.lucaisgrowing.muse-switcher.relay", qos: .userInitiated)
  private var listener: NWListener?
  private var lanRestartTimer: DispatchSourceTimer?
  private var pathMonitor: NWPathMonitor?
  private var lastPathSatisfied: Bool = true
  private var lastPathSignature: String = ""
  private var config = RelayConfig()
  private var state = RelayState.idle()
  private let rpcHandler: RpcHandler
  private let onStateChange: StateChangeHandler
  private let mobileDistDir: URL

  // Remote WSS E2EE client state
  private var wsSession: URLSession?
  private var wsTask: URLSessionWebSocketTask?
  private var wsPingTimer: DispatchSourceTimer?
  private var wsReconnectTimer: DispatchSourceTimer?
  private var wsWakeTimer: DispatchSourceTimer?
  private var wsActiveGen: Int = 0
  private var wsLastRecvAtMs: Int64 = 0
  private var wsDisconnectHandledGen: Int = -1
  private var isSystemSleeping: Bool = false
  private var wsUsingLegacyV1Worker: Bool = false
  private var seenE2eeReplayKeys: [String: Int64] = [:]

  init(
    mobileDistDir: URL,
    rpcHandler: @escaping RpcHandler,
    onStateChange: @escaping StateChangeHandler
  ) {
    self.mobileDistDir = mobileDistDir
    self.rpcHandler = rpcHandler
    self.onStateChange = onStateChange
  }

  func currentState() -> RelayState {
    queue.sync { state }
  }

  func applyConfig(_ newConfig: RelayConfig) {
    queue.async { [weak self] in
      guard let self else { return }
      self.stopLocked()
      self.config = newConfig
      self.state = RelayState.idle(port: newConfig.port)
      guard newConfig.enabled else {
        self.publishStateLocked()
        return
      }
      self.startPathMonitorLocked()
      self.startLanServerLocked()
      if !newConfig.relayUrl.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
        self.startRemoteWsLocked()
      }
      self.publishStateLocked()
    }
  }

  func stop() {
    queue.async { [weak self] in
      guard let self else { return }
      self.stopLocked()
      self.state = RelayState.idle(port: self.config.port)
      self.publishStateLocked()
    }
  }

  /// Called when macOS is about to sleep (e.g. laptop lid closed): cleanly close the remote WS
  /// so Cloudflare Worker drops the host immediately instead of leaving a half-open zombie socket.
  func handleSystemSleep() {
    queue.async { [weak self] in
      guard let self, self.config.enabled else { return }
      self.isSystemSleeping = true
      self.wsWakeTimer?.cancel()
      self.wsWakeTimer = nil
      self.tearDownRemoteWsLocked()
      self.state.remoteConnected = false
      self.state.connectedPeers = 0
      self.publishStateLocked()
    }
  }

  /// Called when macOS wakes from sleep (e.g. laptop lid opened): wait briefly for Wi-Fi/DHCP,
  /// revive the LAN listener if needed, refresh LAN IPs, and immediately reconnect the remote WS.
  func handleSystemWake() {
    queue.async { [weak self] in
      guard let self, self.config.enabled else { return }
      self.isSystemSleeping = false
      self.wsWakeTimer?.cancel()
      let timer = DispatchSource.makeTimerSource(queue: self.queue)
      timer.schedule(deadline: .now() + 1.5)
      timer.setEventHandler { [weak self] in
        guard let self, self.config.enabled, !self.isSystemSleeping else { return }
        self.wsWakeTimer = nil
        self.refreshLanAddressesLocked()
        if !self.state.running || self.listener == nil {
          self.restartLanServerLocked()
        }
        if !self.config.relayUrl.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
          self.forceReconnectRemoteWsLocked(delaySeconds: 0.2)
        }
      }
      self.wsWakeTimer = timer
      timer.resume()
    }
  }

  /// Called on screen unlock/wake: only reconnects if LAN listener is down or remote WS is disconnected/stale.
  func ensureConnectedOnScreenWake() {
    queue.async { [weak self] in
      guard let self, self.config.enabled else { return }
      self.isSystemSleeping = false
      self.refreshLanAddressesLocked()
      if !self.state.running || self.listener == nil {
        self.restartLanServerLocked()
      }
      let hasRemote = !self.config.relayUrl.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
      guard hasRemote else { return }
      let stale = self.wsLastRecvAtMs > 0 && (nowMs() - self.wsLastRecvAtMs > 20_000)
      if !self.state.remoteConnected || stale {
        self.forceReconnectRemoteWsLocked(delaySeconds: 0.4)
      }
    }
  }

  private func stopLocked() {
    isSystemSleeping = false
    wsWakeTimer?.cancel()
    wsWakeTimer = nil
    lanRestartTimer?.cancel()
    lanRestartTimer = nil
    pathMonitor?.cancel()
    pathMonitor = nil
    lastPathSignature = ""
    tearDownRemoteWsLocked()
    listener?.stateUpdateHandler = nil
    listener?.newConnectionHandler = nil
    listener?.cancel()
    listener = nil
  }

  private func tearDownRemoteWsLocked() {
    wsActiveGen += 1
    wsPingTimer?.cancel()
    wsPingTimer = nil
    wsReconnectTimer?.cancel()
    wsReconnectTimer = nil
    wsTask?.cancel(with: .normalClosure, reason: nil)
    wsTask = nil
    wsSession?.invalidateAndCancel()
    wsSession = nil
  }

  private func startPathMonitorLocked() {
    pathMonitor?.cancel()
    let mon = NWPathMonitor()
    mon.pathUpdateHandler = { [weak self] path in
      guard let self, self.config.enabled, !self.isSystemSleeping else { return }
      let satisfied = (path.status == .satisfied)
      let ifaces = path.availableInterfaces.map { "\($0.name):\($0.type)" }.joined(separator: ",")
      let ips = Self.discoverLanIPv4Addresses().joined(separator: ",")
      let sig = "\(satisfied)|\(ifaces)|\(ips)"
      let wasSatisfied = self.lastPathSatisfied
      let prevSig = self.lastPathSignature
      self.lastPathSatisfied = satisfied
      self.lastPathSignature = sig

      if !satisfied {
        if self.state.remoteConnected {
          self.tearDownRemoteWsLocked()
          self.state.remoteConnected = false
          self.state.connectedPeers = 0
          self.state.error = "网络已断开，等待网络恢复后自动重连…"
          self.publishStateLocked()
        }
        return
      }

      self.refreshLanAddressesLocked()
      if !self.state.running || self.listener == nil {
        self.restartLanServerLocked()
      }

      let hasRemote = !self.config.relayUrl.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
      guard hasRemote else { return }
      let stale = self.wsLastRecvAtMs > 0 && (nowMs() - self.wsLastRecvAtMs > 12_000)
      let changed = !prevSig.isEmpty && prevSig != sig
      if !wasSatisfied || !self.state.remoteConnected || changed || stale {
        self.forceReconnectRemoteWsLocked(delaySeconds: 0.8)
      }
    }
    mon.start(queue: queue)
    pathMonitor = mon
  }

  private func refreshLanAddressesLocked() {
    let portVal = UInt16(clamping: max(1024, min(65535, config.port)))
    let ips = Self.discoverLanIPv4Addresses()
    let urls = ips.map { "http://\($0):\(portVal)" }
    let nextUrls = urls.isEmpty ? ["http://127.0.0.1:\(portVal)"] : urls
    if state.lanUrls != nextUrls {
      state.lanUrls = nextUrls
      if let primary = nextUrls.first {
        state.pairUrl = "\(primary)/#pair=\(config.token)"
      }
      state.remotePairUrl = buildRemotePairUrlLocked()
      publishStateLocked()
    }
  }

  private func restartLanServerLocked() {
    lanRestartTimer?.cancel()
    lanRestartTimer = nil
    listener?.stateUpdateHandler = nil
    listener?.newConnectionHandler = nil
    listener?.cancel()
    listener = nil
    startLanServerLocked()
  }

  private func publishStateLocked() {
    let snap = state
    let cb = onStateChange
    DispatchQueue.main.async {
      cb(snap)
    }
  }

  // MARK: - LAN IP Discovery

  static func discoverLanIPv4Addresses() -> [String] {
    var ifaddr: UnsafeMutablePointer<ifaddrs>?
    guard getifaddrs(&ifaddr) == 0, let first = ifaddr else { return [] }
    defer { freeifaddrs(ifaddr) }

    var ranked: [(score: Int, ip: String)] = []
    var seen = Set<String>()
    var ptr: UnsafeMutablePointer<ifaddrs>? = first
    while let cur = ptr {
      let flags = Int32(cur.pointee.ifa_flags)
      let isUp = (flags & IFF_UP) != 0
      let isLoop = (flags & IFF_LOOPBACK) != 0
      if isUp && !isLoop, let addr = cur.pointee.ifa_addr, addr.pointee.sa_family == UInt8(AF_INET) {
        var host = [CChar](repeating: 0, count: Int(NI_MAXHOST))
        if getnameinfo(addr, socklen_t(addr.pointee.sa_len), &host, socklen_t(host.count), nil, 0, NI_NUMERICHOST) == 0 {
          let ip = String(cString: host)
          let name = String(cString: cur.pointee.ifa_name)
          if !ip.hasPrefix("169.254.") && !ip.hasPrefix("127.") && !seen.contains(ip) {
            seen.insert(ip)
            var score = 50
            if name == "en0" { score = 100 }
            else if name == "en1" { score = 95 }
            else if ip.hasPrefix("100.") { score = 88 } // Tailscale / CGNAT
            else if ip.hasPrefix("192.168.") { score = 85 }
            else if ip.hasPrefix("10.") { score = 80 }
            else if name.hasPrefix("en") { score = 75 }
            ranked.append((score, ip))
          }
        }
      }
      ptr = cur.pointee.ifa_next
    }
    ranked.sort { $0.score > $1.score }
    return ranked.map { $0.ip }
  }

  private func buildRemotePairUrlLocked() -> String? {
    let rawRelay = config.relayUrl.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !rawRelay.isEmpty else { return nil }
    let base = config.mobileBaseUrl.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
      ? "https://museswitcher.org/mobile/"
      : config.mobileBaseUrl.trimmingCharacters(in: .whitespacesAndNewlines)
    let normBase = base.hasSuffix("/") ? base : (base + "/")
    let encRelay = rawRelay.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? rawRelay
    let encRoom = config.roomId.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? config.roomId
    let encKey = config.e2eeKey.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? config.e2eeKey
    return "\(normBase)#relay=\(encRelay)&room=\(encRoom)&key=\(encKey)"
  }

  // MARK: - LAN HTTP Server (NWListener)

  private func startLanServerLocked() {
    let portVal = UInt16(clamping: max(1024, min(65535, config.port)))
    guard let nwPort = NWEndpoint.Port(rawValue: portVal) else {
      state.error = "端口无效：\(config.port)"
      return
    }
    let params = NWParameters.tcp
    params.allowLocalEndpointReuse = true
    do {
      let nwListener = try NWListener(using: params, on: nwPort)
      self.listener = nwListener

      nwListener.stateUpdateHandler = { [weak self] newState in
        guard let self else { return }
        switch newState {
        case .ready:
          let ips = Self.discoverLanIPv4Addresses()
          let urls = ips.map { "http://\($0):\(portVal)" }
          self.state.running = true
          self.state.port = Int(portVal)
          self.state.lanUrls = urls.isEmpty ? ["http://127.0.0.1:\(portVal)"] : urls
          if let primary = self.state.lanUrls.first {
            self.state.pairUrl = "\(primary)/#pair=\(self.config.token)"
          }
          self.state.remotePairUrl = self.buildRemotePairUrlLocked()
          self.state.error = nil
          self.publishStateLocked()
        case .failed(let err):
          self.state.running = false
          self.state.error = "局域网服务异常（\(err.localizedDescription)），正在自动恢复…"
          self.publishStateLocked()
          self.scheduleLanRestartLocked()
        default:
          break
        }
      }

      nwListener.newConnectionHandler = { [weak self] conn in
        self?.handleHttpConnection(conn)
      }

      nwListener.start(queue: queue)
    } catch {
      state.running = false
      state.error = "无法监听端口 \(portVal)：\(error.localizedDescription)"
      scheduleLanRestartLocked()
    }
  }

  private func scheduleLanRestartLocked() {
    guard config.enabled, !isSystemSleeping else { return }
    lanRestartTimer?.cancel()
    let t = DispatchSource.makeTimerSource(queue: queue)
    t.schedule(deadline: .now() + 3.0)
    t.setEventHandler { [weak self] in
      guard let self, self.config.enabled, !self.isSystemSleeping else { return }
      self.lanRestartTimer = nil
      self.restartLanServerLocked()
    }
    lanRestartTimer = t
    t.resume()
  }

  private func handleHttpConnection(_ conn: NWConnection) {
    conn.start(queue: queue)
    readHttpRequest(conn: conn, buffer: Data())
  }

  private func readHttpRequest(conn: NWConnection, buffer: Data, deadline: DispatchTime = .now() + .seconds(10)) {
    var done = false
    let timer = DispatchSource.makeTimerSource(queue: queue)
    timer.schedule(deadline: deadline)
    timer.setEventHandler {
      guard !done else { return }
      done = true
      conn.cancel()
    }
    timer.resume()

    conn.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isComplete, error in
      guard let self else {
        timer.cancel()
        conn.cancel()
        return
      }
      guard !done else { return }
      timer.cancel()
      var buf = buffer
      if let data, !data.isEmpty {
        buf.append(data)
      }
      let maxRelayHeaderBytes = 64 * 1024
      let maxRelayBodyBytes = 2 * 1024 * 1024
      if buf.count > maxRelayHeaderBytes + maxRelayBodyBytes {
        done = true
        self.sendHttp(conn: conn, status: "413 Payload Too Large", contentType: "text/plain", body: Data("Too large".utf8))
        return
      }

      let sep = Data("\r\n\r\n".utf8)
      if let range = buf.range(of: sep) {
        if range.lowerBound > maxRelayHeaderBytes {
          done = true
          self.sendHttp(conn: conn, status: "431 Request Header Fields Too Large", contentType: "text/plain", body: Data("Header too large".utf8))
          return
        }
        let headerData = buf.subdata(in: 0..<range.lowerBound)
        let bodyStart = range.upperBound
        let headerStr = String(data: headerData, encoding: .utf8) ?? ""
        let lines = headerStr.components(separatedBy: "\r\n")
        var contentLength = 0
        var headers: [String: String] = [:]
        for line in lines.dropFirst() {
          if let idx = line.firstIndex(of: ":") {
            let k = line[..<idx].trimmingCharacters(in: .whitespaces).lowercased()
            let v = line[line.index(after: idx)...].trimmingCharacters(in: .whitespaces)
            headers[k] = v
            if k == "content-length" {
              guard let cl = Int(v), cl >= 0 else {
                done = true
                self.sendHttp(conn: conn, status: "400 Bad Request", contentType: "text/plain", body: Data("Invalid Content-Length".utf8))
                return
              }
              guard cl <= maxRelayBodyBytes else {
                done = true
                self.sendHttp(conn: conn, status: "413 Payload Too Large", contentType: "text/plain", body: Data("Too large".utf8))
                return
              }
              contentLength = cl
            }
          }
        }
        let receivedBody = buf.count - bodyStart
        if receivedBody >= contentLength || isComplete || error != nil {
          done = true
          let reqLine = (lines.first ?? "").split(separator: " ")
          let method = reqLine.count > 0 ? String(reqLine[0]) : "GET"
          let rawTarget = reqLine.count > 1 ? String(reqLine[1]) : "/"
          let path = rawTarget.split(separator: "?", maxSplits: 1).first.map(String.init) ?? "/"
          let (sum, overflow) = bodyStart.addingReportingOverflow(contentLength)
          guard !overflow else {
            self.sendHttp(conn: conn, status: "400 Bad Request", contentType: "text/plain", body: Data("Invalid length".utf8))
            return
          }
          let bodyEnd = min(buf.count, sum)
          let body = contentLength > 0 ? buf.subdata(in: bodyStart..<bodyEnd) : Data()
          self.routeHttpRequest(conn: conn, method: method, path: path, headers: headers, body: body)
          return
        }
      } else if buf.count > maxRelayHeaderBytes {
        done = true
        self.sendHttp(conn: conn, status: "431 Request Header Fields Too Large", contentType: "text/plain", body: Data("Header too large".utf8))
        return
      }

      if isComplete || error != nil {
        done = true
        conn.cancel()
        return
      }
      done = true
      self.readHttpRequest(conn: conn, buffer: buf, deadline: deadline)
    }
  }

  private func constantTimeEquals(_ a: String, _ b: String) -> Bool {
    let ab = Array(a.utf8)
    let bb = Array(b.utf8)
    guard ab.count == bb.count && !ab.isEmpty else { return false }
    var diff: UInt8 = 0
    for i in 0..<ab.count { diff |= ab[i] ^ bb[i] }
    return diff == 0
  }

  private func allowedCorsOrigin(_ rawOrigin: String?) -> String? {
    guard let raw = rawOrigin?.trimmingCharacters(in: .whitespaces), !raw.isEmpty,
          !raw.contains(where: { $0.isNewline || ($0.asciiValue ?? 32) < 32 || $0.asciiValue == 127 }),
          let u = URL(string: raw),
          let scheme = u.scheme?.lowercased(), (scheme == "http" || scheme == "https"),
          let host = u.host?.lowercased(), !host.isEmpty else { return nil }
    let canonical = u.port != nil ? "\(scheme)://\(host):\(u.port!)" : "\(scheme)://\(host)"
    if host == "museswitcher.org"
      || host == "www.museswitcher.org"
      || host == "lucaisgrowing.github.io"
      || host == "localhost"
      || host == "127.0.0.1"
    {
      return canonical
    }
    let parts = host.split(separator: ".").compactMap { Int($0) }
    if parts.count == 4 && parts.allSatisfy({ $0 >= 0 && $0 <= 255 }) && parts.map(String.init).joined(separator: ".") == host {
      let (a, b) = (parts[0], parts[1])
      if a == 10 || a == 127 || (a == 192 && b == 168) || (a == 172 && (16...31).contains(b)) || (a == 100 && (64...127).contains(b)) {
        return canonical
      }
    }
    return nil
  }

  private func routeHttpRequest(
    conn: NWConnection,
    method: String,
    path: String,
    headers: [String: String],
    body: Data
  ) {
    let corsOrigin = allowedCorsOrigin(headers["origin"])

    if method == "OPTIONS" {
      sendHttp(conn: conn, status: "204 No Content", contentType: "text/plain", body: Data(), corsOrigin: corsOrigin)
      return
    }

    if path == "/api/health" {
      let json = Data("{\"ok\":true,\"service\":\"muse-switcher-lan\"}".utf8)
      sendHttp(conn: conn, status: "200 OK", contentType: "application/json; charset=utf-8", body: json, corsOrigin: corsOrigin)
      return
    }

    if path == "/api/rpc" && method == "POST" {
      let auth = headers["authorization"] ?? ""
      let expected = "Bearer \(config.token)"
      guard constantTimeEquals(auth, expected) else {
        let errJson = Data("{\"ok\":false,\"error\":\"未授权或配对令牌已重置\"}".utf8)
        sendHttp(conn: conn, status: "401 Unauthorized", contentType: "application/json; charset=utf-8", body: errJson, corsOrigin: corsOrigin)
        return
      }
      guard
        let obj = try? JSONSerialization.jsonObject(with: body) as? [String: Any],
        let rpcMethod = obj["method"] as? String
      else {
        let errJson = Data("{\"ok\":false,\"error\":\"请求 JSON 格式错误\"}".utf8)
        sendHttp(conn: conn, status: "400 Bad Request", contentType: "application/json; charset=utf-8", body: errJson, corsOrigin: corsOrigin)
        return
      }
      let rpcParams = (obj["params"] as? [String: Any]) ?? [:]
      state.lastClientAtMs = nowMs()
      publishStateLocked()

      let handler = self.rpcHandler
      Task { @MainActor in
        let res = await handler(rpcMethod, rpcParams)
        var payload: [String: Any] = ["ok": res.ok]
        if let d = res.data { payload["data"] = d }
        if let e = res.error { payload["error"] = e }
        let outData = (try? JSONSerialization.data(withJSONObject: payload)) ?? Data("{\"ok\":false,\"error\":\"序列化失败\"}".utf8)
        self.queue.async {
          self.sendHttp(conn: conn, status: "200 OK", contentType: "application/json; charset=utf-8", body: outData, corsOrigin: corsOrigin)
        }
      }
      return
    }

    // Serve static Mobile PWA files with canonical symlink-resolved prefix verification
    if method == "GET" {
      let cleanPath = path == "/" ? "index.html" : String(path.dropFirst())
      let lowerPath = cleanPath.lowercased()
      if cleanPath.isEmpty
        || cleanPath.hasPrefix("/")
        || cleanPath.contains("..")
        || cleanPath.contains("\\")
        || cleanPath.contains(":")
        || lowerPath.contains("%2e")
        || lowerPath.contains("%5c")
        || lowerPath.contains("%00")
        || cleanPath.unicodeScalars.contains(where: { $0.value < 0x20 || $0.value == 0x7f })
      {
        sendHttp(conn: conn, status: "403 Forbidden", contentType: "text/plain", body: Data("Forbidden".utf8), corsOrigin: corsOrigin)
        return
      }
      let resolvedRoot = mobileDistDir.standardizedFileURL.resolvingSymlinksInPath()
      let rootPrefix = resolvedRoot.path.hasSuffix("/") ? resolvedRoot.path : (resolvedRoot.path + "/")
      let resolvedFile = mobileDistDir.appendingPathComponent(cleanPath).standardizedFileURL.resolvingSymlinksInPath()
      guard resolvedFile.path.hasPrefix(rootPrefix) else {
        sendHttp(conn: conn, status: "403 Forbidden", contentType: "text/plain", body: Data("Forbidden".utf8), corsOrigin: corsOrigin)
        return
      }
      var isDir: ObjCBool = false
      if FileManager.default.fileExists(atPath: resolvedFile.path, isDirectory: &isDir),
         !isDir.boolValue,
         let fileData = try? Data(contentsOf: resolvedFile) {
        sendHttp(conn: conn, status: "200 OK", contentType: Self.mimeType(for: resolvedFile.pathExtension), body: fileData, corsOrigin: corsOrigin)
        return
      }
      // Never serve index.html for missing static assets (would fail strict MIME checks)
      let isAssetReq = lowerPath.hasPrefix("assets/")
        || [".js", ".mjs", ".css", ".png", ".svg", ".ico", ".json", ".webmanifest", ".map", ".woff", ".woff2"]
          .contains(where: { lowerPath.hasSuffix($0) })
      if isAssetReq {
        sendHttp(conn: conn, status: "404 Not Found", contentType: "text/plain; charset=utf-8", body: Data("Asset not found".utf8), corsOrigin: corsOrigin)
        return
      }
      // Fallback SPA index.html
      let indexUrl = resolvedRoot.appendingPathComponent("index.html")
      if FileManager.default.fileExists(atPath: indexUrl.path), let indexData = try? Data(contentsOf: indexUrl) {
        sendHttp(conn: conn, status: "200 OK", contentType: "text/html; charset=utf-8", body: indexData, corsOrigin: corsOrigin)
        return
      }
      sendHttp(conn: conn, status: "404 Not Found", contentType: "text/plain; charset=utf-8", body: Data("Mobile UI bundle not found".utf8), corsOrigin: corsOrigin)
      return
    }

    sendHttp(conn: conn, status: "405 Method Not Allowed", contentType: "text/plain", body: Data("Method Not Allowed".utf8), corsOrigin: corsOrigin)
  }

  private func sendHttp(conn: NWConnection, status: String, contentType: String, body: Data, corsOrigin: String? = nil) {
    var head = "HTTP/1.1 \(status)\r\n"
    head += "Content-Type: \(contentType)\r\n"
    head += "Content-Length: \(body.count)\r\n"
    if let orig = corsOrigin {
      head += "Access-Control-Allow-Origin: \(orig)\r\n"
      head += "Vary: Origin\r\n"
    }
    head += "X-Content-Type-Options: nosniff\r\n"
    head += "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
    head += "Access-Control-Allow-Headers: Content-Type, Authorization\r\n"
    head += "Cache-Control: no-cache\r\n"
    head += "Connection: close\r\n\r\n"
    var resp = Data(head.utf8)
    resp.append(body)
    conn.send(content: resp, completion: .contentProcessed { _ in
      conn.cancel()
    })
  }

  private static func mimeType(for ext: String) -> String {
    switch ext.lowercased() {
    case "html": return "text/html; charset=utf-8"
    case "js", "mjs": return "application/javascript; charset=utf-8"
    case "css": return "text/css; charset=utf-8"
    case "svg": return "image/svg+xml"
    case "png": return "image/png"
    case "webmanifest": return "application/manifest+json; charset=utf-8"
    case "json": return "application/json; charset=utf-8"
    default: return "application/octet-stream"
    }
  }

  // MARK: - Remote Relay Diagnostics (Format + /health + Real WSS Handshake)

  static func normalizeRelayBaseUrl(_ raw: String) -> (wsBase: String, httpBase: String)? {
    var s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !s.isEmpty else { return nil }
    // If user pasted a full terminal line containing https://...workers.dev, extract the URL
    if let range = s.range(of: #"(?:wss?|https?)://[^\s"'<>]+"#, options: .regularExpression) {
      s = String(s[range])
    } else if !s.contains("://") && s.contains(".") && !s.contains(" ") {
      s = "wss://" + s
    }
    guard var comps = URLComponents(string: s),
          let scheme = comps.scheme?.lowercased(),
          ["ws", "wss", "http", "https"].contains(scheme),
          let host = comps.host, !host.isEmpty else {
      return nil
    }
    comps.query = nil
    comps.fragment = nil
    var path = comps.path
    while path.hasSuffix("/") { path.removeLast() }
    if path.lowercased().hasSuffix("/ws") {
      path = String(path.dropLast(3))
    } else if path.lowercased().hasSuffix("/health") {
      path = String(path.dropLast(7))
    }
    comps.path = path
    let isSecure = (scheme == "wss" || scheme == "https")
    comps.scheme = isSecure ? "wss" : "ws"
    guard let wsBase = comps.string else { return nil }
    comps.scheme = isSecure ? "https" : "http"
    guard let httpBase = comps.string else { return nil }
    return (wsBase, httpBase)
  }

  static func testRelayEndpoint(rawUrl: String) async -> [String: Any] {
    var steps: [[String: Any]] = []
    guard let norm = normalizeRelayBaseUrl(rawUrl) else {
      steps.append([
        "id": "format",
        "label": "中继地址格式",
        "ok": false,
        "detail": "地址格式不正确，请填写如 wss://muse-switcher-relay.xxx.workers.dev",
      ])
      return [
        "ok": false,
        "normalizedUrl": "",
        "summary": "中继地址格式无效",
        "hint": "请填写 Cloudflare Worker 部署完成后显示的 workers.dev 域名（支持直接粘贴 https:// 或 wss://）。",
        "steps": steps,
      ]
    }
    steps.append([
      "id": "format",
      "label": "中继地址格式",
      "ok": true,
      "detail": "已规范化为 \(norm.wsBase)",
    ])

    // Step 2: HTTP /health reachability
    let healthUrlStr = "\(norm.httpBase)/health"
    let t0 = Date()
    let cfg = URLSessionConfiguration.ephemeral
    cfg.timeoutIntervalForRequest = 8
    cfg.timeoutIntervalForResource = 10
    let session = URLSession(configuration: cfg)
    defer { session.invalidateAndCancel() }

    guard let healthUrl = URL(string: healthUrlStr) else {
      steps.append(["id": "health", "label": "中继服务可达性 (/health)", "ok": false, "detail": "无法构建检测链接"])
      return ["ok": false, "normalizedUrl": norm.wsBase, "summary": "中继检测失败", "hint": "请检查地址拼写", "steps": steps]
    }

    var supportsHeaderAuth = true
    do {
      let (data, resp) = try await session.data(from: healthUrl)
      let ms = Int(Date().timeIntervalSince(t0) * 1000)
      let statusCode = (resp as? HTTPURLResponse)?.statusCode ?? 0
      let bodyText = String(data: data, encoding: .utf8) ?? ""
      let json = (try? JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
      let service = (json["service"] as? String) ?? ""
      let workerVersion = (json["version"] as? Int) ?? 1
      let authHeaderCap = (json["authHeader"] as? Bool) ?? false
      if statusCode == 200 && service == "muse-switcher-relay" {
        supportsHeaderAuth = authHeaderCap || workerVersion >= 2
        steps.append([
          "id": "health",
          "label": "中继服务可达性 (/health)",
          "ok": true,
          "ms": ms,
          "detail": supportsHeaderAuth
            ? "已检测到 Muse Switcher 中继服务 v\(workerVersion)（\(ms)ms，支持 Header 鉴权）"
            : "已检测到旧版 v1 中继 Worker（\(ms)ms，建议执行 npx wrangler deploy 升级至 v2）",
        ])
      } else if statusCode == 404 {
        steps.append([
          "id": "health",
          "label": "中继服务可达性 (/health)",
          "ok": false,
          "ms": ms,
          "detail": "返回 HTTP 404（未找到中继路由）",
        ])
        return [
          "ok": false,
          "normalizedUrl": norm.wsBase,
          "summary": "该域名上未部署 Muse 中继服务（HTTP 404）",
          "hint": "请确认已进入仓库的 relay-worker 目录执行 npx wrangler deploy，而不是在根目录或 Cloudflare Pages 部署。",
          "steps": steps,
        ]
      } else if statusCode >= 400 {
        steps.append([
          "id": "health",
          "label": "中继服务可达性 (/health)",
          "ok": false,
          "ms": ms,
          "detail": "HTTP \(statusCode)：\(String(bodyText.prefix(100)))",
        ])
        return [
          "ok": false,
          "normalizedUrl": norm.wsBase,
          "summary": "中继服务返回异常（HTTP \(statusCode)）",
          "hint": "请检查 Cloudflare Worker 是否正常上线、自定义域名/代理是否拦截了访问。",
          "steps": steps,
        ]
      } else {
        steps.append([
          "id": "health",
          "label": "中继服务可达性 (/health)",
          "ok": false,
          "ms": ms,
          "detail": "HTTP \(statusCode)，但返回内容不是 Muse 中继服务",
        ])
        return [
          "ok": false,
          "normalizedUrl": norm.wsBase,
          "summary": "该地址不是 Muse Relay Worker",
          "hint": "请检查是否填错了域名，正确部署的 Worker 访问 /health 应返回 muse-switcher-relay。",
          "steps": steps,
        ]
      }
    } catch {
      let ms = Int(Date().timeIntervalSince(t0) * 1000)
      let errMsg = error.localizedDescription
      steps.append([
        "id": "health",
        "label": "中继服务可达性 (/health)",
        "ok": false,
        "ms": ms,
        "detail": "连接失败：\(errMsg)",
      ])
      return [
        "ok": false,
        "normalizedUrl": norm.wsBase,
        "summary": "无法连接到中继服务器",
        "hint": "如果这是刚部署的 workers.dev 域名，部分地区直连可能较慢或受限，请确认电脑网络/代理畅通，或检查域名是否拼写正确。",
        "steps": steps,
      ]
    }

    // Step 3: Real WebSocket handshake + ping/pong (Header auth on v2+, legacy query compat only on confirmed v1 Worker)
    let diagRoom = "diag\(generateRandomHex(6))"
    let diagToken = generateRandomHex(16)
    let wsUrlStr = supportsHeaderAuth
      ? "\(norm.wsBase)/ws?room=\(diagRoom)&role=host"
      : "\(norm.wsBase)/ws?room=\(diagRoom)&role=host&token=\(diagToken)"
    guard let wsUrl = URL(string: wsUrlStr) else {
      steps.append(["id": "ws", "label": "实时加密通道握手 (WebSocket)", "ok": false, "detail": "WebSocket 地址无效"])
      return ["ok": false, "normalizedUrl": norm.wsBase, "summary": "WebSocket 通道不可用", "hint": "请检查地址格式", "steps": steps]
    }

    let wsStart = Date()
    var wsReq = URLRequest(url: wsUrl)
    wsReq.setValue("Bearer \(diagToken)", forHTTPHeaderField: "Authorization")
    let wsTask = session.webSocketTask(with: wsReq)
    wsTask.resume()
    defer { wsTask.cancel(with: .normalClosure, reason: nil) }

    do {
      try await wsTask.send(.string("{\"type\":\"ping\"}"))
      let gotReply: String = try await withThrowingTaskGroup(of: String.self) { group in
        group.addTask {
          let msg = try await wsTask.receive()
          switch msg {
          case .string(let s): return s
          case .data(let d): return String(data: d, encoding: .utf8) ?? ""
          @unknown default: return ""
          }
        }
        group.addTask {
          try await Task.sleep(nanoseconds: 6_000_000_000)
          throw AppError("等待中继握手响应超时（6秒）")
        }
        let first = try await group.next() ?? ""
        group.cancelAll()
        return first
      }
      let wsMs = Int(Date().timeIntervalSince(wsStart) * 1000)
      steps.append([
        "id": "ws",
        "label": "实时加密通道握手 (WebSocket)",
        "ok": true,
        "ms": wsMs,
        "detail": supportsHeaderAuth
          ? "双向加密通道正常（握手 \(wsMs)ms，Header 鉴权已启用）"
          : "双向加密通道正常（握手 \(wsMs)ms，当前为旧版 v1 兼容模式）",
      ])
      let _ = gotReply
      return [
        "ok": true,
        "normalizedUrl": norm.wsBase,
        "summary": supportsHeaderAuth
          ? "中继服务完全正常（延迟 \(wsMs)ms），可以扫码配对手机！"
          : "中继服务可用（延迟 \(wsMs)ms，旧版 v1 兼容模式）",
        "hint": supportsHeaderAuth
          ? ""
          : "检测到你部署的仍是旧版 v1 relay-worker，桌面端已自动兼容连接；建议拉取最新仓库代码并在 relay-worker 目录重新执行 npx wrangler deploy 升级至 v2 Header 鉴权。",
        "steps": steps,
      ]
    } catch {
      let wsMs = Int(Date().timeIntervalSince(wsStart) * 1000)
      let errMsg = error.localizedDescription
      steps.append([
        "id": "ws",
        "label": "实时加密通道握手 (WebSocket)",
        "ok": false,
        "ms": wsMs,
        "detail": "WebSocket 握手失败：\(errMsg)",
      ])
      return [
        "ok": false,
        "normalizedUrl": norm.wsBase,
        "summary": "HTTP 可达但 WebSocket 通道握手失败",
        "hint": "常见原因：1) 本地代理未开启 WebSocket 转发；2) Worker 部署时未包含 Durable Objects（请确认使用仓库自带的 relay-worker/wrangler.toml 重新执行 npx wrangler deploy）。",
        "steps": steps,
      ]
    }
  }

  // MARK: - Remote E2EE WebSocket Relay Client

  private static func decodeBase64Url(_ str: String) -> Data? {
    var b64 = str.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    let rem = b64.count % 4
    if rem > 0 { b64 += String(repeating: "=", count: 4 - rem) }
    return Data(base64Encoded: b64)
  }

  private func forceReconnectRemoteWsLocked(delaySeconds: Double) {
    guard config.enabled, !isSystemSleeping else { return }
    let raw = config.relayUrl.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !raw.isEmpty else { return }
    tearDownRemoteWsLocked()
    state.remoteConnected = false
    state.connectedPeers = 0
    state.error = "正在重连公网中继…"
    publishStateLocked()
    let targetGen = wsActiveGen
    if delaySeconds <= 0.05 {
      startRemoteWsLocked()
      return
    }
    let timer = DispatchSource.makeTimerSource(queue: queue)
    timer.schedule(deadline: .now() + delaySeconds)
    timer.setEventHandler { [weak self] in
      guard let self, self.wsActiveGen == targetGen, self.config.enabled, !self.isSystemSleeping else { return }
      self.wsReconnectTimer = nil
      self.startRemoteWsLocked()
    }
    wsReconnectTimer = timer
    timer.resume()
  }

  /// Probes `/health` to distinguish v2 (Authorization header) vs legacy v1 (query token) self-hosted Workers.
  /// Defaults to `true` (header-only) on any network/format uncertainty so tokens are never leaked to unknown endpoints.
  private static func probeRelayWorkerSupportsHeaderAuth(httpBase: String) async -> Bool {
    guard let url = URL(string: "\(httpBase)/health") else { return true }
    let cfg = URLSessionConfiguration.ephemeral
    cfg.timeoutIntervalForRequest = 4
    cfg.timeoutIntervalForResource = 5
    let session = URLSession(configuration: cfg)
    defer { session.finishTasksAndInvalidate() }
    do {
      let (data, resp) = try await session.data(from: url)
      let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
      guard code == 200,
            let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
            (obj["service"] as? String) == "muse-switcher-relay" else {
        return true
      }
      let ver = (obj["version"] as? Int) ?? 1
      let authHeader = (obj["authHeader"] as? Bool) ?? false
      return authHeader || ver >= 2
    } catch {
      return true
    }
  }

  private func startRemoteWsLocked() {
    guard config.enabled, !isSystemSleeping else { return }
    let raw = config.relayUrl.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !raw.isEmpty else { return }
    var wsBase = raw
    if wsBase.lowercased().hasPrefix("https://") {
      wsBase = "wss://" + wsBase.dropFirst(8)
    } else if wsBase.lowercased().hasPrefix("http://") {
      wsBase = "ws://" + wsBase.dropFirst(7)
    }
    while wsBase.hasSuffix("/") { wsBase.removeLast() }
    let httpBase = wsBase
      .replacingOccurrences(of: "wss://", with: "https://", options: [.anchored, .caseInsensitive])
      .replacingOccurrences(of: "ws://", with: "http://", options: [.anchored, .caseInsensitive])
    let hostToken: String = {
      if let rawKey = Self.decodeBase64Url(config.e2eeKey), rawKey.count == 32 {
        var payload = Data("muse-relay-host:".utf8)
        payload.append(rawKey)
        let digest = SHA256.hash(data: payload)
        return digest.map { String(format: "%02x", $0) }.joined()
      }
      return config.token
    }()

    wsPingTimer?.cancel()
    wsPingTimer = nil
    wsReconnectTimer?.cancel()
    wsReconnectTimer = nil
    wsTask?.cancel(with: .normalClosure, reason: nil)
    wsTask = nil
    wsSession?.invalidateAndCancel()
    wsSession = nil

    wsActiveGen += 1
    let gen = wsActiveGen
    wsLastRecvAtMs = nowMs()
    state.remotePairUrl = buildRemotePairUrlLocked()
    publishStateLocked()

    let roomId = config.roomId
    Task { [weak self] in
      let supportsHeader = await Self.probeRelayWorkerSupportsHeaderAuth(httpBase: httpBase)
      self?.queue.async {
        guard let self, self.wsActiveGen == gen, self.config.enabled, !self.isSystemSleeping else { return }
        self.wsUsingLegacyV1Worker = !supportsHeader
        let wsUrlStr = supportsHeader
          ? "\(wsBase)/ws?room=\(roomId)&role=host"
          : "\(wsBase)/ws?room=\(roomId)&role=host&token=\(hostToken)"
        guard let url = URL(string: wsUrlStr) else {
          self.state.error = "公网中继地址格式无效"
          self.publishStateLocked()
          return
        }
        let sessionCfg = URLSessionConfiguration.ephemeral
        sessionCfg.timeoutIntervalForRequest = 15
        sessionCfg.waitsForConnectivity = false
        let session = URLSession(configuration: sessionCfg)
        self.wsSession = session
        var wsReq = URLRequest(url: url)
        wsReq.setValue("Bearer \(hostToken)", forHTTPHeaderField: "Authorization")
        let task = session.webSocketTask(with: wsReq)
        self.wsTask = task
        task.resume()

        // Active heartbeat + half-open zombie socket watchdog:
        let ping = DispatchSource.makeTimerSource(queue: self.queue)
        ping.schedule(deadline: .now() + 12, repeating: 15)
        ping.setEventHandler { [weak self] in
          guard let self, self.wsActiveGen == gen, !self.isSystemSleeping, let t = self.wsTask else { return }
          let idleMs = nowMs() - self.wsLastRecvAtMs
          if idleMs > 34_000 {
            self.handleWsDisconnectLocked(gen: gen, reason: "心跳超时（休眠或网络切换）")
            return
          }
          t.send(.string("{\"type\":\"ping\"}")) { [weak self] err in
            guard let self, let err else { return }
            self.queue.async {
              self.handleWsDisconnectLocked(gen: gen, reason: err.localizedDescription)
            }
          }
        }
        ping.resume()
        self.wsPingTimer = ping

        self.receiveWsLoop(task: task, gen: gen)
      }
    }
  }

  private func handleWsDisconnectLocked(gen: Int, reason: String) {
    guard wsActiveGen == gen, wsDisconnectHandledGen != gen else { return }
    wsDisconnectHandledGen = gen
    state.remoteConnected = false
    state.connectedPeers = 0
    if !isSystemSleeping {
      state.error = "公网中继断开（\(reason)），正在自动重连…"
    }
    publishStateLocked()
    if !isSystemSleeping {
      scheduleWsReconnectLocked(gen: gen)
    }
  }

  private func receiveWsLoop(task: URLSessionWebSocketTask, gen: Int) {
    task.receive { [weak self] result in
      guard let self else { return }
      self.queue.async {
        guard self.wsActiveGen == gen else { return }
        switch result {
        case .success(let message):
          self.wsLastRecvAtMs = nowMs()
          if !self.state.remoteConnected {
            self.state.remoteConnected = true
            self.state.error = self.wsUsingLegacyV1Worker
              ? "当前已兼容连接旧版 v1 中继 Worker，建议进入 relay-worker 目录执行 npx wrangler deploy 升级至 v2 Header 鉴权"
              : nil
            self.publishStateLocked()
          }
          let rawText: String
          switch message {
          case .string(let s): rawText = s
          case .data(let d): rawText = String(data: d, encoding: .utf8) ?? ""
          @unknown default: rawText = ""
          }
          self.handleRemoteWsTextLocked(rawText, task: task)
          self.receiveWsLoop(task: task, gen: gen)
        case .failure(let err):
          self.handleWsDisconnectLocked(gen: gen, reason: err.localizedDescription)
        }
      }
    }
  }

  private func scheduleWsReconnectLocked(gen: Int) {
    wsPingTimer?.cancel()
    wsPingTimer = nil
    wsTask?.cancel()
    wsTask = nil
    wsSession?.invalidateAndCancel()
    wsSession = nil

    wsReconnectTimer?.cancel()
    let timer = DispatchSource.makeTimerSource(queue: queue)
    timer.schedule(deadline: .now() + 3.0)
    timer.setEventHandler { [weak self] in
      guard let self, self.wsActiveGen == gen, self.config.enabled, !self.isSystemSleeping else { return }
      self.wsReconnectTimer = nil
      self.startRemoteWsLocked()
    }
    timer.resume()
    wsReconnectTimer = timer
  }

  private func handleRemoteWsTextLocked(_ text: String, task: URLSessionWebSocketTask) {
    guard
      let data = text.data(using: .utf8),
      let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
      let msgType = obj["type"] as? String
    else { return }

    if msgType == "presence" || msgType == "pong" {
      state.remoteConnected = true
      if let clients = obj["clients"] as? Int {
        state.connectedPeers = clients
      }
      publishStateLocked()
      return
    }

    guard
      msgType == "e2ee",
      let ivB64 = obj["iv"] as? String,
      let ctB64 = obj["ct"] as? String,
      let ivData = Data(base64Encoded: ivB64),
      let ctPlusTag = Data(base64Encoded: ctB64),
      ctPlusTag.count > 16,
      let keyData = Self.decodeBase64Url(config.e2eeKey),
      keyData.count == 32
    else { return }

    let symKey = SymmetricKey(data: keyData)
    let ciphertext = ctPlusTag.prefix(ctPlusTag.count - 16)
    let tag = ctPlusTag.suffix(16)
    guard
      let nonce = try? AES.GCM.Nonce(data: ivData),
      let box = try? AES.GCM.SealedBox(nonce: nonce, ciphertext: ciphertext, tag: tag),
      let plainData = try? AES.GCM.open(box, using: symKey),
      let req = try? JSONSerialization.jsonObject(with: plainData) as? [String: Any],
      let reqId = req["id"] as? String,
      let method = req["method"] as? String
    else { return }

    let sendEncryptedError: (String) -> Void = { errMsg in
      let respObj: [String: Any] = ["id": reqId, "ok": false, "dir": "h2c", "roomId": self.config.roomId, "error": errMsg]
      guard
        let respPlain = try? JSONSerialization.data(withJSONObject: respObj),
        let sealed = try? AES.GCM.seal(respPlain, using: symKey)
      else { return }
      var combinedCt = Data()
      combinedCt.append(sealed.ciphertext)
      combinedCt.append(sealed.tag)
      let envelope: [String: Any] = [
        "v": 1,
        "type": "e2ee",
        "id": reqId,
        "iv": Data(sealed.nonce).base64EncodedString(),
        "ct": combinedCt.base64EncodedString(),
      ]
      if let envData = try? JSONSerialization.data(withJSONObject: envelope),
         let envStr = String(data: envData, encoding: .utf8) {
        task.send(.string(envStr)) { _ in }
      }
    }

    let now = nowMs()
    if let dir = req["dir"] as? String, dir != "c2h" { return }
    if let rRoom = req["roomId"] as? String, !rRoom.isEmpty, rRoom != config.roomId { return }
    if let tsNum = req["ts"] as? NSNumber {
      let skew = abs(now - tsNum.int64Value)
      if skew > 90_000 {
        sendEncryptedError("请求时间戳偏差超过 90 秒，请检查手机与电脑系统时间后重试")
        return
      }
    } else {
      sendEncryptedError("手机端页面版本过旧（缺少安全时间戳），请下拉刷新或重新打开 museswitcher.org/mobile/ 升级后再试")
      return
    }
    let replayKey = "\(reqId):\(ivB64)"
    seenE2eeReplayKeys = seenE2eeReplayKeys.filter { now - $0.value <= 120_000 }
    if seenE2eeReplayKeys.count > 2048 {
      seenE2eeReplayKeys.removeAll(keepingCapacity: true)
    }
    if seenE2eeReplayKeys[replayKey] != nil { return }
    seenE2eeReplayKeys[replayKey] = now

    let params = (req["params"] as? [String: Any]) ?? [:]
    state.lastClientAtMs = now
    publishStateLocked()

    let handler = self.rpcHandler
    let roomIdForResp = self.config.roomId
    Task { @MainActor in
      let res = await handler(method, params)
      var respObj: [String: Any] = ["id": reqId, "ok": res.ok, "dir": "h2c", "roomId": roomIdForResp]
      if let d = res.data { respObj["data"] = d }
      if let e = res.error { respObj["error"] = e }
      guard
        let respPlain = try? JSONSerialization.data(withJSONObject: respObj),
        let sealed = try? AES.GCM.seal(respPlain, using: symKey)
      else { return }
      var combinedCt = Data()
      combinedCt.append(sealed.ciphertext)
      combinedCt.append(sealed.tag)
      let envelope: [String: Any] = [
        "v": 1,
        "type": "e2ee",
        "id": reqId,
        "iv": Data(sealed.nonce).base64EncodedString(),
        "ct": combinedCt.base64EncodedString(),
      ]
      guard
        let envData = try? JSONSerialization.data(withJSONObject: envelope),
        let envStr = String(data: envData, encoding: .utf8)
      else { return }
      task.send(.string(envStr)) { _ in }
    }
  }
}
