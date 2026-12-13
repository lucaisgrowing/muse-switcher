use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

pub fn now_ms() -> i64 {
  SystemTime::now()
    .duration_since(UNIX_EPOCH)
    .map(|d| d.as_millis() as i64)
    .unwrap_or(0)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuotaDetail {
  pub plan_label: String,
  pub plan_value: String,
  pub plan_subtext: Option<String>,
  pub plan_used_percent: Option<i32>,
  pub extra_label: Option<String>,
  pub extra_value: Option<String>,
  pub extra_subtext: Option<String>,
  pub extra_used_percent: Option<i32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MuseAccountRecord {
  pub id: String,
  pub alias: String,
  pub email: Option<String>,
  pub display_name: Option<String>,
  #[serde(default)]
  pub note: String,
  #[serde(default = "now_ms")]
  pub created_at_ms: i64,
  #[serde(default)]
  pub auto_alias: bool,
  pub proxy_url: Option<String>,
  #[serde(default)]
  pub proxy_pool_id: Option<String>,
  #[serde(default)]
  pub proxy_pool_node_id: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub proxy_session_nonce: Option<String>,
  pub timezone: Option<String>,
  pub avatar_url: Option<String>,
  pub quota_text: Option<String>,
  pub quota_percent: Option<i32>,
  pub quota_detail: Option<QuotaDetail>,
  #[serde(default = "default_unknown")]
  pub auth_state: String,
  pub cookie_expires_at_ms: Option<i64>,
  #[serde(default)]
  pub cookie_session_only: bool,
  pub last_synced_at_ms: Option<i64>,
  #[serde(default)]
  pub pinned: bool,
  #[serde(default)]
  pub tags: Vec<String>,
  #[serde(default)]
  pub email_locked: bool,
}

fn default_unknown() -> String {
  "unknown".to_string()
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyPool {
  pub id: String,
  pub name: String,
  #[serde(default)]
  pub proxies: Vec<String>,
  #[serde(default)]
  pub timezone: Option<String>,
  #[serde(default)]
  pub dynamic_rotating: bool,
  #[serde(default)]
  pub updated_at_ms: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemberKey {
  pub kind: String,
  pub id: String,
}

impl MemberKey {
  pub fn key_id(&self) -> String {
    format!("{}:{}", self.kind, self.id)
  }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupSharedSkill {
  pub id: String,
  pub name: String,
  #[serde(default)]
  pub description: String,
  #[serde(default)]
  pub content: String,
  #[serde(default = "default_true")]
  pub enabled: bool,
  pub global_skill_id: Option<String>,
}

fn default_true() -> bool {
  true
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupMemberRole {
  pub member: MemberKey,
  pub role: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupChatMessage {
  pub id: String,
  pub role: String,
  pub sender: Option<MemberKey>,
  pub sender_name: String,
  #[serde(default)]
  pub content: String,
  #[serde(default = "now_ms")]
  pub created_at_ms: i64,
  #[serde(default = "default_done")]
  pub status: String,
  #[serde(default)]
  pub targets: Vec<MemberKey>,
  pub error: Option<String>,
  pub stage_label: Option<String>,
  #[serde(default)]
  pub hop_depth: i32,
  pub auto_routed_channel: Option<String>,
}

fn default_done() -> String {
  "done".to_string()
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupChatRecord {
  pub id: String,
  pub name: String,
  #[serde(default)]
  pub members: Vec<MemberKey>,
  #[serde(default = "now_ms")]
  pub created_at_ms: i64,
  #[serde(default)]
  pub messages: Vec<GroupChatMessage>,
  #[serde(default)]
  pub shared_context: String,
  #[serde(default)]
  pub shared_skills: Vec<GroupSharedSkill>,
  #[serde(default)]
  pub member_roles: Vec<GroupMemberRole>,
  #[serde(default = "default_parallel")]
  pub workflow_mode: String,
  #[serde(default = "default_hops")]
  pub max_relay_hops: i32,
  #[serde(default)]
  pub thread_bindings: HashMap<String, String>,
}

fn default_parallel() -> String {
  "parallel".to_string()
}
fn default_hops() -> i32 {
  2
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalAgentRecord {
  pub id: String,
  pub kind: String,
  pub name: String,
  #[serde(default = "now_ms")]
  pub created_at_ms: i64,
  pub base_url: Option<String>,
  pub api_key: Option<String>,
  pub model: Option<String>,
  pub command: Option<String>,
  #[serde(default)]
  pub args: Vec<String>,
  pub workdir: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillRecord {
  pub id: String,
  pub name: String,
  pub slug: String,
  #[serde(default)]
  pub description: String,
  #[serde(default)]
  pub category: String,
  #[serde(default)]
  pub content: String,
  #[serde(default = "default_true")]
  pub enabled: bool,
  #[serde(default = "default_global")]
  pub scope: String,
  pub source_path: Option<String>,
  pub plugin_id: Option<String>,
  #[serde(default = "now_ms")]
  pub updated_at_ms: i64,
}

fn default_global() -> String {
  "global".to_string()
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginSlashCommand {
  pub command: String,
  pub title: String,
  #[serde(default)]
  pub description: String,
  pub template: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginWebhookAction {
  pub id: String,
  pub name: String,
  #[serde(default)]
  pub description: String,
  pub url: String,
  pub method: String,
  pub headers: Option<HashMap<String, String>>,
  pub body_template: Option<String>,
  pub insert_mode: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginBundledSkill {
  pub name: String,
  pub slug: Option<String>,
  #[serde(default)]
  pub description: String,
  pub category: Option<String>,
  pub content: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginRecord {
  pub id: String,
  pub name: String,
  pub version: String,
  #[serde(default)]
  pub description: String,
  #[serde(default)]
  pub author: String,
  #[serde(default)]
  pub builtin: bool,
  #[serde(default = "default_true")]
  pub enabled: bool,
  #[serde(default)]
  pub category: String,
  #[serde(default)]
  pub config: HashMap<String, serde_json::Value>,
  pub custom_css: Option<String>,
  pub slash_commands: Option<Vec<PluginSlashCommand>>,
  pub webhooks: Option<Vec<PluginWebhookAction>>,
  pub bundled_skills: Option<Vec<PluginBundledSkill>>,
  #[serde(default = "now_ms")]
  pub updated_at_ms: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickPromptRecord {
  pub id: String,
  pub label: String,
  pub content: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SiteAdapterConfig {
  pub id: String,
  pub name: String,
  #[serde(default)]
  pub host_patterns: Vec<String>,
  #[serde(default)]
  pub composer_selectors: Vec<String>,
  #[serde(default)]
  pub send_button_selectors: Vec<String>,
  #[serde(default)]
  pub stop_button_selectors: Vec<String>,
  #[serde(default)]
  pub message_list_selectors: Vec<String>,
  #[serde(default)]
  pub assistant_message_selectors: Vec<String>,
  #[serde(default)]
  pub new_chat_selectors: Vec<String>,
  pub new_chat_url: Option<String>,
  #[serde(default)]
  pub thread_url_patterns: Vec<String>,
  #[serde(default)]
  pub transient_status_words: Vec<String>,
  #[serde(default)]
  pub chat_api_patterns: Vec<String>,
  #[serde(default)]
  pub prefer_enter_submit: bool,
  #[serde(default)]
  pub async_agent: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SiteAdaptersSnapshot {
  pub adapters: Vec<SiteAdapterConfig>,
  pub has_overrides: bool,
  pub override_json: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebDavConfig {
  #[serde(default)]
  pub url: String,
  #[serde(default)]
  pub username: String,
  #[serde(default)]
  pub password: String,
  #[serde(default = "default_dav_file")]
  pub filename: String,
}

fn default_dav_file() -> String {
  "muse-switcher-sync.musebackup".to_string()
}

impl Default for WebDavConfig {
  fn default() -> Self {
    Self {
      url: String::new(),
      username: String::new(),
      password: String::new(),
      filename: default_dav_file(),
    }
  }
}

pub fn generate_random_hex(byte_count: usize) -> String {
  use rand::RngCore;
  let mut buf = vec![0u8; byte_count];
  rand::rngs::OsRng.fill_bytes(&mut buf);
  buf.iter().map(|b| format!("{:02x}", b)).collect()
}

pub fn generate_relay_e2ee_key() -> String {
  use base64::Engine;
  use rand::RngCore;
  let mut buf = [0u8; 32];
  rand::rngs::OsRng.fill_bytes(&mut buf);
  base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(buf)
}

fn default_relay_port() -> u16 {
  17420
}
fn default_relay_token() -> String {
  generate_random_hex(16)
}
fn default_relay_room() -> String {
  generate_random_hex(12)
}
fn default_relay_key() -> String {
  generate_relay_e2ee_key()
}
fn default_mobile_base_url() -> String {
  "https://lucaisgrowing.github.io/muse-switcher/mobile/".to_string()
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RelayConfig {
  #[serde(default)]
  pub enabled: bool,
  #[serde(default = "default_relay_port")]
  pub port: u16,
  #[serde(default = "default_relay_token")]
  pub token: String,
  #[serde(default)]
  pub relay_url: String,
  #[serde(default = "default_relay_room")]
  pub room_id: String,
  #[serde(default = "default_relay_key")]
  pub e2ee_key: String,
  #[serde(default = "default_mobile_base_url")]
  pub mobile_base_url: String,
}

impl Default for RelayConfig {
  fn default() -> Self {
    Self {
      enabled: false,
      port: default_relay_port(),
      token: default_relay_token(),
      relay_url: String::new(),
      room_id: default_relay_room(),
      e2ee_key: default_relay_key(),
      mobile_base_url: default_mobile_base_url(),
    }
  }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RelayState {
  pub running: bool,
  pub port: u16,
  pub lan_urls: Vec<String>,
  pub pair_url: Option<String>,
  pub remote_connected: bool,
  pub remote_pair_url: Option<String>,
  pub last_client_at_ms: Option<i64>,
  pub connected_peers: usize,
  pub error: Option<String>,
}

impl RelayState {
  pub fn idle(port: u16) -> Self {
    Self {
      running: false,
      port,
      lan_urls: Vec::new(),
      pair_url: None,
      remote_connected: false,
      remote_pair_url: None,
      last_client_at_ms: None,
      connected_peers: 0,
      error: None,
    }
  }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
  #[serde(default = "default_system")]
  pub theme: String,
  #[serde(default = "default_true")]
  pub minimize_to_tray: bool,
  #[serde(default = "default_shortcut")]
  pub global_shortcut: String,
  #[serde(default)]
  pub auto_approve: bool,
  #[serde(default)]
  pub isolate_same_proxy_keep_alive: bool,
  #[serde(default = "default_warm_limit")]
  pub same_proxy_warm_limit: i32,
  #[serde(default = "default_true")]
  pub pause_background_connections: bool,
  #[serde(default = "default_true")]
  pub desktop_notifications: bool,
  #[serde(default = "default_sync_mins")]
  pub silent_sync_interval_mins: i32,
  #[serde(default)]
  pub skills_watch_dir: String,
  #[serde(default)]
  pub webdav: WebDavConfig,
  #[serde(default = "default_true")]
  pub auto_check_updates: bool,
  #[serde(default)]
  pub relay: RelayConfig,
  #[serde(default)]
  pub include_proxy_in_sync: bool,
}

fn default_system() -> String {
  "system".to_string()
}
fn default_shortcut() -> String {
  "CommandOrControl+Shift+M".to_string()
}
fn default_warm_limit() -> i32 {
  2
}
fn default_sync_mins() -> i32 {
  15
}

impl Default for AppSettings {
  fn default() -> Self {
    Self {
      theme: default_system(),
      minimize_to_tray: true,
      global_shortcut: default_shortcut(),
      auto_approve: false,
      isolate_same_proxy_keep_alive: false,
      same_proxy_warm_limit: 2,
      pause_background_connections: true,
      desktop_notifications: true,
      silent_sync_interval_mins: 15,
      skills_watch_dir: String::new(),
      webdav: WebDavConfig::default(),
      auto_check_updates: true,
      relay: RelayConfig::default(),
      include_proxy_in_sync: false,
    }
  }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateState {
  pub status: String,
  pub current_version: String,
  pub latest_version: Option<String>,
  pub has_update: bool,
  pub release_title: Option<String>,
  pub release_notes: Option<String>,
  pub release_url: Option<String>,
  pub download_url: Option<String>,
  pub asset_name: Option<String>,
  pub asset_size: Option<i64>,
  pub published_at: Option<String>,
  pub checked_at_ms: Option<i64>,
  pub progress: f64,
  pub message: Option<String>,
}

impl UpdateState {
  pub fn initial(ver: &str) -> Self {
    Self {
      status: "idle".to_string(),
      current_version: ver.to_string(),
      latest_version: None,
      has_update: false,
      release_title: None,
      release_notes: None,
      release_url: None,
      download_url: None,
      asset_name: None,
      asset_size: None,
      published_at: None,
      checked_at_ms: None,
      progress: 0.0,
      message: None,
    }
  }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CookieSpec {
  pub name: String,
  pub value: String,
  pub domain: String,
  pub path: String,
  pub secure: bool,
  pub http_only: bool,
  pub same_site: Option<String>,
  pub expiration_date: Option<f64>,
  pub host_only: Option<bool>,
  pub session: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountPageError {
  pub account_id: String,
  pub message: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountBotState {
  pub account_id: String,
  pub status: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadItemRecord {
  pub id: String,
  pub filename: String,
  pub path: String,
  pub received_bytes: i64,
  pub total_bytes: i64,
  pub status: String,
  pub error: Option<String>,
  pub updated_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MuseStoreFile {
  #[serde(default = "default_store_ver")]
  pub version: i32,
  #[serde(default)]
  pub accounts: Vec<MuseAccountRecord>,
  pub last_active_account_id: Option<String>,
  #[serde(default)]
  pub group_chats: Vec<GroupChatRecord>,
  #[serde(default)]
  pub external_agents: Vec<ExternalAgentRecord>,
  #[serde(default)]
  pub skills: Vec<SkillRecord>,
  #[serde(default)]
  pub plugins: Vec<PluginRecord>,
  #[serde(default = "default_quick_prompts")]
  pub quick_prompts: Vec<QuickPromptRecord>,
  #[serde(default)]
  pub site_adapter_overrides: Vec<SiteAdapterConfig>,
  #[serde(default)]
  pub proxy_pools: Vec<ProxyPool>,
  #[serde(default)]
  pub settings: AppSettings,
}

fn default_store_ver() -> i32 {
  4
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagerSnapshot {
  pub platform: String,
  pub app_version: String,
  pub active_section: String,
  pub accounts: Vec<MuseAccountRecord>,
  pub active_account_id: Option<String>,
  pub warm_account_ids: Vec<String>,
  pub account_errors: Vec<AccountPageError>,
  pub account_bot_states: Vec<AccountBotState>,
  pub syncing_account_ids: Vec<String>,
  pub group_chats: Vec<GroupChatRecord>,
  pub active_group_id: Option<String>,
  pub external_agents: Vec<ExternalAgentRecord>,
  pub skills: Vec<SkillRecord>,
  pub plugins: Vec<PluginRecord>,
  pub quick_prompts: Vec<QuickPromptRecord>,
  pub site_adapters: SiteAdaptersSnapshot,
  pub settings: AppSettings,
  pub global_shortcut_active: bool,
  pub global_shortcut_error: Option<String>,
  pub notice: Option<String>,
  pub user_data_dir: String,
  pub skills_dir: String,
  pub update_state: UpdateState,
  pub downloads: Vec<DownloadItemRecord>,
  pub relay_state: RelayState,
  pub proxy_pools: Vec<ProxyPool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyTestResult {
  pub ok: bool,
  pub status_code: Option<i32>,
  pub latency_ms: i64,
  pub message: String,
  #[serde(default)]
  pub target_host: String,
  #[serde(default)]
  pub used_proxy: bool,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub exit_ip: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub exit_location: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub route_label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyPoolNodeTestResult {
  pub node_id: Option<String>,
  pub proxy: String,
  pub ok: bool,
  pub latency_ms: i64,
  pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountProxyHealthResult {
  pub account_id: String,
  pub configured: bool,
  pub ok: bool,
  pub latency_ms: Option<i64>,
  pub message: String,
  pub route_label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupPayload {
  pub version: i32,
  pub exported_at_ms: i64,
  pub accounts: Vec<MuseAccountRecord>,
  #[serde(default)]
  pub account_cookies: HashMap<String, Vec<CookieSpec>>,
  #[serde(default)]
  pub group_chats: Vec<GroupChatRecord>,
  #[serde(default)]
  pub external_agents: Vec<ExternalAgentRecord>,
  #[serde(default)]
  pub skills: Vec<SkillRecord>,
  #[serde(default)]
  pub plugins: Vec<PluginRecord>,
  #[serde(default)]
  pub site_adapter_overrides: Vec<SiteAdapterConfig>,
  #[serde(default)]
  pub proxy_pools: Vec<ProxyPool>,
  #[serde(default)]
  pub include_proxy: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupSummary {
  pub account_count: usize,
  pub cookie_account_count: usize,
  pub group_count: usize,
  pub skill_count: usize,
  pub plugin_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupEnvelope {
  pub format: String,
  pub version: i32,
  pub kdf: String,
  pub iterations: u32,
  pub cipher: String,
  pub salt: String,
  pub iv: String,
  pub tag: String,
  pub ciphertext: String,
  pub created_at_ms: i64,
  pub summary: BackupSummary,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncImportSummary {
  pub added_accounts: usize,
  pub updated_accounts: usize,
  pub imported_cookie_accounts: usize,
  pub merged_groups: usize,
  pub merged_external_agents: usize,
  pub merged_skills: usize,
  pub merged_plugins: usize,
  #[serde(default)]
  pub merged_proxy_pools: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebDavTestResult {
  pub ok: bool,
  pub status_code: Option<i32>,
  pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebDavPushResult {
  pub ok: bool,
  pub remote_url: String,
  pub account_count: usize,
  pub size_bytes: usize,
}

pub fn default_quick_prompts() -> Vec<QuickPromptRecord> {
  vec![
    QuickPromptRecord {
      id: "qp-summary".into(),
      label: "总结要点".into(),
      content: "请将上述内容提炼为 3~5 条核心结论，并列出下一步行动项：".into(),
    },
    QuickPromptRecord {
      id: "qp-verify".into(),
      label: "核查来源".into(),
      content: "请逐条核查上述结论中的关键事实与数据来源，标出不确定项：".into(),
    },
    QuickPromptRecord {
      id: "qp-table".into(),
      label: "转成表格".into(),
      content: "请把上述信息整理为结构化 Markdown 对比表格，突出差异与结论：".into(),
    },
    QuickPromptRecord {
      id: "qp-continue".into(),
      label: "继续深入".into(),
      content: "请顺着当前思路继续展开细节，补充可执行方案与潜在风险：".into(),
    },
  ]
}

pub fn default_skills(ts: i64) -> Vec<SkillRecord> {
  vec![
    SkillRecord {
      id: "skill-research-brief".into(),
      name: "深度调研简报".into(),
      slug: "research-brief".into(),
      description: "先给结论，再按事实、数据来源、竞品对比、风险与建议分节输出。".into(),
      category: "调研分析".into(),
      content: "# 深度调研简报规范\n- 开篇先给出 3 句以内的核心结论。\n- 区分【已核实事实】与【合理推断】，关键结论标注来源或依据。\n- 至少列出 2 条反面观点或潜在风险。\n- 结尾附带可执行的下一步行动清单。".into(),
      enabled: true,
      scope: "global".into(),
      source_path: None,
      plugin_id: None,
      updated_at_ms: ts,
    },
    SkillRecord {
      id: "skill-code-reviewer".into(),
      name: "严格代码评审".into(),
      slug: "code-reviewer".into(),
      description: "按 P0/P1/P2 优先级定位安全漏洞、并发竞态与边界缺陷并给出最小修复补丁。".into(),
      category: "研发工程".into(),
      content: "# 严格代码评审清单\n- 按 P0（阻断/安全）、P1（逻辑缺陷/性能）、P2（可维护性）分级。\n- 重点核查空值边界、并发锁、鉴权越权、错误吞没与资源泄漏。\n- 每条问题给出具体代码位置与最小可行修复方案。".into(),
      enabled: true,
      scope: "global".into(),
      source_path: None,
      plugin_id: None,
      updated_at_ms: ts,
    },
    SkillRecord {
      id: "skill-concise-cn".into(),
      name: "精炼中文表达".into(),
      slug: "concise-cn".into(),
      description: "去除空话与客套，直击要点，优先使用短句与结构化列表。".into(),
      category: "写作排版".into(),
      content: "# 精炼表达约束\n- 禁止开场寒暄和复述问题。\n- 优先用编号列表与 Markdown 表格表达复杂信息。\n- 若问题存在关键前提缺失，先给最优默认答案，再补充 1~2 个澄清问题。".into(),
      enabled: true,
      scope: "global".into(),
      source_path: None,
      plugin_id: None,
      updated_at_ms: ts,
    },
  ]
}

pub fn default_builtin_plugins(ts: i64) -> Vec<PluginRecord> {
  let mut p1_cfg = HashMap::new();
  p1_cfg.insert("preferSingleAllow".into(), serde_json::json!(true));
  p1_cfg.insert("cooldownMs".into(), serde_json::json!(4000));
  p1_cfg.insert("extraDangerKeywords".into(), serde_json::json!(""));

  let mut p2_cfg = HashMap::new();
  p2_cfg.insert("triggerPrefix".into(), serde_json::json!("/"));

  let mut p3_cfg = HashMap::new();
  p3_cfg.insert("includeTimestamp".into(), serde_json::json!(true));

  let mut p4_cfg = HashMap::new();
  p4_cfg.insert("wideChat".into(), serde_json::json!(true));

  let mut p5_cfg = HashMap::new();
  p5_cfg.insert("intervalMins".into(), serde_json::json!(15));
  p5_cfg.insert("isolateSameProxy".into(), serde_json::json!(false));

  vec![
    PluginRecord {
      id: "builtin-auto-approve".into(),
      name: "Muse 自动授权确认守护".into(),
      version: "1.0.0".into(),
      description: "监听 Muse 工具/网页操作授权弹窗，自动点击「单次允许」；遇到删除、支付、登出等高危操作自动跳过。"
        .into(),
      author: "Muse Switcher".into(),
      builtin: true,
      enabled: false,
      category: "automation".into(),
      config: p1_cfg,
      custom_css: None,
      slash_commands: None,
      webhooks: None,
      bundled_skills: None,
      updated_at_ms: ts,
    },
    PluginRecord {
      id: "builtin-quick-skill-palette".into(),
      name: "页内 Skill 快捷指令 (/slash)".into(),
      version: "1.0.0".into(),
      description: "在 Muse 对话框中输入 / 触发全局 Skill 与插件快捷指令补全，一键展开技能模板，并支持顶栏快捷注入。"
        .into(),
      author: "Muse Switcher".into(),
      builtin: true,
      enabled: true,
      category: "prompt".into(),
      config: p2_cfg,
      custom_css: None,
      slash_commands: Some(vec![
        PluginSlashCommand {
          command: "summary".into(),
          title: "总结要点".into(),
          description: "将当前内容提炼为 3-5 条核心结论".into(),
          template: "请将以下内容提炼为 3~5 条核心结论，并列出待办事项：\n\n{{input}}".into(),
        },
        PluginSlashCommand {
          command: "translate".into(),
          title: "中英互译（信达雅）".into(),
          description: "自动识别语言并给出自然流畅的译文".into(),
          template: "请将以下内容自然流畅地翻译（中文翻英文，其他语言翻简体中文），保留术语准确性：\n\n{{input}}"
            .into(),
        },
      ]),
      webhooks: None,
      bundled_skills: None,
      updated_at_ms: ts,
    },
    PluginRecord {
      id: "builtin-conversation-exporter".into(),
      name: "Muse 对话导出 Markdown".into(),
      version: "1.0.0".into(),
      description: "一键提取当前 Muse 会话的完整消息记录，导出为结构化 Markdown 文件。".into(),
      author: "Muse Switcher".into(),
      builtin: true,
      enabled: true,
      category: "automation".into(),
      config: p3_cfg,
      custom_css: None,
      slash_commands: None,
      webhooks: None,
      bundled_skills: None,
      updated_at_ms: ts,
    },
    PluginRecord {
      id: "builtin-custom-theme-css".into(),
      name: "Muse 页面布局与样式增强".into(),
      version: "1.0.0".into(),
      description: "向 Muse 页面安全注入自定义 CSS（如宽屏对话、紧凑排版、隐藏冗余横幅等）。".into(),
      author: "Muse Switcher".into(),
      builtin: true,
      enabled: false,
      category: "ui".into(),
      config: p4_cfg,
      custom_css: Some("/* Muse 宽屏阅读增强 */\nmain [class*='max-w-'] { max-width: 1080px !important; }".into()),
      slash_commands: None,
      webhooks: None,
      bundled_skills: None,
      updated_at_ms: ts,
    },
    PluginRecord {
      id: "builtin-quota-keepalive".into(),
      name: "后台保活与额度自动巡检".into(),
      version: "1.0.0".into(),
      description: "定时检测已登录 Muse 账号的会话有效性与订阅/额外额度，支持后台预热秒切与可选同代理隔离。".into(),
      author: "Muse Switcher".into(),
      builtin: true,
      enabled: true,
      category: "automation".into(),
      config: p5_cfg,
      custom_css: None,
      slash_commands: None,
      webhooks: None,
      bundled_skills: None,
      updated_at_ms: ts,
    },
  ]
}

pub fn ensure_builtin_plugins(existing: Vec<PluginRecord>) -> Vec<PluginRecord> {
  let defaults = default_builtin_plugins(now_ms());
  let mut by_id: HashMap<String, PluginRecord> = HashMap::new();
  for p in &existing {
    by_id.insert(p.id.clone(), p.clone());
  }
  let mut out = Vec::new();
  for def in defaults {
    if let Some(mut prev) = by_id.remove(&def.id) {
      prev.builtin = true;
      for (k, v) in def.config {
        prev.config.entry(k).or_insert(v);
      }
      out.push(prev);
    } else {
      out.push(def);
    }
  }
  for custom in existing {
    if !custom.builtin {
      out.push(custom);
    }
  }
  out
}

pub fn builtin_site_adapters() -> Vec<SiteAdapterConfig> {
  let sv = |items: &[&str]| items.iter().map(|s| (*s).to_string()).collect::<Vec<_>>();
  vec![
    SiteAdapterConfig {
      id: "muse".into(),
      name: "Muse · Meta".into(),
      host_patterns: sv(&["muse.ai", "*.muse.ai"]),
      composer_selectors: sv(&[
        "textarea[placeholder*=\"消息\"]",
        "textarea[placeholder*=\"Message\" i]",
        "textarea",
      ]),
      send_button_selectors: sv(&[
        "button[aria-label*=\"发送\"]",
        "button[title*=\"发送\"]",
        "button[aria-label*=\"Send\" i]",
        "button[type=\"submit\"]",
      ]),
      stop_button_selectors: sv(&[
        "button[aria-label*=\"停止\"]",
        "button[aria-label*=\"Stop\" i]",
        "button[data-testid*=\"stop\" i]",
      ]),
      message_list_selectors: sv(&["[data-testid=\"message-list\"]"]),
      assistant_message_selectors: sv(&[
        "[data-message-author-role=\"assistant\"]",
        "[data-testid*=\"assistant\" i]",
      ]),
      new_chat_selectors: sv(&[
        "button[aria-label*=\"新对话\"]",
        "button[aria-label*=\"New chat\" i]",
        "a[aria-label*=\"New chat\" i]",
      ]),
      new_chat_url: Some("https://muse.ai/".into()),
      thread_url_patterns: sv(&["/c/", "/chat/", "/thread/", "/s/"]),
      transient_status_words: sv(&[
        "正在预热",
        "预热中",
        "空闲中",
        "已连接",
        "连接中",
        "正在连接",
        "仍在发送中",
        "发送中",
        "努力工作中",
        "工作中",
        "努力思考中",
        "检索中",
        "正在检索",
        "正在回复",
        "回复中",
        "正在分析",
        "分析中",
        "正在查询",
        "查询中",
        "正在处理",
        "处理中",
        "正在生成",
        "生成中",
        "正在准备",
        "准备中",
        "搜索中",
        "正在搜索",
        "正在搜索网页",
        "正在联网搜索",
        "Researching channels",
        "Researching",
        "Searching",
        "加载中",
        "待命中",
      ]),
      chat_api_patterns: sv(&["/api/", "/events", "/chat", "/view"]),
      prefer_enter_submit: false,
      async_agent: true,
    },
    SiteAdapterConfig {
      id: "generic".into(),
      name: "通用适配兜底".into(),
      host_patterns: sv(&["*"]),
      composer_selectors: sv(&[
        "textarea",
        "[contenteditable=\"true\"]",
        "[role=\"textbox\"]",
      ]),
      send_button_selectors: sv(&[
        "button[data-testid*=\"send\" i]",
        "button[aria-label*=\"Send\" i]",
        "button[aria-label*=\"发送\"]",
        "button[type=\"submit\"]",
      ]),
      stop_button_selectors: sv(&[
        "button[aria-label*=\"Stop\" i]",
        "button[aria-label*=\"停止\"]",
        "button[data-testid*=\"stop\" i]",
        "[aria-busy=\"true\"]",
      ]),
      message_list_selectors: sv(&[
        "[data-testid=\"message-list\"]",
        "[data-testid*=\"chat-messages\" i]",
      ]),
      assistant_message_selectors: sv(&[
        "[data-message-author-role=\"assistant\"]",
        "[data-role=\"assistant\"]",
      ]),
      new_chat_selectors: sv(&[
        "button[aria-label*=\"New chat\" i]",
        "button[aria-label*=\"新对话\"]",
      ]),
      new_chat_url: None,
      thread_url_patterns: sv(&["/c/", "/chat/", "/app/", "/s/", "cid="]),
      transient_status_words: vec![],
      chat_api_patterns: sv(&["/api/", "/chat", "/conversation", "/completion", "/stream"]),
      prefer_enter_submit: false,
      async_agent: false,
    },
  ]
}

pub fn merge_site_adapters(overrides: &[SiteAdapterConfig]) -> Vec<SiteAdapterConfig> {
  let mut result = builtin_site_adapters();
  for ov in overrides {
    if let Some(idx) = result.iter().position(|a| a.id == ov.id) {
      result[idx] = ov.clone();
    } else if let Some(g_idx) = result.iter().position(|a| a.id == "generic") {
      result.insert(g_idx, ov.clone());
    } else {
      result.push(ov.clone());
    }
  }
  result
}

pub fn resolve_adapter_for_host(overrides: &[SiteAdapterConfig], host: &str) -> SiteAdapterConfig {
  let h = host.trim().to_lowercase();
  let adapters = merge_site_adapters(overrides);
  for a in &adapters {
    if a.id == "generic" {
      continue;
    }
    for pat in &a.host_patterns {
      let p = pat.trim().to_lowercase();
      if p == "*" {
        return a.clone();
      }
      if let Some(suf) = p.strip_prefix("*.") {
        if h == suf || h.ends_with(&format!(".{suf}")) {
          return a.clone();
        }
      } else if h == p {
        return a.clone();
      }
    }
  }
  adapters
    .into_iter()
    .find(|a| a.id == "generic")
    .unwrap_or_else(|| builtin_site_adapters().remove(1))
}

pub fn create_default_store() -> MuseStoreFile {
  let ts = now_ms();
  MuseStoreFile {
    version: 4,
    accounts: vec![],
    last_active_account_id: None,
    group_chats: vec![],
    external_agents: vec![],
    skills: default_skills(ts),
    plugins: default_builtin_plugins(ts),
    quick_prompts: default_quick_prompts(),
    site_adapter_overrides: vec![],
    proxy_pools: vec![],
    settings: AppSettings::default(),
  }
}

pub fn load_store(path: &Path) -> MuseStoreFile {
  let Ok(raw) = fs::read_to_string(path) else {
    return create_default_store();
  };
  let Ok(mut parsed) = serde_json::from_str::<MuseStoreFile>(&raw) else {
    return create_default_store();
  };
  parsed.plugins = ensure_builtin_plugins(parsed.plugins);
  if parsed.skills.is_empty() {
    parsed.skills = default_skills(now_ms());
  }
  if parsed.quick_prompts.is_empty() {
    parsed.quick_prompts = default_quick_prompts();
  }
  if let Some(pl) = parsed
    .plugins
    .iter_mut()
    .find(|p| p.id == "builtin-auto-approve")
  {
    pl.enabled = parsed.settings.auto_approve;
  }
  parsed.version = parsed.version.max(4);
  // Migration: unknown fields from newer/other builds (e.g. subscription
  // nodes or chained-proxy settings) are ignored by serde. Pools left with
  // no manual proxies after that cannot route traffic, so drop them and
  // clear any account bindings that would otherwise dangle.
  parsed
    .proxy_pools
    .retain(|pool| pool.proxies.iter().any(|proxy| !proxy.trim().is_empty()));
  let pools_by_id: HashMap<&str, &ProxyPool> = parsed
    .proxy_pools
    .iter()
    .map(|pool| (pool.id.as_str(), pool))
    .collect();
  for account in &mut parsed.accounts {
    let bound_pool = account
      .proxy_pool_id
      .as_deref()
      .and_then(|pool_id| pools_by_id.get(pool_id).copied());
    match bound_pool {
      Some(pool) => {
        account.proxy_url = None;
        let node_valid = account
          .proxy_pool_node_id
          .as_deref()
          .is_some_and(|node_id| {
            node_id
              .strip_prefix("manual:")
              .is_some_and(|raw| pool.proxies.iter().any(|proxy| proxy == raw))
          });
        if !node_valid {
          account.proxy_pool_node_id = None;
        }
      }
      None => {
        account.proxy_pool_id = None;
        account.proxy_pool_node_id = None;
      }
    }
  }
  parsed
}

pub fn save_store_atomic(store: &MuseStoreFile, path: &Path) {
  if let Some(dir) = path.parent() {
    let _ = fs::create_dir_all(dir);
  }
  let Ok(json) = serde_json::to_string_pretty(store) else {
    return;
  };
  let tmp = path.with_extension(format!("tmp.{}", uuid::Uuid::new_v4()));
  if fs::write(&tmp, json).is_ok() {
    if fs::rename(&tmp, path).is_err() {
      let _ = fs::copy(&tmp, path);
      let _ = fs::remove_file(&tmp);
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  fn account_json(id: &str, proxy_pool_id: &str, proxy_pool_node_id: &str) -> String {
    format!(
      r#"{{
        "id": "{id}",
        "alias": "Main",
        "email": null,
        "displayName": null,
        "proxyUrl": "http://127.0.0.1:7890",
        "proxyViaRelay": true,
        "proxyPoolId": {proxy_pool_id},
        "proxyPoolNodeId": {proxy_pool_node_id},
        "timezone": null,
        "avatarUrl": null,
        "quotaText": null,
        "quotaPercent": null,
        "quotaDetail": null,
        "cookieExpiresAtMs": null,
        "lastSyncedAtMs": null
      }}"#
    )
  }

  #[test]
  fn migrates_old_store_ignoring_unknown_proxy_fields_and_clearing_dangling_bindings() {
    let path = std::env::temp_dir().join(format!(
      "muse-switcher-store-test-{}.json",
      uuid::Uuid::new_v4()
    ));
    // Simulates a store written by a build with subscription pools and
    // chained-proxy settings: those fields must be ignored, the
    // subscription-only pool dropped, and dangling bindings cleared,
    // while the manual pool and its valid pinned node survive.
    let raw = format!(
      r#"{{
      "version": 3,
      "accounts": [{}, {}, {}],
      "lastActiveAccountId": "acc-1",
      "proxyPools": [
        {{
          "id": "manual-pool",
          "name": "Manual",
          "proxies": ["http://127.0.0.1:17891"],
          "timezone": "Asia/Tokyo",
          "subscriptionUrl": "https://example.com/sub",
          "subscriptionNodes": [{{"id": "n1", "name": "N1", "protocol": "ss",
            "server": "example.com", "port": 443, "outbound": {{}}, "enabled": true}}],
          "bypassTun": true,
          "dynamicRotating": false,
          "updatedAtMs": 1
        }},
        {{
          "id": "subscription-only-pool",
          "name": "Subscription only",
          "proxies": [],
          "subscriptionNodes": [{{"id": "n2", "name": "N2", "protocol": "ss",
            "server": "example.com", "port": 443, "outbound": {{}}, "enabled": true}}],
          "updatedAtMs": 1
        }}
      ],
      "settings": {{
        "relayProxy": {{
          "enabled": true,
          "poolId": "manual-pool",
          "nodeId": "n1",
          "manualUrl": null,
          "bypassTun": true,
          "enableIpv6": false
        }}
      }}
    }}"#,
      account_json(
        "acc-1",
        r#""manual-pool""#,
        r#""manual:http://127.0.0.1:17891""#
      ),
      account_json("acc-2", r#""subscription-only-pool""#, r#""n2""#),
      account_json("acc-3", r#""missing-pool""#, r#""node-1""#),
    );
    fs::write(&path, raw).unwrap();
    let store = load_store(&path);
    let _ = fs::remove_file(&path);
    assert_eq!(store.version, 4);
    assert_eq!(store.proxy_pools.len(), 1);
    assert_eq!(store.proxy_pools[0].id, "manual-pool");
    // Valid binding kept, pinned manual node kept, single proxy cleared.
    assert_eq!(
      store.accounts[0].proxy_pool_id.as_deref(),
      Some("manual-pool")
    );
    assert_eq!(
      store.accounts[0].proxy_pool_node_id.as_deref(),
      Some("manual:http://127.0.0.1:17891")
    );
    assert_eq!(store.accounts[0].proxy_url, None);
    // Subscription-only and missing pools: bindings cleared.
    for account in &store.accounts[1..] {
      assert_eq!(account.proxy_pool_id, None);
      assert_eq!(account.proxy_pool_node_id, None);
    }
    assert!(!store.settings.include_proxy_in_sync);
  }

  #[test]
  fn old_backup_without_proxy_fields_still_deserializes() {
    let payload: BackupPayload = serde_json::from_str(
      r#"{
        "version": 1,
        "exportedAtMs": 1,
        "accounts": [],
        "groupChats": [],
        "externalAgents": [],
        "skills": [],
        "plugins": []
      }"#,
    )
    .unwrap();
    assert!(payload.proxy_pools.is_empty());
    assert!(!payload.include_proxy);
  }

  #[test]
  fn backup_with_unknown_proxy_fields_still_deserializes() {
    let payload: BackupPayload = serde_json::from_str(
      r#"{
        "version": 2,
        "exportedAtMs": 1,
        "accounts": [],
        "proxyPools": [{
          "id": "pool-1",
          "name": "Manual",
          "proxies": ["socks5://127.0.0.1:1080"],
          "subscriptionUrl": "https://example.com/sub",
          "subscriptionNodes": [{"id": "n1", "name": "N1", "protocol": "ss",
            "server": "example.com", "port": 443, "outbound": {}, "enabled": true}],
          "bypassTun": false,
          "updatedAtMs": 1
        }],
        "relayProxy": {"enabled": true, "poolId": "pool-1", "bypassTun": true},
        "includeProxy": true
      }"#,
    )
    .unwrap();
    assert_eq!(payload.proxy_pools.len(), 1);
    assert_eq!(payload.proxy_pools[0].proxies, ["socks5://127.0.0.1:1080"]);
    assert!(payload.include_proxy);
  }
}
