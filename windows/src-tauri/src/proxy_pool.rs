// Proxy-pool support adapted from ldjx7/multi-agent-account-manager
// (Apache-2.0). See THIRD_PARTY_NOTICES.md for attribution and license terms.

use crate::models::ProxyTestResult;
use std::collections::HashSet;

pub fn new_reqwest_client_builder() -> reqwest::ClientBuilder {
  reqwest::Client::builder()
}

pub fn parse_account_timezone(raw: &str) -> Result<Option<String>, String> {
  let trimmed = raw.trim();
  if trimmed.is_empty() {
    return Ok(None);
  }
  let invalid =
    || "时区格式无效，请使用 IANA 时区名称（例如 America/New_York、Asia/Tokyo）".to_string();
  if trimmed.len() > 64
    || !trimmed
      .bytes()
      .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'+' | b'-' | b'/'))
  {
    return Err(invalid());
  }
  if trimmed.eq_ignore_ascii_case("UTC") || trimmed.eq_ignore_ascii_case("GMT") {
    return Ok(Some(trimmed.to_ascii_uppercase()));
  }
  if !trimmed.contains('/')
    || trimmed.starts_with('/')
    || trimmed.ends_with('/')
    || trimmed.contains("//")
    || trimmed.contains("..")
  {
    return Err(invalid());
  }
  Ok(Some(trimmed.to_string()))
}

pub fn parse_account_proxy(raw: &str) -> Result<Option<url::Url>, String> {
  let raw = raw.trim();
  if raw.is_empty() {
    return Ok(None);
  }
  let invalid = || {
    "请输入有效的代理地址（http://、https:// 或 socks5://，支持 user:pass@主机:端口）".to_string()
  };
  if raw.bytes().any(|byte| byte.is_ascii_whitespace()) {
    return Err(invalid());
  }
  let scheme_alias_owned;
  let raw = if raw
    .get(..10)
    .is_some_and(|prefix| prefix.eq_ignore_ascii_case("socket5://"))
  {
    scheme_alias_owned = format!("socks5://{}", &raw[10..]);
    scheme_alias_owned.as_str()
  } else if raw
    .get(..8)
    .is_some_and(|prefix| prefix.eq_ignore_ascii_case("socks://"))
  {
    scheme_alias_owned = format!("socks5://{}", &raw[8..]);
    scheme_alias_owned.as_str()
  } else {
    raw
  };
  let normalized_owned;
  let raw = if !raw.contains("://") {
    if !raw.contains('@') && !raw.starts_with('[') {
      let parts: Vec<&str> = raw.split(':').collect();
      if parts.len() == 4
        && !parts[0].is_empty()
        && !parts[1].is_empty()
        && parts[1].bytes().all(|b| b.is_ascii_digit())
        && !parts[2].is_empty()
        && !parts[3].is_empty()
      {
        normalized_owned = format!("http://{}:{}@{}:{}", parts[2], parts[3], parts[0], parts[1]);
      } else {
        normalized_owned = format!("http://{raw}");
      }
    } else {
      normalized_owned = format!("http://{raw}");
    }
    normalized_owned.as_str()
  } else {
    raw
  };
  let scheme_len = if raw
    .get(..7)
    .is_some_and(|prefix| prefix.eq_ignore_ascii_case("http://"))
  {
    7
  } else if raw
    .get(..8)
    .is_some_and(|prefix| prefix.eq_ignore_ascii_case("https://"))
  {
    8
  } else if raw
    .get(..9)
    .is_some_and(|prefix| prefix.eq_ignore_ascii_case("socks5://"))
  {
    9
  } else if raw
    .get(..10)
    .is_some_and(|prefix| prefix.eq_ignore_ascii_case("socks5h://"))
  {
    10
  } else {
    return Err(invalid());
  };
  let rest = &raw[scheme_len..];
  let authority_with_auth = rest.strip_suffix('/').unwrap_or(rest);
  let authority = authority_with_auth
    .rsplit_once('@')
    .map(|(_, host_port)| host_port)
    .unwrap_or(authority_with_auth);
  let explicit_port = if let Some(after_bracket) = authority.strip_prefix('[') {
    after_bracket.split_once("]:").map(|(_, port)| port)
  } else {
    authority.split_once(':').map(|(_, port)| port)
  };
  let has_explicit_port = explicit_port
    .is_some_and(|port| !port.is_empty() && port.bytes().all(|byte| byte.is_ascii_digit()));
  if !has_explicit_port {
    return Err(invalid());
  }
  let parsed = url::Url::parse(raw).map_err(|_| invalid())?;
  if !matches!(parsed.scheme(), "http" | "https" | "socks5" | "socks5h")
    || parsed.host().is_none()
    || !parsed.port_or_known_default().is_some_and(|port| port != 0)
    || !matches!(parsed.path(), "" | "/")
    || parsed.query().is_some()
    || parsed.fragment().is_some()
  {
    return Err(invalid());
  }
  if let Some(url::Host::Domain(host)) = parsed.host() {
    if !host
      .bytes()
      .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'_'))
    {
      return Err(invalid());
    }
  }
  Ok(Some(parsed))
}

fn sanitize_proxy_session_part(raw: &str, fallback: &str) -> String {
  let clean: String = raw
    .trim()
    .chars()
    .map(|ch| {
      if ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_') {
        ch
      } else {
        '_'
      }
    })
    .collect();
  let trimmed = clean.trim_matches('_');
  if trimmed.is_empty() {
    fallback.to_string()
  } else {
    trimmed.to_string()
  }
}

pub fn proxy_url_has_rand_template(raw: &str) -> bool {
  let lower = unescape_template_braces(raw).to_ascii_lowercase();
  lower.contains("{rand}")
}

pub fn proxy_url_has_account_template(raw: &str) -> bool {
  let lower = unescape_template_braces(raw).to_ascii_lowercase();
  [
    "{session}",
    "{rand}",
    "{account}",
    "{provider}",
    "{uuid}",
    "{short_uuid}",
    "{alias}",
  ]
  .iter()
  .any(|pat| lower.contains(pat))
}

pub fn resolve_proxy_url_template_with_session(
  raw: &str,
  provider_id: &str,
  account_uuid: &str,
  account_alias: Option<&str>,
  session_nonce: Option<&str>,
  expand_rand: bool,
) -> String {
  let restored = unescape_template_braces(raw);
  if !restored.contains('{') {
    return restored;
  }
  let prov = sanitize_proxy_session_part(&provider_id.to_ascii_lowercase(), "agent");
  let uid = sanitize_proxy_session_part(account_uuid, "00000000");
  let short_uid: String = uid.chars().filter(|c| *c != '-').take(8).collect();
  let short_uid = if short_uid.is_empty() {
    uid.clone()
  } else {
    short_uid
  };
  let account_slug = format!("{prov}.{short_uid}");
  let alias_slug = account_alias
    .map(|a| sanitize_proxy_session_part(a, &short_uid))
    .unwrap_or_else(|| short_uid.clone());
  let session_slug: String = session_nonce
    .map(|s| {
      s.trim()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .take(24)
        .collect::<String>()
        .to_ascii_lowercase()
    })
    .filter(|s| !s.is_empty())
    .unwrap_or_else(|| short_uid.clone());

  let mut out = restored
    .replace("{session}", &session_slug)
    .replace("{account}", &account_slug)
    .replace("{provider}", &prov)
    .replace("{uuid}", &uid)
    .replace("{short_uuid}", &short_uid)
    .replace("{alias}", &alias_slug);

  if expand_rand && (out.contains("{rand}") || out.contains("{RAND}")) {
    let rand_hex: String = uuid::Uuid::new_v4()
      .simple()
      .to_string()
      .chars()
      .take(8)
      .collect();
    out = out
      .replace("{rand}", &rand_hex)
      .replace("{RAND}", &rand_hex);
  }
  out
}

pub fn resolve_proxy_url_template(
  raw: &str,
  provider_id: &str,
  account_uuid: &str,
  account_alias: Option<&str>,
) -> String {
  resolve_proxy_url_template_with_session(raw, provider_id, account_uuid, account_alias, None, true)
}

fn unescape_template_braces(s: &str) -> String {
  s.replace("%7B", "{")
    .replace("%7b", "{")
    .replace("%7D", "}")
    .replace("%7d", "}")
}

#[allow(dead_code)]
pub fn format_account_proxy(proxy: &url::Url) -> String {
  let scheme = match proxy.scheme() {
    "https" => "https",
    "socks5" | "socks5h" => "socks5",
    _ => "http",
  };
  let host = proxy.host_str().expect("validated proxy host");
  let port = proxy.port_or_known_default().expect("validated proxy port");
  if !proxy.username().is_empty() || proxy.password().is_some() {
    let user = unescape_template_braces(proxy.username());
    if let Some(pass) = proxy.password() {
      let pass = unescape_template_braces(pass);
      format!("{scheme}://{user}:{pass}@{host}:{port}")
    } else {
      format!("{scheme}://{user}@{host}:{port}")
    }
  } else {
    format!("{scheme}://{host}:{port}")
  }
}

fn classify_proxy_probe_status(code: u16) -> Result<(), String> {
  match code {
    407 => Err("代理鉴权失败 (HTTP 407)".to_string()),
    451 => Err("地区受限不可用 (HTTP 451)".to_string()),
    403 => Err("被目标站拦截或地区封锁 (HTTP 403)".to_string()),
    429 => Err("出口 IP 被限流 (HTTP 429)".to_string()),
    500..=599 => Err(format!("上游或目标站异常 (HTTP {code})")),
    _ => Ok(()),
  }
}

pub async fn test_account_proxy(
  target_url: &str,
  raw_proxy: &str,
) -> Result<ProxyTestResult, String> {
  let proxy_opt = parse_account_proxy(raw_proxy)?;
  let parsed_target =
    url::Url::parse(target_url.trim()).map_err(|_| "目标服务入口地址无效".to_string())?;
  let target_host = parsed_target
    .host_str()
    .filter(|h| !h.is_empty())
    .ok_or_else(|| "目标服务缺少主机名".to_string())?
    .to_string();
  let used_proxy = proxy_opt.is_some();

  let mut builder = new_reqwest_client_builder()
    .user_agent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    )
    .connect_timeout(std::time::Duration::from_secs(4))
    .timeout(std::time::Duration::from_secs(6))
    .pool_max_idle_per_host(1)
    .redirect(reqwest::redirect::Policy::none());

  if let Some(ref proxy_url) = proxy_opt {
    let effective = crate::proxy_bridge::resolve_local_http_proxy(proxy_url)?;
    let proxy =
      reqwest::Proxy::all(effective.as_str()).map_err(|e| format!("构造代理客户端失败: {e}"))?;
    builder = builder.proxy(proxy);
  }

  let client = builder
    .build()
    .map_err(|e| format!("初始化测速客户端失败: {e}"))?;

  let send_probe = |use_get: bool| {
    if use_get {
      client
        .get(parsed_target.clone())
        .header(reqwest::header::RANGE, "bytes=0-0")
        .send()
    } else {
      client.head(parsed_target.clone()).send()
    }
  };

  let mut use_get = false;
  let start = std::time::Instant::now();
  let mut res = send_probe(false).await;
  if let Ok(ref resp) = res {
    let st = resp.status();
    if st == reqwest::StatusCode::METHOD_NOT_ALLOWED || st == reqwest::StatusCode::NOT_IMPLEMENTED {
      use_get = true;
      let retry_start = std::time::Instant::now();
      let retry_res = send_probe(true).await;
      let cold_ms = retry_start.elapsed().as_millis() as u64;
      res = retry_res;
      return finish_two_phase_probe(res, cold_ms, use_get, &send_probe, target_host, used_proxy)
        .await;
    }
  }
  let cold_ms = start.elapsed().as_millis() as u64;
  finish_two_phase_probe(res, cold_ms, use_get, &send_probe, target_host, used_proxy).await
}

async fn finish_two_phase_probe<F, Fut>(
  cold_res: Result<reqwest::Response, reqwest::Error>,
  cold_ms: u64,
  use_get: bool,
  send_probe: &F,
  target_host: String,
  used_proxy: bool,
) -> Result<ProxyTestResult, String>
where
  F: Fn(bool) -> Fut,
  Fut: std::future::Future<Output = Result<reqwest::Response, reqwest::Error>>,
{
  let prefix = if used_proxy {
    "代理连通"
  } else {
    "系统网络连通"
  };
  let err_prefix = if used_proxy {
    "代理不可用"
  } else {
    "连接失败"
  };

  let resp = match cold_res {
    Ok(r) => r,
    Err(err) => {
      let reason = if err.is_timeout() {
        "连接超时".to_string()
      } else if err.is_connect() {
        if used_proxy {
          "无法连接到代理或代理握手失败".to_string()
        } else {
          "无法连接到目标服务器".to_string()
        }
      } else {
        format!("请求失败: {err}")
      };
      return Ok(ProxyTestResult {
        ok: false,
        latency_ms: cold_ms as i64,
        status_code: None,
        target_host,
        used_proxy,
        message: format!("{err_prefix}（{reason}，耗时 {cold_ms} ms）"),
        exit_ip: None,
        exit_location: None,
        route_label: None,
      });
    }
  };

  let code = resp.status().as_u16();
  let mut resp = resp;
  if !use_get {
    let _ = resp.bytes().await;
  } else {
    let mut drained = 0usize;
    while drained < 65_536 {
      match resp.chunk().await {
        Ok(Some(chunk)) => drained += chunk.len(),
        _ => break,
      }
    }
  }

  if let Err(reason) = classify_proxy_probe_status(code) {
    return Ok(ProxyTestResult {
      ok: false,
      latency_ms: cold_ms as i64,
      status_code: Some(code as i32),
      target_host,
      used_proxy,
      message: format!("{err_prefix} · {reason}（耗时 {cold_ms} ms）"),
      exit_ip: None,
      exit_location: None,
      route_label: None,
    });
  }

  let warm_start = std::time::Instant::now();
  let warm_res = send_probe(use_get).await;
  let warm_ms = warm_start.elapsed().as_millis() as u64;

  if let Ok(warm_resp) = warm_res {
    let warm_code = warm_resp.status().as_u16();
    if !use_get {
      let _ = warm_resp.bytes().await;
    } else {
      drop(warm_resp);
    }
    if classify_proxy_probe_status(warm_code).is_ok() {
      let latency_ms = warm_ms.max(1);
      return Ok(ProxyTestResult {
        ok: true,
        latency_ms: latency_ms as i64,
        status_code: Some(warm_code as i32),
        target_host: target_host.clone(),
        used_proxy,
        message: format!(
          "{prefix} · {target_host} · 延迟 {latency_ms}ms（首连 {cold_ms}ms · HTTP {warm_code}）"
        ),
        exit_ip: None,
        exit_location: None,
        route_label: None,
      });
    }
  }

  let latency_ms = cold_ms.max(1);
  Ok(ProxyTestResult {
    ok: true,
    latency_ms: latency_ms as i64,
    status_code: Some(code as i32),
    target_host: target_host.clone(),
    used_proxy,
    message: format!("{prefix} · {target_host} · 首连 {latency_ms}ms (HTTP {code})"),
    exit_ip: None,
    exit_location: None,
    route_label: None,
  })
}

const PROXY_LATENCY_PROBE_PRIMARY: &str = "http://www.gstatic.com/generate_204";
const PROXY_LATENCY_PROBE_FALLBACK: &str = "http://cp.cloudflare.com/generate_204";

async fn probe_generate_204(
  client: &reqwest::Client,
  url: &str,
  used_proxy: bool,
) -> (ProxyTestResult, bool) {
  let prefix = if used_proxy {
    "代理连通"
  } else {
    "系统网络连通"
  };
  let err_prefix = if used_proxy {
    "代理不可用"
  } else {
    "连接失败"
  };
  let target_host = url::Url::parse(url)
    .ok()
    .and_then(|u| u.host_str().map(str::to_string))
    .unwrap_or_else(|| "generate_204".to_string());

  let start = std::time::Instant::now();
  let cold_res = client.get(url).send().await;
  let cold_ms = start.elapsed().as_millis() as u64;

  let resp = match cold_res {
    Ok(r) => r,
    Err(err) => {
      let should_fallback = err.is_timeout() || (err.is_connect() && cold_ms >= 300);
      let reason = if err.is_timeout() {
        "连接超时".to_string()
      } else if err.is_connect() {
        if used_proxy {
          "无法连接到代理或代理握手失败".to_string()
        } else {
          "无法连接到测速服务器".to_string()
        }
      } else {
        format!("请求失败: {err}")
      };
      return (
        ProxyTestResult {
          ok: false,
          latency_ms: cold_ms as i64,
          status_code: None,
          target_host,
          used_proxy,
          message: format!("{err_prefix}（{reason}，耗时 {cold_ms} ms）"),
          exit_ip: None,
          exit_location: None,
          route_label: None,
        },
        should_fallback,
      );
    }
  };

  let code = resp.status().as_u16();
  let _ = resp.bytes().await;
  if let Err(reason) = classify_proxy_probe_status(code) {
    let should_fallback = code != 407;
    return (
      ProxyTestResult {
        ok: false,
        latency_ms: cold_ms as i64,
        status_code: Some(code as i32),
        target_host,
        used_proxy,
        message: format!("{err_prefix} · {reason}（耗时 {cold_ms} ms）"),
        exit_ip: None,
        exit_location: None,
        route_label: None,
      },
      should_fallback,
    );
  }

  let warm_start = std::time::Instant::now();
  let warm_res = client.get(url).send().await;
  let warm_ms = warm_start.elapsed().as_millis() as u64;

  if let Ok(warm_resp) = warm_res {
    let warm_code = warm_resp.status().as_u16();
    let _ = warm_resp.bytes().await;
    if classify_proxy_probe_status(warm_code).is_ok() {
      let latency_ms = warm_ms.max(1);
      return (
        ProxyTestResult {
          ok: true,
          latency_ms: latency_ms as i64,
          status_code: Some(warm_code as i32),
          target_host,
          used_proxy,
          message: format!("{prefix} · 延迟 {latency_ms}ms（首连 {cold_ms}ms）"),
          exit_ip: None,
          exit_location: None,
          route_label: None,
        },
        false,
      );
    }
  }

  let latency_ms = cold_ms.max(1);
  (
    ProxyTestResult {
      ok: true,
      latency_ms: latency_ms as i64,
      status_code: Some(code as i32),
      target_host,
      used_proxy,
      message: format!("{prefix} · 首连 {latency_ms}ms (HTTP {code})"),
      exit_ip: None,
      exit_location: None,
      route_label: None,
    },
    false,
  )
}

pub async fn test_proxy_node_latency(raw_proxy: &str) -> Result<ProxyTestResult, String> {
  let proxy_opt = parse_account_proxy(raw_proxy)?;
  let used_proxy = proxy_opt.is_some();

  let mut builder = new_reqwest_client_builder()
    .user_agent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    )
    .connect_timeout(std::time::Duration::from_secs(3))
    .timeout(std::time::Duration::from_secs(5))
    .pool_max_idle_per_host(1)
    .redirect(reqwest::redirect::Policy::none());

  if let Some(ref proxy_url) = proxy_opt {
    let effective = crate::proxy_bridge::resolve_local_http_proxy(proxy_url)?;
    let proxy =
      reqwest::Proxy::all(effective.as_str()).map_err(|e| format!("构造代理客户端失败: {e}"))?;
    builder = builder.proxy(proxy);
  }

  let client = builder
    .build()
    .map_err(|e| format!("初始化测速客户端失败: {e}"))?;

  let (primary_res, should_fallback) =
    probe_generate_204(&client, PROXY_LATENCY_PROBE_PRIMARY, used_proxy).await;
  if primary_res.ok || !should_fallback {
    return Ok(primary_res);
  }

  let (fallback_res, _) =
    probe_generate_204(&client, PROXY_LATENCY_PROBE_FALLBACK, used_proxy).await;
  Ok(fallback_res)
}

pub async fn probe_proxy_exit_ip(raw_proxy: &str) -> Option<(String, Option<String>)> {
  let proxy_opt = parse_account_proxy(raw_proxy).ok()?;
  let mut builder = new_reqwest_client_builder()
    .user_agent("curl/8.7.1")
    .connect_timeout(std::time::Duration::from_secs(3))
    .timeout(std::time::Duration::from_millis(3500))
    .redirect(reqwest::redirect::Policy::none());
  if let Some(ref proxy_url) = proxy_opt {
    let effective = crate::proxy_bridge::resolve_local_http_proxy(proxy_url).ok()?;
    let proxy = reqwest::Proxy::all(effective.as_str()).ok()?;
    builder = builder.proxy(proxy);
  }
  let client = builder.build().ok()?;

  if let Ok(resp) = client.get("https://ipinfo.io/json").send().await {
    if resp.status().is_success() {
      if let Ok(val) = resp.json::<serde_json::Value>().await {
        if let Some(ip) = val
          .get("ip")
          .and_then(|v| v.as_str())
          .map(str::trim)
          .filter(|s| !s.is_empty())
        {
          let country = val
            .get("country")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .unwrap_or("");
          let city = val
            .get("city")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .unwrap_or("");
          let loc = match (country.is_empty(), city.is_empty()) {
            (false, false) => Some(format!("{country} · {city}")),
            (false, true) => Some(country.to_string()),
            (true, false) => Some(city.to_string()),
            (true, true) => None,
          };
          return Some((ip.to_string(), loc));
        }
      }
    }
  }

  let mut fallback_builder = new_reqwest_client_builder()
    .user_agent("curl/8.7.1")
    .connect_timeout(std::time::Duration::from_secs(3))
    .timeout(std::time::Duration::from_secs(3))
    .redirect(reqwest::redirect::Policy::none());
  if let Some(ref proxy_url) = proxy_opt {
    let effective = crate::proxy_bridge::resolve_local_http_proxy(proxy_url).ok()?;
    let proxy = reqwest::Proxy::all(effective.as_str()).ok()?;
    fallback_builder = fallback_builder.proxy(proxy);
  }
  let fallback_client = fallback_builder.build().ok()?;
  if let Ok(resp) = fallback_client
    .get("https://api.ipify.org?format=json")
    .send()
    .await
  {
    if resp.status().is_success() {
      if let Ok(val) = resp.json::<serde_json::Value>().await {
        if let Some(ip) = val
          .get("ip")
          .and_then(|v| v.as_str())
          .map(str::trim)
          .filter(|s| !s.is_empty())
        {
          return Some((ip.to_string(), None));
        }
      }
    }
  }
  None
}

pub fn expand_proxy_pool_entries(raw_lines: &[String]) -> Result<Vec<String>, String> {
  let mut out = Vec::new();
  let mut seen = HashSet::new();
  for raw in raw_lines {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.starts_with('#') {
      continue;
    }
    if let Some((prefix, range_part)) = trimmed.rsplit_once(':') {
      let range_clean = range_part.trim_end_matches('/');
      if let Some((start_s, end_s)) = range_clean.split_once('-') {
        if !start_s.is_empty()
          && !end_s.is_empty()
          && start_s.bytes().all(|b| b.is_ascii_digit())
          && end_s.bytes().all(|b| b.is_ascii_digit())
        {
          let start_p: u16 = start_s
            .parse()
            .map_err(|_| format!("端口范围无效: {trimmed}"))?;
          let end_p: u16 = end_s
            .parse()
            .map_err(|_| format!("端口范围无效: {trimmed}"))?;
          if start_p == 0 || end_p < start_p || end_p - start_p > 100 {
            return Err(format!("端口范围无效或跨度过大(最多100个): {trimmed}"));
          }
          for port in start_p..=end_p {
            let candidate = format!("{prefix}:{port}");
            let parsed = parse_account_proxy(&candidate)?
              .ok_or_else(|| format!("代理地址无效: {candidate}"))?;
            let normalized = format_account_proxy(&parsed);
            if seen.insert(normalized.clone()) {
              out.push(normalized);
            }
          }
          continue;
        }
      }
    }
    let parsed = parse_account_proxy(trimmed)?.ok_or_else(|| format!("代理地址无效: {trimmed}"))?;
    let normalized = format_account_proxy(&parsed);
    if seen.insert(normalized.clone()) {
      out.push(normalized);
    }
  }
  if out.is_empty() {
    return Err("请至少输入一条有效代理地址".to_string());
  }
  Ok(out)
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn parses_manual_proxy_forms_and_templates() {
    assert_eq!(
      format_account_proxy(
        &parse_account_proxy("socket5://alice:p%40ss@127.0.0.1:1080")
          .unwrap()
          .unwrap()
      ),
      "socks5://alice:p%40ss@127.0.0.1:1080"
    );
    assert_eq!(
      format_account_proxy(
        &parse_account_proxy("127.0.0.1:7890:user:pass")
          .unwrap()
          .unwrap()
      ),
      "http://user:pass@127.0.0.1:7890"
    );
    let resolved = resolve_proxy_url_template_with_session(
      "socks5://u-{session}-{account}:p@proxy.example.com:1000",
      "muse",
      "12345678-1234-1234-1234-123456789abc",
      Some("Main Account"),
      Some("nonce123"),
      false,
    );
    assert_eq!(
      resolved,
      "socks5://u-nonce123-muse.12345678:p@proxy.example.com:1000"
    );
  }

  #[test]
  fn expands_port_ranges_and_deduplicates() {
    let entries = expand_proxy_pool_entries(&[
      "http://127.0.0.1:17891-17893".to_string(),
      "http://127.0.0.1:17892".to_string(),
    ])
    .unwrap();
    assert_eq!(entries.len(), 3);
  }
}
