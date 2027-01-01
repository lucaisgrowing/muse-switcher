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

fn deserialize_null_default<'de, D, T>(deserializer: D) -> Result<T, D::Error>
where
  T: Default + Deserialize<'de>,
  D: serde::Deserializer<'de>,
{
  let opt = Option::deserialize(deserializer)?;
  Ok(opt.unwrap_or_default())
}

fn deserialize_thread_bindings<'de, D>(deserializer: D) -> Result<HashMap<String, String>, D::Error>
where
  D: serde::Deserializer<'de>,
{
  let val = Option::<serde_json::Value>::deserialize(deserializer)?;
  let mut map = HashMap::new();
  match val {
    Some(serde_json::Value::Object(obj)) => {
      for (k, v) in obj {
        if let Some(url) = v.as_str() {
          map.insert(k, url.to_string());
        } else if let Some(url) = v.get("threadUrl").and_then(|u| u.as_str()) {
          map.insert(k, url.to_string());
        }
      }
    }
    Some(serde_json::Value::Array(arr)) => {
      for item in arr {
        let Some(url) = item.get("threadUrl").and_then(|v| v.as_str()) else {
          continue;
        };
        if let Some(member) = item.get("member") {
          let kind = member.get("kind").and_then(|v| v.as_str()).unwrap_or("muse");
          if let Some(id) = member.get("id").and_then(|v| v.as_str()) {
            map.insert(format!("{kind}:{id}"), url.to_string());
          }
        }
      }
    }
    _ => {}
  }
  Ok(map)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupChatAttachment {
  #[serde(default)]
  pub id: String,
  #[serde(default)]
  pub name: String,
  #[serde(default)]
  pub mime_type: String,
  #[serde(default)]
  pub data_url: String,
  #[serde(default)]
  pub size_bytes: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupQuoteRef {
  #[serde(default)]
  pub message_id: String,
  #[serde(default)]
  pub sender_name: String,
  #[serde(default)]
  pub snippet: String,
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
  #[serde(default, deserialize_with = "deserialize_null_default")]
  pub hop_depth: i32,
  pub auto_routed_channel: Option<String>,
  #[serde(default, deserialize_with = "deserialize_null_default", skip_serializing_if = "Vec::is_empty")]
  pub attachments: Vec<GroupChatAttachment>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub quote: Option<GroupQuoteRef>,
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
  #[serde(default, deserialize_with = "deserialize_thread_bindings")]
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
  "https://museswitcher.org/mobile/".to_string()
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
pub struct RelayVaultPeerRule {
  #[serde(default)]
  pub id: String,
  #[serde(default)]
  pub reader_account_id: String,
  #[serde(default)]
  pub source_account_id: String,
  #[serde(default = "default_true")]
  pub include_soul: bool,
  #[serde(default = "default_true")]
  pub include_skills: bool,
  #[serde(default = "default_true")]
  pub include_agents: bool,
  #[serde(default = "default_true")]
  pub include_tasks: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RelayVaultAccountProfile {
  #[serde(default)]
  pub account_id: String,
  #[serde(default)]
  pub soul_md: String,
  #[serde(default)]
  pub last_backup_at_ms: Option<i64>,
}

fn default_vault_storage_mode() -> String {
  "local_folder".to_string()
}
fn default_vault_subdir() -> String {
  "Muse-Relay-Vault".to_string()
}
fn default_daily_backup_hour() -> i32 {
  23
}
fn default_relay_threshold_pct() -> i32 {
  5
}
fn default_emergency_scan_mins() -> i32 {
  60
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RelayVaultConfig {
  #[serde(default)]
  pub enabled: bool,
  #[serde(default = "default_vault_storage_mode")]
  pub storage_mode: String,
  #[serde(default)]
  pub local_folder_path: String,
  #[serde(default = "default_vault_subdir")]
  pub webdav_subdir: String,
  #[serde(default = "default_vault_subdir")]
  pub google_drive_folder_name: String,
  #[serde(default)]
  pub google_drive_access_token: String,
  #[serde(default)]
  pub google_drive_folder_id: String,
  #[serde(default = "default_true")]
  pub daily_backup_enabled: bool,
  #[serde(default = "default_daily_backup_hour")]
  pub daily_backup_hour: i32,
  #[serde(default)]
  pub last_daily_backup_date: String,
  #[serde(default)]
  pub auto_relay_enabled: bool,
  #[serde(default)]
  pub relay_chain_account_ids: Vec<String>,
  #[serde(default = "default_relay_threshold_pct")]
  pub relay_threshold_remaining_pct: i32,
  #[serde(default = "default_emergency_scan_mins")]
  pub emergency_scan_interval_mins: i32,
  #[serde(default)]
  pub peer_rules: Vec<RelayVaultPeerRule>,
  #[serde(default)]
  pub account_profiles: Vec<RelayVaultAccountProfile>,
}

impl Default for RelayVaultConfig {
  fn default() -> Self {
    Self {
      enabled: false,
      storage_mode: default_vault_storage_mode(),
      local_folder_path: String::new(),
      webdav_subdir: default_vault_subdir(),
      google_drive_folder_name: default_vault_subdir(),
      google_drive_access_token: String::new(),
      google_drive_folder_id: String::new(),
      daily_backup_enabled: true,
      daily_backup_hour: default_daily_backup_hour(),
      last_daily_backup_date: String::new(),
      auto_relay_enabled: false,
      relay_chain_account_ids: Vec::new(),
      relay_threshold_remaining_pct: default_relay_threshold_pct(),
      emergency_scan_interval_mins: default_emergency_scan_mins(),
      peer_rules: Vec::new(),
      account_profiles: Vec::new(),
    }
  }
}

impl RelayVaultConfig {
  pub fn normalize(&mut self) {
    if !matches!(self.storage_mode.as_str(), "local_folder" | "webdav" | "google_drive") {
      self.storage_mode = "local_folder".into();
    }
    self.local_folder_path = self.local_folder_path.trim().to_string();
    self.webdav_subdir = self.webdav_subdir.trim().to_string();
    if self.webdav_subdir.is_empty() {
      self.webdav_subdir = default_vault_subdir();
    }
    self.google_drive_folder_name = self.google_drive_folder_name.trim().to_string();
    if self.google_drive_folder_name.is_empty() {
      self.google_drive_folder_name = default_vault_subdir();
    }
    self.google_drive_access_token = self.google_drive_access_token.trim().to_string();
    self.google_drive_folder_id = self.google_drive_folder_id.trim().to_string();
    self.daily_backup_hour = self.daily_backup_hour.clamp(0, 23);
    self.relay_threshold_remaining_pct = self.relay_threshold_remaining_pct.clamp(0, 50);
    self.emergency_scan_interval_mins = self.emergency_scan_interval_mins.clamp(5, 240);
    for rule in &mut self.peer_rules {
      if rule.id.trim().is_empty() {
        rule.id = uuid::Uuid::new_v4().to_string();
      }
    }
  }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RelayVaultEmergencyTask {
  pub id: String,
  pub file_name: String,
  pub source_account_id: String,
  pub source_account_alias: String,
  pub target_account_id: Option<String>,
  pub title: String,
  pub created_at_ms: i64,
  pub status: String,
  pub preview: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RelayVaultStatus {
  pub last_backup_at_ms: Option<i64>,
  pub last_scan_at_ms: Option<i64>,
  pub last_relay_at_ms: Option<i64>,
  pub last_message: Option<String>,
  #[serde(default)]
  pub pending_emergency_count: usize,
  #[serde(default)]
  pub pending_tasks: Vec<RelayVaultEmergencyTask>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalBridgeConfig {
  #[serde(default)]
  pub enabled: bool,
  #[serde(default)]
  pub allowed_dirs: Vec<String>,
  #[serde(default)]
  pub auto_approve_reads: bool,
  #[serde(default)]
  pub allow_shell: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowBounds {
  pub x: i32,
  pub y: i32,
  pub width: u32,
  pub height: u32,
  #[serde(default)]
  pub maximized: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
  #[serde(default = "default_system")]
  pub theme: String,
  #[serde(default = "default_gpu_mode")]
  pub windows_gpu_mode: String,
  #[serde(default = "default_true")]
  pub minimize_to_tray: bool,
  #[serde(default = "default_shortcut")]
  pub global_shortcut: String,
  #[serde(default = "default_quick_send_hotkey")]
  pub quick_send_hotkey: String,
  #[serde(default)]
  pub auto_approve: bool,
  #[serde(default)]
  pub isolate_same_proxy_keep_alive: bool,
  #[serde(default = "default_warm_limit")]
  pub same_proxy_warm_limit: i32,
  #[serde(default = "default_proxy_conflict_alert_mode")]
  pub proxy_conflict_alert_mode: String,
  #[serde(default = "default_true")]
  pub pause_background_connections: bool,
  #[serde(default = "default_true")]
  pub desktop_notifications: bool,
  #[serde(default = "default_sync_mins")]
  pub silent_sync_interval_mins: i32,
  #[serde(default)]
  pub skills_watch_dir: String,
  #[serde(default)]
  pub download_dir: String,
  #[serde(default)]
  pub webdav: WebDavConfig,
  #[serde(default = "default_true")]
  pub auto_check_updates: bool,
  #[serde(default)]
  pub auto_warmup_on_start: bool,
  #[serde(default)]
  pub relay: RelayConfig,
  #[serde(default)]
  pub relay_vault: RelayVaultConfig,
  #[serde(default)]
  pub local_bridge: LocalBridgeConfig,
  #[serde(default)]
  pub window_bounds: Option<WindowBounds>,
  /// Resolved UI language reported by the renderer ("zh-CN", "zh-TW", "en-US", "ko-KR", "ru-RU",
  /// "vi-VN", "id-ID"), used for the tray menu, toast notifications and native dialogs. Empty = zh-CN.
  #[serde(default)]
  pub native_language: String,
}

fn default_system() -> String {
  "system".to_string()
}
fn default_gpu_mode() -> String {
  "auto".to_string()
}
fn default_shortcut() -> String {
  "CommandOrControl+Shift+M".to_string()
}
fn default_quick_send_hotkey() -> String {
  "Alt+Shift+M".to_string()
}
fn default_warm_limit() -> i32 {
  2
}
fn default_proxy_conflict_alert_mode() -> String {
  "soft".to_string()
}
fn default_sync_mins() -> i32 {
  15
}

impl Default for AppSettings {
  fn default() -> Self {
    Self {
      theme: default_system(),
      windows_gpu_mode: default_gpu_mode(),
      minimize_to_tray: true,
      global_shortcut: default_shortcut(),
      quick_send_hotkey: default_quick_send_hotkey(),
      auto_approve: false,
      isolate_same_proxy_keep_alive: false,
      same_proxy_warm_limit: 2,
      proxy_conflict_alert_mode: default_proxy_conflict_alert_mode(),
      pause_background_connections: true,
      desktop_notifications: true,
      silent_sync_interval_mins: 15,
      skills_watch_dir: String::new(),
      download_dir: String::new(),
      webdav: WebDavConfig::default(),
      auto_check_updates: true,
      auto_warmup_on_start: false,
      relay: RelayConfig::default(),
      relay_vault: RelayVaultConfig::default(),
      local_bridge: LocalBridgeConfig::default(),
      window_bounds: None,
      native_language: String::new(),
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
  #[serde(default)]
  pub asset_sha256: Option<String>,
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
      asset_sha256: None,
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
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub auto_approve_count: Option<u32>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub video_limit_hit: Option<bool>,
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

fn default_custom_preset() -> String {
  "custom".to_string()
}

fn default_bearer_auth() -> String {
  "bearer".to_string()
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MuseCodeProviderRecord {
  pub id: String,
  #[serde(default)]
  pub name: String,
  #[serde(default = "default_custom_preset")]
  pub preset: String,
  #[serde(default)]
  pub base_url: String,
  #[serde(default)]
  pub api_key: String,
  #[serde(default)]
  pub model: String,
  #[serde(default = "default_bearer_auth")]
  pub auth_mode: String,
  #[serde(default)]
  pub last_latency_ms: Option<i64>,
  #[serde(default)]
  pub available_models: Vec<String>,
  #[serde(default = "now_ms")]
  pub updated_at_ms: i64,
}

fn default_true_bool() -> bool {
  true
}

fn default_muse_code_proxy_port() -> u16 {
  18421
}

fn default_mcp_gateway_port() -> u16 {
  18422
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MuseCodeProxyStatus {
  pub enabled: bool,
  pub running: bool,
  pub port: u16,
  pub base_url: String,
  pub active_provider_id: Option<String>,
  pub active_provider_name: Option<String>,
  pub active_model: Option<String>,
  pub requests_handled: u64,
  pub last_error: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MuseCodeStatus {
  pub cli_installed: bool,
  pub cli_path: Option<String>,
  pub settings_path: String,
  pub settings_exists: bool,
  pub has_backup: bool,
  pub backup_path: String,
  pub active_provider_id: Option<String>,
  pub current_base_url: Option<String>,
  pub current_auth: Option<String>,
  pub current_model: Option<String>,
  #[serde(default)]
  pub using_proxy: bool,
  #[serde(default)]
  pub proxy: Option<MuseCodeProxyStatus>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MuseAccountDayUsage {
  pub account_id: String,
  #[serde(default)]
  pub alias: String,
  #[serde(default)]
  pub turns: u64,
  #[serde(default)]
  pub estimated_input_tokens: u64,
  #[serde(default)]
  pub estimated_output_tokens: u64,
  #[serde(default)]
  pub quota_delta_percent: i64,
  #[serde(default)]
  pub last_seen_used_percent: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ByokModelDayUsage {
  pub source: String,
  pub provider_id: String,
  #[serde(default)]
  pub provider_name: String,
  #[serde(default)]
  pub model: String,
  #[serde(default)]
  pub requests: u64,
  #[serde(default)]
  pub input_tokens: u64,
  #[serde(default)]
  pub output_tokens: u64,
  #[serde(default)]
  pub total_tokens: u64,
  #[serde(default)]
  pub exact_requests: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageDayBucket {
  pub date: String,
  #[serde(default)]
  pub muse_accounts: HashMap<String, MuseAccountDayUsage>,
  #[serde(default)]
  pub byok_models: HashMap<String, ByokModelDayUsage>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageHourBucket {
  pub hour_start_ms: i64,
  #[serde(default)]
  pub muse_accounts: HashMap<String, MuseAccountDayUsage>,
  #[serde(default)]
  pub byok_models: HashMap<String, ByokModelDayUsage>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageLedger {
  #[serde(default = "default_backup_version")]
  pub version: i32,
  #[serde(default = "now_ms")]
  pub updated_at_ms: i64,
  #[serde(default)]
  pub days: Vec<UsageDayBucket>,
  #[serde(default)]
  pub hours: Vec<UsageHourBucket>,
}

impl Default for UsageLedger {
  fn default() -> Self {
    Self {
      version: 1,
      updated_at_ms: now_ms(),
      days: Vec::new(),
      hours: Vec::new(),
    }
  }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MuseCodeTestResult {
  pub ok: bool,
  pub latency_ms: i64,
  pub status_code: Option<i32>,
  pub models: Vec<String>,
  pub message: String,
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
  pub muse_code_providers: Vec<MuseCodeProviderRecord>,
  #[serde(default)]
  pub active_muse_code_provider_id: Option<String>,
  #[serde(default = "default_true_bool")]
  pub muse_code_proxy_enabled: bool,
  #[serde(default = "default_muse_code_proxy_port")]
  pub muse_code_proxy_port: u16,
  #[serde(default)]
  pub mcp_gateway_enabled: bool,
  #[serde(default = "default_mcp_gateway_port")]
  pub mcp_gateway_port: u16,
  #[serde(default)]
  pub mcp_gateway_token: String,
  #[serde(default)]
  pub skills: Vec<SkillRecord>,
  #[serde(default)]
  pub plugins: Vec<PluginRecord>,
  #[serde(default = "default_quick_prompts")]
  pub quick_prompts: Vec<QuickPromptRecord>,
  #[serde(default)]
  pub site_adapter_overrides: Vec<SiteAdapterConfig>,
  #[serde(default)]
  pub settings: AppSettings,
}

fn default_store_ver() -> i32 {
  3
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
  pub muse_code_providers: Vec<MuseCodeProviderRecord>,
  pub muse_code_status: Option<MuseCodeStatus>,
  pub usage_ledger: Option<UsageLedger>,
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
  pub relay_vault_status: Option<RelayVaultStatus>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyTestResult {
  pub ok: bool,
  pub status_code: Option<i32>,
  pub latency_ms: i64,
  pub message: String,
  /// Exit IP seen through the tested proxy chain. None when no proxy was
  /// configured (the lookup does not run then) or when it failed; the
  /// failure lands in `exit_ip_error` and is never masked by a direct
  /// lookup, which would report the machine's real IP instead.
  #[serde(default)]
  pub exit_ip: Option<String>,
  /// Two-letter country code for the exit IP, when the endpoint gives one.
  #[serde(default)]
  pub exit_country: Option<String>,
  /// Why the exit IP lookup failed, with proxy credentials redacted.
  /// `ok` keeps describing muse.ai connectivity only.
  #[serde(default)]
  pub exit_ip_error: Option<String>,
}

fn default_backup_version() -> i32 {
  1
}
fn default_backup_kdf() -> String {
  "pbkdf2-sha256".to_string()
}
fn default_backup_iterations() -> u32 {
  120_000
}
fn default_backup_cipher() -> String {
  "AES-256-GCM".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupPayload {
  #[serde(default = "default_backup_version")]
  pub version: i32,
  #[serde(default = "now_ms")]
  pub exported_at_ms: i64,
  #[serde(default)]
  pub accounts: Vec<MuseAccountRecord>,
  #[serde(default)]
  pub account_cookies: HashMap<String, Vec<CookieSpec>>,
  #[serde(default)]
  pub group_chats: Vec<GroupChatRecord>,
  #[serde(default)]
  pub external_agents: Vec<ExternalAgentRecord>,
  #[serde(default)]
  pub muse_code_providers: Vec<MuseCodeProviderRecord>,
  #[serde(default)]
  pub quick_prompts: Vec<QuickPromptRecord>,
  #[serde(default)]
  pub skills: Vec<SkillRecord>,
  #[serde(default)]
  pub plugins: Vec<PluginRecord>,
  #[serde(default)]
  pub site_adapter_overrides: Vec<SiteAdapterConfig>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupSummary {
  #[serde(default)]
  pub account_count: usize,
  #[serde(default)]
  pub cookie_account_count: usize,
  #[serde(default)]
  pub group_count: usize,
  #[serde(default)]
  pub skill_count: usize,
  #[serde(default)]
  pub plugin_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupEnvelope {
  pub format: String,
  #[serde(default = "default_backup_version")]
  pub version: i32,
  #[serde(default = "default_backup_kdf")]
  pub kdf: String,
  #[serde(default = "default_backup_iterations")]
  pub iterations: u32,
  #[serde(default = "default_backup_cipher")]
  pub cipher: String,
  pub salt: String,
  pub iv: String,
  pub tag: String,
  pub ciphertext: String,
  #[serde(default = "now_ms", alias = "createdAtMs")]
  pub exported_at_ms: i64,
  #[serde(default)]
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
      description: "监听 Muse 工具/网页操作授权弹窗，自动点击「单次允许」；遇到删除、支付、登出等高危操作自动跳过。".into(),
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
      description: "在 Muse 对话框中输入 / 触发全局 Skill 与插件快捷指令补全，一键展开技能模板，并支持顶栏快捷注入。".into(),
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
          template: "请将以下内容自然流畅地翻译（中文翻英文，其他语言翻简体中文），保留术语准确性：\n\n{{input}}".into(),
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
      composer_selectors: sv(&["textarea[placeholder*=\"消息\"]", "textarea[placeholder*=\"訊息\"]", "textarea[placeholder*=\"Message\" i]", "textarea"]),
      send_button_selectors: sv(&["button[aria-label*=\"发送\"]", "button[title*=\"发送\"]", "button[aria-label*=\"傳送\"]", "button[title*=\"傳送\"]", "button[aria-label*=\"送出\"]", "button[title*=\"送出\"]", "button[aria-label*=\"發送\"]", "button[title*=\"發送\"]", "button[aria-label*=\"보내기\"]", "button[title*=\"보내기\"]", "button[aria-label*=\"전송\"]", "button[title*=\"전송\"]", "button[aria-label*=\"Send\" i]", "button[title*=\"Send\" i]", "button[type=\"submit\"]"]),
      stop_button_selectors: sv(&["button[aria-label*=\"停止\"]", "button[aria-label*=\"Stop\" i]", "button[data-testid*=\"stop\" i]"]),
      message_list_selectors: sv(&["[data-testid=\"message-list\"]"]),
      assistant_message_selectors: sv(&["[data-message-author-role=\"assistant\"]", "[data-testid*=\"assistant\" i]"]),
      new_chat_selectors: sv(&["button[aria-label*=\"新对话\"]", "button[aria-label*=\"新對話\"]", "button[aria-label*=\"开始旁聊\"]", "button[aria-label*=\"開始旁聊\"]", "button[aria-label*=\"发起旁聊\"]", "button[aria-label*=\"發起旁聊\"]", "button[aria-label*=\"新建旁聊\"]", "button[aria-label*=\"建立旁聊\"]", "button[aria-label*=\"新增旁聊\"]", "button[aria-label*=\"開啟旁聊\"]", "button[aria-label*=\"New side chat\" i]", "button[aria-label*=\"New chat\" i]", "a[aria-label*=\"新對話\"]", "a[aria-label*=\"New chat\" i]", "button[aria-label*=\"新副聊天室\"]", "button[aria-label*=\"新增副聊天室\"]", "button[aria-label*=\"建立副聊天室\"]", "button[aria-label*=\"開始副聊天室\"]", "button[aria-label*=\"開啟副聊天室\"]", "button[title*=\"新副聊天室\"]", "button[title*=\"建立副聊天室\"]", "a[aria-label*=\"新副聊天室\"]", "a[aria-label*=\"建立副聊天室\"]"]),
      new_chat_url: Some("https://muse.ai/".into()),
      thread_url_patterns: sv(&["/c/", "/chat/", "/thread/", "/s/"]),
      transient_status_words: sv(&[
        "正在预热", "预热中", "空闲中", "已连接", "连接中", "正在连接", "仍在发送中", "发送中", "仍在傳送中", "傳送中", "送出中", "正在傳送", "正在送出", "正在發送", "仍在發送中",
        "努力工作中", "工作中", "努力思考中", "检索中", "正在检索", "正在回复", "回复中",
        "正在分析", "分析中", "正在查询", "查询中", "正在处理", "处理中", "正在生成", "生成中",
        "正在准备", "准备中", "搜索中", "正在搜索", "正在搜索网页", "正在联网搜索",
        "Researching channels", "Researching", "Searching", "加载中", "待命中",
      ]),
      chat_api_patterns: sv(&["/api/", "/events", "/chat", "/view"]),
      prefer_enter_submit: false,
      async_agent: true,
    },
    SiteAdapterConfig {
      id: "generic".into(),
      name: "通用适配兜底".into(),
      host_patterns: sv(&["*"]),
      composer_selectors: sv(&["textarea", "[contenteditable=\"true\"]", "[role=\"textbox\"]"]),
      send_button_selectors: sv(&["button[data-testid*=\"send\" i]", "button[aria-label*=\"Send\" i]", "button[aria-label*=\"发送\"]", "button[aria-label*=\"傳送\"]", "button[aria-label*=\"送出\"]", "button[aria-label*=\"發送\"]", "button[aria-label*=\"보내기\"]", "button[title*=\"보내기\"]", "button[aria-label*=\"전송\"]", "button[title*=\"전송\"]", "button[type=\"submit\"]"]),
      stop_button_selectors: sv(&["button[aria-label*=\"Stop\" i]", "button[aria-label*=\"停止\"]", "button[data-testid*=\"stop\" i]", "[aria-busy=\"true\"]"]),
      message_list_selectors: sv(&["[data-testid=\"message-list\"]", "[data-testid*=\"chat-messages\" i]"]),
      assistant_message_selectors: sv(&["[data-message-author-role=\"assistant\"]", "[data-role=\"assistant\"]"]),
      new_chat_selectors: sv(&["button[aria-label*=\"New chat\" i]", "button[aria-label*=\"新对话\"]", "button[aria-label*=\"新對話\"]", "button[aria-label*=\"New side chat\" i]", "button[aria-label*=\"新副聊天室\"]", "button[aria-label*=\"建立副聊天室\"]", "a[aria-label*=\"新副聊天室\"]"]),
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
    version: 3,
    accounts: vec![],
    last_active_account_id: None,
    group_chats: vec![],
    external_agents: vec![],
    muse_code_providers: vec![],
    active_muse_code_provider_id: None,
    muse_code_proxy_enabled: true,
    muse_code_proxy_port: 18421,
    mcp_gateway_enabled: false,
    mcp_gateway_port: 18422,
    mcp_gateway_token: String::new(),
    skills: default_skills(ts),
    plugins: default_builtin_plugins(ts),
    quick_prompts: default_quick_prompts(),
    site_adapter_overrides: vec![],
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
  if let Some(pl) = parsed.plugins.iter_mut().find(|p| p.id == "builtin-auto-approve") {
    pl.enabled = parsed.settings.auto_approve;
  }
  parsed.settings.relay_vault.normalize();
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
