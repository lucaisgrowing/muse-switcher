use crate::models::{MuseCodeProviderRecord, MuseCodeProxyStatus, MuseCodeStatus, MuseCodeTestResult};
use serde_json::{Map, Value};
use std::collections::BTreeSet;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

pub fn normalize_base_url(raw: &str) -> String {
  raw.trim().trim_end_matches('/').to_string()
}

fn is_private_lan_or_loopback_host(host: &str) -> bool {
  let lower = host.to_ascii_lowercase();
  if matches!(lower.as_str(), "localhost" | "127.0.0.1" | "[::1]" | "::1") || lower.ends_with(".local") {
    return true;
  }
  if let Ok(ip) = lower.parse::<std::net::Ipv4Addr>() {
    return ip.is_loopback() || ip.is_private();
  }
  false
}

pub(crate) fn valid_provider_base_url(raw: &str) -> bool {
  let Ok(url) = url::Url::parse(raw) else { return false; };
  if !url.username().is_empty() || url.password().is_some() ||
    url.query().is_some() || url.fragment().is_some() { return false; }
  let Some(host) = url.host_str() else { return false; };
  url.scheme() == "https" || (url.scheme() == "http" && is_private_lan_or_loopback_host(host))
}

// Retain exact streaming usage for the canonical OpenAI endpoint only.
// Never infer support from a custom provider name or replay a generation POST.
pub(crate) fn add_known_streaming_usage(body: &mut Value, endpoint: &str) -> bool {
  if !valid_provider_base_url(endpoint) { return false; }
  let Ok(url) = url::Url::parse(endpoint) else { return false; };
  if url.scheme() != "https" || url.host_str() != Some("api.openai.com")
    || url.port_or_known_default() != Some(443) || url.path() != "/v1/chat/completions" {
    return false;
  }
  let Some(obj) = body.as_object_mut() else { return false; };
  if obj.get("stream").and_then(Value::as_bool) != Some(true) || obj.contains_key("stream_options") {
    return false;
  }
  obj.insert("stream_options".into(), serde_json::json!({"include_usage": true}));
  true
}

pub(crate) fn is_estimated_provider_usage(headers: &reqwest::header::HeaderMap) -> bool {
  headers.get("x-muse2api-usage").and_then(|v| v.to_str().ok())
    .map(|v| v.trim().eq_ignore_ascii_case("estimated")).unwrap_or(false)
}

pub fn settings_file_path() -> PathBuf {
  if let Ok(xdg) = env::var("XDG_CONFIG_HOME") {
    let trimmed = xdg.trim();
    if !trimmed.is_empty() {
      return PathBuf::from(trimmed).join("muse").join("settings.json");
    }
  }
  let home = env::var("USERPROFILE")
    .or_else(|_| env::var("HOME"))
    .map(PathBuf::from)
    .unwrap_or_else(|_| PathBuf::from("."));
  home.join(".config").join("muse").join("settings.json")
}

pub fn backup_file_path_for(settings_path: &Path) -> PathBuf {
  settings_path
    .parent()
    .unwrap_or_else(|| Path::new("."))
    .join("settings.json.muse-switcher.bak")
}

pub fn detect_cli_path() -> Option<String> {
  let mut candidates: Vec<PathBuf> = Vec::new();
  if let Ok(home) = env::var("USERPROFILE").or_else(|_| env::var("HOME")) {
    let h = PathBuf::from(home);
    candidates.push(h.join(".local").join("bin").join("muse.exe"));
    candidates.push(h.join(".local").join("bin").join("muse"));
    candidates.push(h.join(".muse").join("bin").join("muse.exe"));
    candidates.push(h.join(".muse").join("bin").join("muse"));
  }
  if let Ok(local_app) = env::var("LOCALAPPDATA") {
    let la = PathBuf::from(local_app);
    candidates.push(la.join("Programs").join("muse").join("muse.exe"));
    candidates.push(la.join("muse").join("muse.exe"));
  }
  if let Ok(path_env) = env::var("PATH") {
    for dir in env::split_paths(&path_env) {
      candidates.push(dir.join("muse.exe"));
      candidates.push(dir.join("muse.cmd"));
      candidates.push(dir.join("muse"));
    }
  }
  for p in candidates {
    if p.is_file() {
      return Some(p.to_string_lossy().to_string());
    }
  }
  None
}

pub fn mask_auth_value(auth: Option<String>) -> Option<String> {
  let a = auth?;
  let lower = a.to_lowercase();
  if lower.starts_with("bearer ") && a.chars().count() > 14 {
    let suffix: String = a.chars().rev().take(4).collect::<Vec<_>>().into_iter().rev().collect();
    return Some(format!("Bearer ••••{}", suffix));
  }
  Some(a)
}

pub fn read_status_at(
  settings_path: &Path,
  providers: &[MuseCodeProviderRecord],
  saved_active_id: Option<&str>,
  proxy_status: Option<MuseCodeProxyStatus>,
) -> MuseCodeStatus {
  let backup_path = backup_file_path_for(settings_path);
  let cli_path = detect_cli_path();
  let settings_exists = settings_path.is_file();
  let has_backup = backup_path.is_file();

  let mut current_base_url: Option<String> = None;
  let mut current_auth: Option<String> = None;
  let mut current_model: Option<String> = None;

  if settings_exists {
    if let Ok(raw) = fs::read_to_string(settings_path) {
      if let Ok(val) = serde_json::from_str::<Value>(&raw) {
        if let Some(transport) = val.get("endpoint_transport").and_then(|v| v.as_object()) {
          if let Some(bu) = transport
            .get("base_url")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
          {
            current_base_url = Some(bu.to_string());
          }
          if let Some(au) = transport
            .get("auth")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
          {
            current_auth = Some(au.to_string());
          }
        }
        if let Some(m) = val
          .get("model")
          .and_then(|v| v.as_str())
          .map(str::trim)
          .filter(|s| !s.is_empty())
        {
          current_model = Some(m.to_string());
        }
      }
    }
  }

  let mut using_proxy = false;
  let active_provider_id = if let Some(ref cur_base) = current_base_url {
    let norm_cur = normalize_base_url(cur_base);
    if proxy_status
      .as_ref()
      .map(|ps| normalize_base_url(&ps.base_url) == norm_cur)
      .unwrap_or(false)
    {
      using_proxy = true;
      if let Some(saved) = saved_active_id {
        if providers.iter().any(|p| p.id == saved) {
          Some(saved.to_string())
        } else {
          proxy_status.as_ref().and_then(|ps| ps.active_provider_id.clone())
        }
      } else {
        proxy_status.as_ref().and_then(|ps| ps.active_provider_id.clone())
      }
    } else if let Some(saved) = saved_active_id {
      if providers
        .iter()
        .any(|p| p.id == saved && normalize_base_url(&p.base_url) == norm_cur)
      {
        Some(saved.to_string())
      } else {
        providers
          .iter()
          .find(|p| {
            normalize_base_url(&p.base_url) == norm_cur
              && (current_model.is_none() || Some(p.model.as_str()) == current_model.as_deref())
          })
          .or_else(|| {
            providers
              .iter()
              .find(|p| normalize_base_url(&p.base_url) == norm_cur)
          })
          .map(|p| p.id.clone())
      }
    } else {
      providers
        .iter()
        .find(|p| {
          normalize_base_url(&p.base_url) == norm_cur
            && (current_model.is_none() || Some(p.model.as_str()) == current_model.as_deref())
        })
        .or_else(|| {
          providers
            .iter()
            .find(|p| normalize_base_url(&p.base_url) == norm_cur)
        })
        .map(|p| p.id.clone())
    }
  } else {
    Some("official".to_string())
  };

  MuseCodeStatus {
    cli_installed: cli_path.is_some(),
    cli_path,
    settings_path: settings_path.to_string_lossy().to_string(),
    settings_exists,
    has_backup,
    backup_path: backup_path.to_string_lossy().to_string(),
    active_provider_id,
    current_base_url,
    current_auth: mask_auth_value(current_auth),
    current_model,
    using_proxy,
    proxy: proxy_status,
  }
}

pub fn read_status(
  providers: &[MuseCodeProviderRecord],
  saved_active_id: Option<&str>,
  proxy_status: Option<MuseCodeProxyStatus>,
) -> MuseCodeStatus {
  let path = settings_file_path();
  read_status_at(&path, providers, saved_active_id, proxy_status)
}

pub fn apply_provider_at(
  settings_path: &Path,
  provider: Option<&MuseCodeProviderRecord>,
  proxy_base_url: Option<&str>,
) -> Result<(), String> {
  let dir = settings_path
    .parent()
    .ok_or_else(|| "无法解析 settings.json 所在目录".to_string())?;
  fs::create_dir_all(dir).map_err(|e| format!("创建配置目录失败: {}", e))?;

  let backup_path = backup_file_path_for(settings_path);
  let mut root = Map::new();
  if settings_path.is_file() {
    if !backup_path.is_file() {
      let _ = fs::copy(settings_path, &backup_path);
    }
    if let Ok(raw) = fs::read_to_string(settings_path) {
      if let Ok(Value::Object(obj)) = serde_json::from_str::<Value>(&raw) {
        root = obj;
      }
    }
  }

  root.insert("schema_version".to_string(), Value::from(1));

  if let Some(p) = provider {
    let clean_base = normalize_base_url(&p.base_url);
    if clean_base.is_empty() {
      return Err("Base URL 不能为空".to_string());
    }
    let mut transport = Map::new();
    if let Some(p_base) = proxy_base_url.map(normalize_base_url).filter(|s| !s.is_empty()) {
      transport.insert("base_url".to_string(), Value::String(p_base));
      transport.insert("auth".to_string(), Value::String("none".to_string()));
    } else {
      let auth_val = if p.auth_mode == "none" {
        "none".to_string()
      } else {
        let key = p.api_key.trim();
        if key.is_empty() {
          "bearer".to_string()
        } else {
          format!("Bearer {}", key)
        }
      };
      transport.insert("base_url".to_string(), Value::String(clean_base));
      transport.insert("auth".to_string(), Value::String(auth_val));
    }
    root.insert("endpoint_transport".to_string(), Value::Object(transport));

    let clean_model = p.model.trim();
    if !clean_model.is_empty() {
      root.insert("model".to_string(), Value::String(clean_model.to_string()));
    } else {
      root.remove("model");
    }
  } else {
    root.remove("endpoint_transport");
    root.remove("model");
  }

  let pretty =
    serde_json::to_string_pretty(&Value::Object(root)).map_err(|e| format!("序列化失败: {}", e))?;
  let tmp_path = dir.join("settings.json.muse-switcher.tmp");
  fs::write(&tmp_path, format!("{}\n", pretty)).map_err(|e| format!("写入临时文件失败: {}", e))?;
  fs::rename(&tmp_path, settings_path).or_else(|_| {
    let _ = fs::remove_file(settings_path);
    fs::rename(&tmp_path, settings_path).map_err(|e| format!("更新 settings.json 失败: {}", e))
  })?;
  Ok(())
}

pub fn apply_provider(
  provider: Option<&MuseCodeProviderRecord>,
  proxy_base_url: Option<&str>,
) -> Result<(), String> {
  let path = settings_file_path();
  apply_provider_at(&path, provider, proxy_base_url)
}

pub fn restore_backup_at(settings_path: &Path) -> Result<(), String> {
  let backup_path = backup_file_path_for(settings_path);
  if !backup_path.is_file() {
    return Err("未找到自动备份文件".to_string());
  }
  let raw = fs::read(&backup_path).map_err(|e| format!("读取备份失败: {}", e))?;
  if let Some(parent) = settings_path.parent() {
    fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {}", e))?;
  }
  fs::write(settings_path, raw).map_err(|e| format!("恢复配置失败: {}", e))?;
  Ok(())
}

pub fn restore_backup() -> Result<(), String> {
  let path = settings_file_path();
  restore_backup_at(&path)
}

pub fn open_settings_file() -> Result<String, String> {
  let path = settings_file_path();
  let target = if path.is_file() {
    path.clone()
  } else {
    let parent = path
      .parent()
      .ok_or_else(|| "无法解析配置目录".to_string())?
      .to_path_buf();
    let _ = fs::create_dir_all(&parent);
    parent
  };

  #[cfg(target_os = "windows")]
  {
    use std::os::windows::process::CommandExt;
    let mut cmd = std::process::Command::new("explorer");
    if target.is_file() {
      let norm = target
        .canonicalize()
        .ok()
        .map(|cp| {
          let s = cp.to_string_lossy().into_owned();
          if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
            format!(r"\\{rest}")
          } else {
            s.strip_prefix(r"\\?\").unwrap_or(&s).to_string()
          }
        })
        .unwrap_or_else(|| target.to_string_lossy().replace('/', "\\"));
      let safe = norm.replace('"', "");
      cmd.raw_arg(format!("/select,\"{safe}\""));
    } else {
      cmd.arg(&target);
    }
    let _ = cmd.spawn();
  }
  #[cfg(target_os = "macos")]
  {
    let _ = std::process::Command::new("open").arg("-R").arg(&target).spawn();
  }
  #[cfg(target_os = "linux")]
  {
    // No portable "select this file" on Linux file managers: open the containing folder.
    let dir = if target.is_file() { target.parent().map(|p| p.to_path_buf()).unwrap_or_else(|| target.clone()) } else { target.clone() };
    let _ = open::that(dir);
  }

  Ok(target.to_string_lossy().to_string())
}

pub async fn test_provider(base_url: &str, api_key: &str, auth_mode: &str) -> MuseCodeTestResult {
  let clean_base = normalize_base_url(base_url);
  let valid_http = valid_provider_base_url(&clean_base);
  if clean_base.is_empty() || !valid_http {
    return MuseCodeTestResult {
      ok: false,
      latency_ms: 0,
      status_code: None,
      models: Vec::new(),
      message: "Base URL 须使用 HTTPS 或本机/局域网 HTTP，不得含凭据".to_string(),
    };
  }
  let target = format!("{}/models", clean_base);
  let client = match reqwest::Client::builder()
    .timeout(Duration::from_secs(12))
    .redirect(reqwest::redirect::Policy::none())
    .build()
  {
    Ok(c) => c,
    Err(e) => {
      return MuseCodeTestResult {
        ok: false,
        latency_ms: 0,
        status_code: None,
        models: Vec::new(),
        message: format!("HTTP 客户端初始化失败: {}", e),
      };
    }
  };

  let mut req = client.get(&target).header("Accept", "application/json");
  let clean_key = api_key.trim();
  if auth_mode != "none" && !clean_key.is_empty() {
    req = req.header("Authorization", format!("Bearer {}", clean_key));
  }

  let start = Instant::now();
  match req.send().await {
    Ok(resp) => {
      let elapsed = start.elapsed().as_millis().max(1) as i64;
      let status = resp.status().as_u16() as i32;
      if !(200..300).contains(&status) {
        return MuseCodeTestResult {
          ok: false, latency_ms: elapsed, status_code: Some(status), models: Vec::new(),
          message: format!("HTTP {}", status),
        };
      }
      let failure = || MuseCodeTestResult {
        ok: false, latency_ms: elapsed, status_code: Some(status), models: Vec::new(),
        message: "API 未返回有效模型列表或响应过大".to_string(),
      };
      use futures_util::StreamExt;
      let mut stream = resp.bytes_stream();
      let mut body = Vec::new();
      while let Some(part) = stream.next().await {
        let Ok(part) = part else { return failure(); };
        if body.len().saturating_add(part.len()) > 2 * 1024 * 1024 { return failure(); }
        body.extend_from_slice(&part);
      }
      let Ok(val) = serde_json::from_slice::<Value>(&body) else { return failure(); };
      let Some(arr) = val.get("data").and_then(|v| v.as_array()) else { return failure(); };
      let mut model_set = BTreeSet::new();
      for item in arr {
        if let Some(id) = item.get("id").and_then(|v| v.as_str()) {
          let t = id.trim();
          if !t.is_empty() && t.len() <= 256 { model_set.insert(t.to_string()); }
        }
      }
      let models: Vec<String> = model_set.into_iter().take(200).collect();
      let msg = if models.is_empty() {
        format!("连接成功（{}ms），未返回模型列表", elapsed)
      } else {
        format!("连接成功（{}ms），拉取到 {} 个模型", elapsed, models.len())
      };
      MuseCodeTestResult {
        ok: true,
        latency_ms: elapsed,
        status_code: Some(status),
        models,
        message: msg,
      }
    }
    Err(_) => {
      let elapsed = start.elapsed().as_millis().max(1) as i64;
      MuseCodeTestResult {
        ok: false,
        latency_ms: elapsed,
        status_code: None,
        models: Vec::new(),
        message: "API 连接或响应验证失败".to_string(),
      }
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn compatible_provider_base_url_policy() {
    for valid in [
      "https://example.invalid/v1",
      "http://127.0.0.1:3000/v1",
      "http://localhost/v1",
      "http://[::1]:8000/v1",
      "http://192.168.1.20:11434/v1",
      "http://10.0.0.5:8000/v1",
    ] {
      assert!(valid_provider_base_url(valid), "{}", valid);
    }
    for invalid in ["http://example.invalid/v1", "https://fixture:placeholder@example.invalid/v1", "https://example.invalid/v1?k=placeholder", "https://example.invalid/v1#fragment", "file:///tmp/fixture"] {
      assert!(!valid_provider_base_url(invalid), "{}", invalid);
    }
  }

  #[test]
  fn known_streaming_usage_is_endpoint_scoped_and_preserves_options() {
    let endpoint = "https://api.openai.com/v1/chat/completions";
    let mut body = serde_json::json!({"stream": true});
    assert!(add_known_streaming_usage(&mut body, endpoint));
    assert_eq!(body["stream_options"]["include_usage"], true);
    for other in [
      "http://127.0.0.1:8080/v1/chat/completions",
      "https://example.invalid/v1/chat/completions",
      "https://api.openai.com.example.invalid/v1/chat/completions",
      "https://api.openai.com:8443/v1/chat/completions",
      "https://api.openai.com/v1/responses",
      "https://api.openai.com/v1/chat/completions?x=1",
    ] {
      let mut body = serde_json::json!({"stream": true});
      assert!(!add_known_streaming_usage(&mut body, other), "{other}");
      assert!(body.get("stream_options").is_none());
    }
    for mut body in [
      serde_json::json!({"stream": false}),
      serde_json::json!({"stream": true, "stream_options": {"include_usage": false}}),
      serde_json::json!({"stream": true, "stream_options": null}),
      serde_json::json!([]),
    ] {
      let before = body.clone();
      assert!(!add_known_streaming_usage(&mut body, endpoint));
      assert_eq!(body, before);
    }
  }

  #[test]
  fn provider_estimated_usage_header() {
    let mut headers = reqwest::header::HeaderMap::new();
    assert!(!is_estimated_provider_usage(&headers));
    headers.insert("x-muse2api-usage", reqwest::header::HeaderValue::from_static("Estimated"));
    assert!(is_estimated_provider_usage(&headers));
  }

  #[test]
  fn apply_preserves_unknown_fields_creates_backup_and_restores_official() {
    let dir = env::temp_dir().join(format!("muse_code_test_{}", crate::models::now_ms()));
    fs::create_dir_all(&dir).unwrap();
    let settings = dir.join("settings.json");
    let orig = r#"{"schema_version":1,"mcp_servers":{"demo":{"url":"http://localhost:9000"}},"theme":"dark"}"#;
    fs::write(&settings, orig).unwrap();

    let provider = MuseCodeProviderRecord {
      id: "p1".into(),
      name: "OpenRouter".into(),
      preset: "openrouter".into(),
      base_url: "https://openrouter.ai/api/v1/".into(),
      api_key: "fixture-not-a-credential-3456".into(),
      model: "google/gemini-2.5-pro".into(),
      auth_mode: "bearer".into(),
      last_latency_ms: None,
      available_models: vec![],
      updated_at_ms: 1,
    };

    apply_provider_at(&settings, Some(&provider), None).unwrap();
    let backup = backup_file_path_for(&settings);
    assert!(backup.is_file());
    assert_eq!(fs::read_to_string(&backup).unwrap(), orig);

    let written: Value = serde_json::from_str(&fs::read_to_string(&settings).unwrap()).unwrap();
    assert_eq!(written["schema_version"], 1);
    assert_eq!(written["theme"], "dark");
    assert_eq!(written["mcp_servers"]["demo"]["url"], "http://localhost:9000");
    assert_eq!(
      written["endpoint_transport"]["base_url"],
      "https://openrouter.ai/api/v1"
    );
    assert_eq!(
      written["endpoint_transport"]["auth"],
      "Bearer fixture-not-a-credential-3456"
    );
    assert_eq!(written["model"], "google/gemini-2.5-pro");

    let st = read_status_at(&settings, &[provider.clone()], Some("p1"), None);
    assert_eq!(st.active_provider_id.as_deref(), Some("p1"));
    assert_eq!(st.current_auth.as_deref(), Some("Bearer ••••3456"));
    assert!(st.has_backup);

    // Switch back to official default
    apply_provider_at(&settings, None, None).unwrap();
    let official: Value = serde_json::from_str(&fs::read_to_string(&settings).unwrap()).unwrap();
    assert_eq!(official["schema_version"], 1);
    assert_eq!(official["theme"], "dark");
    assert!(official.get("endpoint_transport").is_none());
    assert!(official.get("model").is_none());

    let _ = fs::remove_dir_all(&dir);
  }
}
