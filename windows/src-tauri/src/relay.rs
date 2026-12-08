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
    "https://lucaisgrowing.github.io/muse-switcher/mobile/"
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

async fn write_http(stream: &mut TcpStream, status: &str, content_type: &str, body: &[u8]) {
  let head = format!(
    "HTTP/1.1 {status}\r\n\
     Content-Type: {content_type}\r\n\
     Content-Length: {}\r\n\
     Access-Control-Allow-Origin: *\r\n\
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
  let mut buf = Vec::with_capacity(8192);
  let mut tmp = [0u8; 4096];
  let mut header_end: Option<usize> = None;
  let mut content_length: usize = 0;

  while buf.len() < 2 * 1024 * 1024 {
    let n = match tokio::time::timeout(Duration::from_secs(10), stream.read(&mut tmp)).await {
      Ok(Ok(0)) | Ok(Err(_)) | Err(_) => break,
      Ok(Ok(n)) => n,
    };
    buf.extend_from_slice(&tmp[..n]);
    if header_end.is_none() {
      if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
        header_end = Some(pos + 4);
        let head_str = String::from_utf8_lossy(&buf[..pos]);
        for line in head_str.lines().skip(1) {
          if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case("content-length") {
              content_length = v.trim().parse::<usize>().unwrap_or(0);
            }
          }
        }
      }
    }
    if let Some(end) = header_end {
      if buf.len() >= end + content_length {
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
  for line in lines {
    if let Some((k, v)) = line.split_once(':') {
      if k.trim().eq_ignore_ascii_case("authorization") {
        auth_header = v.trim().to_string();
      }
    }
  }

  if method == "OPTIONS" {
    write_http(&mut stream, "204 No Content", "text/plain", b"").await;
    return;
  }

  if path == "/api/health" {
    write_http(
      &mut stream,
      "200 OK",
      "application/json; charset=utf-8",
      br#"{"ok":true,"service":"muse-switcher-lan"}"#,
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
      )
      .await;
      return;
    }
    let body_end = (end + content_length).min(buf.len());
    let body_slice = &buf[end..body_end];
    let parsed: Value = match serde_json::from_slice(body_slice) {
      Ok(v) => v,
      Err(_) => {
        write_http(
          &mut stream,
          "400 Bad Request",
          "application/json; charset=utf-8",
          br#"{"ok":false,"error":"Invalid JSON"}"#,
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
    write_http(&mut stream, "200 OK", "application/json; charset=utf-8", &out).await;
    return;
  }

  if method == "GET" {
    let rel = if path == "/" { "index.html" } else { path.trim_start_matches('/') };
    if rel.contains("..") || rel.contains('\\') {
      write_http(&mut stream, "403 Forbidden", "text/plain", b"Forbidden").await;
      return;
    }
    let candidate = mobile_dir.join(rel);
    if candidate.is_file() {
      if let Ok(bytes) = fs::read(&candidate) {
        write_http(&mut stream, "200 OK", mime_type(&candidate), &bytes).await;
        return;
      }
    }
    let fallback = mobile_dir.join("index.html");
    if fallback.is_file() {
      if let Ok(bytes) = fs::read(&fallback) {
        write_http(&mut stream, "200 OK", "text/html; charset=utf-8", &bytes).await;
        return;
      }
    }
    write_http(&mut stream, "404 Not Found", "text/plain", b"Mobile UI not found").await;
    return;
  }

  write_http(&mut stream, "405 Method Not Allowed", "text/plain", b"Method Not Allowed").await;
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
  let ws_url = format!("{base}/ws?room={}&role=host", cfg.room_id);

  while RELAY_GEN.load(Ordering::SeqCst) == gen {
    match tokio_tungstenite::connect_async(&ws_url).await {
      Ok((ws_stream, _)) => {
        mgr
          .update_relay_state(&app, |st| {
            st.remote_connected = true;
            st.error = None;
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
            tokio::time::sleep(Duration::from_secs(22)).await;
            if RELAY_GEN.load(Ordering::SeqCst) != gen {
              break;
            }
            if tx_ping.send(r#"{"type":"ping"}"#.to_string()).is_err() {
              break;
            }
          }
        });

        while RELAY_GEN.load(Ordering::SeqCst) == gen {
          let next_msg = tokio::time::timeout(Duration::from_secs(35), read.next()).await;
          let msg = match next_msg {
            Ok(Some(Ok(m))) => m,
            Ok(None) | Ok(Some(Err(_))) => break,
            Err(_) => continue,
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

          let mgr_r = Arc::clone(&mgr);
          let app_r = app.clone();
          let cipher_r = Arc::clone(&cipher);
          let tx_r = tx.clone();
          tauri::async_runtime::spawn(async move {
            mgr_r
              .update_relay_state(&app_r, |st| {
                st.last_client_at_ms = Some(now_ms());
              })
              .await;
            let resp_val = match mgr_r.handle_relay_rpc(&app_r, &rpc_method, rpc_params).await {
              Ok(data) => json!({ "id": req_id, "ok": true, "data": data }),
              Err(err) => json!({ "id": req_id, "ok": false, "error": err }),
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
        mgr
          .update_relay_state(&app, |st| {
            st.remote_connected = false;
            st.connected_peers = 0;
          })
          .await;
      }
      Err(e) => {
        mgr
          .update_relay_state(&app, |st| {
            st.remote_connected = false;
            st.connected_peers = 0;
            st.error = Some(format!("公网中继连接失败（{e}），正在重连…"));
          })
          .await;
      }
    }
    tokio::time::sleep(Duration::from_secs(4)).await;
  }
}
