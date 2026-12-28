use crate::proxy_relay::{parse_authenticated_upstream, ProxyRelay};
use crate::models::{
  now_ms, BackupEnvelope, BackupPayload, BackupSummary, CookieSpec, ProxyTestResult, WebDavConfig,
  WebDavPushResult, WebDavTestResult,
};
use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use hmac::Hmac;
use pbkdf2::pbkdf2;
use rand::RngCore;
use serde_json::Value;
use sha2::Sha256;
use std::time::{Duration, Instant};

pub const BACKUP_FORMAT: &str = "muse-switcher-backup-v1";
pub const PBKDF2_ITERATIONS: u32 = 150_000;

pub fn is_muse_allowed_cookie_domain(domain: &str) -> bool {
  let d = domain.trim().trim_start_matches('.').to_lowercase();
  d == "muse.ai"
    || d.ends_with(".muse.ai")
    || d == "meta.com"
    || d.ends_with(".meta.com")
    || d == "facebook.com"
    || d.ends_with(".facebook.com")
}

pub fn normalize_account_proxy(raw: Option<&str>) -> Result<Option<String>, String> {
  let Some(s) = raw else { return Ok(None) };
  let trimmed = s.trim();
  if trimmed.is_empty() {
    return Ok(None);
  }
  let parsed = url::Url::parse(trimmed)
    .map_err(|_| "代理地址格式无效，请使用 http://、https:// 或 socks5://".to_string())?;
  let scheme = parsed.scheme().to_lowercase();
  if !matches!(scheme.as_str(), "http" | "https" | "socks5" | "socks5h") {
    return Err("不支持的代理协议，仅支持 http / https / socks5".to_string());
  }
  if parsed.host_str().unwrap_or("").is_empty() {
    return Err("代理地址缺少主机名".to_string());
  }
  Ok(Some(trimmed.to_string()))
}

pub fn parse_cookie_input(raw: &str) -> Result<Vec<CookieSpec>, String> {
  let text = raw.trim();
  if text.is_empty() {
    return Err("Cookie 内容为空".to_string());
  }
  let mut out: Vec<CookieSpec> = Vec::new();
  if text.starts_with('[') || text.starts_with('{') {
    if let Ok(val) = serde_json::from_str::<Value>(text) {
      let arr = if let Some(a) = val.as_array() {
        Some(a.clone())
      } else {
        val
          .get("cookies")
          .and_then(|c| c.as_array())
          .cloned()
      };
      if let Some(items) = arr {
        for item in items {
          let name = item.get("name").and_then(|v| v.as_str()).unwrap_or("").trim();
          let value = item.get("value").and_then(|v| v.as_str()).unwrap_or("");
          let domain = item
            .get("domain")
            .and_then(|v| v.as_str())
            .unwrap_or(".muse.ai")
            .trim();
          if name.is_empty() || !is_muse_allowed_cookie_domain(domain) {
            continue;
          }
          let path = item.get("path").and_then(|v| v.as_str()).unwrap_or("/");
          let secure = item.get("secure").and_then(|v| v.as_bool()).unwrap_or(true);
          let http_only = item
            .get("httpOnly")
            .or_else(|| item.get("http_only"))
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
          let same_site = item
            .get("sameSite")
            .or_else(|| item.get("same_site"))
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
          let exp = item
            .get("expirationDate")
            .or_else(|| item.get("expires"))
            .and_then(|v| v.as_f64());
          let session = item.get("session").and_then(|v| v.as_bool());
          out.push(CookieSpec {
            name: name.to_string(),
            value: value.to_string(),
            domain: domain.to_string(),
            path: if path.is_empty() { "/".into() } else { path.into() },
            secure,
            http_only,
            same_site,
            expiration_date: exp,
            host_only: item.get("hostOnly").and_then(|v| v.as_bool()),
            session,
          });
        }
      }
    }
  }

  if out.is_empty() && text.contains('\t') {
    for line in text.lines() {
      let mut l = line.trim();
      if l.is_empty() {
        continue;
      }
      let mut http_only = false;
      if let Some(rest) = l.strip_prefix("#HttpOnly_") {
        http_only = true;
        l = rest;
      } else if l.starts_with('#') {
        continue;
      }
      let cols: Vec<&str> = l.split('\t').collect();
      if cols.len() < 7 {
        continue;
      }
      let domain = cols[0].trim();
      let path = cols[2].trim();
      let secure = cols[3].eq_ignore_ascii_case("true");
      let exp_raw = cols[4].trim().parse::<f64>().unwrap_or(0.0);
      let name = cols[5].trim();
      let value = cols[6];
      if name.is_empty() || !is_muse_allowed_cookie_domain(domain) {
        continue;
      }
      out.push(CookieSpec {
        name: name.to_string(),
        value: value.to_string(),
        domain: domain.to_string(),
        path: if path.is_empty() { "/".into() } else { path.into() },
        secure,
        http_only,
        same_site: None,
        expiration_date: if exp_raw > 0.0 { Some(exp_raw) } else { None },
        host_only: Some(!domain.starts_with('.')),
        session: Some(exp_raw <= 0.0),
      });
    }
  }

  if out.is_empty() && text.contains('=') {
    let header = text
      .strip_prefix("Cookie:")
      .or_else(|| text.strip_prefix("cookie:"))
      .unwrap_or(text);
    for pair in header.split(';') {
      let p = pair.trim();
      if let Some((k, v)) = p.split_once('=') {
        let name = k.trim();
        let val = v.trim();
        if !name.is_empty() {
          out.push(CookieSpec {
            name: name.to_string(),
            value: val.to_string(),
            domain: ".muse.ai".into(),
            path: "/".into(),
            secure: true,
            http_only: false,
            same_site: None,
            expiration_date: None,
            host_only: Some(false),
            session: Some(true),
          });
        }
      }
    }
  }

  if out.is_empty() {
    return Err("未解析到有效的 Muse / Meta Cookie".to_string());
  }
  Ok(out)
}

pub fn format_cookies_export(cookies: &[CookieSpec], format: &str) -> String {
  match format {
    "json" => serde_json::to_string_pretty(cookies).unwrap_or_else(|_| "[]".into()),
    "header" => cookies
      .iter()
      .map(|c| format!("{}={}", c.name, c.value))
      .collect::<Vec<_>>()
      .join("; "),
    _ => {
      let mut lines = vec!["# Netscape HTTP Cookie File".to_string()];
      for c in cookies {
        let dom = if c.domain.starts_with('.') {
          c.domain.clone()
        } else {
          format!(".{}", c.domain)
        };
        let prefix = if c.http_only { "#HttpOnly_" } else { "" };
        let sub = if dom.starts_with('.') { "TRUE" } else { "FALSE" };
        let sec = if c.secure { "TRUE" } else { "FALSE" };
        let exp = c.expiration_date.map(|e| e as i64).unwrap_or(0);
        lines.push(format!(
          "{prefix}{dom}\t{sub}\t{}\t{sec}\t{exp}\t{}\t{}",
          c.path, c.name, c.value
        ));
      }
      lines.join("\n")
    }
  }
}

pub fn summarize_cookie_expiry(cookies: &[CookieSpec]) -> (Option<i64>, bool) {
  let now_sec = (now_ms() as f64) / 1000.0;
  let mut best: Option<f64> = None;
  let mut saw_session = false;
  for c in cookies {
    if let Some(exp) = c.expiration_date {
      if exp > now_sec {
        best = Some(match best {
          Some(prev) => prev.max(exp),
          None => exp,
        });
      }
    } else {
      saw_session = true;
    }
  }
  (best.map(|s| (s * 1000.0) as i64), best.is_none() && saw_session)
}

pub fn extract_email_hint_from_cookies(cookies: &[CookieSpec]) -> Option<String> {
  for c in cookies {
    if let Some(e) = find_email_in_str(&c.value) {
      return Some(e);
    }
    if c.value.contains('.') {
      for seg in c.value.split('.') {
        if let Ok(bytes) = base64::engine::general_purpose::URL_SAFE_NO_PAD.decode(seg) {
          if let Ok(txt) = String::from_utf8(bytes) {
            if let Some(e) = find_email_in_str(&txt) {
              return Some(e);
            }
          }
        }
      }
    }
  }
  None
}

fn find_email_in_str(s: &str) -> Option<String> {
  if !s.contains('@') {
    return None;
  }
  for tok in s.split(|c: char| !c.is_ascii_alphanumeric() && !matches!(c, '.' | '_' | '%' | '+' | '-' | '@')) {
    if let Some((local, dom)) = tok.split_once('@') {
      if !local.is_empty()
        && dom.contains('.')
        && !dom.ends_with(".muse.ai")
        && !dom.ends_with(".meta.com")
        && !dom.ends_with("example.com")
      {
        return Some(tok.to_lowercase());
      }
    }
  }
  None
}

pub struct LegacyChromeAccount {
  pub alias: String,
  pub note: String,
  pub saved_at: i64,
  pub cookies: Vec<CookieSpec>,
}

pub fn parse_legacy_chrome_export(raw: &str) -> Result<Vec<LegacyChromeAccount>, String> {
  let val: Value = serde_json::from_str(raw).map_err(|_| "旧版导出 JSON 格式无效".to_string())?;
  let arr = val
    .as_array()
    .or_else(|| val.get("accounts").and_then(|a| a.as_array()))
    .ok_or_else(|| "未在文件中找到账号数组".to_string())?;
  let mut out = Vec::new();
  for (i, item) in arr.iter().enumerate() {
    let alias = item
      .get("alias")
      .or_else(|| item.get("name"))
      .and_then(|v| v.as_str())
      .map(|s| s.trim().to_string())
      .filter(|s| !s.is_empty())
      .unwrap_or_else(|| format!("迁移账号 {}", i + 1));
    let note = item
      .get("note")
      .and_then(|v| v.as_str())
      .unwrap_or("")
      .to_string();
    let saved_at = item
      .get("savedAt")
      .or_else(|| item.get("createdAtMs"))
      .and_then(|v| v.as_i64())
      .unwrap_or_else(now_ms);
    let cookies = if let Some(ck_val) = item.get("cookies") {
      if let Ok(s) = serde_json::to_string(ck_val) {
        parse_cookie_input(&s).unwrap_or_default()
      } else {
        vec![]
      }
    } else {
      vec![]
    };
    out.push(LegacyChromeAccount {
      alias,
      note,
      saved_at,
      cookies,
    });
  }
  Ok(out)
}

pub fn encrypt_backup_payload(
  payload: &BackupPayload,
  passphrase: &str,
) -> Result<BackupEnvelope, String> {
  let clean_pass = passphrase.trim();
  if clean_pass.len() < 4 {
    return Err("加密口令至少需要 4 位字符".to_string());
  }
  let plain = serde_json::to_vec(payload).map_err(|e| format!("序列化失败: {e}"))?;
  let mut salt = [0u8; 16];
  let mut iv = [0u8; 12];
  rand::thread_rng().fill_bytes(&mut salt);
  rand::thread_rng().fill_bytes(&mut iv);

  let mut key = [0u8; 32];
  let _ = pbkdf2::<Hmac<Sha256>>(clean_pass.as_bytes(), &salt, PBKDF2_ITERATIONS, &mut key);
  let cipher = Aes256Gcm::new_from_slice(&key).map_err(|_| "初始化加密器失败".to_string())?;
  let sealed = cipher
    .encrypt(Nonce::from_slice(&iv), plain.as_ref())
    .map_err(|_| "加密备份失败".to_string())?;
  if sealed.len() < 16 {
    return Err("密文异常".to_string());
  }
  let (ct, tag) = sealed.split_at(sealed.len() - 16);
  let cookie_account_count = payload
    .account_cookies
    .values()
    .filter(|v| !v.is_empty())
    .count();
  Ok(BackupEnvelope {
    format: BACKUP_FORMAT.into(),
    version: 1,
    kdf: "pbkdf2-sha256".into(),
    iterations: PBKDF2_ITERATIONS,
    cipher: "AES-256-GCM".into(),
    salt: B64.encode(salt),
    iv: B64.encode(iv),
    tag: B64.encode(tag),
    ciphertext: B64.encode(ct),
    exported_at_ms: if payload.exported_at_ms > 0 {
      payload.exported_at_ms
    } else {
      now_ms()
    },
    summary: BackupSummary {
      account_count: payload.accounts.len(),
      cookie_account_count,
      group_count: payload.group_chats.len(),
      skill_count: payload.skills.len(),
      plugin_count: payload.plugins.iter().filter(|p| !p.builtin).count(),
    },
  })
}

pub fn decrypt_backup_envelope(raw: &[u8], passphrase: &str) -> Result<BackupPayload, String> {
  let clean_pass = passphrase.trim();
  if clean_pass.len() < 4 {
    return Err("请输入至少 4 位解密口令".to_string());
  }
  let stripped = raw.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(raw);
  let env: BackupEnvelope =
    serde_json::from_slice(stripped).map_err(|_| "备份文件格式无效".to_string())?;
  if env.format != BACKUP_FORMAT {
    return Err("不支持的备份文件格式".to_string());
  }
  let salt = B64.decode(&env.salt).map_err(|_| "Salt 解码失败".to_string())?;
  let iv = B64.decode(&env.iv).map_err(|_| "IV 解码失败".to_string())?;
  let tag = B64.decode(&env.tag).map_err(|_| "Tag 解码失败".to_string())?;
  let ct = B64
    .decode(&env.ciphertext)
    .map_err(|_| "密文解码失败".to_string())?;
  if iv.len() != 12 || tag.len() != 16 {
    return Err("备份加密头无效".to_string());
  }
  let mut combined = Vec::with_capacity(ct.len() + tag.len());
  combined.extend_from_slice(&ct);
  combined.extend_from_slice(&tag);
  if env.iterations < 10_000 || env.iterations > 1_000_000 {
    return Err("备份加密迭代次数超出安全允许范围（10,000 ~ 1,000,000）".to_string());
  }
  let iters = env.iterations;

  let try_decrypt = |pw: &str| -> Result<Vec<u8>, ()> {
    let mut key = [0u8; 32];
    let _ = pbkdf2::<Hmac<Sha256>>(pw.as_bytes(), &salt, iters, &mut key);
    let cipher = Aes256Gcm::new_from_slice(&key).map_err(|_| ())?;
    cipher
      .decrypt(Nonce::from_slice(&iv), combined.as_ref())
      .map_err(|_| ())
  };

  let plain = try_decrypt(clean_pass)
    .or_else(|_| {
      if clean_pass != passphrase {
        try_decrypt(passphrase)
      } else {
        Err(())
      }
    })
    .map_err(|_| "口令错误或备份文件已损坏".to_string())?;
  serde_json::from_slice::<BackupPayload>(&plain).map_err(|e| format!("解密后内容解析失败: {e}"))
}

/// Cloudflare's trace endpoint echoes back the address it saw the request
/// come from (`ip=`) plus that address's country (`loc=`), as a few hundred
/// bytes of plain `key=value` lines. One HTTPS request, no API key, no new
/// dependency, and it gives a country for free, which api.ipify.org would
/// not. `colo=` is deliberately ignored: that is the Cloudflare data centre
/// that answered, not where the exit is, and showing it would mislead.
const EXIT_IP_TRACE_URL: &str = "https://www.cloudflare.com/cdn-cgi/trace";
const EXIT_IP_BODY_LIMIT: usize = 8 * 1024;

fn proxy_test_result(
  ok: bool,
  status_code: Option<i32>,
  latency_ms: i64,
  message: String,
) -> ProxyTestResult {
  ProxyTestResult {
    ok,
    status_code,
    latency_ms,
    message,
    exit_ip: None,
    exit_country: None,
    exit_ip_error: None,
  }
}

/// Proxy credentials must not reach an error string, a log, or the UI.
/// reqwest does not normally print the proxy URL, but "normally" is not a
/// guarantee worth relying on, and it may render the URL normalized rather
/// than verbatim — so scrub the whole URL and then the credential pieces.
fn redact_proxy_credentials(msg: String, proxy: Option<&str>) -> String {
  let Some(raw) = proxy.map(str::trim).filter(|s| !s.is_empty()) else {
    return msg;
  };
  let mut out = msg.replace(raw, "<proxy>");
  if let Ok(u) = url::Url::parse(raw) {
    for secret in [u.username(), u.password().unwrap_or("")] {
      if !secret.is_empty() {
        out = out.replace(secret, "***");
      }
    }
  }
  out
}

fn parse_cloudflare_trace(body: &str) -> Result<(String, Option<String>), String> {
  let mut ip: Option<std::net::IpAddr> = None;
  let mut country: Option<String> = None;
  for line in body.lines() {
    let Some((key, value)) = line.split_once('=') else {
      continue;
    };
    let value = value.trim();
    match key.trim() {
      // Parse it as an address rather than trusting the text, so a captive
      // portal or a hijacked response cannot put arbitrary text in the UI.
      "ip" => ip = value.parse::<std::net::IpAddr>().ok(),
      "loc" => {
        // loc is a country code, but Cloudflare also sends XX (unknown)
        // and T1 (Tor). Only surface a real two-letter code.
        if value.len() == 2 && value.bytes().all(|b| b.is_ascii_alphabetic()) {
          let code = value.to_ascii_uppercase();
          if code != "XX" {
            country = Some(code);
          }
        }
      }
      _ => {}
    }
  }
  match ip {
    Some(addr) => Ok((addr.to_string(), country)),
    None => Err("响应里没有有效的出口 IP".to_string()),
  }
}

fn to_reqwest_proxy_url(raw: &str) -> String {
  let trimmed = raw.trim();
  if trimmed
    .as_bytes()
    .get(..9)
    .map(|b| b.eq_ignore_ascii_case(b"socks5://"))
    .unwrap_or(false)
  {
    format!("socks5h://{}", &trimmed[9..])
  } else {
    trimmed.to_string()
  }
}

fn summarize_network_cause(is_timeout: bool, detail: &str) -> Option<&'static str> {
  let lower = detail.to_ascii_lowercase();
  if is_timeout || lower.contains("timed out") || lower.contains("timeout") {
    return Some("请求超时（请检查代理是否可用，海外代理国内直连需加 ?front= 本地前置代理）");
  }
  if lower.contains("connection refused") || lower.contains("os error 10061") || lower.contains("actively refused") {
    return Some("代理端口拒绝连接（请确认代理软件已启动且端口/协议填写正确）");
  }
  if lower.contains("407") || lower.contains("proxy auth") || lower.contains("authentication") || lower.contains("unauthorized") {
    return Some("代理账号或密码认证失败");
  }
  if lower.contains("dns error") || lower.contains("failed to lookup") || lower.contains("no such host") || lower.contains("getaddrinfo") {
    return Some("域名解析失败（请检查网络或代理 DNS）");
  }
  if lower.contains("tls") || lower.contains("handshake") || lower.contains("unexpected eof") || lower.contains("connection reset") || lower.contains("10054") {
    return Some("连接被中断或 TLS 握手失败（请检查 http/socks5 协议是否写反或节点是否可用）");
  }
  None
}

fn format_reqwest_error(e: &reqwest::Error, proxy: Option<&str>) -> String {
  use std::error::Error as _;
  let mut parts: Vec<String> = Vec::new();
  let mut cur = e.source();
  while let Some(src) = cur {
    let s = src.to_string();
    if !s.is_empty() && parts.last().map(|p| p != &s).unwrap_or(true) {
      parts.push(s);
    }
    cur = src.source();
  }
  let detail = if parts.is_empty() {
    e.to_string()
  } else {
    parts.last().cloned().unwrap_or_else(|| e.to_string())
  };
  let joined = parts.join(" | ");
  let combined = if joined.is_empty() { detail.clone() } else { joined };
  let sanitized_detail = redact_proxy_credentials(detail, proxy);
  if let Some(hint) = summarize_network_cause(e.is_timeout(), &combined) {
    format!("{hint}（{sanitized_detail}）")
  } else {
    sanitized_detail
  }
}

/// Look up the exit IP through the client the caller already built for the
/// proxy chain. Taking that client is the whole point: there is no second
/// client and no retry without the proxy, because a direct fallback would
/// both expose the machine's real IP and report it as if it were the
/// proxy's. A chain that is down returns Err, and the UI says so.
async fn lookup_exit_ip(
  client: &reqwest::Client,
  proxy: Option<&str>,
) -> Result<(String, Option<String>), String> {
  let mut resp = client
    .get(EXIT_IP_TRACE_URL)
    .timeout(Duration::from_secs(10))
    .send()
    .await
    .map_err(|e| format_reqwest_error(&e, proxy))?;
  let code = resp.status().as_u16();
  if code != 200 {
    return Err(format!("查询端点返回 HTTP {code}"));
  }
  let mut body: Vec<u8> = Vec::new();
  while let Some(chunk) = resp
    .chunk()
    .await
    .map_err(|e| format_reqwest_error(&e, proxy))?
  {
    if body.len() + chunk.len() > EXIT_IP_BODY_LIMIT {
      return Err("查询端点响应过大，已放弃解析".to_string());
    }
    body.extend_from_slice(&chunk);
  }
  parse_cloudflare_trace(&String::from_utf8_lossy(&body))
}

pub async fn test_proxy_connection(raw_proxy: &str) -> ProxyTestResult {
  let start = Instant::now();
  let norm = match normalize_account_proxy(Some(raw_proxy)) {
    Ok(v) => v,
    Err(e) => return proxy_test_result(false, None, 0, e),
  };
  // Authenticated proxies are
  // tested through a temporary loopback relay so the measurement
  // covers the whole path the webview will actually use:
  // relay -> [front] -> upstream -> muse.ai.
  let mut relay: Option<ProxyRelay> = None;
  let mut effective: Option<String> = norm.as_deref().map(to_reqwest_proxy_url);
  if let Some(p) = &norm {
    if let Some(upstream) = parse_authenticated_upstream(p) {
      match ProxyRelay::start(upstream, p.clone()).await {
        Ok(r) => {
          effective = Some(format!("socks5h://127.0.0.1:{}", r.port));
          relay = Some(r);
        }
        Err(e) => {
          return proxy_test_result(
            false,
            None,
            start.elapsed().as_millis() as i64,
            format!("启动本机转发失败：{e}"),
          );
        }
      }
    }
  }
  let mut builder = reqwest::Client::builder()
    .timeout(Duration::from_secs(20))
    .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36");
  if let Some(p) = &effective {
    match reqwest::Proxy::all(p) {
      Ok(px) => builder = builder.proxy(px),
      Err(e) => {
        return proxy_test_result(
          false,
          None,
          0,
          format!(
            "代理配置无效: {}",
            redact_proxy_credentials(format!("{e}"), norm.as_deref())
          ),
        );
      }
    }
  }
  let Ok(client) = builder.build() else {
    return proxy_test_result(false, None, 0, "创建网络客户端失败".into());
  };
  let mut result = match client.get("https://muse.ai/").send().await {
    Ok(resp) => {
      let code = resp.status().as_u16() as i32;
      let ms = start.elapsed().as_millis() as i64;
      let ok = code < 500;
      proxy_test_result(
        ok,
        Some(code),
        ms,
        if ok {
          format!("连接正常（HTTP {code} · {ms} ms）")
        } else {
          format!("服务端返回 HTTP {code}（{ms} ms）")
        },
      )
    }
    Err(e) => proxy_test_result(
      false,
      None,
      start.elapsed().as_millis() as i64,
      format!("连接失败：{}", format_reqwest_error(&e, norm.as_deref())),
    ),
  };
  // The exit IP lookup runs after the latency above was captured, so the
  // reported milliseconds still measure muse.ai alone. It runs even when
  // muse.ai failed, because "chain works, muse.ai doesn't" and "chain is
  // down" need different fixes — at the cost of up to 10 s on top of a
  // 20 s timeout when everything hangs.
  //
  // Only with a proxy configured, though. Without one there is no proxy
  // exit to report, and asking anyway would send the machine's real IP to
  // a third party that the user never asked to involve.
  if norm.is_some() {
    match lookup_exit_ip(&client, norm.as_deref()).await {
      Ok((ip, country)) => {
        result.exit_ip = Some(ip);
        result.exit_country = country;
      }
      Err(e) => result.exit_ip_error = Some(e),
    }
  }
  if let Some(r) = relay {
    r.stop();
  }
  result
}

fn is_strict_lan_webdav_host(host: &str) -> bool {
  let h = host.trim_matches(|c| c == '[' || c == ']').to_ascii_lowercase();
  if h == "localhost" || h.ends_with(".local") || h == "::1" {
    return true;
  }
  if let Ok(ip) = h.parse::<std::net::Ipv4Addr>() {
    let o = ip.octets();
    return ip.is_loopback()
      || ip.is_private()
      || (o[0] == 100 && (o[1] & 0b1100_0000) == 64);
  }
  false
}

fn validate_webdav_base(raw: &str) -> Result<url::Url, String> {
  let parsed = url::Url::parse(raw.trim()).map_err(|_| "WebDAV 地址格式无效".to_string())?;
  let host = parsed
    .host_str()
    .filter(|h| !h.is_empty())
    .ok_or_else(|| "WebDAV 地址缺少主机名".to_string())?;
  match parsed.scheme() {
    "https" => Ok(parsed),
    "http" if is_strict_lan_webdav_host(host) => Ok(parsed),
    _ => Err("公网 WebDAV 仅支持 HTTPS（局域网地址支持 HTTP）".into()),
  }
}

fn webdav_remote_url(cfg: &WebDavConfig) -> Result<String, String> {
  let parsed = validate_webdav_base(&cfg.url)?;
  let base = parsed.as_str().trim_end_matches('/');
  let file = if cfg.filename.trim().is_empty() {
    "muse-switcher-sync.musebackup"
  } else {
    cfg.filename.trim().trim_start_matches('/')
  };
  Ok(format!("{base}/{file}"))
}

pub async fn test_webdav_connection(cfg: &WebDavConfig) -> Result<WebDavTestResult, String> {
  let base_url = validate_webdav_base(&cfg.url)?;
  let client = reqwest::Client::builder()
    .timeout(Duration::from_secs(12))
    .redirect(reqwest::redirect::Policy::none())
    .build()
    .map_err(|e| e.to_string())?;
  let mut req = client.request(
    reqwest::Method::from_bytes(b"PROPFIND").unwrap_or(reqwest::Method::HEAD),
    base_url,
  );
  req = req.header("Depth", "0");
  if !cfg.username.is_empty() {
    req = req.basic_auth(&cfg.username, Some(&cfg.password));
  }
  let resp = req.send().await.map_err(|e| format!("WebDAV 连接失败：{e}"))?;
  let code = resp.status().as_u16() as i32;
  let ok = code < 400 || code == 405;
  Ok(WebDavTestResult {
    ok,
    status_code: Some(code),
    message: if ok {
      format!("WebDAV 连接成功（HTTP {code}）")
    } else {
      format!("WebDAV 认证或路径失败（HTTP {code}）")
    },
  })
}

async fn ensure_webdav_parent_dirs(client: &reqwest::Client, remote_url: &str, cfg: &WebDavConfig) {
  let Ok(parsed) = url::Url::parse(remote_url) else {
    return;
  };
  let parts: Vec<&str> = parsed.path().split('/').filter(|s| !s.is_empty()).collect();
  if parts.len() < 2 {
    return;
  }
  let dir_parts = &parts[..parts.len() - 1];
  let start_idx = if dir_parts
    .first()
    .map(|s| s.eq_ignore_ascii_case("dav"))
    .unwrap_or(false)
    && dir_parts.len() >= 2
  {
    1
  } else {
    0
  };
  let Ok(mkcol) = reqwest::Method::from_bytes(b"MKCOL") else {
    return;
  };
  for end_idx in start_idx..dir_parts.len() {
    let mut dir_url = parsed.clone();
    dir_url.set_path(&format!("/{}/", dir_parts[..=end_idx].join("/")));
    let mut req = client.request(mkcol.clone(), dir_url);
    if !cfg.username.is_empty() {
      req = req.basic_auth(&cfg.username, Some(&cfg.password));
    }
    let _ = req.send().await;
  }
}

pub async fn push_encrypted_webdav(
  cfg: &WebDavConfig,
  payload: &BackupPayload,
  passphrase: &str,
) -> Result<WebDavPushResult, String> {
  let remote = webdav_remote_url(cfg)?;
  let env = encrypt_backup_payload(payload, passphrase)?;
  let body = serde_json::to_vec_pretty(&env).map_err(|e| e.to_string())?;
  let size_bytes = body.len();
  let client = reqwest::Client::builder()
    .timeout(Duration::from_secs(20))
    .redirect(reqwest::redirect::Policy::none())
    .build()
    .map_err(|e| e.to_string())?;
  let send_put = |bytes: Vec<u8>| {
    let mut req = client
      .put(&remote)
      .header("Content-Type", "application/json")
      .body(bytes);
    if !cfg.username.is_empty() {
      req = req.basic_auth(&cfg.username, Some(&cfg.password));
    }
    req.send()
  };
  let mut resp = send_put(body.clone())
    .await
    .map_err(|e| format!("WebDAV 上传失败：{e}"))?;
  if matches!(resp.status().as_u16(), 409 | 404) {
    ensure_webdav_parent_dirs(&client, &remote, cfg).await;
    resp = send_put(body)
      .await
      .map_err(|e| format!("WebDAV 上传失败：{e}"))?;
  }
  if !resp.status().is_success() {
    return Err(format!("WebDAV 上传失败（HTTP {}）", resp.status().as_u16()));
  }
  Ok(WebDavPushResult {
    ok: true,
    remote_url: remote,
    account_count: env.summary.account_count,
    size_bytes,
  })
}

pub async fn pull_encrypted_webdav(
  cfg: &WebDavConfig,
  passphrase: &str,
) -> Result<BackupPayload, String> {
  let remote = webdav_remote_url(cfg)?;
  let client = reqwest::Client::builder()
    .timeout(Duration::from_secs(20))
    .redirect(reqwest::redirect::Policy::none())
    .build()
    .map_err(|e| e.to_string())?;
  let mut req = client.get(&remote);
  if !cfg.username.is_empty() {
    req = req.basic_auth(&cfg.username, Some(&cfg.password));
  }
  let resp = req.send().await.map_err(|e| format!("WebDAV 拉取失败：{e}"))?;
  if !resp.status().is_success() {
    return Err(format!("WebDAV 拉取失败（HTTP {}）", resp.status().as_u16()));
  }
  let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
  decrypt_backup_envelope(&bytes, passphrase)
}

#[cfg(test)]
mod tests {
  use super::*;
  use std::collections::HashMap;

  fn sample_payload() -> BackupPayload {
    BackupPayload {
      version: 1,
      exported_at_ms: 1_765_000_000_000,
      accounts: vec![],
      account_cookies: HashMap::new(),
      group_chats: vec![],
      external_agents: vec![],
      muse_code_providers: vec![],
      quick_prompts: vec![],
      skills: vec![],
      plugins: vec![],
      site_adapter_overrides: vec![],
    }
  }

  #[test]
  fn decrypts_macos_envelope_without_version_cipher_or_created_at() {
    let env = encrypt_backup_payload(&sample_payload(), "  pass1234  ").expect("encrypt");
    // Simulate exact macOS / TypeScript envelope JSON (no version/cipher, uses exportedAtMs)
    let macos_json = serde_json::json!({
      "format": "muse-switcher-backup-v1",
      "kdf": "pbkdf2-sha256",
      "iterations": env.iterations,
      "salt": env.salt,
      "iv": env.iv,
      "tag": env.tag,
      "ciphertext": env.ciphertext,
      "exportedAtMs": env.exported_at_ms,
      "summary": {
        "accountCount": 0,
        "cookieAccountCount": 0,
        "groupCount": 0,
        "skillCount": 0,
        "pluginCount": 0
      }
    });
    let mut raw = vec![0xEF, 0xBB, 0xBF];
    raw.extend_from_slice(serde_json::to_string(&macos_json).unwrap().as_bytes());
    let decoded = decrypt_backup_envelope(&raw, "pass1234").expect("decrypt macos backup");
    assert_eq!(decoded.exported_at_ms, 1_765_000_000_000);
  }

  #[test]
  fn decrypts_legacy_windows_envelope_with_created_at_ms() {
    let env = encrypt_backup_payload(&sample_payload(), "win-secret").expect("encrypt");
    let legacy_win_json = serde_json::json!({
      "format": "muse-switcher-backup-v1",
      "version": 1,
      "kdf": "PBKDF2-HMAC-SHA256",
      "iterations": env.iterations,
      "cipher": "AES-256-GCM",
      "salt": env.salt,
      "iv": env.iv,
      "tag": env.tag,
      "ciphertext": env.ciphertext,
      "createdAtMs": env.exported_at_ms,
      "summary": {
        "accountCount": 0,
        "cookieAccountCount": 0,
        "groupCount": 0,
        "skillCount": 0,
        "pluginCount": 0
      }
    });
    let raw = serde_json::to_vec(&legacy_win_json).unwrap();
    let decoded = decrypt_backup_envelope(&raw, "win-secret").expect("decrypt legacy win backup");
    assert_eq!(decoded.version, 1);
  }

  #[test]
  fn deserializes_macos_group_chat_thread_bindings_array_and_null_hop_depth() {
    let macos_payload = serde_json::json!({
      "version": 1,
      "exportedAtMs": 1_765_000_000_000_i64,
      "accounts": [],
      "accountCookies": {},
      "groupChats": [{
        "id": "grp-1",
        "name": "Test Group",
        "members": [{ "kind": "muse", "id": "acc-1" }],
        "createdAtMs": 1_765_000_000_000_i64,
        "messages": [{
          "id": "msg-1",
          "role": "user",
          "sender": null,
          "senderName": "Me",
          "content": "hello",
          "createdAtMs": 1_765_000_000_000_i64,
          "status": "done",
          "targets": [],
          "hopDepth": null
        }],
        "sharedContext": "",
        "sharedSkills": [],
        "memberRoles": [],
        "workflowMode": "parallel",
        "maxRelayHops": 2,
        "threadBindings": [{
          "member": { "kind": "muse", "id": "acc-1" },
          "threadUrl": "https://muse.ai/c/abc",
          "updatedAtMs": 1_765_000_000_000_i64
        }]
      }],
      "externalAgents": [],
      "skills": [],
      "plugins": [],
      "siteAdapterOverrides": []
    });
    let payload: BackupPayload = serde_json::from_value(macos_payload).expect("parse macos group payload");
    assert_eq!(payload.group_chats.len(), 1);
    assert_eq!(
      payload.group_chats[0].thread_bindings.get("muse:acc-1").map(String::as_str),
      Some("https://muse.ai/c/abc")
    );
    assert_eq!(payload.group_chats[0].messages[0].hop_depth, 0);
  }

  #[test]
  fn parses_cloudflare_trace_exit_ip_and_country() {
    let body = "fl=123f456\nh=www.cloudflare.com\nip=203.0.113.7\nts=1765000000.0\ncolo=HKG\nloc=HK\ntls=TLSv1.3\n";
    let (ip, country) = parse_cloudflare_trace(body).expect("parse trace");
    assert_eq!(ip, "203.0.113.7");
    assert_eq!(country.as_deref(), Some("HK"));

    // IPv6 exits come back canonicalized, and an unknown country is dropped
    // rather than shown as if it were one.
    let (ip, country) = parse_cloudflare_trace("ip=2001:0DB8:0000:0000:0000:0000:0000:0001\nloc=XX\n")
      .expect("parse v6 trace");
    assert_eq!(ip, "2001:db8::1");
    assert_eq!(country, None);
    assert_eq!(parse_cloudflare_trace("ip=192.0.2.1\nloc=T1\n").unwrap().1, None);
    assert_eq!(parse_cloudflare_trace("ip=192.0.2.1\n").unwrap().1, None);
  }

  #[test]
  fn rejects_trace_without_a_real_ip() {
    // A captive portal or an error page must not put its own text in the UI.
    assert!(parse_cloudflare_trace("").is_err());
    assert!(parse_cloudflare_trace("<html>sign in</html>").is_err());
    assert!(parse_cloudflare_trace("ip=not-an-ip\nloc=HK\n").is_err());
    assert!(parse_cloudflare_trace("ip=999.1.1.1\n").is_err());
  }

  #[test]
  fn redacts_proxy_credentials_from_errors() {
    let proxy = "socks5://acct-user:s3cret-pw@proxy.example.com:8001?front=127.0.0.1:10808";
    let verbatim = redact_proxy_credentials(format!("error sending request via {proxy}"), Some(proxy));
    assert!(!verbatim.contains("s3cret-pw"));
    assert!(!verbatim.contains("acct-user"));

    // Normalized rendering, where the URL no longer matches verbatim.
    let normalized = redact_proxy_credentials(
      "proxy socks5://acct-user:s3cret-pw@proxy.example.com:8001 refused".to_string(),
      Some(proxy),
    );
    assert!(!normalized.contains("s3cret-pw"));
    assert!(!normalized.contains("acct-user"));

    assert_eq!(redact_proxy_credentials("plain".to_string(), None), "plain");
    assert_eq!(
      redact_proxy_credentials("plain".to_string(), Some("socks5://127.0.0.1:7890")),
      "plain"
    );
  }

  #[test]
  fn rewrites_socks5_to_socks5h_and_summarizes_causes() {
    assert_eq!(
      to_reqwest_proxy_url("socks5://127.0.0.1:10808"),
      "socks5h://127.0.0.1:10808"
    );
    assert_eq!(
      to_reqwest_proxy_url("SOCKS5://127.0.0.1:10808"),
      "socks5h://127.0.0.1:10808"
    );
    assert_eq!(
      to_reqwest_proxy_url("http://127.0.0.1:7890"),
      "http://127.0.0.1:7890"
    );
    assert!(summarize_network_cause(false, "tcp connect error: Connection refused (os error 10061)")
      .unwrap()
      .contains("拒绝连接"));
    assert!(summarize_network_cause(true, "operation timed out")
      .unwrap()
      .contains("请求超时"));
    assert!(summarize_network_cause(false, "HTTP 407 Proxy Authentication Required")
      .unwrap()
      .contains("认证失败"));
  }
}
