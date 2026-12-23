use serde_json::{json, Value};
use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::Mutex;

pub const DEFAULT_MCP_GATEWAY_PORT: u16 = 18422;

pub type ToolCallHandler = Arc<
  dyn Fn(String, Value) -> Pin<Box<dyn Future<Output = Value> + Send>> + Send + Sync,
>;

struct GatewayInner {
  enabled: bool,
  running: bool,
  port: u16,
  token: String,
  requests_handled: u64,
  last_error: Option<String>,
  generation: u64,
  shutdown_tx: Option<tokio::sync::oneshot::Sender<()>>,
  task_handle: Option<tokio::task::JoinHandle<()>>,
}

pub struct McpGatewayServer {
  inner: Arc<Mutex<GatewayInner>>,
  lifecycle_lock: Mutex<()>,
}

impl McpGatewayServer {
  pub fn new() -> Self {
    Self {
      inner: Arc::new(Mutex::new(GatewayInner {
        enabled: false,
        running: false,
        port: DEFAULT_MCP_GATEWAY_PORT,
        token: generate_token(),
        requests_handled: 0,
        last_error: None,
        generation: 0,
        shutdown_tx: None,
        task_handle: None,
      })),
      lifecycle_lock: Mutex::new(()),
    }
  }

  pub async fn status(&self) -> Value {
    let st = self.inner.lock().await;
    json!({
      "enabled": st.enabled,
      "running": st.running,
      "port": st.port,
      "endpointUrl": format!("http://127.0.0.1:{}/mcp", st.port),
      "token": st.token,
      "requestsHandled": st.requests_handled,
      "lastError": st.last_error
    })
  }

  pub async fn rotate_token(&self) -> String {
    let mut st = self.inner.lock().await;
    st.token = generate_token();
    st.token.clone()
  }

  pub async fn configure(
    &self,
    enabled: bool,
    port: u16,
    token: Option<String>,
    handler: ToolCallHandler,
  ) {
    let _guard = self.lifecycle_lock.lock().await;
    let valid_port = if port >= 1024 { port } else { DEFAULT_MCP_GATEWAY_PORT };
    let need_restart = {
      let mut st = self.inner.lock().await;
      if let Some(t) = token.map(|s| s.trim().to_string()).filter(|s| s.len() >= 12) {
        st.token = t;
      }
      let changed = st.enabled != enabled || st.port != valid_port || (enabled && !st.running);
      st.enabled = enabled;
      st.port = valid_port;
      changed
    };

    if !enabled {
      self.stop_unlocked().await;
      return;
    }
    if need_restart {
      self.restart_unlocked(valid_port, handler).await;
    }
  }

  pub async fn stop(&self) {
    let _guard = self.lifecycle_lock.lock().await;
    self.stop_unlocked().await;
  }

  async fn stop_unlocked(&self) {
    let (tx, handle) = {
      let mut st = self.inner.lock().await;
      st.generation = st.generation.wrapping_add(1);
      st.running = false;
      st.last_error = None;
      (st.shutdown_tx.take(), st.task_handle.take())
    };
    if let Some(tx) = tx {
      let _ = tx.send(());
    }
    if let Some(h) = handle {
      let _ = tokio::time::timeout(std::time::Duration::from_secs(2), h).await;
    }
  }

  async fn restart_unlocked(&self, port: u16, handler: ToolCallHandler) {
    self.stop_unlocked().await;
    let addr = format!("127.0.0.1:{port}");
    match TcpListener::bind(&addr).await {
      Ok(listener) => {
        let (tx, mut rx) = tokio::sync::oneshot::channel::<()>();
        let my_gen = {
          let mut st = self.inner.lock().await;
          st.generation = st.generation.wrapping_add(1);
          st.running = true;
          st.last_error = None;
          st.shutdown_tx = Some(tx);
          st.generation
        };
        let inner = Arc::clone(&self.inner);
        let handle = tokio::spawn(async move {
          loop {
            tokio::select! {
              _ = &mut rx => break,
              accepted = listener.accept() => {
                if let Ok((stream, _)) = accepted {
                  let inner_c = Arc::clone(&inner);
                  let handler_c = Arc::clone(&handler);
                  tokio::spawn(async move {
                    handle_conn(stream, inner_c, handler_c).await;
                  });
                }
              }
            }
          }
          let mut st = inner.lock().await;
          if st.generation == my_gen {
            st.running = false;
          }
        });
        let mut st = self.inner.lock().await;
        if st.generation == my_gen {
          st.task_handle = Some(handle);
        }
      }
      Err(e) => {
        let mut st = self.inner.lock().await;
        st.running = false;
        st.last_error = Some(format!("绑定 {addr} 失败: {e}"));
      }
    }
  }
}

fn generate_token() -> String {
  use rand::RngCore;
  let mut buf = [0u8; 16];
  rand::thread_rng().fill_bytes(&mut buf);
  buf.iter().map(|b| format!("{b:02x}")).collect()
}

fn constant_time_eq(a: &str, b: &str) -> bool {
  let ab = a.as_bytes();
  let bb = b.as_bytes();
  if ab.len() != bb.len() || ab.is_empty() {
    return false;
  }
  let mut diff = 0u8;
  for (x, y) in ab.iter().zip(bb.iter()) {
    diff |= x ^ y;
  }
  diff == 0
}

fn tool_definitions() -> Value {
  json!([
    {
      "name": "muse_list_accounts",
      "description": "List signed-in Meta Muse accounts in Muse Switcher with remaining quota and current status.",
      "inputSchema": { "type": "object", "properties": {} }
    },
    {
      "name": "muse_send_prompt",
      "description": "Send a prompt to a Muse account container (auto-picks highest remaining quota account if accountId is omitted).",
      "inputSchema": {
        "type": "object",
        "properties": {
          "prompt": { "type": "string", "description": "Prompt text to send to Muse." },
          "accountId": { "type": "string", "description": "Optional target account ID." },
          "autoSubmit": { "type": "boolean", "description": "Whether to submit immediately (default true)." }
        },
        "required": ["prompt"]
      }
    },
    {
      "name": "muse_read_latest_output",
      "description": "Read the latest Muse assistant reply text and generated media URLs from a warm account container.",
      "inputSchema": {
        "type": "object",
        "properties": {
          "accountId": { "type": "string", "description": "Target account ID (defaults to active account)." }
        }
      }
    },
    {
      "name": "muse_switch_account",
      "description": "Switch the active foreground account in Muse Switcher.",
      "inputSchema": {
        "type": "object",
        "properties": {
          "accountId": { "type": "string", "description": "Target account ID to activate." }
        },
        "required": ["accountId"]
      }
    },
    {
      "name": "muse_upload_file",
      "description": "Upload a local file (inside a configured Local Bridge whitelisted directory, max 20 MB) into a Muse account's chat composer, optionally with a prompt.",
      "inputSchema": {
        "type": "object",
        "properties": {
          "filePath": { "type": "string", "description": "Absolute local path to the file inside a whitelisted Local Bridge directory." },
          "accountId": { "type": "string", "description": "Optional target account ID (defaults to active or highest remaining quota account)." },
          "prompt": { "type": "string", "description": "Optional prompt text to send along with the file." },
          "autoSubmit": { "type": "boolean", "description": "Whether to submit automatically after attaching (default true when prompt is provided, else false)." }
        },
        "required": ["filePath"]
      }
    },
    {
      "name": "muse_download_media",
      "description": "Download full-resolution original images (.webp/.png) and videos (.mp4) from the latest Muse reply via Muse's native Save menu (with direct-URL fallback), and return the saved local file paths.",
      "inputSchema": {
        "type": "object",
        "properties": {
          "accountId": { "type": "string", "description": "Target account ID (defaults to active account)." },
          "triggerDownload": { "type": "boolean", "description": "Whether to trigger download into the configured download directory (default true)." },
          "preferOriginal": { "type": "boolean", "description": "Prefer triggering Muse's native 'More options -> Save' menu for full-res original images/videos (default true)." },
          "waitSeconds": { "type": "integer", "description": "Max seconds to wait for downloads to finish and return savedFiles paths (1-30, default 12)." },
          "maxItems": { "type": "integer", "description": "Maximum media items to download (1-8, default 4)." }
        }
      }
    },
    {
      "name": "muse_warmup_account",
      "description": "Pre-warm one or all signed-in Muse account containers in the background so subsequent calls or external connectors (e.g. MuseLink) respond without cold-start delay.",
      "inputSchema": {
        "type": "object",
        "properties": {
          "accountId": { "type": "string", "description": "Optional specific account ID to warm up." },
          "all": { "type": "boolean", "description": "If true (or accountId omitted), warm up all signed-in accounts." }
        }
      }
    }
  ])
}

async fn write_http_json(stream: &mut tokio::net::TcpStream, status: &str, body: &Value) {
  let bytes = serde_json::to_vec(body).unwrap_or_else(|_| b"{}".to_vec());
  let head = format!(
    "HTTP/1.1 {status}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
    bytes.len()
  );
  let _ = stream.write_all(head.as_bytes()).await;
  let _ = stream.write_all(&bytes).await;
}

async fn handle_conn(
  mut stream: tokio::net::TcpStream,
  inner: Arc<Mutex<GatewayInner>>,
  handler: ToolCallHandler,
) {
  let mut buf = Vec::with_capacity(4096);
  let mut tmp = [0u8; 4096];
  let header_end = loop {
    match tokio::time::timeout(std::time::Duration::from_secs(10), stream.read(&mut tmp)).await {
      Ok(Ok(0)) | Err(_) => return,
      Ok(Ok(n)) => {
        buf.extend_from_slice(&tmp[..n]);
        if buf.len() > 2 * 1024 * 1024 {
          write_http_json(&mut stream, "413 Payload Too Large", &json!({ "error": "payload too large" })).await;
          return;
        }
        if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
          break pos;
        }
      }
      Ok(Err(_)) => return,
    }
  };

  let head_str = String::from_utf8_lossy(&buf[..header_end]).to_string();
  let mut lines = head_str.split("\r\n");
  let req_line = lines.next().unwrap_or("");
  let mut parts = req_line.split_whitespace();
  let method = parts.next().unwrap_or("").to_ascii_uppercase();
  let raw_path = parts.next().unwrap_or("/");
  let path = raw_path.split('?').next().unwrap_or("/");

  const MAX_BODY: usize = 2 * 1024 * 1024;
  let mut content_len: usize = 0;
  let mut is_chunked = false;
  let mut auth_header = String::new();
  for line in lines {
    if let Some((k, v)) = line.split_once(':') {
      let kl = k.trim().to_ascii_lowercase();
      if kl == "content-length" {
        content_len = v.trim().parse().unwrap_or(0);
      } else if kl == "transfer-encoding" && v.to_ascii_lowercase().contains("chunked") {
        is_chunked = true;
      } else if kl == "authorization" {
        auth_header = v.trim().to_string();
      }
    }
  }
  if content_len > MAX_BODY {
    write_http_json(&mut stream, "413 Payload Too Large", &json!({ "error": "payload too large" })).await;
    return;
  }

  let body_start = header_end + 4;
  let decoded_body: Vec<u8> = if is_chunked {
    loop {
      if let Some(d) = decode_chunked_body(&buf[body_start..]) {
        break d;
      }
      if buf.len() > MAX_BODY {
        write_http_json(&mut stream, "413 Payload Too Large", &json!({ "error": "payload too large" })).await;
        return;
      }
      match tokio::time::timeout(std::time::Duration::from_secs(10), stream.read(&mut tmp)).await {
        Ok(Ok(0)) | Ok(Err(_)) | Err(_) => {
          write_http_json(&mut stream, "400 Bad Request", &json!({ "error": "incomplete chunked body" })).await;
          return;
        }
        Ok(Ok(n)) => buf.extend_from_slice(&tmp[..n]),
      }
    }
  } else {
    let target_len = body_start.saturating_add(content_len);
    let mut incomplete = false;
    while buf.len() < target_len {
      if buf.len() > MAX_BODY {
        write_http_json(&mut stream, "413 Payload Too Large", &json!({ "error": "payload too large" })).await;
        return;
      }
      match tokio::time::timeout(std::time::Duration::from_secs(10), stream.read(&mut tmp)).await {
        Ok(Ok(0)) | Ok(Err(_)) | Err(_) => {
          incomplete = true;
          break;
        }
        Ok(Ok(n)) => buf.extend_from_slice(&tmp[..n]),
      }
    }
    if incomplete || buf.len() < target_len {
      write_http_json(&mut stream, "400 Bad Request", &json!({ "error": "incomplete request body" })).await;
      return;
    }
    buf[body_start..target_len].to_vec()
  };

  if path == "/health" && method == "GET" {
    write_http_json(&mut stream, "200 OK", &json!({ "ok": true })).await;
    return;
  }

  let expected_auth = {
    let st = inner.lock().await;
    format!("Bearer {}", st.token)
  };
  if !constant_time_eq(&auth_header, &expected_auth) {
    write_http_json(&mut stream, "401 Unauthorized", &json!({ "error": "unauthorized" })).await;
    return;
  }

  if path != "/mcp" || method != "POST" {
    write_http_json(&mut stream, "404 Not Found", &json!({ "error": "not found" })).await;
    return;
  }

  let Ok(rpc) = serde_json::from_slice::<Value>(&decoded_body) else {
    write_http_json(
      &mut stream,
      "400 Bad Request",
      &json!({ "jsonrpc": "2.0", "id": null, "error": { "code": -32700, "message": "Parse error" } }),
    )
    .await;
    return;
  };

  {
    let mut st = inner.lock().await;
    st.requests_handled += 1;
  }

  let rpc_id = rpc.get("id").cloned().unwrap_or(Value::Null);
  let rpc_method = rpc.get("method").and_then(|v| v.as_str()).unwrap_or("");
  let params = rpc.get("params").cloned().unwrap_or_else(|| json!({}));

  match rpc_method {
    "initialize" => {
      write_http_json(
        &mut stream,
        "200 OK",
        &json!({
          "jsonrpc": "2.0",
          "id": rpc_id,
          "result": {
            "protocolVersion": "2024-11-05",
            "capabilities": { "tools": {} },
            "serverInfo": { "name": "muse-switcher-mcp-gateway", "version": "1.0.0" }
          }
        }),
      )
      .await;
    }
    "notifications/initialized" => {
      let _ = stream
        .write_all(b"HTTP/1.1 202 Accepted\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
        .await;
    }
    "ping" => {
      write_http_json(&mut stream, "200 OK", &json!({ "jsonrpc": "2.0", "id": rpc_id, "result": {} })).await;
    }
    "tools/list" => {
      write_http_json(
        &mut stream,
        "200 OK",
        &json!({ "jsonrpc": "2.0", "id": rpc_id, "result": { "tools": tool_definitions() } }),
      )
      .await;
    }
    "tools/call" => {
      let name = params.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
      let args = params.get("arguments").cloned().unwrap_or_else(|| json!({}));
      let out = handler(name, args).await;
      let text = serde_json::to_string_pretty(&out).unwrap_or_else(|_| "{}".into());
      let is_err = out.get("ok").and_then(|v| v.as_bool()) == Some(false);
      write_http_json(
        &mut stream,
        "200 OK",
        &json!({
          "jsonrpc": "2.0",
          "id": rpc_id,
          "result": {
            "content": [{ "type": "text", "text": text }],
            "isError": is_err
          }
        }),
      )
      .await;
    }
    _ => {
      write_http_json(
        &mut stream,
        "200 OK",
        &json!({
          "jsonrpc": "2.0",
          "id": rpc_id,
          "error": { "code": -32601, "message": format!("Method not found: {rpc_method}") }
        }),
      )
      .await;
    }
  }
}

fn decode_chunked_body(data: &[u8]) -> Option<Vec<u8>> {
  let mut out = Vec::new();
  let mut idx = 0usize;
  while idx < data.len() {
    let rel = data[idx..].windows(2).position(|w| w == b"\r\n")?;
    let size_str = std::str::from_utf8(&data[idx..idx + rel]).ok()?;
    let hex_part = size_str.split(';').next()?.trim();
    let chunk_size = usize::from_str_radix(hex_part, 16).ok()?;
    idx += rel + 2;
    if chunk_size == 0 {
      return Some(out);
    }
    let chunk_end = idx.checked_add(chunk_size)?;
    let next_idx = chunk_end.checked_add(2)?;
    if next_idx > data.len() {
      return None;
    }
    out.extend_from_slice(&data[idx..chunk_end]);
    if out.len() > 2 * 1024 * 1024 {
      return None;
    }
    idx = next_idx;
  }
  None
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn constant_time_eq_and_tool_defs_work() {
    assert!(constant_time_eq("Bearer abc123", "Bearer abc123"));
    assert!(!constant_time_eq("Bearer abc123", "Bearer abc124"));
    assert!(!constant_time_eq("", ""));
    let defs = tool_definitions();
    assert_eq!(defs.as_array().unwrap().len(), 7);
    let chunked = b"7\r\n{\"a\":1}\r\n0\r\n\r\n";
    assert_eq!(decode_chunked_body(chunked).unwrap(), br#"{"a":1}"#);
  }

  #[tokio::test]
  async fn incomplete_content_length_returns_400_without_calling_handler() {
    use std::sync::atomic::{AtomicUsize, Ordering};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let calls = Arc::new(AtomicUsize::new(0));
    let calls_c = Arc::clone(&calls);
    let inner = Arc::new(Mutex::new(GatewayInner {
      enabled: true,
      running: true,
      port: addr.port(),
      token: "test_secret_token_123456".into(),
      requests_handled: 0,
      last_error: None,
      generation: 1,
      shutdown_tx: None,
      task_handle: None,
    }));
    let handler: ToolCallHandler = Arc::new(move |_name, _args| {
      let c = Arc::clone(&calls_c);
      Box::pin(async move {
        c.fetch_add(1, Ordering::SeqCst);
        json!({ "ok": true })
      })
    });

    let srv = tokio::spawn(async move {
      let (stream, _) = listener.accept().await.unwrap();
      handle_conn(stream, inner, handler).await;
    });

    let mut client = tokio::net::TcpStream::connect(addr).await.unwrap();
    // Valid JSON body of 66 bytes, but Content-Length declares 200 bytes then closes write half
    let partial_json = r#"{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"x"}}"#;
    let req = format!(
      "POST /mcp HTTP/1.1\r\nHost: 127.0.0.1\r\nAuthorization: Bearer test_secret_token_123456\r\nContent-Length: 200\r\n\r\n{partial_json}"
    );
    client.write_all(req.as_bytes()).await.unwrap();
    client.shutdown().await.unwrap();

    let mut resp = String::new();
    let _ = client.read_to_string(&mut resp).await;
    srv.await.unwrap();

    assert!(resp.starts_with("HTTP/1.1 400 Bad Request"), "unexpected response: {resp}");
    assert_eq!(calls.load(Ordering::SeqCst), 0);
  }
}
