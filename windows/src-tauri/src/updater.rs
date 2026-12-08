use crate::models::{now_ms, UpdateState};
use futures_util::StreamExt;
use serde_json::Value;
use std::fs::File;
use std::io::Write;
use std::path::PathBuf;
use std::process::Command;
use std::time::Duration;

const GITHUB_RELEASE_API: &str =
  "https://api.github.com/repos/lucaisgrowing/muse-switcher/releases/latest";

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
  let client = match reqwest::Client::builder()
    .timeout(Duration::from_secs(15))
    .user_agent("Muse-Switcher-Windows")
    .build()
  {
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
  if let Some(assets) = val.get("assets").and_then(|a| a.as_array()) {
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

pub async fn download_and_launch_windows_installer<F>(
  download_url: &str,
  expected_size: Option<i64>,
  mut on_progress: F,
) -> Result<PathBuf, String>
where
  F: FnMut(f64, String),
{
  let out_path = std::env::temp_dir().join(format!("Muse-Switcher-Update-{}.exe", now_ms()));
  let mut last_err = String::from("下载更新包失败");
  let mut downloaded_ok = false;

  for attempt in 1..=3 {
    if attempt > 1 {
      on_progress(0.05, format!("网络波动，正在第 {attempt} 次重试下载…"));
      tokio::time::sleep(Duration::from_millis(900)).await;
    }
    let _ = std::fs::remove_file(&out_path);
    let client = match reqwest::Client::builder()
      .timeout(Duration::from_secs(300))
      .http1_only()
      .user_agent("Muse-Switcher-Windows")
      .build()
    {
      Ok(c) => c,
      Err(e) => {
        last_err = e.to_string();
        continue;
      }
    };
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
    let mut stream = resp.bytes_stream();
    let mut stream_err: Option<String> = None;
    while let Some(chunk) = stream.next().await {
      match chunk {
        Ok(bytes) => {
          if let Err(e) = file.write_all(&bytes) {
            stream_err = Some(e.to_string());
            break;
          }
          downloaded += bytes.len() as i64;
          let prog = if total > 0 {
            (downloaded as f64 / total as f64).clamp(0.05, 0.98)
          } else {
            0.5
          };
          let mb = (downloaded as f64) / (1024.0 * 1024.0);
          on_progress(prog, format!("正在下载 Windows 安装包（{mb:.1} MB）…"));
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
      downloaded_ok = true;
      break;
    }
    last_err = format!("下载文件不完整（仅 {downloaded} 字节）");
  }

  if !downloaded_ok {
    let _ = std::fs::remove_file(&out_path);
    return Err(last_err);
  }
  on_progress(1.0, "正在启动安装程序…".into());
  Command::new(&out_path)
    .spawn()
    .map_err(|e| format!("无法启动安装程序：{e}"))?;
  Ok(out_path)
}
