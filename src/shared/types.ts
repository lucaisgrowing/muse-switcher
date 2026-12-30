export type MemberKind = "muse" | "api" | "cli";
export type AuthState = "unknown" | "authenticated" | "logged_out";
export type ThemeMode = "system" | "light" | "dark";
export type LanguageMode = "auto" | "zh-CN" | "zh-TW" | "en-US" | "ko-KR" | "ru-RU" | "vi-VN" | "id-ID";

/** Resolved UI locale after applying language preference and system default. */
export type ResolvedLang = "zh-CN" | "zh-TW" | "en-US" | "ko-KR" | "ru-RU" | "vi-VN" | "id-ID";
export type AppSection = "accounts" | "groups" | "skills_plugins" | "muse_code" | "usage" | "sync" | "settings";

export interface ScheduledTaskItem {
  id: string;
  accountId: string;
  accountAlias: string;
  title: string;
  schedule: string;
  status: string;
  nextRun?: string | null;
  source?: string | null;
}

export interface SharedCapabilityItem {
  id: string;
  kind: "skill" | "mcp";
  name: string;
  description: string;
  content?: string;
  mcpUrl?: string;
  mcpTransport?: string;
  mcpCommand?: string;
  sourceAccountId: string;
  sourceAccountAlias: string;
  syncedAccountIds: string[];
  updatedAtMs: number;
}

export interface MemberKey {
  kind: MemberKind;
  id: string;
}

export interface QuotaDetail {
  planLabel: string;
  planValue: string;
  planSubtext: string | null;
  planUsedPercent: number | null;
  extraLabel: string | null;
  extraValue: string | null;
  extraSubtext: string | null;
  extraUsedPercent: number | null;
}

export interface MuseAccountRecord {
  id: string;
  alias: string;
  email: string | null;
  displayName: string | null;
  note: string;
  createdAtMs: number;
  autoAlias: boolean;
  proxyUrl: string | null;
  timezone: string | null;
  avatarUrl: string | null;
  quotaText: string | null;
  quotaPercent: number | null;
  quotaDetail: QuotaDetail | null;
  authState: AuthState;
  cookieExpiresAtMs: number | null;
  cookieSessionOnly: boolean;
  lastSyncedAtMs: number | null;
  pinned?: boolean;
  tags?: string[];
}

export interface QuickPromptRecord {
  id: string;
  label: string;
  content: string;
}

export interface AccountPageError {
  accountId: string;
  message: string;
}

export interface AccountBotState {
  accountId: string;
  status: "idle" | "working" | "needs_auth";
  autoApproveCount?: number;
  videoLimitHit?: boolean;
}

export interface DownloadItemRecord {
  id: string;
  filename: string;
  path: string;
  receivedBytes: number;
  totalBytes: number;
  status: "downloading" | "done" | "error" | "canceled";
  error?: string | null;
  updatedAtMs: number;
}

export type ExternalAgentKind = "openai_api" | "local_cli";

export interface ExternalAgentRecord {
  id: string;
  kind: ExternalAgentKind;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  command: string;
  args: string[];
  workdir: string | null;
  createdAtMs: number;
}

export type MuseCodePresetKind =
  | "official"
  | "magpie"
  | "openrouter"
  | "gemini"
  | "openai"
  | "claude"
  | "deepseek"
  | "custom";

export type MuseCodeAuthMode = "none" | "bearer";

export interface MuseCodeProviderRecord {
  id: string;
  name: string;
  preset: MuseCodePresetKind;
  baseUrl: string;
  apiKey: string;
  model: string;
  authMode: MuseCodeAuthMode;
  lastLatencyMs: number | null;
  availableModels: string[];
  updatedAtMs: number;
}

export interface MuseCodeProxyStatus {
  enabled: boolean;
  running: boolean;
  port: number;
  baseUrl: string;
  activeProviderId: string | null;
  activeProviderName: string | null;
  activeModel: string | null;
  requestsHandled: number;
  lastError: string | null;
}

export interface MuseCodeStatus {
  cliInstalled: boolean;
  cliPath: string | null;
  settingsPath: string;
  settingsExists: boolean;
  hasBackup: boolean;
  backupPath: string;
  activeProviderId: string | null;
  currentBaseUrl: string | null;
  currentAuth: string | null;
  currentModel: string | null;
  usingProxy?: boolean;
  proxy?: MuseCodeProxyStatus;
}

export type ByokUsageSource = "muse_code" | "group_chat";

export interface MuseAccountDayUsage {
  accountId: string;
  alias: string;
  turns: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  quotaDeltaPercent: number;
  lastSeenUsedPercent: number | null;
}

export interface ByokModelDayUsage {
  source: ByokUsageSource;
  providerId: string;
  providerName: string;
  model: string;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  exactRequests: number;
}

export interface UsageDayBucket {
  date: string; // YYYY-MM-DD
  museAccounts: Record<string, MuseAccountDayUsage>;
  byokModels: Record<string, ByokModelDayUsage>;
}

export interface UsageHourBucket {
  /** UTC epoch hour start in ms (Math.floor(nowMs / 3_600_000) * 3_600_000) */
  hourStartMs: number;
  museAccounts: Record<string, MuseAccountDayUsage>;
  byokModels: Record<string, ByokModelDayUsage>;
}

export interface UsageLedger {
  version: number;
  updatedAtMs: number;
  days: UsageDayBucket[];
  hours?: UsageHourBucket[];
}

export interface MuseCodeTestResult {
  ok: boolean;
  latencyMs: number;
  statusCode: number | null;
  models: string[];
  message: string;
}

export type SkillScope = "global" | "muse_chat" | "group_chat";

export interface SkillRecord {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  content: string;
  enabled: boolean;
  scope: SkillScope;
  sourcePath: string | null;
  pluginId: string | null;
  updatedAtMs: number;
}

export interface PluginSlashCommand {
  command: string;
  title: string;
  description: string;
  template: string;
}

export interface PluginWebhookAction {
  id: string;
  name: string;
  description: string;
  url: string;
  method: "POST" | "GET";
  headers: Record<string, string>;
  bodyTemplate: string;
  insertMode: "append_composer" | "copy" | "notify";
}

export interface PluginRecord {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  builtin: boolean;
  enabled: boolean;
  category: "automation" | "ui" | "prompt" | "connector" | "bundle";
  config: Record<string, unknown>;
  customCss?: string;
  slashCommands?: PluginSlashCommand[];
  webhooks?: PluginWebhookAction[];
  bundledSkills?: Array<{
    name: string;
    slug?: string;
    description: string;
    category?: string;
    content: string;
  }>;
  updatedAtMs: number;
}

export type GroupReplyStatus =
  | "queued"
  | "sending"
  | "streaming"
  | "done"
  | "stopped"
  | "needs_auth"
  | "error";

export interface GroupChatAttachment {
  id: string;
  kind?: "image";
  mimeType: string;
  dataUrl: string;
  name?: string | null;
  sizeBytes?: number | null;
}

export interface GroupQuoteRef {
  messageId: string;
  senderName: string;
  snippet: string;
}

export interface GroupSharedSkill {
  id: string;
  name: string;
  description: string;
  content: string;
  enabled: boolean;
  globalSkillId?: string | null;
}

export interface GroupMemberRole {
  member: MemberKey;
  role: string;
}

export type GroupWorkflowMode = "parallel" | "review" | "a2a_relay" | "commander";

export interface GroupThreadBinding {
  member: MemberKey;
  threadUrl: string;
  updatedAtMs: number;
}

export interface GroupChatMessage {
  id: string;
  role: "user" | "assistant";
  sender: MemberKey | null;
  senderName: string;
  content: string;
  createdAtMs: number;
  status: GroupReplyStatus;
  targets: MemberKey[];
  error: string | null;
  stageLabel?: string | null;
  hopDepth?: number;
  autoRoutedChannel?: string | null;
  attachments?: GroupChatAttachment[];
  quote?: GroupQuoteRef | null;
}

export interface GroupChatRecord {
  id: string;
  name: string;
  members: MemberKey[];
  createdAtMs: number;
  messages: GroupChatMessage[];
  sharedContext: string;
  sharedSkills: GroupSharedSkill[];
  memberRoles: GroupMemberRole[];
  workflowMode: GroupWorkflowMode;
  maxRelayHops: number;
  threadBindings: GroupThreadBinding[];
}

export interface SiteAdapterConfig {
  id: string;
  name: string;
  hostPatterns: string[];
  composerSelectors: string[];
  sendButtonSelectors: string[];
  stopButtonSelectors: string[];
  messageListSelectors: string[];
  assistantMessageSelectors: string[];
  newChatSelectors: string[];
  newChatUrl: string | null;
  threadUrlPatterns: string[];
  transientStatusWords: string[];
  chatApiPatterns: string[];
  preferEnterSubmit: boolean;
  asyncAgent: boolean;
}

export interface SiteAdaptersSnapshot {
  adapters: SiteAdapterConfig[];
  hasOverrides: boolean;
  overrideJson: string;
}

export interface WebDavConfig {
  url: string;
  username: string;
  password: string;
  filename: string;
}

export interface RelayConfig {
  enabled: boolean;
  port: number;
  token: string;
  relayUrl: string;
  roomId: string;
  e2eeKey: string;
  mobileBaseUrl: string;
}

export interface RelayState {
  running: boolean;
  port: number;
  lanUrls: string[];
  pairUrl: string | null;
  remoteConnected: boolean;
  remotePairUrl: string | null;
  lastClientAtMs: number | null;
  connectedPeers: number;
  error: string | null;
}

export type RelayVaultStorageMode = "local_folder" | "webdav" | "google_drive";

export interface RelayVaultPeerRule {
  id: string;
  readerAccountId: string;
  sourceAccountId: string;
  includeSoul: boolean;
  includeSkills: boolean;
  includeAgents: boolean;
  includeTasks: boolean;
}

export interface RelayVaultAccountProfile {
  accountId: string;
  soulMd: string;
  lastBackupAtMs: number | null;
}

export interface RelayVaultConfig {
  enabled: boolean;
  storageMode: RelayVaultStorageMode;
  localFolderPath: string;
  webdavSubdir: string;
  googleDriveFolderName: string;
  googleDriveAccessToken: string;
  googleDriveFolderId: string;
  dailyBackupEnabled: boolean;
  dailyBackupHour: number;
  lastDailyBackupDate: string;
  autoRelayEnabled: boolean;
  relayChainAccountIds: string[];
  relayThresholdRemainingPct: number;
  emergencyScanIntervalMins: number;
  peerRules: RelayVaultPeerRule[];
  accountProfiles: RelayVaultAccountProfile[];
}

export interface RelayVaultEmergencyTask {
  id: string;
  fileName: string;
  sourceAccountId: string;
  sourceAccountAlias: string;
  targetAccountId: string | null;
  title: string;
  createdAtMs: number;
  status: "pending" | "done";
  preview: string;
}

export interface RelayVaultStatus {
  lastBackupAtMs: number | null;
  lastScanAtMs: number | null;
  lastRelayAtMs: number | null;
  lastMessage: string | null;
  pendingEmergencyCount: number;
  pendingTasks: RelayVaultEmergencyTask[];
}

export interface LocalBridgeConfig {
  enabled: boolean;
  allowedDirs: string[];
  autoApproveReads: boolean;
  allowShell: boolean;
}

export type ProxyConflictAlertMode = "soft" | "strict" | "off";

export type WindowsGpuMode = "auto" | "software" | "hardware";

export interface AppSettings {
  theme: ThemeMode;
  language?: LanguageMode;
  windowsGpuMode?: WindowsGpuMode;
  minimizeToTray: boolean;
  globalShortcut: string;
  quickSendHotkey?: string;
  autoApprove: boolean;
  isolateSameProxyKeepAlive: boolean;
  sameProxyWarmLimit?: number;
  proxyConflictAlertMode?: ProxyConflictAlertMode;
  pauseBackgroundConnections?: boolean;
  desktopNotifications?: boolean;
  silentSyncIntervalMins: number;
  skillsWatchDir: string;
  downloadDir?: string;
  webdav: WebDavConfig;
  autoCheckUpdates?: boolean;
  autoWarmupOnStart?: boolean;
  relay?: RelayConfig;
  relayVault?: RelayVaultConfig;
  localBridge?: LocalBridgeConfig;
}

export type UpdateStatusKind =
  | "idle"
  | "checking"
  | "available"
  | "up_to_date"
  | "downloading"
  | "installing"
  | "error";

export interface UpdateState {
  status: UpdateStatusKind;
  currentVersion: string;
  latestVersion: string | null;
  hasUpdate: boolean;
  releaseTitle: string | null;
  releaseNotes: string | null;
  releaseUrl: string | null;
  downloadUrl: string | null;
  assetName: string | null;
  assetSize: number | null;
  assetSha256?: string | null;
  publishedAt: string | null;
  checkedAtMs: number | null;
  progress: number;
  message: string | null;
}

export interface ProxyTestResult {
  ok: boolean;
  latencyMs: number;
  statusCode: number | null;
  targetHost: string;
  usedProxy: boolean;
  message: string;
  /**
   * Exit IP observed through the tested proxy chain itself. Absent/null
   * when no proxy was configured (the lookup is not run at all then) or
   * when the lookup failed — see exitIpError. Never filled from a direct
   * connection as a fallback.
   */
  exitIp?: string | null;
  /** Two-letter country code for the exit IP, when the endpoint gives one. */
  exitCountry?: string | null;
  /**
   * Why the exit IP lookup failed, with proxy credentials redacted.
   * Separate from `ok`, which still describes muse.ai connectivity only.
   */
  exitIpError?: string | null;
}

export interface CookieSpec {
  name: string;
  value: string;
  domain: string;
  path: string;
  secure: boolean;
  httpOnly: boolean;
  sameSite?: "lax" | "strict" | "none" | "unspecified";
  expirationDate?: number;
  hostOnly?: boolean;
  session?: boolean;
}

export interface CookieExpirySummary {
  expiresAtMs: number | null;
  sessionOnly: boolean;
}

export interface SyncImportSummary {
  addedAccounts: number;
  updatedAccounts: number;
  importedCookieAccounts: number;
  mergedGroups: number;
  mergedExternalAgents: number;
  mergedSkills: number;
  mergedPlugins: number;
}

export interface WebDavTestResult {
  ok: boolean;
  remoteUrl: string;
  fileExists: boolean;
  message: string;
}

export interface WebDavPushResult {
  remoteUrl: string;
  accountCount: number;
  cookieAccountCount: number;
  sizeBytes: number;
}

export interface MuseStoreFile {
  version: number;
  accounts: MuseAccountRecord[];
  lastActiveAccountId: string | null;
  groupChats: GroupChatRecord[];
  externalAgents: ExternalAgentRecord[];
  museCodeProviders?: MuseCodeProviderRecord[];
  activeMuseCodeProviderId?: string | null;
  museCodeProxyEnabled?: boolean;
  museCodeProxyPort?: number;
  skills: SkillRecord[];
  plugins: PluginRecord[];
  siteAdapterOverrides: SiteAdapterConfig[];
  settings: AppSettings;
}

export interface ManagerSnapshot {
  platform: string;
  appVersion: string;
  activeSection: AppSection;
  accounts: MuseAccountRecord[];
  activeAccountId: string | null;
  warmAccountIds: string[];
  accountErrors: AccountPageError[];
  accountBotStates?: AccountBotState[];
  syncingAccountIds?: string[];
  groupChats: GroupChatRecord[];
  activeGroupId: string | null;
  externalAgents: ExternalAgentRecord[];
  museCodeProviders?: MuseCodeProviderRecord[];
  museCodeStatus?: MuseCodeStatus;
  usageLedger?: UsageLedger;
  skills: SkillRecord[];
  plugins: PluginRecord[];
  quickPrompts?: QuickPromptRecord[];
  siteAdapters: SiteAdaptersSnapshot;
  settings: AppSettings;
  globalShortcutActive: boolean;
  globalShortcutError: string | null;
  notice: string | null;
  userDataDir: string;
  skillsDir: string;
  updateState?: UpdateState;
  downloads?: DownloadItemRecord[];
  relayState?: RelayState;
  relayVaultStatus?: RelayVaultStatus;
}
