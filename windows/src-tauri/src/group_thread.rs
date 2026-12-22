use serde_json::Value;
use url::Url;

pub fn is_muse_host(host: &str) -> bool {
  let h = host.trim().trim_end_matches('.').to_ascii_lowercase();
  h == "muse.ai" || h.ends_with(".muse.ai")
}

pub fn percent_decode_segment(raw: &str) -> String {
  let bytes = raw.as_bytes();
  let mut out = Vec::with_capacity(bytes.len());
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

pub fn is_placeholder_group_thread_id(id: &str) -> bool {
  matches!(
    id.trim().to_ascii_lowercase().as_str(),
    "new" | "new-chat" | "new_chat" | "create" | "draft" | "undefined" | "null"
  )
}

pub fn normalize_group_thread_url(raw: &str, patterns: &[String]) -> Option<String> {
  let url = Url::parse(raw.trim()).ok()?;
  if url.scheme() != "https" {
    return None;
  }
  let host = url.host_str()?.trim_end_matches('.').to_ascii_lowercase();
  if !is_muse_host(&host) {
    return None;
  }
  let path = url.path().trim_end_matches('/');
  if path.is_empty() {
    return None;
  }
  let matches_pattern = patterns.iter().any(|pattern| {
    let pat = pattern.trim();
    if pat.is_empty() {
      return false;
    }
    if pat.starts_with('/') {
      if pat.ends_with('/') {
        path.starts_with(pat) && path.len() > pat.len()
      } else {
        path.len() > pat.len() + 1
          && path.starts_with(pat)
          && path.as_bytes().get(pat.len()) == Some(&b'/')
      }
    } else if pat.contains('=') {
      url
        .query()
        .map(|q| q.split('&').any(|pair| pair.starts_with(pat) && pair.len() > pat.len()))
        .unwrap_or(false)
    } else {
      path.contains(pat)
    }
  });
  if !matches_pattern {
    return None;
  }
  let mut segments = path.split('/').filter(|seg| !seg.is_empty());
  let _prefix = segments.next();
  if let Some(id) = segments.next() {
    if is_placeholder_group_thread_id(&percent_decode_segment(id)) {
      return None;
    }
  }
  Some(format!("https://{host}{path}"))
}

pub fn group_thread_id_from_url(raw: &str) -> Option<String> {
  let url = Url::parse(raw.trim()).ok()?;
  if url.scheme() != "https" {
    return None;
  }
  let host = url.host_str()?.trim_end_matches('.').to_ascii_lowercase();
  if !is_muse_host(&host) {
    return None;
  }
  let mut segments = url.path().split('/').filter(|seg| !seg.is_empty());
  let prefix = segments.next()?;
  if !matches!(prefix, "c" | "chat" | "thread" | "s") {
    return None;
  }
  let id = percent_decode_segment(segments.next()?);
  if id.is_empty() || is_placeholder_group_thread_id(&id) {
    None
  } else {
    Some(id)
  }
}

pub fn group_thread_urls_same_thread(a: &str, b: &str) -> bool {
  match (group_thread_id_from_url(a), group_thread_id_from_url(b)) {
    (Some(left), Some(right)) => left == right,
    _ => false,
  }
}

pub fn normalize_muse_page_url(raw: &str) -> Option<String> {
  let url = Url::parse(raw.trim()).ok()?;
  if url.scheme() != "https" {
    return None;
  }
  let host = url.host_str()?.trim_end_matches('.').to_ascii_lowercase();
  if !is_muse_host(&host) {
    return None;
  }
  let path = if url.path().is_empty() { "/" } else { url.path() };
  Some(format!("https://{host}{path}"))
}

pub fn group_bound_thread_url_mismatch(current_url: &str, bound_thread_url: Option<&str>) -> bool {
  let Some(bound) = bound_thread_url else { return false };
  if let Some(bound_id) = group_thread_id_from_url(bound) {
    return group_thread_id_from_url(current_url).as_deref() != Some(bound_id.as_str());
  }
  let Some(bound_norm) = normalize_muse_page_url(bound) else { return false };
  match normalize_muse_page_url(current_url) {
    Some(current_norm) => current_norm.trim_end_matches('/') != bound_norm.trim_end_matches('/'),
    None => true,
  }
}

/// Select the best formal thread URL for binding capture.
/// When JS `location.href` is present and parses as a valid Muse page URL, it is
/// authoritative (both positive and negative evidence — e.g. `/thread/new` returns
/// `None` instead of falling back to a stale native `wv.url()`). Native `wv.url()`
/// is only used when JS href is missing or unparseable.
pub fn group_capture_thread_url(
  wv_url: &str,
  js_location_href: Option<&str>,
  _anchored: bool,
  patterns: &[String],
) -> Option<String> {
  if let Some(href) = js_location_href.map(str::trim).filter(|s| !s.is_empty()) {
    if normalize_muse_page_url(href).is_some() {
      return normalize_group_thread_url(href, patterns);
    }
  }
  normalize_group_thread_url(wv_url, patterns)
}

pub fn group_probe_thread_url(probe: &Value, patterns: &[String]) -> Option<String> {
  if let Some(url) = probe.get("url").and_then(|v| v.as_str()) {
    if let Some(norm) = normalize_group_thread_url(url, patterns) {
      return Some(norm);
    }
  }
  let pathname = probe.get("pathname").and_then(|v| v.as_str())?;
  if !pathname.starts_with('/') {
    return None;
  }
  normalize_group_thread_url(&format!("https://muse.ai{pathname}"), patterns)
}

/// Decide whether the current manually-parked formal thread is empty enough to adopt
/// as this member's dedicated group thread without creating another side chat.
pub fn can_adopt_current_empty_thread(probe: &Value, patterns: &[String]) -> Option<String> {
  let has_composer = probe.get("hasComposer").and_then(|v| v.as_bool()).unwrap_or(false);
  let composer_empty = probe.get("composerEmpty").and_then(|v| v.as_bool()).unwrap_or(false);
  let logged_out = probe.get("loggedOut").and_then(|v| v.as_bool()).unwrap_or(false);
  let page_error = probe.get("pageError").and_then(|v| v.as_bool()).unwrap_or(false);
  if !has_composer || !composer_empty || logged_out || page_error {
    return None;
  }
  let formal_url = group_probe_thread_url(probe, patterns)?;
  let msg_count = probe.get("messageNodeCount").and_then(|v| v.as_i64()).unwrap_or(0);
  if msg_count > 0 {
    return None;
  }
  let msg_list_len = probe.get("messageListTextLength").and_then(|v| v.as_i64()).unwrap_or(-1);
  let main_len = probe.get("mainTextLength").and_then(|v| v.as_i64()).unwrap_or(-1);
  let measured_len = if msg_list_len >= 0 { msg_list_len } else { main_len };
  // Reject unknown (-1) or non-empty (> 160 chars) threads so we never hijack an existing chat.
  if measured_len < 0 || measured_len > 160 {
    return None;
  }
  Some(formal_url)
}

#[allow(clippy::too_many_arguments)]
pub fn group_url_mismatch_blocked(
  manager_url_mismatch: bool,
  manager_url_match: bool,
  js_url_mismatch: bool,
  js_url_match: bool,
  anchor_trusted: bool,
  bound_thread_id: Option<&str>,
  current_thread_id: Option<&str>,
  stale_bound_recovery: bool,
) -> bool {
  if let (Some(bound), Some(current)) = (bound_thread_id, current_thread_id) {
    if !bound.is_empty() && !current.is_empty() && bound != current && !stale_bound_recovery {
      return true;
    }
  }
  !anchor_trusted
    && !manager_url_match
    && !js_url_match
    && (manager_url_mismatch || js_url_mismatch)
}

pub fn group_stale_bound_recovery(
  expected_new_thread: bool,
  bound_thread_id: Option<&str>,
  current_thread_id: Option<&str>,
  anchor_confirmed: bool,
  anchor_evidence: Option<&str>,
  bound_locked_or_sampled: bool,
) -> bool {
  if bound_locked_or_sampled || !expected_new_thread || !anchor_confirmed {
    return false;
  }
  if !matches!(anchor_evidence, Some("user_turn" | "end_marker")) {
    return false;
  }
  match (bound_thread_id, current_thread_id) {
    (Some(bound), Some(current)) => {
      !current.is_empty() && !is_placeholder_group_thread_id(current) && bound != current
    }
    _ => false,
  }
}

pub fn group_mismatch_preserved_done(_mismatch_ms: u128, _candidate_len: usize) -> bool {
  // Never finalize partial candidate text early during mismatch; wait for user
  // to return (foreground) or navigate back automatically (background).
  false
}

pub fn group_mismatch_action(
  is_foreground: bool,
  mismatch_ms: u128,
  return_attempts: u32,
  navigate_recovery_done: bool,
  has_candidate: bool,
) -> &'static str {
  if is_foreground {
    if has_candidate {
      return if mismatch_ms >= 180_000 {
        "error_foreground"
      } else {
        "preserve_candidate"
      };
    }
    if mismatch_ms >= 120_000 {
      "error_foreground"
    } else {
      "wait_foreground"
    }
  } else if navigate_recovery_done {
    if mismatch_ms >= 180_000 {
      "error_background"
    } else {
      "wait_background"
    }
  } else if return_attempts >= 4 && mismatch_ms >= 45_000 {
    "navigate_recover"
  } else if mismatch_ms >= 3_000 && return_attempts < 6 {
    "return"
  } else {
    "wait_background"
  }
}

#[allow(clippy::too_many_arguments)]
pub fn group_stalled_retry_action(
  strong_delivery: bool,
  anchor_confirmed: bool,
  strong_generating: bool,
  still_unsent: Option<bool>,
  composer_has_prompt: Option<bool>,
  candidate_length: u64,
  send_retries: u32,
  expected_new_thread: bool,
  new_thread_created: bool,
  status_sending: bool,
) -> &'static str {
  if candidate_length > 0 || strong_delivery {
    return "wait_generating";
  }
  let new_thread_missing = expected_new_thread && !new_thread_created;
  if status_sending && (new_thread_missing || !anchor_confirmed) {
    return if send_retries >= 3 { "error_still_unsent" } else { "retry_send" };
  }
  if anchor_confirmed && !new_thread_missing {
    return "wait_generating";
  }
  if still_unsent == Some(true) {
    return if send_retries >= 3 { "error_still_unsent" } else { "retry_send" };
  }
  if strong_generating || still_unsent == Some(false) || composer_has_prompt == Some(false) {
    "wait_generating"
  } else if send_retries >= 3 {
    "error_still_unsent"
  } else {
    "retry_send"
  }
}

pub fn group_sending_stall_action(
  strong_delivery: bool,
  status_sending: bool,
  sending_status_ms: u64,
  candidate_length: u64,
  assistant_turn_present: bool,
  network_active: bool,
  reconcile_done: bool,
) -> &'static str {
  if !strong_delivery
    || !status_sending
    || sending_status_ms < 45_000
    || candidate_length > 0
    || assistant_turn_present
    || network_active
  {
    return "wait_generating";
  }
  if reconcile_done {
    "error_sending_stall"
  } else {
    "reconcile_reload"
  }
}

#[cfg(test)]
mod tests {
  use super::*;
  use serde_json::json;

  fn muse_patterns() -> Vec<String> {
    vec!["/c/".into(), "/chat/".into(), "/thread/".into(), "/s/".into()]
  }

  #[test]
  fn rejects_home_and_placeholder_thread_urls() {
    let pats = muse_patterns();
    assert_eq!(normalize_group_thread_url("https://muse.ai/", &pats), None);
    assert_eq!(normalize_group_thread_url("https://muse.ai/thread/new", &pats), None);
    assert_eq!(normalize_group_thread_url("https://muse.ai/thread/NEW-CHAT", &pats), None);
    assert_eq!(normalize_group_thread_url("https://muse.ai/c/draft", &pats), None);
    assert_eq!(
      normalize_group_thread_url("https://muse.ai/thread/abc123?foo=1#top", &pats),
      Some("https://muse.ai/thread/abc123".into())
    );
    assert_eq!(group_thread_id_from_url("https://muse.ai/thread/new"), None);
    assert_eq!(
      group_thread_id_from_url("https://muse.ai/c/abc%20123"),
      Some("abc 123".into())
    );
  }

  #[test]
  fn thread_mismatch_matches_path_aliases_and_ignores_query() {
    assert!(!group_bound_thread_url_mismatch(
      "https://muse.ai/c/xyz99?from=sidebar#bottom",
      Some("https://muse.ai/thread/xyz99")
    ));
    assert!(group_bound_thread_url_mismatch(
      "https://muse.ai/thread/other11",
      Some("https://muse.ai/thread/xyz99")
    ));
    assert!(group_bound_thread_url_mismatch(
      "https://muse.ai/",
      Some("https://muse.ai/thread/xyz99")
    ));
  }

  #[test]
  fn capture_prefers_js_location_when_anchored_and_native_is_stale() {
    let pats = muse_patterns();
    // 1. JS formal thread + stale native -> JS
    assert_eq!(
      group_capture_thread_url(
        "https://muse.ai/",
        Some("https://muse.ai/thread/real42"),
        true,
        &pats
      ),
      Some("https://muse.ai/thread/real42".into())
    );
    // 2. JS placeholder + stale old native formal URL -> None (negative evidence)
    assert_eq!(
      group_capture_thread_url(
        "https://muse.ai/thread/old1",
        Some("https://muse.ai/thread/new"),
        true,
        &pats
      ),
      None
    );
    // 3. JS missing -> native fallback
    assert_eq!(
      group_capture_thread_url("https://muse.ai/thread/old1", None, true, &pats),
      Some("https://muse.ai/thread/old1".into())
    );
    // Mismatch with partial candidate in background must still recover instead of finalizing early
    assert!(!group_mismatch_preserved_done(60_000, 120));
    assert_eq!(group_mismatch_action(false, 4_000, 0, false, true), "return");
    assert_eq!(group_mismatch_action(true, 4_000, 0, false, true), "preserve_candidate");
    assert_eq!(group_mismatch_action(true, 180_000, 0, false, true), "error_foreground");
  }

  #[test]
  fn strict_streaming_lock_blocks_other_formal_thread() {
    assert!(group_url_mismatch_blocked(
      false,
      true,
      true,
      false,
      true,
      Some("bound1"),
      Some("other2"),
      false
    ));
    assert!(!group_url_mismatch_blocked(
      false,
      false,
      false,
      true,
      true,
      Some("bound1"),
      Some("bound1"),
      false
    ));
  }

  #[test]
  fn sending_stall_reconciles_only_after_45s_and_only_once() {
    assert_eq!(
      group_sending_stall_action(true, true, 44_999, 0, false, false, false),
      "wait_generating"
    );
    assert_eq!(
      group_sending_stall_action(true, true, 45_000, 0, false, false, false),
      "reconcile_reload"
    );
    assert_eq!(
      group_sending_stall_action(true, true, 45_000, 0, true, false, false),
      "wait_generating"
    );
    assert_eq!(
      group_sending_stall_action(true, true, 45_000, 0, false, true, false),
      "wait_generating"
    );
    assert_eq!(
      group_sending_stall_action(true, true, 45_000, 0, false, false, true),
      "error_sending_stall"
    );
  }

  #[test]
  fn adopts_only_empty_formal_threads() {
    let pats = muse_patterns();
    let empty_formal = json!({
      "hasComposer": true, "composerEmpty": true,
      "loggedOut": false, "pageError": false,
      "url": "https://muse.ai/thread/t1", "pathname": "/thread/t1",
      "messageNodeCount": 0, "messageListTextLength": -1, "mainTextLength": 12
    });
    assert_eq!(
      can_adopt_current_empty_thread(&empty_formal, &pats),
      Some("https://muse.ai/thread/t1".into())
    );
    let busy_formal = json!({
      "hasComposer": true, "composerEmpty": true,
      "loggedOut": false, "pageError": false,
      "url": "https://muse.ai/thread/t1", "pathname": "/thread/t1",
      "messageNodeCount": 2, "messageListTextLength": 10, "mainTextLength": 10
    });
    assert_eq!(can_adopt_current_empty_thread(&busy_formal, &pats), None);
    let placeholder = json!({
      "hasComposer": true, "composerEmpty": true,
      "loggedOut": false, "pageError": false,
      "url": "https://muse.ai/thread/new", "pathname": "/thread/new",
      "messageNodeCount": 0, "messageListTextLength": 0, "mainTextLength": 0
    });
    assert_eq!(can_adopt_current_empty_thread(&placeholder, &pats), None);
  }
}
