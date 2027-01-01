import Foundation

struct MemberKey: Codable, Equatable, Hashable {
  var kind: String // "muse" | "api" | "cli"
  var id: String

  var keyId: String { "\(kind):\(id)" }
}

struct QuotaDetail: Codable, Equatable {
  var planLabel: String
  var planValue: String
  var planSubtext: String?
  var planUsedPercent: Int?
  var extraLabel: String?
  var extraValue: String?
  var extraSubtext: String?
  var extraUsedPercent: Int?
}

struct MuseAccountRecord: Codable, Equatable {
  var id: String
  var alias: String
  var email: String?
  var displayName: String?
  var note: String
  var createdAtMs: Int64
  var autoAlias: Bool
  var proxyUrl: String?
  var timezone: String?
  var avatarUrl: String?
  var quotaText: String?
  var quotaPercent: Int?
  var quotaDetail: QuotaDetail?
  var authState: String // "unknown" | "authenticated" | "logged_out"
  var cookieExpiresAtMs: Int64?
  var cookieSessionOnly: Bool
  var lastSyncedAtMs: Int64?
  var pinned: Bool = false
  var tags: [String] = []
  var emailLocked: Bool = false

  enum CodingKeys: String, CodingKey {
    case id, alias, email, displayName, note, createdAtMs, autoAlias, proxyUrl, timezone
    case avatarUrl, quotaText, quotaPercent, quotaDetail, authState, cookieExpiresAtMs
    case cookieSessionOnly, lastSyncedAtMs, pinned, tags, emailLocked
  }

  init(
    id: String, alias: String, email: String?, displayName: String?, note: String,
    createdAtMs: Int64, autoAlias: Bool, proxyUrl: String?, timezone: String?,
    avatarUrl: String?, quotaText: String?, quotaPercent: Int?, quotaDetail: QuotaDetail?,
    authState: String, cookieExpiresAtMs: Int64?, cookieSessionOnly: Bool, lastSyncedAtMs: Int64?,
    pinned: Bool = false, tags: [String] = [], emailLocked: Bool = false
  ) {
    self.id = id; self.alias = alias; self.email = email; self.displayName = displayName
    self.note = note; self.createdAtMs = createdAtMs; self.autoAlias = autoAlias
    self.proxyUrl = proxyUrl; self.timezone = timezone; self.avatarUrl = avatarUrl
    self.quotaText = quotaText; self.quotaPercent = quotaPercent; self.quotaDetail = quotaDetail
    self.authState = authState; self.cookieExpiresAtMs = cookieExpiresAtMs
    self.cookieSessionOnly = cookieSessionOnly; self.lastSyncedAtMs = lastSyncedAtMs
    self.pinned = pinned; self.tags = tags; self.emailLocked = emailLocked
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decode(String.self, forKey: .id)
    alias = try c.decode(String.self, forKey: .alias)
    email = try c.decodeIfPresent(String.self, forKey: .email)
    displayName = try c.decodeIfPresent(String.self, forKey: .displayName)
    note = try c.decodeIfPresent(String.self, forKey: .note) ?? ""
    createdAtMs = try c.decodeIfPresent(Int64.self, forKey: .createdAtMs) ?? nowMs()
    autoAlias = try c.decodeIfPresent(Bool.self, forKey: .autoAlias) ?? false
    proxyUrl = try c.decodeIfPresent(String.self, forKey: .proxyUrl)
    timezone = try c.decodeIfPresent(String.self, forKey: .timezone)
    avatarUrl = try c.decodeIfPresent(String.self, forKey: .avatarUrl)
    quotaText = try c.decodeIfPresent(String.self, forKey: .quotaText)
    quotaPercent = try c.decodeIfPresent(Int.self, forKey: .quotaPercent)
    quotaDetail = try c.decodeIfPresent(QuotaDetail.self, forKey: .quotaDetail)
    authState = try c.decodeIfPresent(String.self, forKey: .authState) ?? "unknown"
    cookieExpiresAtMs = try c.decodeIfPresent(Int64.self, forKey: .cookieExpiresAtMs)
    cookieSessionOnly = try c.decodeIfPresent(Bool.self, forKey: .cookieSessionOnly) ?? false
    lastSyncedAtMs = try c.decodeIfPresent(Int64.self, forKey: .lastSyncedAtMs)
    pinned = try c.decodeIfPresent(Bool.self, forKey: .pinned) ?? false
    tags = try c.decodeIfPresent([String].self, forKey: .tags) ?? []
    emailLocked = try c.decodeIfPresent(Bool.self, forKey: .emailLocked) ?? false
  }
}

struct QuickPromptRecord: Codable, Equatable {
  var id: String
  var label: String
  var content: String
}

struct AccountPageError: Codable, Equatable {
  var accountId: String
  var message: String
}

struct AccountBotState: Codable, Equatable {
  var accountId: String
  var status: String // "idle" | "working" | "needs_auth"
  var autoApproveCount: Int?
  var videoLimitHit: Bool?
}

struct DownloadItemRecord: Codable, Equatable {
  var id: String
  var filename: String
  var path: String
  var receivedBytes: Int64
  var totalBytes: Int64
  var status: String // "downloading" | "done" | "error" | "canceled"
  var error: String?
  var updatedAtMs: Int64
}

struct ExternalAgentRecord: Codable, Equatable {
  var id: String
  var kind: String // "openai_api" | "local_cli"
  var name: String
  var baseUrl: String
  var apiKey: String
  var model: String
  var command: String
  var args: [String]
  var workdir: String?
  var createdAtMs: Int64

  enum CodingKeys: String, CodingKey {
    case id, kind, name, baseUrl, apiKey, model, command, args, workdir, createdAtMs
  }

  init(
    id: String, kind: String, name: String, baseUrl: String, apiKey: String,
    model: String, command: String, args: [String], workdir: String?, createdAtMs: Int64
  ) {
    self.id = id; self.kind = kind; self.name = name; self.baseUrl = baseUrl
    self.apiKey = apiKey; self.model = model; self.command = command
    self.args = args; self.workdir = workdir; self.createdAtMs = createdAtMs
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decode(String.self, forKey: .id)
    kind = (try? c.decodeIfPresent(String.self, forKey: .kind)) ?? "openai_api"
    name = (try? c.decodeIfPresent(String.self, forKey: .name)) ?? id
    baseUrl = (try? c.decodeIfPresent(String.self, forKey: .baseUrl)) ?? ""
    apiKey = (try? c.decodeIfPresent(String.self, forKey: .apiKey)) ?? ""
    model = (try? c.decodeIfPresent(String.self, forKey: .model)) ?? ""
    command = (try? c.decodeIfPresent(String.self, forKey: .command)) ?? ""
    args = (try? c.decodeIfPresent([String].self, forKey: .args)) ?? []
    workdir = try? c.decodeIfPresent(String.self, forKey: .workdir)
    createdAtMs = (try? c.decodeIfPresent(Int64.self, forKey: .createdAtMs)) ?? nowMs()
  }

  var memberKey: MemberKey {
    MemberKey(kind: kind == "openai_api" ? "api" : "cli", id: id)
  }
}

struct SkillRecord: Codable, Equatable {
  var id: String
  var name: String
  var slug: String
  var description: String
  var category: String
  var content: String
  var enabled: Bool
  var scope: String // "global" | "muse_chat" | "group_chat"
  var sourcePath: String?
  var pluginId: String?
  var updatedAtMs: Int64
}

struct PluginSlashCommand: Codable, Equatable {
  var command: String
  var title: String
  var description: String
  var template: String
}

struct PluginWebhookAction: Codable, Equatable {
  var id: String
  var name: String
  var description: String
  var url: String
  var method: String // "POST" | "GET"
  var headers: [String: String]
  var bodyTemplate: String
  var insertMode: String // "append_composer" | "copy" | "notify"

  enum CodingKeys: String, CodingKey {
    case id, name, description, url, method, headers, bodyTemplate, insertMode
  }

  init(
    id: String, name: String, description: String, url: String, method: String,
    headers: [String: String], bodyTemplate: String, insertMode: String
  ) {
    self.id = id; self.name = name; self.description = description; self.url = url
    self.method = method; self.headers = headers; self.bodyTemplate = bodyTemplate
    self.insertMode = insertMode
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decode(String.self, forKey: .id)
    name = (try? c.decodeIfPresent(String.self, forKey: .name)) ?? id
    description = (try? c.decodeIfPresent(String.self, forKey: .description)) ?? ""
    url = (try? c.decodeIfPresent(String.self, forKey: .url)) ?? ""
    method = (try? c.decodeIfPresent(String.self, forKey: .method)) ?? "POST"
    headers = (try? c.decodeIfPresent([String: String].self, forKey: .headers)) ?? [:]
    bodyTemplate = (try? c.decodeIfPresent(String.self, forKey: .bodyTemplate)) ?? ""
    insertMode = (try? c.decodeIfPresent(String.self, forKey: .insertMode)) ?? "append_composer"
  }
}

struct BundledSkillDef: Codable, Equatable {
  var name: String
  var slug: String?
  var description: String
  var category: String?
  var content: String
}

enum AnyCodableValue: Codable, Equatable {
  case string(String)
  case int(Int)
  case double(Double)
  case bool(Bool)
  case null

  init(from decoder: Decoder) throws {
    let c = try decoder.singleValueContainer()
    if c.decodeNil() { self = .null; return }
    if let b = try? c.decode(Bool.self) { self = .bool(b); return }
    if let i = try? c.decode(Int.self) { self = .int(i); return }
    if let d = try? c.decode(Double.self) { self = .double(d); return }
    if let s = try? c.decode(String.self) { self = .string(s); return }
    self = .null
  }

  func encode(to encoder: Encoder) throws {
    var c = encoder.singleValueContainer()
    switch self {
    case .string(let s): try c.encode(s)
    case .int(let i): try c.encode(i)
    case .double(let d): try c.encode(d)
    case .bool(let b): try c.encode(b)
    case .null: try c.encodeNil()
    }
  }

  var stringValue: String? {
    if case .string(let s) = self { return s }
    return nil
  }

  var intValue: Int? {
    switch self {
    case .int(let i): return i
    case .double(let d): return Int(d)
    default: return nil
    }
  }

  var boolValue: Bool? {
    if case .bool(let b) = self { return b }
    return nil
  }
}

struct PluginRecord: Codable, Equatable {
  var id: String
  var name: String
  var version: String
  var description: String
  var author: String
  var builtin: Bool
  var enabled: Bool
  var category: String
  var config: [String: AnyCodableValue]
  var customCss: String?
  var slashCommands: [PluginSlashCommand]?
  var webhooks: [PluginWebhookAction]?
  var bundledSkills: [BundledSkillDef]?
  var updatedAtMs: Int64
}

struct GroupSharedSkill: Codable, Equatable {
  var id: String
  var name: String
  var description: String
  var content: String
  var enabled: Bool
  var globalSkillId: String?
}

struct GroupMemberRole: Codable, Equatable {
  var member: MemberKey
  var role: String
}

struct GroupThreadBinding: Codable, Equatable {
  var member: MemberKey
  var threadUrl: String
  var updatedAtMs: Int64
}

struct GroupChatAttachment: Codable, Equatable {
  var id: String
  var name: String
  var mimeType: String
  var dataUrl: String
  var sizeBytes: Int?

  init(id: String = UUID().uuidString, name: String, mimeType: String, dataUrl: String, sizeBytes: Int? = nil) {
    self.id = id
    self.name = name
    self.mimeType = mimeType
    self.dataUrl = dataUrl
    self.sizeBytes = sizeBytes
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = (try? c.decodeIfPresent(String.self, forKey: .id)) ?? UUID().uuidString
    name = (try? c.decodeIfPresent(String.self, forKey: .name)) ?? "image.jpg"
    mimeType = (try? c.decodeIfPresent(String.self, forKey: .mimeType)) ?? "image/jpeg"
    dataUrl = (try? c.decodeIfPresent(String.self, forKey: .dataUrl)) ?? ""
    sizeBytes = try? c.decodeIfPresent(Int.self, forKey: .sizeBytes)
  }
}

struct GroupQuoteRef: Codable, Equatable {
  var messageId: String
  var senderName: String
  var snippet: String
}

struct GroupChatMessage: Codable, Equatable {
  var id: String
  var role: String // "user" | "assistant"
  var sender: MemberKey?
  var senderName: String
  var content: String
  var createdAtMs: Int64
  var status: String // "queued" | "sending" | "streaming" | "done" | "stopped" | "needs_auth" | "error"
  var targets: [MemberKey]
  var error: String?
  var stageLabel: String?
  var hopDepth: Int?
  var autoRoutedChannel: String?
  var attachments: [GroupChatAttachment]?
  var quote: GroupQuoteRef?

  enum CodingKeys: String, CodingKey {
    case id, role, sender, senderName, content, createdAtMs, status, targets
    case error, stageLabel, hopDepth, autoRoutedChannel, attachments, quote
  }

  init(
    id: String, role: String, sender: MemberKey?, senderName: String, content: String,
    createdAtMs: Int64, status: String, targets: [MemberKey], error: String?,
    stageLabel: String?, hopDepth: Int?, autoRoutedChannel: String?,
    attachments: [GroupChatAttachment]? = nil, quote: GroupQuoteRef? = nil
  ) {
    self.id = id; self.role = role; self.sender = sender; self.senderName = senderName
    self.content = content; self.createdAtMs = createdAtMs; self.status = status
    self.targets = targets; self.error = error; self.stageLabel = stageLabel
    self.hopDepth = hopDepth; self.autoRoutedChannel = autoRoutedChannel
    self.attachments = attachments; self.quote = quote
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decode(String.self, forKey: .id)
    role = (try? c.decodeIfPresent(String.self, forKey: .role)) ?? "assistant"
    sender = try? c.decodeIfPresent(MemberKey.self, forKey: .sender)
    senderName = (try? c.decodeIfPresent(String.self, forKey: .senderName)) ?? ""
    content = (try? c.decodeIfPresent(String.self, forKey: .content)) ?? ""
    createdAtMs = (try? c.decodeIfPresent(Int64.self, forKey: .createdAtMs)) ?? nowMs()
    status = (try? c.decodeIfPresent(String.self, forKey: .status)) ?? "done"
    targets = (try? c.decodeIfPresent([MemberKey].self, forKey: .targets)) ?? []
    error = try? c.decodeIfPresent(String.self, forKey: .error)
    stageLabel = try? c.decodeIfPresent(String.self, forKey: .stageLabel)
    hopDepth = try? c.decodeIfPresent(Int.self, forKey: .hopDepth)
    autoRoutedChannel = try? c.decodeIfPresent(String.self, forKey: .autoRoutedChannel)
    attachments = try? c.decodeIfPresent([GroupChatAttachment].self, forKey: .attachments)
    quote = try? c.decodeIfPresent(GroupQuoteRef.self, forKey: .quote)
  }
}

struct GroupChatRecord: Codable, Equatable {
  var id: String
  var name: String
  var members: [MemberKey]
  var createdAtMs: Int64
  var messages: [GroupChatMessage]
  var sharedContext: String
  var sharedSkills: [GroupSharedSkill]
  var memberRoles: [GroupMemberRole]
  var workflowMode: String // "parallel" | "review" | "a2a_relay"
  var maxRelayHops: Int
  var threadBindings: [GroupThreadBinding]

  enum CodingKeys: String, CodingKey {
    case id, name, members, createdAtMs, messages, sharedContext
    case sharedSkills, memberRoles, workflowMode, maxRelayHops, threadBindings
  }

  init(
    id: String, name: String, members: [MemberKey], createdAtMs: Int64,
    messages: [GroupChatMessage], sharedContext: String, sharedSkills: [GroupSharedSkill],
    memberRoles: [GroupMemberRole], workflowMode: String, maxRelayHops: Int,
    threadBindings: [GroupThreadBinding]
  ) {
    self.id = id; self.name = name; self.members = members; self.createdAtMs = createdAtMs
    self.messages = messages; self.sharedContext = sharedContext; self.sharedSkills = sharedSkills
    self.memberRoles = memberRoles; self.workflowMode = workflowMode
    self.maxRelayHops = maxRelayHops; self.threadBindings = threadBindings
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decode(String.self, forKey: .id)
    name = (try? c.decodeIfPresent(String.self, forKey: .name)) ?? id
    members = (try? c.decodeIfPresent([MemberKey].self, forKey: .members)) ?? []
    createdAtMs = (try? c.decodeIfPresent(Int64.self, forKey: .createdAtMs)) ?? nowMs()
    messages = (try? c.decodeIfPresent([GroupChatMessage].self, forKey: .messages)) ?? []
    sharedContext = (try? c.decodeIfPresent(String.self, forKey: .sharedContext)) ?? ""
    sharedSkills = (try? c.decodeIfPresent([GroupSharedSkill].self, forKey: .sharedSkills)) ?? []
    memberRoles = (try? c.decodeIfPresent([GroupMemberRole].self, forKey: .memberRoles)) ?? []
    workflowMode = (try? c.decodeIfPresent(String.self, forKey: .workflowMode)) ?? "parallel"
    maxRelayHops = (try? c.decodeIfPresent(Int.self, forKey: .maxRelayHops)) ?? 2
    if let arr = try? c.decodeIfPresent([GroupThreadBinding].self, forKey: .threadBindings) {
      threadBindings = arr
    } else if let dict = try? c.decodeIfPresent([String: String].self, forKey: .threadBindings) {
      let ts = nowMs()
      threadBindings = dict.compactMap { key, url in
        let parts = key.split(separator: ":", maxSplits: 1).map(String.init)
        guard parts.count == 2 else { return nil }
        return GroupThreadBinding(member: MemberKey(kind: parts[0], id: parts[1]), threadUrl: url, updatedAtMs: ts)
      }
    } else {
      threadBindings = []
    }
  }
}

struct SiteAdapterConfig: Codable, Equatable {
  var id: String
  var name: String
  var hostPatterns: [String]
  var composerSelectors: [String]
  var sendButtonSelectors: [String]
  var stopButtonSelectors: [String]
  var messageListSelectors: [String]
  var assistantMessageSelectors: [String]
  var newChatSelectors: [String]
  var newChatUrl: String?
  var threadUrlPatterns: [String]
  var transientStatusWords: [String]
  var chatApiPatterns: [String]
  var preferEnterSubmit: Bool
  var asyncAgent: Bool
}

struct SiteAdaptersSnapshot: Codable {
  var adapters: [SiteAdapterConfig]
  var hasOverrides: Bool
  var overrideJson: String
}

struct WebDavConfig: Codable, Equatable {
  var url: String
  var username: String
  var password: String
  var filename: String
}

func generateRandomBytes(_ count: Int) -> Data {
  var bytes = [UInt8](repeating: 0, count: count)
  _ = SecRandomCopyBytes(kSecRandomDefault, count, &bytes)
  return Data(bytes)
}

func generateRandomHex(_ byteCount: Int) -> String {
  generateRandomBytes(byteCount).map { String(format: "%02x", $0) }.joined()
}

func generateRelayE2EEKey() -> String {
  generateRandomBytes(32)
    .base64EncodedString()
    .replacingOccurrences(of: "+", with: "-")
    .replacingOccurrences(of: "/", with: "_")
    .replacingOccurrences(of: "=", with: "")
}

struct RelayConfig: Codable, Equatable {
  var enabled: Bool
  var port: Int
  var token: String
  var relayUrl: String
  var roomId: String
  var e2eeKey: String
  var mobileBaseUrl: String

  enum CodingKeys: String, CodingKey {
    case enabled, port, token, relayUrl, roomId, e2eeKey, mobileBaseUrl
  }

  init(
    enabled: Bool = false,
    port: Int = 17420,
    token: String = generateRandomHex(16),
    relayUrl: String = "",
    roomId: String = generateRandomHex(12),
    e2eeKey: String = generateRelayE2EEKey(),
    mobileBaseUrl: String = "https://museswitcher.org/mobile/"
  ) {
    self.enabled = enabled
    self.port = port
    self.token = token
    self.relayUrl = relayUrl
    self.roomId = roomId
    self.e2eeKey = e2eeKey
    self.mobileBaseUrl = mobileBaseUrl
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    enabled = try c.decodeIfPresent(Bool.self, forKey: .enabled) ?? false
    let p = try c.decodeIfPresent(Int.self, forKey: .port) ?? 17420
    port = (p >= 1024 && p <= 65535) ? p : 17420
    let tok = (try c.decodeIfPresent(String.self, forKey: .token) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    token = tok.count >= 12 ? tok : generateRandomHex(16)
    relayUrl = (try c.decodeIfPresent(String.self, forKey: .relayUrl) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    let rid = (try c.decodeIfPresent(String.self, forKey: .roomId) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    roomId = rid.count >= 12 ? rid : generateRandomHex(12)
    let key = (try c.decodeIfPresent(String.self, forKey: .e2eeKey) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    e2eeKey = key.count >= 32 ? key : generateRelayE2EEKey()
    let base = (try c.decodeIfPresent(String.self, forKey: .mobileBaseUrl) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    mobileBaseUrl = base.isEmpty ? "https://museswitcher.org/mobile/" : base
  }
}

struct RelayState: Codable, Equatable {
  var running: Bool
  var port: Int
  var lanUrls: [String]
  var pairUrl: String?
  var remoteConnected: Bool
  var remotePairUrl: String?
  var lastClientAtMs: Int64?
  var connectedPeers: Int
  var error: String?

  static func idle(port: Int = 17420) -> RelayState {
    RelayState(
      running: false,
      port: port,
      lanUrls: [],
      pairUrl: nil,
      remoteConnected: false,
      remotePairUrl: nil,
      lastClientAtMs: nil,
      connectedPeers: 0,
      error: nil
    )
  }
}

struct RelayVaultPeerRule: Codable, Equatable {
  var id: String
  var readerAccountId: String
  var sourceAccountId: String
  var includeSoul: Bool
  var includeSkills: Bool
  var includeAgents: Bool
  var includeTasks: Bool

  init(
    id: String = UUID().uuidString,
    readerAccountId: String,
    sourceAccountId: String,
    includeSoul: Bool = true,
    includeSkills: Bool = true,
    includeAgents: Bool = true,
    includeTasks: Bool = true
  ) {
    self.id = id
    self.readerAccountId = readerAccountId
    self.sourceAccountId = sourceAccountId
    self.includeSoul = includeSoul
    self.includeSkills = includeSkills
    self.includeAgents = includeAgents
    self.includeTasks = includeTasks
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decodeIfPresent(String.self, forKey: .id) ?? UUID().uuidString
    readerAccountId = try c.decodeIfPresent(String.self, forKey: .readerAccountId) ?? ""
    sourceAccountId = try c.decodeIfPresent(String.self, forKey: .sourceAccountId) ?? ""
    includeSoul = try c.decodeIfPresent(Bool.self, forKey: .includeSoul) ?? true
    includeSkills = try c.decodeIfPresent(Bool.self, forKey: .includeSkills) ?? true
    includeAgents = try c.decodeIfPresent(Bool.self, forKey: .includeAgents) ?? true
    includeTasks = try c.decodeIfPresent(Bool.self, forKey: .includeTasks) ?? true
  }
}

struct RelayVaultAccountProfile: Codable, Equatable {
  var accountId: String
  var soulMd: String
  var lastBackupAtMs: Int64?

  init(accountId: String, soulMd: String = "", lastBackupAtMs: Int64? = nil) {
    self.accountId = accountId
    self.soulMd = soulMd
    self.lastBackupAtMs = lastBackupAtMs
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    accountId = try c.decodeIfPresent(String.self, forKey: .accountId) ?? ""
    soulMd = try c.decodeIfPresent(String.self, forKey: .soulMd) ?? ""
    lastBackupAtMs = try c.decodeIfPresent(Int64.self, forKey: .lastBackupAtMs)
  }
}

struct RelayVaultConfig: Codable, Equatable {
  var enabled: Bool
  var storageMode: String // "local_folder" | "webdav" | "google_drive"
  var localFolderPath: String
  var webdavSubdir: String
  var googleDriveFolderName: String
  var googleDriveAccessToken: String
  var googleDriveFolderId: String
  var dailyBackupEnabled: Bool
  var dailyBackupHour: Int
  var lastDailyBackupDate: String
  var autoRelayEnabled: Bool
  var relayChainAccountIds: [String]
  var relayThresholdRemainingPct: Int
  var emergencyScanIntervalMins: Int
  var peerRules: [RelayVaultPeerRule]
  var accountProfiles: [RelayVaultAccountProfile]

  init(
    enabled: Bool = false,
    storageMode: String = "local_folder",
    localFolderPath: String = "",
    webdavSubdir: String = "Muse-Relay-Vault",
    googleDriveFolderName: String = "Muse-Relay-Vault",
    googleDriveAccessToken: String = "",
    googleDriveFolderId: String = "",
    dailyBackupEnabled: Bool = true,
    dailyBackupHour: Int = 23,
    lastDailyBackupDate: String = "",
    autoRelayEnabled: Bool = false,
    relayChainAccountIds: [String] = [],
    relayThresholdRemainingPct: Int = 5,
    emergencyScanIntervalMins: Int = 60,
    peerRules: [RelayVaultPeerRule] = [],
    accountProfiles: [RelayVaultAccountProfile] = []
  ) {
    self.enabled = enabled
    self.storageMode = storageMode
    self.localFolderPath = localFolderPath
    self.webdavSubdir = webdavSubdir
    self.googleDriveFolderName = googleDriveFolderName
    self.googleDriveAccessToken = googleDriveAccessToken
    self.googleDriveFolderId = googleDriveFolderId
    self.dailyBackupEnabled = dailyBackupEnabled
    self.dailyBackupHour = dailyBackupHour
    self.lastDailyBackupDate = lastDailyBackupDate
    self.autoRelayEnabled = autoRelayEnabled
    self.relayChainAccountIds = relayChainAccountIds
    self.relayThresholdRemainingPct = relayThresholdRemainingPct
    self.emergencyScanIntervalMins = emergencyScanIntervalMins
    self.peerRules = peerRules
    self.accountProfiles = accountProfiles
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    enabled = try c.decodeIfPresent(Bool.self, forKey: .enabled) ?? false
    let mode = try c.decodeIfPresent(String.self, forKey: .storageMode) ?? "local_folder"
    storageMode = ["local_folder", "webdav", "google_drive"].contains(mode) ? mode : "local_folder"
    localFolderPath = (try c.decodeIfPresent(String.self, forKey: .localFolderPath) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    let wd = (try c.decodeIfPresent(String.self, forKey: .webdavSubdir) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    webdavSubdir = wd.isEmpty ? "Muse-Relay-Vault" : wd
    let gdName = (try c.decodeIfPresent(String.self, forKey: .googleDriveFolderName) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    googleDriveFolderName = gdName.isEmpty ? "Muse-Relay-Vault" : gdName
    googleDriveAccessToken = (try c.decodeIfPresent(String.self, forKey: .googleDriveAccessToken) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    googleDriveFolderId = (try c.decodeIfPresent(String.self, forKey: .googleDriveFolderId) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    dailyBackupEnabled = try c.decodeIfPresent(Bool.self, forKey: .dailyBackupEnabled) ?? true
    dailyBackupHour = max(0, min(23, try c.decodeIfPresent(Int.self, forKey: .dailyBackupHour) ?? 23))
    lastDailyBackupDate = try c.decodeIfPresent(String.self, forKey: .lastDailyBackupDate) ?? ""
    autoRelayEnabled = try c.decodeIfPresent(Bool.self, forKey: .autoRelayEnabled) ?? false
    relayChainAccountIds = try c.decodeIfPresent([String].self, forKey: .relayChainAccountIds) ?? []
    relayThresholdRemainingPct = max(0, min(50, try c.decodeIfPresent(Int.self, forKey: .relayThresholdRemainingPct) ?? 5))
    emergencyScanIntervalMins = max(5, min(240, try c.decodeIfPresent(Int.self, forKey: .emergencyScanIntervalMins) ?? 60))
    peerRules = try c.decodeIfPresent([RelayVaultPeerRule].self, forKey: .peerRules) ?? []
    accountProfiles = try c.decodeIfPresent([RelayVaultAccountProfile].self, forKey: .accountProfiles) ?? []
  }
}

struct RelayVaultEmergencyTask: Codable, Equatable {
  var id: String
  var fileName: String
  var sourceAccountId: String
  var sourceAccountAlias: String
  var targetAccountId: String?
  var title: String
  var createdAtMs: Int64
  var status: String // "pending" | "done"
  var preview: String
}

struct RelayVaultStatus: Codable, Equatable {
  var lastBackupAtMs: Int64?
  var lastScanAtMs: Int64?
  var lastRelayAtMs: Int64?
  var lastMessage: String?
  var pendingEmergencyCount: Int
  var pendingTasks: [RelayVaultEmergencyTask]

  static func empty() -> RelayVaultStatus {
    RelayVaultStatus(
      lastBackupAtMs: nil,
      lastScanAtMs: nil,
      lastRelayAtMs: nil,
      lastMessage: nil,
      pendingEmergencyCount: 0,
      pendingTasks: []
    )
  }
}

struct LocalBridgeConfig: Codable, Equatable {
  var enabled: Bool = false
  var allowedDirs: [String] = []
  var autoApproveReads: Bool = false
  var allowShell: Bool = false

  enum CodingKeys: String, CodingKey {
    case enabled, allowedDirs, autoApproveReads, allowShell
  }

  init(enabled: Bool = false, allowedDirs: [String] = [], autoApproveReads: Bool = false, allowShell: Bool = false) {
    self.enabled = enabled
    self.allowedDirs = allowedDirs
    self.autoApproveReads = autoApproveReads
    self.allowShell = allowShell
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    enabled = try c.decodeIfPresent(Bool.self, forKey: .enabled) ?? false
    allowedDirs = try c.decodeIfPresent([String].self, forKey: .allowedDirs) ?? []
    autoApproveReads = try c.decodeIfPresent(Bool.self, forKey: .autoApproveReads) ?? false
    allowShell = try c.decodeIfPresent(Bool.self, forKey: .allowShell) ?? false
  }
}

struct AppSettings: Codable, Equatable {
  var theme: String // "system" | "light" | "dark"
  var minimizeToTray: Bool
  var globalShortcut: String
  var quickSendHotkey: String = "Alt+Shift+M"
  var autoApprove: Bool
  var isolateSameProxyKeepAlive: Bool
  var sameProxyWarmLimit: Int = 2
  var proxyConflictAlertMode: String = "soft" // "soft" | "strict" | "off"
  var pauseBackgroundConnections: Bool = true
  var desktopNotifications: Bool = true
  var silentSyncIntervalMins: Int
  var skillsWatchDir: String
  var downloadDir: String = ""
  var webdav: WebDavConfig
  var autoCheckUpdates: Bool = true
  var autoWarmupOnStart: Bool = false
  var relay: RelayConfig = RelayConfig()
  var relayVault: RelayVaultConfig = RelayVaultConfig()
  var localBridge: LocalBridgeConfig = LocalBridgeConfig()

  enum CodingKeys: String, CodingKey {
    case theme, minimizeToTray, globalShortcut, quickSendHotkey, autoApprove, isolateSameProxyKeepAlive
    case sameProxyWarmLimit, proxyConflictAlertMode, pauseBackgroundConnections, desktopNotifications
    case silentSyncIntervalMins, skillsWatchDir, downloadDir, webdav, autoCheckUpdates, autoWarmupOnStart, relay, relayVault, localBridge
  }

  init(
    theme: String,
    minimizeToTray: Bool,
    globalShortcut: String,
    quickSendHotkey: String = "Alt+Shift+M",
    autoApprove: Bool,
    isolateSameProxyKeepAlive: Bool,
    sameProxyWarmLimit: Int = 2,
    proxyConflictAlertMode: String = "soft",
    pauseBackgroundConnections: Bool = true,
    desktopNotifications: Bool = true,
    silentSyncIntervalMins: Int,
    skillsWatchDir: String,
    downloadDir: String = "",
    webdav: WebDavConfig,
    autoCheckUpdates: Bool = true,
    autoWarmupOnStart: Bool = false,
    relay: RelayConfig = RelayConfig(),
    relayVault: RelayVaultConfig = RelayVaultConfig(),
    localBridge: LocalBridgeConfig = LocalBridgeConfig()
  ) {
    self.theme = theme
    self.minimizeToTray = minimizeToTray
    self.globalShortcut = globalShortcut
    self.quickSendHotkey = quickSendHotkey
    self.autoApprove = autoApprove
    self.isolateSameProxyKeepAlive = isolateSameProxyKeepAlive
    self.sameProxyWarmLimit = sameProxyWarmLimit
    self.proxyConflictAlertMode = proxyConflictAlertMode
    self.pauseBackgroundConnections = pauseBackgroundConnections
    self.desktopNotifications = desktopNotifications
    self.silentSyncIntervalMins = silentSyncIntervalMins
    self.skillsWatchDir = skillsWatchDir
    self.downloadDir = downloadDir
    self.webdav = webdav
    self.autoCheckUpdates = autoCheckUpdates
    self.autoWarmupOnStart = autoWarmupOnStart
    self.relay = relay
    self.relayVault = relayVault
    self.localBridge = localBridge
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    theme = try c.decodeIfPresent(String.self, forKey: .theme) ?? "system"
    minimizeToTray = try c.decodeIfPresent(Bool.self, forKey: .minimizeToTray) ?? true
    globalShortcut = try c.decodeIfPresent(String.self, forKey: .globalShortcut) ?? "CommandOrControl+Shift+M"
    quickSendHotkey = try c.decodeIfPresent(String.self, forKey: .quickSendHotkey) ?? "Alt+Shift+M"
    autoApprove = try c.decodeIfPresent(Bool.self, forKey: .autoApprove) ?? false
    let iso = try c.decodeIfPresent(Bool.self, forKey: .isolateSameProxyKeepAlive) ?? false
    isolateSameProxyKeepAlive = iso
    sameProxyWarmLimit = try c.decodeIfPresent(Int.self, forKey: .sameProxyWarmLimit) ?? (iso ? 1 : 2)
    proxyConflictAlertMode = try c.decodeIfPresent(String.self, forKey: .proxyConflictAlertMode) ?? "soft"
    pauseBackgroundConnections = try c.decodeIfPresent(Bool.self, forKey: .pauseBackgroundConnections) ?? true
    desktopNotifications = try c.decodeIfPresent(Bool.self, forKey: .desktopNotifications) ?? true
    silentSyncIntervalMins = try c.decodeIfPresent(Int.self, forKey: .silentSyncIntervalMins) ?? 15
    skillsWatchDir = try c.decodeIfPresent(String.self, forKey: .skillsWatchDir) ?? ""
    downloadDir = try c.decodeIfPresent(String.self, forKey: .downloadDir) ?? ""
    webdav = try c.decodeIfPresent(WebDavConfig.self, forKey: .webdav) ?? WebDavConfig(url: "", username: "", password: "", filename: "muse-switcher-sync.musebackup")
    autoCheckUpdates = try c.decodeIfPresent(Bool.self, forKey: .autoCheckUpdates) ?? true
    autoWarmupOnStart = try c.decodeIfPresent(Bool.self, forKey: .autoWarmupOnStart) ?? false
    relay = try c.decodeIfPresent(RelayConfig.self, forKey: .relay) ?? RelayConfig()
    relayVault = try c.decodeIfPresent(RelayVaultConfig.self, forKey: .relayVault) ?? RelayVaultConfig()
    localBridge = try c.decodeIfPresent(LocalBridgeConfig.self, forKey: .localBridge) ?? LocalBridgeConfig()
  }
}

struct UpdateState: Codable, Equatable {
  var status: String // "idle" | "checking" | "available" | "up_to_date" | "downloading" | "installing" | "error"
  var currentVersion: String
  var latestVersion: String?
  var hasUpdate: Bool
  var releaseTitle: String?
  var releaseNotes: String?
  var releaseUrl: String?
  var downloadUrl: String?
  var assetName: String?
  var assetSize: Int64?
  var assetSha256: String? = nil
  var publishedAt: String?
  var checkedAtMs: Int64?
  var progress: Double
  var message: String?

  static func initial(currentVersion: String) -> UpdateState {
    UpdateState(
      status: "idle",
      currentVersion: currentVersion,
      latestVersion: nil,
      hasUpdate: false,
      releaseTitle: nil,
      releaseNotes: nil,
      releaseUrl: nil,
      downloadUrl: nil,
      assetName: nil,
      assetSize: nil,
      publishedAt: nil,
      checkedAtMs: nil,
      progress: 0,
      message: nil
    )
  }
}

struct CookieSpec: Codable, Equatable {
  var name: String
  var value: String
  var domain: String
  var path: String
  var secure: Bool
  var httpOnly: Bool
  var sameSite: String?
  var expirationDate: Double?
  var hostOnly: Bool?
  var session: Bool?
}

struct CookieExpirySummary {
  var expiresAtMs: Int64?
  var sessionOnly: Bool
}

struct ProxyTestResult: Codable {
  var ok: Bool
  var latencyMs: Int
  var statusCode: Int?
  var targetHost: String
  var usedProxy: Bool
  var message: String
  // Exit IP seen through the tested proxy. Nil when no proxy was
  // configured (the lookup doesn't run then) or when it failed; the
  // failure lands in exitIpError and is never masked by a direct lookup,
  // which would report the machine's real IP instead. `ok` keeps
  // describing muse.ai connectivity only.
  var exitIp: String? = nil
  // Two-letter country code for the exit IP, when the endpoint gives one.
  var exitCountry: String? = nil
  var exitIpError: String? = nil
}

struct SyncImportSummary: Codable {
  var addedAccounts: Int
  var updatedAccounts: Int
  var importedCookieAccounts: Int
  var mergedGroups: Int
  var mergedExternalAgents: Int
  var mergedSkills: Int
  var mergedPlugins: Int
}

struct WebDavTestResult: Codable {
  var ok: Bool
  var remoteUrl: String
  var fileExists: Bool
  var message: String
}

struct WebDavPushResult: Codable {
  var remoteUrl: String
  var accountCount: Int
  var cookieAccountCount: Int
  var sizeBytes: Int
}

struct MuseCodeProviderRecord: Codable, Equatable {
  var id: String
  var name: String
  var preset: String // "official" | "magpie" | "openrouter" | "gemini" | "openai" | "claude" | "deepseek" | "custom"
  var baseUrl: String
  var apiKey: String
  var model: String
  var authMode: String // "none" | "bearer"
  var lastLatencyMs: Int?
  var availableModels: [String]
  var updatedAtMs: Int64

  enum CodingKeys: String, CodingKey {
    case id, name, preset, baseUrl, apiKey, model, authMode, lastLatencyMs, availableModels, updatedAtMs
  }

  init(
    id: String, name: String, preset: String, baseUrl: String, apiKey: String,
    model: String, authMode: String, lastLatencyMs: Int? = nil,
    availableModels: [String] = [], updatedAtMs: Int64 = nowMs()
  ) {
    self.id = id; self.name = name; self.preset = preset; self.baseUrl = baseUrl
    self.apiKey = apiKey; self.model = model; self.authMode = authMode
    self.lastLatencyMs = lastLatencyMs; self.availableModels = availableModels
    self.updatedAtMs = updatedAtMs
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decode(String.self, forKey: .id)
    name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
    preset = try c.decodeIfPresent(String.self, forKey: .preset) ?? "custom"
    baseUrl = try c.decodeIfPresent(String.self, forKey: .baseUrl) ?? ""
    apiKey = try c.decodeIfPresent(String.self, forKey: .apiKey) ?? ""
    model = try c.decodeIfPresent(String.self, forKey: .model) ?? ""
    authMode = try c.decodeIfPresent(String.self, forKey: .authMode) ?? "bearer"
    lastLatencyMs = try c.decodeIfPresent(Int.self, forKey: .lastLatencyMs)
    availableModels = try c.decodeIfPresent([String].self, forKey: .availableModels) ?? []
    updatedAtMs = try c.decodeIfPresent(Int64.self, forKey: .updatedAtMs) ?? nowMs()
  }
}

struct MuseCodeProxyStatus: Codable, Equatable {
  var enabled: Bool
  var running: Bool
  var port: Int
  var baseUrl: String
  var activeProviderId: String?
  var activeProviderName: String?
  var activeModel: String?
  var requestsHandled: Int
  var lastError: String?
}

struct MuseCodeStatus: Codable, Equatable {
  var cliInstalled: Bool
  var cliPath: String?
  var settingsPath: String
  var settingsExists: Bool
  var hasBackup: Bool
  var backupPath: String
  var activeProviderId: String?
  var currentBaseUrl: String?
  var currentAuth: String?
  var currentModel: String?
  var usingProxy: Bool?
  var proxy: MuseCodeProxyStatus?
}

struct MuseAccountDayUsage: Codable, Equatable {
  var accountId: String
  var alias: String
  var turns: Int
  var estimatedInputTokens: Int64
  var estimatedOutputTokens: Int64
  var quotaDeltaPercent: Int
  var lastSeenUsedPercent: Int?
}

struct ByokModelDayUsage: Codable, Equatable {
  var source: String // "muse_code" | "group_chat"
  var providerId: String
  var providerName: String
  var model: String
  var requests: Int
  var inputTokens: Int64
  var outputTokens: Int64
  var totalTokens: Int64
  var exactRequests: Int
}

struct UsageDayBucket: Codable, Equatable {
  var date: String
  var museAccounts: [String: MuseAccountDayUsage]
  var byokModels: [String: ByokModelDayUsage]
}

struct UsageHourBucket: Codable, Equatable {
  var hourStartMs: Int64
  var museAccounts: [String: MuseAccountDayUsage]
  var byokModels: [String: ByokModelDayUsage]
}

struct UsageLedger: Codable, Equatable {
  var version: Int
  var updatedAtMs: Int64
  var days: [UsageDayBucket]
  var hours: [UsageHourBucket]?

  static func empty() -> UsageLedger {
    UsageLedger(version: 1, updatedAtMs: nowMs(), days: [], hours: [])
  }
}

struct MuseCodeTestResult: Codable, Equatable {
  var ok: Bool
  var latencyMs: Int
  var statusCode: Int?
  var models: [String]
  var message: String
}

struct MuseStoreFile: Codable {
  var version: Int
  var accounts: [MuseAccountRecord]
  var lastActiveAccountId: String?
  var groupChats: [GroupChatRecord]
  var externalAgents: [ExternalAgentRecord]
  var museCodeProviders: [MuseCodeProviderRecord]
  var activeMuseCodeProviderId: String?
  var museCodeProxyEnabled: Bool
  var museCodeProxyPort: Int
  var mcpGatewayEnabled: Bool
  var mcpGatewayPort: Int
  var mcpGatewayToken: String
  var skills: [SkillRecord]
  var plugins: [PluginRecord]
  var quickPrompts: [QuickPromptRecord]
  var siteAdapterOverrides: [SiteAdapterConfig]
  var settings: AppSettings

  enum CodingKeys: String, CodingKey {
    case version, accounts, lastActiveAccountId, groupChats, externalAgents
    case museCodeProviders, activeMuseCodeProviderId, museCodeProxyEnabled, museCodeProxyPort
    case mcpGatewayEnabled, mcpGatewayPort, mcpGatewayToken
    case skills, plugins, quickPrompts, siteAdapterOverrides, settings
  }

  init(
    version: Int, accounts: [MuseAccountRecord], lastActiveAccountId: String?,
    groupChats: [GroupChatRecord], externalAgents: [ExternalAgentRecord],
    museCodeProviders: [MuseCodeProviderRecord] = [], activeMuseCodeProviderId: String? = nil,
    museCodeProxyEnabled: Bool = true, museCodeProxyPort: Int = 18421,
    mcpGatewayEnabled: Bool = false, mcpGatewayPort: Int = 18422, mcpGatewayToken: String = "",
    skills: [SkillRecord], plugins: [PluginRecord], quickPrompts: [QuickPromptRecord] = defaultQuickPrompts(),
    siteAdapterOverrides: [SiteAdapterConfig], settings: AppSettings
  ) {
    self.version = version; self.accounts = accounts; self.lastActiveAccountId = lastActiveAccountId
    self.groupChats = groupChats; self.externalAgents = externalAgents
    self.museCodeProviders = museCodeProviders; self.activeMuseCodeProviderId = activeMuseCodeProviderId
    self.museCodeProxyEnabled = museCodeProxyEnabled; self.museCodeProxyPort = museCodeProxyPort
    self.mcpGatewayEnabled = mcpGatewayEnabled; self.mcpGatewayPort = mcpGatewayPort; self.mcpGatewayToken = mcpGatewayToken
    self.skills = skills; self.plugins = plugins; self.quickPrompts = quickPrompts
    self.siteAdapterOverrides = siteAdapterOverrides; self.settings = settings
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    version = try c.decodeIfPresent(Int.self, forKey: .version) ?? 1
    accounts = try c.decodeIfPresent([MuseAccountRecord].self, forKey: .accounts) ?? []
    lastActiveAccountId = try c.decodeIfPresent(String.self, forKey: .lastActiveAccountId)
    groupChats = try c.decodeIfPresent([GroupChatRecord].self, forKey: .groupChats) ?? []
    externalAgents = try c.decodeIfPresent([ExternalAgentRecord].self, forKey: .externalAgents) ?? []
    museCodeProviders = try c.decodeIfPresent([MuseCodeProviderRecord].self, forKey: .museCodeProviders) ?? []
    activeMuseCodeProviderId = try c.decodeIfPresent(String.self, forKey: .activeMuseCodeProviderId)
    museCodeProxyEnabled = try c.decodeIfPresent(Bool.self, forKey: .museCodeProxyEnabled) ?? true
    museCodeProxyPort = try c.decodeIfPresent(Int.self, forKey: .museCodeProxyPort) ?? 18421
    mcpGatewayEnabled = try c.decodeIfPresent(Bool.self, forKey: .mcpGatewayEnabled) ?? false
    mcpGatewayPort = try c.decodeIfPresent(Int.self, forKey: .mcpGatewayPort) ?? 18422
    mcpGatewayToken = try c.decodeIfPresent(String.self, forKey: .mcpGatewayToken) ?? ""
    skills = try c.decodeIfPresent([SkillRecord].self, forKey: .skills) ?? []
    plugins = try c.decodeIfPresent([PluginRecord].self, forKey: .plugins) ?? []
    quickPrompts = try c.decodeIfPresent([QuickPromptRecord].self, forKey: .quickPrompts) ?? defaultQuickPrompts()
    siteAdapterOverrides = try c.decodeIfPresent([SiteAdapterConfig].self, forKey: .siteAdapterOverrides) ?? []
    settings = try c.decodeIfPresent(AppSettings.self, forKey: .settings) ?? defaultSettings()
  }
}

struct ManagerSnapshot: Codable {
  var platform: String
  var appVersion: String
  var activeSection: String
  var accounts: [MuseAccountRecord]
  var activeAccountId: String?
  var warmAccountIds: [String]
  var accountErrors: [AccountPageError]
  var accountBotStates: [AccountBotState]
  var syncingAccountIds: [String]
  var groupChats: [GroupChatRecord]
  var activeGroupId: String?
  var externalAgents: [ExternalAgentRecord]
  var museCodeProviders: [MuseCodeProviderRecord]
  var museCodeStatus: MuseCodeStatus?
  var usageLedger: UsageLedger?
  var skills: [SkillRecord]
  var plugins: [PluginRecord]
  var quickPrompts: [QuickPromptRecord]
  var siteAdapters: SiteAdaptersSnapshot
  var settings: AppSettings
  var globalShortcutActive: Bool
  var globalShortcutError: String?
  var notice: String?
  var userDataDir: String
  var skillsDir: String
  var updateState: UpdateState
  var downloads: [DownloadItemRecord]
  var relayState: RelayState
  var relayVaultStatus: RelayVaultStatus?
}

func defaultQuickPrompts() -> [QuickPromptRecord] {
  [
    QuickPromptRecord(id: "qp-summary", label: "总结要点", content: "请将以上内容提炼为 3~5 条核心结论，并列出下一步行动建议。"),
    QuickPromptRecord(id: "qp-verify", label: "核查来源", content: "请核查上述结论的关键事实、数据与原始来源，标注存疑之处。"),
    QuickPromptRecord(id: "qp-table", label: "转成表格", content: "请将以上信息整理成结构清晰的 Markdown 对比表格，突出核心差异。"),
    QuickPromptRecord(id: "qp-deep", label: "继续深入", content: "请基于刚才的结论继续深入分析底层原因、潜在风险与可执行方案。"),
  ]
}

func nowMs() -> Int64 {
  Int64(Date().timeIntervalSince1970 * 1000.0)
}

func slugifySkillName(_ name: String) -> String {
  let lower = name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
  let replaced = lower.replacingOccurrences(
    of: "[^a-z0-9\\u{4e00}-\\u{9fa5}_-]+",
    with: "-",
    options: .regularExpression
  ).trimmingCharacters(in: CharacterSet(charactersIn: "-"))
  return replaced.isEmpty ? "skill" : String(replaced.prefix(32))
}

func defaultSettings() -> AppSettings {
  AppSettings(
    theme: "system",
    minimizeToTray: true,
    globalShortcut: "CommandOrControl+Shift+M",
    autoApprove: false,
    isolateSameProxyKeepAlive: false,
    sameProxyWarmLimit: 2,
    pauseBackgroundConnections: true,
    silentSyncIntervalMins: 15,
    skillsWatchDir: "",
    webdav: WebDavConfig(url: "", username: "", password: "", filename: "muse-switcher-sync.musebackup")
  )
}

func defaultSkills(_ ts: Int64 = nowMs()) -> [SkillRecord] {
  [
    SkillRecord(
      id: "preset-concise-zh",
      name: "极致简洁中文",
      slug: "concise",
      description: "约束回复直接给结论和关键点，禁止寒暄和铺垫。",
      category: "通用",
      content: "统一使用简体中文回复；直接给结论、关键依据和可执行方案，禁止客套和冗余铺垫。",
      enabled: true,
      scope: "global",
      sourcePath: nil,
      pluginId: nil,
      updatedAtMs: ts
    ),
    SkillRecord(
      id: "preset-arch-review",
      name: "架构与风险评审",
      slug: "arch-review",
      description: "从稳定性、边界情况、安全性和性能四个维度输出意见。",
      category: "工程",
      content: "分析技术方案时优先检查边界情况、并发竞争、权限安全与资源占用，明确指出取舍、潜在风险和可落地的修复建议。",
      enabled: false,
      scope: "global",
      sourcePath: nil,
      pluginId: nil,
      updatedAtMs: ts
    ),
    SkillRecord(
      id: "preset-fact-check",
      name: "交叉事实核查",
      slug: "fact-check",
      description: "要求先指出前序发言或前提中的漏洞，再补充新结论。",
      category: "评审",
      content: "若共享上下文或前序成员发言存在事实错误、逻辑矛盾、假设漏洞或遗漏，请先逐条指出并修正，再给出补充判断。",
      enabled: false,
      scope: "group_chat",
      sourcePath: nil,
      pluginId: nil,
      updatedAtMs: ts
    ),
    SkillRecord(
      id: "preset-deep-research",
      name: "深度调研报告",
      slug: "research",
      description: "结构化输出背景、多维对比表、核心结论与来源标注。",
      category: "调研",
      content: "请以结构化调研报告格式回答：1) 核心结论摘要（3条以内）；2) 关键维度对比表；3) 风险与盲区；4) 推荐下一步行动。",
      enabled: false,
      scope: "global",
      sourcePath: nil,
      pluginId: nil,
      updatedAtMs: ts
    ),
    SkillRecord(
      id: "preset-code-refactor",
      name: "代码重构专家",
      slug: "refactor",
      description: "聚焦可读性、模块化、类型安全与最小变更原则。",
      category: "工程",
      content: "审查或重构代码时遵循最小变更原则：优先消除隐蔽 bug、边界漏洞和重复逻辑，保持接口向后兼容，并附上关键改动说明与测试建议。",
      enabled: false,
      scope: "muse_chat",
      sourcePath: nil,
      pluginId: nil,
      updatedAtMs: ts
    ),
  ]
}

func defaultBuiltinPlugins(_ ts: Int64 = nowMs()) -> [PluginRecord] {
  [
    PluginRecord(
      id: "builtin-auto-approve",
      name: "工具权限自动审批",
      version: "1.0.0",
      description: "自动识别 Muse 页面中的工具/命令单次授权弹窗并点击「允许」，严格拦截删除、退出登录、支付、改密等高危操作。",
      author: "Muse Switcher",
      builtin: true,
      enabled: false,
      category: "automation",
      config: [
        "preferSingleAllow": .bool(true),
        "cooldownMs": .int(4000),
        "extraDangerKeywords": .string(""),
      ],
      customCss: nil,
      slashCommands: nil,
      webhooks: nil,
      bundledSkills: nil,
      updatedAtMs: ts
    ),
    PluginRecord(
      id: "builtin-quick-skill-palette",
      name: "页内 Skill 快捷指令 (/slash)",
      version: "1.0.0",
      description: "在 Muse 对话框中输入 / 触发全局 Skill 与插件快捷指令补全，一键展开技能模板，并支持顶栏快捷注入。",
      author: "Muse Switcher",
      builtin: true,
      enabled: true,
      category: "prompt",
      config: ["triggerPrefix": .string("/")],
      customCss: nil,
      slashCommands: [
        PluginSlashCommand(
          command: "summary",
          title: "总结要点",
          description: "将当前内容提炼为 3-5 条核心结论",
          template: "请将以下内容提炼为 3~5 条核心结论，并列出待办事项：\n\n{{input}}"
        ),
        PluginSlashCommand(
          command: "translate",
          title: "中英互译（信达雅）",
          description: "自动识别语言并给出自然流畅的译文",
          template: "请将以下内容自然流畅地翻译（中文翻英文，其他语言翻简体中文），保留术语准确性：\n\n{{input}}"
        ),
      ],
      webhooks: nil,
      bundledSkills: nil,
      updatedAtMs: ts
    ),
    PluginRecord(
      id: "builtin-conversation-exporter",
      name: "Muse 对话导出 Markdown",
      version: "1.0.0",
      description: "一键提取当前 Muse 会话的完整消息记录，导出为结构化 Markdown 文件。",
      author: "Muse Switcher",
      builtin: true,
      enabled: true,
      category: "automation",
      config: ["includeTimestamp": .bool(true)],
      customCss: nil,
      slashCommands: nil,
      webhooks: nil,
      bundledSkills: nil,
      updatedAtMs: ts
    ),
    PluginRecord(
      id: "builtin-custom-theme-css",
      name: "Muse 页面布局与样式增强",
      version: "1.0.0",
      description: "向 Muse 页面安全注入自定义 CSS（如宽屏对话、紧凑排版、隐藏冗余横幅等）。",
      author: "Muse Switcher",
      builtin: true,
      enabled: false,
      category: "ui",
      config: ["wideChat": .bool(true)],
      customCss: "/* Muse 宽屏阅读增强 */\nmain [class*='max-w-'] { max-width: 1080px !important; }",
      slashCommands: nil,
      webhooks: nil,
      bundledSkills: nil,
      updatedAtMs: ts
    ),
    PluginRecord(
      id: "builtin-quota-keepalive",
      name: "后台保活与额度自动巡检",
      version: "1.0.0",
      description: "定时检测已登录 Muse 账号的会话有效性与订阅/额外额度，支持后台预热秒切与可选同代理隔离。",
      author: "Muse Switcher",
      builtin: true,
      enabled: true,
      category: "automation",
      config: ["intervalMins": .int(15), "isolateSameProxy": .bool(false)],
      customCss: nil,
      slashCommands: nil,
      webhooks: nil,
      bundledSkills: nil,
      updatedAtMs: ts
    ),
  ]
}

func ensureBuiltinPlugins(_ existing: [PluginRecord]) -> [PluginRecord] {
  let defaults = defaultBuiltinPlugins()
  var byId: [String: PluginRecord] = [:]
  for p in existing { byId[p.id] = p }
  var out: [PluginRecord] = []
  for def in defaults {
    if var prev = byId.removeValue(forKey: def.id) {
      prev.builtin = true
      for (k, v) in def.config where prev.config[k] == nil {
        prev.config[k] = v
      }
      out.append(prev)
    } else {
      out.append(def)
    }
  }
  for custom in existing where !custom.builtin {
    out.append(custom)
  }
  return out
}

func builtinSiteAdapters() -> [SiteAdapterConfig] {
  [
    SiteAdapterConfig(
      id: "muse",
      name: "Muse · Meta",
      hostPatterns: ["muse.ai", "*.muse.ai"],
      composerSelectors: ["textarea[placeholder*=\"消息\"]", "textarea[placeholder*=\"訊息\"]", "textarea[placeholder*=\"Message\" i]", "textarea"],
      sendButtonSelectors: ["button[aria-label*=\"发送\"]", "button[title*=\"发送\"]", "button[aria-label*=\"傳送\"]", "button[title*=\"傳送\"]", "button[aria-label*=\"送出\"]", "button[title*=\"送出\"]", "button[aria-label*=\"發送\"]", "button[title*=\"發送\"]", "button[aria-label*=\"보내기\"]", "button[title*=\"보내기\"]", "button[aria-label*=\"전송\"]", "button[title*=\"전송\"]", "button[aria-label*=\"Send\" i]", "button[title*=\"Send\" i]", "button[type=\"submit\"]"],
      stopButtonSelectors: ["button[aria-label*=\"停止\"]", "button[aria-label*=\"Stop\" i]", "button[data-testid*=\"stop\" i]"],
      messageListSelectors: ["[data-testid=\"message-list\"]"],
      assistantMessageSelectors: ["[data-message-author-role=\"assistant\"]", "[data-testid*=\"assistant\" i]"],
      newChatSelectors: ["button[aria-label*=\"新对话\"]", "button[aria-label*=\"新對話\"]", "button[aria-label*=\"开始旁聊\"]", "button[aria-label*=\"開始旁聊\"]", "button[aria-label*=\"发起旁聊\"]", "button[aria-label*=\"發起旁聊\"]", "button[aria-label*=\"新建旁聊\"]", "button[aria-label*=\"建立旁聊\"]", "button[aria-label*=\"新增旁聊\"]", "button[aria-label*=\"開啟旁聊\"]", "button[aria-label*=\"New side chat\" i]", "button[aria-label*=\"New chat\" i]", "a[aria-label*=\"新對話\"]", "a[aria-label*=\"New chat\" i]", "button[aria-label*=\"新副聊天室\"]", "button[aria-label*=\"新增副聊天室\"]", "button[aria-label*=\"建立副聊天室\"]", "button[aria-label*=\"開始副聊天室\"]", "button[aria-label*=\"開啟副聊天室\"]", "button[title*=\"新副聊天室\"]", "button[title*=\"建立副聊天室\"]", "a[aria-label*=\"新副聊天室\"]", "a[aria-label*=\"建立副聊天室\"]"],
      newChatUrl: "https://muse.ai/",
      threadUrlPatterns: ["/c/", "/chat/", "/thread/", "/s/"],
      transientStatusWords: [
        "正在预热", "预热中", "空闲中", "已连接", "连接中", "正在连接", "仍在发送中", "发送中", "仍在傳送中", "傳送中", "送出中", "正在傳送", "正在送出", "正在發送", "仍在發送中",
        "努力工作中", "工作中", "努力思考中", "检索中", "正在检索", "正在回复", "回复中",
        "正在分析", "分析中", "正在查询", "查询中", "正在处理", "处理中", "正在生成", "生成中",
        "正在准备", "准备中", "搜索中", "正在搜索", "正在搜索网页", "正在联网搜索",
        "Researching channels", "Researching", "Searching", "加载中", "待命中",
      ],
      chatApiPatterns: ["/api/", "/events", "/chat", "/view"],
      preferEnterSubmit: false,
      asyncAgent: true
    ),
    SiteAdapterConfig(
      id: "generic",
      name: "通用适配兜底",
      hostPatterns: ["*"],
      composerSelectors: ["textarea", "[contenteditable=\"true\"]", "[role=\"textbox\"]"],
      sendButtonSelectors: ["button[data-testid*=\"send\" i]", "button[aria-label*=\"Send\" i]", "button[aria-label*=\"发送\"]", "button[aria-label*=\"傳送\"]", "button[aria-label*=\"送出\"]", "button[aria-label*=\"發送\"]", "button[aria-label*=\"보내기\"]", "button[title*=\"보내기\"]", "button[aria-label*=\"전송\"]", "button[title*=\"전송\"]", "button[type=\"submit\"]"],
      stopButtonSelectors: ["button[aria-label*=\"Stop\" i]", "button[aria-label*=\"停止\"]", "button[data-testid*=\"stop\" i]", "[aria-busy=\"true\"]"],
      messageListSelectors: ["[data-testid=\"message-list\"]", "[data-testid*=\"chat-messages\" i]"],
      assistantMessageSelectors: ["[data-message-author-role=\"assistant\"]", "[data-role=\"assistant\"]"],
      newChatSelectors: ["button[aria-label*=\"New chat\" i]", "button[aria-label*=\"新对话\"]", "button[aria-label*=\"新對話\"]", "button[aria-label*=\"New side chat\" i]", "button[aria-label*=\"新副聊天室\"]", "button[aria-label*=\"建立副聊天室\"]", "a[aria-label*=\"新副聊天室\"]"],
      newChatUrl: nil,
      threadUrlPatterns: ["/c/", "/chat/", "/app/", "/s/", "cid="],
      transientStatusWords: [],
      chatApiPatterns: ["/api/", "/chat", "/conversation", "/completion", "/stream"],
      preferEnterSubmit: false,
      asyncAgent: false
    ),
  ]
}

func mergeSiteAdapters(_ overrides: [SiteAdapterConfig]) -> [SiteAdapterConfig] {
  var result = builtinSiteAdapters()
  for ov in overrides {
    if let idx = result.firstIndex(where: { $0.id == ov.id }) {
      result[idx] = ov
    } else if let gIdx = result.firstIndex(where: { $0.id == "generic" }) {
      result.insert(ov, at: gIdx)
    } else {
      result.append(ov)
    }
  }
  return result
}

func resolveAdapterForHost(_ overrides: [SiteAdapterConfig], host: String) -> SiteAdapterConfig {
  let h = host.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
  let adapters = mergeSiteAdapters(overrides)
  for a in adapters where a.id != "generic" {
    for pat in a.hostPatterns {
      let p = pat.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
      if p == "*" { return a }
      if p.hasPrefix("*.") {
        let suf = String(p.dropFirst(2))
        if h == suf || h.hasSuffix(".\(suf)") { return a }
      } else if h == p {
        return a
      }
    }
  }
  return adapters.first(where: { $0.id == "generic" }) ?? builtinSiteAdapters()[1]
}

enum StorePersistence {
  static func createDefaultStore() -> MuseStoreFile {
    let ts = nowMs()
    return MuseStoreFile(
      version: 3,
      accounts: [],
      lastActiveAccountId: nil,
      groupChats: [],
      externalAgents: [],
      skills: defaultSkills(ts),
      plugins: defaultBuiltinPlugins(ts),
      siteAdapterOverrides: [],
      settings: defaultSettings()
    )
  }

  static func load(from url: URL) -> MuseStoreFile {
    guard let data = try? Data(contentsOf: url),
          var parsed = try? JSONDecoder().decode(MuseStoreFile.self, from: data) else {
      return createDefaultStore()
    }
    parsed.plugins = ensureBuiltinPlugins(parsed.plugins)
    if parsed.skills.isEmpty { parsed.skills = defaultSkills() }
    var migrated = false
    if parsed.version < 2 {
      parsed.version = 2
      parsed.settings.isolateSameProxyKeepAlive = false
      if let kIdx = parsed.plugins.firstIndex(where: { $0.id == "builtin-quota-keepalive" }) {
        parsed.plugins[kIdx].config["isolateSameProxy"] = .bool(false)
      }
      migrated = true
    }
    if parsed.version < 3 {
      parsed.version = 3
      parsed.settings.sameProxyWarmLimit = parsed.settings.isolateSameProxyKeepAlive ? 1 : 2
      parsed.settings.pauseBackgroundConnections = true
      migrated = true
    }
    if let idx = parsed.plugins.firstIndex(where: { $0.id == "builtin-auto-approve" }) {
      parsed.plugins[idx].enabled = parsed.settings.autoApprove
    }
    for i in parsed.accounts.indices {
      if parsed.accounts[i].authState == "authenticated" && parsed.accounts[i].alias.hasPrefix("待登录账号") {
        let fallback = parsed.accounts[i].alias.replacingOccurrences(of: "待登录账号", with: "Muse 账号")
        parsed.accounts[i].alias = parsed.accounts[i].email ?? parsed.accounts[i].displayName ?? fallback
        parsed.accounts[i].autoAlias = true
      }
    }
    if migrated {
      saveAtomic(parsed, to: url)
    }
    return parsed
  }

  static func saveAtomic(_ store: MuseStoreFile, to url: URL) {
    let dir = url.deletingLastPathComponent()
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
    guard let data = try? encoder.encode(store) else { return }
    let tmp = dir.appendingPathComponent(".muse-store.tmp.\(UUID().uuidString)")
    do {
      try data.write(to: tmp, options: .atomic)
      try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: tmp.path)
      if FileManager.default.fileExists(atPath: url.path) {
        _ = try FileManager.default.replaceItemAt(url, withItemAt: tmp)
      } else {
        try FileManager.default.moveItem(at: tmp, to: url)
      }
      try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: url.path)
    } catch {
      try? FileManager.default.removeItem(at: tmp)
    }
  }
}
