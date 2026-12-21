use crate::manager::AppManager;
use crate::models::{now_ms, RelayConfig, RelayState};
use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::Engine;
use futures_util::{SinkExt, StreamExt};
use rand::RngCore;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::fs;
use std::net::IpAddr;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio_tungstenite::tungstenite::Message;

static RELAY_GEN: AtomicU64 = AtomicU64::new(0);

fn discover_lan_ipv4_addresses() -> Vec<String> {
  let mut ranked: Vec<(i32, String)> = Vec::new();
  let mut seen = HashSet::new();
  if let Ok(ifas) = local_ip_address::list_afinet_netifas() {
    for (name, ip) in ifas {
      if let IpAddr::V4(v4) = ip {
        if v4.is_loopback() || v4.is_link_local() || v4.is_unspecified() {
          continue;
        }
        let s = v4.to_string();
        if !seen.insert(s.clone()) {
          continue;
        }
        let low = name.to_lowercase();
        let mut score = 50;
        if low.contains("wi-fi") || low.contains("wlan") || low.contains("ethernet") || low == "en0" {
          score = 95;
        } else if s.starts_with("100.") {
          score = 88;
        } else if s.starts_with("192.168.") {
          score = 85;
        } else if s.starts_with("10.") {
          score = 80;
        }
        ranked.push((score, s));
      }
    }
  }
  ranked.sort_by(|a, b| b.0.cmp(&a.0));
  ranked.into_iter().map(|(_, ip)| ip).collect()
}

fn build_remote_pair_url(cfg: &RelayConfig) -> Option<String> {
  let raw = cfg.relay_url.trim();
  if raw.is_empty() {
    return None;
  }
  let base = if cfg.mobile_base_url.trim().is_empty() {
    "https://museswitcher.org/mobile/"
  } else {
    cfg.mobile_base_url.trim()
  };
  let norm_base = if base.ends_with('/') {
    base.to_string()
  } else {
    format!("{base}/")
  };
  let enc_relay = url::form_urlencoded::byte_serialize(raw.as_bytes()).collect::<String>();
  let enc_room = url::form_urlencoded::byte_serialize(cfg.room_id.as_bytes()).collect::<String>();
  let enc_key = url::form_urlencoded::byte_serialize(cfg.e2ee_key.as_bytes()).collect::<String>();
  Some(format!("{norm_base}#relay={enc_relay}&room={enc_room}&key={enc_key}"))
}

fn resolve_mobile_dist_dir(app: &AppHandle) -> PathBuf {
  if let Ok(res_dir) = app.path().resource_dir() {
    let cand = res_dir.join("mobile");
    if cand.join("index.html").exists() {
      return cand;
    }
  }
  if let Ok(cwd) = std::env::current_dir() {
    for rel in ["dist-mobile", "../dist-mobile", "docs/mobile", "../docs/mobile"] {
      let cand = cwd.join(rel);
      if cand.join("index.html").exists() {
        return cand;
      }
    }
  }
  PathBuf::from("dist-mobile")
}

fn constant_time_eq(a: &str, b: &str) -> bool {
  let ab = a.as_bytes();
  let bb = b.as_bytes();
  if ab.len() != bb.len() || ab.is_empty() {
    return false;
  }
  let mut diff: u8 = 0;
  for (x, y) in ab.iter().zip(bb.iter()) {
    diff |= x ^ y;
  }
  diff == 0
}

fn mime_type(path: &Path) -> &'static str {
  match path
    .extension()
    .and_then(|e| e.to_str())
    .unwrap_or("")
    .to_ascii_lowercase()
    .as_str()
  {
    "html" => "text/html; charset=utf-8",
    "js" | "mjs" => "application/javascript; charset=utf-8",
    "css" => "text/css; charset=utf-8",
    "svg" => "image/svg+xml",
    "png" => "image/png",
    "webmanifest" => "application/manifest+json; charset=utf-8",
    "json" => "application/json; charset=utf-8",
    _ => "application/octet-stream",
  }
}

pub fn normalize_relay_base_url(raw: &str) -> Option<(String, String)> {
  let trimmed = raw.trim();
  if trimmed.is_empty() {
    return None;
  }
  let mut candidate = trimmed.to_string();
  for token in trimmed.split_whitespace() {
    let low = token.to_ascii_lowercase();
    if low.starts_with("wss://") || low.starts_with("ws://") || low.starts_with("https://") || low.starts_with("http://") {
      candidate = token.trim_matches(|c| c == '"' || c == '\'' || c == '<' || c == '>').to_string();
      break;
    }
  }
  if !candidate.contains("://") && candidate.contains('.') && !candidate.contains(' ') {
    candidate = format!("wss://{candidate}");
  }
  let mut parsed = url::Url::parse(&candidate).ok()?;
  let scheme = parsed.scheme().to_ascii_lowercase();
  if !matches!(scheme.as_str(), "ws" | "wss" | "http" | "https") {
    return None;
  }
  let host = parsed.host_str()?;
  if host.is_empty() {
    return None;
  }
  parsed.set_query(None);
  parsed.set_fragment(None);
  let mut path = parsed.path().trim_end_matches('/').to_string();
  if path.to_ascii_lowercase().ends_with("/ws") {
    path.truncate(path.len() - 3);
  } else if path.to_ascii_lowercase().ends_with("/health") {
    path.truncate(path.len() - 7);
  }
  parsed.set_path(&path);
  let is_secure = scheme == "wss" || scheme == "https";
  let _ = parsed.set_scheme(if is_secure { "wss" } else { "ws" });
  let ws_base = parsed.to_string().trim_end_matches('/').to_string();
  let _ = parsed.set_scheme(if is_secure { "https" } else { "http" });
  let http_base = parsed.to_string().trim_end_matches('/').to_string();
  Some((ws_base, http_base))
}

pub async fn test_relay_endpoint(raw_url: &str) -> Value {
  let mut steps: Vec<Value> = Vec::new();
  let Some((ws_base, http_base)) = normalize_relay_base_url(raw_url) else {
    steps.push(json!({
      "id": "format",
      "label": "中继地址格式",
      "ok": false,
      "detail": "地址格式不正确，请填写如 wss://muse-switcher-relay.xxx.workers.dev"
    }));
    return json!({
      "ok": false,
      "normalizedUrl": "",
      "summary": "中继地址格式无效",
      "hint": "请填写 Cloudflare Worker 部署完成后显示的 workers.dev 域名（支持直接粘贴 https:// 或 wss://）。",
      "steps": steps
    });
  };
  steps.push(json!({
    "id": "format",
    "label": "中继地址格式",
    "ok": true,
    "detail": format!("已规范化为 {ws_base}")
  }));

  let client = match reqwest::Client::builder().timeout(Duration::from_secs(8)).build() {
    Ok(c) => c,
    Err(e) => {
      steps.push(json!({ "id": "health", "label": "中继服务可达性 (/health)", "ok": false, "detail": e.to_string() }));
      return json!({ "ok": false, "normalizedUrl": ws_base, "summary": "初始化网络检测失败", "hint": "请检查系统网络配置", "steps": steps });
    }
  };
  let t0 = std::time::Instant::now();
  let health_url = format!("{http_base}/health");
  let supports_header_auth;
  match client.get(&health_url).send().await {
    Ok(resp) => {
      let ms = t0.elapsed().as_millis() as u64;
      let code = resp.status().as_u16();
      let body = resp.text().await.unwrap_or_default();
      let parsed_json: Value = serde_json::from_str(&body).unwrap_or_else(|_| json!({}));
      let service = parsed_json.get("service").and_then(|v| v.as_str()).unwrap_or("");
      let worker_ver = parsed_json.get("version").and_then(|v| v.as_u64()).unwrap_or(1);
      let auth_header_cap = parsed_json.get("authHeader").and_then(|v| v.as_bool()).unwrap_or(false);
      if code == 200 && service == "muse-switcher-relay" {
        supports_header_auth = auth_header_cap || worker_ver >= 2;
        steps.push(json!({
          "id": "health",
          "label": "中继服务可达性 (/health)",
          "ok": true,
          "ms": ms,
          "detail": if supports_header_auth {
            format!("已检测到 Muse Switcher 中继服务 v{worker_ver}（{ms}ms，支持 Header 鉴权）")
          } else {
            format!("已检测到旧版 v1 中继 Worker（{ms}ms，建议执行 npx wrangler deploy 升级至 v2）")
          }
        }));
      } else if code == 404 {
        steps.push(json!({
          "id": "health",
          "label": "中继服务可达性 (/health)",
          "ok": false,
          "ms": ms,
          "detail": "返回 HTTP 404（未找到中继路由）"
        }));
        return json!({
          "ok": false,
          "normalizedUrl": ws_base,
          "summary": "该域名上未部署 Muse 中继服务（HTTP 404）",
          "hint": "请确认已进入仓库的 relay-worker 目录执行 npx wrangler deploy，而不是在根目录或 Cloudflare Pages 部署。",
          "steps": steps
        });
      } else {
        steps.push(json!({
          "id": "health",
          "label": "中继服务可达性 (/health)",
          "ok": false,
          "ms": ms,
          "detail": format!("HTTP {code}，未检测到 Muse 中继服务")
        }));
        return json!({
          "ok": false,
          "normalizedUrl": ws_base,
          "summary": format!("中继服务返回异常（HTTP {code}）"),
          "hint": "请检查是否填错了域名，或 Worker 是否已正常上线。",
          "steps": steps
        });
      }
    }
    Err(e) => {
      let ms = t0.elapsed().as_millis() as u64;
      steps.push(json!({
        "id": "health",
        "label": "中继服务可达性 (/health)",
        "ok": false,
        "ms": ms,
        "detail": format!("连接失败：{e}")
      }));
      return json!({
        "ok": false,
        "normalizedUrl": ws_base,
        "summary": "无法连接到中继服务器",
        "hint": "请确认电脑网络/代理畅通，且域名拼写正确。",
        "steps": steps
      });
    }
  }

  let ws_t0 = std::time::Instant::now();
  let ts = now_ms() as u64;
  let diag_room = format!("diag{:08x}", ts & 0xffff_ffff);
  let diag_token = format!("diag{:016x}{:016x}", ts, ts.wrapping_mul(6364136223846793005u64));
  let ws_url = if supports_header_auth {
    format!("{ws_base}/ws?room={diag_room}&role=host")
  } else {
    format!("{ws_base}/ws?room={diag_room}&role=host&token={diag_token}")
  };
  let ws_res = tokio::time::timeout(Duration::from_secs(6), async {
    use tokio_tungstenite::tungstenite::client::IntoClientRequest;
    let mut ws_req = ws_url.as_str().into_client_request().map_err(|e| e.to_string())?;
    let auth_val = tokio_tungstenite::tungstenite::http::HeaderValue::from_str(&format!("Bearer {diag_token}"))
      .map_err(|e| e.to_string())?;
    ws_req.headers_mut().insert(tokio_tungstenite::tungstenite::http::header::AUTHORIZATION, auth_val);
    let (mut stream, _) = tokio_tungstenite::connect_async(ws_req).await.map_err(|e| e.to_string())?;
    stream
      .send(Message::Text(r#"{"type":"ping"}"#.into()))
      .await
      .map_err(|e| e.to_string())?;
    if let Some(msg) = stream.next().await {
      let _ = msg.map_err(|e| e.to_string())?;
      let _ = stream.close(None).await;
      Ok::<(), String>(())
    } else {
      Err("连接被服务器立即关闭".into())
    }
  })
  .await;

  let ws_ms = ws_t0.elapsed().as_millis() as u64;
  match ws_res {
    Ok(Ok(())) => {
      steps.push(json!({
        "id": "ws",
        "label": "实时加密通道握手 (WebSocket)",
        "ok": true,
        "ms": ws_ms,
        "detail": if supports_header_auth {
          format!("双向加密通道正常（握手 {ws_ms}ms，Header 鉴权已启用）")
        } else {
          format!("双向加密通道正常（握手 {ws_ms}ms，当前为旧版 v1 兼容模式）")
        }
      }));
      json!({
        "ok": true,
        "normalizedUrl": ws_base,
        "summary": if supports_header_auth {
          format!("中继服务完全正常（延迟 {ws_ms}ms），可以扫码配对手机！")
        } else {
          format!("中继服务可用（延迟 {ws_ms}ms，旧版 v1 兼容模式）")
        },
        "hint": if supports_header_auth {
          ""
        } else {
          "检测到你部署的仍是旧版 v1 relay-worker，桌面端已自动兼容连接；建议拉取最新仓库代码并在 relay-worker 目录重新执行 npx wrangler deploy 升级至 v2 Header 鉴权。"
        },
        "steps": steps
      })
    }
    Ok(Err(e)) => {
      steps.push(json!({
        "id": "ws",
        "label": "实时加密通道握手 (WebSocket)",
        "ok": false,
        "ms": ws_ms,
        "detail": format!("WebSocket 握手失败：{e}")
      }));
      json!({
        "ok": false,
        "normalizedUrl": ws_base,
        "summary": "HTTP 可达但 WebSocket 通道握手失败",
        "hint": "常见原因：1) 本地代理未开启 WebSocket 转发；2) Worker 未包含 Durable Objects（请在 relay-worker 目录重新执行 npx wrangler deploy）。",
        "steps": steps
      })
    }
    Err(_) => {
      steps.push(json!({
        "id": "ws",
        "label": "实时加密通道握手 (WebSocket)",
        "ok": false,
        "ms": ws_ms,
        "detail": "等待中继握手响应超时（6秒）"
      }));
      json!({
        "ok": false,
        "normalizedUrl": ws_base,
        "summary": "WebSocket 握手超时",
        "hint": "请检查代理/防火墙是否阻止了 WebSocket 连接。",
        "steps": steps
      })
    }
  }
}

pub fn apply_relay_config(mgr: Arc<AppManager>, app: AppHandle, cfg: RelayConfig) {
  let gen = RELAY_GEN.fetch_add(1, Ordering::SeqCst) + 1;
  tauri::async_runtime::spawn(async move {
    let mut initial = RelayState::idle(cfg.port);
    initial.remote_pair_url = build_remote_pair_url(&cfg);
    mgr.set_relay_state(&app, initial).await;
    if !cfg.enabled {
      return;
    }

    let mobile_dir = resolve_mobile_dist_dir(&app);

    // 1. Spawn LAN HTTP Server
    let mgr_lan = Arc::clone(&mgr);
    let app_lan = app.clone();
    let cfg_lan = cfg.clone();
    tauri::async_runtime::spawn(async move {
      run_lan_http_server(mgr_lan, app_lan, cfg_lan, mobile_dir, gen).await;
    });

    // 2. Spawn Remote E2EE WebSocket Client (if configured)
    if !cfg.relay_url.trim().is_empty() {
      let mgr_ws = Arc::clone(&mgr);
      let app_ws = app.clone();
      let cfg_ws = cfg.clone();
      tauri::async_runtime::spawn(async move {
        run_remote_ws_loop(mgr_ws, app_ws, cfg_ws, gen).await;
      });
    }
  });
}

async fn run_lan_http_server(
  mgr: Arc<AppManager>,
  app: AppHandle,
  cfg: RelayConfig,
  mobile_dir: PathBuf,
  gen: u64,
) {
  let port = cfg.port.clamp(1024, 65535);
  let listener = match TcpListener::bind(("0.0.0.0", port)).await {
    Ok(l) => l,
    Err(e) => {
      mgr
        .update_relay_state(&app, |st| {
          st.running = false;
          st.error = Some(format!("无法监听端口 {port}：{e}"));
        })
        .await;
      return;
    }
  };

  let mut urls: Vec<String> = discover_lan_ipv4_addresses()
    .into_iter()
    .map(|ip| format!("http://{ip}:{port}"))
    .collect();
  if urls.is_empty() {
    urls.push(format!("http://127.0.0.1:{port}"));
  }
  let pair_url = urls.first().map(|u| format!("{u}/#pair={}", cfg.token));
  let remote_pair = build_remote_pair_url(&cfg);

  mgr
    .update_relay_state(&app, |st| {
      st.running = true;
      st.port = port;
      st.lan_urls = urls.clone();
      st.pair_url = pair_url.clone();
      st.remote_pair_url = remote_pair.clone();
      st.error = None;
    })
    .await;

  loop {
    if RELAY_GEN.load(Ordering::SeqCst) != gen {
      break;
    }
    let accept_res = tokio::time::timeout(Duration::from_millis(600), listener.accept()).await;
    let Ok(Ok((stream, _peer))) = accept_res else {
      continue;
    };
    let mgr_c = Arc::clone(&mgr);
    let app_c = app.clone();
    let tok = cfg.token.clone();
    let dir = mobile_dir.clone();
    tauri::async_runtime::spawn(async move {
      handle_http_client(stream, mgr_c, app_c, tok, dir).await;
    });
  }
}

fn allowed_cors_origin(origin: &str) -> Option<String> {
  let o = origin.trim();
  if o.is_empty() || o.bytes().any(|b| b < 0x20 || b == 0x7f) {
    return None;
  }
  let Ok(u) = url::Url::parse(o) else { return None };
  let scheme = u.scheme();
  if scheme != "http" && scheme != "https" {
    return None;
  }
  let host = u.host_str().unwrap_or("").to_ascii_lowercase();
  if host.is_empty() {
    return None;
  }
  let canonical = match u.port() {
    Some(p) => format!("{scheme}://{host}:{p}"),
    None => format!("{scheme}://{host}"),
  };
  if host == "museswitcher.org"
    || host == "www.museswitcher.org"
    || host == "lucaisgrowing.github.io"
    || host == "localhost"
    || host == "127.0.0.1"
  {
    return Some(canonical);
  }
  if let Ok(ip) = host.parse::<std::net::Ipv4Addr>() {
    let oct = ip.octets();
    let is_lan = ip.is_private()
      || ip.is_loopback()
      || (oct[0] == 100 && (oct[1] & 0b1100_0000) == 64);
    if is_lan {
      return Some(canonical);
    }
  }
  None
}

async fn write_http(
  stream: &mut TcpStream,
  status: &str,
  content_type: &str,
  body: &[u8],
  cors_origin: Option<&str>,
) {
  let cors_line = match cors_origin {
    Some(orig) => format!("Access-Control-Allow-Origin: {orig}\r\nVary: Origin\r\n"),
    None => String::new(),
  };
  let head = format!(
    "HTTP/1.1 {status}\r\n\
     Content-Type: {content_type}\r\n\
     Content-Length: {}\r\n\
     {cors_line}\
     X-Content-Type-Options: nosniff\r\n\
     Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n\
     Access-Control-Allow-Headers: Content-Type, Authorization\r\n\
     Cache-Control: no-cache\r\n\
     Connection: close\r\n\r\n",
    body.len()
  );
  let _ = stream.write_all(head.as_bytes()).await;
  let _ = stream.write_all(body).await;
  let _ = stream.flush().await;
}

async fn handle_http_client(
  mut stream: TcpStream,
  mgr: Arc<AppManager>,
  app: AppHandle,
  token: String,
  mobile_dir: PathBuf,
) {
  const MAX_HEADER_BYTES: usize = 32 * 1024;
  const MAX_BODY_BYTES: usize = 2 * 1024 * 1024;
  let mut buf = Vec::with_capacity(8192);
  let mut tmp = [0u8; 4096];
  let mut header_end: Option<usize> = None;
  let mut content_length: usize = 0;

  while buf.len() < MAX_HEADER_BYTES + MAX_BODY_BYTES {
    let n = match tokio::time::timeout(Duration::from_secs(10), stream.read(&mut tmp)).await {
      Ok(Ok(0)) | Ok(Err(_)) | Err(_) => break,
      Ok(Ok(n)) => n,
    };
    buf.extend_from_slice(&tmp[..n]);
    if header_end.is_none() {
      if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
        if pos > MAX_HEADER_BYTES {
          write_http(&mut stream, "431 Request Header Fields Too Large", "text/plain", b"Headers too large", None).await;
          return;
        }
        header_end = Some(pos + 4);
        let head_str = String::from_utf8_lossy(&buf[..pos]);
        for line in head_str.lines().skip(1) {
          if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case("content-length") {
              match v.trim().parse::<usize>() {
                Ok(cl) if cl <= MAX_BODY_BYTES => content_length = cl,
                _ => {
                  write_http(&mut stream, "413 Payload Too Large", "text/plain", b"Payload too large", None).await;
                  return;
                }
              }
            }
          }
        }
      } else if buf.len() > MAX_HEADER_BYTES {
        write_http(&mut stream, "431 Request Header Fields Too Large", "text/plain", b"Headers too large", None).await;
        return;
      }
    }
    if let Some(end) = header_end {
      let Some(target_len) = end.checked_add(content_length) else {
        write_http(&mut stream, "413 Payload Too Large", "text/plain", b"Payload too large", None).await;
        return;
      };
      if buf.len() >= target_len {
        break;
      }
    }
  }

  let Some(end) = header_end else {
    return;
  };
  let head_str = String::from_utf8_lossy(&buf[..end - 4]).to_string();
  let mut lines = head_str.lines();
  let first_line = lines.next().unwrap_or("");
  let mut parts = first_line.split_whitespace();
  let method = parts.next().unwrap_or("GET");
  let raw_target = parts.next().unwrap_or("/");
  let path = raw_target.split('?').next().unwrap_or("/");

  let mut auth_header = String::new();
  let mut origin_header = String::new();
  for line in lines {
    if let Some((k, v)) = line.split_once(':') {
      if k.trim().eq_ignore_ascii_case("authorization") {
        auth_header = v.trim().to_string();
      } else if k.trim().eq_ignore_ascii_case("origin") {
        origin_header = v.trim().to_string();
      }
    }
  }
  let cors_origin_owned = allowed_cors_origin(&origin_header);
  let cors_origin = cors_origin_owned.as_deref();

  if method == "OPTIONS" {
    write_http(&mut stream, "204 No Content", "text/plain", b"", cors_origin).await;
    return;
  }

  if path == "/api/health" {
    write_http(
      &mut stream,
      "200 OK",
      "application/json; charset=utf-8",
      br#"{"ok":true,"service":"muse-switcher-lan"}"#,
      cors_origin,
    )
    .await;
    return;
  }

  if path == "/api/rpc" && method == "POST" {
    let expected = format!("Bearer {token}");
    if !constant_time_eq(&auth_header, &expected) {
      write_http(
        &mut stream,
        "401 Unauthorized",
        "application/json; charset=utf-8",
        br#"{"ok":false,"error":"Unauthorized"}"#,
        cors_origin,
      )
      .await;
      return;
    }
    let body_end = end.saturating_add(content_length).min(buf.len());
    let body_slice = &buf[end..body_end];
    let parsed: Value = match serde_json::from_slice(body_slice) {
      Ok(v) => v,
      Err(_) => {
        write_http(
          &mut stream,
          "400 Bad Request",
          "application/json; charset=utf-8",
          br#"{"ok":false,"error":"Invalid JSON"}"#,
          cors_origin,
        )
        .await;
        return;
      }
    };
    let rpc_method = parsed.get("method").and_then(|v| v.as_str()).unwrap_or("");
    let rpc_params = parsed.get("params").cloned().unwrap_or_else(|| json!({}));
    mgr
      .update_relay_state(&app, |st| {
        st.last_client_at_ms = Some(now_ms());
      })
      .await;
    let resp = match mgr.handle_relay_rpc(&app, rpc_method, rpc_params).await {
      Ok(data) => json!({ "ok": true, "data": data }),
      Err(err) => json!({ "ok": false, "error": err }),
    };
    let out = serde_json::to_vec(&resp).unwrap_or_else(|_| br#"{"ok":false}"#.to_vec());
    write_http(&mut stream, "200 OK", "application/json; charset=utf-8", &out, cors_origin).await;
    return;
  }

  if method == "GET" {
    let rel = if path == "/" { "index.html" } else { path.trim_start_matches('/') };
    let rel_lower = rel.to_ascii_lowercase();
    if rel.is_empty()
      || rel.starts_with('/')
      || rel.contains("..")
      || rel.contains('\\')
      || rel.contains(':')
      || rel_lower.contains("%2e")
      || rel_lower.contains("%5c")
      || rel_lower.contains("%00")
      || rel.bytes().any(|b| b < 0x20 || b == 0x7f)
    {
      write_http(&mut stream, "403 Forbidden", "text/plain", b"Forbidden", cors_origin).await;
      return;
    }
    if let Ok(canon_root) = fs::canonicalize(&mobile_dir) {
      let candidate = mobile_dir.join(rel);
      if let Ok(canon_cand) = fs::canonicalize(&candidate) {
        if !canon_cand.starts_with(&canon_root) {
          write_http(&mut stream, "403 Forbidden", "text/plain", b"Forbidden", cors_origin).await;
          return;
        }
        if canon_cand.is_file() {
          if let Ok(bytes) = fs::read(&canon_cand) {
            write_http(&mut stream, "200 OK", mime_type(&canon_cand), &bytes, cors_origin).await;
            return;
          }
        }
      }
      // Never serve index.html for missing static assets (would fail strict MIME checks)
      let is_asset_req = rel_lower.starts_with("assets/")
        || [".js", ".mjs", ".css", ".png", ".svg", ".ico", ".json", ".webmanifest", ".map", ".woff", ".woff2"]
          .iter()
          .any(|ext| rel_lower.ends_with(ext));
      if is_asset_req {
        write_http(&mut stream, "404 Not Found", "text/plain; charset=utf-8", b"Asset not found", cors_origin).await;
        return;
      }
      let fallback = canon_root.join("index.html");
      if fallback.is_file() {
        if let Ok(bytes) = fs::read(&fallback) {
          write_http(&mut stream, "200 OK", "text/html; charset=utf-8", &bytes, cors_origin).await;
          return;
        }
      }
    }
    write_http(&mut stream, "404 Not Found", "text/plain", b"Mobile UI not found", cors_origin).await;
    return;
  }

  write_http(&mut stream, "405 Method Not Allowed", "text/plain", b"Method Not Allowed", cors_origin).await;
}

async fn probe_relay_worker_supports_header_auth(http_base: &str) -> bool {
  let health_url = format!("{http_base}/health");
  let Ok(client) = reqwest::Client::builder()
    .timeout(Duration::from_secs(4))
    .build()
  else {
    return true;
  };
  let Ok(resp) = client.get(&health_url).send().await else {
    return true;
  };
  if resp.status().as_u16() != 200 {
    return true;
  }
  let Ok(val) = resp.json::<Value>().await else {
    return true;
  };
  if val.get("service").and_then(|v| v.as_str()) != Some("muse-switcher-relay") {
    return true;
  }
  let ver = val.get("version").and_then(|v| v.as_u64()).unwrap_or(1);
  let auth_header = val.get("authHeader").and_then(|v| v.as_bool()).unwrap_or(false);
  auth_header || ver >= 2
}

fn send_e2ee_error(
  cipher: &Aes256Gcm,
  tx: &tokio::sync::mpsc::UnboundedSender<String>,
  req_id: &str,
  room_id: &str,
  err_msg: &str,
) {
  let resp_val = json!({
    "id": req_id,
    "ok": false,
    "dir": "h2c",
    "roomId": room_id,
    "error": err_msg,
  });
  if let Ok(resp_bytes) = serde_json::to_vec(&resp_val) {
    let mut nonce_bytes = [0u8; 12];
    rand::rngs::OsRng.fill_bytes(&mut nonce_bytes);
    if let Ok(enc) = cipher.encrypt(Nonce::from_slice(&nonce_bytes), resp_bytes.as_ref()) {
      let env = json!({
        "v": 1,
        "type": "e2ee",
        "id": req_id,
        "iv": base64::engine::general_purpose::STANDARD.encode(nonce_bytes),
        "ct": base64::engine::general_purpose::STANDARD.encode(enc),
      });
      let _ = tx.send(env.to_string());
    }
  }
}

async fn run_remote_ws_loop(mgr: Arc<AppManager>, app: AppHandle, cfg: RelayConfig, gen: u64) {
  let key_bytes = match base64::engine::general_purpose::URL_SAFE_NO_PAD.decode(cfg.e2ee_key.trim()) {
    Ok(k) if k.len() == 32 => k,
    _ => {
      mgr
        .update_relay_state(&app, |st| {
          st.error = Some("端到端加密密钥无效，请点击重置配对密钥".into());
        })
        .await;
      return;
    }
  };
  let Ok(cipher) = Aes256Gcm::new_from_slice(&key_bytes) else {
    return;
  };
  let cipher = Arc::new(cipher);

  let mut base = cfg.relay_url.trim().trim_end_matches('/').to_string();
  if base.to_ascii_lowercase().starts_with("https://") {
    base = format!("wss://{}", &base[8..]);
  } else if base.to_ascii_lowercase().starts_with("http://") {
    base = format!("ws://{}", &base[7..]);
  }
  let host_token: String = {
    use sha2::{Digest, Sha256};
    let mut h = Sha256::new();
    h.update(b"muse-relay-host:");
    h.update(&key_bytes);
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
  };
  let http_base = if base.to_ascii_lowercase().starts_with("wss://") {
    format!("https://{}", &base[6..])
  } else if base.to_ascii_lowercase().starts_with("ws://") {
    format!("http://{}", &base[5..])
  } else {
    base.clone()
  };
  let mut seen_replay_keys: std::collections::HashMap<String, i64> = std::collections::HashMap::new();

  while RELAY_GEN.load(Ordering::SeqCst) == gen {
    let supports_header = probe_relay_worker_supports_header_auth(&http_base).await;
    if RELAY_GEN.load(Ordering::SeqCst) != gen {
      break;
    }
    let ws_url = if supports_header {
      format!("{base}/ws?room={}&role=host", cfg.room_id)
    } else {
      format!("{base}/ws?room={}&role=host&token={}", cfg.room_id, host_token)
    };
    let connect_res = tokio::time::timeout(Duration::from_secs(15), async {
      use tokio_tungstenite::tungstenite::client::IntoClientRequest;
      let mut ws_req = ws_url.as_str().into_client_request()?;
      if let Ok(auth_val) = tokio_tungstenite::tungstenite::http::HeaderValue::from_str(&format!("Bearer {host_token}")) {
        ws_req.headers_mut().insert(tokio_tungstenite::tungstenite::http::header::AUTHORIZATION, auth_val);
      }
      tokio_tungstenite::connect_async(ws_req).await
    }).await;
    if RELAY_GEN.load(Ordering::SeqCst) != gen {
      break;
    }
    match connect_res {
      Ok(Ok((ws_stream, _))) => {
        let legacy_notice = if supports_header {
          None
        } else {
          Some("当前已兼容连接旧版 v1 中继 Worker，建议进入 relay-worker 目录执行 npx wrangler deploy 升级至 v2 Header 鉴权".to_string())
        };
        mgr
          .update_relay_state(&app, |st| {
            st.remote_connected = true;
            st.error = legacy_notice.clone();
          })
          .await;
        let (mut write, mut read) = ws_stream.split();
        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel::<String>();

        let write_task = tauri::async_runtime::spawn(async move {
          while let Some(txt) = rx.recv().await {
            if write.send(Message::Text(txt.into())).await.is_err() {
              break;
            }
          }
        });

        let tx_ping = tx.clone();
        let ping_task = tauri::async_runtime::spawn(async move {
          loop {
            tokio::time::sleep(Duration::from_secs(15)).await;
            if RELAY_GEN.load(Ordering::SeqCst) != gen {
              break;
            }
            if tx_ping.send(r#"{"type":"ping"}"#.to_string()).is_err() {
              break;
            }
          }
        });

        while RELAY_GEN.load(Ordering::SeqCst) == gen {
          // Ping fires every 15s; if nothing arrives for 34s (e.g. half-open socket after sleep), break & reconnect!
          let next_msg = tokio::time::timeout(Duration::from_secs(34), read.next()).await;
          let msg = match next_msg {
            Ok(Some(Ok(m))) => m,
            Ok(None) | Ok(Some(Err(_))) | Err(_) => break,
          };
          let raw_text = match msg {
            Message::Text(s) => s.to_string(),
            Message::Binary(b) => String::from_utf8_lossy(&b).to_string(),
            Message::Close(_) => break,
            _ => continue,
          };
          let Ok(obj) = serde_json::from_str::<Value>(&raw_text) else {
            continue;
          };
          let msg_type = obj.get("type").and_then(|v| v.as_str()).unwrap_or("");
          if msg_type == "presence" || msg_type == "pong" {
            let peers = obj.get("clients").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
            mgr
              .update_relay_state(&app, |st| {
                st.remote_connected = true;
                st.connected_peers = peers;
              })
              .await;
            continue;
          }
          if msg_type != "e2ee" {
            continue;
          }
          let Some(iv_b64) = obj.get("iv").and_then(|v| v.as_str()) else { continue };
          let Some(ct_b64) = obj.get("ct").and_then(|v| v.as_str()) else { continue };
          let Ok(iv) = base64::engine::general_purpose::STANDARD.decode(iv_b64) else { continue };
          let Ok(ct) = base64::engine::general_purpose::STANDARD.decode(ct_b64) else { continue };
          if iv.len() != 12 {
            continue;
          }
          let Ok(plain) = cipher.decrypt(Nonce::from_slice(&iv), ct.as_ref()) else {
            continue;
          };
          let Ok(req) = serde_json::from_slice::<Value>(&plain) else {
            continue;
          };
          let req_id = req.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
          let rpc_method = req.get("method").and_then(|v| v.as_str()).unwrap_or("").to_string();
          let rpc_params = req.get("params").cloned().unwrap_or_else(|| json!({}));
          if req_id.is_empty() || rpc_method.is_empty() {
            continue;
          }
          if let Some(dir) = req.get("dir").and_then(|v| v.as_str()) {
            if dir != "c2h" {
              continue;
            }
          }
          if let Some(r_room) = req.get("roomId").and_then(|v| v.as_str()) {
            if !r_room.is_empty() && r_room != cfg.room_id {
              continue;
            }
          }
          let now = now_ms();
          let Some(ts_val) = req.get("ts").and_then(|v| v.as_i64()) else {
            send_e2ee_error(
              &cipher,
              &tx,
              &req_id,
              &cfg.room_id,
              "手机端页面版本过旧（缺少安全时间戳），请下拉刷新或重新打开 museswitcher.org/mobile/ 升级后再试",
            );
            continue;
          };
          if (now - ts_val).abs() > 90_000 {
            send_e2ee_error(
              &cipher,
              &tx,
              &req_id,
              &cfg.room_id,
              "请求时间戳偏差超过 90 秒，请检查手机与电脑系统时间后重试",
            );
            continue;
          }
          seen_replay_keys.retain(|_, seen_at| now - *seen_at <= 120_000);
          if seen_replay_keys.len() > 2048 {
            seen_replay_keys.clear();
          }
          let replay_key = format!("{req_id}:{iv_b64}");
          if seen_replay_keys.contains_key(&replay_key) {
            continue;
          }
          seen_replay_keys.insert(replay_key, now);

          let mgr_r = Arc::clone(&mgr);
          let app_r = app.clone();
          let cipher_r = Arc::clone(&cipher);
          let tx_r = tx.clone();
          let room_id_r = cfg.room_id.clone();
          tauri::async_runtime::spawn(async move {
            mgr_r
              .update_relay_state(&app_r, |st| {
                st.last_client_at_ms = Some(now_ms());
              })
              .await;
            let resp_val = match mgr_r.handle_relay_rpc(&app_r, &rpc_method, rpc_params).await {
              Ok(data) => json!({ "id": req_id, "ok": true, "dir": "h2c", "roomId": room_id_r, "data": data }),
              Err(err) => json!({ "id": req_id, "ok": false, "dir": "h2c", "roomId": room_id_r, "error": err }),
            };
            if let Ok(resp_bytes) = serde_json::to_vec(&resp_val) {
              let mut nonce_bytes = [0u8; 12];
              rand::rngs::OsRng.fill_bytes(&mut nonce_bytes);
              if let Ok(enc) = cipher_r.encrypt(Nonce::from_slice(&nonce_bytes), resp_bytes.as_ref()) {
                let env = json!({
                  "v": 1,
                  "type": "e2ee",
                  "id": req_id,
                  "iv": base64::engine::general_purpose::STANDARD.encode(nonce_bytes),
                  "ct": base64::engine::general_purpose::STANDARD.encode(enc),
                });
                let _ = tx_r.send(env.to_string());
              }
            }
          });
        }

        ping_task.abort();
        write_task.abort();
        if RELAY_GEN.load(Ordering::SeqCst) == gen {
          mgr
            .update_relay_state(&app, |st| {
              st.remote_connected = false;
              st.connected_peers = 0;
            })
            .await;
        }
      }
      Ok(Err(e)) => {
        if RELAY_GEN.load(Ordering::SeqCst) == gen {
          mgr
            .update_relay_state(&app, |st| {
              st.remote_connected = false;
              st.connected_peers = 0;
              st.error = Some(format!("公网中继连接失败（{e}），正在重连…"));
            })
            .await;
        }
      }
      Err(_) => {
        if RELAY_GEN.load(Ordering::SeqCst) == gen {
          mgr
            .update_relay_state(&app, |st| {
              st.remote_connected = false;
              st.connected_peers = 0;
              st.error = Some("公网中继连接超时，正在重连…".into());
            })
            .await;
        }
      }
    }
    tokio::time::sleep(Duration::from_secs(3)).await;
  }
}
