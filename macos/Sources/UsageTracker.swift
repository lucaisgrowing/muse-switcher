import Foundation

struct ExternalApiUsage: Sendable {
  let inputTokens: Int64
  let outputTokens: Int64
  let totalTokens: Int64
  let exact: Bool
}

final class UsageTracker: @unchecked Sendable {
  private let lock = NSLock()
  private let fileURL: URL
  private var ledger: UsageLedger
  private var saveWorkItem: DispatchWorkItem?
  private let saveQueue = DispatchQueue(label: "com.museswitcher.usage.save", qos: .utility)

  init(userDataDir: URL) {
    self.fileURL = userDataDir.appendingPathComponent("usage-ledger.json")
    if let data = try? Data(contentsOf: self.fileURL),
       let decoded = try? JSONDecoder().decode(UsageLedger.self, from: data) {
      self.ledger = decoded
    } else {
      self.ledger = UsageLedger.empty()
    }
  }

  static func estimateTokens(_ text: String) -> Int64 {
    let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
    if trimmed.isEmpty { return 0 }
    var cjk: Double = 0
    var other: Double = 0
    for scalar in trimmed.unicodeScalars {
      let v = scalar.value
      if (0x4E00...0x9FFF).contains(v) ||
         (0x3400...0x4DBF).contains(v) ||
         (0x3000...0x303F).contains(v) ||
         (0xFF00...0xFFEF).contains(v) ||
         (0x3040...0x30FF).contains(v) ||
         (0xAC00...0xD7AF).contains(v) {
        cjk += 1
      } else {
        other += 1
      }
    }
    return max(1, Int64(ceil(cjk * 0.75 + other * 0.25)))
  }

  private static func todayDateKey() -> String {
    let fmt = DateFormatter()
    fmt.locale = Locale(identifier: "en_US_POSIX")
    fmt.dateFormat = "yyyy-MM-dd"
    return fmt.string(from: Date())
  }

  private static func currentHourStartMs() -> Int64 {
    let ms = nowMs()
    return (ms / 3_600_000) * 3_600_000
  }

  private func ensureTodayIndexLocked() -> Int {
    let key = Self.todayDateKey()
    if let idx = ledger.days.firstIndex(where: { $0.date == key }) {
      return idx
    }
    ledger.days.append(UsageDayBucket(date: key, museAccounts: [:], byokModels: [:]))
    if ledger.days.count > 365 {
      ledger.days.sort { $0.date < $1.date }
      ledger.days.removeFirst(ledger.days.count - 365)
    }
    return ledger.days.firstIndex(where: { $0.date == key }) ?? max(0, ledger.days.count - 1)
  }

  private func ensureCurrentHourIndexLocked() -> Int {
    let hourStart = Self.currentHourStartMs()
    var hours = ledger.hours ?? []
    if let idx = hours.firstIndex(where: { $0.hourStartMs == hourStart }) {
      ledger.hours = hours
      return idx
    }
    hours.append(UsageHourBucket(hourStartMs: hourStart, museAccounts: [:], byokModels: [:]))
    if hours.count > 168 {
      hours.sort { $0.hourStartMs < $1.hourStartMs }
      hours.removeFirst(hours.count - 168)
    }
    ledger.hours = hours
    return hours.firstIndex(where: { $0.hourStartMs == hourStart }) ?? max(0, hours.count - 1)
  }

  private func scheduleSaveLocked() {
    ledger.updatedAtMs = nowMs()
    let snapshotCopy = ledger
    saveWorkItem?.cancel()
    let item = DispatchWorkItem { [fileURL] in
      let enc = JSONEncoder()
      enc.outputFormatting = [.prettyPrinted, .sortedKeys]
      if let data = try? enc.encode(snapshotCopy) {
        try? data.write(to: fileURL, options: .atomic)
        try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: fileURL.path)
      }
    }
    saveWorkItem = item
    saveQueue.asyncAfter(deadline: .now() + 0.6, execute: item)
  }

  func snapshot() -> UsageLedger {
    lock.lock()
    defer { lock.unlock() }
    return ledger
  }

  func recordMuseQuota(accountId: String, alias: String, usedPercent: Int) -> Bool {
    let clamped = max(0, min(100, usedPercent))
    lock.lock()
    defer { lock.unlock() }
    let idx = ensureTodayIndexLocked()
    var rec = ledger.days[idx].museAccounts[accountId] ?? MuseAccountDayUsage(
      accountId: accountId,
      alias: alias,
      turns: 0,
      estimatedInputTokens: 0,
      estimatedOutputTokens: 0,
      quotaDeltaPercent: 0,
      lastSeenUsedPercent: nil
    )
    if !alias.isEmpty { rec.alias = alias }
    var changed = false
    var quotaDelta = 0
    if let prev = rec.lastSeenUsedPercent {
      if clamped > prev {
        quotaDelta = clamped - prev
        rec.quotaDeltaPercent += quotaDelta
        changed = true
      }
      if clamped != prev {
        rec.lastSeenUsedPercent = clamped
        changed = true
      }
    } else {
      rec.lastSeenUsedPercent = clamped
      changed = true
    }
    ledger.days[idx].museAccounts[accountId] = rec
    if quotaDelta > 0 {
      let hIdx = ensureCurrentHourIndexLocked()
      var hRec = ledger.hours?[hIdx].museAccounts[accountId] ?? MuseAccountDayUsage(
        accountId: accountId,
        alias: alias,
        turns: 0,
        estimatedInputTokens: 0,
        estimatedOutputTokens: 0,
        quotaDeltaPercent: 0,
        lastSeenUsedPercent: clamped
      )
      if !alias.isEmpty { hRec.alias = alias }
      hRec.quotaDeltaPercent += quotaDelta
      hRec.lastSeenUsedPercent = clamped
      ledger.hours?[hIdx].museAccounts[accountId] = hRec
    }
    if changed { scheduleSaveLocked() }
    return changed
  }

  func recordMuseTurn(accountId: String, alias: String, inputText: String, outputText: String) {
    let inTok = Self.estimateTokens(inputText)
    let outTok = Self.estimateTokens(outputText)
    if inTok == 0 && outTok == 0 { return }
    lock.lock()
    defer { lock.unlock() }
    let idx = ensureTodayIndexLocked()
    var rec = ledger.days[idx].museAccounts[accountId] ?? MuseAccountDayUsage(
      accountId: accountId,
      alias: alias,
      turns: 0,
      estimatedInputTokens: 0,
      estimatedOutputTokens: 0,
      quotaDeltaPercent: 0,
      lastSeenUsedPercent: nil
    )
    if !alias.isEmpty { rec.alias = alias }
    rec.turns += 1
    rec.estimatedInputTokens += inTok
    rec.estimatedOutputTokens += outTok
    ledger.days[idx].museAccounts[accountId] = rec

    let hIdx = ensureCurrentHourIndexLocked()
    var hRec = ledger.hours?[hIdx].museAccounts[accountId] ?? MuseAccountDayUsage(
      accountId: accountId,
      alias: alias,
      turns: 0,
      estimatedInputTokens: 0,
      estimatedOutputTokens: 0,
      quotaDeltaPercent: 0,
      lastSeenUsedPercent: rec.lastSeenUsedPercent
    )
    if !alias.isEmpty { hRec.alias = alias }
    hRec.turns += 1
    hRec.estimatedInputTokens += inTok
    hRec.estimatedOutputTokens += outTok
    ledger.hours?[hIdx].museAccounts[accountId] = hRec
    scheduleSaveLocked()
  }

  func recordByok(
    source: String,
    providerId: String,
    providerName: String,
    model: String,
    inputTokens: Int64,
    outputTokens: Int64,
    totalTokens: Int64,
    exact: Bool
  ) {
    let cleanModel = model.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "default" : model.trimmingCharacters(in: .whitespacesAndNewlines)
    let key = "\(source)::\(providerId)::\(cleanModel)"
    let inp = max(0, inputTokens)
    let out = max(0, outputTokens)
    let tot = max(inp + out, max(0, totalTokens))
    lock.lock()
    defer { lock.unlock() }
    let idx = ensureTodayIndexLocked()
    var rec = ledger.days[idx].byokModels[key] ?? ByokModelDayUsage(
      source: source,
      providerId: providerId,
      providerName: providerName.isEmpty ? providerId : providerName,
      model: cleanModel,
      requests: 0,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      exactRequests: 0
    )
    if !providerName.isEmpty { rec.providerName = providerName }
    rec.requests += 1
    rec.inputTokens += inp
    rec.outputTokens += out
    rec.totalTokens += tot
    if exact { rec.exactRequests += 1 }
    ledger.days[idx].byokModels[key] = rec

    let hIdx = ensureCurrentHourIndexLocked()
    var hRec = ledger.hours?[hIdx].byokModels[key] ?? ByokModelDayUsage(
      source: source,
      providerId: providerId,
      providerName: providerName.isEmpty ? providerId : providerName,
      model: cleanModel,
      requests: 0,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      exactRequests: 0
    )
    if !providerName.isEmpty { hRec.providerName = providerName }
    hRec.requests += 1
    hRec.inputTokens += inp
    hRec.outputTokens += out
    hRec.totalTokens += tot
    if exact { hRec.exactRequests += 1 }
    ledger.hours?[hIdx].byokModels[key] = hRec
    scheduleSaveLocked()
  }

  func reset(scope: String) {
    lock.lock()
    defer { lock.unlock() }
    switch scope {
    case "muse":
      for i in ledger.days.indices {
        ledger.days[i].museAccounts = [:]
      }
      ledger.days.removeAll { $0.museAccounts.isEmpty && $0.byokModels.isEmpty }
      if var hours = ledger.hours {
        for i in hours.indices { hours[i].museAccounts = [:] }
        hours.removeAll { $0.museAccounts.isEmpty && $0.byokModels.isEmpty }
        ledger.hours = hours
      }
    case "byok":
      for i in ledger.days.indices {
        ledger.days[i].byokModels = [:]
      }
      ledger.days.removeAll { $0.museAccounts.isEmpty && $0.byokModels.isEmpty }
      if var hours = ledger.hours {
        for i in hours.indices { hours[i].byokModels = [:] }
        hours.removeAll { $0.museAccounts.isEmpty && $0.byokModels.isEmpty }
        ledger.hours = hours
      }
    default:
      ledger.days = []
      ledger.hours = []
    }
    scheduleSaveLocked()
  }
}
