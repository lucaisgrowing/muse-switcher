use crate::models::{MuseCodeProviderRecord, MuseCodeProxyStatus};
use crate::muse_code::normalize_base_url;
use crate::usage::{estimate_tokens, ExternalApiUsage, UsageTracker};
use futures_util::StreamExt;
use serde_json::Value;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::watch;

struct ProxySharedState {
  enabled: bool,
  running: bool,
  port: u16,
  active_provider: Option<MuseCodeProviderRecord>,
  requests_handled: u64,
  last_error: Option<String>,
  shutdown_tx: Option<watch::Sender<bool>>,
}

pub struct MuseCodeProxyServer {
  state: Arc<Mutex<ProxySharedState>>,
  usage: Arc<UsageTracker>,
}

impl MuseCodeProxyServer {
  pub fn new(usage: Arc<UsageTracker>) -> Self {
    Self {
      state: Arc::new(Mutex::new(ProxySharedState {
        enabled: true,
        running: false,
        port: 18421,
        active_provider: None,
        requests_handled: 0,
        last_error: None,
        shutdown_tx: None,
      })),
      usage,
    }
  }

  pub fn status(&self) -> MuseCodeProxyStatus {
    let g = self.state.lock().unwrap();
    MuseCodeProxyStatus {
      enabled: g.enabled,
      running: g.running,
      port: g.port,
      base_url: format!("http://127.0.0.1:{}/v1", g.port),
      active_provider_id: g.active_provider.as_ref().map(|p| p.id.clone()),
      active_provider_name: g.active_provider.as_ref().map(|p| p.name.clone()),
      active_model: g
        .active_provider
        .as_ref()
        .map(|p| p.model.trim().to_string())
        .filter(|m| !m.is_empty()),
      requests_handled: g.requests_handled,
      last_error: g.last_error.clone(),
    }
  }

  pub fn set_active_provider(&self, provider: Option<MuseCodeProviderRecord>) {
    if let Ok(mut g) = self.state.lock() {
      g.active_provider = provider;
    }
  }

  pub fn stop(&self) {
    if let Ok(mut g) = self.state.lock() {
      if let Some(tx) = g.shutdown_tx.take() {
        let _ = tx.send(true);
      }
      g.running = false;
    }
  }

  pub fn configure(
    &self,
    enabled: bool,
    port: u16,
    active_provider: Option<MuseCodeProviderRecord>,
    on_update: Option<Arc<dyn Fn() + Send + Sync>>,
  ) {
    let valid_port = if port >= 1024 { port } else { 18421 };
    let need_restart = {
      let mut g = self.state.lock().unwrap();
      let restart = (g.enabled != enabled) || (g.port != valid_port) || (enabled && !g.running);
      g.enabled = enabled;
      g.port = valid_port;
      g.active_provider = active_provider;
      restart
    };

    if !enabled {
      self.stop();
      if let Some(cb) = on_update {
        cb();
      }
      return;
    }

    if need_restart {
      self.stop();
      let state = Arc::clone(&self.state);
      let usage = Arc::clone(&self.usage);
      let (tx, mut rx) = watch::channel(false);
      {
        let mut g = state.lock().unwrap();
        g.shutdown_tx = Some(tx);
      }
      tauri::async_runtime::spawn(async move {
        let bind_addr = format!("127.0.0.1:{}", valid_port);
        match TcpListener::bind(&bind_addr).await {
          Ok(listener) => {
            let actual_port = listener.local_addr().map(|a| a.port()).unwrap_or(valid_port);
            {
              let mut g = state.lock().unwrap();
              g.port = actual_port;
              g.running = true;
              g.last_error = None;
            }
            if let Some(cb) = &on_update {
              cb();
            }
            loop {
              tokio::select! {
                _ = rx.changed() => {
                  if *rx.borrow() {
                    break;
                  }
                }
                accept_res = listener.accept() => {
                  match accept_res {
                    Ok((stream, _)) => {
                      let st = Arc::clone(&state);
                      let us = Arc::clone(&usage);
                      let cb_c = on_update.clone();
                      tauri::async_runtime::spawn(async move {
                        handle_connection(stream, st, us, cb_c).await;
                      });
                    }
                    Err(_) => break,
                  }
                }
              }
            }
            if let Ok(mut g) = state.lock() {
              g.running = false;
            }
          }
          Err(err) => {
            if let Ok(mut g) = state.lock() {
              g.running = false;
              g.last_error = Some(format!("绑定 {} 失败: {}", bind_addr, err));
            }
            if let Some(cb) = &on_update {
              cb();
            }
          }
        }
      });
    }
  }
}

struct ParsedRequest {
  method: String,
  path: String,
  headers: HashMap<String, String>,
  body: Vec<u8>,
}

const MAX_PROXY_HEADER_BYTES: usize = 64 * 1024;
const MAX_PROXY_BODY_BYTES: usize = 16 * 1024 * 1024;

fn decode_chunked(raw: &[u8]) -> Option<Vec<u8>> {
  let mut out = Vec::new();
  let mut idx = 0usize;
  while idx < raw.len() {
    let rel = raw[idx..].windows(2).position(|w| w == b"\r\n")?;
    let line = std::str::from_utf8(&raw[idx..idx + rel]).ok()?;
    let size_hex = line.split(';').next()?.trim();
    let size = usize::from_str_radix(size_hex, 16).ok()?;
    if size > MAX_PROXY_BODY_BYTES {
      return None;
    }
    idx = idx.checked_add(rel)?.checked_add(2)?;
    if size == 0 {
      if raw.len() >= idx.checked_add(2)? {
        return Some(out);
      }
      return None;
    }
    if out.len().checked_add(size)? > MAX_PROXY_BODY_BYTES {
      return None;
    }
    let next_idx = idx.checked_add(size)?;
    if raw.len() < next_idx.checked_add(2)? {
      return None;
    }
    out.extend_from_slice(&raw[idx..next_idx]);
    idx = next_idx.checked_add(2)?;
  }
  None
}

async fn read_http_request(stream: &mut TcpStream) -> Option<ParsedRequest> {
  let mut buf = Vec::with_capacity(4096);
  let mut tmp = [0u8; 8192];
  loop {
    let n = tokio::time::timeout(Duration::from_secs(30), stream.read(&mut tmp))
      .await
      .ok()?
      .ok()?;
    if n == 0 {
      return None;
    }
    let has_hdr_sep = buf.windows(4).any(|w| w == b"\r\n\r\n");
    if !has_hdr_sep && buf.len().saturating_add(n) > MAX_PROXY_HEADER_BYTES + 4 {
      return None;
    }
    if buf.len().saturating_add(n) > MAX_PROXY_HEADER_BYTES + MAX_PROXY_BODY_BYTES + 64 * 1024 {
      return None;
    }
    buf.extend_from_slice(&tmp[..n]);
    if let Some(hdr_end) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
      if hdr_end > MAX_PROXY_HEADER_BYTES {
        return None;
      }
      let header_str = std::str::from_utf8(&buf[..hdr_end]).ok()?;
      let mut lines = header_str.split("\r\n");
      let first = lines.next()?;
      let mut parts = first.split_whitespace();
      let method = parts.next()?.to_string();
      let path = parts.next()?.to_string();
      let mut headers = HashMap::new();
      for line in lines {
        if let Some((k, v)) = line.split_once(':') {
          headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
        }
      }
      let body_start = hdr_end.checked_add(4)?;
      let is_chunked = headers
        .get("transfer-encoding")
        .map(|v| v.to_ascii_lowercase().contains("chunked"))
        .unwrap_or(false);
      if is_chunked {
        if buf.len().saturating_sub(body_start) > MAX_PROXY_BODY_BYTES + 64 * 1024 {
          return None;
        }
        if let Some(decoded) = decode_chunked(&buf[body_start..]) {
          return Some(ParsedRequest {
            method,
            path,
            headers,
            body: decoded,
          });
        }
      } else {
        let content_len: usize = headers
          .get("content-length")
          .and_then(|v| v.parse().ok())
          .unwrap_or(0);
        if content_len > MAX_PROXY_BODY_BYTES {
          return None;
        }
        let target_end = body_start.checked_add(content_len)?;
        if buf.len() >= target_end {
          return Some(ParsedRequest {
            method,
            path,
            headers,
            body: buf[body_start..target_end].to_vec(),
          });
        }
      }
    } else if buf.len() > MAX_PROXY_HEADER_BYTES {
      return None;
    }
    if buf.len() > MAX_PROXY_HEADER_BYTES + MAX_PROXY_BODY_BYTES {
      return None;
    }
  }
}

async fn send_json_error(stream: &mut TcpStream, status: u16, msg: &str) {
  let body = serde_json::json!({
    "error": { "message": msg, "type": "muse_switcher_proxy_error" }
  })
  .to_string();
  let resp = format!(
    "HTTP/1.1 {} Error\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
    status,
    body.len(),
    body
  );
  let _ = stream.write_all(resp.as_bytes()).await;
}

fn resolve_upstream_url(base_url: &str, req_path: &str) -> Option<String> {
  let clean_base = normalize_base_url(base_url);
  if clean_base.is_empty() {
    return None;
  }
  let sub = if let Some(rest) = req_path.strip_prefix("/v1/") {
    format!("/{}", rest)
  } else if req_path == "/v1" {
    String::new()
  } else {
    req_path.to_string()
  };
  if sub.is_empty() {
    Some(clean_base)
  } else if sub.starts_with('/') {
    Some(format!("{}{}", clean_base, sub))
  } else {
    Some(format!("{}/{}", clean_base, sub))
  }
}

const MAX_PROXY_RESPONSE_BYTES: usize = 16 * 1024 * 1024;
const MAX_SSE_ESTIMATE_BYTES: usize = 256 * 1024;

fn is_allowed_loopback_host(host_header: Option<&String>) -> bool {
  let Some(raw) = host_header.map(|s| s.trim().to_ascii_lowercase()) else {
    return true;
  };
  if raw.is_empty() {
    return true;
  }
  let host_only = if raw.starts_with('[') {
    raw.trim_start_matches('[').split(']').next().unwrap_or("")
  } else {
    raw.split(':').next().unwrap_or("")
  };
  matches!(host_only, "127.0.0.1" | "localhost" | "::1")
}

async fn handle_connection(
  mut stream: TcpStream,
  state: Arc<Mutex<ProxySharedState>>,
  usage: Arc<UsageTracker>,
  on_update: Option<Arc<dyn Fn() + Send + Sync>>,
) {
  let Some(req) = read_http_request(&mut stream).await else {
    return;
  };
  // Block DNS rebinding & cross-origin browser requests to loopback proxy
  if req.headers.contains_key("origin") || !is_allowed_loopback_host(req.headers.get("host")) {
    send_json_error(&mut stream, 403, "Forbidden: loopback CLI requests only").await;
    return;
  }
  if req.path == "/health" || req.path == "/v1/health" {
    let body = r#"{"ok":true,"service":"muse-switcher-proxy"}"#;
    let resp = format!(
      "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
      body.len(),
      body
    );
    let _ = stream.write_all(resp.as_bytes()).await;
    return;
  }

  let provider = { state.lock().unwrap().active_provider.clone() };
  let Some(provider) = provider else {
    send_json_error(
      &mut stream,
      503,
      "Muse Switcher 本地代理未选定激活的第三方供应商，请先在 Muse Code 标签页启用一个供应商。",
    )
    .await;
    return;
  };

  let Some(target_url) = resolve_upstream_url(&provider.base_url, &req.path) else {
    send_json_error(&mut stream, 500, "上游 Base URL 无效").await;
    return;
  };

  let is_chat_or_comp = req.method.eq_ignore_ascii_case("POST")
    && (req.path.contains("/chat/completions")
      || req.path.contains("/responses")
      || req.path.contains("/completions"));

  let mut requested_model = provider.model.trim().to_string();
  let mut is_stream = false;
  let mut injected_stream_options = false;
  let mut body_to_send = req.body.clone();
  let mut est_input_text = String::new();

  if is_chat_or_comp {
    if let Ok(mut json) = serde_json::from_slice::<Value>(&req.body) {
      if let Some(m) = json.get("model").and_then(|v| v.as_str()) {
        if !m.trim().is_empty() {
          requested_model = m.trim().to_string();
        }
      } else if !provider.model.trim().is_empty() {
        json["model"] = Value::String(provider.model.trim().to_string());
      }
      is_stream = json.get("stream").and_then(|v| v.as_bool()).unwrap_or(false);
      if let Some(msgs) = json.get("messages").and_then(|v| v.as_array()) {
        for m in msgs {
          if let Some(c) = m.get("content").and_then(|v| v.as_str()) {
            est_input_text.push_str(c);
            est_input_text.push('\n');
          }
        }
      } else if let Some(inp) = json.get("input").and_then(|v| v.as_str()) {
        est_input_text.push_str(inp);
      }
      if is_stream
        && req.path.contains("/chat/completions")
        && json.get("stream_options").is_none()
      {
        json["stream_options"] = serde_json::json!({ "include_usage": true });
        if let Ok(enc) = serde_json::to_vec(&json) {
          body_to_send = enc;
          injected_stream_options = true;
        }
      }
    }
  }

  let client = match reqwest::Client::builder()
    .timeout(Duration::from_secs(300))
    .build()
  {
    Ok(c) => c,
    Err(e) => {
      send_json_error(&mut stream, 500, &e.to_string()).await;
      return;
    }
  };

  let method = reqwest::Method::from_bytes(req.method.as_bytes()).unwrap_or(reqwest::Method::POST);
  let build_req = |body: Vec<u8>| {
    let mut rb = client.request(method.clone(), &target_url);
    for (k, v) in &req.headers {
      if matches!(
        k.as_str(),
        "host" | "authorization" | "content-length" | "connection" | "transfer-encoding" | "accept-encoding"
      ) {
        continue;
      }
      rb = rb.header(k.as_str(), v.as_str());
    }
    rb = rb.header("accept-encoding", "identity");
    if provider.auth_mode != "none" {
      let key = provider.api_key.trim();
      if !key.is_empty() {
        rb = rb.bearer_auth(key);
      } else if let Some(inc) = req.headers.get("authorization") {
        rb = rb.header("authorization", inc.as_str());
      }
    }
    if !body.is_empty() {
      rb = rb.body(body);
    }
    rb
  };

  let mut resp = match build_req(body_to_send).send().await {
    Ok(r) => r,
    Err(e) => {
      if let Ok(mut g) = state.lock() {
        g.last_error = Some(e.to_string());
      }
      send_json_error(&mut stream, 502, &format!("上游请求失败: {}", e)).await;
      return;
    }
  };

  if resp.status().as_u16() == 400 && injected_stream_options {
    let err_txt = resp.text().await.unwrap_or_default();
    if err_txt.to_ascii_lowercase().contains("stream_options") {
      match build_req(req.body.clone()).send().await {
        Ok(r2) => resp = r2,
        Err(e) => {
          send_json_error(&mut stream, 502, &format!("上游重试失败: {}", e)).await;
          return;
        }
      }
    } else {
      let out = format!(
        "HTTP/1.1 400 Bad Request\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        err_txt.len(),
        err_txt
      );
      let _ = stream.write_all(out.as_bytes()).await;
      return;
    }
  }

  let status_code = resp.status().as_u16();
  let ct = resp
    .headers()
    .get(reqwest::header::CONTENT_TYPE)
    .and_then(|v| v.to_str().ok())
    .unwrap_or(if is_stream {
      "text/event-stream"
    } else {
      "application/json"
    })
    .to_string();
  let is_sse = ct.to_ascii_lowercase().contains("event-stream");

  if is_sse {
    let head = format!(
      "HTTP/1.1 {} OK\r\nContent-Type: {}\r\nCache-Control: no-cache\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n",
      status_code, ct
    );
    if stream.write_all(head.as_bytes()).await.is_err() {
      return;
    }

    let mut exact_in: u64 = 0;
    let mut exact_out: u64 = 0;
    let mut exact_tot: u64 = 0;
    let mut saw_exact = false;
    let mut out_text = String::new();
    let mut resolved_model = requested_model.clone();
    let mut line_buf = String::new();

    let mut body_stream = resp.bytes_stream();
    let mut upstream_stream_err: Option<String> = None;
    let mut client_write_err = false;
    while let Some(chunk_res) = body_stream.next().await {
      let bytes = match chunk_res {
        Ok(b) => b,
        Err(e) => {
          upstream_stream_err = Some(format!("读取上游流式响应中断: {e}"));
          break;
        }
      };
      if !bytes.is_empty() {
        let frame_head = format!("{:x}\r\n", bytes.len());
        if stream.write_all(frame_head.as_bytes()).await.is_err() {
          client_write_err = true;
          break;
        }
        if stream.write_all(&bytes).await.is_err() {
          client_write_err = true;
          break;
        }
        if stream.write_all(b"\r\n").await.is_err() {
          client_write_err = true;
          break;
        }

        if line_buf.len() < MAX_SSE_ESTIMATE_BYTES {
          let s = String::from_utf8_lossy(&bytes);
          let take_bytes = MAX_SSE_ESTIMATE_BYTES - line_buf.len();
          if s.len() <= take_bytes {
            line_buf.push_str(&s);
          } else {
            let mut cut = take_bytes.min(s.len());
            while cut > 0 && !s.is_char_boundary(cut) {
              cut -= 1;
            }
            line_buf.push_str(&s[..cut]);
          }
        }
        while let Some(pos) = line_buf.find('\n') {
          let line = line_buf[..pos].trim().to_string();
          line_buf = line_buf[pos + 1..].to_string();
          if let Some(payload) = line.strip_prefix("data:") {
            let d = payload.trim();
            if !d.is_empty() && d != "[DONE]" {
              if let Ok(val) = serde_json::from_str::<Value>(d) {
                if let Some(m) = val.get("model").and_then(|v| v.as_str()) {
                  if !m.is_empty() {
                    resolved_model = m.to_string();
                  }
                }
                if let Some(u) = val.get("usage") {
                  let p = u
                    .get("prompt_tokens")
                    .or_else(|| u.get("input_tokens"))
                    .and_then(|v| v.as_u64())
                    .unwrap_or(0);
                  let c = u
                    .get("completion_tokens")
                    .or_else(|| u.get("output_tokens"))
                    .and_then(|v| v.as_u64())
                    .unwrap_or(0);
                  let t = u
                    .get("total_tokens")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(p + c);
                  if t > 0 || p > 0 || c > 0 {
                    exact_in = p;
                    exact_out = c;
                    exact_tot = t.max(p + c);
                    saw_exact = true;
                  }
                }
                if let Some(delta) = val
                  .pointer("/choices/0/delta/content")
                  .and_then(|v| v.as_str())
                {
                  if out_text.len() < MAX_SSE_ESTIMATE_BYTES {
                    out_text.push_str(delta);
                  }
                }
              }
            }
          }
        }
      }
    }
    // Only emit clean chunked EOF (0\r\n\r\n) if upstream completed cleanly; otherwise close socket to signal truncation
    if let Some(ref err_msg) = upstream_stream_err {
      if let Ok(mut g) = state.lock() {
        g.last_error = Some(err_msg.clone());
      }
      return;
    }
    if !client_write_err {
      let _ = stream.write_all(b"0\r\n\r\n").await;
    }

    if (200..=299).contains(&status_code) && is_chat_or_comp {
      let rec_usage = if saw_exact {
        ExternalApiUsage {
          input_tokens: exact_in,
          output_tokens: exact_out,
          total_tokens: exact_tot,
          exact: true,
        }
      } else {
        let ei = estimate_tokens(&est_input_text);
        let eo = estimate_tokens(&out_text);
        ExternalApiUsage {
          input_tokens: ei,
          output_tokens: eo,
          total_tokens: ei + eo,
          exact: false,
        }
      };
      if let Ok(mut g) = state.lock() {
        g.requests_handled += 1;
        g.last_error = None;
      }
      usage.record_byok(
        "muse_code",
        &provider.id,
        &provider.name,
        &resolved_model,
        rec_usage,
      );
      if let Some(cb) = &on_update {
        cb();
      }
    }
  } else {
    let mut bytes: Vec<u8> = Vec::new();
    let mut body_stream = resp.bytes_stream();
    while let Some(chunk_res) = body_stream.next().await {
      let chunk = match chunk_res {
        Ok(c) => c,
        Err(e) => {
          if let Ok(mut g) = state.lock() {
            g.last_error = Some(format!("读取上游响应失败: {e}"));
          }
          send_json_error(&mut stream, 502, &format!("读取上游响应中断: {e}")).await;
          return;
        }
      };
      if bytes.len().saturating_add(chunk.len()) > MAX_PROXY_RESPONSE_BYTES {
        send_json_error(&mut stream, 502, "上游响应体超过 16MB 安全上限").await;
        return;
      }
      bytes.extend_from_slice(&chunk);
    }
    let head = format!(
      "HTTP/1.1 {} OK\r\nContent-Type: {}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
      status_code,
      ct,
      bytes.len()
    );
    let _ = stream.write_all(head.as_bytes()).await;
    let _ = stream.write_all(&bytes).await;

    if (200..=299).contains(&status_code) && is_chat_or_comp {
      if let Ok(val) = serde_json::from_slice::<Value>(&bytes) {
        let resolved_model = val
          .get("model")
          .and_then(|v| v.as_str())
          .filter(|m| !m.is_empty())
          .map(|m| m.to_string())
          .unwrap_or(requested_model);
        let rec_usage = if let Some(u) = val.get("usage") {
          let p = u
            .get("prompt_tokens")
            .or_else(|| u.get("input_tokens"))
            .and_then(|v| v.as_u64())
            .unwrap_or(0);
          let c = u
            .get("completion_tokens")
            .or_else(|| u.get("output_tokens"))
            .and_then(|v| v.as_u64())
            .unwrap_or(0);
          let t = u
            .get("total_tokens")
            .and_then(|v| v.as_u64())
            .unwrap_or(p + c);
          if t > 0 || p > 0 || c > 0 {
            ExternalApiUsage {
              input_tokens: p,
              output_tokens: c,
              total_tokens: t.max(p + c),
              exact: true,
            }
          } else {
            let out_s = val
              .pointer("/choices/0/message/content")
              .and_then(|v| v.as_str())
              .unwrap_or("");
            let ei = estimate_tokens(&est_input_text);
            let eo = estimate_tokens(out_s);
            ExternalApiUsage {
              input_tokens: ei,
              output_tokens: eo,
              total_tokens: ei + eo,
              exact: false,
            }
          }
        } else {
          let out_s = val
            .pointer("/choices/0/message/content")
            .and_then(|v| v.as_str())
            .unwrap_or("");
          let ei = estimate_tokens(&est_input_text);
          let eo = estimate_tokens(out_s);
          ExternalApiUsage {
            input_tokens: ei,
            output_tokens: eo,
            total_tokens: ei + eo,
            exact: false,
          }
        };
        if let Ok(mut g) = state.lock() {
          g.requests_handled += 1;
          g.last_error = None;
        }
        usage.record_byok(
          "muse_code",
          &provider.id,
          &provider.name,
          &resolved_model,
          rec_usage,
        );
        if let Some(cb) = &on_update {
          cb();
        }
      }
    }
  }
}
