import AppKit
import CryptoKit
import Foundation

private let GITHUB_LATEST_RELEASE_URL = "https://api.github.com/repos/lucaisgrowing/muse-switcher/releases/latest"

func cleanVersionString(_ raw: String) -> String {
  var s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
  if s.hasPrefix("v") || s.hasPrefix("V") { s.removeFirst() }
  return s
}

func compareSemver(_ a: String, _ b: String) -> Int {
  let pa = cleanVersionString(a).split(separator: "-").first.map(String.init) ?? "0"
  let pb = cleanVersionString(b).split(separator: "-").first.map(String.init) ?? "0"
  let ca = pa.split(separator: ".").map { Int($0) ?? 0 }
  let cb = pb.split(separator: ".").map { Int($0) ?? 0 }
  let n = max(ca.count, cb.count)
  for i in 0..<n {
    let va = i < ca.count ? ca[i] : 0
    let vb = i < cb.count ? cb[i] : 0
    if va != vb { return va < vb ? -1 : 1 }
  }
  return 0
}

private final class TrustedMacUpdaterRedirectDelegate: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
  func urlSession(
    _ session: URLSession,
    task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest,
    completionHandler: @escaping (URLRequest?) -> Void
  ) {
    guard let nextUrl = request.url, isTrustedMacUpdaterHop(nextUrl) else {
      completionHandler(nil)
      return
    }
    completionHandler(request)
  }
}

private func isTrustedMacUpdaterHop(_ url: URL) -> Bool {
  guard url.scheme?.lowercased() == "https", let host = url.host?.lowercased() else { return false }
  if host == "api.github.com" {
    return url.path.hasPrefix("/repos/lucaisgrowing/muse-switcher/")
  }
  if host == "github.com" {
    return url.path.hasPrefix("/lucaisgrowing/muse-switcher/releases/download/")
  }
  return host == "objects.githubusercontent.com"
    || host == "release-assets.githubusercontent.com"
}

private func makeUpdaterSession(timeout: TimeInterval) -> URLSession {
  let cfg = URLSessionConfiguration.ephemeral
  cfg.timeoutIntervalForRequest = timeout
  cfg.timeoutIntervalForResource = max(timeout, 180)
  cfg.requestCachePolicy = .reloadIgnoringLocalCacheData
  cfg.urlCache = nil
  return URLSession(configuration: cfg, delegate: TrustedMacUpdaterRedirectDelegate(), delegateQueue: nil)
}

private func curlFetchData(url: String, headers: [String: String], timeoutSec: Int = 20) throws -> Data {
  guard let parsed = URL(string: url), isTrustedMacUpdaterHop(parsed) else {
    throw AppError("更新请求地址不在受信任白名单内")
  }
  let proc = Process()
  proc.executableURL = URL(fileURLWithPath: "/usr/bin/curl")
  var args = ["-fsS", "--proto", "=https", "--proto-redir", "=https", "--max-redirs", "0", "--http1.1", "--retry", "2", "--retry-delay", "1", "--connect-timeout", "\(timeoutSec)", "--max-time", "\(timeoutSec + 15)"]
  for (k, v) in headers {
    args.append("-H")
    args.append("\(k): \(v)")
  }
  args.append("--")
  args.append(url)
  proc.arguments = args
  let outPipe = Pipe()
  let errPipe = Pipe()
  proc.standardOutput = outPipe
  proc.standardError = errPipe
  try proc.run()
  let data = outPipe.fileHandleForReading.readDataToEndOfFile()
  let errData = errPipe.fileHandleForReading.readDataToEndOfFile()
  proc.waitUntilExit()
  guard proc.terminationStatus == 0 else {
    let errTxt = String(data: errData, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    throw AppError(errTxt.isEmpty ? "curl 请求失败（退出码 \(proc.terminationStatus)）" : errTxt)
  }
  return data
}

func fetchLatestGithubRelease(currentVersion: String) async -> UpdateState {
  var state = UpdateState.initial(currentVersion: currentVersion)
  state.checkedAtMs = nowMs()

  guard let url = URL(string: GITHUB_LATEST_RELEASE_URL) else {
    state.status = "error"
    state.message = "更新地址无效"
    return state
  }

  var req = URLRequest(url: url, timeoutInterval: 15)
  req.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
  req.setValue("MuseSwitcher/\(currentVersion)", forHTTPHeaderField: "User-Agent")

  var releaseData: Data?
  var lastErrMsg: String?

  let session = makeUpdaterSession(timeout: 15)
  defer { session.invalidateAndCancel() }
  for attempt in 1...2 {
    do {
      let (data, resp) = try await session.data(for: req)
      let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
      if (200..<300).contains(code) {
        releaseData = data
        break
      }
      lastErrMsg = code == 404 ? "仓库暂未发布任何 Release" : "检查更新失败（HTTP \(code)）"
      if code == 404 { break }
    } catch {
      lastErrMsg = error.localizedDescription
    }
    if attempt < 2 {
      try? await Task.sleep(nanoseconds: 500_000_000)
    }
  }

  if releaseData == nil {
    do {
      releaseData = try await Task.detached(priority: .utility) {
        try curlFetchData(
          url: GITHUB_LATEST_RELEASE_URL,
          headers: [
            "Accept": "application/vnd.github+json",
            "User-Agent": "MuseSwitcher/\(currentVersion)",
          ],
          timeoutSec: 15
        )
      }.value
    } catch {
      if lastErrMsg == nil { lastErrMsg = error.localizedDescription }
    }
  }

  guard let data = releaseData else {
    state.status = "error"
    state.message = "检查更新网络失败：\(lastErrMsg ?? "未知错误")"
    return state
  }

  do {
    guard let obj = try JSONSerialization.jsonObject(with: data) as? [String: Any],
          let tagName = obj["tag_name"] as? String else {
      state.status = "error"
      state.message = "无法解析 Release 数据"
      return state
    }

    let latest = cleanVersionString(tagName)
    let releaseTitle = (obj["name"] as? String) ?? tagName
    let releaseNotes = (obj["body"] as? String) ?? ""
    let releaseUrl = (obj["html_url"] as? String) ?? "https://github.com/lucaisgrowing/muse-switcher/releases"
    let publishedAt = obj["published_at"] as? String

    var downloadUrl: String? = nil
    var assetName: String? = nil
    var assetSize: Int64? = nil
    var assetSha256: String? = nil

    if let assets = obj["assets"] as? [[String: Any]] {
      // Prefer macOS arm64 .zip for seamless in-place ditto auto-update
      let zipAsset = assets.first(where: {
        let n = (($0["name"] as? String) ?? "").lowercased()
        return n.hasSuffix(".zip") && (n.contains("arm64") || n.contains("macos"))
      }) ?? assets.first(where: {
        (($0["name"] as? String) ?? "").lowercased().hasSuffix(".zip")
      })

      let chosen = zipAsset ?? assets.first(where: {
        (($0["name"] as? String) ?? "").lowercased().hasSuffix(".dmg")
      })

      if let c = chosen {
        downloadUrl = c["browser_download_url"] as? String
        assetName = c["name"] as? String
        if let sz = c["size"] as? Int64 { assetSize = sz }
        else if let sz = c["size"] as? Int { assetSize = Int64(sz) }
        assetSha256 = parseGithubSha256Digest(c["digest"] as? String)
      }
    }

    let hasUpdate = compareSemver(currentVersion, latest) < 0
    state.latestVersion = latest
    state.hasUpdate = hasUpdate
    state.releaseTitle = releaseTitle
    state.releaseNotes = releaseNotes
    state.releaseUrl = releaseUrl
    state.downloadUrl = downloadUrl
    state.assetName = assetName
    state.assetSize = assetSize
    state.assetSha256 = assetSha256
    state.publishedAt = publishedAt
    state.status = hasUpdate ? "available" : "up_to_date"
    state.message = hasUpdate ? "发现新版本 v\(latest)" : "当前已是最新版本（v\(currentVersion)）"
    return state
  } catch {
    state.status = "error"
    state.message = "解析更新信息失败：\(error.localizedDescription)"
    return state
  }
}

private func downloadViaURLSession(
  url: URL,
  zipFile: URL,
  expectedSize: Int64?,
  currentVersion: String,
  onProgress: @escaping @Sendable (String, Double, String) -> Void
) async throws -> Int64 {
  let session = makeUpdaterSession(timeout: 45)
  defer { session.invalidateAndCancel() }
  var req = URLRequest(url: url, timeoutInterval: 180)
  req.setValue("MuseSwitcher/\(currentVersion)", forHTTPHeaderField: "User-Agent")

  let (bytes, resp) = try await session.bytes(for: req)
  let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
  guard (200..<300).contains(code) else {
    throw AppError("下载更新包失败（HTTP \(code)）")
  }

  let totalBytes = max(expectedSize ?? 0, resp.expectedContentLength)
  try? FileManager.default.removeItem(at: zipFile)
  FileManager.default.createFile(atPath: zipFile.path, contents: nil)
  let fh = try FileHandle(forWritingTo: zipFile)
  var received: Int64 = 0
  var chunk = Data()
  chunk.reserveCapacity(65536)
  var lastEmitMs = nowMs()

  do {
    for try await byte in bytes {
      chunk.append(byte)
      if chunk.count >= 65536 {
        try fh.write(contentsOf: chunk)
        received += Int64(chunk.count)
        chunk.removeAll(keepingCapacity: true)
        let now = nowMs()
        if now - lastEmitMs > 180 {
          lastEmitMs = now
          let frac = totalBytes > 0 ? min(0.82, Double(received) / Double(totalBytes) * 0.82) : 0.4
          let mb = String(format: "%.1f MB", Double(received) / 1_048_576.0)
          onProgress("downloading", frac, "正在下载更新包（\(mb)）…")
        }
      }
    }
    if !chunk.isEmpty {
      try fh.write(contentsOf: chunk)
      received += Int64(chunk.count)
    }
    try fh.close()
  } catch {
    try? fh.close()
    throw error
  }
  return received
}

private func downloadViaCurlFallback(
  downloadUrl: String,
  zipFile: URL,
  expectedSize: Int64?,
  currentVersion: String,
  onProgress: @escaping @Sendable (String, Double, String) -> Void
) async throws -> Int64 {
  guard let parsed = URL(string: downloadUrl), isTrustedMacReleaseUrl(parsed) else {
    throw AppError("更新下载地址不在官方受信任白名单内")
  }
  try? FileManager.default.removeItem(at: zipFile)
  let totalBytes = expectedSize ?? 0
  return try await Task.detached(priority: .userInitiated) {
    let proc = Process()
    proc.executableURL = URL(fileURLWithPath: "/usr/bin/curl")
    proc.arguments = [
      "-fL",
      "--proto", "=https",
      "--proto-redir", "=https",
      "--max-redirs", "5",
      "--http1.1",
      "--retry", "3",
      "--retry-delay", "1",
      "--connect-timeout", "20",
      "--max-time", "240",
      "-A", "MuseSwitcher/\(currentVersion)",
      "-o", zipFile.path,
      "--",
      downloadUrl,
    ]
    let errPipe = Pipe()
    proc.standardOutput = FileHandle.nullDevice
    proc.standardError = errPipe
    try proc.run()

    while proc.isRunning {
      try? await Task.sleep(nanoseconds: 220_000_000)
      if let attrs = try? FileManager.default.attributesOfItem(atPath: zipFile.path),
         let sz = (attrs[.size] as? NSNumber)?.int64Value, sz > 0 {
        let frac = totalBytes > 0 ? min(0.82, Double(sz) / Double(totalBytes) * 0.82) : 0.45
        let mb = String(format: "%.1f MB", Double(sz) / 1_048_576.0)
        onProgress("downloading", frac, "正在通过兼容通道下载更新包（\(mb)）…")
      }
    }
    proc.waitUntilExit()
    let errData = errPipe.fileHandleForReading.readDataToEndOfFile()
    guard proc.terminationStatus == 0 else {
      let errTxt = String(data: errData, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
      let lastLine = errTxt.split(whereSeparator: \.isNewline).last.map(String.init) ?? ""
      throw AppError(lastLine.isEmpty ? "兼容通道下载失败（退出码 \(proc.terminationStatus)）" : "兼容通道下载失败：\(lastLine)")
    }
    let attrs = try FileManager.default.attributesOfItem(atPath: zipFile.path)
    return (attrs[.size] as? NSNumber)?.int64Value ?? 0
  }.value
}

private func parseGithubSha256Digest(_ raw: String?) -> String? {
  guard let s = raw?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased(), !s.isEmpty else { return nil }
  let hex = s.hasPrefix("sha256:") ? String(s.dropFirst("sha256:".count)) : s
  let hexSet = CharacterSet(charactersIn: "0123456789abcdef")
  guard hex.count == 64 && hex.unicodeScalars.allSatisfy({ hexSet.contains($0) }) else { return nil }
  return hex
}

private func isTrustedMacReleaseUrl(_ url: URL) -> Bool {
  guard url.scheme?.lowercased() == "https", let host = url.host?.lowercased() else { return false }
  if host == "github.com" {
    return url.path.hasPrefix("/lucaisgrowing/muse-switcher/releases/download/")
  }
  return host == "objects.githubusercontent.com"
    || host == "release-assets.githubusercontent.com"
}

private func fetchExpectedZipSha256(downloadUrl: String, currentVersion: String) async throws -> String {
  guard let shaUrl = URL(string: "\(downloadUrl).sha256"), isTrustedMacReleaseUrl(shaUrl) else {
    throw AppError("SHA-256 校验文件地址无效")
  }
  var req = URLRequest(url: shaUrl)
  req.timeoutInterval = 20
  req.setValue("MuseSwitcher/\(currentVersion)", forHTTPHeaderField: "User-Agent")
  let session = makeUpdaterSession(timeout: 20)
  defer { session.finishTasksAndInvalidate() }
  let (data, resp) = try await session.data(for: req)
  let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
  guard code == 200 else {
    throw AppError("该版本缺少官方 .sha256 校验文件（HTTP \(code)），为保障安全已中止自动更新，请前往 GitHub 手动核对下载")
  }
  let text = String(data: data, encoding: .utf8) ?? ""
  let first = text.split(whereSeparator: { $0.isWhitespace }).first.map { String($0).lowercased() } ?? ""
  let hexSet = CharacterSet(charactersIn: "0123456789abcdef")
  guard first.count == 64 && first.unicodeScalars.allSatisfy({ hexSet.contains($0) }) else {
    throw AppError("官方 .sha256 校验文件格式无效，已中止自动更新")
  }
  return first
}

func downloadAndPrepareAutoUpdate(
  downloadUrl: String,
  expectedSize: Int64?,
  expectedSha256 expectedSha256Hint: String? = nil,
  currentVersion: String,
  onProgress: @escaping @Sendable (String, Double, String) -> Void
) async throws -> (scriptArgs: [String], targetAppPath: String) {
  guard let url = URL(string: downloadUrl), isTrustedMacReleaseUrl(url) else {
    throw AppError("更新下载地址非受信任的 GitHub 官方域名，已拦截")
  }
  guard downloadUrl.lowercased().hasSuffix(".zip") else {
    throw AppError("当前 Release 仅提供非 ZIP 安装包，请点击「前往 GitHub 下载」手动安装")
  }

  let expectedSha256: String
  if let validHint = parseGithubSha256Digest(expectedSha256Hint) {
    expectedSha256 = validHint
  } else {
    onProgress("downloading", 0.03, "正在获取官方 SHA-256 校验指纹…")
    expectedSha256 = try await fetchExpectedZipSha256(downloadUrl: downloadUrl, currentVersion: currentVersion)
  }

  let workDir = FileManager.default.temporaryDirectory
    .appendingPathComponent("muse-switcher-update-\(UUID().uuidString.prefix(8))", isDirectory: true)
  try FileManager.default.createDirectory(at: workDir, withIntermediateDirectories: true)
  let zipFile = workDir.appendingPathComponent("update.zip")
  let extractDir = workDir.appendingPathComponent("extracted", isDirectory: true)
  try FileManager.default.createDirectory(at: extractDir, withIntermediateDirectories: true)

  onProgress("downloading", 0.05, "正在连接 GitHub 下载更新包…")

  var downloadedBytes: Int64 = 0
  var lastDownloadErr: Error?

  for attempt in 1...2 {
    do {
      if attempt > 1 {
        onProgress("downloading", 0.08, "网络连接波动，正在第 \(attempt) 次重试下载…")
      }
      let sz = try await downloadViaURLSession(
        url: url,
        zipFile: zipFile,
        expectedSize: expectedSize,
        currentVersion: currentVersion,
        onProgress: onProgress
      )
      if sz >= 100_000 {
        downloadedBytes = sz
        break
      }
      lastDownloadErr = AppError("下载文件不完整（仅 \(sz) 字节）")
    } catch {
      lastDownloadErr = error
      try? await Task.sleep(nanoseconds: 700_000_000)
    }
  }

  // Fallback to macOS /usr/bin/curl (--http1.1 + auto-retry) when URLSession hits proxy/TLS issues
  if downloadedBytes < 100_000 {
    onProgress("downloading", 0.12, "TLS 直连波动，正在自动切换 HTTP/1.1 兼容通道重试…")
    do {
      let sz = try await downloadViaCurlFallback(
        downloadUrl: downloadUrl,
        zipFile: zipFile,
        expectedSize: expectedSize,
        currentVersion: currentVersion,
        onProgress: onProgress
      )
      if sz >= 100_000 {
        downloadedBytes = sz
      } else {
        throw AppError("兼容通道下载不完整（仅 \(sz) 字节）")
      }
    } catch {
      try? FileManager.default.removeItem(at: workDir)
      let firstMsg = lastDownloadErr?.localizedDescription ?? ""
      let msg = firstMsg.isEmpty ? error.localizedDescription : "\(firstMsg)（兼容通道：\(error.localizedDescription)）"
      throw AppError(msg)
    }
  }

  onProgress("installing", 0.84, "正在校验安装包 SHA-256 指纹…")
  let zipData = try Data(contentsOf: zipFile, options: .mappedIfSafe)
  let actualSha256 = SHA256.hash(data: zipData).map { String(format: "%02x", $0) }.joined()
  guard actualSha256 == expectedSha256 else {
    try? FileManager.default.removeItem(at: workDir)
    throw AppError("安装包 SHA-256 校验失败（期望 \(expectedSha256.prefix(12))…，实际 \(actualSha256.prefix(12))…），文件可能损坏或被篡改")
  }

  onProgress("installing", 0.86, "SHA-256 校验通过，正在解压更新包…")
  let ditto = Process()
  ditto.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
  ditto.arguments = ["-xk", zipFile.path, extractDir.path]
  try ditto.run()
  ditto.waitUntilExit()
  guard ditto.terminationStatus == 0 else {
    try? FileManager.default.removeItem(at: workDir)
    throw AppError("解压更新包失败（退出码 \(ditto.terminationStatus)）")
  }

  let items = (try? FileManager.default.contentsOfDirectory(at: extractDir, includingPropertiesForKeys: nil)) ?? []
  guard let newApp = items.first(where: { $0.pathExtension == "app" }) else {
    try? FileManager.default.removeItem(at: workDir)
    throw AppError("更新包内未找到 .app 程序")
  }

  let binPath = newApp.appendingPathComponent("Contents/MacOS/MuseSwitcher").path
  guard FileManager.default.isExecutableFile(atPath: binPath) else {
    try? FileManager.default.removeItem(at: workDir)
    throw AppError("更新包校验失败：缺少可执行文件")
  }

  let xattrProc = Process()
  xattrProc.executableURL = URL(fileURLWithPath: "/usr/bin/xattr")
  xattrProc.arguments = ["-dr", "com.apple.quarantine", newApp.path]
  try? xattrProc.run()
  xattrProc.waitUntilExit()

  let currentBundle = Bundle.main.bundleURL
  let currentPath = currentBundle.path
  let currentParent = currentBundle.deletingLastPathComponent().path
  let targetAppPath: String
  if currentPath.hasSuffix(".app") && !currentPath.hasPrefix("/Volumes/") && FileManager.default.isWritableFile(atPath: currentParent) {
    targetAppPath = currentPath
  } else if FileManager.default.isWritableFile(atPath: "/Applications") {
    targetAppPath = "/Applications/Muse Switcher.app"
  } else {
    try? FileManager.default.removeItem(at: workDir)
    throw AppError("当前目录无写入权限，请点击「前往 GitHub 下载」手动覆盖安装")
  }

  onProgress("installing", 0.96, "更新校验完成，即将自动替换并重启…")
  let pid = "\(ProcessInfo.processInfo.processIdentifier)"
  return (scriptArgs: [pid, newApp.path, targetAppPath, workDir.path], targetAppPath: targetAppPath)
}

func spawnSwapAndRelaunchHelper(scriptArgs: [String]) throws {
  let innerScript = """
  PID="$1"
  NEW_APP="$2"
  TARGET_APP="$3"
  WORK_DIR="$4"
  echo "[updater] start pid=$PID target=$TARGET_APP"
  for _ in $(seq 1 120); do
    if ! kill -0 "$PID" 2>/dev/null; then break; fi
    sleep 0.15
  done
  sleep 0.25
  BACKUP="${TARGET_APP}.old.$$"
  if [ -e "$TARGET_APP" ]; then
    mv "$TARGET_APP" "$BACKUP" || { echo "[updater] mv target->backup failed"; exit 1; }
  fi
  if mv "$NEW_APP" "$TARGET_APP"; then
    rm -rf "$BACKUP"
  else
    echo "[updater] mv new->target failed, restoring"
    if [ -e "$BACKUP" ]; then mv "$BACKUP" "$TARGET_APP"; fi
    exit 1
  fi
  /usr/bin/xattr -dr com.apple.quarantine "$TARGET_APP" 2>/dev/null || true
  rm -rf "$WORK_DIR"
  sleep 0.35
  /usr/bin/open -n "$TARGET_APP" || /usr/bin/open "$TARGET_APP"
  echo "[updater] relaunched $TARGET_APP"
  rm -f "$0"
  """
  let helperScript = URL(fileURLWithPath: NSTemporaryDirectory())
    .appendingPathComponent("muse-updater-\(UUID().uuidString.prefix(8)).sh")
  try innerScript.write(to: helperScript, atomically: true, encoding: .utf8)
  try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: helperScript.path)

  // Write updater log to user-private ~/Library/Logs/MuseSwitcher instead of world-writable /tmp
  let logDir = FileManager.default.homeDirectoryForCurrentUser
    .appendingPathComponent("Library/Logs/MuseSwitcher", isDirectory: true)
  try? FileManager.default.createDirectory(
    at: logDir,
    withIntermediateDirectories: true,
    attributes: [.posixPermissions: 0o700]
  )
  let logFile = logDir.appendingPathComponent("updater.log")

  // Launch truly detached via nohup so parent app termination never interrupts the swap/relaunch
  let launcher = Process()
  launcher.executableURL = URL(fileURLWithPath: "/bin/sh")
  launcher.arguments = [
    "-c",
    "nohup /bin/sh \"$1\" \"$2\" \"$3\" \"$4\" \"$5\" </dev/null >>\"$6\" 2>&1 &",
    "muse-updater-launcher",
    helperScript.path,
  ] + scriptArgs + [logFile.path]
  launcher.standardInput = FileHandle.nullDevice
  launcher.standardOutput = FileHandle.nullDevice
  launcher.standardError = FileHandle.nullDevice
  try launcher.run()
  launcher.waitUntilExit()
}
