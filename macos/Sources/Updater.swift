import AppKit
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

  do {
    let (data, resp) = try await URLSession.shared.data(for: req)
    let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
    guard (200..<300).contains(code) else {
      state.status = "error"
      state.message = code == 404 ? "仓库暂未发布任何 Release" : "检查更新失败（HTTP \(code)）"
      return state
    }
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
    state.publishedAt = publishedAt
    state.status = hasUpdate ? "available" : "up_to_date"
    state.message = hasUpdate ? "发现新版本 v\(latest)" : "当前已是最新版本（v\(currentVersion)）"
    return state
  } catch {
    state.status = "error"
    state.message = "检查更新网络失败：\(error.localizedDescription)"
    return state
  }
}

func downloadAndPrepareAutoUpdate(
  downloadUrl: String,
  expectedSize: Int64?,
  currentVersion: String,
  onProgress: @escaping @Sendable (String, Double, String) -> Void
) async throws -> (scriptArgs: [String], targetAppPath: String) {
  guard let url = URL(string: downloadUrl) else {
    throw AppError("下载地址无效")
  }
  guard downloadUrl.lowercased().hasSuffix(".zip") else {
    throw AppError("当前 Release 仅提供非 ZIP 安装包，请点击「前往 GitHub 下载」手动安装")
  }

  let workDir = FileManager.default.temporaryDirectory
    .appendingPathComponent("muse-switcher-update-\(UUID().uuidString.prefix(8))", isDirectory: true)
  try FileManager.default.createDirectory(at: workDir, withIntermediateDirectories: true)
  let zipFile = workDir.appendingPathComponent("update.zip")
  let extractDir = workDir.appendingPathComponent("extracted", isDirectory: true)
  try FileManager.default.createDirectory(at: extractDir, withIntermediateDirectories: true)

  onProgress("downloading", 0.05, "正在连接 GitHub 下载更新包…")

  var req = URLRequest(url: url, timeoutInterval: 180)
  req.setValue("MuseSwitcher/\(currentVersion)", forHTTPHeaderField: "User-Agent")

  let (bytes, resp) = try await URLSession.shared.bytes(for: req)
  let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
  guard (200..<300).contains(code) else {
    throw AppError("下载更新包失败（HTTP \(code)）")
  }

  let totalBytes = max(expectedSize ?? 0, resp.expectedContentLength)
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
    try? FileManager.default.removeItem(at: workDir)
    throw error
  }

  onProgress("installing", 0.86, "正在解压更新包…")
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
  let script = """
  PID="$1"
  NEW_APP="$2"
  TARGET_APP="$3"
  WORK_DIR="$4"
  for _ in $(seq 1 100); do
    if ! kill -0 "$PID" 2>/dev/null; then break; fi
    sleep 0.15
  done
  BACKUP="${TARGET_APP}.old.$$"
  if [ -e "$TARGET_APP" ]; then
    mv "$TARGET_APP" "$BACKUP" || exit 1
  fi
  if mv "$NEW_APP" "$TARGET_APP"; then
    rm -rf "$BACKUP"
  else
    if [ -e "$BACKUP" ]; then mv "$BACKUP" "$TARGET_APP"; fi
    exit 1
  fi
  /usr/bin/xattr -dr com.apple.quarantine "$TARGET_APP" 2>/dev/null || true
  rm -rf "$WORK_DIR"
  /usr/bin/open -n "$TARGET_APP"
  """
  let proc = Process()
  proc.executableURL = URL(fileURLWithPath: "/bin/sh")
  proc.arguments = ["-c", script, "muse-updater"] + scriptArgs
  proc.standardInput = FileHandle.nullDevice
  proc.standardOutput = FileHandle.nullDevice
  proc.standardError = FileHandle.nullDevice
  try proc.run()
}
