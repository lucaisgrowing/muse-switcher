use crate::models::{
  now_ms, ExternalAgentRecord, MuseAccountRecord, QuickPromptRecord, RelayVaultConfig,
  RelayVaultEmergencyTask, RelayVaultPeerRule, SkillRecord, WebDavConfig,
};
use base64::Engine;
use reqwest::Method;
use serde_json::{json, Value};
use std::fs;
use std::net::Ipv4Addr;
use std::path::{Component, Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use url::Url;

pub const MAX_FILE_BYTES: usize = 512 * 1024;
pub const AUTO_RELAY_COOLDOWN_MS: i64 = 10 * 60 * 1000;
const GOOGLE_DRIVE_API_BASE: &str = "https://www.googleapis.com/drive/v3/files";
const GOOGLE_DRIVE_UPLOAD_BASE: &str = "https://www.googleapis.com/upload/drive/v3/files";

#[derive(Debug, Clone)]
pub struct AccountVaultDocuments {
  pub slug: String,
  pub soul_md: String,
  pub skills_md: String,
  pub agents_md: String,
  pub tasks_md: String,
}

#[derive(Debug, Clone)]
pub struct EmergencyTaskWithContent {
  pub meta: RelayVaultEmergencyTask,
  pub raw_markdown: String,
}

fn make_http_client(timeout_secs: u64) -> Result<reqwest::Client, String> {
  reqwest::Client::builder()
    .timeout(Duration::from_secs(timeout_secs))
    .redirect(reqwest::redirect::Policy::none())
    .build()
    .map_err(|e| format!("初始化 HTTP 客户端失败：{e}"))
}

pub fn redact_token(text: &str, token: &str) -> String {
  let trimmed = token.trim();
  if trimmed.len() >= 6 {
    text.replace(trimmed, "[REDACTED]")
  } else {
    text.to_string()
  }
}

pub fn sanitize_vault_slug(alias: &str, account_id: &str) -> String {
  let mut ascii = String::new();
  let mut last_dash = false;
  for ch in alias.to_lowercase().chars() {
    if ch.is_ascii_alphanumeric() {
      ascii.push(ch);
      last_dash = false;
    } else if !ascii.is_empty() && !last_dash {
      ascii.push('-');
      last_dash = true;
    }
  }
  let trimmed = ascii.trim_matches('-');
  let short_alias: String = trimmed.chars().take(32).collect();

  let id_clean: String = account_id
    .to_lowercase()
    .chars()
    .filter(|c| c.is_ascii_alphanumeric())
    .take(8)
    .collect();
  let suffix = if id_clean.is_empty() {
    "acct".to_string()
  } else {
    id_clean
  };
  if short_alias.is_empty() {
    format!("muse-{suffix}")
  } else {
    format!("{short_alias}-{suffix}")
  }
}

pub fn is_safe_vault_file_name(name: &str) -> bool {
  if name.is_empty() || name.len() > 120 {
    return false;
  }
  if name.contains("..") || name.contains('/') || name.contains('\\') || name.contains('\0') {
    return false;
  }
  if !name.ends_with(".md") || name.len() <= 3 {
    return false;
  }
  name
    .bytes()
    .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
}

pub fn sanitize_vault_subdir(raw: &str) -> String {
  let normalized = raw.trim().replace('\\', "/");
  let parts: Vec<&str> = normalized
    .split('/')
    .map(|s| s.trim())
    .filter(|seg| {
      !seg.is_empty()
        && *seg != "."
        && *seg != ".."
        && seg.chars().all(|c| {
          c.is_ascii_alphanumeric()
            || matches!(c, '.' | '_' | '-')
            || ('\u{4e00}'..='\u{9fff}').contains(&c)
        })
    })
    .take(3)
    .collect();
  if parts.is_empty() {
    "Muse-Relay-Vault".to_string()
  } else {
    parts.join("/")
  }
}

pub fn remaining_quota_percent(acc: &MuseAccountRecord) -> Option<i32> {
  if let Some(d) = &acc.quota_detail {
    if d.plan_value.contains("无限") {
      return Some(100);
    }
    if let Some(used) = d.plan_used_percent {
      return Some((100 - used).clamp(0, 100));
    }
  }
  acc.quota_percent.map(|p| p.clamp(0, 100))
}

pub fn pick_next_relay_account<'a>(
  chain_ids: &[String],
  source_account_id: Option<&str>,
  accounts: &'a [MuseAccountRecord],
  threshold_remaining_pct: i32,
) -> Option<&'a MuseAccountRecord> {
  let ordered: Vec<&MuseAccountRecord> = chain_ids
    .iter()
    .filter_map(|id| accounts.iter().find(|a| &a.id == id))
    .collect();
  if ordered.is_empty() {
    return None;
  }
  let start_idx: isize = source_account_id
    .and_then(|sid| ordered.iter().position(|a| a.id == sid))
    .map(|i| i as isize)
    .unwrap_or(-1);
  let threshold = threshold_remaining_pct.clamp(0, 50);

  for step in 1..=ordered.len() {
    let idx = ((start_idx + step as isize).rem_euclid(ordered.len() as isize)) as usize;
    let cand = ordered[idx];
    if source_account_id == Some(cand.id.as_str()) {
      continue;
    }
    if cand.auth_state == "logged_out" {
      continue;
    }
    if let Some(rem) = remaining_quota_percent(cand) {
      if rem <= threshold {
        continue;
      }
    }
    return Some(cand);
  }
  None
}

pub fn should_trigger_auto_relay(
  account: &MuseAccountRecord,
  chain_ids: &[String],
  threshold_remaining_pct: i32,
  last_triggered_at_ms: Option<i64>,
  now: i64,
) -> bool {
  if !chain_ids.iter().any(|id| id == &account.id) {
    return false;
  }
  if account.auth_state == "logged_out" {
    return false;
  }
  if let Some(last) = last_triggered_at_ms {
    if now - last < AUTO_RELAY_COOLDOWN_MS {
      return false;
    }
  }
  let Some(rem) = remaining_quota_percent(account) else {
    return false;
  };
  rem <= threshold_remaining_pct.clamp(0, 50)
}

fn format_utc_iso(ts_ms: i64) -> String {
  let secs = (ts_ms / 1000).max(0);
  // Civil date from Unix days (Howard Hinnant algorithm)
  let days = secs / 86_400;
  let rem_secs = secs % 86_400;
  let hh = rem_secs / 3600;
  let mm = (rem_secs % 3600) / 60;
  let ss = rem_secs % 60;
  let z = days + 719_468;
  let era = z.div_euclid(146_097);
  let doe = (z - era * 146_097) as u64;
  let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
  let y = (yoe as i64) + era * 400;
  let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
  let mp = (5 * doy + 2) / 153;
  let d = doy - (153 * mp + 2) / 5 + 1;
  let m = if mp < 10 { mp + 3 } else { mp - 9 };
  let year = y + if m <= 2 { 1 } else { 0 };
  format!("{year:04}-{m:02}-{d:02}T{hh:02}:{mm:02}:{ss:02}Z")
}

pub fn local_date_and_hour_now() -> (String, i32) {
  #[cfg(target_os = "windows")]
  {
    #[repr(C)]
    struct SystemTimeWin {
      year: u16,
      month: u16,
      day_of_week: u16,
      day: u16,
      hour: u16,
      minute: u16,
      second: u16,
      milliseconds: u16,
    }
    extern "system" {
      fn GetLocalTime(lp_system_time: *mut SystemTimeWin);
    }
    let mut st = SystemTimeWin {
      year: 0,
      month: 0,
      day_of_week: 0,
      day: 0,
      hour: 0,
      minute: 0,
      second: 0,
      milliseconds: 0,
    };
    unsafe {
      GetLocalTime(&mut st);
    }
    if st.year >= 2020 && (1..=12).contains(&st.month) && (1..=31).contains(&st.day) {
      return (
        format!("{:04}-{:02}-{:02}", st.year, st.month, st.day),
        (st.hour as i32).clamp(0, 23),
      );
    }
  }
  let secs = SystemTime::now()
    .duration_since(UNIX_EPOCH)
    .map(|d| d.as_secs() as i64)
    .unwrap_or(0);
  let iso = format_utc_iso(secs * 1000);
  let date = iso.get(0..10).unwrap_or("1970-01-01").to_string();
  let hour = iso
    .get(11..13)
    .and_then(|s| s.parse::<i32>().ok())
    .unwrap_or(0);
  (date, hour)
}

fn truncate_chars(s: &str, max_chars: usize) -> String {
  s.chars().take(max_chars).collect()
}

pub fn build_account_vault_documents(
  account: &MuseAccountRecord,
  soul_md: &str,
  skills: &[SkillRecord],
  agents: &[ExternalAgentRecord],
  quick_prompts: &[QuickPromptRecord],
  recent_conversation_md: &str,
) -> AccountVaultDocuments {
  let iso = format_utc_iso(now_ms());
  let slug = sanitize_vault_slug(&account.alias, &account.id);

  let trimmed_soul = soul_md.trim();
  let soul_body = if trimmed_soul.is_empty() {
    format!(
      "# Soul · {}\n\n- 账号别名：{}\n- 备注：{}\n- 角色定位：通用 AI 协作助手（可在 Muse Switcher 共享接力库中自定义人设与长期记忆）\n",
      account.alias,
      account.alias,
      if account.note.is_empty() { "无" } else { &account.note }
    )
  } else {
    format!("{trimmed_soul}\n")
  };

  let enabled_skills: Vec<&SkillRecord> = skills.iter().filter(|s| s.enabled).collect();
  let mut skills_lines = vec![
    format!("# Skills Snapshot · {}", account.alias),
    format!("> Updated: {iso} · Enabled: {}/{}", enabled_skills.len(), skills.len()),
    String::new(),
  ];
  if enabled_skills.is_empty() {
    skills_lines.push("_No enabled skills._".into());
  } else {
    for sk in enabled_skills.iter().take(40) {
      skills_lines.push(format!("## {} (`{}`)", sk.name, sk.slug));
      if !sk.description.is_empty() {
        skills_lines.push(sk.description.clone());
      }
      let body = sk.content.trim();
      if !body.is_empty() {
        skills_lines.push(String::new());
        skills_lines.push(truncate_chars(body, 2000));
      }
      skills_lines.push(String::new());
    }
  }

  let mut agents_lines = vec![
    format!("# Agents & Prompts · {}", account.alias),
    format!("> Updated: {iso}"),
    String::new(),
    "## External Agents".into(),
  ];
  if agents.is_empty() {
    agents_lines.push("_No external agents configured._".into());
  } else {
    for ag in agents.iter().take(30) {
      let desc = if ag.kind == "openai_api" {
        format!("API · {}", ag.model.as_deref().unwrap_or(""))
      } else {
        format!("CLI · {}", ag.command.as_deref().unwrap_or(""))
      };
      agents_lines.push(format!("- **{}** ({desc})", ag.name));
    }
  }
  agents_lines.push(String::new());
  agents_lines.push("## Quick Prompts".into());
  if quick_prompts.is_empty() {
    agents_lines.push("_No quick prompts configured._".into());
  } else {
    for qp in quick_prompts.iter().take(30) {
      let one_line: String = qp
        .content
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
      agents_lines.push(format!("- **{}**: {}", qp.label, truncate_chars(&one_line, 240)));
    }
  }

  let rem_part = remaining_quota_percent(account)
    .map(|p| format!(" · Remaining Quota: {p}%"))
    .unwrap_or_default();
  let conv_body = recent_conversation_md.trim();
  let tasks_md = format!(
    "# Tasks & Conversation Snapshot · {}\n> Account ID: {} · Updated: {iso}{rem_part}\n\n{}\n",
    account.alias,
    account.id,
    if conv_body.is_empty() {
      "_暂无最近会话摘录（打开该账号页面后再次备份可自动抓取最新对话进度）。_".to_string()
    } else {
      truncate_chars(conv_body, 8000)
    }
  );

  AccountVaultDocuments {
    slug,
    soul_md: soul_body,
    skills_md: format!("{}\n", skills_lines.join("\n")),
    agents_md: format!("{}\n", agents_lines.join("\n")),
    tasks_md,
  }
}

pub fn build_peer_share_prompt(
  source_alias: &str,
  rule: &RelayVaultPeerRule,
  soul: Option<&str>,
  skills: Option<&str>,
  agents: Option<&str>,
  tasks: Option<&str>,
) -> String {
  let mut sections = vec![
    format!("【跨账号共享记忆同步 · 来源：{source_alias}】"),
    "请先吸收以下来自协作账号的最新共享档案，再结合当前会话继续执行任务：".to_string(),
    String::new(),
  ];
  if rule.include_soul {
    if let Some(s) = soul.map(str::trim).filter(|s| !s.is_empty()) {
      sections.push("## 1. 共享人设与记忆 (soul.md)".into());
      sections.push(truncate_chars(s, 2800));
      sections.push(String::new());
    }
  }
  if rule.include_skills {
    if let Some(s) = skills.map(str::trim).filter(|s| !s.is_empty()) {
      sections.push("## 2. 共享技能清单 (skills.md)".into());
      sections.push(truncate_chars(s, 2800));
      sections.push(String::new());
    }
  }
  if rule.include_agents {
    if let Some(s) = agents.map(str::trim).filter(|s| !s.is_empty()) {
      sections.push("## 3. 共享 Agent 与指令 (agents.md)".into());
      sections.push(truncate_chars(s, 1800));
      sections.push(String::new());
    }
  }
  if rule.include_tasks {
    if let Some(s) = tasks.map(str::trim).filter(|s| !s.is_empty()) {
      sections.push("## 4. 最新任务进度 (tasks.md)".into());
      sections.push(truncate_chars(s, 4000));
      sections.push(String::new());
    }
  }
  sections.push("请简短确认你已接收到以上共享上下文，并准备接手或协同推进下一步工作。".into());
  sections.join("\n")
}

pub fn build_emergency_handoff_markdown(
  task_id: &str,
  source_account_id: &str,
  source_account_alias: &str,
  target_account_id: Option<&str>,
  reason: &str,
  soul_md: &str,
  skills_summary: &str,
  conversation_context: &str,
  created_at_ms: i64,
) -> String {
  let safe_alias = source_account_alias.replace(['\r', '\n'], " ");
  let safe_reason = reason.replace(['\r', '\n'], " ");
  let s_soul = soul_md.trim();
  let s_skills = skills_summary.trim();
  let s_conv = conversation_context.trim();
  format!(
    "---\ntaskId: {task_id}\nsourceAccountId: {source_account_id}\nsourceAccountAlias: {safe_alias}\ntargetAccountId: {}\ncreatedAtMs: {created_at_ms}\ncreatedAt: {}\nreason: {safe_reason}\n---\n\n# 紧急任务接力包 · 来自「{safe_alias}」\n\n> 触发原因：{safe_reason}\n\n## 账号人设与原则 (soul.md)\n{}\n\n## 关联技能 (skills)\n{}\n\n## 当前任务上下文与未完成进度\n{}\n\n---\n请作为接棒账号立即无缝承接上述未完成任务，从断点处继续推进并直接输出下一步进展。\n",
    target_account_id.unwrap_or(""),
    format_utc_iso(created_at_ms),
    if s_soul.is_empty() { "_未配置自定义 soul.md_".into() } else { truncate_chars(s_soul, 2400) },
    if s_skills.is_empty() { "_无附加技能_".into() } else { truncate_chars(s_skills, 2000) },
    if s_conv.is_empty() { "_未抓取到正文，请根据提示继续执行_".into() } else { truncate_chars(s_conv, 6000) },
  )
}

pub fn parse_emergency_task_markdown(file_name: &str, raw: &str, status: &str) -> RelayVaultEmergencyTask {
  let mut meta = std::collections::HashMap::<String, String>::new();
  let mut body = raw.to_string();
  if raw.starts_with("---\n") || raw.starts_with("---\r\n") {
    let lines: Vec<&str> = raw.lines().collect();
    if let Some(end_idx) = lines.iter().skip(1).position(|l| l.trim() == "---").map(|i| i + 1) {
      for line in &lines[1..end_idx] {
        if let Some((k, v)) = line.split_once(':') {
          let key = k.trim();
          if !key.is_empty() {
            meta.insert(key.to_string(), v.trim().to_string());
          }
        }
      }
      body = lines[(end_idx + 1)..].join("\n");
    }
  }
  let stem = file_name.strip_suffix(".md").unwrap_or(file_name);
  let heading = body
    .lines()
    .map(str::trim)
    .find_map(|l| l.strip_prefix("# ").map(|s| s.trim().to_string()))
    .unwrap_or_else(|| stem.to_string());
  let preview_full: String = body
    .lines()
    .map(str::trim)
    .filter(|l| !l.is_empty() && !l.starts_with('#'))
    .collect::<Vec<_>>()
    .join(" ");
  let target_id = meta
    .get("targetAccountId")
    .map(|s| s.trim().to_string())
    .filter(|s| !s.is_empty());

  RelayVaultEmergencyTask {
    id: meta
      .get("taskId")
      .filter(|s| !s.is_empty())
      .cloned()
      .unwrap_or_else(|| stem.to_string()),
    file_name: file_name.to_string(),
    source_account_id: meta.get("sourceAccountId").cloned().unwrap_or_default(),
    source_account_alias: meta
      .get("sourceAccountAlias")
      .filter(|s| !s.is_empty())
      .cloned()
      .unwrap_or_else(|| "外部投递".into()),
    target_account_id: target_id,
    title: heading,
    created_at_ms: meta
      .get("createdAtMs")
      .and_then(|s| s.parse::<i64>().ok())
      .unwrap_or_else(now_ms),
    status: status.to_string(),
    preview: truncate_chars(&preview_full, 160),
  }
}

// MARK: - Local Folder Storage (Strict Canonical Containment)

pub fn resolve_safe_local_vault_root(raw_path: &str) -> Result<PathBuf, String> {
  let trimmed = raw_path.trim();
  if trimmed.is_empty() {
    return Err("请先选择一个本地共享目录（如 Google Drive / OneDrive 同步文件夹）".into());
  }
  let p = PathBuf::from(trimmed);
  if !p.is_absolute() {
    return Err("共享目录必须是绝对路径".into());
  }
  for comp in p.components() {
    if matches!(comp, Component::ParentDir) {
      return Err("共享目录路径不能包含 ..".into());
    }
  }
  let lower = trimmed.to_lowercase().replace('/', "\\");
  let trimmed_slash = lower.trim_end_matches('\\');
  let forbidden_win = [
    "", "c:", "d:", "e:", "c:\\windows", "c:\\program files", "c:\\program files (x86)",
    "c:\\programdata", "c:\\users",
  ];
  let forbidden_unix = ["/", "/system", "/library", "/usr", "/bin", "/sbin", "/etc", "/var"];
  if forbidden_win.contains(&trimmed_slash)
    || forbidden_unix.contains(&lower.as_str())
    || lower.starts_with("c:\\windows\\")
    || trimmed_slash.len() <= 2
  {
    return Err("不能选择系统目录或磁盘根目录作为共享库路径，请选择专用子目录".into());
  }
  if let Some(home) = dirs::home_dir() {
    if p == home {
      return Err("不能直接选择用户主目录，请在其中新建专用子目录".into());
    }
  }
  fs::create_dir_all(&p).map_err(|e| format!("无法创建共享库目录：{e}"))?;
  fs::canonicalize(&p).map_err(|e| format!("无法规范化共享库目录：{e}"))
}

fn ensure_local_child(root: &Path, components: &[&str]) -> Result<PathBuf, String> {
  let mut cur = root.to_path_buf();
  for comp in components {
    if comp.is_empty()
      || *comp == "."
      || *comp == ".."
      || comp.contains('/')
      || comp.contains('\\')
      || comp.contains('\0')
    {
      return Err(format!("检测到非法路径段：{comp}"));
    }
    cur.push(comp);
  }
  let parent = cur.parent().ok_or_else(|| "无效目标路径".to_string())?;
  fs::create_dir_all(parent).map_err(|e| format!("创建子目录失败：{e}"))?;
  let canon_root = fs::canonicalize(root).map_err(|e| format!("校验根目录失败：{e}"))?;
  let canon_parent = fs::canonicalize(parent).map_err(|e| format!("校验目录失败：{e}"))?;
  if !canon_parent.starts_with(&canon_root) {
    return Err("目标路径超出共享库目录边界".into());
  }
  let fname = cur
    .file_name()
    .ok_or_else(|| "无效文件名".to_string())?;
  Ok(canon_parent.join(fname))
}

fn read_limited_file(path: &Path) -> Result<String, String> {
  let meta = fs::metadata(path).map_err(|e| format!("读取文件属性失败：{e}"))?;
  if meta.len() as usize > MAX_FILE_BYTES {
    return Err(format!(
      "共享文件超过 512KB 安全上限：{}",
      path.file_name().and_then(|s| s.to_str()).unwrap_or("")
    ));
  }
  let bytes = fs::read(path).map_err(|e| format!("读取共享文件失败：{e}"))?;
  if bytes.len() > MAX_FILE_BYTES {
    return Err("共享文件超过 512KB 安全上限".into());
  }
  Ok(String::from_utf8_lossy(&bytes).into_owned())
}

// MARK: - WebDAV Helpers

fn is_strict_lan_host(host: &str) -> bool {
  let h = host.trim_matches(|c| c == '[' || c == ']').to_lowercase();
  if h == "localhost" || h.ends_with(".local") || h == "::1" {
    return true;
  }
  if let Ok(ip) = h.parse::<Ipv4Addr>() {
    let o = ip.octets();
    return o[0] == 127
      || o[0] == 10
      || (o[0] == 192 && o[1] == 168)
      || (o[0] == 172 && (16..=31).contains(&o[1]))
      || (o[0] == 100 && (64..=127).contains(&o[1]));
  }
  false
}

fn resolve_webdav_root(webdav: &WebDavConfig, subdir: &str) -> Result<Url, String> {
  let base = webdav.url.trim();
  let parsed = Url::parse(base).map_err(|_| "请先在「加密备份与云同步」中配置有效的 WebDAV 地址".to_string())?;
  let host = parsed.host_str().unwrap_or("");
  if host.is_empty() {
    return Err("WebDAV 地址缺少主机名".into());
  }
  let scheme = parsed.scheme();
  if !(scheme == "https" || (scheme == "http" && is_strict_lan_host(host))) {
    return Err("公网 WebDAV 仅支持 HTTPS（局域网地址支持 HTTP）".into());
  }
  let mut clean = parsed.as_str().trim_end_matches('/').to_string();
  let safe_sub = sanitize_vault_subdir(subdir);
  for seg in safe_sub.split('/') {
    clean.push('/');
    clean.push_str(seg);
  }
  Url::parse(&clean).map_err(|_| "WebDAV 路径无效".into())
}

fn webdav_auth_header(webdav: &WebDavConfig) -> Option<String> {
  if webdav.username.is_empty() && webdav.password.is_empty() {
    return None;
  }
  let raw = format!("{}:{}", webdav.username, webdav.password);
  Some(format!("Basic {}", base64::engine::general_purpose::STANDARD.encode(raw.as_bytes())))
}

async fn webdav_ensure_dirs(client: &reqwest::Client, base: &Url, segments: &[&str], webdav: &WebDavConfig) {
  let mkcol = Method::from_bytes(b"MKCOL").unwrap();
  let mut cur = base.as_str().trim_end_matches('/').to_string();
  let mut list: Vec<String> = vec![cur.clone()];
  for seg in segments {
    cur.push('/');
    cur.push_str(seg);
    list.push(cur.clone());
  }
  for target in list {
    let mut req = client.request(mkcol.clone(), &target);
    if let Some(auth) = webdav_auth_header(webdav) {
      req = req.header("Authorization", auth);
    }
    let _ = req.send().await;
  }
}

async fn webdav_put(client: &reqwest::Client, url: &str, text: &str, webdav: &WebDavConfig) -> Result<(), String> {
  let mut req = client
    .put(url)
    .header("Content-Type", "text/markdown; charset=utf-8")
    .body(text.to_string());
  if let Some(auth) = webdav_auth_header(webdav) {
    req = req.header("Authorization", auth);
  }
  let resp = req.send().await.map_err(|e| format!("WebDAV 写入失败：{e}"))?;
  if !resp.status().is_success() {
    return Err(format!("WebDAV 写入失败（HTTP {}）", resp.status().as_u16()));
  }
  Ok(())
}

async fn webdav_get(client: &reqwest::Client, url: &str, webdav: &WebDavConfig) -> Result<Option<String>, String> {
  let mut req = client.get(url);
  if let Some(auth) = webdav_auth_header(webdav) {
    req = req.header("Authorization", auth);
  }
  let resp = req.send().await.map_err(|e| format!("WebDAV 读取失败：{e}"))?;
  if resp.status().as_u16() == 404 {
    return Ok(None);
  }
  if !resp.status().is_success() {
    return Err(format!("WebDAV 读取失败（HTTP {}）", resp.status().as_u16()));
  }
  let bytes = resp.bytes().await.map_err(|e| format!("读取 WebDAV 响应失败：{e}"))?;
  if bytes.len() > MAX_FILE_BYTES {
    return Err("WebDAV 文件超过 512KB 安全上限".into());
  }
  Ok(Some(String::from_utf8_lossy(&bytes).into_owned()))
}

async fn webdav_list_pending(client: &reqwest::Client, pending_dir: &str, webdav: &WebDavConfig) -> Result<Vec<String>, String> {
  let propfind = Method::from_bytes(b"PROPFIND").unwrap();
  let mut req = client
    .request(propfind, pending_dir)
    .header("Depth", "1")
    .header("Content-Type", "application/xml; charset=utf-8")
    .body(r#"<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:displayname/></d:prop></d:propfind>"#);
  if let Some(auth) = webdav_auth_header(webdav) {
    req = req.header("Authorization", auth);
  }
  let resp = req.send().await.map_err(|e| format!("WebDAV 列举失败：{e}"))?;
  let code = resp.status().as_u16();
  if code == 404 {
    return Ok(Vec::new());
  }
  if !(200..=299).contains(&code) && code != 207 {
    return Err(format!("WebDAV 列举目录失败（HTTP {code}）"));
  }
  let xml = resp.text().await.unwrap_or_default();
  let mut files = Vec::new();
  let mut seen = std::collections::HashSet::new();
  let lower = xml.to_lowercase();
  let mut cursor = 0usize;
  while let Some(rel) = lower[cursor..].find("href>") {
    let start = cursor + rel + 5;
    let Some(end_rel) = lower[start..].find("</") else {
      break;
    };
    let href = xml[start..start + end_rel].trim();
    let last = href.trim_end_matches('/').rsplit('/').next().unwrap_or("");
    if is_safe_vault_file_name(last) && seen.insert(last.to_string()) {
      files.push(last.to_string());
    }
    cursor = start + end_rel + 2;
  }
  files.sort();
  Ok(files)
}

// MARK: - Google Drive Direct API (Strictly pinned to www.googleapis.com)

fn escape_drive_query(val: &str) -> String {
  val.replace('\\', "\\\\").replace('\'', "\\'")
}

fn require_drive_token(cfg: &RelayVaultConfig) -> Result<String, String> {
  let tok = cfg.google_drive_access_token.trim().to_string();
  if tok.len() < 12 {
    return Err("请先填写有效的 Google Drive OAuth Access Token（或改用「本地同步目录」直接指向 Google Drive 桌面版文件夹）".into());
  }
  Ok(tok)
}

async fn drive_query_first_id(client: &reqwest::Client, query: &str, token: &str) -> Result<Option<String>, String> {
  let mut url = Url::parse(GOOGLE_DRIVE_API_BASE).unwrap();
  url.query_pairs_mut()
    .append_pair("q", query)
    .append_pair("fields", "files(id,name)")
    .append_pair("pageSize", "1")
    .append_pair("spaces", "drive");
  let resp = client
    .get(url)
    .bearer_auth(token)
    .send()
    .await
    .map_err(|e| redact_token(&format!("Google Drive 查询失败：{e}"), token))?;
  let code = resp.status().as_u16();
  if code == 401 || code == 403 {
    return Err(format!("Google Drive Token 无效或已过期（HTTP {code}），请更新 Access Token"));
  }
  if !resp.status().is_success() {
    return Err(format!("Google Drive 查询失败（HTTP {code}）"));
  }
  let v: Value = resp.json().await.unwrap_or(Value::Null);
  Ok(v
    .get("files")
    .and_then(|f| f.as_array())
    .and_then(|arr| arr.first())
    .and_then(|it| it.get("id"))
    .and_then(|s| s.as_str())
    .map(String::from))
}

async fn drive_ensure_folder(
  client: &reqwest::Client,
  name: &str,
  parent_id: Option<&str>,
  token: &str,
) -> Result<String, String> {
  let mut q = format!(
    "name='{}' and mimeType='application/vnd.google-apps.folder' and trashed=false",
    escape_drive_query(name)
  );
  if let Some(p) = parent_id.filter(|s| !s.is_empty()) {
    q.push_str(&format!(" and '{}' in parents", escape_drive_query(p)));
  }
  if let Some(existing) = drive_query_first_id(client, &q, token).await? {
    return Ok(existing);
  }
  let mut body = json!({
    "name": name,
    "mimeType": "application/vnd.google-apps.folder"
  });
  if let Some(p) = parent_id.filter(|s| !s.is_empty()) {
    body["parents"] = json!([p]);
  }
  let resp = client
    .post(GOOGLE_DRIVE_API_BASE)
    .bearer_auth(token)
    .json(&body)
    .send()
    .await
    .map_err(|e| redact_token(&format!("Google Drive 创建目录失败：{e}"), token))?;
  let code = resp.status().as_u16();
  if !resp.status().is_success() {
    return Err(format!("Google Drive 创建目录失败（HTTP {code}）"));
  }
  let v: Value = resp.json().await.unwrap_or(Value::Null);
  v.get("id")
    .and_then(|s| s.as_str())
    .filter(|s| !s.is_empty())
    .map(String::from)
    .ok_or_else(|| "Google Drive 返回的目录 ID 为空".into())
}

async fn drive_resolve_root_id(client: &reqwest::Client, cfg: &RelayVaultConfig, token: &str) -> Result<String, String> {
  let custom = cfg.google_drive_folder_id.trim();
  if !custom.is_empty() {
    if custom.len() < 8
      || custom.len() > 128
      || !custom
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
    {
      return Err("Google Drive Folder ID 格式无效".into());
    }
    return Ok(custom.to_string());
  }
  let name = sanitize_vault_subdir(&cfg.google_drive_folder_name).replace('/', "-");
  drive_ensure_folder(client, &name, None, token).await
}

async fn drive_upsert_markdown(
  client: &reqwest::Client,
  name: &str,
  parent_id: &str,
  text: &str,
  token: &str,
) -> Result<(), String> {
  let q = format!(
    "name='{}' and '{}' in parents and trashed=false",
    escape_drive_query(name),
    escape_drive_query(parent_id)
  );
  if let Some(existing_id) = drive_query_first_id(client, &q, token).await? {
    let url = format!("{GOOGLE_DRIVE_UPLOAD_BASE}/{existing_id}?uploadType=media");
    let resp = client
      .patch(&url)
      .bearer_auth(token)
      .header("Content-Type", "text/markdown; charset=utf-8")
      .body(text.to_string())
      .send()
      .await
      .map_err(|e| redact_token(&format!("Google Drive 更新文件失败：{e}"), token))?;
    if !resp.status().is_success() {
      return Err(format!("Google Drive 更新文件失败（HTTP {}）", resp.status().as_u16()));
    }
    return Ok(());
  }

  let boundary = format!("muse-vault-{}", uuid::Uuid::new_v4().simple());
  let meta_json = json!({
    "name": name,
    "parents": [parent_id],
    "mimeType": "text/markdown"
  })
  .to_string();
  let body = format!(
    "--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{meta_json}\r\n--{boundary}\r\nContent-Type: text/markdown; charset=UTF-8\r\n\r\n{text}\r\n--{boundary}--\r\n"
  );
  let url = format!("{GOOGLE_DRIVE_UPLOAD_BASE}?uploadType=multipart");
  let resp = client
    .post(&url)
    .bearer_auth(token)
    .header("Content-Type", format!("multipart/related; boundary={boundary}"))
    .body(body)
    .send()
    .await
    .map_err(|e| redact_token(&format!("Google Drive 上传文件失败：{e}"), token))?;
  if !resp.status().is_success() {
    return Err(format!("Google Drive 上传文件失败（HTTP {}）", resp.status().as_u16()));
  }
  Ok(())
}

async fn drive_read_markdown(
  client: &reqwest::Client,
  name: &str,
  parent_id: &str,
  token: &str,
) -> Result<Option<String>, String> {
  let q = format!(
    "name='{}' and '{}' in parents and trashed=false",
    escape_drive_query(name),
    escape_drive_query(parent_id)
  );
  let Some(file_id) = drive_query_first_id(client, &q, token).await? else {
    return Ok(None);
  };
  let url = format!("{GOOGLE_DRIVE_API_BASE}/{file_id}?alt=media");
  let resp = client
    .get(&url)
    .bearer_auth(token)
    .send()
    .await
    .map_err(|e| redact_token(&format!("Google Drive 读取失败：{e}"), token))?;
  if !resp.status().is_success() {
    return Ok(None);
  }
  let bytes = resp.bytes().await.map_err(|e| format!("读取响应失败：{e}"))?;
  if bytes.len() > MAX_FILE_BYTES {
    return Err("Google Drive 文件超过 512KB 安全上限".into());
  }
  Ok(Some(String::from_utf8_lossy(&bytes).into_owned()))
}

// MARK: - Unified Storage Operations

pub async fn write_account_documents(
  docs: &AccountVaultDocuments,
  cfg: &RelayVaultConfig,
  webdav: &WebDavConfig,
) -> Result<String, String> {
  match cfg.storage_mode.as_str() {
    "webdav" => {
      let root = resolve_webdav_root(webdav, &cfg.webdav_subdir)?;
      let client = make_http_client(20)?;
      webdav_ensure_dirs(&client, &root, &["profiles", &docs.slug], webdav).await;
      let dir = format!("{}/profiles/{}", root.as_str().trim_end_matches('/'), docs.slug);
      webdav_put(&client, &format!("{dir}/soul.md"), &docs.soul_md, webdav).await?;
      webdav_put(&client, &format!("{dir}/skills.md"), &docs.skills_md, webdav).await?;
      webdav_put(&client, &format!("{dir}/agents.md"), &docs.agents_md, webdav).await?;
      webdav_put(&client, &format!("{dir}/tasks.md"), &docs.tasks_md, webdav).await?;
      Ok(format!("WebDAV/{}/profiles/{}", sanitize_vault_subdir(&cfg.webdav_subdir), docs.slug))
    }
    "google_drive" => {
      let token = require_drive_token(cfg)?;
      let client = make_http_client(25)?;
      let root_id = drive_resolve_root_id(&client, cfg, &token).await?;
      let profiles_id = drive_ensure_folder(&client, "profiles", Some(&root_id), &token).await?;
      let slug_id = drive_ensure_folder(&client, &docs.slug, Some(&profiles_id), &token).await?;
      drive_upsert_markdown(&client, "soul.md", &slug_id, &docs.soul_md, &token).await?;
      drive_upsert_markdown(&client, "skills.md", &slug_id, &docs.skills_md, &token).await?;
      drive_upsert_markdown(&client, "agents.md", &slug_id, &docs.agents_md, &token).await?;
      drive_upsert_markdown(&client, "tasks.md", &slug_id, &docs.tasks_md, &token).await?;
      Ok(format!("Google Drive/{}/profiles/{}", cfg.google_drive_folder_name, docs.slug))
    }
    _ => {
      let root = resolve_safe_local_vault_root(&cfg.local_folder_path)?;
      for (name, content) in [
        ("soul.md", &docs.soul_md),
        ("skills.md", &docs.skills_md),
        ("agents.md", &docs.agents_md),
        ("tasks.md", &docs.tasks_md),
      ] {
        let dest = ensure_local_child(&root, &["profiles", &docs.slug, name])?;
        fs::write(&dest, content.as_bytes()).map_err(|e| format!("写入 {name} 失败：{e}"))?;
      }
      Ok(root.join("profiles").join(&docs.slug).to_string_lossy().to_string())
    }
  }
}

pub async fn read_account_documents(
  slug: &str,
  cfg: &RelayVaultConfig,
  webdav: &WebDavConfig,
) -> Result<(Option<String>, Option<String>, Option<String>, Option<String>), String> {
  match cfg.storage_mode.as_str() {
    "webdav" => {
      let root = resolve_webdav_root(webdav, &cfg.webdav_subdir)?;
      let client = make_http_client(20)?;
      let dir = format!("{}/profiles/{}", root.as_str().trim_end_matches('/'), slug);
      let soul = webdav_get(&client, &format!("{dir}/soul.md"), webdav).await?;
      let skills = webdav_get(&client, &format!("{dir}/skills.md"), webdav).await?;
      let agents = webdav_get(&client, &format!("{dir}/agents.md"), webdav).await?;
      let tasks = webdav_get(&client, &format!("{dir}/tasks.md"), webdav).await?;
      Ok((soul, skills, agents, tasks))
    }
    "google_drive" => {
      let token = require_drive_token(cfg)?;
      let client = make_http_client(25)?;
      let root_id = drive_resolve_root_id(&client, cfg, &token).await?;
      let profiles_id = drive_ensure_folder(&client, "profiles", Some(&root_id), &token).await?;
      let slug_id = drive_ensure_folder(&client, slug, Some(&profiles_id), &token).await?;
      let soul = drive_read_markdown(&client, "soul.md", &slug_id, &token).await?;
      let skills = drive_read_markdown(&client, "skills.md", &slug_id, &token).await?;
      let agents = drive_read_markdown(&client, "agents.md", &slug_id, &token).await?;
      let tasks = drive_read_markdown(&client, "tasks.md", &slug_id, &token).await?;
      Ok((soul, skills, agents, tasks))
    }
    _ => {
      let root = resolve_safe_local_vault_root(&cfg.local_folder_path)?;
      let load = |name: &str| -> Result<Option<String>, String> {
        let p = ensure_local_child(&root, &["profiles", slug, name])?;
        if !p.exists() {
          return Ok(None);
        }
        Ok(Some(read_limited_file(&p)?))
      };
      Ok((load("soul.md")?, load("skills.md")?, load("agents.md")?, load("tasks.md")?))
    }
  }
}

pub async fn write_emergency_task(
  file_name: &str,
  markdown: &str,
  cfg: &RelayVaultConfig,
  webdav: &WebDavConfig,
) -> Result<(), String> {
  if !is_safe_vault_file_name(file_name) {
    return Err("非法的接力任务文件名".into());
  }
  match cfg.storage_mode.as_str() {
    "webdav" => {
      let root = resolve_webdav_root(webdav, &cfg.webdav_subdir)?;
      let client = make_http_client(20)?;
      webdav_ensure_dirs(&client, &root, &["emergency-handoff", "pending"], webdav).await;
      let dest = format!(
        "{}/emergency-handoff/pending/{file_name}",
        root.as_str().trim_end_matches('/')
      );
      webdav_put(&client, &dest, markdown, webdav).await
    }
    "google_drive" => {
      let token = require_drive_token(cfg)?;
      let client = make_http_client(25)?;
      let root_id = drive_resolve_root_id(&client, cfg, &token).await?;
      let handoff_id = drive_ensure_folder(&client, "emergency-handoff", Some(&root_id), &token).await?;
      let pending_id = drive_ensure_folder(&client, "pending", Some(&handoff_id), &token).await?;
      drive_upsert_markdown(&client, file_name, &pending_id, markdown, &token).await
    }
    _ => {
      let root = resolve_safe_local_vault_root(&cfg.local_folder_path)?;
      let dest = ensure_local_child(&root, &["emergency-handoff", "pending", file_name])?;
      fs::write(&dest, markdown.as_bytes()).map_err(|e| format!("写入紧急接力包失败：{e}"))
    }
  }
}

pub async fn list_pending_emergency_tasks(
  cfg: &RelayVaultConfig,
  webdav: &WebDavConfig,
) -> Result<Vec<EmergencyTaskWithContent>, String> {
  match cfg.storage_mode.as_str() {
    "webdav" => {
      let root = resolve_webdav_root(webdav, &cfg.webdav_subdir)?;
      let client = make_http_client(20)?;
      let pending_dir = format!("{}/emergency-handoff/pending", root.as_str().trim_end_matches('/'));
      let names = webdav_list_pending(&client, &pending_dir, webdav).await?;
      let mut out = Vec::new();
      for name in names.into_iter().take(20) {
        if let Some(raw) = webdav_get(&client, &format!("{pending_dir}/{name}"), webdav).await? {
          out.push(EmergencyTaskWithContent {
            meta: parse_emergency_task_markdown(&name, &raw, "pending"),
            raw_markdown: raw,
          });
        }
      }
      Ok(out)
    }
    "google_drive" => {
      let token = require_drive_token(cfg)?;
      let client = make_http_client(25)?;
      let root_id = drive_resolve_root_id(&client, cfg, &token).await?;
      let handoff_id = drive_ensure_folder(&client, "emergency-handoff", Some(&root_id), &token).await?;
      let pending_id = drive_ensure_folder(&client, "pending", Some(&handoff_id), &token).await?;
      let mut url = Url::parse(GOOGLE_DRIVE_API_BASE).unwrap();
      url.query_pairs_mut()
        .append_pair(
          "q",
          &format!(
            "'{}' in parents and trashed=false and mimeType!='application/vnd.google-apps.folder'",
            escape_drive_query(&pending_id)
          ),
        )
        .append_pair("fields", "files(id,name)")
        .append_pair("pageSize", "30")
        .append_pair("spaces", "drive");
      let resp = client
        .get(url)
        .bearer_auth(&token)
        .send()
        .await
        .map_err(|e| redact_token(&format!("Google Drive 列举任务失败：{e}"), &token))?;
      if !resp.status().is_success() {
        return Err(format!("Google Drive 列举任务失败（HTTP {}）", resp.status().as_u16()));
      }
      let v: Value = resp.json().await.unwrap_or(Value::Null);
      let mut items: Vec<(String, String)> = v
        .get("files")
        .and_then(|f| f.as_array())
        .into_iter()
        .flatten()
        .filter_map(|it| {
          let id = it.get("id")?.as_str()?.to_string();
          let name = it.get("name")?.as_str()?.to_string();
          if is_safe_vault_file_name(&name) {
            Some((id, name))
          } else {
            None
          }
        })
        .collect();
      items.sort_by(|a, b| a.1.cmp(&b.1));
      let mut out = Vec::new();
      for (id, name) in items.into_iter().take(20) {
        let dl = format!("{GOOGLE_DRIVE_API_BASE}/{id}?alt=media");
        if let Ok(r) = client.get(&dl).bearer_auth(&token).send().await {
          if r.status().is_success() {
            if let Ok(bytes) = r.bytes().await {
              if bytes.len() <= MAX_FILE_BYTES {
                let raw = String::from_utf8_lossy(&bytes).into_owned();
                out.push(EmergencyTaskWithContent {
                  meta: parse_emergency_task_markdown(&name, &raw, "pending"),
                  raw_markdown: raw,
                });
              }
            }
          }
        }
      }
      Ok(out)
    }
    _ => {
      let root = resolve_safe_local_vault_root(&cfg.local_folder_path)?;
      let keep = ensure_local_child(&root, &["emergency-handoff", "pending", ".keep"])?;
      let pending_dir = keep.parent().unwrap();
      let mut names: Vec<String> = fs::read_dir(pending_dir)
        .ok()
        .into_iter()
        .flatten()
        .filter_map(|e| e.ok())
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| is_safe_vault_file_name(n))
        .collect();
      names.sort();
      let mut out = Vec::new();
      for name in names.into_iter().take(20) {
        let p = pending_dir.join(&name);
        if let Ok(raw) = read_limited_file(&p) {
          out.push(EmergencyTaskWithContent {
            meta: parse_emergency_task_markdown(&name, &raw, "pending"),
            raw_markdown: raw,
          });
        }
      }
      Ok(out)
    }
  }
}

pub async fn archive_emergency_task(
  file_name: &str,
  markdown: &str,
  cfg: &RelayVaultConfig,
  webdav: &WebDavConfig,
) -> Result<(), String> {
  if !is_safe_vault_file_name(file_name) {
    return Ok(());
  }
  match cfg.storage_mode.as_str() {
    "webdav" => {
      let root = resolve_webdav_root(webdav, &cfg.webdav_subdir)?;
      let client = make_http_client(20)?;
      webdav_ensure_dirs(&client, &root, &["emergency-handoff", "done"], webdav).await;
      let done_url = format!("{}/emergency-handoff/done/{file_name}", root.as_str().trim_end_matches('/'));
      let pend_url = format!("{}/emergency-handoff/pending/{file_name}", root.as_str().trim_end_matches('/'));
      webdav_put(&client, &done_url, markdown, webdav).await?;
      let mut del = client.delete(&pend_url);
      if let Some(auth) = webdav_auth_header(webdav) {
        del = del.header("Authorization", auth);
      }
      let _ = del.send().await;
      Ok(())
    }
    "google_drive" => {
      let token = require_drive_token(cfg)?;
      let client = make_http_client(25)?;
      let root_id = drive_resolve_root_id(&client, cfg, &token).await?;
      let handoff_id = drive_ensure_folder(&client, "emergency-handoff", Some(&root_id), &token).await?;
      let pending_id = drive_ensure_folder(&client, "pending", Some(&handoff_id), &token).await?;
      let done_id = drive_ensure_folder(&client, "done", Some(&handoff_id), &token).await?;
      let q = format!(
        "name='{}' and '{}' in parents and trashed=false",
        escape_drive_query(file_name),
        escape_drive_query(&pending_id)
      );
      if let Some(file_id) = drive_query_first_id(&client, &q, &token).await? {
        let mut url = Url::parse(&format!("{GOOGLE_DRIVE_API_BASE}/{file_id}")).unwrap();
        url.query_pairs_mut()
          .append_pair("addParents", &done_id)
          .append_pair("removeParents", &pending_id);
        let _ = client.patch(url).bearer_auth(&token).send().await;
      }
      Ok(())
    }
    _ => {
      let root = resolve_safe_local_vault_root(&cfg.local_folder_path)?;
      let src = ensure_local_child(&root, &["emergency-handoff", "pending", file_name])?;
      let dst = ensure_local_child(&root, &["emergency-handoff", "done", file_name])?;
      if dst.exists() {
        let _ = fs::remove_file(&dst);
      }
      if src.exists() {
        fs::rename(&src, &dst).map_err(|e| format!("归档接力任务失败：{e}"))?;
      } else {
        fs::write(&dst, markdown.as_bytes()).map_err(|e| format!("写入归档任务失败：{e}"))?;
      }
      Ok(())
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn slug_and_filename_guards_block_traversal() {
    assert_eq!(sanitize_vault_slug("Main #1", "acc-12345678"), "main-1-acc12345");
    assert_eq!(sanitize_vault_slug("主力中文", "a1b2c3d4"), "muse-a1b2c3d4");
    assert!(is_safe_vault_file_name("handoff-1.md"));
    assert!(!is_safe_vault_file_name("../escape.md"));
    assert!(!is_safe_vault_file_name("a/b.md"));
    assert!(!is_safe_vault_file_name("note.txt"));
    assert_eq!(sanitize_vault_subdir("../Vault/../../etc"), "Vault/etc");
  }

  #[test]
  fn redact_token_hides_secret() {
    assert_eq!(
      redact_token("error with ya29.secret_token_12345 failed", "ya29.secret_token_12345"),
      "error with [REDACTED] failed"
    );
  }
}
