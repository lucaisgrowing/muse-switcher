import Foundation

enum GroupThreadHelper {
  static func isMuseHost(_ host: String) -> Bool {
    let h = host.trimmingCharacters(in: .whitespacesAndNewlines)
      .trimmingCharacters(in: CharacterSet(charactersIn: "."))
      .lowercased()
    return h == "muse.ai" || h.hasSuffix(".muse.ai")
  }

  static func isPlaceholderThreadId(_ id: String) -> Bool {
    let norm = id.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    return ["new", "new-chat", "new_chat", "create", "draft", "undefined", "null"].contains(norm)
  }

  static func normalizeGroupThreadUrl(_ raw: String, patterns: [String]) -> String? {
    guard let url = URL(string: raw.trimmingCharacters(in: .whitespacesAndNewlines)),
          url.scheme?.lowercased() == "https",
          let hostRaw = url.host else { return nil }
    let host = hostRaw.trimmingCharacters(in: CharacterSet(charactersIn: ".")).lowercased()
    guard isMuseHost(host) else { return nil }
    let path = url.path.hasSuffix("/") ? String(url.path.dropLast()) : url.path
    guard !path.isEmpty else { return nil }
    let matches = patterns.contains { rawPat in
      let pat = rawPat.trimmingCharacters(in: .whitespacesAndNewlines)
      if pat.isEmpty { return false }
      if pat.hasPrefix("/") {
        if pat.hasSuffix("/") {
          return path.hasPrefix(pat) && path.count > pat.count
        } else {
          return path.hasPrefix(pat + "/") && path.count > pat.count + 1
        }
      } else if pat.contains("=") {
        return (url.query ?? "").split(separator: "&").contains { pair in
          pair.hasPrefix(pat) && pair.count > pat.count
        }
      } else {
        return path.contains(pat)
      }
    }
    guard matches else { return nil }
    let segs = path.split(separator: "/").map(String.init)
    if segs.count >= 2 {
      let decoded = segs[1].removingPercentEncoding ?? segs[1]
      if isPlaceholderThreadId(decoded) { return nil }
    }
    return "https://\(host)\(path)"
  }

  static func threadIdFromUrl(_ raw: String) -> String? {
    guard let url = URL(string: raw.trimmingCharacters(in: .whitespacesAndNewlines)),
          url.scheme?.lowercased() == "https",
          let hostRaw = url.host else { return nil }
    let host = hostRaw.trimmingCharacters(in: CharacterSet(charactersIn: ".")).lowercased()
    guard isMuseHost(host) else { return nil }
    let segs = url.path.split(separator: "/").map(String.init)
    guard segs.count >= 2, ["c", "chat", "thread", "s"].contains(segs[0]) else { return nil }
    let id = segs[1].removingPercentEncoding ?? segs[1]
    if id.isEmpty || isPlaceholderThreadId(id) { return nil }
    return id
  }

  static func normalizeMusePageUrl(_ raw: String) -> String? {
    guard let url = URL(string: raw.trimmingCharacters(in: .whitespacesAndNewlines)),
          url.scheme?.lowercased() == "https",
          let hostRaw = url.host else { return nil }
    let host = hostRaw.trimmingCharacters(in: CharacterSet(charactersIn: ".")).lowercased()
    guard isMuseHost(host) else { return nil }
    let path = url.path.isEmpty ? "/" : url.path
    return "https://\(host)\(path)"
  }

  static func boundThreadUrlMismatch(currentUrl: String, boundThreadUrl: String?) -> Bool {
    guard let bound = boundThreadUrl, !bound.isEmpty else { return false }
    if let boundId = threadIdFromUrl(bound) {
      return threadIdFromUrl(currentUrl) != boundId
    }
    guard let boundNorm = normalizeMusePageUrl(bound) else { return false }
    guard let curNorm = normalizeMusePageUrl(currentUrl) else { return true }
    let trim: (String) -> String = { $0.hasSuffix("/") ? String($0.dropLast()) : $0 }
    return trim(curNorm) != trim(boundNorm)
  }

  static func captureThreadUrl(wvUrl: String, jsLocationHref: String?, anchored: Bool, patterns: [String]) -> String? {
    _ = anchored
    if let href = jsLocationHref?.trimmingCharacters(in: .whitespacesAndNewlines), !href.isEmpty {
      if normalizeMusePageUrl(href) != nil {
        return normalizeGroupThreadUrl(href, patterns: patterns)
      }
    }
    return normalizeGroupThreadUrl(wvUrl, patterns: patterns)
  }

  static func probeThreadUrl(probe: [String: Any], patterns: [String]) -> String? {
    if let url = probe["url"] as? String, let norm = normalizeGroupThreadUrl(url, patterns: patterns) {
      return norm
    }
    guard let pathname = probe["pathname"] as? String, pathname.hasPrefix("/") else { return nil }
    return normalizeGroupThreadUrl("https://muse.ai\(pathname)", patterns: patterns)
  }

  static func canAdoptCurrentEmptyThread(probe: [String: Any], patterns: [String]) -> String? {
    let hasComposer = (probe["hasComposer"] as? Bool) ?? false
    let composerEmpty = (probe["composerEmpty"] as? Bool) ?? false
    let loggedOut = (probe["loggedOut"] as? Bool) ?? false
    let pageError = (probe["pageError"] as? Bool) ?? false
    guard hasComposer, composerEmpty, !loggedOut, !pageError else { return nil }
    guard let formalUrl = probeThreadUrl(probe: probe, patterns: patterns) else { return nil }
    let msgCount = (probe["messageNodeCount"] as? Int) ?? 0
    guard msgCount == 0 else { return nil }
    let msgListLen = (probe["messageListTextLength"] as? Int) ?? -1
    let mainLen = (probe["mainTextLength"] as? Int) ?? -1
    let measured = msgListLen >= 0 ? msgListLen : mainLen
    guard measured >= 0, measured <= 160 else { return nil }
    return formalUrl
  }

  static func urlMismatchBlocked(
    managerUrlMismatch: Bool,
    managerUrlMatch: Bool,
    jsUrlMismatch: Bool,
    jsUrlMatch: Bool,
    anchorTrusted: Bool,
    boundThreadId: String?,
    currentThreadId: String?,
    staleBoundRecovery: Bool
  ) -> Bool {
    if let bound = boundThreadId, !bound.isEmpty,
       let cur = currentThreadId, !cur.isEmpty,
       bound != cur, !staleBoundRecovery {
      return true
    }
    return !anchorTrusted && !managerUrlMatch && !jsUrlMatch && (managerUrlMismatch || jsUrlMismatch)
  }

  static func staleBoundRecovery(
    expectedNewThread: Bool,
    boundThreadId: String?,
    currentThreadId: String?,
    anchorConfirmed: Bool,
    anchorEvidence: String?,
    boundLockedOrSampled: Bool
  ) -> Bool {
    guard !boundLockedOrSampled, expectedNewThread, anchorConfirmed else { return false }
    guard anchorEvidence == "user_turn" || anchorEvidence == "end_marker" else { return false }
    guard let bound = boundThreadId, let cur = currentThreadId,
          !cur.isEmpty, !isPlaceholderThreadId(cur), bound != cur else { return false }
    return true
  }

  static func mismatchPreservedDone(mismatchMs: Int, candidateLen: Int) -> Bool {
    _ = mismatchMs
    _ = candidateLen
    return false
  }

  static func mismatchAction(
    isForeground: Bool,
    mismatchMs: Int,
    returnAttempts: Int,
    navigateRecoveryDone: Bool,
    hasCandidate: Bool
  ) -> String {
    if isForeground {
      if hasCandidate {
        return mismatchMs >= 180_000 ? "error_foreground" : "preserve_candidate"
      }
      return mismatchMs >= 120_000 ? "error_foreground" : "wait_foreground"
    }
    if navigateRecoveryDone {
      return mismatchMs >= 180_000 ? "error_background" : "wait_background"
    }
    if returnAttempts >= 4 && mismatchMs >= 45_000 { return "navigate_recover" }
    if mismatchMs >= 3_000 && returnAttempts < 6 { return "return" }
    return "wait_background"
  }

  static func stalledRetryAction(
    strongDelivery: Bool,
    anchorConfirmed: Bool,
    strongGenerating: Bool,
    stillUnsent: Bool?,
    composerHasPrompt: Bool?,
    candidateLength: Int,
    sendRetries: Int,
    expectedNewThread: Bool,
    newThreadCreated: Bool,
    statusSending: Bool
  ) -> String {
    if candidateLength > 0 || strongDelivery { return "wait_generating" }
    let newThreadMissing = expectedNewThread && !newThreadCreated
    if statusSending && (newThreadMissing || !anchorConfirmed) {
      return sendRetries >= 3 ? "error_still_unsent" : "retry_send"
    }
    if anchorConfirmed && !newThreadMissing { return "wait_generating" }
    if stillUnsent == true {
      return sendRetries >= 3 ? "error_still_unsent" : "retry_send"
    }
    if strongGenerating || stillUnsent == false || composerHasPrompt == false {
      return "wait_generating"
    }
    return sendRetries >= 3 ? "error_still_unsent" : "retry_send"
  }

  static func sendingStallAction(
    strongDelivery: Bool,
    statusSending: Bool,
    sendingStatusMs: Int,
    candidateLength: Int,
    assistantTurnPresent: Bool,
    networkActive: Bool,
    reconcileDone: Bool
  ) -> String {
    if !strongDelivery || !statusSending || sendingStatusMs < 45_000 || candidateLength > 0 || assistantTurnPresent || networkActive {
      return "wait_generating"
    }
    return reconcileDone ? "error_sending_stall" : "reconcile_reload"
  }
}
