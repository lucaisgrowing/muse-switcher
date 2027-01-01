//! Local no-auth SOCKS5 relay for authenticated upstream proxies.
//!
//! WebView2/Chromium cannot use SOCKS5 proxies that require
//! username/password authentication (ERR_SOCKS_CONNECTION_FAILED), and
//! HTTP/HTTPS proxies with embedded credentials are unreliable or trigger
//! interactive auth prompts there too.
//! When an account proxy URL carries credentials, we start a tiny
//! loopback-only SOCKS5 server per account and point the webview at
//! `socks5://127.0.0.1:<port>`; the relay performs authentication
//! against the real upstream (SOCKS5, HTTP CONNECT, or HTTPS CONNECT over TLS) itself.
//! This mirrors how anti-detect browsers handle authenticated proxies.

use std::io;
use std::pin::Pin;
use std::sync::{Arc, OnceLock, RwLock};
use std::task::{Context, Poll};
use std::time::Duration;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, ReadBuf};
use tokio::net::{TcpListener, TcpStream};
use tokio::task::JoinHandle;
use url::Url;

#[derive(Clone)]
pub struct UpstreamProxy {
  pub scheme: String, // "socks5" | "http" | "https"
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

impl std::fmt::Debug for UpstreamProxy {
  fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
    f.debug_struct("UpstreamProxy")
      .field("scheme", &self.scheme)
      .field("host", &self.host)
      .field("port", &self.port)
      .field("username", &self.username)
      .field("password", &"<redacted>")
      .field("front", &self.front)
      .finish()
  }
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
    "https" => "https",
    _ => return None,
  };
  let username = pct_decode(parsed.username());
  let password = pct_decode(parsed.password().unwrap_or(""));
  if username.is_empty() && password.is_empty() {
    return None;
  }
  let host = parsed
    .host_str()?
    .trim_start_matches('[')
    .trim_end_matches(']')
    .to_string();
  if host.is_empty() || host.bytes().any(|b| b <= 0x20 || b == 0x7f) {
    return None;
  }
  let port = parsed.port().unwrap_or(match scheme {
    "http" => 8080,
    "https" => 443,
    _ => 1080,
  });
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

impl Drop for ProxyRelay {
  fn drop(&mut self) {
    self.task.abort();
  }
}

enum Target {
  V4([u8; 4], u16),
  V6([u8; 16], u16),
  Domain(String, u16),
}

impl Target {
  fn from_host_port(host: &str, port: u16) -> Self {
    if let Ok(ip) = host.parse::<std::net::IpAddr>() {
      match ip {
        std::net::IpAddr::V4(v4) => Target::V4(v4.octets(), port),
        std::net::IpAddr::V6(v6) => Target::V6(v6.octets(), port),
      }
    } else {
      Target::Domain(host.to_string(), port)
    }
  }
  fn http_authority(&self) -> String {
    match self {
      Target::V4(ip, p) => format!("{}.{}.{}.{}:{}", ip[0], ip[1], ip[2], ip[3], p),
      Target::V6(ip, p) => format!("[{}]:{}", std::net::Ipv6Addr::from(*ip), p),
      Target::Domain(d, p) => format!("{}:{}", d, p),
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

/// 统一封装明文 TCP 与 TLS 上游连接，便于复用双向转发逻辑
enum UpstreamStream {
  Plain(TcpStream),
  Tls(Box<tokio_rustls::client::TlsStream<TcpStream>>),
}

impl AsyncRead for UpstreamStream {
  fn poll_read(
    self: Pin<&mut Self>,
    cx: &mut Context<'_>,
    buf: &mut ReadBuf<'_>,
  ) -> Poll<io::Result<()>> {
    match self.get_mut() {
      UpstreamStream::Plain(s) => Pin::new(s).poll_read(cx, buf),
      UpstreamStream::Tls(s) => Pin::new(s.as_mut()).poll_read(cx, buf),
    }
  }
}

impl AsyncWrite for UpstreamStream {
  fn poll_write(
    self: Pin<&mut Self>,
    cx: &mut Context<'_>,
    buf: &[u8],
  ) -> Poll<io::Result<usize>> {
    match self.get_mut() {
      UpstreamStream::Plain(s) => Pin::new(s).poll_write(cx, buf),
      UpstreamStream::Tls(s) => Pin::new(s.as_mut()).poll_write(cx, buf),
    }
  }

  fn poll_flush(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
    match self.get_mut() {
      UpstreamStream::Plain(s) => Pin::new(s).poll_flush(cx),
      UpstreamStream::Tls(s) => Pin::new(s.as_mut()).poll_flush(cx),
    }
  }

  fn poll_shutdown(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
    match self.get_mut() {
      UpstreamStream::Plain(s) => Pin::new(s).poll_shutdown(cx),
      UpstreamStream::Tls(s) => Pin::new(s.as_mut()).poll_shutdown(cx),
    }
  }
}

/// 缓存 HTTPS 上游代理使用的 TLS 连接器（显式使用 ring 与 HTTP/1.1 ALPN，避免依赖全局 CryptoProvider）
fn upstream_tls_connector() -> &'static tokio_rustls::TlsConnector {
  static CONNECTOR: OnceLock<tokio_rustls::TlsConnector> = OnceLock::new();
  CONNECTOR.get_or_init(|| {
    let roots = tokio_rustls::rustls::RootCertStore::from_iter(
      webpki_roots::TLS_SERVER_ROOTS.iter().cloned(),
    );
    let mut cfg = tokio_rustls::rustls::ClientConfig::builder_with_provider(Arc::new(
      tokio_rustls::rustls::crypto::ring::default_provider(),
    ))
    .with_safe_default_protocol_versions()
    .expect("rustls default protocol versions")
    .with_root_certificates(roots)
    .with_no_client_auth();
    // 强制协商 HTTP/1.1 以匹配 HTTP/1.1 CONNECT 握手
    cfg.alpn_protocols = vec![b"http/1.1".to_vec()];
    tokio_rustls::TlsConnector::from(Arc::new(cfg))
  })
}

async fn read_exact_timeout<S: AsyncRead + Unpin>(stream: &mut S, buf: &mut [u8]) -> io::Result<()> {
  tokio::time::timeout(Duration::from_secs(30), stream.read_exact(buf))
    .await
    .map_err(|_| io::Error::new(io::ErrorKind::TimedOut, "relay read timeout"))??;
  Ok(())
}

/// 执行 HTTP/1.1 CONNECT 隧道握手（供 http 明文上游与 https TLS 上游共用）
async fn http_connect_handshake<S: AsyncRead + AsyncWrite + Unpin>(
  stream: &mut S,
  up: &UpstreamProxy,
  target: &Target,
) -> io::Result<()> {
  let authority = target.http_authority();
  let auth = base64_encode(format!("{}:{}", up.username, up.password).as_bytes());
  let req = format!(
    "CONNECT {authority} HTTP/1.1\r\nHost: {authority}\r\nProxy-Authorization: Basic {auth}\r\nProxy-Connection: keep-alive\r\n\r\n"
  );
  stream.write_all(req.as_bytes()).await?;
  stream.flush().await?;
  // 逐字节读取响应头直至 CRLFCRLF（限制最大长度防止异常响应耗尽内存）
  let mut buf: Vec<u8> = Vec::with_capacity(512);
  let mut byte = [0u8; 1];
  loop {
    read_exact_timeout(stream, &mut byte).await?;
    buf.push(byte[0]);
    if buf.ends_with(b"\r\n\r\n") {
      break;
    }
    if buf.len() >= 8192 {
      return Err(io::Error::new(io::ErrorKind::InvalidData, "http proxy CONNECT header too large"));
    }
  }
  let text = String::from_utf8_lossy(&buf);
  let status_ok = is_http_connect_200(&text);
  if !status_ok {
    return Err(io::Error::new(io::ErrorKind::PermissionDenied, "http proxy CONNECT rejected"));
  }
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
      let raw_domain = &b[..b.len() - 2];
      if raw_domain.is_empty() || raw_domain.iter().any(|&c| c <= 0x20 || c == 0x7f) {
        let _ = client.write_all(&[0x05, 0x08, 0x00, 0x01, 0, 0, 0, 0, 0, 0]).await;
        return Ok(());
      }
      let domain = String::from_utf8_lossy(raw_domain).into_owned();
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

async fn dial_upstream(up: &UpstreamProxy, target: &Target) -> io::Result<UpstreamStream> {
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
      let upstream_target = Target::from_host_port(&up.host, up.port);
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
    http_connect_handshake(&mut stream, up, target).await?;
    return Ok(UpstreamStream::Plain(stream));
  }

  if up.scheme == "https" {
    let server_name = tokio_rustls::rustls::pki_types::ServerName::try_from(up.host.clone())
      .map_err(|_| io::Error::new(io::ErrorKind::InvalidInput, "https upstream: invalid server name"))?;
    let mut tls_stream = tokio::time::timeout(
      Duration::from_secs(30),
      upstream_tls_connector().connect(server_name, stream),
    )
    .await
    .map_err(|_| io::Error::new(io::ErrorKind::TimedOut, "https upstream tls timeout"))??;
    http_connect_handshake(&mut tls_stream, up, target).await?;
    return Ok(UpstreamStream::Tls(Box::new(tls_stream)));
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
  Ok(UpstreamStream::Plain(stream))
}

fn is_http_connect_200(resp_head: &str) -> bool {
  let Some(first_line) = resp_head.split("\r\n").next() else {
    return false;
  };
  let mut parts = first_line.split_whitespace();
  let Some(ver) = parts.next() else { return false };
  let Some(code) = parts.next() else { return false };
  ver.starts_with("HTTP/1.") && code == "200"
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
    let dbg = format!("{up:?}");
    assert!(!dbg.contains("p@ss"));
  }

  #[test]
  fn handles_ipv6_upstream_and_connect_status() {
    let up = parse_authenticated_upstream("http://u:p@[::1]:8080").unwrap();
    assert_eq!(up.host, "::1");
    assert_eq!(Target::V6(std::net::Ipv6Addr::LOCALHOST.octets(), 443).http_authority(), "[::1]:443");
    assert!(is_http_connect_200("HTTP/1.1 200 Connection Established\r\n\r\n"));
    assert!(!is_http_connect_200("HTTP/1.1 403 Forbidden (code 200)\r\n\r\n"));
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
  fn parses_authenticated_https() {
    let up = parse_authenticated_upstream("https://user:p%40ss@proxy.example.com").unwrap();
    assert_eq!(up.scheme, "https");
    assert_eq!(up.host, "proxy.example.com");
    assert_eq!(up.port, 443);
    assert_eq!(up.username, "user");
    assert_eq!(up.password, "p@ss");
    assert_eq!(up.front, None);
    let dbg = format!("{up:?}");
    assert!(!dbg.contains("p@ss"));

    let with_port_front = parse_authenticated_upstream(
      "https://u:pw@proxy.example.com:8443?front=127.0.0.1:10808",
    )
    .unwrap();
    assert_eq!(with_port_front.scheme, "https");
    assert_eq!(with_port_front.port, 8443);
    assert_eq!(
      with_port_front.front,
      Some(("127.0.0.1".to_string(), 10808))
    );

    let ipv6 = parse_authenticated_upstream("https://u:p@[::1]").unwrap();
    assert_eq!(ipv6.host, "::1");
    assert_eq!(ipv6.port, 443);
  }

  #[test]
  fn builds_upstream_tls_connector_without_panic() {
    let _ = upstream_tls_connector();
  }

  #[tokio::test]
  async fn http_connect_handshake_handles_200_and_407() {
    let up = UpstreamProxy {
      scheme: "https".to_string(),
      host: "proxy.example.com".to_string(),
      port: 443,
      username: "alice".to_string(),
      password: "secret".to_string(),
      front: None,
    };
    let target = Target::Domain("muse.ai".to_string(), 443);
    let expected_auth = format!(
      "Proxy-Authorization: Basic {}",
      base64_encode(b"alice:secret")
    );

    // 200 成功路径
    let (mut client, mut server) = tokio::io::duplex(4096);
    let server_task = tokio::spawn(async move {
      let mut buf = Vec::new();
      let mut byte = [0u8; 1];
      loop {
        server.read_exact(&mut byte).await.unwrap();
        buf.push(byte[0]);
        if buf.ends_with(b"\r\n\r\n") {
          break;
        }
      }
      server
        .write_all(b"HTTP/1.1 200 Connection Established\r\n\r\n")
        .await
        .unwrap();
      String::from_utf8(buf).unwrap()
    });
    assert!(http_connect_handshake(&mut client, &up, &target).await.is_ok());
    let req_text = server_task.await.unwrap();
    assert!(req_text.starts_with("CONNECT muse.ai:443 HTTP/1.1\r\n"));
    assert!(req_text.contains(&expected_auth));

    // 407 鉴权拒绝路径
    let (mut client, mut server) = tokio::io::duplex(4096);
    let server_task = tokio::spawn(async move {
      let mut buf = Vec::new();
      let mut byte = [0u8; 1];
      loop {
        server.read_exact(&mut byte).await.unwrap();
        buf.push(byte[0]);
        if buf.ends_with(b"\r\n\r\n") {
          break;
        }
      }
      server
        .write_all(b"HTTP/1.1 407 Proxy Authentication Required\r\n\r\n")
        .await
        .unwrap();
    });
    let err = http_connect_handshake(&mut client, &up, &target)
      .await
      .unwrap_err();
    assert_eq!(err.kind(), io::ErrorKind::PermissionDenied);
    server_task.await.unwrap();
  }

  #[test]
  fn skips_credential_free() {
    assert!(parse_authenticated_upstream("socks5://127.0.0.1:7890").is_none());
    assert!(parse_authenticated_upstream("http://127.0.0.1:7890").is_none());
    assert!(parse_authenticated_upstream("https://proxy.example.com:443").is_none());
  }
}
