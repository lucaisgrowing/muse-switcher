import AppKit
import Foundation

/// Strictly sandboxed local computer bridge for Muse Switcher (macOS).
/// Every filesystem and shell path is canonicalized (symlink-resolved) and checked
/// with component-boundary prefix matching against user-configured whitelisted directories.
enum LocalBridgeService {
  private static let maxReadBytes = 128 * 1024
  private static let maxWriteBytes = 512 * 1024
  private static let maxOutputChars = 32 * 1024

  static func isPathWithinAllowedDir(targetPath: String, allowedDirPath: String) -> Bool {
    let normRoot = allowedDirPath == "/" ? "/" : (allowedDirPath.hasSuffix("/") ? String(allowedDirPath.dropLast()) : allowedDirPath)
    if targetPath == normRoot { return true }
    if normRoot == "/" { return targetPath.hasPrefix("/") }
    return targetPath.hasPrefix(normRoot + "/")
  }

  struct BridgeError: Error {
    let message: String
  }

  static func resolveWhitelistedUrl(
    rawPath: String,
    allowedDirs: [String],
    allowNonExistentLeaf: Bool = false
  ) -> Result<URL, BridgeError> {
    let trimmed = rawPath.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return .failure(BridgeError(message: "路径不能为空")) }
    let expanded = (trimmed as NSString).expandingTildeInPath
    let fm = FileManager.default

    let canonicalRoots: [String] = allowedDirs
      .map { ($0.trimmingCharacters(in: .whitespacesAndNewlines) as NSString).expandingTildeInPath }
      .filter { !$0.isEmpty }
      .compactMap { dir -> String? in
        var isDir: ObjCBool = false
        guard fm.fileExists(atPath: dir, isDirectory: &isDir), isDir.boolValue else { return nil }
        return URL(fileURLWithPath: dir).resolvingSymlinksInPath().standardizedFileURL.path
      }
    guard !canonicalRoots.isEmpty else {
      return .failure(BridgeError(message: "尚未配置有效的本机白名单目录，请先在「本机电脑桥接」中添加目录"))
    }

    let candidateUrl: URL
    if fm.fileExists(atPath: expanded) {
      candidateUrl = URL(fileURLWithPath: expanded).resolvingSymlinksInPath().standardizedFileURL
    } else if allowNonExistentLeaf {
      var lst = stat()
      if lstat(expanded, &lst) == 0 {
        return .failure(BridgeError(message: "访问被拒绝：目标路径是悬空符号链接"))
      }
      let rawUrl = URL(fileURLWithPath: expanded).standardizedFileURL
      let leaf = rawUrl.lastPathComponent
      guard !leaf.isEmpty, leaf != ".", leaf != "..", !leaf.contains("/") else {
        return .failure(BridgeError(message: "无效的文件名"))
      }
      let parentUrl = rawUrl.deletingLastPathComponent()
      var isDir: ObjCBool = false
      guard fm.fileExists(atPath: parentUrl.path, isDirectory: &isDir), isDir.boolValue else {
        return .failure(BridgeError(message: "目标父目录不存在：\(parentUrl.path)"))
      }
      let canonicalParent = parentUrl.resolvingSymlinksInPath().standardizedFileURL
      candidateUrl = canonicalParent.appendingPathComponent(leaf)
    } else {
      return .failure(BridgeError(message: "路径不存在：\(trimmed)"))
    }

    let targetPath = candidateUrl.path
    guard canonicalRoots.contains(where: { isPathWithinAllowedDir(targetPath: targetPath, allowedDirPath: $0) }) else {
      return .failure(BridgeError(message: "访问被拒绝：目标路径不在已授权白名单目录内"))
    }
    return .success(candidateUrl)
  }

  static func execute(
    tool: String,
    args: [String: Any],
    config: LocalBridgeConfig
  ) async -> [String: Any] {
    guard config.enabled else {
      return ["ok": false, "tool": tool, "error": "本机电脑桥接未开启"]
    }

    switch tool {
    case "fs_list_dir":
      let rawPath = (args["path"] as? String) ?? ""
      switch resolveWhitelistedUrl(rawPath: rawPath, allowedDirs: config.allowedDirs) {
      case .failure(let err):
        return ["ok": false, "tool": tool, "error": err.message]
      case .success(let dirUrl):
        do {
          let items = try FileManager.default.contentsOfDirectory(
            at: dirUrl,
            includingPropertiesForKeys: [.isDirectoryKey, .fileSizeKey],
            options: [.skipsHiddenFiles]
          )
          let sorted = items.sorted { $0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending }
          let lines = sorted.prefix(200).map { item -> String in
            let vals = try? item.resourceValues(forKeys: [.isDirectoryKey, .fileSizeKey])
            let isDir = vals?.isDirectory ?? false
            if isDir { return "[DIR]  \(item.lastPathComponent)/" }
            let sz = vals?.fileSize ?? 0
            return "[FILE] \(item.lastPathComponent) (\(sz) B)"
          }
          let suffix = sorted.count > 200 ? "\n...(\(sorted.count - 200) more items)" : ""
          return ["ok": true, "tool": tool, "output": lines.joined(separator: "\n") + suffix]
        } catch {
          return ["ok": false, "tool": tool, "error": error.localizedDescription]
        }
      }

    case "fs_read_file":
      let rawPath = (args["path"] as? String) ?? ""
      switch resolveWhitelistedUrl(rawPath: rawPath, allowedDirs: config.allowedDirs) {
      case .failure(let err):
        return ["ok": false, "tool": tool, "error": err.message]
      case .success(let fileUrl):
        do {
          let handle = try FileHandle(forReadingFrom: fileUrl)
          defer { try? handle.close() }
          let raw = (try handle.read(upToCount: maxReadBytes + 4)) ?? Data()
          let truncated = raw.count > maxReadBytes
          var clipped = truncated ? Data(raw.prefix(maxReadBytes)) : raw
          var decoded = String(data: clipped, encoding: .utf8)
          if decoded == nil && truncated {
            for trim in 1...3 where clipped.count > trim {
              let sub = clipped.prefix(clipped.count - trim)
              if let s = String(data: sub, encoding: .utf8) {
                decoded = s
                clipped = Data(sub)
                break
              }
            }
          }
          guard let text = decoded else {
            return ["ok": false, "tool": tool, "error": "文件不是有效的 UTF-8 文本"]
          }
          let note = truncated ? "\n...[truncated at 128 KB]" : ""
          return ["ok": true, "tool": tool, "output": text + note]
        } catch {
          return ["ok": false, "tool": tool, "error": error.localizedDescription]
        }
      }

    case "fs_write_file":
      let rawPath = (args["path"] as? String) ?? ""
      guard let content = args["content"] as? String else {
        return ["ok": false, "tool": tool, "error": "缺少 content 字段"]
      }
      let bytes = Data(content.utf8)
      guard bytes.count <= maxWriteBytes else {
        return ["ok": false, "tool": tool, "error": "写入内容超过 512 KB 上限"]
      }
      switch resolveWhitelistedUrl(rawPath: rawPath, allowedDirs: config.allowedDirs, allowNonExistentLeaf: true) {
      case .failure(let err):
        return ["ok": false, "tool": tool, "error": err.message]
      case .success(let fileUrl):
        do {
          try bytes.write(to: fileUrl, options: .atomic)
          return ["ok": true, "tool": tool, "output": "已写入 \(fileUrl.path)（\(bytes.count) 字节）"]
        } catch {
          return ["ok": false, "tool": tool, "error": error.localizedDescription]
        }
      }

    case "sys_open_path":
      let rawPath = (args["path"] as? String) ?? ""
      switch resolveWhitelistedUrl(rawPath: rawPath, allowedDirs: config.allowedDirs) {
      case .failure(let err):
        return ["ok": false, "tool": tool, "error": err.message]
      case .success(let targetUrl):
        let opened = await MainActor.run { NSWorkspace.shared.open(targetUrl) }
        return opened
          ? ["ok": true, "tool": tool, "output": "已使用系统默认应用打开 \(targetUrl.path)"]
          : ["ok": false, "tool": tool, "error": "无法打开目标路径"]
      }

    case "shell_run":
      guard config.allowShell else {
        return ["ok": false, "tool": tool, "error": "本机终端命令执行未开启，请在「本机电脑桥接」中手动启用"]
      }
      let cmd = ((args["command"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
      guard !cmd.isEmpty else { return ["ok": false, "tool": tool, "error": "command 不能为空"] }
      let rawCwd = ((args["cwd"] as? String) ?? config.allowedDirs.first ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
      switch resolveWhitelistedUrl(rawPath: rawCwd, allowedDirs: config.allowedDirs) {
      case .failure(let err):
        return ["ok": false, "tool": tool, "error": err.message]
      case .success(let cwdUrl):
        return await runSandboxedShell(command: cmd, cwd: cwdUrl)
      }

    default:
      return ["ok": false, "tool": tool, "error": "不支持的工具：\(tool)"]
    }
  }

  private static func runSandboxedShell(command: String, cwd: URL) async -> [String: Any] {
    await withCheckedContinuation { cont in
      DispatchQueue.global(qos: .userInitiated).async {
        let proc = Process()
        proc.executableURL = URL(fileURLWithPath: "/bin/zsh")
        proc.arguments = ["-lc", command]
        proc.currentDirectoryURL = cwd
        let outPipe = Pipe()
        let errPipe = Pipe()
        proc.standardOutput = outPipe
        proc.standardError = errPipe
        do {
          try proc.run()
        } catch {
          cont.resume(returning: ["ok": false, "tool": "shell_run", "error": error.localizedDescription])
          return
        }
        var timedOut = false
        let timer = DispatchSource.makeTimerSource(queue: DispatchQueue.global())
        timer.schedule(deadline: .now() + 15)
        timer.setEventHandler {
          if proc.isRunning {
            timedOut = true
            proc.terminate()
            let pid = proc.processIdentifier
            DispatchQueue.global().asyncAfter(deadline: .now() + 1.5) {
              if proc.isRunning {
                kill(pid, SIGKILL)
              }
            }
          }
        }
        timer.resume()

        let maxPipeBytes = maxOutputChars * 2
        let readGroup = DispatchGroup()
        var outData = Data()
        var errData = Data()
        readGroup.enter()
        DispatchQueue.global(qos: .utility).async {
          outData = (try? outPipe.fileHandleForReading.read(upToCount: maxPipeBytes)) ?? Data()
          try? outPipe.fileHandleForReading.close()
          readGroup.leave()
        }
        readGroup.enter()
        DispatchQueue.global(qos: .utility).async {
          errData = (try? errPipe.fileHandleForReading.read(upToCount: maxPipeBytes)) ?? Data()
          try? errPipe.fileHandleForReading.close()
          readGroup.leave()
        }
        proc.waitUntilExit()
        timer.cancel()
        _ = readGroup.wait(timeout: .now() + 2)

        if timedOut {
          cont.resume(returning: ["ok": false, "tool": "shell_run", "error": "命令执行超时（15 秒）"])
          return
        }

        let outStr = String(decoding: outData, as: UTF8.self)
        let errStr = String(decoding: errData, as: UTF8.self)
        var combined = "exitCode=\(proc.terminationStatus)\n"
        if !outStr.isEmpty { combined += outStr }
        if !errStr.isEmpty { combined += (outStr.isEmpty ? "" : "\n--- stderr ---\n") + errStr }
        if combined.count > maxOutputChars {
          combined = String(combined.prefix(maxOutputChars)) + "\n...[truncated]"
        }
        cont.resume(returning: [
          "ok": proc.terminationStatus == 0,
          "tool": "shell_run",
          "output": combined
        ])
      }
    }
  }
}
