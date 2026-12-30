use crate::models::{now_ms, UpdateState};
use futures_util::StreamExt;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::fs::File;
use std::io::Write;
use std::path::PathBuf;
use std::process::Command;
use std::time::Duration;

const GITHUB_RELEASE_API: &str =
  "https://api.github.com/repos/lucaisgrowing/muse-switcher/releases/latest";

fn normalize_proxy_entry(raw: &str) -> Option<String> {
  let trimmed = raw.trim().trim_matches('"');
  if trimmed.is_empty() {
    return None;
  }
  if trimmed.contains("://") {
    return Some(trimmed.to_string());
  }
  // Windows ProxyServer may be "http=127.0.0.1:7890;https=127.0.0.1:7890" or "socks=127.0.0.1:7891" or "127.0.0.1:7890"
  if trimmed.contains('=') {
    let mut https_val: Option<String> = None;
    let mut http_val: Option<String> = None;
    let mut socks_val: Option<String> = None;
    for part in trimmed.split(';') {
      let Some((k, v)) = part.split_once('=') else { continue };
      let key = k.trim().to_ascii_lowercase();
      let val = v.trim();
      if val.is_empty() {
        continue;
      }
      if key == "https" {
        https_val = Some(if val.contains("://") { val.to_string() } else { format!("http://{val}") });
      } else if key == "http" {
        http_val = Some(if val.contains("://") { val.to_string() } else { format!("http://{val}") });
      } else if key == "socks" || key == "socks5" {
        socks_val = Some(if val.contains("://") { val.to_string() } else { format!("socks5h://{val}") });
      }
    }
    return https_val.or(http_val).or(socks_val);
  }
  Some(format!("http://{trimmed}"))
}

fn detect_system_proxy() -> Option<String> {
  for key in ["HTTPS_PROXY", "https_proxy", "ALL_PROXY", "all_proxy", "HTTP_PROXY", "http_proxy"] {
    if let Ok(val) = std::env::var(key) {
      if let Some(norm) = normalize_proxy_entry(&val) {
        return Some(norm);
      }
    }
  }
  #[cfg(target_os = "windows")]
  {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let out = Command::new("reg")
      .args([
        "query",
        r"HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings",
      ])
      .creation_flags(CREATE_NO_WINDOW)
      .output()
      .ok()?;
    if !out.status.success() {
      return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let mut enabled = false;
    let mut server: Option<String> = None;
    for line in text.lines() {
      let cols: Vec<&str> = line.split_whitespace().collect();
      if cols.len() >= 3 && cols[0].eq_ignore_ascii_case("ProxyEnable") {
        let v = cols[2].trim();
        enabled = v == "0x1" || v == "1";
      } else if cols.len() >= 3 && cols[0].eq_ignore_ascii_case("ProxyServer") {
        server = Some(cols[2..].join(" "));
      }
    }
    if enabled {
      if let Some(srv) = server {
        return normalize_proxy_entry(&srv);
      }
    }
  }
  None
}

fn is_trusted_updater_hop(raw: &str) -> bool {
  let Ok(u) = url::Url::parse(raw) else { return false };
  if u.scheme() != "https" {
    return false;
  }
  match u.host_str() {
    Some("api.github.com") => u.path().starts_with("/repos/lucaisgrowing/muse-switcher/"),
    Some("github.com") => u.path().starts_with("/lucaisgrowing/muse-switcher/releases/download/"),
    Some("objects.githubusercontent.com" | "release-assets.githubusercontent.com") => true,
    _ => false,
  }
}

fn build_updater_client(timeout_secs: u64, http1_only: bool, proxy_url: Option<&str>) -> Result<reqwest::Client, reqwest::Error> {
  let redirect_policy = reqwest::redirect::Policy::custom(|attempt| {
    if attempt.previous().len() >= 5 {
      return attempt.error("更新跳转次数过多");
    }
    if !is_trusted_updater_hop(attempt.url().as_str()) {
      return attempt.error("拒绝跳转到非受信任域名");
    }
    attempt.follow()
  });
  let mut builder = reqwest::Client::builder()
    .timeout(Duration::from_secs(timeout_secs))
    .connect_timeout(Duration::from_secs(15))
    .redirect(redirect_policy)
    .user_agent("Muse-Switcher-Windows");
  if http1_only {
    builder = builder.http1_only();
  }
  if let Some(px) = proxy_url {
    if let Ok(proxy) = reqwest::Proxy::all(px) {
      builder = builder.proxy(proxy);
    }
  }
  builder.build()
}

fn compare_semver(a: &str, b: &str) -> std::cmp::Ordering {
  let parse = |s: &str| -> Vec<u32> {
    s.trim()
      .trim_start_matches('v')
      .split('.')
      .map(|p| p.chars().take_while(|c| c.is_ascii_digit()).collect::<String>().parse().unwrap_or(0))
      .collect()
  };
  let va = parse(a);
  let vb = parse(b);
  let len = va.len().max(vb.len());
  for i in 0..len {
    let x = *va.get(i).unwrap_or(&0);
    let y = *vb.get(i).unwrap_or(&0);
    if x != y {
      return x.cmp(&y);
    }
  }
  std::cmp::Ordering::Equal
}

pub async fn fetch_latest_github_release(current_version: &str) -> UpdateState {
  let mut st = UpdateState::initial(current_version);
  st.checked_at_ms = Some(now_ms());
  let sys_proxy = detect_system_proxy();
  let client = match build_updater_client(15, false, sys_proxy.as_deref()) {
    Ok(c) => c,
    Err(e) => {
      st.status = "error".into();
      st.message = Some(format!("检查更新失败：{e}"));
      return st;
    }
  };

  let resp = match client
    .get(GITHUB_RELEASE_API)
    .header("Accept", "application/vnd.github+json")
    .send()
    .await
  {
    Ok(r) => r,
    Err(e) => {
      st.status = "error".into();
      st.message = Some(format!("无法连接 GitHub Releases：{e}"));
      return st;
    }
  };
  if !resp.status().is_success() {
    st.status = "error".into();
    st.message = Some(format!("检查更新返回 HTTP {}", resp.status().as_u16()));
    return st;
  }
  let Ok(val) = resp.json::<Value>().await else {
    st.status = "error".into();
    st.message = Some("解析版本信息失败".into());
    return st;
  };
  let tag = val.get("tag_name").and_then(|v| v.as_str()).unwrap_or("");
  let latest = tag.trim_start_matches('v').to_string();
  let has_update = !latest.is_empty()
    && compare_semver(&latest, current_version) == std::cmp::Ordering::Greater;

  let mut dl_url: Option<String> = None;
  let mut asset_name: Option<String> = None;
  let mut asset_size: Option<i64> = None;
  let mut asset_sha256: Option<String> = None;
  // The in-app installer flow only handles the Windows NSIS setup. On Linux the release page
  // is offered instead (download_url stays None), so a .exe is never fetched there.
  let assets_for_installer = if cfg!(windows) { val.get("assets").and_then(|a| a.as_array()) } else { None };
  if let Some(assets) = assets_for_installer {
    let pick = assets
      .iter()
      .find(|a| {
        let n = a.get("name").and_then(|v| v.as_str()).unwrap_or("").to_lowercase();
        n.ends_with(".exe") && (n.contains("windows") || n.contains("setup"))
      })
      .or_else(|| {
        assets.iter().find(|a| {
          a.get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_lowercase()
            .ends_with(".exe")
        })
      });
    if let Some(a) = pick {
      dl_url = a.get("browser_download_url").and_then(|v| v.as_str()).map(String::from);
      asset_name = a.get("name").and_then(|v| v.as_str()).map(String::from);
      asset_size = a.get("size").and_then(|v| v.as_i64());
      asset_sha256 = a
        .get("digest")
        .and_then(|v| v.as_str())
        .and_then(parse_github_sha256_digest);
    }
  }

  st.latest_version = if latest.is_empty() { None } else { Some(latest.clone()) };
  st.has_update = has_update;
  st.release_title = val.get("name").and_then(|v| v.as_str()).map(String::from);
  st.release_notes = val.get("body").and_then(|v| v.as_str()).map(String::from);
  st.release_url = val.get("html_url").and_then(|v| v.as_str()).map(String::from);
  st.download_url = dl_url;
  st.asset_name = asset_name;
  st.asset_size = asset_size;
  st.asset_sha256 = asset_sha256;
  st.published_at = val.get("published_at").and_then(|v| v.as_str()).map(String::from);
  st.status = if has_update {
    "available".into()
  } else {
    "up_to_date".into()
  };
  st.message = Some(if has_update {
    format!("发现新版本 v{latest}")
  } else {
    format!("当前已是最新版本 v{current_version}")
  });
  st
}

fn parse_github_sha256_digest(raw: &str) -> Option<String> {
  let trimmed = raw.trim().to_ascii_lowercase();
  let hex = trimmed.strip_prefix("sha256:").unwrap_or(&trimmed);
  if hex.len() == 64 && hex.chars().all(|c| c.is_ascii_hexdigit()) {
    Some(hex.to_string())
  } else {
    None
  }
}

fn is_trusted_release_url(raw: &str) -> bool {
  let Ok(u) = url::Url::parse(raw) else { return false };
  if u.scheme() != "https" {
    return false;
  }
  match u.host_str() {
    Some("github.com") => u.path().starts_with("/lucaisgrowing/muse-switcher/releases/download/"),
    Some("objects.githubusercontent.com" | "release-assets.githubusercontent.com") => true,
    _ => false,
  }
}

async fn fetch_expected_sha256(download_url: &str, sys_proxy: Option<&str>) -> Result<String, String> {
  let sha_url = format!("{download_url}.sha256");
  let client = build_updater_client(20, false, sys_proxy)
    .or_else(|_| build_updater_client(20, true, None))
    .map_err(|e| format!("初始化校验客户端失败：{e}"))?;
  let resp = client
    .get(&sha_url)
    .send()
    .await
    .map_err(|e| format!("无法获取官方 SHA-256 校验文件：{e}"))?;
  if !resp.status().is_success() {
    return Err(format!(
      "该版本缺少官方 .sha256 校验文件（HTTP {}），为保障安全已中止自动安装，请前往 GitHub 手动核对下载",
      resp.status().as_u16()
    ));
  }
  let body = resp
    .text()
    .await
    .map_err(|e| format!("读取 .sha256 校验文件失败：{e}"))?;
  let first = body
    .split_whitespace()
    .next()
    .unwrap_or("")
    .trim()
    .to_ascii_lowercase();
  if first.len() != 64 || !first.chars().all(|c| c.is_ascii_hexdigit()) {
    return Err("官方 .sha256 校验文件格式无效，已中止自动安装".into());
  }
  Ok(first)
}

pub async fn download_and_launch_windows_installer<F>(
  download_url: &str,
  expected_size: Option<i64>,
  expected_sha256_hint: Option<&str>,
  mut on_progress: F,
) -> Result<PathBuf, String>
where
  F: FnMut(f64, String),
{
  if !is_trusted_release_url(download_url) {
    return Err("更新下载地址非受信任的 GitHub 官方域名，已拦截".into());
  }
  let out_path = std::env::temp_dir().join(format!("Muse-Switcher-Update-{}.exe", now_ms()));
  let mut last_err = String::from("下载更新包失败");
  let mut downloaded_ok = false;
  let mut actual_sha256 = String::new();

  let sys_proxy = detect_system_proxy();
  let expected_sha256 = match expected_sha256_hint.and_then(parse_github_sha256_digest) {
    Some(valid) => valid,
    None => {
      on_progress(0.02, "正在获取官方 SHA-256 校验指纹…".into());
      fetch_expected_sha256(download_url, sys_proxy.as_deref()).await?
    }
  };

  for attempt in 1..=3 {
    if attempt > 1 {
      on_progress(0.05, format!("网络波动，正在第 {attempt} 次重试下载…"));
      tokio::time::sleep(Duration::from_millis(900)).await;
    }
    let _ = std::fs::remove_file(&out_path);
    // Attempt 1: system proxy + HTTP/2; Attempt 2: system proxy + HTTP/1.1; Attempt 3: direct fallback if proxy failed
    let use_proxy = if attempt <= 2 { sys_proxy.as_deref() } else { None };
    let http1_only = attempt >= 2;
    let client = match build_updater_client(300, http1_only, use_proxy) {
      Ok(c) => c,
      Err(e) => {
        last_err = e.to_string();
        continue;
      }
    };
    let via_proxy = use_proxy.is_some();
    let resp = match client.get(download_url).send().await {
      Ok(r) => r,
      Err(e) => {
        last_err = format!("下载更新包失败：{e}");
        continue;
      }
    };
    if !resp.status().is_success() {
      last_err = format!("下载返回 HTTP {}", resp.status().as_u16());
      continue;
    }
    let total = resp
      .content_length()
      .map(|v| v as i64)
      .or(expected_size)
      .unwrap_or(0);
    let mut file = match File::create(&out_path) {
      Ok(f) => f,
      Err(e) => return Err(format!("创建临时安装文件失败：{e}")),
    };
    let mut downloaded: i64 = 0;
    let mut hasher = Sha256::new();
    let mut stream = resp.bytes_stream();
    let mut stream_err: Option<String> = None;
    while let Some(chunk) = stream.next().await {
      match chunk {
        Ok(bytes) => {
          if let Err(e) = file.write_all(&bytes) {
            stream_err = Some(e.to_string());
            break;
          }
          hasher.update(&bytes);
          downloaded += bytes.len() as i64;
          let prog = if total > 0 {
            (downloaded as f64 / total as f64).clamp(0.05, 0.96)
          } else {
            0.5
          };
          let mb = (downloaded as f64) / (1024.0 * 1024.0);
          let label = if via_proxy {
            format!("正在通过系统代理下载 Windows 安装包（{mb:.1} MB）…")
          } else {
            format!("正在下载 Windows 安装包（{mb:.1} MB）…")
          };
          on_progress(prog, label);
        }
        Err(e) => {
          stream_err = Some(format!("下载中断：{e}"));
          break;
        }
      }
    }
    let _ = file.flush();
    if let Some(e) = stream_err {
      last_err = e;
      continue;
    }
    if downloaded >= 100_000 {
      let digest = hasher.finalize();
      actual_sha256 = digest.iter().map(|b| format!("{b:02x}")).collect::<String>();
      if actual_sha256 == expected_sha256 {
        downloaded_ok = true;
        break;
      }
      last_err = format!(
        "安装包 SHA-256 校验失败（期望 {}…，实际 {}…），文件可能被篡改或下载损坏",
        &expected_sha256[..12],
        &actual_sha256[..12]
      );
      continue;
    }
    last_err = format!("下载文件不完整（仅 {downloaded} 字节）");
  }

  if !downloaded_ok {
    let _ = std::fs::remove_file(&out_path);
    return Err(last_err);
  }
  on_progress(0.99, format!("SHA-256 校验通过（{}…），正在自动静默覆盖升级…", &actual_sha256[..10]));
  // /P = Tauri NSIS passive mode (progress bar only, no Next/Finish clicks);
  // /R = automatically relaunch Muse Switcher after upgrade completes.
  Command::new(&out_path)
    .arg("/P")
    .arg("/R")
    .spawn()
    .map_err(|e| format!("无法启动安装程序：{e}"))?;
  Ok(out_path)
}
