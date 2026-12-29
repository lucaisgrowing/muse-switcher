import type {
  AppSection,
  AppSettings,
  ResolvedLang,
  ExternalAgentKind,
  GroupChatAttachment,
  GroupMemberRole,
  GroupQuoteRef,
  GroupSharedSkill,
  GroupWorkflowMode,
  ManagerSnapshot,
  MemberKey,
  MemberKind,
  MuseCodeAuthMode,
  MuseCodePresetKind,
  MuseCodeStatus,
  MuseCodeTestResult,
  ProxyTestResult,
  RelayVaultConfig,
  RelayVaultStatus,
  ScheduledTaskItem,
  SkillScope,
  SyncImportSummary,
  WebDavConfig,
  WebDavPushResult,
  WebDavTestResult,
} from "../shared/types";

export interface MuseDesktopApi {
  getSnapshot: () => Promise<ManagerSnapshot>;
  onSnapshot: (cb: (snap: ManagerSnapshot) => void) => () => void;
  setSection: (section: AppSection) => Promise<ManagerSnapshot>;
  setModalOpen: (open: boolean) => Promise<void>;
  setSidebarCollapsed: (collapsed: boolean) => Promise<void>;
  reportStageLayout: (layout: {
    sidebarWidth: number | null;
    stageTop: number | null;
    topBarHeight: number | null;
    viewportWidth: number;
    viewportHeight: number;
    railHoverExpanded?: boolean;
  }) => Promise<void>;
  startWindowDrag: () => Promise<void>;
  toggleWindowZoom: () => Promise<void>;
  setMiniMode: (enabled: boolean) => Promise<{ mini: boolean }>;
  setSplitView: (
    secondaryAccountId: string | null,
    ratio?: number
  ) => Promise<{ secondaryAccountId: string | null; ratio: number }>;
  setActiveMuseZoom: (deltaOrZero: number) => Promise<{ zoomPercent: number }>;
  freeBackgroundMemory: () => Promise<{ freed: number; warmCount: number }>;
  sendTestNotification: () => Promise<{ ok: boolean; error?: string }>;
  /** Windows only: language for the tray menu, toast notifications and native dialogs. */
  setNativeLanguage: (lang: ResolvedLang) => Promise<{ ok: boolean; changed?: boolean }>;
  scanScheduledTasks: () => Promise<ScheduledTaskItem[]>;
  readActiveMuseLatestReply: () => Promise<{ ok: boolean; text: string; accountId?: string }>;

  createAccount: (payload: {
    alias?: string;
    note?: string;
    proxyUrl?: string;
    timezone?: string;
    cookieText?: string;
    tags?: string[];
    pinned?: boolean;
  }) => Promise<ManagerSnapshot>;
  selectAccount: (accountId: string) => Promise<ManagerSnapshot>;
  updateAccount: (payload: {
    accountId: string;
    alias?: string;
    email?: string | null;
    note?: string;
    proxyUrl?: string | null;
    timezone?: string | null;
    cookieText?: string;
    tags?: string[];
    pinned?: boolean;
  }) => Promise<ManagerSnapshot>;
  togglePinAccount: (accountId: string) => Promise<ManagerSnapshot>;
  deleteAccount: (accountId: string) => Promise<ManagerSnapshot>;
  reorderAccounts: (orderedIds: string[]) => Promise<ManagerSnapshot>;
  clearAccountSession: (accountId: string) => Promise<ManagerSnapshot>;
  refreshAccountQuota: (accountId?: string) => Promise<ManagerSnapshot>;
  copyAccountCookies: (
    accountId: string,
    format: "json" | "netscape" | "header"
  ) => Promise<{ count: number; format: string }>;
  testProxy: (proxyUrl: string) => Promise<ProxyTestResult>;
  reloadActiveMuse: () => Promise<void>;
  navigateActiveMuse: (action: "back" | "forward" | "home") => Promise<void>;
  copyActiveMuseUrl: (writeClipboard?: boolean) => Promise<{ url: string }>;
  switchToBestQuotaAccount: () => Promise<ManagerSnapshot>;
  continueConversationOnBestAccount: () => Promise<ManagerSnapshot>;
  upsertQuickPrompt: (payload: { id?: string; label: string; content: string }) => Promise<ManagerSnapshot>;
  deleteQuickPrompt: (id: string) => Promise<ManagerSnapshot>;
  openMetaAccountCenter: (accountId: string) => Promise<ManagerSnapshot>;
  openMuseSpaces: (accountId: string) => Promise<ManagerSnapshot>;
  openAccountUrl: (accountId: string, url: string) => Promise<ManagerSnapshot>;
  openExternalUrl: (url: string) => Promise<void>;
  revealDownload: (path?: string) => Promise<boolean>;
  cancelDownload: (id: string) => Promise<ManagerSnapshot>;
  clearFinishedDownloads: () => Promise<ManagerSnapshot>;
  injectTextToActiveMuse: (
    text: string,
    autoSubmit?: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  injectTextToAccount: (
    accountId: string,
    text: string,
    autoSubmit?: boolean,
    expectedUrl?: string
  ) => Promise<{ ok: boolean; error?: string; pageUrl?: string; currentUrl?: string; userTurnIndex?: number }>;
  readAccountLatestMedia: (
    accountId: string,
    matchPrompt?: string,
    userTurnIndex?: number
  ) => Promise<{
    ok: boolean;
    accountId?: string;
    pageUrl?: string;
    matchedTurn?: boolean;
    text?: string;
    images?: string[];
    videos?: Array<{ url?: string; poster?: string; isBlob?: boolean }>;
    error?: string;
  }>;
  triggerAccountMediaDownload: (
    accountId: string,
    mediaUrl: string,
    suggestedName?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  getMcpGatewayStatus: () => Promise<{
    enabled: boolean;
    running: boolean;
    port: number;
    endpointUrl: string;
    token: string;
    requestsHandled: number;
    lastError?: string | null;
  }>;
  updateMcpGatewayConfig: (payload: {
    enabled?: boolean;
    port?: number;
  }) => Promise<{
    enabled: boolean;
    running: boolean;
    port: number;
    endpointUrl: string;
    token: string;
    requestsHandled: number;
    lastError?: string | null;
  }>;
  rotateMcpGatewayToken: () => Promise<{
    enabled: boolean;
    running: boolean;
    port: number;
    endpointUrl: string;
    token: string;
    requestsHandled: number;
    lastError?: string | null;
  }>;
  warmupAccounts: (accountIds?: string[]) => Promise<{
    ok: boolean;
    warmedCount: number;
    accounts: Array<{ id: string; alias: string; ready: boolean; botState?: string }>;
    error?: string;
  }>;
  detectMuseLink: () => Promise<{
    installed: boolean;
    running: boolean;
    appPath?: string;
    repoUrl: string;
  }>;
  captureScreenRegion: () => Promise<{
    ok: boolean;
    dataUrl?: string;
    cancelled?: boolean;
    error?: string;
  }>;
  pickLocalBridgeDir: () => Promise<{ path: string | null }>;
  executeLocalBridgeTool: (
    tool: string,
    args: Record<string, unknown>
  ) => Promise<{ ok: boolean; tool: string; output?: string; error?: string }>;
  exportActiveConversation: () => Promise<{ savedPath?: string; messageCount: number }>;

  selectGroupChat: (groupId: string | null) => Promise<ManagerSnapshot>;
  createGroupChat: (name: string, members: MemberKey[]) => Promise<ManagerSnapshot>;
  updateGroupChat: (groupId: string, name: string, members: MemberKey[]) => Promise<ManagerSnapshot>;
  deleteGroupChat: (groupId: string) => Promise<ManagerSnapshot>;
  updateGroupKnowledge: (payload: {
    groupId: string;
    sharedContext: string;
    sharedSkills: GroupSharedSkill[];
    memberRoles: GroupMemberRole[];
  }) => Promise<ManagerSnapshot>;
  appendGroupSharedContext: (groupId: string, snippet: string) => Promise<ManagerSnapshot>;
  pinLatestRoundConclusion: (groupId: string) => Promise<ManagerSnapshot>;
  updateGroupWorkflow: (
    groupId: string,
    workflowMode: GroupWorkflowMode,
    maxRelayHops: number
  ) => Promise<ManagerSnapshot>;
  startGroupNewTopic: (groupId: string, keepSharedContext: boolean) => Promise<ManagerSnapshot>;
  sendGroupMessage: (payload: {
    groupId: string;
    content: string;
    targetMembers?: MemberKey[];
    autoChannels?: MemberKind[];
    attachments?: GroupChatAttachment[];
    quote?: GroupQuoteRef | null;
    discussionRounds?: number;
    cooldownAccountIds?: string[];
  }) => Promise<ManagerSnapshot>;
  stopGroupGeneration: (groupId: string) => Promise<ManagerSnapshot>;
  retryGroupMessage: (groupId: string, messageId: string) => Promise<ManagerSnapshot>;
  skipGroupMessage: (groupId: string, messageId: string) => Promise<ManagerSnapshot>;
  rerouteGroupMessage: (
    groupId: string,
    messageId: string,
    targetAccountId: string
  ) => Promise<ManagerSnapshot>;
  saveGroupShareImage: (
    dataUrl: string,
    suggestedName: string
  ) => Promise<{ savedPath: string | null }>;
  saveGroupMarkdown: (
    content: string,
    suggestedName: string
  ) => Promise<{ savedPath: string | null }>;

  upsertExternalAgent: (payload: {
    id?: string;
    kind: ExternalAgentKind;
    name: string;
    baseUrl?: string;
    apiKey?: string;
    model?: string;
    command?: string;
    args?: string[];
    workdir?: string | null;
  }) => Promise<ManagerSnapshot>;
  deleteExternalAgent: (id: string) => Promise<ManagerSnapshot>;

  getMuseCodeStatus: () => Promise<MuseCodeStatus>;
  upsertMuseCodeProvider: (payload: {
    id?: string;
    name: string;
    preset: MuseCodePresetKind;
    baseUrl: string;
    apiKey?: string;
    model?: string;
    authMode?: MuseCodeAuthMode;
    lastLatencyMs?: number | null;
    availableModels?: string[];
  }) => Promise<ManagerSnapshot>;
  deleteMuseCodeProvider: (id: string) => Promise<ManagerSnapshot>;
  applyMuseCodeProvider: (id: string) => Promise<ManagerSnapshot>;
  testMuseCodeProvider: (payload: {
    id?: string;
    baseUrl: string;
    apiKey?: string;
    authMode?: MuseCodeAuthMode;
  }) => Promise<MuseCodeTestResult>;
  restoreMuseCodeBackup: () => Promise<ManagerSnapshot>;
  openMuseCodeSettingsFile: () => Promise<{ ok: boolean; path: string }>;
  setMuseCodeProxyConfig: (payload: { enabled: boolean; port?: number }) => Promise<ManagerSnapshot>;
  resetUsageStats: (scope?: "all" | "muse" | "byok") => Promise<ManagerSnapshot>;

  upsertSkill: (payload: {
    id?: string;
    name: string;
    slug?: string;
    description?: string;
    category?: string;
    scope?: SkillScope;
    content: string;
    enabled?: boolean;
  }) => Promise<ManagerSnapshot>;
  toggleSkill: (id: string, enabled: boolean) => Promise<ManagerSnapshot>;
  deleteSkill: (id: string) => Promise<ManagerSnapshot>;
  importSkillMarkdownFiles: () => Promise<{ snapshot: ManagerSnapshot; imported: number }>;
  scanLocalSkillsFolder: (
    dirPath?: string
  ) => Promise<{ snapshot: ManagerSnapshot; imported: number; dirPath: string | null }>;
  exportSkillMarkdown: (id: string) => Promise<{ savedPath: string | null }>;
  attachSkillToGroup: (skillId: string, groupId: string) => Promise<ManagerSnapshot>;

  togglePlugin: (pluginId: string, enabled: boolean) => Promise<ManagerSnapshot>;
  updatePluginConfig: (
    pluginId: string,
    config: Record<string, unknown>,
    customCss?: string
  ) => Promise<ManagerSnapshot>;
  installCustomPlugin: (rawJson: string) => Promise<ManagerSnapshot>;
  importPluginJsonFile: () => Promise<{ snapshot: ManagerSnapshot; pluginName: string | null }>;
  exportPluginJson: (pluginId: string) => Promise<{ savedPath: string | null }>;
  deletePlugin: (pluginId: string) => Promise<ManagerSnapshot>;
  runPluginWebhook: (pluginId: string, webhookId: string, input: string) => Promise<{ output: string }>;

  saveSiteAdapterOverrides: (rawJson: string) => Promise<ManagerSnapshot>;
  resetSiteAdapterOverrides: () => Promise<ManagerSnapshot>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<ManagerSnapshot>;
  pickDownloadDir?: () => Promise<string | null>;
  openDataDir?: () => Promise<boolean>;

  exportEncryptedBackup: (
    passphrase: string
  ) => Promise<{ savedPath: string | null; accountCount: number; cookieAccountCount: number }>;
  importEncryptedBackup: (
    passphrase: string
  ) => Promise<{ snapshot: ManagerSnapshot; summary: SyncImportSummary | null }>;
  importLegacyChromeExport: () => Promise<{ snapshot: ManagerSnapshot; imported: number }>;
  testWebDav: (cfg: WebDavConfig) => Promise<WebDavTestResult>;
  pushWebDav: (cfg: WebDavConfig, passphrase: string) => Promise<WebDavPushResult>;
  pullWebDav: (
    cfg: WebDavConfig,
    passphrase: string
  ) => Promise<{ snapshot: ManagerSnapshot; summary: SyncImportSummary }>;

  checkForUpdates: (silent?: boolean) => Promise<ManagerSnapshot>;
  installUpdate: () => Promise<ManagerSnapshot>;
  updateRelayConfig: (patch: {
    enabled?: boolean;
    port?: number;
    relayUrl?: string;
    mobileBaseUrl?: string;
  }) => Promise<ManagerSnapshot>;
  testRelayEndpoint: (relayUrl: string) => Promise<{
    ok: boolean;
    normalizedUrl: string;
    summary: string;
    hint: string;
    steps: Array<{ id: string; label: string; ok: boolean; detail: string; ms?: number }>;
  }>;
  resetRelaySecrets: () => Promise<ManagerSnapshot>;

  saveRelayVaultConfig: (config: RelayVaultConfig) => Promise<ManagerSnapshot>;
  pickRelayVaultFolder: () => Promise<{ path: string | null }>;
  backupRelayVaultNow: (accountId?: string | null) => Promise<{
    snapshot: ManagerSnapshot;
    backedUpCount: number;
    targetLabel: string;
    message: string;
  }>;
  readPeerVaultAndInject: (
    ruleId: string,
    autoSubmit?: boolean
  ) => Promise<{
    snapshot: ManagerSnapshot;
    injected: boolean;
    message: string;
  }>;
  triggerEmergencyRelay: (
    sourceAccountId: string,
    targetAccountId?: string | null,
    reason?: string
  ) => Promise<{
    snapshot: ManagerSnapshot;
    dispatched: boolean;
    targetAlias: string | null;
    fileName: string | null;
    message: string;
  }>;
  scanEmergencyHandoffNow: (autoDispatch?: boolean) => Promise<{
    snapshot: ManagerSnapshot;
    pendingCount: number;
    dispatchedCount: number;
    status: RelayVaultStatus;
    message: string;
  }>;
}

declare global {
  interface Window {
    webkit?: {
      messageHandlers?: {
        museBridge?: {
          postMessage: (msg: { method: string; args: unknown[] }) => Promise<unknown>;
        };
      };
    };
    __TAURI_INTERNALS__?: {
      invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
    };
    __museOnSnapshot?: (snap: ManagerSnapshot) => void;
  }
}

const listeners = new Set<(snap: ManagerSnapshot) => void>();
window.__museOnSnapshot = (snap: ManagerSnapshot) => {
  for (const cb of listeners) cb(snap);
};

async function invoke<T>(method: string, ...args: unknown[]): Promise<T> {
  const macHandler = window.webkit?.messageHandlers?.museBridge;
  if (macHandler) {
    return (await macHandler.postMessage({ method, args })) as T;
  }
  const tauriInvoke = window.__TAURI_INTERNALS__?.invoke;
  if (tauriInvoke) {
    return await tauriInvoke<T>("muse_dispatch", { method, args });
  }
  throw new Error("请在 Muse Switcher 桌面客户端中运行");
}

export function createNativeMuseApi(): MuseDesktopApi {
  return {
    getSnapshot: () => invoke("getSnapshot"),
    onSnapshot: (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    setSection: (section) => invoke("setSection", section),
    setModalOpen: (open) => invoke("setModalOpen", open),
    setSidebarCollapsed: (collapsed) => invoke("setSidebarCollapsed", collapsed),
    reportStageLayout: (layout) => invoke("reportStageLayout", layout),
    startWindowDrag: () => invoke("startWindowDrag"),
    toggleWindowZoom: () => invoke("toggleWindowZoom"),
    setMiniMode: (enabled) => invoke("setMiniMode", Boolean(enabled)),
    setSplitView: (secondaryAccountId, ratio) =>
      invoke("setSplitView", secondaryAccountId ?? "", typeof ratio === "number" ? ratio : -1),
    setActiveMuseZoom: (deltaOrZero) => invoke("setActiveMuseZoom", Number(deltaOrZero)),
    freeBackgroundMemory: () => invoke("freeBackgroundMemory"),
    sendTestNotification: () => invoke("sendTestNotification"),
    setNativeLanguage: (lang) => invoke("setNativeLanguage", lang),
    scanScheduledTasks: () => invoke("scanScheduledTasks"),
    readActiveMuseLatestReply: () => invoke("readActiveMuseLatestReply"),

    createAccount: (payload) => invoke("createAccount", payload),
    selectAccount: (accountId) => invoke("selectAccount", accountId),
    updateAccount: (payload) => invoke("updateAccount", payload),
    togglePinAccount: (accountId) => invoke("togglePinAccount", accountId),
    deleteAccount: (accountId) => invoke("deleteAccount", accountId),
    reorderAccounts: (orderedIds) => invoke("reorderAccounts", orderedIds),
    clearAccountSession: (accountId) => invoke("clearAccountSession", accountId),
    refreshAccountQuota: (accountId) => invoke("refreshAccountQuota", accountId ?? ""),
    copyAccountCookies: (accountId, format) => invoke("copyAccountCookies", accountId, format),
    testProxy: (proxyUrl) => invoke("testProxy", proxyUrl),
    reloadActiveMuse: () => invoke("reloadActiveMuse"),
    navigateActiveMuse: (action) => invoke("navigateActiveMuse", action),
    copyActiveMuseUrl: (writeClipboard) =>
      writeClipboard === undefined
        ? invoke("copyActiveMuseUrl")
        : invoke("copyActiveMuseUrl", writeClipboard),
    switchToBestQuotaAccount: () => invoke("switchToBestQuotaAccount"),
    continueConversationOnBestAccount: () => invoke("continueConversationOnBestAccount"),
    upsertQuickPrompt: (payload) => invoke("upsertQuickPrompt", payload),
    deleteQuickPrompt: (id) => invoke("deleteQuickPrompt", id),
    openMetaAccountCenter: (accountId) => invoke("openMetaAccountCenter", accountId),
    openMuseSpaces: (accountId) => invoke("openMuseSpaces", accountId),
    openAccountUrl: (accountId, url) => invoke("openAccountUrl", accountId, url),
    openExternalUrl: (url) => invoke("openExternalUrl", url),
    revealDownload: (path) => invoke("revealDownload", path ?? ""),
    cancelDownload: (id) => invoke("cancelDownload", id),
    clearFinishedDownloads: () => invoke("clearFinishedDownloads"),
    injectTextToActiveMuse: (text, autoSubmit) => invoke("injectTextToActiveMuse", text, Boolean(autoSubmit)),
    injectTextToAccount: (accountId, text, autoSubmit, expectedUrl) =>
      invoke("injectTextToAccount", accountId, text, Boolean(autoSubmit), expectedUrl || ""),
    readAccountLatestMedia: (accountId, matchPrompt, userTurnIndex) =>
      invoke("readAccountLatestMedia", accountId, matchPrompt || "", typeof userTurnIndex === "number" ? userTurnIndex : -1),
    triggerAccountMediaDownload: (accountId, mediaUrl, suggestedName) =>
      invoke("triggerAccountMediaDownload", accountId, mediaUrl, suggestedName ?? ""),
    getMcpGatewayStatus: () => invoke("getMcpGatewayStatus"),
    updateMcpGatewayConfig: (payload) => invoke("updateMcpGatewayConfig", payload),
    rotateMcpGatewayToken: () => invoke("rotateMcpGatewayToken"),
    warmupAccounts: (accountIds) =>
      accountIds && accountIds.length > 0 ? invoke("warmupAccounts", accountIds) : invoke("warmupAccounts"),
    detectMuseLink: () => invoke("detectMuseLink"),
    captureScreenRegion: () => invoke("captureScreenRegion"),
    pickLocalBridgeDir: () => invoke("pickLocalBridgeDir"),
    executeLocalBridgeTool: (tool, args) => invoke("executeLocalBridgeTool", tool, args),
    exportActiveConversation: () => invoke("exportActiveConversation"),

    selectGroupChat: (groupId) => invoke("selectGroupChat", groupId),
    createGroupChat: (name, members) => invoke("createGroupChat", name, members),
    updateGroupChat: (groupId, name, members) => invoke("updateGroupChat", groupId, name, members),
    deleteGroupChat: (groupId) => invoke("deleteGroupChat", groupId),
    updateGroupKnowledge: (payload) => invoke("updateGroupKnowledge", payload),
    appendGroupSharedContext: (groupId, snippet) => invoke("appendGroupSharedContext", groupId, snippet),
    pinLatestRoundConclusion: (groupId) => invoke("pinLatestRoundConclusion", groupId),
    updateGroupWorkflow: (groupId, workflowMode, maxRelayHops) =>
      invoke("updateGroupWorkflow", groupId, workflowMode, maxRelayHops),
    startGroupNewTopic: (groupId, keepSharedContext) =>
      invoke("startGroupNewTopic", groupId, keepSharedContext),
    sendGroupMessage: (payload) => invoke("sendGroupMessage", payload),
    stopGroupGeneration: (groupId) => invoke("stopGroupGeneration", groupId),
    retryGroupMessage: (groupId, messageId) => invoke("retryGroupMessage", groupId, messageId),
    skipGroupMessage: (groupId, messageId) => invoke("skipGroupMessage", groupId, messageId),
    rerouteGroupMessage: (groupId, messageId, targetAccountId) =>
      invoke("rerouteGroupMessage", groupId, messageId, targetAccountId),
    saveGroupShareImage: (dataUrl, suggestedName) =>
      invoke("saveGroupShareImage", dataUrl, suggestedName),
    saveGroupMarkdown: (content, suggestedName) =>
      invoke("saveGroupMarkdown", content, suggestedName),

    upsertExternalAgent: (payload) => invoke("upsertExternalAgent", payload),
    deleteExternalAgent: (id) => invoke("deleteExternalAgent", id),

    getMuseCodeStatus: () => invoke("getMuseCodeStatus"),
    upsertMuseCodeProvider: (payload) => invoke("upsertMuseCodeProvider", payload),
    deleteMuseCodeProvider: (id) => invoke("deleteMuseCodeProvider", id),
    applyMuseCodeProvider: (id) => invoke("applyMuseCodeProvider", id),
    testMuseCodeProvider: (payload) => invoke("testMuseCodeProvider", payload),
    restoreMuseCodeBackup: () => invoke("restoreMuseCodeBackup"),
    openMuseCodeSettingsFile: () => invoke("openMuseCodeSettingsFile"),
    setMuseCodeProxyConfig: (payload) => invoke("setMuseCodeProxyConfig", payload),
    resetUsageStats: (scope) => invoke("resetUsageStats", scope ?? "all"),

    upsertSkill: (payload) => invoke("upsertSkill", payload),
    toggleSkill: (id, enabled) => invoke("toggleSkill", id, enabled),
    deleteSkill: (id) => invoke("deleteSkill", id),
    importSkillMarkdownFiles: () => invoke("importSkillMarkdownFiles"),
    scanLocalSkillsFolder: (dirPath) => invoke("scanLocalSkillsFolder", dirPath ?? ""),
    exportSkillMarkdown: (id) => invoke("exportSkillMarkdown", id),
    attachSkillToGroup: (skillId, groupId) => invoke("attachSkillToGroup", skillId, groupId),

    togglePlugin: (pluginId, enabled) => invoke("togglePlugin", pluginId, enabled),
    updatePluginConfig: (pluginId, config, customCss) =>
      invoke("updatePluginConfig", pluginId, config, customCss),
    installCustomPlugin: (rawJson) => invoke("installCustomPlugin", rawJson),
    importPluginJsonFile: () => invoke("importPluginJsonFile"),
    exportPluginJson: (pluginId) => invoke("exportPluginJson", pluginId),
    deletePlugin: (pluginId) => invoke("deletePlugin", pluginId),
    runPluginWebhook: (pluginId, webhookId, input) =>
      invoke("runPluginWebhook", pluginId, webhookId, input),

    saveSiteAdapterOverrides: (rawJson) => invoke("saveSiteAdapterOverrides", rawJson),
    resetSiteAdapterOverrides: () => invoke("resetSiteAdapterOverrides"),
    updateSettings: (patch) => invoke("updateSettings", patch),
    pickDownloadDir: () => invoke("pickDownloadDir"),
    openDataDir: () => invoke("openDataDir"),

    exportEncryptedBackup: (passphrase) => invoke("exportEncryptedBackup", passphrase),
    importEncryptedBackup: (passphrase) => invoke("importEncryptedBackup", passphrase),
    importLegacyChromeExport: () => invoke("importLegacyChromeExport"),
    testWebDav: (cfg) => invoke("testWebDav", cfg),
    pushWebDav: (cfg, passphrase) => invoke("pushWebDav", cfg, passphrase),
    pullWebDav: (cfg, passphrase) => invoke("pullWebDav", cfg, passphrase),

    checkForUpdates: (silent) => invoke("checkForUpdates", Boolean(silent)),
    installUpdate: () => invoke("installUpdate"),
    updateRelayConfig: (patch) => invoke("updateRelayConfig", patch),
    testRelayEndpoint: (relayUrl) => invoke("testRelayEndpoint", relayUrl),
    resetRelaySecrets: () => invoke("resetRelaySecrets"),

    saveRelayVaultConfig: (config) => invoke("saveRelayVaultConfig", config),
    pickRelayVaultFolder: () => invoke("pickRelayVaultFolder"),
    backupRelayVaultNow: (accountId) => invoke("backupRelayVaultNow", accountId ?? ""),
    readPeerVaultAndInject: (ruleId, autoSubmit) =>
      invoke("readPeerVaultAndInject", ruleId, Boolean(autoSubmit)),
    triggerEmergencyRelay: (sourceAccountId, targetAccountId, reason) =>
      invoke("triggerEmergencyRelay", sourceAccountId, targetAccountId ?? "", reason ?? "manual"),
    scanEmergencyHandoffNow: (autoDispatch) =>
      invoke("scanEmergencyHandoffNow", autoDispatch !== false),
  };
}
