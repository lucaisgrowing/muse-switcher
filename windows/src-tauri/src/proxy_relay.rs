//! Local no-auth SOCKS5 relay for authenticated upstream proxies.
//!
//! WebView2/Chromium cannot use SOCKS5 proxies that require
//! username/password authentication (ERR_SOCKS_CONNECTION_FAILED), and
//! HTTP proxies with embedded credentials are unreliable there too.
//! When an account proxy URL carries credentials, we start a tiny
//! loopback-only SOCKS5 server per account and point the webview at
//! `socks5://127.0.0.1:<port>`; the relay performs authentication
//! against the real upstream (SOCKS5 or HTTP CONNECT) itself.
//! This mirrors how anti-detect browsers handle authenticated proxies.

use std::io;
use std::sync::{Arc, RwLock};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::task::JoinHandle;
use url::Url;

#[derive(Clone, Debug)]
pub struct UpstreamProxy {
  pub scheme: String, // "socks5" | "http"
  pub host: String,
  pub port: u16,
  pub username: String,
  pub password: String,
  /// Optional front proxy (e.g. a local v2rayN SOCKS5 inbound at
  /// 127.0.0.1:10808) dialed first, so the path is
  /// client -> front -> upstream -> target and the exit IP stays
  /// the upstream's. Set via `?front=host:port` on the proxy URL.
  pub front: Option<(String, u16)>,
}

fn pct_decode(s: &str) -> String {
  let bytes = s.as_bytes();
  let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
  let mut i = 0;
  while i < bytes.len() {
    if bytes[i] == b'%' && i + 2 < bytes.len() {
      let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or("");
      if let Ok(v) = u8::from_str_radix(hex, 16) {
        out.push(v);
        i += 3;
        continue;
      }
    }
    out.push(bytes[i]);
    i += 1;
  }
  String::from_utf8_lossy(&out).into_owned()
}

/// Returns Some(upstream) only when the proxy URL carries credentials and
/// uses a scheme the relay can speak. Credential-free proxies keep using
/// the direct webview proxy path.
pub fn parse_authenticated_upstream(raw: &str) -> Option<UpstreamProxy> {
  let parsed = Url::parse(raw.trim()).ok()?;
  let scheme = match parsed.scheme().to_lowercase().as_str() {
    "socks5" | "socks5h" => "socks5",
    "http" => "http",
    _ => return None,
  };
  let username = pct_decode(parsed.username());
  let password = pct_decode(parsed.password().unwrap_or(""));
  if username.is_empty() && password.is_empty() {
    return None;
  }
  let host = parsed.host_str()?.to_string();
  if host.is_empty() {
    return None;
  }
  let port = parsed.port().unwrap_or(if scheme == "http" { 8080 } else { 1080 });
  let front = parsed.query_pairs().find_map(|(k, v)| {
    if k != "front" {
      return None;
    }
    let (h, p) = v.rsplit_once(':')?;
    let p: u16 = p.parse().ok()?;
    let h = h.trim().trim_start_matches('[').trim_end_matches(']');
    if h.is_empty() || p == 0 {
      return None;
    }
    Some((h.to_string(), p))
  });
  Some(UpstreamProxy {
    scheme: scheme.to_string(),
    host,
    port,
    username,
    password,
    front,
  })
}

pub struct ProxyRelay {
  pub port: u16,
  pub key: String,
  upstream: Arc<RwLock<UpstreamProxy>>,
  task: JoinHandle<()>,
}

impl ProxyRelay {
  pub async fn start(upstream: UpstreamProxy, key: String) -> io::Result<Self> {
    let listener = TcpListener::bind(("127.0.0.1", 0)).await?;
    let port = listener.local_addr()?.port();
    let shared = Arc::new(RwLock::new(upstream));
    let shared_task = Arc::clone(&shared);
    let task = tokio::spawn(async move {
      loop {
        match listener.accept().await {
          Ok((stream, _)) => {
            // Read the current upstream per connection so a proxy
            // change takes effect on the same port (see swap_upstream).
            let up = shared_task.read().unwrap().clone();
            tokio::spawn(async move {
              let _ = handle_conn(stream, up).await;
            });
          }
          Err(_) => break,
        }
      }
    });
    Ok(Self {
      port,
      key,
      upstream: shared,
      task,
    })
  }

  /// Point this relay at a new upstream without changing the loopback
  /// port, so the WebView2 proxy URL stays identical and its
  /// environment does not need to be rebuilt for the change to apply.
  pub fn swap_upstream(&mut self, upstream: UpstreamProxy, key: String) {
    *self.upstream.write().unwrap() = upstream;
    self.key = key;
  }

  pub fn stop(self) {
    self.task.abort();
  }
}

enum Target {
  V4([u8; 4], u16),
  V6([u8; 16], u16),
  Domain(String, u16),
}

impl Target {
  fn host_port(&self) -> (String, u16) {
    match self {
      Target::V4(ip, p) => (format!("{}.{}.{}.{}", ip[0], ip[1], ip[2], ip[3]), *p),
      Target::V6(ip, p) => (std::net::Ipv6Addr::from(*ip).to_string(), *p),
      Target::Domain(d, p) => (d.clone(), *p),
    }
  }
  fn socks_addr(&self) -> Vec<u8> {
    let mut v = Vec::new();
    match self {
      Target::V4(ip, p) => {
        v.push(0x01);
        v.extend_from_slice(ip);
        v.extend_from_slice(&p.to_be_bytes());
      }
      Target::V6(ip, p) => {
        v.push(0x04);
        v.extend_from_slice(ip);
        v.extend_from_slice(&p.to_be_bytes());
      }
      Target::Domain(d, p) => {
        v.push(0x03);
        v.push(d.len().min(255) as u8);
        v.extend_from_slice(&d.as_bytes()[..d.len().min(255)]);
        v.extend_from_slice(&p.to_be_bytes());
      }
    }
    v
  }
}

async fn read_exact_timeout(stream: &mut TcpStream, buf: &mut [u8]) -> io::Result<()> {
  tokio::time::timeout(Duration::from_secs(30), stream.read_exact(buf))
    .await
    .map_err(|_| io::Error::new(io::ErrorKind::TimedOut, "relay read timeout"))??;
  Ok(())
}

async fn handle_conn(mut client: TcpStream, upstream: UpstreamProxy) -> io::Result<()> {
  // SOCKS5 greeting: VER, NMETHODS, METHODS...
  let mut head = [0u8; 2];
  read_exact_timeout(&mut client, &mut head).await?;
  if head[0] != 0x05 {
    return Err(io::Error::new(io::ErrorKind::InvalidData, "not socks5"));
  }
  let mut methods = vec![0u8; head[1] as usize];
  read_exact_timeout(&mut client, &mut methods).await?;
  client.write_all(&[0x05, 0x00]).await?; // no auth

  // Request: VER, CMD, RSV, ATYP, ADDR, PORT
  let mut req = [0u8; 4];
  read_exact_timeout(&mut client, &mut req).await?;
  if req[0] != 0x05 || req[1] != 0x01 {
    // only CONNECT supported
    let _ = client.write_all(&[0x05, 0x07, 0x00, 0x01, 0, 0, 0, 0, 0, 0]).await;
    return Ok(());
  }
  let target = match req[3] {
    0x01 => {
      let mut b = [0u8; 6];
      read_exact_timeout(&mut client, &mut b).await?;
      Target::V4([b[0], b[1], b[2], b[3]], u16::from_be_bytes([b[4], b[5]]))
    }
    0x04 => {
      let mut b = [0u8; 18];
      read_exact_timeout(&mut client, &mut b).await?;
      let mut ip = [0u8; 16];
      ip.copy_from_slice(&b[..16]);
      Target::V6(ip, u16::from_be_bytes([b[16], b[17]]))
    }
    0x03 => {
      let mut len = [0u8; 1];
      read_exact_timeout(&mut client, &mut len).await?;
      let mut b = vec![0u8; len[0] as usize + 2];
      read_exact_timeout(&mut client, &mut b).await?;
      let port = u16::from_be_bytes([b[b.len() - 2], b[b.len() - 1]]);
      let domain = String::from_utf8_lossy(&b[..b.len() - 2]).into_owned();
      Target::Domain(domain, port)
    }
    _ => {
      let _ = client.write_all(&[0x05, 0x08, 0x00, 0x01, 0, 0, 0, 0, 0, 0]).await;
      return Ok(());
    }
  };

  let mut remote = match dial_upstream(&upstream, &target).await {
    Ok(s) => s,
    Err(_) => {
      let _ = client.write_all(&[0x05, 0x05, 0x00, 0x01, 0, 0, 0, 0, 0, 0]).await;
      return Ok(());
    }
  };
  client
    .write_all(&[0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0])
    .await?;
  let _ = tokio::io::copy_bidirectional(&mut client, &mut remote).await;
  Ok(())
}

async fn dial_upstream(up: &UpstreamProxy, target: &Target) -> io::Result<TcpStream> {
  let mut stream = match &up.front {
    // Front chain: connect to the front SOCKS5 (no auth, e.g. local
    // v2rayN inbound) and CONNECT through it to the upstream proxy,
    // then speak the upstream protocol over that stream as usual.
    Some((front_host, front_port)) => {
      let mut s = tokio::time::timeout(
        Duration::from_secs(15),
        TcpStream::connect((front_host.as_str(), *front_port)),
      )
      .await
      .map_err(|_| io::Error::new(io::ErrorKind::TimedOut, "front connect timeout"))??;
      s.set_nodelay(true).ok();
      s.write_all(&[0x05, 0x01, 0x00]).await?;
      let mut sel = [0u8; 2];
      read_exact_timeout(&mut s, &mut sel).await?;
      if sel[0] != 0x05 || sel[1] != 0x00 {
        return Err(io::Error::new(io::ErrorKind::PermissionDenied, "front socks: no-auth rejected"));
      }
      let upstream_target = Target::Domain(up.host.clone(), up.port);
      let mut req = vec![0x05, 0x01, 0x00];
      req.extend_from_slice(&upstream_target.socks_addr());
      s.write_all(&req).await?;
      let mut head = [0u8; 4];
      read_exact_timeout(&mut s, &mut head).await?;
      if head[0] != 0x05 || head[1] != 0x00 {
        return Err(io::Error::new(io::ErrorKind::ConnectionRefused, "front socks: connect to upstream rejected"));
      }
      match head[3] {
        0x01 => {
          let mut b = [0u8; 6];
          read_exact_timeout(&mut s, &mut b).await?;
        }
        0x04 => {
          let mut b = [0u8; 18];
          read_exact_timeout(&mut s, &mut b).await?;
        }
        0x03 => {
          let mut len = [0u8; 1];
          read_exact_timeout(&mut s, &mut len).await?;
          let mut b = vec![0u8; len[0] as usize + 2];
          read_exact_timeout(&mut s, &mut b).await?;
        }
        _ => return Err(io::Error::new(io::ErrorKind::InvalidData, "front socks: bad bound addr")),
      }
      s
    }
    None => {
      let s = tokio::time::timeout(
        Duration::from_secs(30),
        TcpStream::connect((up.host.as_str(), up.port)),
      )
      .await
      .map_err(|_| io::Error::new(io::ErrorKind::TimedOut, "upstream connect timeout"))??;
      s.set_nodelay(true).ok();
      s
    }
  };

  if up.scheme == "http" {
    let (host, port) = target.host_port();
    let auth = base64_encode(format!("{}:{}", up.username, up.password).as_bytes());
    let req = format!(
      "CONNECT {host}:{port} HTTP/1.1\r\nHost: {host}:{port}\r\nProxy-Authorization: Basic {auth}\r\nProxy-Connection: keep-alive\r\n\r\n"
    );
    stream.write_all(req.as_bytes()).await?;
    // Read response headers byte-wise until CRLFCRLF (bounded).
    let mut buf: Vec<u8> = Vec::with_capacity(512);
    let mut byte = [0u8; 1];
    loop {
      read_exact_timeout(&mut stream, &mut byte).await?;
      buf.push(byte[0]);
      if buf.ends_with(b"\r\n\r\n") || buf.len() > 8192 {
        break;
      }
    }
    let text = String::from_utf8_lossy(&buf);
    let status_ok = text
      .lines()
      .next()
      .map(|l| l.contains(" 200"))
      .unwrap_or(false);
    if !status_ok {
      return Err(io::Error::new(io::ErrorKind::PermissionDenied, "http proxy CONNECT rejected"));
    }
    return Ok(stream);
  }

  // SOCKS5 upstream with username/password auth.
  stream.write_all(&[0x05, 0x02, 0x00, 0x02]).await?;
  let mut sel = [0u8; 2];
  read_exact_timeout(&mut stream, &mut sel).await?;
  if sel[0] != 0x05 || sel[1] == 0xFF {
    return Err(io::Error::new(io::ErrorKind::PermissionDenied, "socks upstream: no acceptable method"));
  }
  if sel[1] == 0x02 {
    let user = up.username.as_bytes();
    let pass = up.password.as_bytes();
    let mut auth = Vec::with_capacity(user.len() + pass.len() + 3);
    auth.push(0x01);
    auth.push(user.len().min(255) as u8);
    auth.extend_from_slice(&user[..user.len().min(255)]);
    auth.push(pass.len().min(255) as u8);
    auth.extend_from_slice(&pass[..pass.len().min(255)]);
    stream.write_all(&auth).await?;
    let mut res = [0u8; 2];
    read_exact_timeout(&mut stream, &mut res).await?;
    if res[1] != 0x00 {
      return Err(io::Error::new(io::ErrorKind::PermissionDenied, "socks upstream: auth failed"));
    }
  }
  let mut req = vec![0x05, 0x01, 0x00];
  req.extend_from_slice(&target.socks_addr());
  stream.write_all(&req).await?;
  let mut head = [0u8; 4];
  read_exact_timeout(&mut stream, &mut head).await?;
  if head[1] != 0x00 {
    return Err(io::Error::new(io::ErrorKind::ConnectionRefused, "socks upstream: connect rejected"));
  }
  // Consume bound address.
  match head[3] {
    0x01 => {
      let mut b = [0u8; 6];
      read_exact_timeout(&mut stream, &mut b).await?;
    }
    0x04 => {
      let mut b = [0u8; 18];
      read_exact_timeout(&mut stream, &mut b).await?;
    }
    0x03 => {
      let mut len = [0u8; 1];
      read_exact_timeout(&mut stream, &mut len).await?;
      let mut b = vec![0u8; len[0] as usize + 2];
      read_exact_timeout(&mut stream, &mut b).await?;
    }
    _ => return Err(io::Error::new(io::ErrorKind::InvalidData, "socks upstream: bad atyp")),
  }
  Ok(stream)
}

fn base64_encode(input: &[u8]) -> String {
  use base64::{engine::general_purpose::STANDARD, Engine};
  STANDARD.encode(input)
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn parses_authenticated_socks() {
    let up = parse_authenticated_upstream("socks5://user:p%40ss@proxy.example.com:8001").unwrap();
    assert_eq!(up.scheme, "socks5");
    assert_eq!(up.host, "proxy.example.com");
    assert_eq!(up.port, 8001);
    assert_eq!(up.username, "user");
    assert_eq!(up.password, "p@ss");
  }

  #[test]
  fn parses_front_chain() {
    let up = parse_authenticated_upstream(
      "socks5://user:pass@proxy.example.com:8001?front=127.0.0.1:10808",
    )
    .unwrap();
    assert_eq!(up.front, Some(("127.0.0.1".to_string(), 10808)));
    let ipv6 = parse_authenticated_upstream(
      "socks5://user:pass@proxy.example.com:8001?front=[::1]:10808",
    )
    .unwrap();
    assert_eq!(ipv6.front, Some(("::1".to_string(), 10808)));
    let zero_port = parse_authenticated_upstream(
      "socks5://user:pass@proxy.example.com:8001?front=127.0.0.1:0",
    )
    .unwrap();
    assert_eq!(zero_port.front, None);
    let direct = parse_authenticated_upstream("socks5://user:pass@proxy.example.com:8001").unwrap();
    assert_eq!(direct.front, None);
  }

  #[test]
  fn skips_credential_free() {
    assert!(parse_authenticated_upstream("socks5://127.0.0.1:7890").is_none());
    assert!(parse_authenticated_upstream("http://127.0.0.1:7890").is_none());
  }
}
