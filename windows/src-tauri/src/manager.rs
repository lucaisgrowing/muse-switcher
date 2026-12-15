use crate::crypto_backup::{
  decrypt_backup_envelope, encrypt_backup_payload, extract_email_hint_from_cookies,
  format_cookies_export, is_muse_allowed_cookie_domain, normalize_account_proxy,
  parse_cookie_input, parse_legacy_chrome_export, pull_encrypted_webdav, push_encrypted_webdav,
  summarize_cookie_expiry, test_proxy_connection, test_webdav_connection,
};
use crate::group_engine::{
  build_group_member_prompt, build_review_stage_instruction, evaluate_account_quota,
  execute_local_cli_turn, execute_openai_api_turn, execute_plugin_webhook, parse_at_mentions,
  parse_skill_markdown, scan_local_skills_directory, serialize_skill_markdown, slugify_skill_name,
  summarize_latest_round, validate_custom_plugin_manifest, AccountQuotaEval, EligibleMember,
};
use crate::models::{
  ensure_builtin_plugins, generate_random_hex, generate_relay_e2ee_key, load_store,
  merge_site_adapters, now_ms, resolve_adapter_for_host, save_store_atomic, AccountBotState,
  AccountPageError, AccountProxyHealthResult, BackupPayload, CookieSpec, DownloadItemRecord,
  ExternalAgentRecord, GroupChatMessage, GroupChatRecord, GroupMemberRole, GroupSharedSkill,
  ManagerSnapshot, MemberKey, MuseAccountRecord, MuseStoreFile, PluginSlashCommand, ProxyPool,
  ProxyPoolNodeTestResult, QuickPromptRecord, QuotaDetail, RelayState, SiteAdapterConfig,
  SiteAdaptersSnapshot, SkillRecord, SyncImportSummary, UpdateState, WebDavConfig,
};
use crate::muse_scripts;
use crate::proxy_pool;
use crate::updater::{download_and_launch_windows_installer, fetch_latest_github_release};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet, VecDeque};
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, LogicalPosition, LogicalSize, Manager};
use tokio::sync::Mutex;
use url::Url;

const SIDEBAR_WIDTH: f64 = 284.0;
const TOP_BAR_HEIGHT: f64 = 44.0;
const ACCOUNT_SUBBAR_HEIGHT: f64 = 78.0;
const SPLIT_HEADER_HEIGHT: f64 = 32.0;
const SPLIT_DIVIDER_WIDTH: f64 = 6.0;
const MAX_WARM_VIEWS: usize = 8;
const AUTO_ROUTE_COOLDOWN_MS: i64 = 45_000;

struct WarmEntry {
  account_id: String,
  webview_label: String,
  ready: bool,
  is_foreground: bool,
  last_used_ms: i64,
}

struct InnerState {
  user_data_dir: PathBuf,
  store_path: PathBuf,
  skills_dir: PathBuf,
  store: MuseStoreFile,
  active_section: String,
  active_account_id: Option<String>,
  active_group_id: Option<String>,
  modal_open: bool,
  sidebar_collapsed: bool,
  mini_mode: bool,
  pre_mini_size: Option<(f64, f64)>,
  split_secondary_account_id: Option<String>,
  split_ratio: f64,
  active_zoom: HashMap<String, f64>,
  notice: Option<String>,
  update_state: UpdateState,
  warm_pool: HashMap<String, WarmEntry>,
  account_errors: HashMap<String, String>,
  account_bot_states: HashMap<String, String>,
  syncing_account_ids: HashSet<String>,
  typed_email_hints: HashMap<String, String>,
  busy_members: HashSet<String>,
  in_flight_group_counts: HashMap<String, usize>,
  active_member_turns: HashSet<String>,
  cooldown_until_ms: HashMap<String, i64>,
  last_assigned_ms: HashMap<String, i64>,
  sticky_channel_account: HashMap<String, MemberKey>,
  group_context_synced: HashMap<String, String>,
  downloads: Vec<DownloadItemRecord>,
  pending_dl_by_url: HashMap<String, VecDeque<(String, PathBuf)>>,
  relay_state: RelayState,
}

pub struct AppManager {
  inner: Mutex<InnerState>,
}

impl AppManager {
  pub fn new(app_version: &str) -> Self {
    let base = dirs::data_dir()
      .unwrap_or_else(|| PathBuf::from("."))
      .join("MuseSwitcher");
    let skills_dir = base.join("skills");
    let _ = fs::create_dir_all(&skills_dir);
    let store_path = base.join("muse-switcher-store.json");
    let store = load_store(&store_path);
    let active_account_id = store
      .last_active_account_id
      .clone()
      .filter(|id| store.accounts.iter().any(|a| &a.id == id))
      .or_else(|| store.accounts.first().map(|a| a.id.clone()));
    let active_group_id = store.group_chats.first().map(|g| g.id.clone());

    Self {
      inner: Mutex::new(InnerState {
        user_data_dir: base,
        store_path,
        skills_dir,
        store,
        active_section: "accounts".into(),
        active_account_id,
        active_group_id,
        modal_open: false,
        sidebar_collapsed: false,
        mini_mode: false,
        pre_mini_size: None,
        split_secondary_account_id: None,
        split_ratio: 0.5,
        active_zoom: HashMap::new(),
        notice: None,
        update_state: UpdateState::initial(app_version),
        warm_pool: HashMap::new(),
        account_errors: HashMap::new(),
        account_bot_states: HashMap::new(),
        syncing_account_ids: HashSet::new(),
        typed_email_hints: HashMap::new(),
        busy_members: HashSet::new(),
        in_flight_group_counts: HashMap::new(),
        active_member_turns: HashSet::new(),
        cooldown_until_ms: HashMap::new(),
        last_assigned_ms: HashMap::new(),
        sticky_channel_account: HashMap::new(),
        group_context_synced: HashMap::new(),
        downloads: Vec::new(),
        pending_dl_by_url: HashMap::new(),
        relay_state: RelayState::idle(17420),
      }),
    }
  }

  pub async fn minimize_to_tray_enabled(&self) -> bool {
    self.inner.lock().await.store.settings.minimize_to_tray
  }

  fn make_snapshot_locked(st: &InnerState) -> ManagerSnapshot {
    let adapters = merge_site_adapters(&st.store.site_adapter_overrides);
    let ov_json = if st.store.site_adapter_overrides.is_empty() {
      String::new()
    } else {
      serde_json::to_string_pretty(&st.store.site_adapter_overrides).unwrap_or_default()
    };
    ManagerSnapshot {
      platform: if cfg!(windows) { "win32" } else { "darwin" }.into(),
      app_version: st.update_state.current_version.clone(),
      active_section: st.active_section.clone(),
      accounts: st.store.accounts.clone(),
      active_account_id: st.active_account_id.clone(),
      warm_account_ids: st
        .warm_pool
        .iter()
        .filter(|(k, e)| e.ready || Some((*k).clone()) == st.active_account_id)
        .map(|(k, _)| k.clone())
        .collect(),
      account_errors: st
        .account_errors
        .iter()
        .map(|(k, v)| AccountPageError {
          account_id: k.clone(),
          message: v.clone(),
        })
        .collect(),
      account_bot_states: st
        .account_bot_states
        .iter()
        .map(|(k, v)| AccountBotState {
          account_id: k.clone(),
          status: v.clone(),
        })
        .collect(),
      syncing_account_ids: st.syncing_account_ids.iter().cloned().collect(),
      group_chats: st.store.group_chats.clone(),
      active_group_id: st.active_group_id.clone(),
      external_agents: st.store.external_agents.clone(),
      skills: st.store.skills.clone(),
      plugins: st.store.plugins.clone(),
      quick_prompts: st.store.quick_prompts.clone(),
      site_adapters: SiteAdaptersSnapshot {
        adapters,
        has_overrides: !st.store.site_adapter_overrides.is_empty(),
        override_json: ov_json,
      },
      settings: st.store.settings.clone(),
      global_shortcut_active: false,
      global_shortcut_error: None,
      notice: st.notice.clone(),
      user_data_dir: st.user_data_dir.to_string_lossy().to_string(),
      skills_dir: st.skills_dir.to_string_lossy().to_string(),
      update_state: st.update_state.clone(),
      downloads: st.downloads.clone(),
      relay_state: st.relay_state.clone(),
      proxy_pools: st.store.proxy_pools.clone(),
    }
  }

  fn emit_snapshot_value(app: &AppHandle, snap: &ManagerSnapshot) {
    if let Some(mgr_wv) = app.get_webview("manager") {
      if let Ok(json) = serde_json::to_string(snap) {
        let js = format!("window.__museOnSnapshot && window.__museOnSnapshot({json});");
        let _ = mgr_wv.eval(&js);
      }
    }
  }

  async fn emit_snapshot(&self, app: &AppHandle) -> ManagerSnapshot {
    let snap = {
      let st = self.inner.lock().await;
      Self::make_snapshot_locked(&st)
    };
    Self::emit_snapshot_value(app, &snap);
    snap
  }

  async fn persist_and_emit(&self, app: &AppHandle) -> ManagerSnapshot {
    let snap = {
      let st = self.inner.lock().await;
      save_store_atomic(&st.store, &st.store_path);
      Self::make_snapshot_locked(&st)
    };
    Self::emit_snapshot_value(app, &snap);
    snap
  }

  fn stage_bounds_for_window(
    app: &AppHandle,
    sidebar_collapsed: bool,
    mini_mode: bool,
  ) -> (f64, f64, f64, f64) {
    let (win_w, win_h) = app
      .get_window("main")
      .and_then(|w| {
        let sz = w.inner_size().ok()?;
        let sf = w.scale_factor().ok().unwrap_or(1.0).max(0.5);
        Some(((sz.width as f64) / sf, (sz.height as f64) / sf))
      })
      .unwrap_or((1360.0, 880.0));
    let left_w = if sidebar_collapsed || mini_mode {
      0.0
    } else {
      SIDEBAR_WIDTH
    };
    let top_inset = if mini_mode {
      TOP_BAR_HEIGHT
    } else {
      TOP_BAR_HEIGHT + ACCOUNT_SUBBAR_HEIGHT
    };
    let w = (win_w - left_w).max(200.0);
    let h = (win_h - top_inset).max(200.0);
    (left_w, top_inset, w, h)
  }

  fn apply_layout_locked(app: &AppHandle, st: &mut InnerState) {
    let (win_w, win_h) = app
      .get_window("main")
      .and_then(|w| {
        let sz = w.inner_size().ok()?;
        let sf = w.scale_factor().ok().unwrap_or(1.0).max(0.5);
        Some(((sz.width as f64) / sf, (sz.height as f64) / sf))
      })
      .unwrap_or((1360.0, 880.0));

    if let Some(mgr_wv) = app.get_webview("manager") {
      let _ = mgr_wv.set_bounds(tauri::Rect {
        position: LogicalPosition::new(0.0, 0.0).into(),
        size: LogicalSize::new(win_w, win_h).into(),
      });
    }

    let show_stage =
      st.active_section == "accounts" && !st.modal_open && st.active_account_id.is_some();
    let (left_w, top_inset, stage_w, stage_h) =
      Self::stage_bounds_for_window(app, st.sidebar_collapsed, st.mini_mode);
    let split_active = show_stage
      && !st.mini_mode
      && st.split_secondary_account_id.as_deref().is_some_and(|sid| {
        st.active_account_id.as_deref() != Some(sid)
          && st.store.accounts.iter().any(|a| a.id == sid)
      });

    let (pane_top, pane_h, left_pane_w, right_pane_x, right_pane_w) = if split_active {
      let pt = top_inset + SPLIT_HEADER_HEIGHT;
      let ph = (stage_h - SPLIT_HEADER_HEIGHT).max(160.0);
      let usable_w = (stage_w - SPLIT_DIVIDER_WIDTH).max(240.0);
      let lw = (usable_w * st.split_ratio.clamp(0.28, 0.72)).round();
      let rw = (usable_w - lw).max(120.0);
      (pt, ph, lw, left_w + lw + SPLIT_DIVIDER_WIDTH, rw)
    } else {
      (top_inset, stage_h, stage_w, left_w, stage_w)
    };

    for (acc_id, entry) in st.warm_pool.iter_mut() {
      let is_primary = show_stage && st.active_account_id.as_deref() == Some(acc_id.as_str());
      let is_secondary =
        split_active && st.split_secondary_account_id.as_deref() == Some(acc_id.as_str());
      let should_show = is_primary || is_secondary;
      let Some(wv) = app.get_webview(&entry.webview_label) else {
        continue;
      };
      if should_show {
        let became_fg = !entry.is_foreground;
        let (bx, bw) = if is_secondary {
          (right_pane_x, right_pane_w)
        } else {
          (left_w, left_pane_w)
        };
        let _ = wv.set_bounds(tauri::Rect {
          position: LogicalPosition::new(bx, pane_top).into(),
          size: LogicalSize::new(bw, pane_h).into(),
        });
        let _ = wv.show();
        entry.is_foreground = true;
        let _ = wv.eval("window.__museSetBgSuspended && window.__museSetBgSuspended(false);");
        if became_fg && entry.ready {
          let _ = wv.eval(muse_scripts::FOREGROUND_RESUME_REFLOW_JS);
        }
      } else {
        entry.is_foreground = false;
        let _ = wv.hide();
        let is_group_working = st.busy_members.contains(&format!("muse:{acc_id}"));
        if !is_group_working && st.store.settings.pause_background_connections {
          let _ = wv.eval("window.__museSetBgSuspended && window.__museSetBgSuspended(true);");
        }
      }
    }
  }

  pub async fn recompute_bounds(&self, app: &AppHandle) {
    let mut st = self.inner.lock().await;
    Self::apply_layout_locked(app, &mut st);
  }

  async fn eval_json(wv: &tauri::Webview, js: &str) -> Option<Value> {
    let (tx, rx) = tokio::sync::oneshot::channel::<String>();
    let cell = Arc::new(std::sync::Mutex::new(Some(tx)));
    let inner = Arc::clone(&cell);
    wv.eval_with_callback(js, move |raw| {
      if let Some(sender) = inner.lock().unwrap().take() {
        let _ = sender.send(raw);
      }
    })
    .ok()?;
    let raw = tokio::time::timeout(Duration::from_millis(5000), rx)
      .await
      .ok()?
      .ok()?;
    if let Ok(inner_str) = serde_json::from_str::<String>(&raw) {
      if let Ok(v) = serde_json::from_str::<Value>(&inner_str) {
        return Some(v);
      }
    }
    serde_json::from_str::<Value>(&raw).ok()
  }

  fn unique_downloads_dest(suggested: &str) -> PathBuf {
    let dl_dir = dirs::download_dir().unwrap_or_else(|| std::env::temp_dir());
    let _ = fs::create_dir_all(&dl_dir);
    let clean: String = suggested
      .trim()
      .chars()
      .map(|c| match c {
        '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
        _ => c,
      })
      .collect();
    let safe = if clean.is_empty() {
      format!("muse-file-{}", now_ms())
    } else {
      clean
    };
    let mut candidate = dl_dir.join(&safe);
    if !candidate.exists() {
      return candidate;
    }
    let stem = candidate
      .file_stem()
      .and_then(|s| s.to_str())
      .unwrap_or("muse-file")
      .to_string();
    let ext = candidate
      .extension()
      .and_then(|s| s.to_str())
      .map(|s| s.to_string());
    for n in 1..999 {
      let name = match &ext {
        Some(e) => format!("{stem} ({n}).{e}"),
        None => format!("{stem} ({n})"),
      };
      candidate = dl_dir.join(name);
      if !candidate.exists() {
        return candidate;
      }
    }
    candidate
  }

  fn normalized_proxy_key(acc: &MuseAccountRecord) -> String {
    if let Some(pool_id) = acc
      .proxy_pool_id
      .as_deref()
      .filter(|id| !id.trim().is_empty())
    {
      return format!("pool:{pool_id}");
    }
    acc.proxy_url.as_deref().unwrap_or("").trim().to_lowercase()
  }

  fn effective_warm_limit(st: &InnerState) -> usize {
    if st.store.settings.isolate_same_proxy_keep_alive {
      return 1;
    }
    st.store
      .settings
      .same_proxy_warm_limit
      .clamp(1, MAX_WARM_VIEWS as i32) as usize
  }

  fn reclaim_idle_background_views_locked(
    app: &AppHandle,
    st: &mut InnerState,
    force_all: bool,
  ) -> usize {
    if !force_all && !st.store.settings.pause_background_connections {
      return 0;
    }
    let now = now_ms();
    let threshold_ms: i64 = if force_all { 0 } else { 4 * 60 * 1000 };
    let to_evict: Vec<String> = st
      .warm_pool
      .iter()
      .filter(|(acc_id, entry)| {
        if st.active_account_id.as_deref() == Some(acc_id.as_str()) {
          return false;
        }
        if st.split_secondary_account_id.as_deref() == Some(acc_id.as_str()) {
          return false;
        }
        if entry.is_foreground {
          return false;
        }
        if st.busy_members.contains(&format!("muse:{acc_id}")) {
          return false;
        }
        if st.syncing_account_ids.contains(*acc_id) {
          return false;
        }
        if !force_all {
          if let Some(bot) = st.account_bot_states.get(*acc_id) {
            if bot == "working" || bot == "needs_auth" {
              return false;
            }
          }
        }
        force_all || (now - entry.last_used_ms >= threshold_ms)
      })
      .map(|(k, _)| k.clone())
      .collect();
    let count = to_evict.len();
    for id in to_evict {
      if let Some(rem) = st.warm_pool.remove(&id) {
        if let Some(wv) = app.get_webview(&rem.webview_label) {
          let _ = wv.close();
        }
      }
    }
    count
  }

  fn release_same_proxy_peers_locked(
    app: &AppHandle,
    st: &mut InnerState,
    target_id: &str,
    reserving: bool,
  ) {
    let Some(target) = st
      .store
      .accounts
      .iter()
      .find(|a| a.id == target_id)
      .cloned()
    else {
      return;
    };
    let limit = Self::effective_warm_limit(st);
    let tp = Self::normalized_proxy_key(&target);
    let extra = if reserving && !st.warm_pool.contains_key(target_id) {
      1
    } else {
      0
    };
    loop {
      let same_group: Vec<String> = st
        .warm_pool
        .keys()
        .filter(|id| {
          st.store
            .accounts
            .iter()
            .find(|a| &a.id == *id)
            .map(Self::normalized_proxy_key)
            .unwrap_or_default()
            == tp
        })
        .cloned()
        .collect();
      if same_group.len() + extra <= limit {
        break;
      }
      let victim = same_group
        .into_iter()
        .filter(|id| {
          id != target_id
            && st.active_account_id.as_deref() != Some(id.as_str())
            && !st.busy_members.contains(&format!("muse:{id}"))
        })
        .min_by_key(|id| st.warm_pool.get(id).map(|e| e.last_used_ms).unwrap_or(0));
      let Some(vid) = victim else { break };
      if let Some(removed) = st.warm_pool.remove(&vid) {
        if let Some(wv) = app.get_webview(&removed.webview_label) {
          let _ = wv.close();
        }
      }
    }
  }

  fn resolve_account_pool_route_candidates(
    store: &MuseStoreFile,
    account: &MuseAccountRecord,
  ) -> Result<Option<(String, Vec<(String, String, Url)>, usize, bool, bool)>, String> {
    let Some(pool_id) = account.proxy_pool_id.as_deref() else {
      return Ok(None);
    };
    let Some(pool) = store.proxy_pools.iter().find(|pool| pool.id == pool_id) else {
      return Ok(None);
    };
    let mut candidates: Vec<(String, String, Url)> = Vec::new();
    for raw in &pool.proxies {
      let resolved = proxy_pool::resolve_proxy_url_template_with_session(
        raw,
        "muse",
        &account.id,
        Some(&account.alias),
        account.proxy_session_nonce.as_deref(),
        false,
      );
      if let Some(url) = proxy_pool::parse_account_proxy(&resolved)? {
        candidates.push((format!("manual:{raw}"), raw.clone(), url));
      }
    }
    if candidates.is_empty() {
      return Ok(None);
    }
    let preferred = account
      .proxy_pool_node_id
      .as_deref()
      .map(str::trim)
      .filter(|id| !id.is_empty());
    let (active_idx, pinned) = match preferred.and_then(|id| {
      candidates
        .iter()
        .position(|(candidate_id, _, _)| candidate_id == id)
    }) {
      Some(idx) => (idx, true),
      None => (
        crate::proxy_bridge::hash_pool_node_index(&account.id, candidates.len()),
        false,
      ),
    };
    Ok(Some((
      pool.name.clone(),
      candidates,
      active_idx,
      pinned,
      pool.dynamic_rotating,
    )))
  }

  fn resolve_account_effective_proxy(
    store: &MuseStoreFile,
    account: &MuseAccountRecord,
  ) -> Result<Option<Url>, String> {
    if let Some(pool_id) = account.proxy_pool_id.as_deref() {
      let Some((pool_name, candidates, active_idx, pinned, dynamic_rotating)) =
        Self::resolve_account_pool_route_candidates(store, account)?
      else {
        return Err(format!(
          "绑定的代理池「{}」暂无可用节点，已阻止账号直连",
          store
            .proxy_pools
            .iter()
            .find(|pool| pool.id == pool_id)
            .map(|pool| pool.name.as_str())
            .unwrap_or(pool_id)
        ));
      };
      let _ = pool_name;
      let urls = candidates.into_iter().map(|(_, _, url)| url).collect();
      let preferred_idx = if pinned { Some(active_idx) } else { None };
      return crate::proxy_bridge::resolve_pool_http_proxy(
        &account.id,
        pool_id,
        urls,
        preferred_idx,
        dynamic_rotating,
      )
      .map(Some);
    }

    let resolved_single = proxy_pool::resolve_proxy_url_template_with_session(
      account.proxy_url.as_deref().unwrap_or_default(),
      "muse",
      &account.id,
      Some(&account.alias),
      account.proxy_session_nonce.as_deref(),
      false,
    );
    proxy_pool::parse_account_proxy(&resolved_single)
  }

  fn effective_account_timezone(
    store: &MuseStoreFile,
    account: &MuseAccountRecord,
  ) -> Option<String> {
    account
      .timezone
      .clone()
      .filter(|tz| !tz.trim().is_empty())
      .or_else(|| {
        account.proxy_pool_id.as_deref().and_then(|pool_id| {
          store
            .proxy_pools
            .iter()
            .find(|pool| pool.id == pool_id)
            .and_then(|pool| pool.timezone.clone())
        })
      })
  }

  fn sync_bound_pool_routes(store: &MuseStoreFile, pool_id: &str) {
    let Some(pool) = store.proxy_pools.iter().find(|pool| pool.id == pool_id) else {
      return;
    };
    if pool
      .proxies
      .iter()
      .any(|proxy| proxy_pool::proxy_url_has_account_template(proxy))
    {
      return;
    }
    let parsed: Vec<Url> = pool
      .proxies
      .iter()
      .filter_map(|proxy| proxy_pool::parse_account_proxy(proxy).ok().flatten())
      .collect();
    // Sync even when empty so a pool that lost all usable nodes fails
    // closed (502) instead of keeping stale routes or falling back direct.
    crate::proxy_bridge::sync_pool_routes(&pool.id, &parsed, pool.dynamic_rotating);
  }

  /// Push the current store's manual pool routes into the local pool
  /// listeners. Infallible: unusable pools sync as empty and fail closed.
  async fn refresh_proxy_pool_routes(&self) {
    let store_snapshot = {
      let st = self.inner.lock().await;
      st.store.clone()
    };
    for pool in &store_snapshot.proxy_pools {
      Self::sync_bound_pool_routes(&store_snapshot, &pool.id);
    }
    for account in &store_snapshot.accounts {
      if account.proxy_pool_id.is_some() {
        match Self::resolve_account_pool_route_candidates(&store_snapshot, account) {
          Ok(Some((_, candidates, active_idx, pinned, dynamic_rotating))) => {
            let pool_id = account.proxy_pool_id.as_deref().unwrap_or_default();
            crate::proxy_bridge::update_account_pool_route_if_present(
              &account.id,
              pool_id,
              candidates.into_iter().map(|(_, _, url)| url).collect(),
              if pinned { Some(active_idx) } else { None },
              dynamic_rotating,
            );
          }
          _ => {
            crate::proxy_bridge::update_account_pool_route_if_present(
              &account.id,
              account.proxy_pool_id.as_deref().unwrap_or_default(),
              Vec::new(),
              None,
              false,
            );
          }
        }
      } else {
        crate::proxy_bridge::update_account_pool_route_if_present(
          &account.id,
          "",
          Vec::new(),
          None,
          false,
        );
      }
    }
  }

  async fn recreate_account_views(self: &Arc<Self>, app: &AppHandle, account_ids: &[String]) {
    if account_ids.is_empty() {
      return;
    }
    let reopen: Vec<(String, bool)> = {
      let mut st = self.inner.lock().await;
      let mut reopen = Vec::new();
      for account_id in account_ids {
        let was_warm = st.warm_pool.contains_key(account_id);
        let is_foreground = st.active_account_id.as_deref() == Some(account_id.as_str())
          || st.split_secondary_account_id.as_deref() == Some(account_id.as_str());
        if let Some(removed) = st.warm_pool.remove(account_id) {
          if let Some(webview) = app.get_webview(&removed.webview_label) {
            let _ = webview.close();
          }
        }
        if was_warm || is_foreground {
          reopen.push((account_id.clone(), is_foreground));
        }
      }
      Self::apply_layout_locked(app, &mut st);
      reopen
    };
    for (account_id, foreground) in reopen {
      let _ = self.ensure_account_view(app, &account_id, foreground).await;
    }
  }

  async fn ensure_account_view(
    self: &Arc<Self>,
    app: &AppHandle,
    account_id: &str,
    foreground: bool,
  ) -> Result<String, String> {
    let (
      existing_label,
      acc,
      effective_proxy,
      effective_timezone,
      profile_dir,
      sidebar_collapsed,
      mini_mode,
    ) = {
      let mut st = self.inner.lock().await;
      let acc = st
        .store
        .accounts
        .iter()
        .find(|a| a.id == account_id)
        .cloned()
        .ok_or_else(|| "账号不存在".to_string())?;
      if let Some(entry) = st.warm_pool.get_mut(account_id) {
        entry.last_used_ms = now_ms();
        let lbl = entry.webview_label.clone();
        if foreground {
          Self::apply_layout_locked(app, &mut st);
        }
        return Ok(lbl);
      }
      Self::release_same_proxy_peers_locked(app, &mut st, account_id, true);
      while st.warm_pool.len() >= MAX_WARM_VIEWS {
        let victim = st
          .warm_pool
          .iter()
          .filter(|(k, _)| {
            k.as_str() != account_id
              && st.active_account_id.as_deref() != Some(k.as_str())
              && st.split_secondary_account_id.as_deref() != Some(k.as_str())
              && !st.busy_members.contains(&format!("muse:{k}"))
          })
          .min_by_key(|(_, e)| e.last_used_ms)
          .map(|(k, _)| k.clone());
        let Some(vid) = victim else { break };
        if let Some(rem) = st.warm_pool.remove(&vid) {
          if let Some(wv) = app.get_webview(&rem.webview_label) {
            let _ = wv.close();
          }
        }
      }
      let effective_proxy = Self::resolve_account_effective_proxy(&st.store, &acc)?;
      let effective_timezone = Self::effective_account_timezone(&st.store, &acc);
      let prof = st.user_data_dir.join("profiles").join(&acc.id);
      let _ = fs::create_dir_all(&prof);
      (
        None::<String>,
        acc,
        effective_proxy,
        effective_timezone,
        prof,
        st.sidebar_collapsed,
        st.mini_mode,
      )
    };
    let _ = existing_label;

    let label = format!("acc-{}", acc.id);
    let main_win = app
      .get_window("main")
      .ok_or_else(|| "主窗口不存在".to_string())?;
    let (left_w, top_inset, stage_w, stage_h) =
      Self::stage_bounds_for_window(app, sidebar_collapsed, mini_mode);

    let url = Url::parse("https://muse.ai/").unwrap();
    let mut builder =
      tauri::webview::WebviewBuilder::new(label.clone(), tauri::WebviewUrl::External(url))
        .data_directory(profile_dir)
        .focused(foreground)
        .initialization_script(muse_scripts::BACKGROUND_RAF_INIT_JS)
        .initialization_script(muse_scripts::BACKGROUND_SUSPEND_INIT_JS)
        .initialization_script(muse_scripts::NET_HOOK_INIT_JS)
        .initialization_script(muse_scripts::RUNTIME_INIT_JS);

    if let Some(tz) = effective_timezone
      .as_deref()
      .filter(|s| !s.trim().is_empty())
    {
      builder = builder.initialization_script(&muse_scripts::timezone_override_js(tz));
    }
    if let Some(proxy) = effective_proxy.as_ref() {
      let local_proxy = crate::proxy_bridge::resolve_local_http_proxy(proxy)?;
      builder = builder.proxy_url(local_proxy);
    }

    let mgr_dl = Arc::clone(self);
    let app_dl = app.clone();
    builder = builder.on_download(move |_wv, event| mgr_dl.handle_download_event(&app_dl, event));

    let mgr_load = Arc::clone(self);
    let app_load = app.clone();
    let acc_id_load = acc.id.clone();
    builder = builder.on_page_load(move |_wv, payload| {
      if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished) {
        let mgr_c = Arc::clone(&mgr_load);
        let app_c = app_load.clone();
        let aid = acc_id_load.clone();
        tauri::async_runtime::spawn(async move {
          {
            let mut st = mgr_c.inner.lock().await;
            if let Some(e) = st.warm_pool.get_mut(&aid) {
              e.ready = true;
            }
          }
          mgr_c.sync_plugins_to_account(&app_c, &aid).await;
          mgr_c.probe_account_view(&app_c, &aid).await;
        });
      }
    });

    let wv = main_win
      .add_child(
        builder,
        LogicalPosition::new(left_w, top_inset),
        LogicalSize::new(stage_w, stage_h),
      )
      .map_err(|e| format!("创建账号视图失败：{e}"))?;

    if !foreground {
      let _ = wv.hide();
    }

    {
      let mut st = self.inner.lock().await;
      st.warm_pool.insert(
        acc.id.clone(),
        WarmEntry {
          account_id: acc.id.clone(),
          webview_label: label.clone(),
          ready: false,
          is_foreground: foreground,
          last_used_ms: now_ms(),
        },
      );
      Self::apply_layout_locked(app, &mut st);
    }
    self.emit_snapshot(app).await;
    Ok(label)
  }

  fn handle_download_event(
    self: &Arc<Self>,
    app: &AppHandle,
    event: tauri::webview::DownloadEvent<'_>,
  ) -> bool {
    match event {
      tauri::webview::DownloadEvent::Requested { url, destination } => {
        let suggested = destination
          .file_name()
          .and_then(|n| n.to_str())
          .map(|s| s.to_string())
          .or_else(|| {
            url
              .path_segments()
              .and_then(|s| s.last())
              .filter(|s| !s.is_empty())
              .map(|s| s.to_string())
          })
          .unwrap_or_else(|| format!("muse-file-{}", now_ms()));
        let dest = Self::unique_downloads_dest(&suggested);
        *destination = dest.clone();
        let dl_id = uuid::Uuid::new_v4().to_string();
        let url_key = url.as_str().to_string();
        let fname = dest
          .file_name()
          .and_then(|n| n.to_str())
          .unwrap_or("file")
          .to_string();
        let path_str = dest.to_string_lossy().to_string();

        let mgr = Arc::clone(self);
        let app_c = app.clone();
        tauri::async_runtime::spawn(async move {
          {
            let mut st = mgr.inner.lock().await;
            st.pending_dl_by_url
              .entry(url_key)
              .or_default()
              .push_back((dl_id.clone(), dest.clone()));
            st.downloads.insert(
              0,
              DownloadItemRecord {
                id: dl_id.clone(),
                filename: fname,
                path: path_str,
                received_bytes: 0,
                total_bytes: 0,
                status: "downloading".into(),
                error: None,
                updated_at_ms: now_ms(),
              },
            );
            if st.downloads.len() > 12 {
              st.downloads.truncate(12);
            }
          }
          mgr.emit_snapshot(&app_c).await;
          // Poll on-disk file growth every 180ms while downloading so Telegram-style pill updates live!
          loop {
            tokio::time::sleep(Duration::from_millis(180)).await;
            let mut changed = false;
            let still_active = {
              let mut st = mgr.inner.lock().await;
              if let Some(item) = st.downloads.iter_mut().find(|d| d.id == dl_id) {
                if item.status != "downloading" {
                  false
                } else {
                  if let Ok(meta) = fs::metadata(&item.path) {
                    let sz = meta.len() as i64;
                    if sz != item.received_bytes {
                      item.received_bytes = sz;
                      item.updated_at_ms = now_ms();
                      changed = true;
                    }
                  }
                  true
                }
              } else {
                false
              }
            };
            if changed {
              mgr.emit_snapshot(&app_c).await;
            }
            if !still_active {
              break;
            }
          }
        });
        true
      }
      tauri::webview::DownloadEvent::Finished { url, path, success } => {
        let url_key = url.as_str().to_string();
        let mgr = Arc::clone(self);
        let app_c = app.clone();
        tauri::async_runtime::spawn(async move {
          {
            let mut st = mgr.inner.lock().await;
            let popped = st
              .pending_dl_by_url
              .get_mut(&url_key)
              .and_then(VecDeque::pop_front);
            if let Some((dl_id, planned)) = popped {
              let final_path = path.unwrap_or(planned);
              let final_size = fs::metadata(&final_path)
                .map(|m| m.len() as i64)
                .unwrap_or(0);
              if let Some(item) = st.downloads.iter_mut().find(|d| d.id == dl_id) {
                item.path = final_path.to_string_lossy().to_string();
                if success {
                  item.status = "done".into();
                  item.received_bytes = final_size.max(item.received_bytes);
                  item.total_bytes = final_size.max(item.total_bytes);
                  item.error = None;
                } else if item.status != "canceled" {
                  item.status = "error".into();
                  item.error = Some("下载未完成".into());
                }
                item.updated_at_ms = now_ms();
              }
            }
          }
          mgr.emit_snapshot(&app_c).await;
        });
        true
      }
      _ => true,
    }
  }

  async fn sync_plugins_to_account(&self, app: &AppHandle, account_id: &str) {
    let (label, js) = {
      let st = self.inner.lock().await;
      let Some(entry) = st.warm_pool.get(account_id) else {
        return;
      };
      let auto_pl = st
        .store
        .plugins
        .iter()
        .find(|p| p.id == "builtin-auto-approve");
      let auto_enabled =
        st.store.settings.auto_approve || auto_pl.map(|p| p.enabled).unwrap_or(false);
      let prefer_single_allow = auto_pl
        .and_then(|p| p.config.get("preferSingleAllow"))
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
      let cooldown_ms = auto_pl
        .and_then(|p| p.config.get("cooldownMs"))
        .and_then(|v| v.as_i64())
        .unwrap_or(4000);
      let extra_danger = auto_pl
        .and_then(|p| p.config.get("extraDangerKeywords"))
        .and_then(|v| v.as_str())
        .unwrap_or("");
      let slash_enabled = st
        .store
        .plugins
        .iter()
        .find(|p| p.id == "builtin-quick-skill-palette")
        .map(|p| p.enabled)
        .unwrap_or(true);
      let mut slash_items: Vec<PluginSlashCommand> = Vec::new();
      if slash_enabled {
        for sk in &st.store.skills {
          if sk.enabled && sk.scope != "group_chat" {
            slash_items.push(PluginSlashCommand {
              command: sk.slug.clone(),
              title: sk.name.clone(),
              description: sk.description.clone(),
              template: sk.content.clone(),
            });
          }
        }
        for pl in &st.store.plugins {
          if pl.enabled {
            if let Some(cmds) = &pl.slash_commands {
              slash_items.extend(cmds.clone());
            }
          }
        }
      }
      let css_blocks: String = st
        .store
        .plugins
        .iter()
        .filter(|p| p.enabled)
        .filter_map(|p| p.custom_css.as_deref())
        .filter(|c| !c.trim().is_empty())
        .collect::<Vec<_>>()
        .join("\n");
      let js = format!(
        "(() => {{ window.__museAutoApprove = {}; window.__museAutoApprovePreferAlways = {}; window.__museAutoApproveCooldownMs = {}; window.__museAutoApproveExtraDanger = {}; window.__museSlashEnabled = {}; window.__museSlashItems = {}; let st = document.getElementById('__muse_plugin_css__'); if (!st) {{ st = document.createElement('style'); st.id = '__muse_plugin_css__'; (document.head || document.documentElement).appendChild(st); }} st.textContent = {}; }})();",
        if auto_enabled { "true" } else { "false" },
        if prefer_single_allow { "false" } else { "true" },
        cooldown_ms,
        serde_json::to_string(extra_danger).unwrap_or_else(|_| "\"\"".into()),
        if slash_enabled { "true" } else { "false" },
        serde_json::to_string(&slash_items).unwrap_or_else(|_| "[]".into()),
        serde_json::to_string(&css_blocks).unwrap_or_else(|_| "\"\"".into()),
      );
      (entry.webview_label.clone(), js)
    };
    if let Some(wv) = app.get_webview(&label) {
      let _ = wv.eval(&js);
    }
  }

  async fn sync_plugins_to_all(&self, app: &AppHandle) {
    let ids: Vec<String> = self.inner.lock().await.warm_pool.keys().cloned().collect();
    for id in ids {
      self.sync_plugins_to_account(app, &id).await;
    }
  }

  pub async fn probe_account_view(&self, app: &AppHandle, account_id: &str) {
    let label = {
      let st = self.inner.lock().await;
      match st.warm_pool.get(account_id) {
        Some(e) => e.webview_label.clone(),
        None => return,
      }
    };
    let Some(wv) = app.get_webview(&label) else {
      return;
    };
    let Some(obj) = Self::eval_json(&wv, muse_scripts::IDENTITY_PROBE_JS).await else {
      return;
    };

    let mut changed = false;
    {
      let mut st = self.inner.lock().await;
      let Some(idx) = st.store.accounts.iter().position(|a| a.id == account_id) else {
        return;
      };
      if let Some(typed) = obj
        .get("typed")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
      {
        st.typed_email_hints.insert(account_id.into(), typed.into());
      }
      if let Some(pe) = obj
        .get("pageError")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
      {
        if st.account_errors.get(account_id).map(String::as_str) != Some(pe) {
          st.account_errors.insert(account_id.into(), pe.into());
          changed = true;
        }
      } else if st.account_errors.remove(account_id).is_some() {
        changed = true;
      }

      let bot_status = obj
        .get("botStatus")
        .and_then(|v| v.as_str())
        .unwrap_or("idle");
      if st.account_bot_states.get(account_id).map(String::as_str) != Some(bot_status) {
        st.account_bot_states
          .insert(account_id.into(), bot_status.into());
        changed = true;
      }

      if obj.get("loggedOut").and_then(|v| v.as_bool()) == Some(true) {
        if st.store.accounts[idx].auth_state != "logged_out" {
          st.store.accounts[idx].auth_state = "logged_out".into();
          changed = true;
        }
      } else if obj.get("auth").and_then(|v| v.as_bool()) == Some(true) {
        if st.store.accounts[idx].auth_state != "authenticated" {
          st.store.accounts[idx].auth_state = "authenticated".into();
          changed = true;
        }
      }

      let email_auth = obj.get("emailAuthoritative").and_then(|v| v.as_bool()) == Some(true);
      let typed = if obj.get("auth").and_then(|v| v.as_bool()) == Some(true) {
        st.typed_email_hints.get(account_id).cloned()
      } else {
        None
      };
      let detected_email = obj
        .get("email")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .map(String::from)
        .or_else(|| typed.clone());
      if let Some(email) = detected_email {
        let is_authoritative = email_auth || (typed.as_deref() == Some(email.as_str()));
        let can_update = st.store.accounts[idx].email.is_none()
          || (is_authoritative && !st.store.accounts[idx].email_locked);
        if can_update && st.store.accounts[idx].email.as_deref() != Some(email.as_str()) {
          st.store.accounts[idx].email = Some(email.clone());
          if st.store.accounts[idx].auto_alias
            || st.store.accounts[idx].alias.starts_with("待登录账号")
            || st.store.accounts[idx].alias.starts_with("Muse 账号")
          {
            st.store.accounts[idx].alias = email;
            st.store.accounts[idx].auto_alias = true;
          }
          changed = true;
        }
      }

      if let Some(dn) = obj
        .get("displayName")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
      {
        if st.store.accounts[idx].display_name.as_deref() != Some(dn) {
          st.store.accounts[idx].display_name = Some(dn.into());
          changed = true;
        }
      }
      if let Some(av) = obj
        .get("avatar")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
      {
        if st.store.accounts[idx].avatar_url.as_deref() != Some(av) {
          st.store.accounts[idx].avatar_url = Some(av.into());
          changed = true;
        }
      }
      if let Some(qd_val) = obj.get("quotaDetail").filter(|v| !v.is_null()) {
        if let Ok(qd) = serde_json::from_value::<QuotaDetail>(qd_val.clone()) {
          if st.store.accounts[idx].quota_detail.as_ref() != Some(&qd) {
            st.store.accounts[idx].quota_text = obj
              .get("quotaText")
              .and_then(|v| v.as_str())
              .map(String::from)
              .or_else(|| Some(qd.plan_value.clone()));
            st.store.accounts[idx].quota_percent = obj
              .get("quotaPct")
              .and_then(|v| v.as_i64())
              .map(|n| n as i32);
            st.store.accounts[idx].quota_detail = Some(qd);
            st.store.accounts[idx].last_synced_at_ms = Some(now_ms());
            changed = true;
          }
        }
      }
    }
    if changed {
      self.persist_and_emit(app).await;
    }
  }

  pub async fn probe_background_bot_status(&self, app: &AppHandle, account_id: &str) {
    let label = {
      let st = self.inner.lock().await;
      match st.warm_pool.get(account_id) {
        Some(e) if e.ready => e.webview_label.clone(),
        _ => return,
      }
    };
    let Some(wv) = app.get_webview(&label) else {
      return;
    };
    let Some(val) = Self::eval_json(&wv, muse_scripts::LIGHT_BOT_STATUS_PROBE_JS).await else {
      return;
    };
    let Some(status) = val.as_str() else { return };
    let changed = {
      let mut st = self.inner.lock().await;
      if st.account_bot_states.get(account_id).map(String::as_str) != Some(status) {
        st.account_bot_states
          .insert(account_id.into(), status.into());
        true
      } else {
        false
      }
    };
    if changed {
      self.emit_snapshot(app).await;
    }
  }

  pub async fn run_startup_tasks(self: &Arc<Self>, app: &AppHandle) {
    let (active, relay_cfg) = {
      let st = self.inner.lock().await;
      (
        st.active_account_id.clone(),
        st.store.settings.relay.clone(),
      )
    };
    self.refresh_proxy_pool_routes().await;
    if let Some(aid) = active {
      if let Err(err) = self.ensure_account_view(app, &aid, true).await {
        let mut st = self.inner.lock().await;
        st.notice = Some(err);
      }
    }
    if relay_cfg.enabled {
      crate::relay::apply_relay_config(Arc::clone(self), app.clone(), relay_cfg);
    }

    // 5s live probe loop (foreground + lightweight background needs_auth check)
    let mgr_probe = Arc::clone(self);
    let app_probe = app.clone();
    tauri::async_runtime::spawn(async move {
      loop {
        tokio::time::sleep(Duration::from_secs(5)).await;
        let (fg, bg_ids) = {
          let st = mgr_probe.inner.lock().await;
          let fg = st.active_account_id.clone();
          let bgs: Vec<String> = st
            .warm_pool
            .iter()
            .filter(|(k, e)| Some((*k).clone()) != fg && e.ready)
            .map(|(k, _)| k.clone())
            .collect();
          (fg, bgs)
        };
        if let Some(id) = fg {
          mgr_probe.probe_account_view(&app_probe, &id).await;
        }
        for bg in bg_ids {
          mgr_probe.probe_background_bot_status(&app_probe, &bg).await;
        }
        let freed = {
          let mut st = mgr_probe.inner.lock().await;
          Self::reclaim_idle_background_views_locked(&app_probe, &mut st, false)
        };
        if freed > 0 {
          let _ = mgr_probe.emit_snapshot(&app_probe).await;
        }
      }
    });

    // Startup 3.5s silent update check + 30-minute background polling
    let mgr_upd = Arc::clone(self);
    let app_upd = app.clone();
    tauri::async_runtime::spawn(async move {
      tokio::time::sleep(Duration::from_millis(3500)).await;
      loop {
        let enabled = mgr_upd.inner.lock().await.store.settings.auto_check_updates;
        if enabled {
          let _ = mgr_upd.perform_update_check(&app_upd, true).await;
        }
        tokio::time::sleep(Duration::from_secs(1800)).await;
      }
    });
  }

  pub async fn perform_update_check(&self, app: &AppHandle, silent: bool) -> ManagerSnapshot {
    let ver = {
      let mut st = self.inner.lock().await;
      if st.update_state.status == "downloading" || st.update_state.status == "installing" {
        return Self::make_snapshot_locked(&st);
      }
      st.update_state.status = "checking".into();
      st.update_state.message = Some("正在检查 GitHub 最新版本…".into());
      st.update_state.current_version.clone()
    };
    self.emit_snapshot(app).await;
    let res = fetch_latest_github_release(&ver).await;
    {
      let mut st = self.inner.lock().await;
      st.update_state = res.clone();
      if !silent {
        if res.has_update {
          st.notice = Some(format!(
            "发现新版本 v{}，点击右上角「更新」即可自动安装",
            res.latest_version.as_deref().unwrap_or("")
          ));
        } else if let Some(msg) = &res.message {
          st.notice = Some(msg.clone());
        }
      }
    }
    self.emit_snapshot(app).await
  }

  pub async fn dispatch(
    self: &Arc<Self>,
    app: &AppHandle,
    method: &str,
    args: Vec<Value>,
  ) -> Result<Value, String> {
    let arg0 = args.first().cloned().unwrap_or(Value::Null);
    let arg1 = args.get(1).cloned().unwrap_or(Value::Null);
    let arg2 = args.get(2).cloned().unwrap_or(Value::Null);

    match method {
      "getSnapshot" => {
        let st = self.inner.lock().await;
        Ok(serde_json::to_value(Self::make_snapshot_locked(&st)).unwrap_or(Value::Null))
      }

      "setSection" => {
        let sec = arg0.as_str().unwrap_or("accounts").to_string();
        let active_to_open = {
          let mut st = self.inner.lock().await;
          st.active_section = sec.clone();
          if sec == "accounts" {
            st.active_account_id.clone()
          } else {
            None
          }
        };
        if let Some(aid) = active_to_open {
          let _ = self.ensure_account_view(app, &aid, true).await;
        }
        {
          let mut st = self.inner.lock().await;
          Self::apply_layout_locked(app, &mut st);
        }
        Ok(serde_json::to_value(self.emit_snapshot(app).await).unwrap())
      }

      "setModalOpen" => {
        let open = arg0.as_bool().unwrap_or(false);
        {
          let mut st = self.inner.lock().await;
          st.modal_open = open;
          Self::apply_layout_locked(app, &mut st);
        }
        Ok(Value::Bool(true))
      }

      "setSidebarCollapsed" => {
        let collapsed = arg0.as_bool().unwrap_or(false);
        {
          let mut st = self.inner.lock().await;
          st.sidebar_collapsed = collapsed;
          Self::apply_layout_locked(app, &mut st);
        }
        Ok(Value::Bool(true))
      }

      "startWindowDrag" => {
        if let Some(win) = app.get_window("main") {
          let _ = win.start_dragging();
        }
        Ok(Value::Bool(true))
      }

      "toggleWindowZoom" => {
        if let Some(win) = app.get_window("main") {
          if win.is_maximized().unwrap_or(false) {
            let _ = win.unmaximize();
          } else {
            let _ = win.maximize();
          }
        }
        Ok(Value::Bool(true))
      }

      "setMiniMode" => {
        let next = arg0.as_bool().unwrap_or(false);
        let mut st = self.inner.lock().await;
        if next != st.mini_mode {
          st.mini_mode = next;
          if let Some(win) = app.get_window("main") {
            if next {
              if let (Ok(sz), Ok(sf)) = (win.inner_size(), win.scale_factor()) {
                let sf = sf.max(0.5);
                st.pre_mini_size = Some(((sz.width as f64) / sf, (sz.height as f64) / sf));
              }
              let _ = win.unmaximize();
              let _ = win.set_min_size(Some(tauri::Size::Logical(LogicalSize::new(360.0, 500.0))));
              let _ = win.set_size(tauri::Size::Logical(LogicalSize::new(420.0, 680.0)));
              let _ = win.set_always_on_top(true);
            } else {
              let _ = win.set_always_on_top(false);
              let _ = win.set_min_size(Some(tauri::Size::Logical(LogicalSize::new(980.0, 640.0))));
              let (rw, rh) = st.pre_mini_size.unwrap_or((1360.0, 880.0));
              let _ = win.set_size(tauri::Size::Logical(LogicalSize::new(rw, rh)));
            }
          }
          Self::apply_layout_locked(app, &mut st);
        }
        Ok(json!({ "mini": st.mini_mode }))
      }

      "setSplitView" => {
        let raw_id = arg0.as_str().unwrap_or("").trim().to_string();
        let raw_ratio = arg1.as_f64().unwrap_or(-1.0);
        let ensure_id: Option<String> = {
          let mut st = self.inner.lock().await;
          if raw_ratio > 0.0 {
            st.split_ratio = raw_ratio.clamp(0.28, 0.72);
          }
          if raw_id.is_empty() {
            st.split_secondary_account_id = None;
            None
          } else if st.store.accounts.iter().any(|a| a.id == raw_id)
            && st.active_account_id.as_deref() != Some(raw_id.as_str())
          {
            st.split_secondary_account_id = Some(raw_id.clone());
            Some(raw_id)
          } else {
            None
          }
        };
        if let Some(sec_id) = ensure_id {
          let _ = self.ensure_account_view(app, &sec_id, true).await;
        }
        let mut st = self.inner.lock().await;
        Self::apply_layout_locked(app, &mut st);
        Ok(json!({
          "secondaryAccountId": st.split_secondary_account_id,
          "ratio": st.split_ratio
        }))
      }

      "setActiveMuseZoom" => {
        let delta = arg0.as_f64().unwrap_or(0.0);
        let (acc_id, next_zoom) = {
          let mut st = self.inner.lock().await;
          let Some(id) = st.active_account_id.clone() else {
            return Ok(json!({ "zoomPercent": 100 }));
          };
          let cur = st.active_zoom.get(&id).copied().unwrap_or(1.0);
          let next = if delta == 0.0 {
            1.0
          } else {
            (cur + delta).clamp(0.6, 1.8)
          };
          st.active_zoom.insert(id.clone(), next);
          (id, next)
        };
        if let Some(wv) = self.active_muse_webview(app).await {
          let _ = wv.eval(&format!(
            "document.documentElement.style.zoom = '{next_zoom:.2}';"
          ));
        }
        let _ = acc_id;
        Ok(json!({ "zoomPercent": (next_zoom * 100.0).round() as i64 }))
      }

      "freeBackgroundMemory" => {
        let (freed, warm_count) = {
          let mut st = self.inner.lock().await;
          let f = Self::reclaim_idle_background_views_locked(app, &mut st, true);
          (f, st.warm_pool.len())
        };
        if freed > 0 {
          let _ = self.emit_snapshot(app).await;
        }
        Ok(json!({ "freed": freed, "warmCount": warm_count }))
      }

      "scanScheduledTasks" => {
        let targets: Vec<(String, String, String)> = {
          let st = self.inner.lock().await;
          st.store
            .accounts
            .iter()
            .filter_map(|acc| {
              let entry = st.warm_pool.get(&acc.id)?;
              if !entry.ready {
                return None;
              }
              Some((
                acc.id.clone(),
                acc.alias.clone(),
                entry.webview_label.clone(),
              ))
            })
            .collect()
        };
        let mut results: Vec<Value> = Vec::new();
        for (acc_id, alias, label) in targets {
          let Some(wv) = app.get_webview(&label) else {
            continue;
          };
          let val = Self::eval_json(&wv, muse_scripts::SCAN_SCHEDULED_TASKS_JS)
            .await
            .unwrap_or(Value::Null);
          let Some(arr) = val.get("tasks").and_then(|v| v.as_array()) else {
            continue;
          };
          for (idx, item) in arr.iter().enumerate() {
            results.push(json!({
              "id": format!("{acc_id}_{idx}"),
              "accountId": acc_id,
              "accountAlias": alias,
              "title": item.get("title").and_then(|v| v.as_str()).unwrap_or(""),
              "schedule": item.get("schedule").and_then(|v| v.as_str()).unwrap_or(""),
              "status": item.get("status").and_then(|v| v.as_str()).unwrap_or(""),
            }));
          }
        }
        Ok(Value::Array(results))
      }

      "createAccount" => {
        let raw_alias = arg0
          .get("alias")
          .and_then(|v| v.as_str())
          .unwrap_or("")
          .trim();
        let note = arg0
          .get("note")
          .and_then(|v| v.as_str())
          .unwrap_or("")
          .chars()
          .take(120)
          .collect::<String>();
        let proxy_pool_id = arg0
          .get("proxyPoolId")
          .and_then(|v| v.as_str())
          .map(str::trim)
          .filter(|s| !s.is_empty())
          .map(String::from);
        let proxy_pool_node_id = if proxy_pool_id.is_some() {
          arg0
            .get("proxyPoolNodeId")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(String::from)
        } else {
          None
        };
        let proxy_url = if proxy_pool_id.is_some() {
          None
        } else {
          normalize_account_proxy(arg0.get("proxyUrl").and_then(|v| v.as_str()))?
        };
        let timezone = match arg0.get("timezone").and_then(|v| v.as_str()) {
          Some(raw) => proxy_pool::parse_account_timezone(raw)?,
          None => None,
        };
        let tags: Vec<String> = arg0
          .get("tags")
          .and_then(|v| v.as_array())
          .map(|arr| {
            arr
              .iter()
              .filter_map(|x| x.as_str().map(|s| s.trim().to_string()))
              .filter(|s| !s.is_empty())
              .collect()
          })
          .unwrap_or_default();
        let pinned = arg0
          .get("pinned")
          .and_then(|v| v.as_bool())
          .unwrap_or(false);
        let ck_raw = arg0
          .get("cookieText")
          .and_then(|v| v.as_str())
          .unwrap_or("")
          .trim();
        let cookies = if ck_raw.is_empty() {
          vec![]
        } else {
          parse_cookie_input(ck_raw)?
        };
        let email_hint = if cookies.is_empty() {
          None
        } else {
          extract_email_hint_from_cookies(&cookies)
        };
        let (exp_ms, sess_only) = summarize_cookie_expiry(&cookies);

        let id = uuid::Uuid::new_v4().to_string();
        let new_id = {
          let mut st = self.inner.lock().await;
          if let Some(pool_id) = proxy_pool_id.as_deref() {
            let pool = st
              .store
              .proxy_pools
              .iter()
              .find(|pool| pool.id == pool_id)
              .ok_or_else(|| "所选代理池不存在".to_string())?;
            if let Some(node_id) = proxy_pool_node_id.as_deref() {
              let node_exists = node_id
                .strip_prefix("manual:")
                .is_some_and(|raw| pool.proxies.iter().any(|proxy| proxy == raw));
              if !node_exists {
                return Err("所选代理池节点不存在或已停用".into());
              }
            }
          }
          let count = st.store.accounts.len() + 1;
          let alias = if !raw_alias.is_empty() {
            raw_alias.chars().take(48).collect()
          } else if let Some(em) = &email_hint {
            em.clone()
          } else if cookies.is_empty() {
            format!("待登录账号 {count}")
          } else {
            format!("Muse 账号 {count}")
          };
          st.store.accounts.push(MuseAccountRecord {
            id: id.clone(),
            alias,
            email: email_hint,
            display_name: None,
            note,
            created_at_ms: now_ms(),
            auto_alias: raw_alias.is_empty(),
            proxy_url,
            proxy_pool_id,
            proxy_pool_node_id,
            proxy_session_nonce: None,
            timezone,
            avatar_url: None,
            quota_text: None,
            quota_percent: None,
            quota_detail: None,
            auth_state: if cookies.is_empty() {
              "unknown".into()
            } else {
              "authenticated".into()
            },
            cookie_expires_at_ms: exp_ms,
            cookie_session_only: sess_only,
            last_synced_at_ms: None,
            pinned,
            tags,
            email_locked: false,
          });
          st.active_account_id = Some(id.clone());
          st.store.last_active_account_id = Some(id.clone());
          st.active_section = "accounts".into();
          st.notice = Some("已创建独立隔离 Muse 账号容器".into());
          id
        };
        self.refresh_proxy_pool_routes().await;
        if let Err(err) = self.ensure_account_view(app, &new_id, true).await {
          let mut st = self.inner.lock().await;
          st.notice = Some(err);
        }
        if !cookies.is_empty() {
          self.inject_cookies_via_js(app, &new_id, &cookies).await;
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "selectAccount" => {
        let id = arg0.as_str().ok_or("缺少账号 ID")?.to_string();
        {
          let mut st = self.inner.lock().await;
          if !st.store.accounts.iter().any(|a| a.id == id) {
            return Err("账号不存在".into());
          }
          let prev_active = st.active_account_id.clone();
          if st.split_secondary_account_id.as_deref() == Some(id.as_str()) {
            st.split_secondary_account_id = prev_active.filter(|p| p != &id);
          }
          st.active_account_id = Some(id.clone());
          st.store.last_active_account_id = Some(id.clone());
          st.active_section = "accounts".into();
        }
        if let Err(err) = self.ensure_account_view(app, &id, true).await {
          let mut st = self.inner.lock().await;
          st.notice = Some(err);
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "updateAccount" => {
        let id = arg0
          .get("accountId")
          .and_then(|v| v.as_str())
          .ok_or("缺少 accountId")?
          .to_string();
        let mut needs_recreate = false;
        let mut imported_cookies: Vec<CookieSpec> = vec![];
        {
          let mut st = self.inner.lock().await;
          let idx = st
            .store
            .accounts
            .iter()
            .position(|a| a.id == id)
            .ok_or("账号不存在")?;
          if let Some(a) = arg0
            .get("alias")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
          {
            let next: String = a.chars().take(48).collect();
            if next != st.store.accounts[idx].alias && !next.starts_with("待登录账号") {
              st.store.accounts[idx].alias = next;
              st.store.accounts[idx].auto_alias = false;
            }
          }
          if let Some(n) = arg0.get("note").and_then(|v| v.as_str()) {
            st.store.accounts[idx].note = n.chars().take(120).collect();
          }
          if arg0.get("email").is_some() {
            let raw_em = arg0
              .get("email")
              .and_then(|v| v.as_str())
              .unwrap_or("")
              .trim()
              .to_lowercase();
            if raw_em.is_empty() {
              st.store.accounts[idx].email = None;
              st.store.accounts[idx].email_locked = false;
            } else if st.store.accounts[idx].email.as_deref() != Some(raw_em.as_str()) {
              st.store.accounts[idx].email = Some(raw_em.chars().take(120).collect());
              st.store.accounts[idx].email_locked = true;
            }
          }
          if let Some(tags_arr) = arg0.get("tags").and_then(|v| v.as_array()) {
            st.store.accounts[idx].tags = tags_arr
              .iter()
              .filter_map(|x| x.as_str().map(|s| s.trim().to_string()))
              .filter(|s| !s.is_empty())
              .collect();
          }
          if let Some(pin) = arg0.get("pinned").and_then(|v| v.as_bool()) {
            st.store.accounts[idx].pinned = pin;
          }
          let proxy_fields_present = arg0.get("proxyUrl").is_some()
            || arg0.get("proxyPoolId").is_some()
            || arg0.get("proxyPoolNodeId").is_some();
          if proxy_fields_present {
            let next_pool_id = if arg0.get("proxyPoolId").is_some() {
              arg0
                .get("proxyPoolId")
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(String::from)
            } else {
              st.store.accounts[idx].proxy_pool_id.clone()
            };
            let next_node_id = if next_pool_id.is_none() {
              None
            } else if arg0.get("proxyPoolNodeId").is_some() {
              arg0
                .get("proxyPoolNodeId")
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(String::from)
            } else if st.store.accounts[idx].proxy_pool_id == next_pool_id {
              st.store.accounts[idx].proxy_pool_node_id.clone()
            } else {
              None
            };
            let next_proxy_url = if next_pool_id.is_some() {
              None
            } else if arg0.get("proxyUrl").is_some() {
              normalize_account_proxy(arg0.get("proxyUrl").and_then(|v| v.as_str()))?
            } else {
              st.store.accounts[idx].proxy_url.clone()
            };
            if let Some(pool_id) = next_pool_id.as_deref() {
              let pool = st
                .store
                .proxy_pools
                .iter()
                .find(|pool| pool.id == pool_id)
                .ok_or_else(|| "所选代理池不存在".to_string())?;
              if let Some(node_id) = next_node_id.as_deref() {
                let node_exists = node_id
                  .strip_prefix("manual:")
                  .is_some_and(|raw| pool.proxies.iter().any(|proxy| proxy == raw));
                if !node_exists {
                  return Err("所选代理池节点不存在或已停用".into());
                }
              }
            }
            if st.store.accounts[idx].proxy_url != next_proxy_url
              || st.store.accounts[idx].proxy_pool_id != next_pool_id
              || st.store.accounts[idx].proxy_pool_node_id != next_node_id
            {
              st.store.accounts[idx].proxy_url = next_proxy_url;
              st.store.accounts[idx].proxy_pool_id = next_pool_id;
              st.store.accounts[idx].proxy_pool_node_id = next_node_id;
              needs_recreate = true;
            }
          }
          if arg0.get("timezone").is_some() {
            let ntz = match arg0.get("timezone").and_then(|v| v.as_str()) {
              Some(raw) => proxy_pool::parse_account_timezone(raw)?,
              None => None,
            };
            if st.store.accounts[idx].timezone != ntz {
              st.store.accounts[idx].timezone = ntz;
              needs_recreate = true;
            }
          }
          if let Some(ck) = arg0
            .get("cookieText")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
          {
            let parsed = parse_cookie_input(ck)?;
            let (exp, sess) = summarize_cookie_expiry(&parsed);
            st.store.accounts[idx].cookie_expires_at_ms = exp;
            st.store.accounts[idx].cookie_session_only = sess;
            st.store.accounts[idx].auth_state = "authenticated".into();
            if st.store.accounts[idx].email.is_none() {
              st.store.accounts[idx].email = extract_email_hint_from_cookies(&parsed);
            }
            imported_cookies = parsed;
          }
          st.notice = Some("已保存账号配置".into());
        }
        if needs_recreate {
          self.refresh_proxy_pool_routes().await;
          self
            .recreate_account_views(app, std::slice::from_ref(&id))
            .await;
        }
        if !imported_cookies.is_empty() {
          let is_fg = {
            let st = self.inner.lock().await;
            st.active_account_id.as_deref() == Some(id.as_str())
              || st.split_secondary_account_id.as_deref() == Some(id.as_str())
          };
          let _ = self.ensure_account_view(app, &id, is_fg).await;
          self
            .inject_cookies_via_js(app, &id, &imported_cookies)
            .await;
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "togglePinAccount" => {
        let id = arg0.as_str().ok_or("缺少账号 ID")?;
        {
          let mut st = self.inner.lock().await;
          if let Some(a) = st.store.accounts.iter_mut().find(|a| a.id == id) {
            a.pinned = !a.pinned;
          }
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "deleteAccount" => {
        let id = arg0.as_str().ok_or("缺少账号 ID")?.to_string();
        let prof_dir = {
          let mut st = self.inner.lock().await;
          if let Some(rem) = st.warm_pool.remove(&id) {
            if let Some(wv) = app.get_webview(&rem.webview_label) {
              let _ = wv.close();
            }
          }
          st.store.accounts.retain(|a| a.id != id);
          for g in &mut st.store.group_chats {
            g.members.retain(|m| !(m.kind == "muse" && m.id == id));
          }
          if st.split_secondary_account_id.as_deref() == Some(id.as_str()) {
            st.split_secondary_account_id = None;
          }
          if st.active_account_id.as_deref() == Some(id.as_str()) {
            st.active_account_id = st.store.accounts.first().map(|a| a.id.clone());
            st.store.last_active_account_id = st.active_account_id.clone();
          }
          st.account_errors.remove(&id);
          st.account_bot_states.remove(&id);
          st.notice = Some("已删除账号及其隔离数据目录".into());
          st.user_data_dir.join("profiles").join(&id)
        };
        let _ = fs::remove_dir_all(prof_dir);
        crate::proxy_bridge::update_account_pool_route_if_present(&id, "", Vec::new(), None, false);
        self.refresh_proxy_pool_routes().await;
        {
          let mut st = self.inner.lock().await;
          Self::apply_layout_locked(app, &mut st);
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "reorderAccounts" => {
        if let Some(ids) = arg0.as_array() {
          let order: Vec<String> = ids
            .iter()
            .filter_map(|v| v.as_str().map(String::from))
            .collect();
          let mut st = self.inner.lock().await;
          let mut map: HashMap<String, MuseAccountRecord> = st
            .store
            .accounts
            .drain(..)
            .map(|a| (a.id.clone(), a))
            .collect();
          for id in order {
            if let Some(a) = map.remove(&id) {
              st.store.accounts.push(a);
            }
          }
          for (_, rem) in map {
            st.store.accounts.push(rem);
          }
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "clearAccountSession" => {
        let id = arg0.as_str().ok_or("缺少账号 ID")?.to_string();
        let prof_dir = {
          let mut st = self.inner.lock().await;
          if let Some(rem) = st.warm_pool.remove(&id) {
            if let Some(wv) = app.get_webview(&rem.webview_label) {
              let _ = wv.close();
            }
          }
          if let Some(a) = st.store.accounts.iter_mut().find(|a| a.id == id) {
            a.email = None;
            a.email_locked = false;
            a.avatar_url = None;
            a.quota_text = None;
            a.quota_percent = None;
            a.quota_detail = None;
            a.auth_state = "logged_out".into();
            a.cookie_expires_at_ms = None;
            a.cookie_session_only = false;
          }
          st.notice = Some("已清理该账号会话，请重新登录".into());
          st.user_data_dir.join("profiles").join(&id)
        };
        let _ = fs::remove_dir_all(&prof_dir);
        let is_fg = self.inner.lock().await.active_account_id.as_deref() == Some(id.as_str());
        let _ = self.ensure_account_view(app, &id, is_fg).await;
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "refreshAccountQuota" => {
        let target_id = arg0.as_str().filter(|s| !s.is_empty()).map(String::from);
        let ids: Vec<String> = {
          let st = self.inner.lock().await;
          if let Some(t) = target_id {
            vec![t]
          } else {
            st.warm_pool.keys().cloned().collect()
          }
        };
        for id in ids {
          if let Some(lbl) = self
            .inner
            .lock()
            .await
            .warm_pool
            .get(&id)
            .map(|e| e.webview_label.clone())
          {
            if let Some(wv) = app.get_webview(&lbl) {
              let _ = wv.eval(
                "window.__museRefreshBackendQuota && window.__museRefreshBackendQuota(true);",
              );
            }
          }
          tokio::time::sleep(Duration::from_millis(400)).await;
          self.probe_account_view(app, &id).await;
        }
        Ok(serde_json::to_value(self.emit_snapshot(app).await).unwrap())
      }

      "copyAccountCookies" => {
        let id = arg0.as_str().ok_or("缺少账号 ID")?;
        let fmt = arg1.as_str().unwrap_or("netscape");
        let label = self.ensure_account_view(app, id, false).await?;
        let mut specs: Vec<CookieSpec> = Vec::new();
        if let Some(wv) = app.get_webview(&label) {
          if let Some(val) = Self::eval_json(&wv, "JSON.stringify(document.cookie || '')").await {
            if let Some(raw) = val.as_str() {
              if let Ok(parsed) = parse_cookie_input(raw) {
                specs = parsed;
              }
            }
          }
        }
        let formatted = format_cookies_export(&specs, fmt);
        if let Ok(mut cb) = arboard::Clipboard::new() {
          let _ = cb.set_text(formatted);
        }
        {
          let mut st = self.inner.lock().await;
          st.notice = Some(format!("已复制 {} 条 Cookie（{fmt}）", specs.len()));
        }
        self.emit_snapshot(app).await;
        Ok(json!({ "count": specs.len(), "format": fmt }))
      }

      "testProxy" => {
        let raw = if let Some(raw) = arg0.as_str() {
          raw
        } else {
          arg0.get("proxyUrl").and_then(|v| v.as_str()).unwrap_or("")
        };
        let res = test_proxy_connection(raw).await;
        Ok(serde_json::to_value(res).unwrap())
      }

      "saveProxyPool" => {
        let pool_id = arg0
          .get("id")
          .and_then(|v| v.as_str())
          .map(str::trim)
          .filter(|value| !value.is_empty())
          .map(String::from);
        let name = arg0
          .get("name")
          .and_then(|v| v.as_str())
          .unwrap_or("")
          .trim()
          .to_string();
        if name.is_empty() {
          return Err("代理池名称不能为空".into());
        }
        let raw_proxies: Vec<String> = arg0
          .get("proxies")
          .and_then(|v| v.as_array())
          .map(|items| {
            items
              .iter()
              .filter_map(|item| item.as_str().map(String::from))
              .collect()
          })
          .unwrap_or_default();
        // expand_proxy_pool_entries rejects empty input, so a pool always
        // holds at least one manual proxy.
        let proxies = proxy_pool::expand_proxy_pool_entries(&raw_proxies)?;
        let timezone = match arg0.get("timezone").and_then(|v| v.as_str()) {
          Some(raw) => proxy_pool::parse_account_timezone(raw)?,
          None => None,
        };
        let account_ids: HashSet<String> = arg0
          .get("accountIds")
          .and_then(|v| v.as_array())
          .map(|items| {
            items
              .iter()
              .filter_map(|item| item.as_str().map(String::from))
              .collect()
          })
          .unwrap_or_default();
        let dynamic_rotating = arg0
          .get("dynamicRotating")
          .and_then(|v| v.as_bool())
          .unwrap_or(false);

        let affected_ids = {
          let mut st = self.inner.lock().await;
          let resolved_id = pool_id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
          let previous_dynamic = st
            .store
            .proxy_pools
            .iter()
            .find(|pool| pool.id == resolved_id)
            .map(|pool| pool.dynamic_rotating);
          let pool = ProxyPool {
            id: resolved_id.clone(),
            name,
            proxies,
            timezone: timezone.clone(),
            dynamic_rotating,
            updated_at_ms: now_ms(),
          };
          let pool_proxies = pool.proxies.clone();
          let node_exists = |node_id: &str| {
            node_id
              .strip_prefix("manual:")
              .is_some_and(|raw| pool_proxies.iter().any(|proxy| proxy == raw))
          };
          if let Some(position) = st
            .store
            .proxy_pools
            .iter()
            .position(|pool| pool.id == resolved_id)
          {
            st.store.proxy_pools[position] = pool;
          } else {
            st.store.proxy_pools.push(pool);
          }
          let mut affected_ids = Vec::new();
          for account in &mut st.store.accounts {
            let should_bind = account_ids.contains(&account.id);
            let was_bound = account.proxy_pool_id.as_deref() == Some(resolved_id.as_str());
            let mut changed = false;
            if should_bind {
              if !was_bound {
                account.proxy_pool_id = Some(resolved_id.clone());
                account.proxy_pool_node_id = None;
                account.proxy_url = None;
                if account.timezone.is_none() {
                  account.timezone = timezone.clone();
                }
                changed = true;
              } else if account
                .proxy_pool_node_id
                .as_deref()
                .is_some_and(|node_id| !node_exists(node_id))
              {
                account.proxy_pool_node_id = None;
                changed = true;
              }
              if previous_dynamic.is_some_and(|previous| previous != dynamic_rotating) {
                changed = true;
              }
            } else if was_bound {
              account.proxy_pool_id = None;
              account.proxy_pool_node_id = None;
              changed = true;
            }
            if changed {
              affected_ids.push(account.id.clone());
            }
          }
          save_store_atomic(&st.store, &st.store_path);
          affected_ids
        };

        self.refresh_proxy_pool_routes().await;
        self.recreate_account_views(app, &affected_ids).await;
        {
          let mut st = self.inner.lock().await;
          st.notice = Some("已保存代理池".into());
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "deleteProxyPool" => {
        let pool_id = arg0.as_str().ok_or("缺少代理池 ID")?.to_string();
        let affected_ids = {
          let mut st = self.inner.lock().await;
          st.store.proxy_pools.retain(|pool| pool.id != pool_id);
          let mut affected_ids = Vec::new();
          for account in &mut st.store.accounts {
            if account.proxy_pool_id.as_deref() == Some(pool_id.as_str()) {
              account.proxy_pool_id = None;
              account.proxy_pool_node_id = None;
              affected_ids.push(account.id.clone());
            }
          }
          st.notice = Some("已删除代理池，绑定账号已解除绑定".into());
          save_store_atomic(&st.store, &st.store_path);
          affected_ids
        };
        self.refresh_proxy_pool_routes().await;
        self.recreate_account_views(app, &affected_ids).await;
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "testProxyPool" => {
        let raw_proxies: Vec<String> = arg0
          .get("proxies")
          .and_then(|v| v.as_array())
          .map(|items| {
            items
              .iter()
              .filter_map(|item| item.as_str().map(String::from))
              .collect()
          })
          .unwrap_or_default();
        let proxies = proxy_pool::expand_proxy_pool_entries(&raw_proxies)?;
        let semaphore = Arc::new(tokio::sync::Semaphore::new(12));
        let mut tasks = Vec::with_capacity(proxies.len());
        for proxy in proxies {
          let resolved =
            proxy_pool::resolve_proxy_url_template(&proxy, "muse", "probe000", Some("probe"));
          let semaphore = Arc::clone(&semaphore);
          tasks.push(tokio::spawn(async move {
            let _permit = semaphore.acquire_owned().await;
            match proxy_pool::test_proxy_node_latency(&resolved).await {
              Ok(result) => ProxyPoolNodeTestResult {
                node_id: None,
                proxy,
                ok: result.ok,
                latency_ms: result.latency_ms,
                message: result.message,
              },
              Err(message) => ProxyPoolNodeTestResult {
                node_id: None,
                proxy,
                ok: false,
                latency_ms: 0,
                message,
              },
            }
          }));
        }
        let mut results = Vec::new();
        for task in tasks {
          if let Ok(result) = task.await {
            results.push(result);
          }
        }
        Ok(serde_json::to_value(results).unwrap())
      }

      "checkAccountsProxyHealth" => {
        let (accounts, pools) = {
          let st = self.inner.lock().await;
          (st.store.accounts.clone(), st.store.proxy_pools.clone())
        };
        let mut unique_proxies = HashSet::new();
        for account in &accounts {
          if let Some(pool_id) = account.proxy_pool_id.as_deref() {
            if let Some(pool) = pools.iter().find(|pool| pool.id == pool_id) {
              for proxy in &pool.proxies {
                unique_proxies.insert(proxy_pool::resolve_proxy_url_template_with_session(
                  proxy,
                  "muse",
                  &account.id,
                  Some(&account.alias),
                  account.proxy_session_nonce.as_deref(),
                  true,
                ));
              }
              continue;
            }
          }
          if let Some(proxy) = account.proxy_url.as_deref() {
            unique_proxies.insert(proxy_pool::resolve_proxy_url_template_with_session(
              proxy,
              "muse",
              &account.id,
              Some(&account.alias),
              account.proxy_session_nonce.as_deref(),
              true,
            ));
          }
        }
        let semaphore = Arc::new(tokio::sync::Semaphore::new(12));
        let mut tasks = Vec::with_capacity(unique_proxies.len());
        for proxy in unique_proxies {
          let semaphore = Arc::clone(&semaphore);
          tasks.push(tokio::spawn(async move {
            let _permit = semaphore.acquire_owned().await;
            let result = match proxy_pool::test_account_proxy("https://muse.ai/", &proxy).await {
              Ok(result) => (result.ok, Some(result.latency_ms), result.message),
              Err(message) => (false, None, message),
            };
            (proxy, result)
          }));
        }
        let mut result_map: HashMap<String, (bool, Option<i64>, String)> = HashMap::new();
        for task in tasks {
          if let Ok((proxy, result)) = task.await {
            result_map.insert(proxy, result);
          }
        }
        let mut output = Vec::with_capacity(accounts.len());
        for account in accounts {
          if let Some(pool_id) = account.proxy_pool_id.as_deref() {
            if let Some(pool) = pools.iter().find(|pool| pool.id == pool_id) {
              let mut ordered_ids = Vec::new();
              let mut ordered_names = Vec::new();
              let mut ok_count = 0usize;
              let mut best_ms: Option<i64> = None;
              let mut first_error: Option<String> = None;
              for proxy in &pool.proxies {
                ordered_ids.push(format!("manual:{proxy}"));
                ordered_names.push(proxy.clone());
                let resolved = proxy_pool::resolve_proxy_url_template_with_session(
                  proxy,
                  "muse",
                  &account.id,
                  Some(&account.alias),
                  account.proxy_session_nonce.as_deref(),
                  true,
                );
                if let Some((ok, latency_ms, message)) = result_map.get(&resolved) {
                  if *ok {
                    ok_count += 1;
                    if let Some(latency_ms) = latency_ms {
                      best_ms =
                        Some(best_ms.map_or(*latency_ms, |previous| previous.min(*latency_ms)));
                    }
                  } else if first_error.is_none() {
                    first_error = Some(message.clone());
                  }
                }
              }
              let total = ordered_names.len();
              let route_label = if ordered_names.is_empty() {
                None
              } else {
                let preferred = account
                  .proxy_pool_node_id
                  .as_deref()
                  .map(str::trim)
                  .filter(|value| !value.is_empty());
                let (index, pinned) = match preferred
                  .and_then(|id| ordered_ids.iter().position(|candidate| candidate == id))
                {
                  Some(index) => (index, true),
                  None => (
                    crate::proxy_bridge::hash_pool_node_index(&account.id, ordered_names.len()),
                    false,
                  ),
                };
                Some(format!(
                  "{} · {} ({})",
                  pool.name,
                  ordered_names[index],
                  if pinned { "固定" } else { "自动" }
                ))
              };
              let ok = ok_count > 0;
              let route_prefix = route_label
                .as_ref()
                .map(|label| format!("[{label}] "))
                .unwrap_or_default();
              output.push(AccountProxyHealthResult {
                account_id: account.id,
                configured: true,
                ok,
                latency_ms: best_ms,
                message: if ok {
                  format!(
                    "{route_prefix}代理池「{}」可用 ({ok_count}/{total} 节点 · {}ms)",
                    pool.name,
                    best_ms.unwrap_or(0)
                  )
                } else {
                  format!(
                    "{route_prefix}代理池「{}」全部节点不可用：{}",
                    pool.name,
                    first_error.unwrap_or_else(|| "连接失败".into())
                  )
                },
                route_label,
              });
              continue;
            }
          }
          if account.proxy_pool_id.is_some() {
            // Bound pool no longer exists: report failure instead of
            // claiming the account uses the system network.
            output.push(AccountProxyHealthResult {
              account_id: account.id,
              configured: true,
              ok: false,
              latency_ms: None,
              message: "绑定的代理池不存在，已阻止账号直连".into(),
              route_label: None,
            });
          } else if let Some(proxy) = account.proxy_url.as_deref() {
            let resolved = proxy_pool::resolve_proxy_url_template_with_session(
              proxy,
              "muse",
              &account.id,
              Some(&account.alias),
              account.proxy_session_nonce.as_deref(),
              true,
            );
            let (ok, latency_ms, message) = result_map.get(&resolved).cloned().unwrap_or((
              false,
              None,
              "未检测到代理状态".into(),
            ));
            output.push(AccountProxyHealthResult {
              account_id: account.id,
              configured: true,
              ok,
              latency_ms,
              message,
              route_label: None,
            });
          } else {
            output.push(AccountProxyHealthResult {
              account_id: account.id,
              configured: false,
              ok: true,
              latency_ms: None,
              message: "未配置独立代理（使用系统网络）".into(),
              route_label: None,
            });
          }
        }
        Ok(serde_json::to_value(output).unwrap())
      }

      "rotateAccountProxySession" => {
        let account_id = arg0.as_str().ok_or("缺少账号 ID")?.to_string();
        {
          let mut st = self.inner.lock().await;
          let account = st
            .store
            .accounts
            .iter_mut()
            .find(|account| account.id == account_id)
            .ok_or("账号不存在")?;
          account.proxy_session_nonce = Some(
            uuid::Uuid::new_v4()
              .simple()
              .to_string()
              .chars()
              .take(10)
              .collect(),
          );
          save_store_atomic(&st.store, &st.store_path);
        }
        self.refresh_proxy_pool_routes().await;
        self
          .recreate_account_views(app, std::slice::from_ref(&account_id))
          .await;
        {
          let mut st = self.inner.lock().await;
          st.notice = Some("已刷新该账号的代理会话 IP".into());
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "reloadActiveMuse" => {
        if let Some(wv) = self.active_muse_webview(app).await {
          let _ = wv.eval("location.reload();");
        }
        Ok(Value::Bool(true))
      }

      "navigateActiveMuse" => {
        let action = arg0.as_str().unwrap_or("home");
        if let Some(wv) = self.active_muse_webview(app).await {
          match action {
            "back" => {
              let _ = wv.eval("history.back();");
            }
            "forward" => {
              let _ = wv.eval("history.forward();");
            }
            _ => {
              let _ = wv.eval("location.href = 'https://muse.ai/';");
            }
          }
        }
        Ok(Value::Bool(true))
      }

      "copyActiveMuseUrl" => {
        let url_str = self
          .active_muse_webview(app)
          .await
          .and_then(|wv| wv.url().ok())
          .map(|u| u.to_string())
          .unwrap_or_else(|| "https://muse.ai/".into());
        if let Ok(mut cb) = arboard::Clipboard::new() {
          let _ = cb.set_text(url_str.clone());
        }
        {
          let mut st = self.inner.lock().await;
          st.notice = Some("已复制当前 Muse 页面链接".into());
        }
        self.emit_snapshot(app).await;
        Ok(json!({ "url": url_str }))
      }

      "switchToBestQuotaAccount" => {
        let best_id = {
          let st = self.inner.lock().await;
          self.pick_best_quota_locked(&st, st.active_account_id.as_deref())
        };
        let Some(target) = best_id else {
          return Err("暂无其他可用账号".into());
        };
        {
          let mut st = self.inner.lock().await;
          st.active_account_id = Some(target.clone());
          st.store.last_active_account_id = Some(target.clone());
          st.active_section = "accounts".into();
          st.notice = Some("已自动切换到额度最充裕的账号".into());
        }
        let _ = self.ensure_account_view(app, &target, true).await;
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "continueConversationOnBestAccount" => {
        let mut excerpt = String::new();
        if let Some(wv) = self.active_muse_webview(app).await {
          let mut msgs: Vec<Value> = Self::eval_json(&wv, muse_scripts::RELAY_READ_CHAT_JS)
            .await
            .and_then(|v| v.get("messages").and_then(|m| m.as_array()).cloned())
            .unwrap_or_default();
          if msgs.is_empty() {
            msgs = Self::eval_json(&wv, muse_scripts::EXPORT_CONVERSATION_JS)
              .await
              .and_then(|v| v.get("messages").and_then(|m| m.as_array()).cloned())
              .unwrap_or_default();
          }
          let recent: Vec<String> = msgs
            .iter()
            .rev()
            .take(8)
            .rev()
            .filter_map(|m| {
              let role_raw = m.get("role").and_then(|r| r.as_str()).unwrap_or("message");
              let role = match role_raw {
                "user" => "用户",
                "assistant" => "Muse",
                other => other,
              };
              let txt = m
                .get("content")
                .or_else(|| m.get("text"))
                .and_then(|t| t.as_str())
                .unwrap_or("")
                .trim();
              if txt.is_empty() {
                None
              } else {
                Some(format!("【{role}】{}", txt.chars().take(900).collect::<String>()))
              }
            })
            .collect();
          excerpt = recent.join("\n\n").chars().take(3600).collect();
        }
        if excerpt.trim().is_empty() {
          return Err("当前页面未提取到对话记录，请先在对话页使用续聊".into());
        }
        let best_id = {
          let st = self.inner.lock().await;
          self.pick_best_quota_locked(&st, st.active_account_id.as_deref())
        }
        .ok_or("暂无其他可用账号可接力续聊")?;
        let handoff = format!(
          "请承接以下上文继续帮我处理（这是刚从另一个 Muse 账号交接过来的对话上下文）：\n\n{excerpt}\n\n请简要确认已理解上下文，然后等待我的下一步指令。"
        );
        if let Ok(mut cb) = arboard::Clipboard::new() {
          let _ = cb.set_text(handoff.clone());
        }
        {
          let mut st = self.inner.lock().await;
          st.active_account_id = Some(best_id.clone());
          st.store.last_active_account_id = Some(best_id.clone());
          st.active_section = "accounts".into();
          st.notice = Some("已切换至最充裕账号并填入交接上下文（同时已备份到剪贴板）".into());
        }
        let lbl = self.ensure_account_view(app, &best_id, true).await?;
        for _ in 0..24 {
          let is_ready = {
            let st = self.inner.lock().await;
            st.warm_pool.get(&best_id).map(|e| e.ready).unwrap_or(false)
          };
          if is_ready {
            break;
          }
          tokio::time::sleep(Duration::from_millis(250)).await;
        }
        tokio::time::sleep(Duration::from_millis(350)).await;
        if let Some(wv) = app.get_webview(&lbl) {
          let inject_js = muse_scripts::build_inject_composer_js(&handoff, false);
          for _ in 0..8 {
            if let Some(res) = Self::eval_json(&wv, &inject_js).await {
              if res.get("ok").and_then(|v| v.as_bool()) == Some(true) {
                break;
              }
            }
            tokio::time::sleep(Duration::from_millis(350)).await;
          }
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "upsertQuickPrompt" => {
        let id = arg0
          .get("id")
          .and_then(|v| v.as_str())
          .filter(|s| !s.is_empty())
          .map(String::from);
        let label = arg0
          .get("label")
          .and_then(|v| v.as_str())
          .unwrap_or("")
          .trim()
          .to_string();
        let content = arg0
          .get("content")
          .and_then(|v| v.as_str())
          .unwrap_or("")
          .trim()
          .to_string();
        if label.is_empty() || content.is_empty() {
          return Err("标题和内容不能为空".into());
        }
        {
          let mut st = self.inner.lock().await;
          if let Some(eid) = id {
            if let Some(p) = st.store.quick_prompts.iter_mut().find(|x| x.id == eid) {
              p.label = label;
              p.content = content;
            }
          } else {
            st.store.quick_prompts.push(QuickPromptRecord {
              id: uuid::Uuid::new_v4().to_string(),
              label,
              content,
            });
          }
          st.notice = Some("已保存常用指令".into());
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "deleteQuickPrompt" => {
        let id = arg0.as_str().ok_or("缺少指令 ID")?;
        {
          let mut st = self.inner.lock().await;
          st.store.quick_prompts.retain(|p| p.id != id);
          st.notice = Some("已删除常用指令".into());
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "openMetaAccountCenter" => {
        let id = arg0.as_str().ok_or("缺少账号 ID")?.to_string();
        {
          let mut st = self.inner.lock().await;
          if let Some(a) = st.store.accounts.iter_mut().find(|a| a.id == id) {
            a.email_locked = false;
          }
          st.active_account_id = Some(id.clone());
          st.active_section = "accounts".into();
          st.notice = Some("已打开 Meta 账户中心（将自动同步真实登录邮箱）".into());
        }
        let lbl = self.ensure_account_view(app, &id, true).await?;
        if let Some(wv) = app.get_webview(&lbl) {
          let _ = wv.eval("location.href = 'https://accountscenter.meta.com/';");
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "openMuseSpaces" => {
        let id = arg0.as_str().ok_or("缺少账号 ID")?.to_string();
        {
          let mut st = self.inner.lock().await;
          st.active_account_id = Some(id.clone());
          st.active_section = "accounts".into();
        }
        let lbl = self.ensure_account_view(app, &id, true).await?;
        if let Some(wv) = app.get_webview(&lbl) {
          let _ = wv.eval("location.href = 'https://muse.ai/spaces';");
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "openExternalUrl" => {
        if let Some(u) = arg0.as_str().filter(|s| !s.is_empty()) {
          let _ = open::that(u);
        }
        Ok(Value::Bool(true))
      }

      "revealDownload" => {
        let p = arg0.as_str().unwrap_or("").trim();
        if !p.is_empty() && PathBuf::from(p).exists() {
          #[cfg(windows)]
          {
            let _ = std::process::Command::new("explorer")
              .arg(format!("/select,{p}"))
              .spawn();
          }
          #[cfg(not(windows))]
          {
            let _ = open::that(
              PathBuf::from(p)
                .parent()
                .unwrap_or(std::path::Path::new(".")),
            );
          }
        } else {
          let dl = dirs::download_dir().unwrap_or_else(|| PathBuf::from("."));
          let _ = open::that(dl);
        }
        Ok(Value::Bool(true))
      }

      "cancelDownload" => {
        let id = arg0.as_str().unwrap_or("");
        {
          let mut st = self.inner.lock().await;
          if let Some(d) = st.downloads.iter_mut().find(|x| x.id == id) {
            d.status = "canceled".into();
            d.updated_at_ms = now_ms();
          }
        }
        Ok(serde_json::to_value(self.emit_snapshot(app).await).unwrap())
      }

      "clearFinishedDownloads" => {
        {
          let mut st = self.inner.lock().await;
          st.downloads.retain(|d| d.status == "downloading");
        }
        Ok(serde_json::to_value(self.emit_snapshot(app).await).unwrap())
      }

      "updateRelayConfig" => {
        let cfg = {
          let mut st = self.inner.lock().await;
          if let Some(en) = arg0.get("enabled").and_then(|v| v.as_bool()) {
            st.store.settings.relay.enabled = en;
          }
          if let Some(p) = arg0.get("port").and_then(|v| v.as_u64()) {
            if (1024..=65535).contains(&p) {
              st.store.settings.relay.port = p as u16;
            }
          }
          if let Some(u) = arg0.get("relayUrl").and_then(|v| v.as_str()) {
            let trimmed = u.trim();
            if trimmed.is_empty() {
              st.store.settings.relay.relay_url.clear();
            } else if let Some((ws_base, _)) = crate::relay::normalize_relay_base_url(trimmed) {
              st.store.settings.relay.relay_url = ws_base;
            } else {
              st.store.settings.relay.relay_url = trimmed.to_string();
            }
          }
          if let Some(m) = arg0.get("mobileBaseUrl").and_then(|v| v.as_str()) {
            let trimmed = m.trim();
            st.store.settings.relay.mobile_base_url = if trimmed.is_empty() {
              "https://lucaisgrowing.github.io/muse-switcher/mobile/".into()
            } else {
              trimmed.to_string()
            };
          }
          st.notice = Some(if st.store.settings.relay.enabled {
            "已开启手机互联（Muse Relay）".into()
          } else {
            "已关闭手机互联".into()
          });
          st.store.settings.relay.clone()
        };
        crate::relay::apply_relay_config(Arc::clone(self), app.clone(), cfg);
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "testRelayEndpoint" => {
        let raw_url = arg0
          .as_str()
          .map(|s| s.trim().to_string())
          .filter(|s| !s.is_empty())
          .unwrap_or_else(|| {
            // fallback handled below if empty
            String::new()
          });
        let target = if raw_url.is_empty() {
          self
            .inner
            .lock()
            .await
            .store
            .settings
            .relay
            .relay_url
            .clone()
        } else {
          raw_url
        };
        Ok(crate::relay::test_relay_endpoint(&target).await)
      }

      "resetRelaySecrets" => {
        let cfg = {
          let mut st = self.inner.lock().await;
          st.store.settings.relay.token = generate_random_hex(16);
          st.store.settings.relay.room_id = generate_random_hex(12);
          st.store.settings.relay.e2ee_key = generate_relay_e2ee_key();
          st.notice = Some("已重置配对密钥，旧设备需重新扫码配对".into());
          st.store.settings.relay.clone()
        };
        crate::relay::apply_relay_config(Arc::clone(self), app.clone(), cfg);
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "injectTextToActiveMuse" => {
        let text = arg0.as_str().unwrap_or("");
        let auto_sub = arg1.as_bool().unwrap_or(false);
        let Some(wv) = self.active_muse_webview(app).await else {
          return Ok(json!({ "ok": false, "error": "当前未选中 Muse 账号" }));
        };
        let js = muse_scripts::build_inject_composer_js(text, auto_sub);
        let res = Self::eval_json(&wv, &js)
          .await
          .unwrap_or_else(|| json!({ "ok": false, "error": "注入失败" }));
        Ok(res)
      }

      "injectTextToAccount" => {
        let target_id = arg0.as_str().unwrap_or("").trim().to_string();
        let text = arg1.as_str().unwrap_or("");
        let auto_sub = arg2.as_bool().unwrap_or(false);
        if target_id.is_empty() {
          return Ok(json!({ "ok": false, "error": "缺少目标账号 ID" }));
        }
        let is_fg = {
          let st = self.inner.lock().await;
          st.active_account_id.as_deref() == Some(target_id.as_str())
            || st.split_secondary_account_id.as_deref() == Some(target_id.as_str())
        };
        let _ = self.ensure_account_view(app, &target_id, is_fg).await;
        let label_opt = {
          let st = self.inner.lock().await;
          st.warm_pool
            .get(&target_id)
            .map(|e| e.webview_label.clone())
        };
        let Some(label) = label_opt else {
          return Ok(json!({ "ok": false, "error": "账号容器未就绪" }));
        };
        let Some(wv) = app.get_webview(&label) else {
          return Ok(json!({ "ok": false, "error": "账号视图不可用" }));
        };
        let js = muse_scripts::build_inject_composer_js(text, auto_sub);
        let res = Self::eval_json(&wv, &js)
          .await
          .unwrap_or_else(|| json!({ "ok": false, "error": "注入失败" }));
        Ok(res)
      }

      "readActiveMuseLatestReply" => {
        let active_id = { self.inner.lock().await.active_account_id.clone() };
        let Some(wv) = self.active_muse_webview(app).await else {
          return Ok(json!({ "ok": false, "text": "", "error": "当前未选中 Muse 账号" }));
        };
        let val = Self::eval_json(&wv, muse_scripts::RELAY_READ_CHAT_JS)
          .await
          .unwrap_or(Value::Null);
        let msgs = val
          .get("messages")
          .and_then(|v| v.as_array())
          .cloned()
          .unwrap_or_default();
        let latest = msgs
          .iter()
          .rev()
          .find(|m| m.get("role").and_then(|v| v.as_str()) == Some("assistant"))
          .or_else(|| msgs.last());
        let text = latest
          .and_then(|m| m.get("content").and_then(|v| v.as_str()))
          .unwrap_or("")
          .trim()
          .to_string();
        Ok(json!({ "ok": !text.is_empty(), "text": text, "accountId": active_id }))
      }

      "exportActiveConversation" => {
        let Some(wv) = self.active_muse_webview(app).await else {
          return Err("请先打开一个 Muse 账号会话".into());
        };
        let mut val = Self::eval_json(&wv, muse_scripts::RELAY_READ_CHAT_JS)
          .await
          .unwrap_or(Value::Null);
        let mut msgs = val.get("messages").and_then(|v| v.as_array()).cloned().unwrap_or_default();
        if msgs.is_empty() {
          val = Self::eval_json(&wv, muse_scripts::EXPORT_CONVERSATION_JS)
            .await
            .unwrap_or(Value::Null);
          msgs = val.get("messages").and_then(|v| v.as_array()).cloned().unwrap_or_default();
        }
        let clean_msgs: Vec<(String, String)> = msgs
          .iter()
          .filter_map(|m| {
            let role = m.get("role").and_then(|v| v.as_str()).unwrap_or("MESSAGE").to_uppercase();
            let txt = m
              .get("content")
              .or_else(|| m.get("text"))
              .and_then(|v| v.as_str())
              .unwrap_or("")
              .trim()
              .to_string();
            if txt.is_empty() { None } else { Some((role, txt)) }
          })
          .collect();
        if clean_msgs.is_empty() {
          return Err("当前页面未检测到可导出的对话消息".into());
        }
        let title = val
          .get("title")
          .and_then(|v| v.as_str())
          .filter(|s| !s.trim().is_empty())
          .unwrap_or("Muse 对话导出");
        let url = val
          .get("url")
          .and_then(|v| v.as_str())
          .filter(|s| !s.trim().is_empty())
          .unwrap_or("https://muse.ai/");
        let mut md = format!("# {title}\n\n- 页面：{url}\n\n---\n\n");
        for (role, txt) in &clean_msgs {
          md.push_str(&format!("### {role}\n\n{txt}\n\n"));
        }
        if let Some(save_path) = rfd::FileDialog::new()
          .set_file_name("muse-conversation.md")
          .add_filter("Markdown", &["md"])
          .save_file()
        {
          fs::write(&save_path, md).map_err(|e| format!("保存失败：{e}"))?;
          {
            let mut st = self.inner.lock().await;
            st.notice = Some(format!("已导出 {} 条对话", clean_msgs.len()));
          }
          self.emit_snapshot(app).await;
          return Ok(json!({ "savedPath": save_path.to_string_lossy(), "messageCount": clean_msgs.len() }));
        }
        Ok(json!({ "savedPath": Value::Null, "messageCount": clean_msgs.len() }))
      }

      // ---- Group Chat ----
      "selectGroupChat" => {
        let gid = arg0.as_str().map(String::from);
        {
          let mut st = self.inner.lock().await;
          st.active_group_id = gid;
          st.active_section = "groups".into();
          Self::apply_layout_locked(app, &mut st);
        }
        Ok(serde_json::to_value(self.emit_snapshot(app).await).unwrap())
      }

      "createGroupChat" => {
        let name = arg0.as_str().unwrap_or("").trim().to_string();
        let members: Vec<MemberKey> = serde_json::from_value(arg1).unwrap_or_default();
        if name.is_empty() || members.is_empty() {
          return Err("群聊名称和成员不能为空".into());
        }
        {
          let mut st = self.inner.lock().await;
          let gid = uuid::Uuid::new_v4().to_string();
          st.store.group_chats.insert(
            0,
            GroupChatRecord {
              id: gid.clone(),
              name,
              members,
              created_at_ms: now_ms(),
              messages: vec![],
              shared_context: String::new(),
              shared_skills: vec![],
              member_roles: vec![],
              workflow_mode: "parallel".into(),
              max_relay_hops: 2,
              thread_bindings: HashMap::new(),
            },
          );
          st.active_group_id = Some(gid);
          st.active_section = "groups".into();
          Self::apply_layout_locked(app, &mut st);
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "updateGroupChat" => {
        let gid = arg0.as_str().ok_or("缺少群聊 ID")?;
        let name = arg1.as_str().unwrap_or("").trim().to_string();
        let members: Vec<MemberKey> = serde_json::from_value(arg2).unwrap_or_default();
        {
          let mut st = self.inner.lock().await;
          let g = st
            .store
            .group_chats
            .iter_mut()
            .find(|x| x.id == gid)
            .ok_or("群聊不存在")?;
          if !name.is_empty() {
            g.name = name;
          }
          if !members.is_empty() {
            g.members = members;
          }
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "deleteGroupChat" => {
        let gid = arg0.as_str().ok_or("缺少群聊 ID")?;
        {
          let mut st = self.inner.lock().await;
          st.store.group_chats.retain(|g| g.id != gid);
          if st.active_group_id.as_deref() == Some(gid) {
            st.active_group_id = st.store.group_chats.first().map(|g| g.id.clone());
          }
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "updateGroupKnowledge" => {
        let gid = arg0
          .get("groupId")
          .and_then(|v| v.as_str())
          .ok_or("缺少 groupId")?;
        let ctx = arg0
          .get("sharedContext")
          .and_then(|v| v.as_str())
          .unwrap_or("")
          .to_string();
        let skills: Vec<GroupSharedSkill> =
          serde_json::from_value(arg0.get("sharedSkills").cloned().unwrap_or(json!([])))
            .unwrap_or_default();
        let roles: Vec<GroupMemberRole> =
          serde_json::from_value(arg0.get("memberRoles").cloned().unwrap_or(json!([])))
            .unwrap_or_default();
        {
          let mut st = self.inner.lock().await;
          let g = st
            .store
            .group_chats
            .iter_mut()
            .find(|x| x.id == gid)
            .ok_or("群聊不存在")?;
          g.shared_context = ctx;
          g.shared_skills = skills;
          g.member_roles = roles;
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "appendGroupSharedContext" => {
        let gid = arg0.as_str().ok_or("缺少群聊 ID")?;
        let snippet = arg1.as_str().unwrap_or("").trim();
        if !snippet.is_empty() {
          let mut st = self.inner.lock().await;
          if let Some(g) = st.store.group_chats.iter_mut().find(|x| x.id == gid) {
            if !g.shared_context.trim().is_empty() {
              g.shared_context.push_str("\n\n");
            }
            g.shared_context.push_str(snippet);
          }
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "pinLatestRoundConclusion" => {
        let gid = arg0.as_str().ok_or("缺少群聊 ID")?;
        {
          let mut st = self.inner.lock().await;
          let g = st
            .store
            .group_chats
            .iter_mut()
            .find(|x| x.id == gid)
            .ok_or("群聊不存在")?;
          let summary = summarize_latest_round(g).ok_or("当前没有可沉淀的完整回复")?;
          if !g.shared_context.trim().is_empty() {
            g.shared_context.push_str("\n\n");
          }
          g.shared_context.push_str(&summary);
          st.notice = Some("已将本轮结论沉淀至群聊共享上下文".into());
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "updateGroupWorkflow" => {
        let gid = arg0.as_str().ok_or("缺少群聊 ID")?;
        let mode = arg1.as_str().unwrap_or("parallel").to_string();
        let hops = arg2.as_i64().unwrap_or(2).clamp(1, 5) as i32;
        {
          let mut st = self.inner.lock().await;
          let g = st
            .store
            .group_chats
            .iter_mut()
            .find(|x| x.id == gid)
            .ok_or("群聊不存在")?;
          g.workflow_mode = mode;
          g.max_relay_hops = hops;
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "startGroupNewTopic" => {
        let gid = arg0.as_str().ok_or("缺少群聊 ID")?;
        let keep_ctx = arg1.as_bool().unwrap_or(true);
        {
          let mut st = self.inner.lock().await;
          let g = st
            .store
            .group_chats
            .iter_mut()
            .find(|x| x.id == gid)
            .ok_or("群聊不存在")?;
          g.messages.clear();
          g.thread_bindings.clear();
          if !keep_ctx {
            g.shared_context.clear();
          }
          st.group_context_synced
            .retain(|k, _| !k.starts_with(&format!("{gid}|")));
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "sendGroupMessage" => {
        let gid = arg0
          .get("groupId")
          .and_then(|v| v.as_str())
          .ok_or("缺少 groupId")?
          .to_string();
        let content = arg0
          .get("content")
          .and_then(|v| v.as_str())
          .unwrap_or("")
          .trim()
          .to_string();
        let targets: Option<Vec<MemberKey>> = arg0
          .get("targetMembers")
          .and_then(|v| serde_json::from_value(v.clone()).ok());
        let auto_ch: Option<Vec<String>> = arg0
          .get("autoChannels")
          .and_then(|v| serde_json::from_value(v.clone()).ok());
        let snap = self
          .send_group_message(app, gid, content, targets, auto_ch)
          .await?;
        Ok(serde_json::to_value(snap).unwrap())
      }

      "retryGroupMessage" => {
        let gid = arg0.as_str().ok_or("缺少 groupId")?.to_string();
        let mid = arg1.as_str().ok_or("缺少 messageId")?.to_string();
        let snap = self.retry_group_message(app, gid, mid).await?;
        Ok(serde_json::to_value(snap).unwrap())
      }

      // ---- External Agents ----
      "upsertExternalAgent" => {
        let id = arg0
          .get("id")
          .and_then(|v| v.as_str())
          .filter(|s| !s.is_empty())
          .map(String::from);
        let kind = arg0
          .get("kind")
          .and_then(|v| v.as_str())
          .unwrap_or("openai_api")
          .to_string();
        let name = arg0
          .get("name")
          .and_then(|v| v.as_str())
          .unwrap_or("")
          .trim()
          .to_string();
        if name.is_empty() {
          return Err("名称不能为空".into());
        }
        let rec = ExternalAgentRecord {
          id: id
            .clone()
            .unwrap_or_else(|| uuid::Uuid::new_v4().to_string()),
          kind,
          name,
          created_at_ms: now_ms(),
          base_url: arg0
            .get("baseUrl")
            .and_then(|v| v.as_str())
            .map(String::from),
          api_key: arg0
            .get("apiKey")
            .and_then(|v| v.as_str())
            .map(String::from),
          model: arg0.get("model").and_then(|v| v.as_str()).map(String::from),
          command: arg0
            .get("command")
            .and_then(|v| v.as_str())
            .map(String::from),
          args: arg0
            .get("args")
            .and_then(|v| serde_json::from_value(v.clone()).ok())
            .unwrap_or_default(),
          workdir: arg0
            .get("workdir")
            .and_then(|v| v.as_str())
            .map(String::from),
        };
        {
          let mut st = self.inner.lock().await;
          if let Some(idx) = st.store.external_agents.iter().position(|e| e.id == rec.id) {
            st.store.external_agents[idx] = rec;
          } else {
            st.store.external_agents.insert(0, rec);
          }
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "deleteExternalAgent" => {
        let id = arg0.as_str().ok_or("缺少外部成员 ID")?;
        {
          let mut st = self.inner.lock().await;
          st.store.external_agents.retain(|e| e.id != id);
          for g in &mut st.store.group_chats {
            g.members.retain(|m| m.id != id);
          }
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      // ---- Skills & Plugins ----
      "upsertSkill" => {
        let id = arg0
          .get("id")
          .and_then(|v| v.as_str())
          .filter(|s| !s.is_empty())
          .map(String::from);
        let name = arg0
          .get("name")
          .and_then(|v| v.as_str())
          .unwrap_or("")
          .trim()
          .to_string();
        if name.is_empty() {
          return Err("Skill 名称不能为空".into());
        }
        let raw_slug = arg0
          .get("slug")
          .and_then(|v| v.as_str())
          .unwrap_or("")
          .trim();
        let slug = if raw_slug.is_empty() {
          slugify_skill_name(&name)
        } else {
          slugify_skill_name(raw_slug)
        };
        let rec = SkillRecord {
          id: id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string()),
          name,
          slug,
          description: arg0
            .get("description")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
          category: arg0
            .get("category")
            .and_then(|v| v.as_str())
            .unwrap_or("自定义")
            .to_string(),
          content: arg0
            .get("content")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
          enabled: arg0
            .get("enabled")
            .and_then(|v| v.as_bool())
            .unwrap_or(true),
          scope: arg0
            .get("scope")
            .and_then(|v| v.as_str())
            .unwrap_or("global")
            .to_string(),
          source_path: None,
          plugin_id: None,
          updated_at_ms: now_ms(),
        };
        {
          let mut st = self.inner.lock().await;
          if let Some(idx) = st.store.skills.iter().position(|s| s.id == rec.id) {
            st.store.skills[idx] = rec;
          } else {
            st.store.skills.insert(0, rec);
          }
        }
        self.sync_plugins_to_all(app).await;
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "toggleSkill" => {
        let id = arg0.as_str().ok_or("缺少 Skill ID")?;
        let en = arg1.as_bool().unwrap_or(true);
        {
          let mut st = self.inner.lock().await;
          if let Some(s) = st.store.skills.iter_mut().find(|x| x.id == id) {
            s.enabled = en;
          }
        }
        self.sync_plugins_to_all(app).await;
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "deleteSkill" => {
        let id = arg0.as_str().ok_or("缺少 Skill ID")?;
        {
          let mut st = self.inner.lock().await;
          st.store.skills.retain(|s| s.id != id);
        }
        self.sync_plugins_to_all(app).await;
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "importSkillMarkdownFiles" => {
        let mut imported = 0usize;
        if let Some(files) = rfd::FileDialog::new()
          .add_filter("Markdown", &["md", "markdown"])
          .pick_files()
        {
          let mut st = self.inner.lock().await;
          for f in files {
            if let Ok(raw) = fs::read_to_string(&f) {
              let fb = f.file_stem().and_then(|s| s.to_str()).unwrap_or("skill");
              let rec = parse_skill_markdown(&raw, fb, Some(f.to_string_lossy().to_string()));
              if let Some(idx) = st.store.skills.iter().position(|s| s.slug == rec.slug) {
                st.store.skills[idx] = rec;
              } else {
                st.store.skills.insert(0, rec);
              }
              imported += 1;
            }
          }
          st.notice = Some(format!("已导入 {imported} 个 SKILL.md"));
        }
        self.sync_plugins_to_all(app).await;
        let snap = self.persist_and_emit(app).await;
        Ok(json!({ "snapshot": snap, "imported": imported }))
      }

      "scanLocalSkillsFolder" => {
        let target_dir = arg0
          .as_str()
          .filter(|s| !s.is_empty())
          .map(PathBuf::from)
          .or_else(|| rfd::FileDialog::new().pick_folder());
        let Some(dir) = target_dir else {
          let snap = self.emit_snapshot(app).await;
          return Ok(json!({ "snapshot": snap, "imported": 0, "dirPath": Value::Null }));
        };
        let found = scan_local_skills_directory(&dir);
        let count = found.len();
        {
          let mut st = self.inner.lock().await;
          for rec in found {
            if let Some(idx) = st.store.skills.iter().position(|s| s.slug == rec.slug) {
              st.store.skills[idx] = rec;
            } else {
              st.store.skills.insert(0, rec);
            }
          }
          st.store.settings.skills_watch_dir = dir.to_string_lossy().to_string();
          st.notice = Some(format!("已从目录扫描导入 {count} 个 Skill"));
        }
        self.sync_plugins_to_all(app).await;
        let snap = self.persist_and_emit(app).await;
        Ok(json!({ "snapshot": snap, "imported": count, "dirPath": dir.to_string_lossy() }))
      }

      "exportSkillMarkdown" => {
        let id = arg0.as_str().ok_or("缺少 Skill ID")?;
        let sk = self
          .inner
          .lock()
          .await
          .store
          .skills
          .iter()
          .find(|s| s.id == id)
          .cloned()
          .ok_or("技能不存在")?;
        if let Some(path) = rfd::FileDialog::new()
          .set_file_name(&format!("{}-SKILL.md", sk.slug))
          .save_file()
        {
          fs::write(&path, serialize_skill_markdown(&sk)).map_err(|e| e.to_string())?;
          return Ok(json!({ "savedPath": path.to_string_lossy() }));
        }
        Ok(json!({ "savedPath": Value::Null }))
      }

      "attachSkillToGroup" => {
        let sid = arg0.as_str().ok_or("缺少 skillId")?;
        let gid = arg1.as_str().ok_or("缺少 groupId")?;
        {
          let mut st = self.inner.lock().await;
          let sk = st
            .store
            .skills
            .iter()
            .find(|s| s.id == sid)
            .cloned()
            .ok_or("技能不存在")?;
          let g = st
            .store
            .group_chats
            .iter_mut()
            .find(|x| x.id == gid)
            .ok_or("群聊不存在")?;
          if let Some(existing) = g.shared_skills.iter_mut().find(|x| x.name == sk.name) {
            existing.content = sk.content;
            existing.enabled = true;
          } else {
            g.shared_skills.push(GroupSharedSkill {
              id: uuid::Uuid::new_v4().to_string(),
              name: sk.name.clone(),
              description: sk.description,
              content: sk.content,
              enabled: true,
              global_skill_id: Some(sk.id),
            });
          }
          st.notice = Some(format!("已将「{}」挂载到群聊", sk.name));
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "togglePlugin" => {
        let pid = arg0.as_str().ok_or("缺少 pluginId")?;
        let en = arg1.as_bool().unwrap_or(true);
        {
          let mut st = self.inner.lock().await;
          let pl = st
            .store
            .plugins
            .iter_mut()
            .find(|p| p.id == pid)
            .ok_or("插件不存在")?;
          pl.enabled = en;
          if pid == "builtin-auto-approve" {
            st.store.settings.auto_approve = en;
          }
          for sk in &mut st.store.skills {
            if sk.plugin_id.as_deref() == Some(pid) {
              sk.enabled = en;
            }
          }
        }
        self.sync_plugins_to_all(app).await;
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "updatePluginConfig" => {
        let pid = arg0.as_str().ok_or("缺少 pluginId")?;
        {
          let mut st = self.inner.lock().await;
          let pl = st
            .store
            .plugins
            .iter_mut()
            .find(|p| p.id == pid)
            .ok_or("插件不存在")?;
          if let Some(obj) = arg1.as_object() {
            for (k, v) in obj {
              pl.config.insert(k.clone(), v.clone());
            }
          }
          if let Some(css) = arg2.as_str() {
            pl.custom_css = Some(css.to_string());
          }
          if pid == "builtin-quota-keepalive" {
            if let Some(iv) = pl.config.get("intervalMins").and_then(|v| v.as_i64()) {
              st.store.settings.silent_sync_interval_mins = iv.clamp(0, 120) as i32;
            }
          }
        }
        self.sync_plugins_to_all(app).await;
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "installCustomPlugin" => {
        let raw = arg0.as_str().unwrap_or("");
        let pl = validate_custom_plugin_manifest(raw)?;
        {
          let mut st = self.inner.lock().await;
          if let Some(idx) = st.store.plugins.iter().position(|p| p.id == pl.id) {
            st.store.plugins[idx] = pl.clone();
          } else {
            st.store.plugins.push(pl.clone());
          }
          if let Some(bundled) = &pl.bundled_skills {
            st.store
              .skills
              .retain(|s| s.plugin_id.as_deref() != Some(pl.id.as_str()));
            for bs in bundled {
              st.store.skills.insert(
                0,
                SkillRecord {
                  id: uuid::Uuid::new_v4().to_string(),
                  name: bs.name.clone(),
                  slug: bs
                    .slug
                    .clone()
                    .unwrap_or_else(|| slugify_skill_name(&bs.name)),
                  description: bs.description.clone(),
                  category: bs.category.clone().unwrap_or_else(|| pl.name.clone()),
                  content: bs.content.clone(),
                  enabled: pl.enabled,
                  scope: "global".into(),
                  source_path: None,
                  plugin_id: Some(pl.id.clone()),
                  updated_at_ms: now_ms(),
                },
              );
            }
          }
          st.notice = Some(format!("已安装插件「{}」", pl.name));
        }
        self.sync_plugins_to_all(app).await;
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "importPluginJsonFile" => {
        if let Some(path) = rfd::FileDialog::new()
          .add_filter("JSON", &["json"])
          .pick_file()
        {
          let raw = fs::read_to_string(&path).map_err(|e| e.to_string())?;
          let pl = validate_custom_plugin_manifest(&raw)?;
          let snap =
            Box::pin(self.dispatch(app, "installCustomPlugin", vec![Value::String(raw)])).await?;
          return Ok(json!({ "snapshot": snap, "pluginName": pl.name }));
        }
        let snap = self.emit_snapshot(app).await;
        Ok(json!({ "snapshot": snap, "pluginName": Value::Null }))
      }

      "exportPluginJson" => {
        let pid = arg0.as_str().ok_or("缺少 pluginId")?;
        let pl = self
          .inner
          .lock()
          .await
          .store
          .plugins
          .iter()
          .find(|p| p.id == pid)
          .cloned()
          .ok_or("插件不存在")?;
        if let Some(path) = rfd::FileDialog::new()
          .set_file_name(&format!("{}.muse-plugin.json", pl.id))
          .save_file()
        {
          fs::write(&path, serde_json::to_string_pretty(&pl).unwrap())
            .map_err(|e| e.to_string())?;
          return Ok(json!({ "savedPath": path.to_string_lossy() }));
        }
        Ok(json!({ "savedPath": Value::Null }))
      }

      "deletePlugin" => {
        let pid = arg0.as_str().ok_or("缺少 pluginId")?;
        {
          let mut st = self.inner.lock().await;
          let idx = st
            .store
            .plugins
            .iter()
            .position(|p| p.id == pid)
            .ok_or("插件不存在")?;
          if st.store.plugins[idx].builtin {
            return Err("内置插件不支持删除".into());
          }
          st.store.plugins.remove(idx);
          st.store
            .skills
            .retain(|s| s.plugin_id.as_deref() != Some(pid));
        }
        self.sync_plugins_to_all(app).await;
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "runPluginWebhook" => {
        let pid = arg0.as_str().ok_or("缺少 pluginId")?;
        let wid = arg1.as_str().ok_or("缺少 webhookId")?;
        let input = arg2.as_str().unwrap_or("");
        let (action, acc_name) = {
          let st = self.inner.lock().await;
          let pl = st
            .store
            .plugins
            .iter()
            .find(|p| p.id == pid && p.enabled)
            .ok_or("插件未启用")?;
          let act = pl
            .webhooks
            .as_ref()
            .and_then(|w| w.iter().find(|x| x.id == wid))
            .cloned()
            .ok_or("Webhook 不存在")?;
          let acc = st
            .store
            .accounts
            .iter()
            .find(|a| Some(a.id.as_str()) == st.active_account_id.as_deref())
            .map(|a| a.alias.clone())
            .unwrap_or_default();
          (act, acc)
        };
        let out = execute_plugin_webhook(&action, input, &acc_name, "https://muse.ai/").await?;
        if action.insert_mode.as_deref() == Some("copy") {
          if let Ok(mut cb) = arboard::Clipboard::new() {
            let _ = cb.set_text(out.clone());
          }
        }
        Ok(json!({ "output": out }))
      }

      // ---- Settings & Adapters ----
      "saveSiteAdapterOverrides" => {
        let raw = arg0.as_str().unwrap_or("").trim();
        let arr: Vec<SiteAdapterConfig> = if raw.is_empty() {
          vec![]
        } else {
          serde_json::from_str(raw).map_err(|_| "站点适配 JSON 格式无效".to_string())?
        };
        {
          let mut st = self.inner.lock().await;
          st.store.site_adapter_overrides = arr;
          st.notice = Some("已更新站点适配规则".into());
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "resetSiteAdapterOverrides" => {
        {
          let mut st = self.inner.lock().await;
          st.store.site_adapter_overrides.clear();
          st.notice = Some("已恢复默认 Muse 站点适配规则".into());
        }
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "updateSettings" => {
        {
          let mut st = self.inner.lock().await;
          if let Some(t) = arg0.get("theme").and_then(|v| v.as_str()) {
            st.store.settings.theme = t.into();
          }
          if let Some(m) = arg0.get("minimizeToTray").and_then(|v| v.as_bool()) {
            st.store.settings.minimize_to_tray = m;
          }
          if let Some(a) = arg0.get("autoApprove").and_then(|v| v.as_bool()) {
            st.store.settings.auto_approve = a;
            if let Some(p) = st
              .store
              .plugins
              .iter_mut()
              .find(|p| p.id == "builtin-auto-approve")
            {
              p.enabled = a;
            }
          }
          if let Some(lim) = arg0.get("sameProxyWarmLimit").and_then(|v| v.as_i64()) {
            let c = lim.clamp(1, MAX_WARM_VIEWS as i64) as i32;
            st.store.settings.same_proxy_warm_limit = c;
            st.store.settings.isolate_same_proxy_keep_alive = c <= 1;
          } else if let Some(iso) = arg0
            .get("isolateSameProxyKeepAlive")
            .and_then(|v| v.as_bool())
          {
            st.store.settings.isolate_same_proxy_keep_alive = iso;
            st.store.settings.same_proxy_warm_limit = if iso {
              1
            } else {
              st.store.settings.same_proxy_warm_limit.max(2)
            };
          }
          if let Some(pbg) = arg0
            .get("pauseBackgroundConnections")
            .and_then(|v| v.as_bool())
          {
            st.store.settings.pause_background_connections = pbg;
          }
          if let Some(dn) = arg0.get("desktopNotifications").and_then(|v| v.as_bool()) {
            st.store.settings.desktop_notifications = dn;
          }
          if let Some(iv) = arg0.get("silentSyncIntervalMins").and_then(|v| v.as_i64()) {
            st.store.settings.silent_sync_interval_mins = iv.clamp(0, 120) as i32;
          }
          if let Some(acu) = arg0.get("autoCheckUpdates").and_then(|v| v.as_bool()) {
            st.store.settings.auto_check_updates = acu;
          }
          if let Some(include_proxy) = arg0.get("includeProxyInSync").and_then(|v| v.as_bool()) {
            st.store.settings.include_proxy_in_sync = include_proxy;
          }
        }
        self.sync_plugins_to_all(app).await;
        Ok(serde_json::to_value(self.persist_and_emit(app).await).unwrap())
      }

      "checkForUpdates" => {
        let silent = arg0.as_bool().unwrap_or(false);
        Ok(serde_json::to_value(self.perform_update_check(app, silent).await).unwrap())
      }

      "installUpdate" => {
        let (dl_url, exp_size) = {
          let mut st = self.inner.lock().await;
          let url = st
            .update_state
            .download_url
            .clone()
            .filter(|u| !u.is_empty())
            .ok_or("当前 Release 暂未包含 Windows 安装包，请点「前往 GitHub」手动下载")?;
          let sz = st.update_state.asset_size;
          st.update_state.status = "downloading".into();
          st.update_state.progress = 0.05;
          st.update_state.message = Some("正在下载 Windows 安装包…".into());
          (url, sz)
        };
        self.emit_snapshot(app).await;
        let mgr_prog = Arc::clone(self);
        let app_prog = app.clone();
        let res = download_and_launch_windows_installer(&dl_url, exp_size, move |prog, msg| {
          let m = Arc::clone(&mgr_prog);
          let a = app_prog.clone();
          tauri::async_runtime::spawn(async move {
            {
              let mut st = m.inner.lock().await;
              st.update_state.status = if prog >= 1.0 {
                "installing".into()
              } else {
                "downloading".into()
              };
              st.update_state.progress = prog;
              st.update_state.message = Some(msg);
            }
            m.emit_snapshot(&a).await;
          });
        })
        .await;
        match res {
          Ok(_) => {
            let snap = self.emit_snapshot(app).await;
            let app_exit = app.clone();
            tauri::async_runtime::spawn(async move {
              tokio::time::sleep(Duration::from_millis(800)).await;
              app_exit.exit(0);
            });
            Ok(serde_json::to_value(snap).unwrap())
          }
          Err(e) => {
            {
              let mut st = self.inner.lock().await;
              st.update_state.status = "error".into();
              st.update_state.message = Some(e.clone());
            }
            self.emit_snapshot(app).await;
            Err(e)
          }
        }
      }

      // ---- Backup & WebDAV ----
      "exportEncryptedBackup" => {
        let pass = arg0.as_str().unwrap_or("");
        let payload = self.build_backup_payload().await;
        let env = encrypt_backup_payload(&payload, pass)?;
        if let Some(path) = rfd::FileDialog::new()
          .set_file_name("muse-switcher-backup.musebackup")
          .save_file()
        {
          fs::write(&path, serde_json::to_string_pretty(&env).unwrap())
            .map_err(|e| e.to_string())?;
          {
            let mut st = self.inner.lock().await;
            st.notice = Some(format!("已加密导出 {} 个账号", env.summary.account_count));
          }
          self.emit_snapshot(app).await;
          return Ok(json!({
            "savedPath": path.to_string_lossy(),
            "accountCount": env.summary.account_count,
            "cookieAccountCount": env.summary.cookie_account_count
          }));
        }
        Ok(
          json!({ "savedPath": Value::Null, "accountCount": env.summary.account_count, "cookieAccountCount": env.summary.cookie_account_count }),
        )
      }

      "importEncryptedBackup" => {
        let pass = arg0.as_str().unwrap_or("");
        if let Some(path) = rfd::FileDialog::new().pick_file() {
          let raw = fs::read(&path).map_err(|e| e.to_string())?;
          let payload = decrypt_backup_envelope(&raw, pass)?;
          let summary = self.merge_backup_payload(app, payload).await;
          let snap = self.persist_and_emit(app).await;
          return Ok(json!({ "snapshot": snap, "summary": summary }));
        }
        let snap = self.emit_snapshot(app).await;
        Ok(json!({ "snapshot": snap, "summary": Value::Null }))
      }

      "importLegacyChromeExport" => {
        if let Some(path) = rfd::FileDialog::new()
          .add_filter("JSON", &["json"])
          .pick_file()
        {
          let raw = fs::read_to_string(&path).map_err(|e| e.to_string())?;
          let accounts = parse_legacy_chrome_export(&raw)?;
          let count = accounts.len();
          {
            let mut st = self.inner.lock().await;
            for item in accounts {
              let (exp, sess) = summarize_cookie_expiry(&item.cookies);
              st.store.accounts.push(MuseAccountRecord {
                id: uuid::Uuid::new_v4().to_string(),
                alias: item.alias,
                email: extract_email_hint_from_cookies(&item.cookies),
                display_name: None,
                note: item.note,
                created_at_ms: item.saved_at,
                auto_alias: false,
                proxy_url: None,
                proxy_pool_id: None,
                proxy_pool_node_id: None,
                proxy_session_nonce: None,
                timezone: None,
                avatar_url: None,
                quota_text: None,
                quota_percent: None,
                quota_detail: None,
                auth_state: if item.cookies.is_empty() {
                  "unknown".into()
                } else {
                  "authenticated".into()
                },
                cookie_expires_at_ms: exp,
                cookie_session_only: sess,
                last_synced_at_ms: None,
                pinned: false,
                tags: vec![],
                email_locked: false,
              });
            }
            if st.active_account_id.is_none() {
              st.active_account_id = st.store.accounts.first().map(|a| a.id.clone());
            }
            st.notice = Some(format!("已导入 {count} 个旧版账号"));
          }
          let snap = self.persist_and_emit(app).await;
          return Ok(json!({ "snapshot": snap, "imported": count }));
        }
        let snap = self.emit_snapshot(app).await;
        Ok(json!({ "snapshot": snap, "imported": 0 }))
      }

      "testWebDav" => {
        let cfg: WebDavConfig = serde_json::from_value(arg0).map_err(|_| "WebDAV 配置无效")?;
        {
          let mut st = self.inner.lock().await;
          st.store.settings.webdav = cfg.clone();
          save_store_atomic(&st.store, &st.store_path);
        }
        Ok(serde_json::to_value(test_webdav_connection(&cfg).await?).unwrap())
      }

      "pushWebDav" => {
        let cfg: WebDavConfig = serde_json::from_value(arg0).map_err(|_| "WebDAV 配置无效")?;
        let pass = arg1.as_str().unwrap_or("");
        {
          let mut st = self.inner.lock().await;
          st.store.settings.webdav = cfg.clone();
          save_store_atomic(&st.store, &st.store_path);
        }
        let payload = self.build_backup_payload().await;
        let res = push_encrypted_webdav(&cfg, &payload, pass).await?;
        {
          let mut st = self.inner.lock().await;
          st.notice = Some(format!("已加密上传 {} 个账号至 WebDAV", res.account_count));
        }
        self.emit_snapshot(app).await;
        Ok(serde_json::to_value(res).unwrap())
      }

      "pullWebDav" => {
        let cfg: WebDavConfig = serde_json::from_value(arg0).map_err(|_| "WebDAV 配置无效")?;
        let pass = arg1.as_str().unwrap_or("");
        {
          let mut st = self.inner.lock().await;
          st.store.settings.webdav = cfg.clone();
          save_store_atomic(&st.store, &st.store_path);
        }
        let payload = pull_encrypted_webdav(&cfg, pass).await?;
        let summary = self.merge_backup_payload(app, payload).await;
        let snap = self.persist_and_emit(app).await;
        Ok(json!({ "snapshot": snap, "summary": summary }))
      }

      _ => Err(format!("未知方法: {method}")),
    }
  }

  async fn active_muse_webview(&self, app: &AppHandle) -> Option<tauri::Webview> {
    let label = {
      let st = self.inner.lock().await;
      let id = st.active_account_id.as_ref()?;
      st.warm_pool.get(id)?.webview_label.clone()
    };
    app.get_webview(&label)
  }

  async fn inject_cookies_via_js(&self, app: &AppHandle, account_id: &str, cookies: &[CookieSpec]) {
    let label = {
      let st = self.inner.lock().await;
      match st.warm_pool.get(account_id) {
        Some(e) => e.webview_label.clone(),
        None => return,
      }
    };
    if let Some(wv) = app.get_webview(&label) {
      let mut stmts = String::new();
      for c in cookies {
        if !c.http_only && is_muse_allowed_cookie_domain(&c.domain) {
          let line = format!("{}={}; path={}; secure", c.name, c.value, c.path);
          if let Ok(js_str) = serde_json::to_string(&line) {
            stmts.push_str(&format!("try{{document.cookie={js_str};}}catch(_){{}}"));
          }
        }
      }
      if !stmts.is_empty() {
        let _ = wv.eval(&format!("(() => {{{stmts}}})();"));
      }
    }
  }

  fn pick_best_quota_locked(&self, st: &InnerState, excluding: Option<&str>) -> Option<String> {
    let mut cands: Vec<(MuseAccountRecord, AccountQuotaEval)> = st
      .store
      .accounts
      .iter()
      .filter(|a| {
        Some(a.id.as_str()) != excluding
          && a.auth_state != "logged_out"
          && !st.account_errors.contains_key(&a.id)
      })
      .map(|a| (a.clone(), evaluate_account_quota(a)))
      .collect();
    cands.sort_by_key(|(_, e)| (e.tier, e.effective_used_percent));
    cands.first().map(|(a, _)| a.id.clone())
  }

  async fn build_backup_payload(&self) -> BackupPayload {
    let st = self.inner.lock().await;
    let include_proxy = st.store.settings.include_proxy_in_sync;
    let mut accounts = st.store.accounts.clone();
    if !include_proxy {
      for account in &mut accounts {
        account.proxy_url = None;
        account.proxy_pool_id = None;
        account.proxy_pool_node_id = None;
        account.proxy_session_nonce = None;
      }
    }
    BackupPayload {
      version: 2,
      exported_at_ms: now_ms(),
      accounts,
      account_cookies: HashMap::new(),
      group_chats: st.store.group_chats.clone(),
      external_agents: st.store.external_agents.clone(),
      skills: st.store.skills.clone(),
      plugins: st.store.plugins.clone(),
      site_adapter_overrides: st.store.site_adapter_overrides.clone(),
      proxy_pools: if include_proxy {
        st.store.proxy_pools.clone()
      } else {
        Vec::new()
      },
      include_proxy,
    }
  }

  async fn merge_backup_payload(
    self: &Arc<Self>,
    app: &AppHandle,
    payload: BackupPayload,
  ) -> SyncImportSummary {
    let mut s = SyncImportSummary {
      added_accounts: 0,
      updated_accounts: 0,
      imported_cookie_accounts: 0,
      merged_groups: 0,
      merged_external_agents: 0,
      merged_skills: 0,
      merged_plugins: 0,
      merged_proxy_pools: 0,
    };
    {
      let mut st = self.inner.lock().await;
      if payload.include_proxy {
        for pool in payload
          .proxy_pools
          .into_iter()
          .filter(|pool| pool.proxies.iter().any(|proxy| !proxy.trim().is_empty()))
        {
          if let Some(existing) = st
            .store
            .proxy_pools
            .iter_mut()
            .find(|existing| existing.id == pool.id)
          {
            if pool.updated_at_ms >= existing.updated_at_ms {
              *existing = pool;
              s.merged_proxy_pools += 1;
            }
          } else {
            st.store.proxy_pools.push(pool);
            s.merged_proxy_pools += 1;
          }
        }
      }
      let pools_by_id: HashMap<String, ProxyPool> = st
        .store
        .proxy_pools
        .iter()
        .map(|pool| (pool.id.clone(), pool.clone()))
        .collect();
      for mut acc in payload.accounts {
        match acc
          .proxy_pool_id
          .as_deref()
          .and_then(|pool_id| pools_by_id.get(pool_id))
        {
          Some(pool) => {
            acc.proxy_url = None;
            let node_valid = acc.proxy_pool_node_id.as_deref().is_some_and(|node_id| {
              node_id
                .strip_prefix("manual:")
                .is_some_and(|raw| pool.proxies.iter().any(|proxy| proxy == raw))
            });
            if !node_valid {
              acc.proxy_pool_node_id = None;
            }
          }
          None => {
            acc.proxy_pool_id = None;
            acc.proxy_pool_node_id = None;
          }
        }
        if let Some(ex) = st.store.accounts.iter_mut().find(|a| a.id == acc.id) {
          if ex.email.is_none() {
            ex.email = acc.email;
          }
          if payload.include_proxy {
            if ex.proxy_pool_id.is_none() && acc.proxy_pool_id.is_some() {
              ex.proxy_pool_id = acc.proxy_pool_id;
              ex.proxy_pool_node_id = acc.proxy_pool_node_id;
              ex.proxy_url = None;
            } else if ex.proxy_url.is_none() && acc.proxy_url.is_some() {
              ex.proxy_url = acc.proxy_url;
            }
            if ex.proxy_session_nonce.is_none() {
              ex.proxy_session_nonce = acc.proxy_session_nonce;
            }
          }
          if ex.timezone.is_none() {
            ex.timezone = acc.timezone;
          }
          s.updated_accounts += 1;
        } else {
          st.store.accounts.push(acc);
          s.added_accounts += 1;
        }
      }
      for e in payload.external_agents {
        if !st.store.external_agents.iter().any(|x| x.id == e.id) {
          st.store.external_agents.push(e);
          s.merged_external_agents += 1;
        }
      }
      for g in payload.group_chats {
        if !st.store.group_chats.iter().any(|x| x.id == g.id) {
          st.store.group_chats.push(g);
          s.merged_groups += 1;
        }
      }
      for sk in payload.skills {
        if !st.store.skills.iter().any(|x| x.slug == sk.slug) {
          st.store.skills.push(sk);
          s.merged_skills += 1;
        }
      }
      for pl in payload.plugins {
        if !pl.builtin && !st.store.plugins.iter().any(|x| x.id == pl.id) {
          st.store.plugins.push(pl);
          s.merged_plugins += 1;
        }
      }
      st.store.plugins = ensure_builtin_plugins(st.store.plugins.clone());
      if st.active_account_id.is_none() {
        st.active_account_id = st.store.accounts.first().map(|a| a.id.clone());
      }
    }
    self.refresh_proxy_pool_routes().await;
    let affected_ids: Vec<String> = {
      let st = self.inner.lock().await;
      st.store
        .accounts
        .iter()
        .filter(|account| account.proxy_pool_id.is_some())
        .map(|account| account.id.clone())
        .collect()
    };
    self.recreate_account_views(app, &affected_ids).await;
    self.sync_plugins_to_all(app).await;
    s
  }

  // ---- Group Chat Engine ----
  fn eligible_members_locked(st: &InnerState, group: &GroupChatRecord) -> Vec<EligibleMember> {
    let mut out = Vec::new();
    for m in &group.members {
      if m.kind == "muse" {
        if let Some(acc) = st.store.accounts.iter().find(|a| a.id == m.id) {
          if acc.auth_state != "logged_out" && !st.account_errors.contains_key(&acc.id) {
            out.push(EligibleMember {
              key: m.clone(),
              alias: acc.alias.clone(),
            });
          }
        }
      } else if let Some(ext) = st.store.external_agents.iter().find(|e| e.id == m.id) {
        out.push(EligibleMember {
          key: m.clone(),
          alias: ext.name.clone(),
        });
      }
    }
    out
  }

  fn pick_auto_channel_locked(
    st: &InnerState,
    group: &GroupChatRecord,
    channel: &str,
    eligible: &[EligibleMember],
    excluded: &[MemberKey],
  ) -> Result<EligibleMember, String> {
    let now = now_ms();
    let mut usable: Vec<(EligibleMember, bool, bool, AccountQuotaEval, i64)> = Vec::new();
    for m in eligible
      .iter()
      .filter(|m| m.key.kind == channel && !excluded.contains(&m.key))
    {
      let ev = if m.key.kind == "muse" {
        let Some(acc) = st.store.accounts.iter().find(|a| a.id == m.key.id) else {
          continue;
        };
        evaluate_account_quota(acc)
      } else {
        AccountQuotaEval {
          depleted: false,
          sticky_ok: true,
          tier: 3,
          effective_used_percent: 50,
        }
      };
      if ev.depleted {
        continue;
      }
      let k = m.key.key_id();
      usable.push((
        m.clone(),
        st.cooldown_until_ms.get(&k).copied().unwrap_or(0) > now,
        st.busy_members.contains(&k),
        ev,
        st.last_assigned_ms.get(&k).copied().unwrap_or(0),
      ));
    }
    if usable.is_empty() {
      return Err(format!("渠道「{channel}」下暂无可用成员"));
    }
    let sticky_k = format!("{}:{channel}", group.id);
    if let Some(sk) = st.sticky_channel_account.get(&sticky_k) {
      if let Some(hit) = usable
        .iter()
        .find(|u| &u.0.key == sk && !u.1 && !u.2 && u.3.sticky_ok)
      {
        return Ok(hit.0.clone());
      }
    }
    usable.sort_by_key(|u| (u.1, u.2, u.3.tier, u.3.effective_used_percent, u.4));
    Ok(usable[0].0.clone())
  }

  async fn send_group_message(
    self: &Arc<Self>,
    app: &AppHandle,
    group_id: String,
    content: String,
    target_members: Option<Vec<MemberKey>>,
    auto_channels: Option<Vec<String>>,
  ) -> Result<ManagerSnapshot, String> {
    if content.is_empty() {
      return Err("发送内容不能为空".into());
    }
    let (workflow_mode, jobs) = {
      let mut st = self.inner.lock().await;
      let g_idx = st
        .store
        .group_chats
        .iter()
        .position(|g| g.id == group_id)
        .ok_or("未找到群聊")?;
      let g_clone = st.store.group_chats[g_idx].clone();
      let eligible = Self::eligible_members_locked(&st, &g_clone);
      if eligible.is_empty() {
        return Err("当前群聊没有可用的在线成员".into());
      }
      let parsed = parse_at_mentions(&content, &eligible);
      let mut dispatch_list: Vec<(EligibleMember, Option<String>)> = Vec::new();
      if parsed.mention_all {
        dispatch_list = eligible.iter().cloned().map(|m| (m, None)).collect();
      } else {
        let explicit = if !parsed.keys.is_empty() {
          parsed.keys
        } else {
          target_members.unwrap_or_default()
        };
        for k in explicit {
          if let Some(hit) = eligible.iter().find(|m| m.key == k) {
            if !dispatch_list.iter().any(|(d, _)| d.key == k) {
              dispatch_list.push((hit.clone(), None));
            }
          }
        }
        let mut all_ch = auto_channels.unwrap_or_default();
        for ch in parsed.channels {
          if !all_ch.contains(&ch) {
            all_ch.push(ch);
          }
        }
        for ch in all_ch {
          if !dispatch_list.iter().any(|(d, _)| d.key.kind == ch) {
            let excl: Vec<MemberKey> = dispatch_list.iter().map(|(d, _)| d.key.clone()).collect();
            let picked = Self::pick_auto_channel_locked(&st, &g_clone, &ch, &eligible, &excl)?;
            st.last_assigned_ms.insert(picked.key.key_id(), now_ms());
            dispatch_list.push((picked, Some(ch)));
          }
        }
        if dispatch_list.is_empty() {
          dispatch_list = eligible.iter().cloned().map(|m| (m, None)).collect();
        }
      }

      let ts = now_ms();
      let targets: Vec<MemberKey> = dispatch_list.iter().map(|(m, _)| m.key.clone()).collect();
      st.store.group_chats[g_idx].messages.push(GroupChatMessage {
        id: uuid::Uuid::new_v4().to_string(),
        role: "user".into(),
        sender: None,
        sender_name: "我".into(),
        content: content.clone(),
        created_at_ms: ts,
        status: "done".into(),
        targets,
        error: None,
        stage_label: None,
        hop_depth: 0,
        auto_routed_channel: None,
      });

      let total = dispatch_list.len();
      let mut jobs: Vec<(EligibleMember, String, Option<String>)> = Vec::new();
      for (idx, (m, auto_ch)) in dispatch_list.into_iter().enumerate() {
        let stage = if g_clone.workflow_mode == "review" && total >= 2 {
          if idx == 0 {
            Some("方案初稿".into())
          } else if idx == total - 1 && total >= 3 {
            Some("综合定稿".into())
          } else {
            Some("交叉评审".into())
          }
        } else {
          None
        };
        let mid = uuid::Uuid::new_v4().to_string();
        st.store.group_chats[g_idx].messages.push(GroupChatMessage {
          id: mid.clone(),
          role: "assistant".into(),
          sender: Some(m.key.clone()),
          sender_name: m.alias.clone(),
          content: String::new(),
          created_at_ms: ts + (idx as i64) + 1,
          status: "queued".into(),
          targets: vec![],
          error: None,
          stage_label: stage,
          hop_depth: 0,
          auto_routed_channel: auto_ch.clone(),
        });
        jobs.push((m, mid, auto_ch));
      }
      (g_clone.workflow_mode, jobs)
    };
    let snap = self.persist_and_emit(app).await;

    let mgr = Arc::clone(self);
    let app_c = app.clone();
    if workflow_mode == "review" && jobs.len() >= 2 {
      tauri::async_runtime::spawn(async move {
        mgr
          .run_review_pipeline(&app_c, &group_id, &content, jobs)
          .await;
      });
    } else {
      for (member, msg_id, auto_ch) in jobs {
        let m_c = Arc::clone(&mgr);
        let a_c = app_c.clone();
        let gid_c = group_id.clone();
        let raw_c = content.clone();
        tauri::async_runtime::spawn(async move {
          let _ = m_c
            .run_member_turn_with_failover(&a_c, &gid_c, member, &msg_id, &raw_c, None, 0, auto_ch)
            .await;
        });
      }
    }
    Ok(snap)
  }

  async fn retry_group_message(
    self: &Arc<Self>,
    app: &AppHandle,
    group_id: String,
    message_id: String,
  ) -> Result<ManagerSnapshot, String> {
    let (member, raw_content, auto_ch) = {
      let mut st = self.inner.lock().await;
      let g_idx = st
        .store
        .group_chats
        .iter()
        .position(|g| g.id == group_id)
        .ok_or("未找到群聊")?;
      let m_idx = st.store.group_chats[g_idx]
        .messages
        .iter()
        .position(|m| m.id == message_id && m.role == "assistant")
        .ok_or("未找到可重试消息")?;
      let sender = st.store.group_chats[g_idx].messages[m_idx]
        .sender
        .clone()
        .ok_or("缺少发送者")?;
      let alias = st.store.group_chats[g_idx].messages[m_idx]
        .sender_name
        .clone();
      let auto_ch = st.store.group_chats[g_idx].messages[m_idx]
        .auto_routed_channel
        .clone();
      let user_content = st.store.group_chats[g_idx].messages[..m_idx]
        .iter()
        .rev()
        .find(|m| m.role == "user")
        .map(|m| m.content.clone())
        .unwrap_or_default();
      if user_content.is_empty() {
        return Err("缺少原始提问".into());
      }
      st.store.group_chats[g_idx].messages[m_idx].status = "queued".into();
      st.store.group_chats[g_idx].messages[m_idx].content.clear();
      st.store.group_chats[g_idx].messages[m_idx].error = None;
      (EligibleMember { key: sender, alias }, user_content, auto_ch)
    };
    let snap = self.persist_and_emit(app).await;
    let mgr = Arc::clone(self);
    let app_c = app.clone();
    tauri::async_runtime::spawn(async move {
      let _ = mgr
        .run_member_turn_with_failover(
          &app_c,
          &group_id,
          member,
          &message_id,
          &raw_content,
          None,
          0,
          auto_ch,
        )
        .await;
    });
    Ok(snap)
  }

  async fn update_msg(
    &self,
    app: &AppHandle,
    group_id: &str,
    msg_id: &str,
    status: Option<&str>,
    content: Option<String>,
    error: Option<Option<String>>,
    persist: bool,
  ) {
    {
      let mut st = self.inner.lock().await;
      if let Some(g) = st.store.group_chats.iter_mut().find(|g| g.id == group_id) {
        if let Some(m) = g.messages.iter_mut().find(|m| m.id == msg_id) {
          if let Some(s) = status {
            m.status = s.into();
          }
          if let Some(c) = content {
            m.content = c;
          }
          if let Some(e) = error {
            m.error = e;
          }
        }
      }
    }
    if persist {
      self.persist_and_emit(app).await;
    } else {
      self.emit_snapshot(app).await;
    }
  }

  async fn run_review_pipeline(
    self: &Arc<Self>,
    app: &AppHandle,
    group_id: &str,
    raw_content: &str,
    jobs: Vec<(EligibleMember, String, Option<String>)>,
  ) {
    let draft_job = &jobs[0];
    let draft_instr = build_review_stage_instruction("draft", "", &draft_job.0.alias, &[]);
    let Some((draft_m, draft_reply)) = self
      .run_member_turn_with_failover(
        app,
        group_id,
        draft_job.0.clone(),
        &draft_job.1,
        raw_content,
        Some(&draft_instr),
        0,
        draft_job.2.clone(),
      )
      .await
    else {
      for rest in jobs.iter().skip(1) {
        self
          .update_msg(
            app,
            group_id,
            &rest.1,
            Some("error"),
            None,
            Some(Some("初稿失败，评审已跳过".into())),
            true,
          )
          .await;
      }
      return;
    };
    let has_synth = jobs.len() >= 3;
    let crit_slice = if has_synth {
      &jobs[1..jobs.len() - 1]
    } else {
      &jobs[1..]
    };
    let crit_instr = build_review_stage_instruction("critique", &draft_reply, &draft_m.alias, &[]);
    let mut critiques = Vec::new();
    for cj in crit_slice {
      if let Some((cm, cr)) = self
        .run_member_turn_with_failover(
          app,
          group_id,
          cj.0.clone(),
          &cj.1,
          raw_content,
          Some(&crit_instr),
          0,
          cj.2.clone(),
        )
        .await
      {
        critiques.push((cm.alias, cr));
      }
    }
    if has_synth {
      if let Some(synth_job) = jobs.last() {
        let synth_instr =
          build_review_stage_instruction("synthesis", &draft_reply, &draft_m.alias, &critiques);
        let _ = self
          .run_member_turn_with_failover(
            app,
            group_id,
            synth_job.0.clone(),
            &synth_job.1,
            raw_content,
            Some(&synth_instr),
            0,
            synth_job.2.clone(),
          )
          .await;
      }
    }
  }

  #[allow(clippy::too_many_arguments)]
  async fn run_member_turn_with_failover(
    self: &Arc<Self>,
    app: &AppHandle,
    group_id: &str,
    member: EligibleMember,
    msg_id: &str,
    raw_content: &str,
    stage_instr: Option<&str>,
    hop_depth: i32,
    auto_ch: Option<String>,
  ) -> Option<(EligibleMember, String)> {
    if let Some(reply) = self
      .run_single_member_turn(
        app,
        group_id,
        &member,
        msg_id,
        raw_content,
        stage_instr,
        hop_depth,
      )
      .await
    {
      let mut st = self.inner.lock().await;
      st.sticky_channel_account.insert(
        format!("{group_id}:{}", member.key.kind),
        member.key.clone(),
      );
      st.cooldown_until_ms.remove(&member.key.key_id());
      return Some((member, reply));
    }
    {
      let mut st = self.inner.lock().await;
      st.cooldown_until_ms
        .insert(member.key.key_id(), now_ms() + AUTO_ROUTE_COOLDOWN_MS);
    }
    let ch = auto_ch?;
    let next_m = {
      let mut st = self.inner.lock().await;
      let g = st
        .store
        .group_chats
        .iter()
        .find(|g| g.id == group_id)?
        .clone();
      let eligible = Self::eligible_members_locked(&st, &g);
      let picked =
        Self::pick_auto_channel_locked(&st, &g, &ch, &eligible, &[member.key.clone()]).ok()?;
      st.last_assigned_ms.insert(picked.key.key_id(), now_ms());
      if let Some(gr) = st.store.group_chats.iter_mut().find(|g| g.id == group_id) {
        if let Some(m) = gr.messages.iter_mut().find(|m| m.id == msg_id) {
          m.sender = Some(picked.key.clone());
          m.sender_name = picked.alias.clone();
          m.status = "queued".into();
          m.content.clear();
          m.error = None;
        }
      }
      picked
    };
    self.persist_and_emit(app).await;
    if let Some(reply2) = self
      .run_single_member_turn(
        app,
        group_id,
        &next_m,
        msg_id,
        raw_content,
        stage_instr,
        hop_depth,
      )
      .await
    {
      return Some((next_m, reply2));
    }
    None
  }

  #[allow(clippy::too_many_arguments)]
  async fn run_single_member_turn(
    self: &Arc<Self>,
    app: &AppHandle,
    group_id: &str,
    member: &EligibleMember,
    msg_id: &str,
    raw_content: &str,
    stage_instr: Option<&str>,
    hop_depth: i32,
  ) -> Option<String> {
    let busy_key = member.key.key_id();
    {
      let mut st = self.inner.lock().await;
      *st
        .in_flight_group_counts
        .entry(busy_key.clone())
        .or_insert(0) += 1;
      st.busy_members.insert(busy_key.clone());
    }
    loop {
      let acquired = {
        let mut st = self.inner.lock().await;
        if !st.active_member_turns.contains(&busy_key) {
          st.active_member_turns.insert(busy_key.clone());
          true
        } else {
          false
        }
      };
      if acquired {
        break;
      }
      tokio::time::sleep(Duration::from_millis(250)).await;
    }

    let result = self
      .execute_member_turn_inner(
        app,
        group_id,
        member,
        msg_id,
        raw_content,
        stage_instr,
        hop_depth,
      )
      .await;

    {
      let mut st = self.inner.lock().await;
      st.active_member_turns.remove(&busy_key);
      if let Some(c) = st.in_flight_group_counts.get_mut(&busy_key) {
        *c = c.saturating_sub(1);
        if *c == 0 {
          st.in_flight_group_counts.remove(&busy_key);
          st.busy_members.remove(&busy_key);
        }
      }
      Self::apply_layout_locked(app, &mut st);
    }
    result
  }

  #[allow(clippy::too_many_arguments)]
  async fn execute_member_turn_inner(
    self: &Arc<Self>,
    app: &AppHandle,
    group_id: &str,
    member: &EligibleMember,
    msg_id: &str,
    raw_content: &str,
    stage_instr: Option<&str>,
    hop_depth: i32,
  ) -> Option<String> {
    let (prompts, fp, sync_key, ext_agent, adapter_overrides) = {
      let st = self.inner.lock().await;
      let g = st
        .store
        .group_chats
        .iter()
        .find(|g| g.id == group_id)?
        .clone();
      let eligible = Self::eligible_members_locked(&st, &g);
      let role = g
        .member_roles
        .iter()
        .find(|r| r.member == member.key)
        .map(|r| r.role.as_str())
        .unwrap_or("");
      let skills_fp = g
        .shared_skills
        .iter()
        .filter(|s| s.enabled)
        .map(|s| s.name.as_str())
        .collect::<Vec<_>>()
        .join(",");
      let fp = format!("{}|{skills_fp}|{role}", g.shared_context);
      let sync_key = format!("{group_id}|{}", member.key.key_id());
      let include_k = member.key.kind != "muse"
        || st.group_context_synced.get(&sync_key).map(String::as_str) != Some(fp.as_str());
      let prompts = build_group_member_prompt(
        &g,
        &member.key,
        &member.alias,
        &eligible,
        raw_content,
        stage_instr,
        include_k,
        hop_depth,
      );
      let ext = st
        .store
        .external_agents
        .iter()
        .find(|e| e.id == member.key.id)
        .cloned();
      (
        prompts,
        fp,
        sync_key,
        ext,
        st.store.site_adapter_overrides.clone(),
      )
    };

    self
      .update_msg(
        app,
        group_id,
        msg_id,
        Some("sending"),
        None,
        Some(None),
        false,
      )
      .await;

    if member.key.kind == "api" || member.key.kind == "cli" {
      let Some(ext) = ext_agent else {
        self
          .update_msg(
            app,
            group_id,
            msg_id,
            Some("error"),
            None,
            Some(Some("外部成员已被删除".into())),
            true,
          )
          .await;
        return None;
      };
      let res = if ext.kind == "openai_api" {
        execute_openai_api_turn(&ext, &prompts.system_prompt, &prompts.user_prompt, |_| {}).await
      } else {
        execute_local_cli_turn(&ext, &prompts.combined_web_prompt, |_| {}).await
      };
      match res {
        Ok(reply) => {
          self
            .update_msg(
              app,
              group_id,
              msg_id,
              Some("done"),
              Some(reply.clone()),
              Some(None),
              true,
            )
            .await;
          return Some(reply);
        }
        Err(e) => {
          self
            .update_msg(
              app,
              group_id,
              msg_id,
              Some("error"),
              None,
              Some(Some(e)),
              true,
            )
            .await;
          return None;
        }
      }
    }

    let label = match self.ensure_account_view(app, &member.key.id, false).await {
      Ok(l) => l,
      Err(e) => {
        self
          .update_msg(
            app,
            group_id,
            msg_id,
            Some("error"),
            None,
            Some(Some(e)),
            true,
          )
          .await;
        return None;
      }
    };
    let Some(wv) = app.get_webview(&label) else {
      return None;
    };
    let _ = wv.eval("window.__museSetBgSuspended && window.__museSetBgSuspended(false);");
    for _ in 0..40 {
      if self
        .inner
        .lock()
        .await
        .warm_pool
        .get(&member.key.id)
        .map(|e| e.ready)
        .unwrap_or(false)
      {
        break;
      }
      tokio::time::sleep(Duration::from_millis(350)).await;
    }

    let _ = Self::eval_json(&wv, muse_scripts::WAKE_GROUP_WEBVIEW_JS).await;
    tokio::time::sleep(Duration::from_millis(380)).await;
    let host = wv
      .url()
      .ok()
      .and_then(|u| u.host_str().map(String::from))
      .unwrap_or_else(|| "muse.ai".into());
    let adapter = resolve_adapter_for_host(&adapter_overrides, &host);
    let job_id = format!("job_{}", &uuid::Uuid::new_v4().to_string()[..8]);
    let send_js =
      muse_scripts::build_group_send_js(&adapter, &job_id, &prompts.combined_web_prompt);

    let mut send_obj = Value::Null;
    for attempt in 0..20 {
      if let Some(v) = Self::eval_json(&wv, &send_js).await {
        let ok = v.get("ok").and_then(|b| b.as_bool()).unwrap_or(false);
        let st = v
          .get("status")
          .and_then(|s| s.as_str())
          .unwrap_or("error")
          .to_string();
        send_obj = v;
        if ok || (st != "no_composer" && st != "retry_soon") || attempt == 19 {
          break;
        }
      }
      tokio::time::sleep(Duration::from_millis(500)).await;
    }

    if send_obj.get("ok").and_then(|b| b.as_bool()) != Some(true) {
      let st = send_obj
        .get("status")
        .and_then(|s| s.as_str())
        .unwrap_or("error");
      let final_st = if st == "needs_auth" || st == "logged_out" {
        "needs_auth"
      } else {
        "error"
      };
      let err = send_obj
        .get("error")
        .and_then(|s| s.as_str())
        .unwrap_or("发送失败")
        .to_string();
      self
        .update_msg(
          app,
          group_id,
          msg_id,
          Some(final_st),
          None,
          Some(Some(err)),
          true,
        )
        .await;
      return None;
    }

    {
      self
        .inner
        .lock()
        .await
        .group_context_synced
        .insert(sync_key, fp);
    }
    self
      .update_msg(
        app,
        group_id,
        msg_id,
        Some("streaming"),
        Some(String::new()),
        Some(None),
        false,
      )
      .await;

    let poll_js = muse_scripts::build_group_poll_js(&adapter, &job_id, &member.alias);
    let mut last_real = String::new();
    let mut last_disp = String::new();
    for _ in 0..400 {
      tokio::time::sleep(Duration::from_millis(450)).await;
      let Some(p) = Self::eval_json(&wv, &poll_js).await else {
        continue;
      };
      let state = p
        .get("state")
        .and_then(|s| s.as_str())
        .unwrap_or("streaming");
      let transient = p
        .get("transient")
        .and_then(|b| b.as_bool())
        .unwrap_or(false);
      let txt = p
        .get("text")
        .and_then(|s| s.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
      if state == "streaming" {
        if !transient && !txt.is_empty() {
          last_real = txt.clone();
          if txt != last_disp {
            last_disp = txt.clone();
            self
              .update_msg(
                app,
                group_id,
                msg_id,
                Some("streaming"),
                Some(txt),
                None,
                false,
              )
              .await;
          }
        } else if transient && last_real.is_empty() && !txt.is_empty() && txt != last_disp {
          last_disp = txt.clone();
          self
            .update_msg(
              app,
              group_id,
              msg_id,
              Some("streaming"),
              Some(txt),
              None,
              false,
            )
            .await;
        }
      } else if state == "done" {
        let final_txt = if !txt.is_empty() { txt } else { last_real };
        self
          .update_msg(
            app,
            group_id,
            msg_id,
            Some("done"),
            Some(final_txt.clone()),
            Some(None),
            true,
          )
          .await;
        return Some(final_txt);
      } else {
        let final_st = if state == "needs_auth" {
          "needs_auth"
        } else {
          "error"
        };
        let err = p
          .get("error")
          .and_then(|s| s.as_str())
          .unwrap_or("回复异常")
          .to_string();
        self
          .update_msg(
            app,
            group_id,
            msg_id,
            Some(final_st),
            Some(last_real),
            Some(Some(err)),
            true,
          )
          .await;
        return None;
      }
    }
    if !last_real.is_empty() {
      self
        .update_msg(
          app,
          group_id,
          msg_id,
          Some("done"),
          Some(last_real.clone()),
          Some(None),
          true,
        )
        .await;
      return Some(last_real);
    }
    self
      .update_msg(
        app,
        group_id,
        msg_id,
        Some("error"),
        Some(String::new()),
        Some(Some("等待回复超时".into())),
        true,
      )
      .await;
    None
  }

  pub async fn set_relay_state(&self, app: &AppHandle, next: RelayState) {
    {
      let mut st = self.inner.lock().await;
      st.relay_state = next;
    }
    self.emit_snapshot(app).await;
  }

  pub async fn update_relay_state<F>(&self, app: &AppHandle, f: F)
  where
    F: FnOnce(&mut RelayState),
  {
    {
      let mut st = self.inner.lock().await;
      f(&mut st.relay_state);
    }
    self.emit_snapshot(app).await;
  }

  pub async fn handle_relay_rpc(
    self: &Arc<Self>,
    app: &AppHandle,
    method: &str,
    params: Value,
  ) -> Result<Value, String> {
    match method {
      "relay.snapshot" => {
        let st = self.inner.lock().await;
        let acc_list: Vec<Value> = st
          .store
          .accounts
          .iter()
          .map(|acc| {
            json!({
              "id": acc.id,
              "alias": acc.alias,
              "email": acc.email,
              "avatarUrl": acc.avatar_url,
              "authState": acc.auth_state,
              "botState": st.account_bot_states.get(&acc.id).cloned().unwrap_or_else(|| "idle".into()),
              "quotaText": acc.quota_text,
              "quotaPercent": acc.quota_percent,
              "quotaDetail": acc.quota_detail,
              "pinned": acc.pinned,
              "tags": acc.tags,
              "warm": st.warm_pool.get(&acc.id).map(|w| w.ready).unwrap_or(false),
            })
          })
          .collect();
        let grp_list: Vec<Value> = st
          .store
          .group_chats
          .iter()
          .map(|g| {
            let members: Vec<Value> = g
              .members
              .iter()
              .map(|m| {
                let name = if m.kind == "muse" {
                  st.store
                    .accounts
                    .iter()
                    .find(|a| a.id == m.id)
                    .map(|a| a.alias.clone())
                    .unwrap_or_else(|| "Muse".into())
                } else {
                  st.store
                    .external_agents
                    .iter()
                    .find(|e| e.id == m.id)
                    .map(|e| e.name.clone())
                    .unwrap_or_else(|| m.id.clone())
                };
                json!({ "kind": m.kind, "id": m.id, "name": name })
              })
              .collect();
            let last_preview: String = g
              .messages
              .last()
              .map(|m| m.content.trim().chars().take(80).collect())
              .unwrap_or_default();
            json!({
              "id": g.id,
              "name": g.name,
              "workflowMode": g.workflow_mode,
              "members": members,
              "messageCount": g.messages.len(),
              "lastPreview": last_preview,
            })
          })
          .collect();
        let qp_list: Vec<Value> = st
          .store
          .quick_prompts
          .iter()
          .map(|qp| json!({ "id": qp.id, "label": qp.label, "content": qp.content }))
          .collect();
        let host_name = std::env::var("COMPUTERNAME")
          .or_else(|_| std::env::var("HOSTNAME"))
          .unwrap_or_else(|_| "Windows PC".into());
        Ok(json!({
          "hostName": host_name,
          "platform": "win32",
          "appVersion": st.update_state.current_version,
          "activeAccountId": st.active_account_id,
          "accounts": acc_list,
          "groups": grp_list,
          "quickPrompts": qp_list,
          "ts": now_ms(),
        }))
      }

      "relay.getChat" => {
        let acc_id = params
          .get("accountId")
          .and_then(|v| v.as_str())
          .ok_or("缺少 accountId")?;
        let label = self.ensure_account_view(app, acc_id, false).await?;
        for _ in 0..24 {
          let ready = self
            .inner
            .lock()
            .await
            .warm_pool
            .get(acc_id)
            .map(|e| e.ready)
            .unwrap_or(false);
          if ready {
            break;
          }
          tokio::time::sleep(Duration::from_millis(250)).await;
        }
        let wv = app.get_webview(&label).ok_or("账号视图不可用")?;
        let _ = wv.eval(muse_scripts::WAKE_GROUP_WEBVIEW_JS);
        let mut obj = json!({});
        for attempt in 0..6 {
          obj = Self::eval_json(&wv, muse_scripts::RELAY_READ_CHAT_JS)
            .await
            .unwrap_or_else(|| json!({}));
          let has_msgs = obj
            .get("messages")
            .and_then(|v| v.as_array())
            .map(|a| !a.is_empty())
            .unwrap_or(false);
          let has_comp = obj
            .get("hasComposer")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
          let body_len = obj.get("bodyLen").and_then(|v| v.as_u64()).unwrap_or(0);
          if has_msgs || (has_comp && body_len >= 80 && attempt >= 2) {
            break;
          }
          if attempt < 5 {
            tokio::time::sleep(Duration::from_millis(450)).await;
          }
        }
        let bot_state = self
          .inner
          .lock()
          .await
          .account_bot_states
          .get(acc_id)
          .cloned()
          .unwrap_or_else(|| "idle".into());
        let url_str = wv
          .url()
          .ok()
          .map(|u| u.to_string())
          .unwrap_or_else(|| "https://muse.ai/".into());
        Ok(json!({
          "accountId": acc_id,
          "title": obj.get("title").and_then(|v| v.as_str()).unwrap_or("Muse"),
          "url": obj.get("url").and_then(|v| v.as_str()).unwrap_or(&url_str),
          "isGenerating": obj.get("isGenerating").and_then(|v| v.as_bool()).unwrap_or(bot_state == "working"),
          "hasPendingApproval": obj.get("hasPendingApproval").and_then(|v| v.as_bool()).unwrap_or(bot_state == "needs_auth"),
          "messages": obj.get("messages").cloned().unwrap_or_else(|| json!([])),
        }))
      }

      "relay.loadEarlierChat" => {
        let acc_id = params
          .get("accountId")
          .and_then(|v| v.as_str())
          .ok_or("缺少 accountId")?;
        let label = self.ensure_account_view(app, acc_id, false).await?;
        let wv = app.get_webview(&label).ok_or("账号视图不可用")?;
        let _ = wv.eval(muse_scripts::WAKE_GROUP_WEBVIEW_JS);
        let _ = Self::eval_json(&wv, muse_scripts::RELAY_SCROLL_EARLIER_JS).await;
        tokio::time::sleep(Duration::from_millis(700)).await;
        let obj = Self::eval_json(&wv, muse_scripts::RELAY_READ_CHAT_JS)
          .await
          .unwrap_or_else(|| json!({}));
        let bot_state = self
          .inner
          .lock()
          .await
          .account_bot_states
          .get(acc_id)
          .cloned()
          .unwrap_or_else(|| "idle".into());
        let url_str = wv
          .url()
          .ok()
          .map(|u| u.to_string())
          .unwrap_or_else(|| "https://muse.ai/".into());
        Ok(json!({
          "accountId": acc_id,
          "title": obj.get("title").and_then(|v| v.as_str()).unwrap_or("Muse"),
          "url": obj.get("url").and_then(|v| v.as_str()).unwrap_or(&url_str),
          "isGenerating": obj.get("isGenerating").and_then(|v| v.as_bool()).unwrap_or(bot_state == "working"),
          "hasPendingApproval": obj.get("hasPendingApproval").and_then(|v| v.as_bool()).unwrap_or(bot_state == "needs_auth"),
          "messages": obj.get("messages").cloned().unwrap_or_else(|| json!([])),
        }))
      }

      "relay.sendChat" => {
        let acc_id = params
          .get("accountId")
          .and_then(|v| v.as_str())
          .ok_or("缺少 accountId")?;
        let text = params
          .get("text")
          .and_then(|v| v.as_str())
          .unwrap_or("")
          .trim();
        if text.is_empty() {
          return Err("消息内容不能为空".into());
        }
        let label = self.ensure_account_view(app, acc_id, false).await?;
        let wv = app.get_webview(&label).ok_or("账号视图不可用")?;
        let _ = wv.eval(muse_scripts::WAKE_GROUP_WEBVIEW_JS);
        let overrides = self.inner.lock().await.store.site_adapter_overrides.clone();
        let host = wv
          .url()
          .ok()
          .and_then(|u| u.host_str().map(String::from))
          .unwrap_or_else(|| "muse.ai".into());
        let adapter = resolve_adapter_for_host(&overrides, &host);
        let job_id = format!("relay_{}", &uuid::Uuid::new_v4().to_string()[..8]);
        let send_js = muse_scripts::build_group_send_js(&adapter, &job_id, text);
        let mut ok_sent = false;
        let mut last_err = "发送失败，请确认账号已登录且页面加载完成".to_string();
        for attempt in 0..8 {
          if let Some(v) = Self::eval_json(&wv, &send_js).await {
            if v.get("ok").and_then(|b| b.as_bool()) == Some(true) {
              ok_sent = true;
              break;
            }
            let st = v.get("status").and_then(|s| s.as_str()).unwrap_or("");
            if let Some(e) = v.get("error").and_then(|s| s.as_str()) {
              last_err = e.to_string();
            }
            if st != "no_composer" && st != "retry_soon" {
              break;
            }
          }
          if attempt < 7 {
            tokio::time::sleep(Duration::from_millis(450)).await;
          }
        }
        if !ok_sent {
          return Err(last_err);
        }
        {
          self
            .inner
            .lock()
            .await
            .account_bot_states
            .insert(acc_id.to_string(), "working".into());
        }
        self.emit_snapshot(app).await;
        Ok(json!({ "sent": true, "accountId": acc_id }))
      }

      "relay.newChat" => {
        let acc_id = params
          .get("accountId")
          .and_then(|v| v.as_str())
          .ok_or("缺少 accountId")?;
        let label = self.ensure_account_view(app, acc_id, false).await?;
        if let Some(wv) = app.get_webview(&label) {
          let _ = wv.navigate(Url::parse("https://muse.ai/").unwrap());
        }
        Ok(json!({ "ok": true }))
      }

      "relay.listThreads" => {
        let acc_id = params
          .get("accountId")
          .and_then(|v| v.as_str())
          .ok_or("缺少 accountId")?;
        let label = self.ensure_account_view(app, acc_id, false).await?;
        let wv = app.get_webview(&label).ok_or("账号视图不可用")?;
        let mut obj = Self::eval_json(&wv, muse_scripts::RELAY_LIST_THREADS_JS)
          .await
          .unwrap_or_else(|| json!({}));
        let need_open = obj
          .get("threads")
          .and_then(|v| v.as_array())
          .map(|a| {
            a.is_empty()
              || (a.len() == 1 && a[0].get("isSideChat").and_then(|b| b.as_bool()) != Some(true))
          })
          .unwrap_or(true);
        if need_open {
          if let Some(op) = Self::eval_json(&wv, muse_scripts::RELAY_OPEN_SIDE_CHATS_JS).await {
            if op.get("clicked").and_then(|v| v.as_bool()) == Some(true) {
              tokio::time::sleep(Duration::from_millis(550)).await;
              if let Some(o2) = Self::eval_json(&wv, muse_scripts::RELAY_LIST_THREADS_JS).await {
                obj = o2;
              }
              if obj
                .get("threads")
                .and_then(|v| v.as_array())
                .map(|a| a.is_empty())
                .unwrap_or(true)
              {
                tokio::time::sleep(Duration::from_millis(500)).await;
                if let Some(o3) = Self::eval_json(&wv, muse_scripts::RELAY_LIST_THREADS_JS).await {
                  obj = o3;
                }
              }
            }
          }
        }
        let url_str = wv
          .url()
          .ok()
          .map(|u| u.to_string())
          .unwrap_or_else(|| "https://muse.ai/".into());
        Ok(json!({
          "accountId": acc_id,
          "url": obj.get("url").and_then(|v| v.as_str()).unwrap_or(&url_str),
          "title": obj.get("title").and_then(|v| v.as_str()).unwrap_or("Muse"),
          "threads": obj.get("threads").cloned().unwrap_or_else(|| json!([])),
          "sideChats": obj.get("sideChats").cloned().unwrap_or_else(|| json!([])),
          "spaces": obj.get("spaces").cloned().unwrap_or_else(|| json!([])),
          "navTabs": obj.get("navTabs").cloned().unwrap_or_else(|| json!([])),
          "newSideChatLabel": obj.get("newSideChatLabel").and_then(|v| v.as_str()).unwrap_or(""),
          "newSpaceLabel": obj.get("newSpaceLabel").and_then(|v| v.as_str()).unwrap_or(""),
        }))
      }

      "relay.listSpaces" => {
        let acc_id = params
          .get("accountId")
          .and_then(|v| v.as_str())
          .ok_or("缺少 accountId")?;
        let wv_label = self.ensure_account_view(app, acc_id, false).await?;
        let wv = app.get_webview(&wv_label).ok_or("账号视图不可用")?;
        let mut obj = Self::eval_json(&wv, muse_scripts::RELAY_LIST_THREADS_JS)
          .await
          .unwrap_or_else(|| json!({}));
        let mut empty_spaces = obj
          .get("spaces")
          .and_then(|v| v.as_array())
          .map(|a| a.is_empty())
          .unwrap_or(true);
        if empty_spaces {
          let clicked_sp = Self::eval_json(&wv, muse_scripts::RELAY_OPEN_SPACES_JS)
            .await
            .and_then(|v| v.get("clicked").and_then(|b| b.as_bool()))
            .unwrap_or(false);
          if clicked_sp {
            tokio::time::sleep(Duration::from_millis(550)).await;
            if let Some(o2) = Self::eval_json(&wv, muse_scripts::RELAY_LIST_THREADS_JS).await {
              obj = o2;
              empty_spaces = obj
                .get("spaces")
                .and_then(|v| v.as_array())
                .map(|a| a.is_empty())
                .unwrap_or(true);
            }
          }
        }
        if empty_spaces {
          let clicked_side = Self::eval_json(&wv, muse_scripts::RELAY_OPEN_SIDE_CHATS_JS)
            .await
            .and_then(|v| v.get("clicked").and_then(|b| b.as_bool()))
            .unwrap_or(false);
          if clicked_side {
            tokio::time::sleep(Duration::from_millis(550)).await;
            if let Some(o3) = Self::eval_json(&wv, muse_scripts::RELAY_LIST_THREADS_JS).await {
              obj = o3;
            }
          }
        }
        let view_obj = Self::eval_json(&wv, muse_scripts::RELAY_READ_SECTION_VIEW_JS)
          .await
          .unwrap_or_else(|| json!({}));
        let url_str = wv
          .url()
          .ok()
          .map(|u| u.to_string())
          .unwrap_or_else(|| "https://muse.ai/".into());
        Ok(json!({
          "accountId": acc_id,
          "title": obj.get("title").and_then(|v| v.as_str()).unwrap_or("空间"),
          "url": obj.get("url").and_then(|v| v.as_str()).unwrap_or(&url_str),
          "spaces": obj.get("spaces").cloned().unwrap_or_else(|| json!([])),
          "items": view_obj.get("items").cloned().unwrap_or_else(|| json!([])),
          "actions": view_obj.get("actions").cloned().unwrap_or_else(|| json!([])),
          "navTabs": obj.get("navTabs").cloned().or_else(|| view_obj.get("navTabs").cloned()).unwrap_or_else(|| json!([])),
          "newSpaceLabel": obj.get("newSpaceLabel").and_then(|v| v.as_str()).unwrap_or(""),
          "summaryText": view_obj.get("summaryText").and_then(|v| v.as_str()).unwrap_or(""),
          "hasIframe": view_obj.get("hasIframe").and_then(|v| v.as_bool()).unwrap_or(false),
        }))
      }

      "relay.openSpace" => {
        let acc_id = params
          .get("accountId")
          .and_then(|v| v.as_str())
          .ok_or("缺少 accountId")?;
        let href = params
          .get("href")
          .and_then(|v| v.as_str())
          .map(|s| s.trim())
          .filter(|s| !s.is_empty());
        let label_txt = params
          .get("label")
          .and_then(|v| v.as_str())
          .map(|s| s.trim())
          .filter(|s| !s.is_empty());
        let wv_label = self.ensure_account_view(app, acc_id, false).await?;
        let wv = app.get_webview(&wv_label).ok_or("账号视图不可用")?;
        if href.is_some() || label_txt.is_some() {
          let click_js = muse_scripts::build_relay_click_item_js(href, label_txt);
          let mut ok_click = Self::eval_json(&wv, &click_js)
            .await
            .and_then(|v| v.get("ok").and_then(|b| b.as_bool()))
            .unwrap_or(false);
          if !ok_click {
            let clicked_sp = Self::eval_json(&wv, muse_scripts::RELAY_OPEN_SPACES_JS)
              .await
              .and_then(|v| v.get("clicked").and_then(|b| b.as_bool()))
              .unwrap_or(false);
            if !clicked_sp {
              let _ = Self::eval_json(&wv, muse_scripts::RELAY_OPEN_SIDE_CHATS_JS).await;
            }
            tokio::time::sleep(Duration::from_millis(500)).await;
            ok_click = Self::eval_json(&wv, &click_js)
              .await
              .and_then(|v| v.get("ok").and_then(|b| b.as_bool()))
              .unwrap_or(false);
          }
          if !ok_click {
            if let Some(h) = href {
              if let Ok(u) = Url::parse(h) {
                if let Some(host) = u.host_str() {
                  if host == "muse.ai" || host.ends_with(".muse.ai") {
                    let _ = wv.navigate(u);
                  }
                }
              }
            }
          }
          tokio::time::sleep(Duration::from_millis(700)).await;
        } else {
          tokio::time::sleep(Duration::from_millis(200)).await;
        }
        let mut html_obj = json!({});
        for attempt in 0..8 {
          if let Some(o) = Self::eval_json(&wv, muse_scripts::RELAY_CAPTURE_SPACE_HTML_JS).await {
            html_obj = o;
            let tlen = html_obj
              .get("textLen")
              .and_then(|v| v.as_u64())
              .unwrap_or(0);
            if tlen >= 25 && attempt >= 1 {
              break;
            }
          }
          if attempt < 7 {
            tokio::time::sleep(Duration::from_millis(450)).await;
          }
        }
        let view_obj = Self::eval_json(&wv, muse_scripts::RELAY_READ_SECTION_VIEW_JS)
          .await
          .unwrap_or_else(|| json!({}));
        let chat_obj = Self::eval_json(&wv, muse_scripts::RELAY_READ_CHAT_JS)
          .await
          .unwrap_or_else(|| json!({}));
        let url_str = wv
          .url()
          .ok()
          .map(|u| u.to_string())
          .unwrap_or_else(|| "https://muse.ai/".into());
        let title_str = label_txt
          .or_else(|| view_obj.get("title").and_then(|v| v.as_str()))
          .unwrap_or("空间");
        let summary_str = html_obj
          .get("summaryText")
          .and_then(|v| v.as_str())
          .filter(|s| !s.is_empty())
          .or_else(|| view_obj.get("summaryText").and_then(|v| v.as_str()))
          .unwrap_or("");
        Ok(json!({
          "accountId": acc_id,
          "title": title_str,
          "url": view_obj.get("url").and_then(|v| v.as_str()).unwrap_or(&url_str),
          "tabs": view_obj.get("tabs").cloned().unwrap_or_else(|| json!([])),
          "items": view_obj.get("items").cloned().unwrap_or_else(|| json!([])),
          "actions": view_obj.get("actions").cloned().unwrap_or_else(|| json!([])),
          "summaryText": summary_str,
          "spaceHtml": html_obj.get("html").and_then(|v| v.as_str()).unwrap_or(""),
          "spaceCss": html_obj.get("css").and_then(|v| v.as_str()).unwrap_or(""),
          "spaceLinks": html_obj.get("links").cloned().unwrap_or_else(|| json!([])),
          "spaceBaseUrl": html_obj.get("baseUrl").and_then(|v| v.as_str()).unwrap_or(&url_str),
          "spaceHtmlClass": html_obj.get("htmlClass").and_then(|v| v.as_str()).unwrap_or(""),
          "spaceHtmlTheme": html_obj.get("htmlTheme").and_then(|v| v.as_str()).unwrap_or(""),
          "spaceHtmlStyle": html_obj.get("htmlStyle").and_then(|v| v.as_str()).unwrap_or(""),
          "spaceIsFullDoc": html_obj.get("isFullDoc").and_then(|v| v.as_bool()).unwrap_or(false),
          "visibleTextLen": html_obj.get("visibleTextLen").and_then(|v| v.as_u64()).unwrap_or(0),
          "spaceBg": html_obj.get("bodyBg").and_then(|v| v.as_str()).unwrap_or(""),
          "spaceColor": html_obj.get("bodyColor").and_then(|v| v.as_str()).unwrap_or(""),
          "spaceSource": html_obj.get("sourceKind").and_then(|v| v.as_str()).unwrap_or("main"),
          "hasIframe": view_obj.get("hasIframe").and_then(|v| v.as_bool()).unwrap_or(false),
          "hasCrossOriginIframe": view_obj.get("hasCrossOriginIframe").and_then(|v| v.as_bool()).unwrap_or(false),
          "cropRect": view_obj.get("cropRect").cloned().unwrap_or(serde_json::Value::Null),
          "hasComposer": chat_obj.get("hasComposer").and_then(|v| v.as_bool()).unwrap_or(false),
          "isGenerating": chat_obj.get("isGenerating").and_then(|v| v.as_bool()).unwrap_or(false),
          "messages": chat_obj.get("messages").cloned().unwrap_or_else(|| json!([])),
        }))
      }

      "relay.interactSpace" => {
        let acc_id = params
          .get("accountId")
          .and_then(|v| v.as_str())
          .ok_or("缺少 accountId")?;
        let action = params
          .get("action")
          .and_then(|v| v.as_str())
          .unwrap_or("refresh")
          .to_lowercase();
        let wv_label = self.ensure_account_view(app, acc_id, false).await?;
        let wv = app.get_webview(&wv_label).ok_or("账号视图不可用")?;
        let crop = params.get("cropRect");
        let cx = crop
          .and_then(|c| c.get("x"))
          .and_then(|v| v.as_f64())
          .unwrap_or(0.0);
        let cy = crop
          .and_then(|c| c.get("y"))
          .and_then(|v| v.as_f64())
          .unwrap_or(0.0);
        let cw = crop
          .and_then(|c| c.get("w"))
          .and_then(|v| v.as_f64())
          .unwrap_or(900.0);
        let ch = crop
          .and_then(|c| c.get("h"))
          .and_then(|v| v.as_f64())
          .unwrap_or(700.0);
        if action == "clickact" {
          let act_id = params.get("actId").and_then(|v| v.as_str()).unwrap_or("");
          let act_lbl = params.get("label").and_then(|v| v.as_str()).unwrap_or("");
          let js = muse_scripts::build_relay_click_act_js(act_id, act_lbl);
          let _ = Self::eval_json(&wv, &js).await;
          tokio::time::sleep(Duration::from_millis(600)).await;
        } else if action == "tap" {
          let rx = params
            .get("rx")
            .and_then(|v| v.as_f64())
            .unwrap_or(0.5)
            .clamp(0.0, 1.0);
          let ry = params
            .get("ry")
            .and_then(|v| v.as_f64())
            .unwrap_or(0.5)
            .clamp(0.0, 1.0);
          let js = muse_scripts::build_relay_tap_point_js(cx + rx * cw, cy + ry * ch);
          let _ = Self::eval_json(&wv, &js).await;
          tokio::time::sleep(Duration::from_millis(550)).await;
        } else if action == "scroll" {
          let dy = params
            .get("deltaY")
            .and_then(|v| v.as_f64())
            .unwrap_or(420.0);
          let js = muse_scripts::build_relay_scroll_space_js(cx + cw * 0.5, cy + ch * 0.5, dy);
          let _ = Self::eval_json(&wv, &js).await;
          tokio::time::sleep(Duration::from_millis(350)).await;
        } else {
          tokio::time::sleep(Duration::from_millis(250)).await;
        }
        let html_obj = Self::eval_json(&wv, muse_scripts::RELAY_CAPTURE_SPACE_HTML_JS)
          .await
          .unwrap_or_else(|| json!({}));
        let view_obj = Self::eval_json(&wv, muse_scripts::RELAY_READ_SECTION_VIEW_JS)
          .await
          .unwrap_or_else(|| json!({}));
        let chat_obj = Self::eval_json(&wv, muse_scripts::RELAY_READ_CHAT_JS)
          .await
          .unwrap_or_else(|| json!({}));
        let url_str = wv
          .url()
          .ok()
          .map(|u| u.to_string())
          .unwrap_or_else(|| "https://muse.ai/".into());
        let title_str = params
          .get("title")
          .and_then(|v| v.as_str())
          .filter(|s| !s.trim().is_empty())
          .or_else(|| view_obj.get("title").and_then(|v| v.as_str()))
          .unwrap_or("空间");
        let summary_str = html_obj
          .get("summaryText")
          .and_then(|v| v.as_str())
          .filter(|s| !s.is_empty())
          .or_else(|| view_obj.get("summaryText").and_then(|v| v.as_str()))
          .unwrap_or("");
        Ok(json!({
          "accountId": acc_id,
          "title": title_str,
          "url": view_obj.get("url").and_then(|v| v.as_str()).unwrap_or(&url_str),
          "tabs": view_obj.get("tabs").cloned().unwrap_or_else(|| json!([])),
          "items": view_obj.get("items").cloned().unwrap_or_else(|| json!([])),
          "actions": view_obj.get("actions").cloned().unwrap_or_else(|| json!([])),
          "summaryText": summary_str,
          "spaceHtml": html_obj.get("html").and_then(|v| v.as_str()).unwrap_or(""),
          "spaceCss": html_obj.get("css").and_then(|v| v.as_str()).unwrap_or(""),
          "spaceLinks": html_obj.get("links").cloned().unwrap_or_else(|| json!([])),
          "spaceBaseUrl": html_obj.get("baseUrl").and_then(|v| v.as_str()).unwrap_or(&url_str),
          "spaceHtmlClass": html_obj.get("htmlClass").and_then(|v| v.as_str()).unwrap_or(""),
          "spaceHtmlTheme": html_obj.get("htmlTheme").and_then(|v| v.as_str()).unwrap_or(""),
          "spaceHtmlStyle": html_obj.get("htmlStyle").and_then(|v| v.as_str()).unwrap_or(""),
          "spaceIsFullDoc": html_obj.get("isFullDoc").and_then(|v| v.as_bool()).unwrap_or(false),
          "visibleTextLen": html_obj.get("visibleTextLen").and_then(|v| v.as_u64()).unwrap_or(0),
          "spaceBg": html_obj.get("bodyBg").and_then(|v| v.as_str()).unwrap_or(""),
          "spaceColor": html_obj.get("bodyColor").and_then(|v| v.as_str()).unwrap_or(""),
          "spaceSource": html_obj.get("sourceKind").and_then(|v| v.as_str()).unwrap_or("main"),
          "hasIframe": view_obj.get("hasIframe").and_then(|v| v.as_bool()).unwrap_or(false),
          "hasCrossOriginIframe": view_obj.get("hasCrossOriginIframe").and_then(|v| v.as_bool()).unwrap_or(false),
          "cropRect": view_obj.get("cropRect").cloned().unwrap_or(serde_json::Value::Null),
          "hasComposer": chat_obj.get("hasComposer").and_then(|v| v.as_bool()).unwrap_or(false),
          "isGenerating": chat_obj.get("isGenerating").and_then(|v| v.as_bool()).unwrap_or(false),
          "messages": chat_obj.get("messages").cloned().unwrap_or_else(|| json!([])),
        }))
      }

      "relay.selectThread" => {
        let acc_id = params
          .get("accountId")
          .and_then(|v| v.as_str())
          .ok_or("缺少 accountId")?;
        let href = params
          .get("href")
          .and_then(|v| v.as_str())
          .map(|s| s.trim())
          .filter(|s| !s.is_empty());
        let label_txt = params
          .get("label")
          .and_then(|v| v.as_str())
          .map(|s| s.trim())
          .filter(|s| !s.is_empty());
        let wv_label = self.ensure_account_view(app, acc_id, false).await?;
        let wv = app.get_webview(&wv_label).ok_or("账号视图不可用")?;
        let prev_url = wv.url().ok().map(|u| u.to_string()).unwrap_or_default();
        let click_js = muse_scripts::build_relay_click_item_js(href, label_txt);
        let mut ok_click = Self::eval_json(&wv, &click_js)
          .await
          .and_then(|v| v.get("ok").and_then(|b| b.as_bool()))
          .unwrap_or(false);
        if !ok_click {
          if let Some(op) = Self::eval_json(&wv, muse_scripts::RELAY_OPEN_SIDE_CHATS_JS).await {
            if op.get("clicked").and_then(|v| v.as_bool()) == Some(true) {
              tokio::time::sleep(Duration::from_millis(220)).await;
              ok_click = Self::eval_json(&wv, &click_js)
                .await
                .and_then(|v| v.get("ok").and_then(|b| b.as_bool()))
                .unwrap_or(false);
            }
          }
        }
        if !ok_click {
          if let Some(h) = href {
            if let Ok(u) = Url::parse(h) {
              if let Some(host) = u.host_str() {
                if host == "muse.ai" || host.ends_with(".muse.ai") {
                  let _ = wv.navigate(u);
                }
              }
            }
          }
        }
        tokio::time::sleep(Duration::from_millis(180)).await;
        for _ in 0..5 {
          let cur_url = wv.url().ok().map(|u| u.to_string()).unwrap_or_default();
          if !cur_url.is_empty() && cur_url != prev_url {
            break;
          }
          tokio::time::sleep(Duration::from_millis(120)).await;
        }
        let obj = Self::eval_json(&wv, muse_scripts::RELAY_READ_CHAT_JS)
          .await
          .unwrap_or_else(|| json!({}));
        let url_str = wv
          .url()
          .ok()
          .map(|u| u.to_string())
          .unwrap_or_else(|| "https://muse.ai/".into());
        let bot_state = self
          .inner
          .lock()
          .await
          .account_bot_states
          .get(acc_id)
          .cloned()
          .unwrap_or_else(|| "idle".into());
        Ok(json!({
          "accountId": acc_id,
          "title": obj.get("title").and_then(|v| v.as_str()).unwrap_or("Muse"),
          "url": obj.get("url").and_then(|v| v.as_str()).unwrap_or(&url_str),
          "isGenerating": obj.get("isGenerating").and_then(|v| v.as_bool()).unwrap_or(bot_state == "working"),
          "hasPendingApproval": obj.get("hasPendingApproval").and_then(|v| v.as_bool()).unwrap_or(bot_state == "needs_auth"),
          "messages": obj.get("messages").cloned().unwrap_or_else(|| json!([])),
        }))
      }

      "relay.navigateSection" => {
        let acc_id = params
          .get("accountId")
          .and_then(|v| v.as_str())
          .ok_or("缺少 accountId")?;
        let section = params
          .get("section")
          .and_then(|v| v.as_str())
          .unwrap_or("spaces")
          .to_lowercase();
        let custom_url = params
          .get("url")
          .and_then(|v| v.as_str())
          .map(|s| s.trim())
          .filter(|s| !s.is_empty());
        let click_label = params
          .get("clickLabel")
          .and_then(|v| v.as_str())
          .map(|s| s.trim())
          .filter(|s| !s.is_empty());

        if section == "focusdesktop" {
          {
            let mut st = self.inner.lock().await;
            st.active_account_id = Some(acc_id.to_string());
            st.store.last_active_account_id = Some(acc_id.to_string());
            st.active_section = "accounts".into();
          }
          let _ = self.ensure_account_view(app, acc_id, true).await;
          let _ = self.persist_and_emit(app).await;
          return Ok(json!({ "ok": true, "section": section }));
        }

        let wv_label = self.ensure_account_view(app, acc_id, false).await?;
        let wv = app.get_webview(&wv_label).ok_or("账号视图不可用")?;
        let cur_url = wv.url().ok().map(|u| u.to_string()).unwrap_or_default();
        match section.as_str() {
          "reload" => {
            let _ = wv.eval("location.reload();");
            tokio::time::sleep(Duration::from_millis(900)).await;
          }
          "chat" => {
            let _ = Self::eval_json(&wv, muse_scripts::RELAY_CLOSE_OVERLAY_JS).await;
            if cur_url.contains("/spaces") || cur_url.contains("/settings") {
              let _ = wv.navigate(Url::parse("https://muse.ai/").unwrap());
              tokio::time::sleep(Duration::from_millis(850)).await;
            }
          }
          "spaces" => {
            let _ = Self::eval_json(&wv, muse_scripts::RELAY_CLOSE_OVERLAY_JS).await;
            if !cur_url.contains("/spaces") {
              let js = muse_scripts::build_relay_click_item_js(
                Some("https://muse.ai/spaces"),
                Some("Spaces"),
              );
              let _ = Self::eval_json(&wv, &js).await;
              tokio::time::sleep(Duration::from_millis(900)).await;
            }
          }
          "settings" => {
            if let Some(op) = Self::eval_json(&wv, muse_scripts::RELAY_OPEN_MUSE_SETTINGS_JS).await
            {
              if op.get("needsSecondClick").and_then(|v| v.as_bool()) == Some(true) {
                tokio::time::sleep(Duration::from_millis(420)).await;
                let ok1 = Self::eval_json(
                  &wv,
                  &muse_scripts::build_relay_click_item_js(None, Some("设置")),
                )
                .await
                .and_then(|v| v.get("ok").and_then(|b| b.as_bool()))
                .unwrap_or(false);
                if !ok1 {
                  let _ = Self::eval_json(
                    &wv,
                    &muse_scripts::build_relay_click_item_js(None, Some("Settings")),
                  )
                  .await;
                }
              }
            }
            tokio::time::sleep(Duration::from_millis(750)).await;
          }
          "openitem" => {
            let js = muse_scripts::build_relay_click_item_js(custom_url, click_label);
            let _ = Self::eval_json(&wv, &js).await;
            tokio::time::sleep(Duration::from_millis(700)).await;
          }
          _ => {
            if let Some(u_str) = custom_url {
              if let Ok(u) = Url::parse(u_str) {
                if let Some(host) = u.host_str() {
                  if host == "muse.ai" || host.ends_with(".muse.ai") {
                    let _ = wv.navigate(u);
                    tokio::time::sleep(Duration::from_millis(850)).await;
                  }
                }
              }
            }
          }
        }
        let view_obj = Self::eval_json(&wv, muse_scripts::RELAY_READ_SECTION_VIEW_JS)
          .await
          .unwrap_or_else(|| json!({}));
        let url_str = wv
          .url()
          .ok()
          .map(|u| u.to_string())
          .unwrap_or_else(|| "https://muse.ai/".into());
        Ok(json!({
          "accountId": acc_id,
          "section": section,
          "isDialog": view_obj.get("isDialog").and_then(|v| v.as_bool()).unwrap_or(false),
          "title": view_obj.get("title").and_then(|v| v.as_str()).unwrap_or("Muse"),
          "url": view_obj.get("url").and_then(|v| v.as_str()).unwrap_or(&url_str),
          "tabs": view_obj.get("tabs").cloned().unwrap_or_else(|| json!([])),
          "items": view_obj.get("items").cloned().unwrap_or_else(|| json!([])),
          "actions": view_obj.get("actions").cloned().unwrap_or_else(|| json!([])),
          "navTabs": view_obj.get("navTabs").cloned().unwrap_or_else(|| json!([])),
          "summaryText": view_obj.get("summaryText").and_then(|v| v.as_str()).unwrap_or(""),
        }))
      }

      "relay.approvePending" => {
        let acc_id = params
          .get("accountId")
          .and_then(|v| v.as_str())
          .ok_or("缺少 accountId")?;
        let label = self
          .inner
          .lock()
          .await
          .warm_pool
          .get(acc_id)
          .map(|e| e.webview_label.clone())
          .ok_or("该账号尚未预热")?;
        let wv = app.get_webview(&label).ok_or("账号视图不可用")?;
        let obj = Self::eval_json(&wv, muse_scripts::RELAY_APPROVE_PENDING_JS)
          .await
          .unwrap_or_else(|| json!({ "ok": true, "approved": false }));
        if obj.get("approved").and_then(|v| v.as_bool()) == Some(true) {
          self
            .inner
            .lock()
            .await
            .account_bot_states
            .insert(acc_id.to_string(), "working".into());
          self.emit_snapshot(app).await;
        }
        Ok(obj)
      }

      "relay.switchBest" => {
        let current_id = params
          .get("currentAccountId")
          .and_then(|v| v.as_str())
          .map(String::from);
        let handoff = params
          .get("handoff")
          .and_then(|v| v.as_bool())
          .unwrap_or(false);
        let best = {
          let st = self.inner.lock().await;
          let mut cands: Vec<MuseAccountRecord> = st
            .store
            .accounts
            .iter()
            .filter(|a| {
              a.auth_state != "logged_out"
                && (!handoff || Some(a.id.as_str()) != current_id.as_deref())
            })
            .cloned()
            .collect();
          cands.sort_by(|a, b| {
            let qa = evaluate_account_quota(a);
            let qb = evaluate_account_quota(b);
            qa.depleted
              .cmp(&qb.depleted)
              .then(qa.tier.cmp(&qb.tier))
              .then(qa.effective_used_percent.cmp(&qb.effective_used_percent))
          });
          cands
            .into_iter()
            .next()
            .or_else(|| st.store.accounts.first().cloned())
        }
        .ok_or("暂无可用账号")?;

        if handoff {
          if let Some(src_id) = current_id {
            let src_label = self
              .inner
              .lock()
              .await
              .warm_pool
              .get(&src_id)
              .map(|e| e.webview_label.clone());
            if let Some(lbl) = src_label {
              if let Some(src_wv) = app.get_webview(&lbl) {
                if let Some(obj) = Self::eval_json(&src_wv, muse_scripts::RELAY_READ_CHAT_JS).await
                {
                  if let Some(arr) = obj.get("messages").and_then(|v| v.as_array()) {
                    let start = arr.len().saturating_sub(6);
                    let tail: Vec<String> = arr[start..]
                      .iter()
                      .map(|m| {
                        let role = if m.get("role").and_then(|v| v.as_str()) == Some("user") {
                          "用户"
                        } else {
                          "Muse"
                        };
                        let txt: String = m
                          .get("content")
                          .and_then(|v| v.as_str())
                          .unwrap_or("")
                          .chars()
                          .take(600)
                          .collect();
                        format!("[{role}] {txt}")
                      })
                      .collect();
                    if !tail.is_empty() {
                      let prompt = format!(
                        "以下是我在上一个账号刚聊到一半的对话背景，请直接衔接继续：\n\n{}\n\n请先确认已理解上下文，准备继续下一步。",
                        tail.join("\n")
                      );
                      if let Ok(dest_lbl) = self.ensure_account_view(app, &best.id, false).await {
                        if let Some(dest_wv) = app.get_webview(&dest_lbl) {
                          let js = muse_scripts::build_inject_composer_js(&prompt, false);
                          let _ = Self::eval_json(&dest_wv, &js).await;
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        } else {
          let _ = self.ensure_account_view(app, &best.id, false).await;
        }
        Ok(json!({ "accountId": best.id, "alias": best.alias }))
      }

      "relay.getGroup" => {
        let gid = params
          .get("groupId")
          .and_then(|v| v.as_str())
          .ok_or("缺少 groupId")?;
        let st = self.inner.lock().await;
        let g = st
          .store
          .group_chats
          .iter()
          .find(|x| x.id == gid)
          .ok_or("群聊不存在")?;
        let members: Vec<Value> = g
          .members
          .iter()
          .map(|m| {
            let name = if m.kind == "muse" {
              st.store
                .accounts
                .iter()
                .find(|a| a.id == m.id)
                .map(|a| a.alias.clone())
                .unwrap_or_else(|| "Muse".into())
            } else {
              st.store
                .external_agents
                .iter()
                .find(|e| e.id == m.id)
                .map(|e| e.name.clone())
                .unwrap_or_else(|| m.id.clone())
            };
            json!({ "kind": m.kind, "id": m.id, "name": name })
          })
          .collect();
        let start = g.messages.len().saturating_sub(80);
        let msgs: Vec<Value> = g.messages[start..]
          .iter()
          .map(|m| {
            json!({
              "id": m.id,
              "role": m.role,
              "senderName": m.sender_name,
              "content": m.content,
              "status": m.status,
              "error": m.error,
              "createdAtMs": m.created_at_ms,
            })
          })
          .collect();
        Ok(json!({
          "id": g.id,
          "name": g.name,
          "workflowMode": g.workflow_mode,
          "members": members,
          "messageCount": g.messages.len(),
          "lastPreview": "",
          "messages": msgs,
        }))
      }

      "relay.sendGroup" => {
        let gid = params
          .get("groupId")
          .and_then(|v| v.as_str())
          .ok_or("缺少 groupId")?;
        let text = params
          .get("text")
          .and_then(|v| v.as_str())
          .unwrap_or("")
          .trim();
        if text.is_empty() {
          return Err("消息内容不能为空".into());
        }
        let payload = json!({ "groupId": gid, "content": text });
        let _ = Box::pin(self.dispatch(app, "sendGroupMessage", vec![payload])).await?;
        Ok(json!({ "ok": true }))
      }

      "relay.refreshQuota" => {
        let ids: Vec<String> = self.inner.lock().await.warm_pool.keys().cloned().collect();
        for id in ids {
          self.probe_account_view(app, &id).await;
        }
        Ok(json!({ "ok": true }))
      }

      _ => Err(format!("未知 Relay 指令：{method}")),
    }
  }
}
