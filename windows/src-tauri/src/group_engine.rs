use crate::models::{
  now_ms, ExternalAgentRecord, GroupChatAttachment, GroupChatRecord, MemberKey, MuseAccountRecord,
  PluginRecord, PluginWebhookAction, SkillRecord,
};
use futures_util::StreamExt;
use serde_json::Value;
use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tokio::io::AsyncReadExt;
use tokio::process::Command;
use tokio::sync::Notify;

#[derive(Debug, Clone)]
pub struct EligibleMember {
  pub key: MemberKey,
  pub alias: String,
}

#[derive(Debug, Clone)]
pub struct ParsedMentions {
  pub keys: Vec<MemberKey>,
  pub channels: Vec<String>,
  pub mention_all: bool,
}

#[derive(Debug, Clone)]
pub struct AccountQuotaEval {
  pub depleted: bool,
  pub sticky_ok: bool,
  pub tier: i32,
  pub effective_used_percent: i32,
}

#[derive(Debug, Clone)]
pub struct BuiltGroupPrompt {
  pub system_prompt: String,
  pub user_prompt: String,
  pub combined_web_prompt: String,
}

pub fn evaluate_account_quota(acc: &MuseAccountRecord) -> AccountQuotaEval {
  if let Some(d) = &acc.quota_detail {
    if d.plan_value.contains("无限") {
      return AccountQuotaEval {
        depleted: false,
        sticky_ok: true,
        tier: 0,
        effective_used_percent: 0,
      };
    }
    if let Some(p) = d.plan_used_percent {
      if p < 100 {
        return AccountQuotaEval {
          depleted: false,
          sticky_ok: p <= 92,
          tier: 1,
          effective_used_percent: p,
        };
      }
      if let Some(e) = d.extra_used_percent {
        if e < 100 {
          return AccountQuotaEval {
            depleted: false,
            sticky_ok: e <= 95,
            tier: 2,
            effective_used_percent: e,
          };
        }
      }
      return AccountQuotaEval {
        depleted: true,
        sticky_ok: false,
        tier: 4,
        effective_used_percent: 100,
      };
    }
    return AccountQuotaEval {
      depleted: false,
      sticky_ok: true,
      tier: 3,
      effective_used_percent: 45,
    };
  }
  if let Some(pct) = acc.quota_percent {
    let used = (100 - pct).clamp(0, 100);
    return AccountQuotaEval {
      depleted: used >= 100,
      sticky_ok: used <= 92,
      tier: if used < 100 { 1 } else { 4 },
      effective_used_percent: used,
    };
  }
  AccountQuotaEval {
    depleted: false,
    sticky_ok: true,
    tier: 3,
    effective_used_percent: 50,
  }
}

pub fn parse_at_mentions(text: &str, eligible: &[EligibleMember]) -> ParsedMentions {
  let lower = text.to_lowercase();
  if lower.contains("@all") || text.contains("@全体") || text.contains("@所有人") {
    return ParsedMentions {
      keys: vec![],
      channels: vec![],
      mention_all: true,
    };
  }
  let mut keys = Vec::new();
  let mut channels = Vec::new();
  if lower.contains("@muse") {
    channels.push("muse".to_string());
  }
  for m in eligible {
    let needle = format!("@{}", m.alias.to_lowercase());
    if !m.alias.trim().is_empty() && lower.contains(&needle) && !keys.contains(&m.key) {
      keys.push(m.key.clone());
    }
  }
  ParsedMentions {
    keys,
    channels,
    mention_all: false,
  }
}

pub fn build_review_stage_instruction(
  stage: &str,
  draft_text: &str,
  draft_author: &str,
  critiques: &[(String, String)],
) -> String {
  match stage {
    "draft" => "你负责本轮【方案初稿】：请给出清晰、完整、结构化的第一版回答，便于其他成员评审。".into(),
    "critique" => format!(
      "你负责本轮【交叉评审】：以下是「{draft_author}」给出的初稿，请重点指出遗漏、事实错误、边界风险或更好的替代方案，并给出具体修改建议：\n---\n{}\n---",
      draft_text.chars().take(3200).collect::<String>()
    ),
    _ => {
      let mut block = format!(
        "你负责本轮【综合定稿】：请吸收初稿与所有评审意见，输出最终完整、可直接落地的定稿方案。\n【初稿 · {draft_author}】：\n{}\n",
        draft_text.chars().take(2400).collect::<String>()
      );
      for (author, txt) in critiques {
        block.push_str(&format!(
          "\n【评审 · {author}】：\n{}\n",
          txt.chars().take(1600).collect::<String>()
        ));
      }
      block
    }
  }
}

pub fn build_commander_stage_instruction(
  stage: &str,
  commander_alias: &str,
  peers: &[(String, String)],
  plan_text: &str,
  worker_alias: &str,
  worker_role: &str,
  worker_results: &[(String, String)],
) -> String {
  match stage {
    "dispatch" => {
      let roster = peers
        .iter()
        .enumerate()
        .map(|(idx, (alias, role))| {
          if role.trim().is_empty() {
            format!("{}. @{}", idx + 1, alias)
          } else {
            format!("{}. @{}（角色：{}）", idx + 1, alias, role.trim())
          }
        })
        .collect::<Vec<_>>()
        .join("\n");
      format!(
        "你担任本轮「总指挥官（{commander_alias}）」，负责拆解任务并派活给以下专家成员：\n{roster}\n请输出清晰的任务拆解与分工方案，明确每位成员 @成员名 的子任务目标、关注边界与交付要求，篇幅精炼可执行。"
      )
    }
    "execute" => {
      let role_suffix = if worker_role.trim().is_empty() {
        String::new()
      } else {
        format!("，角色：{}", worker_role.trim())
      };
      format!(
        "你正在执行总指挥官「{commander_alias}」分配的专家子任务（你是「{worker_alias}」{role_suffix}）。\n--- 指挥官分工方案 ---\n{}\n---\n请聚焦分配给你的子任务与专业视角，给出扎实、可验证的具体成果或分析，无需重复他人的部分。",
        plan_text.chars().take(3200).collect::<String>()
      )
    }
    _ => {
      let results_text = worker_results
        .iter()
        .map(|(author, content)| {
          format!(
            "【{author} 交付成果】\n{}",
            content.chars().take(2000).collect::<String>()
          )
        })
        .collect::<Vec<_>>()
        .join("\n\n");
      format!(
        "你是总指挥官「{commander_alias}」，现进入「汇总拍板」阶段。\n--- 你之前的分工方案 ---\n{}\n--- 各专家交付成果 ---\n{}\n---\n请整合所有专家交付内容，裁决分歧、补齐衔接，输出最终可执行的综合结论与行动清单。",
        plan_text.chars().take(1600).collect::<String>(),
        results_text.chars().take(4800).collect::<String>()
      )
    }
  }
}

pub fn build_discussion_round_instruction(
  round_index: usize,
  total_rounds: usize,
  member_alias: &str,
  prev_round_replies: &[(String, String)],
) -> String {
  let prev_summary = prev_round_replies
    .iter()
    .map(|(author, content)| {
      format!(
        "【{author}】\n{}",
        content.chars().take(1500).collect::<String>()
      )
    })
    .collect::<Vec<_>>()
    .join("\n\n");
  let tail = if round_index >= total_rounds {
    "这是最后一轮：请直接针对分歧点收敛共识，给出你修正后的最终核心立场与落地建议（不要重复客套）。"
  } else {
    "请直接回应其他成员的观点：指出你认同/质疑的地方、补充关键遗漏，推动讨论向可执行结论收敛。"
  };
  format!(
    "当前进入多轮托管讨论第 {round_index}/{total_rounds} 轮（你是「{member_alias}」）。以下是上一轮各成员的观点：\n---\n{}\n---\n{tail}",
    prev_summary.chars().take(4200).collect::<String>()
  )
}

pub fn is_valid_group_image_data_url(raw: &str) -> bool {
  let s = raw.trim();
  if s.len() < 32 || s.len() > 6_000_000 {
    return false;
  }
  let lower = s.get(..32).unwrap_or("").to_ascii_lowercase();
  lower.starts_with("data:image/png;base64,")
    || lower.starts_with("data:image/jpeg;base64,")
    || lower.starts_with("data:image/jpg;base64,")
    || lower.starts_with("data:image/webp;base64,")
    || lower.starts_with("data:image/gif;base64,")
}

pub fn build_group_member_prompt(
  group: &GroupChatRecord,
  member_key: &MemberKey,
  member_alias: &str,
  eligible: &[EligibleMember],
  raw_user_content: &str,
  stage_instruction: Option<&str>,
  include_knowledge: bool,
  hop_depth: i32,
) -> BuiltGroupPrompt {
  let mut sys_parts: Vec<String> = Vec::new();
  if let Some(role) = group
    .member_roles
    .iter()
    .find(|r| &r.member == member_key)
    .map(|r| r.role.trim())
    .filter(|r| !r.is_empty())
  {
    sys_parts.push(format!("[你的角色定位]\n{role}"));
  }
  if include_knowledge {
    if !group.shared_context.trim().is_empty() {
      sys_parts.push(format!(
        "[群聊共享上下文]\n{}",
        group.shared_context.trim().chars().take(3600).collect::<String>()
      ));
    }
    let enabled_skills: Vec<String> = group
      .shared_skills
      .iter()
      .filter(|s| s.enabled && !s.content.trim().is_empty())
      .map(|s| format!("### {}\n{}", s.name, s.content.trim()))
      .collect();
    if !enabled_skills.is_empty() {
      sys_parts.push(format!("[已启用共享技能]\n{}", enabled_skills.join("\n\n")));
    }
  }
  if group.workflow_mode == "a2a_relay" && hop_depth < group.max_relay_hops {
    let peers: Vec<String> = eligible
      .iter()
      .filter(|m| &m.key != member_key)
      .map(|m| format!("@{}", m.alias))
      .collect();
    if !peers.is_empty() {
      sys_parts.push(format!(
        "[A2A 协作接力]\n你是群聊成员「{member_alias}」。如需把下一步交给其他成员处理，可在回复末尾 @对应成员（可选：{}）。",
        peers.join(" ")
      ));
    }
  }

  let system_prompt = sys_parts.join("\n\n");
  let mut user_parts = Vec::new();
  if let Some(st) = stage_instruction {
    if !st.trim().is_empty() {
      user_parts.push(format!("[阶段要求]\n{}", st.trim()));
    }
  }
  user_parts.push(format!("[当前问题]\n{}", raw_user_content.trim()));
  let user_prompt = user_parts.join("\n\n");

  let mut web_parts = Vec::new();
  if !system_prompt.is_empty() {
    web_parts.push(system_prompt.clone());
  }
  web_parts.push(user_prompt.clone());
  web_parts.push("（请直接回答「当前问题」，不要复述上方方括号标题）".into());

  BuiltGroupPrompt {
    system_prompt,
    user_prompt,
    combined_web_prompt: web_parts.join("\n\n"),
  }
}

pub fn summarize_latest_round(group: &GroupChatRecord) -> Option<String> {
  let last_user_idx = group.messages.iter().rposition(|m| m.role == "user")?;
  let q = group.messages[last_user_idx].content.trim();
  let replies: Vec<String> = group.messages[last_user_idx + 1..]
    .iter()
    .filter(|m| m.role == "assistant" && m.status == "done" && !m.content.trim().is_empty())
    .map(|m| {
      format!(
        "- **{}**：{}",
        m.sender_name,
        m.content.trim().chars().take(480).collect::<String>()
      )
    })
    .collect();
  if replies.is_empty() {
    return None;
  }
  Some(format!("### 话题：{q}\n{}", replies.join("\n")))
}

pub async fn execute_openai_api_turn<F>(
  agent: &ExternalAgentRecord,
  system_prompt: &str,
  user_prompt: &str,
  attachments: &[GroupChatAttachment],
  cancel: &Arc<AtomicBool>,
  cancel_notify: &Arc<Notify>,
  mut on_partial: F,
) -> Result<(String, crate::usage::ExternalApiUsage), String>
where
  F: FnMut(String),
{
  if cancel.load(Ordering::SeqCst) {
    return Err("__CANCELLED__".into());
  }
  let base = agent
    .base_url
    .as_deref()
    .unwrap_or("https://api.openai.com/v1")
    .trim()
    .trim_end_matches('/');
  let endpoint = if base.ends_with("/chat/completions") {
    base.to_string()
  } else {
    format!("{base}/chat/completions")
  };
  let model = agent
    .model
    .as_deref()
    .unwrap_or("gpt-4o-mini")
    .trim();
  let mut messages = Vec::new();
  if !system_prompt.trim().is_empty() {
    messages.push(serde_json::json!({ "role": "system", "content": system_prompt }));
  }
  let valid_atts: Vec<&GroupChatAttachment> = attachments
    .iter()
    .filter(|a| is_valid_group_image_data_url(&a.data_url))
    .take(4)
    .collect();
  if valid_atts.is_empty() {
    messages.push(serde_json::json!({ "role": "user", "content": user_prompt }));
  } else {
    let mut parts = vec![serde_json::json!({ "type": "text", "text": user_prompt })];
    for att in valid_atts {
      parts.push(serde_json::json!({
        "type": "image_url",
        "image_url": { "url": att.data_url }
      }));
    }
    messages.push(serde_json::json!({ "role": "user", "content": parts }));
  }
  let body = serde_json::json!({
    "model": model,
    "messages": messages,
    "stream": true,
    "stream_options": { "include_usage": true }
  });
  let client = reqwest::Client::builder()
    .timeout(Duration::from_secs(120))
    .build()
    .map_err(|e| e.to_string())?;
  let build_req = |payload: &Value| {
    let mut r = client.post(&endpoint).json(payload);
    if let Some(key) = &agent.api_key {
      if !key.trim().is_empty() {
        r = r.bearer_auth(key.trim());
      }
    }
    r
  };
  let mut resp = tokio::select! {
    _ = cancel_notify.notified() => return Err("__CANCELLED__".into()),
    r = build_req(&body).send() => r.map_err(|e| format!("API 请求失败：{e}"))?,
  };
  if cancel.load(Ordering::SeqCst) {
    return Err("__CANCELLED__".into());
  }
  if resp.status().as_u16() == 400 {
    let txt = resp.text().await.unwrap_or_default();
    if txt.to_ascii_lowercase().contains("stream_options") {
      let fallback = serde_json::json!({
        "model": model,
        "messages": messages,
        "stream": true
      });
      resp = tokio::select! {
        _ = cancel_notify.notified() => return Err("__CANCELLED__".into()),
        r = build_req(&fallback).send() => r.map_err(|e| format!("API 重试失败：{e}"))?,
      };
    } else {
      return Err(format!(
        "API 返回 HTTP 400：{}",
        txt.chars().take(180).collect::<String>()
      ));
    }
  }
  if !resp.status().is_success() {
    let code = resp.status().as_u16();
    let txt = resp.text().await.unwrap_or_default();
    return Err(format!(
      "API 返回 HTTP {code}：{}",
      txt.chars().take(180).collect::<String>()
    ));
  }

  let mut full = String::new();
  let mut buf = String::new();
  let mut exact_in: u64 = 0;
  let mut exact_out: u64 = 0;
  let mut exact_tot: u64 = 0;
  let mut saw_exact = false;
  let mut stream = resp.bytes_stream();
  loop {
    if cancel.load(Ordering::SeqCst) {
      return Err("__CANCELLED__".into());
    }
    let next_chunk = tokio::select! {
      _ = cancel_notify.notified() => return Err("__CANCELLED__".into()),
      item = stream.next() => item,
    };
    let Some(chunk) = next_chunk else { break; };
    let bytes = chunk.map_err(|e| e.to_string())?;
    buf.push_str(&String::from_utf8_lossy(&bytes));
    while let Some(pos) = buf.find('\n') {
      let line = buf[..pos].trim().to_string();
      buf = buf[pos + 1..].to_string();
      if let Some(data) = line.strip_prefix("data:") {
        let d = data.trim();
        if d == "[DONE]" || d.is_empty() {
          continue;
        }
        if let Ok(val) = serde_json::from_str::<Value>(d) {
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
            full.push_str(delta);
            on_partial(full.clone());
          }
        }
      }
    }
  }
  if full.trim().is_empty() {
    return Err("API 未返回有效文本内容".into());
  }
  let usage = if saw_exact {
    crate::usage::ExternalApiUsage {
      input_tokens: exact_in,
      output_tokens: exact_out,
      total_tokens: exact_tot,
      exact: true,
    }
  } else {
    let ei = crate::usage::estimate_tokens(&format!("{system_prompt}\n{user_prompt}"));
    let eo = crate::usage::estimate_tokens(&full);
    crate::usage::ExternalApiUsage {
      input_tokens: ei,
      output_tokens: eo,
      total_tokens: ei + eo,
      exact: false,
    }
  };
  Ok((full, usage))
}

pub async fn execute_local_cli_turn<F>(
  agent: &ExternalAgentRecord,
  full_prompt: &str,
  cancel: &Arc<AtomicBool>,
  cancel_notify: &Arc<Notify>,
  mut on_partial: F,
) -> Result<String, String>
where
  F: FnMut(String),
{
  if cancel.load(Ordering::SeqCst) {
    return Err("__CANCELLED__".into());
  }
  let cmd_name = agent
    .command
    .as_deref()
    .map(str::trim)
    .filter(|s| !s.is_empty())
    .ok_or_else(|| "未配置本地 CLI 命令".to_string())?;
  let mut args: Vec<String> = Vec::new();
  let mut substituted = false;
  for a in &agent.args {
    if a.contains("{{prompt}}") {
      args.push(a.replace("{{prompt}}", full_prompt));
      substituted = true;
    } else if a.contains("{prompt}") {
      args.push(a.replace("{prompt}", full_prompt));
      substituted = true;
    } else {
      args.push(a.clone());
    }
  }
  if !substituted {
    if full_prompt.starts_with('-') && !args.iter().any(|a| a == "--") {
      args.push("--".to_string());
    }
    args.push(full_prompt.to_string());
  }
  let mut cmd = Command::new(cmd_name);
  cmd.kill_on_drop(true);
  cmd.args(&args);
  if let Some(wd) = &agent.workdir {
    if !wd.trim().is_empty() {
      cmd.current_dir(wd.trim());
    }
  }
  let mut child = cmd
    .stdout(std::process::Stdio::piped())
    .stderr(std::process::Stdio::piped())
    .spawn()
    .map_err(|e| format!("启动 CLI 失败：{e}"))?;

  // Drain stdout & stderr concurrently so large CLI output never deadlocks the OS pipe buffer
  async fn drain_capped<R: tokio::io::AsyncRead + Unpin>(mut reader: R, cap: usize) -> Vec<u8> {
    let mut out = Vec::new();
    let mut chunk = [0u8; 8192];
    loop {
      match reader.read(&mut chunk).await {
        Ok(0) | Err(_) => break,
        Ok(n) => {
          if out.len() < cap {
            let take = n.min(cap - out.len());
            out.extend_from_slice(&chunk[..take]);
          }
        }
      }
    }
    out
  }

  let stdout_handle = child.stdout.take().map(|r| tokio::spawn(drain_capped(r, 4 * 1024 * 1024)));
  let stderr_handle = child.stderr.take().map(|r| tokio::spawn(drain_capped(r, 64 * 1024)));

  let status = tokio::select! {
    _ = cancel_notify.notified() => {
      let _ = child.kill().await;
      if let Some(h) = stdout_handle { h.abort(); }
      if let Some(h) = stderr_handle { h.abort(); }
      return Err("__CANCELLED__".into());
    }
    _ = tokio::time::sleep(Duration::from_secs(120)) => {
      let _ = child.kill().await;
      if let Some(h) = stdout_handle { h.abort(); }
      if let Some(h) = stderr_handle { h.abort(); }
      return Err("本地 CLI 执行超时".into());
    }
    res = child.wait() => res.map_err(|e| format!("等待 CLI 失败：{e}"))?,
  };

  if cancel.load(Ordering::SeqCst) {
    return Err("__CANCELLED__".into());
  }

  let out_bytes = match stdout_handle {
    Some(h) => h.await.unwrap_or_default(),
    None => Vec::new(),
  };
  let err_bytes = match stderr_handle {
    Some(h) => h.await.unwrap_or_default(),
    None => Vec::new(),
  };
  let stdout = String::from_utf8_lossy(&out_bytes).trim().to_string();
  let stderr = String::from_utf8_lossy(&err_bytes).trim().to_string();
  if !status.success() && stdout.is_empty() {
    return Err(if stderr.is_empty() {
      format!("CLI 退出码 {:?}", status.code())
    } else {
      stderr
    });
  }
  on_partial(stdout.clone());
  Ok(stdout)
}

fn is_forbidden_webhook_ip(ip: std::net::IpAddr) -> bool {
  match ip {
    std::net::IpAddr::V4(v4) => {
      let o = v4.octets();
      o[0] == 0 // 0.0.0.0/8 "this network"
        || v4.is_private()
        || v4.is_loopback()
        || v4.is_link_local()
        || v4.is_broadcast()
        || v4.is_unspecified()
        || v4.is_multicast()
        || (o[0] == 100 && (o[1] & 0b1100_0000) == 64) // CGNAT 100.64.0.0/10
        || (o[0] == 169 && o[1] == 254) // cloud metadata 169.254.0.0/16
        || (o[0] == 198 && (o[1] == 18 || o[1] == 19)) // benchmark 198.18.0.0/15
        || o[0] >= 224 // multicast & reserved
    }
    std::net::IpAddr::V6(v6) => {
      let seg = v6.segments();
      let nat64_v4 = if seg[0] == 0x0064 && seg[1] == 0xff9b && seg[2] == 0 && seg[3] == 0 && seg[4] == 0 && seg[5] == 0 {
        let hi = seg[6].to_be_bytes();
        let lo = seg[7].to_be_bytes();
        Some(std::net::Ipv4Addr::new(hi[0], hi[1], lo[0], lo[1]))
      } else {
        None
      };
      v6.is_loopback()
        || v6.is_unspecified()
        || v6.is_multicast()
        || (seg[0] & 0xfe00) == 0xfc00 // fc00::/7 unique local
        || (seg[0] & 0xffc0) == 0xfe80 // fe80::/10 link-local
        || v6.to_ipv4().map(|v4| is_forbidden_webhook_ip(std::net::IpAddr::V4(v4))).unwrap_or(false)
        || nat64_v4.map(|v4| is_forbidden_webhook_ip(std::net::IpAddr::V4(v4))).unwrap_or(false)
    }
  }
}

async fn validate_webhook_url_safe(raw: &str) -> Result<(url::Url, Option<(String, std::net::SocketAddr)>), String> {
  let mut parsed = url::Url::parse(raw.trim()).map_err(|_| "Webhook URL 格式无效".to_string())?;
  if parsed.scheme() != "https" {
    return Err("为防止 SSRF，Webhook 仅允许公网 HTTPS 地址".into());
  }
  let raw_host = parsed
    .host_str()
    .map(|h| h.to_ascii_lowercase())
    .filter(|h| !h.is_empty())
    .ok_or_else(|| "Webhook 缺少主机名".to_string())?;
  let host = raw_host.trim_end_matches('.').to_string();
  if host.is_empty()
    || host == "localhost"
    || host.ends_with(".localhost")
    || host.ends_with(".local")
    || host.ends_with(".internal")
    || host == "metadata.google.internal"
  {
    return Err("禁止访问本机或内网/云元数据 Webhook 地址".into());
  }
  // Normalize trailing dots so reqwest's `.resolve(host, sa)` matches `safe_url` verbatim
  if raw_host != host {
    parsed.set_host(Some(&host)).map_err(|_| "Webhook 主机名无效".to_string())?;
  }
  let mut pinned: Option<(String, std::net::SocketAddr)> = None;
  if let Ok(ip) = host.trim_matches(|c| c == '[' || c == ']').parse::<std::net::IpAddr>() {
    if is_forbidden_webhook_ip(ip) {
      return Err("禁止访问私网、回环或云元数据 IP 地址".into());
    }
  } else {
    let port = parsed.port_or_known_default().unwrap_or(443);
    let addrs = tokio::net::lookup_host((host.as_str(), port))
      .await
      .map_err(|e| format!("Webhook 域名解析失败：{e}"))?;
    let mut first_safe: Option<std::net::SocketAddr> = None;
    for sa in addrs {
      if is_forbidden_webhook_ip(sa.ip()) {
        return Err("Webhook 域名解析到内网或云元数据地址，已拦截".into());
      }
      if first_safe.is_none() {
        first_safe = Some(sa);
      }
    }
    let Some(sa) = first_safe else {
      return Err("Webhook 域名未解析到有效地址".into());
    };
    pinned = Some((host.clone(), sa));
  }
  Ok((parsed, pinned))
}

fn escape_json_str_inner(s: &str) -> String {
  match serde_json::to_string(s) {
    Ok(quoted) if quoted.len() >= 2 => quoted[1..quoted.len() - 1].to_string(),
    _ => s.replace('\\', "\\\\").replace('"', "\\\"").replace('\n', "\\n").replace('\r', "\\r"),
  }
}

pub async fn execute_plugin_webhook(
  action: &PluginWebhookAction,
  input: &str,
  account: &str,
  url_str: &str,
) -> Result<String, String> {
  let (safe_url, pinned) = validate_webhook_url_safe(&action.url).await?;
  let mut client_builder = reqwest::Client::builder()
    .timeout(Duration::from_secs(20))
    .no_proxy()
    .redirect(reqwest::redirect::Policy::none());
  if let Some((ref h, sa)) = pinned {
    client_builder = client_builder.resolve(h, sa);
  }
  let client = client_builder
    .build()
    .map_err(|e| e.to_string())?;
  let method = reqwest::Method::from_bytes(action.method.to_uppercase().as_bytes())
    .unwrap_or(reqwest::Method::POST);
  let mut req = client.request(method, safe_url);
  if let Some(hdrs) = &action.headers {
    for (k, v) in hdrs {
      req = req.header(k, v);
    }
  }
  if let Some(tpl) = &action.body_template {
    let rendered = tpl
      .replace("{{input}}", &escape_json_str_inner(input))
      .replace("{{account}}", &escape_json_str_inner(account))
      .replace("{{url}}", &escape_json_str_inner(url_str));
    req = req
      .header("Content-Type", "application/json")
      .body(rendered);
  }
  let resp = req.send().await.map_err(|e| format!("Webhook 请求失败：{e}"))?;
  if resp.status().is_redirection() {
    return Err(format!("Webhook 返回重定向（HTTP {}），出于安全策略禁止自动跟随", resp.status().as_u16()));
  }
  let txt = resp.text().await.unwrap_or_default();
  Ok(txt)
}

pub fn slugify_skill_name(raw: &str) -> String {
  let out: String = raw
    .trim()
    .to_lowercase()
    .chars()
    .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else { '-' })
    .collect();
  let trimmed = out.trim_matches('-').to_string();
  if trimmed.is_empty() {
    format!("skill-{}", &uuid::Uuid::new_v4().to_string()[..6])
  } else {
    trimmed
  }
}

pub fn parse_skill_markdown(
  raw: &str,
  fallback_name: &str,
  source_path: Option<String>,
) -> SkillRecord {
  let mut name = fallback_name.to_string();
  let mut description = String::new();
  let mut category = "自定义".to_string();
  let mut scope = "global".to_string();
  let mut body = raw.trim().to_string();

  if let Some(rest) = raw.trim_start().strip_prefix("---") {
    if let Some(end) = rest.find("\n---") {
      let fm = &rest[..end];
      body = rest[end + 4..].trim().to_string();
      for line in fm.lines() {
        if let Some((k, v)) = line.split_once(':') {
          let val = v.trim().trim_matches('"').trim_matches('\'').to_string();
          match k.trim().to_lowercase().as_str() {
            "name" | "title" if !val.is_empty() => name = val,
            "description" => description = val,
            "category" if !val.is_empty() => category = val,
            "scope" if !val.is_empty() => scope = val,
            _ => {}
          }
        }
      }
    }
  }
  SkillRecord {
    id: uuid::Uuid::new_v4().to_string(),
    slug: slugify_skill_name(&name),
    name,
    description,
    category,
    content: body,
    enabled: true,
    scope,
    source_path,
    plugin_id: None,
    updated_at_ms: now_ms(),
  }
}

pub fn serialize_skill_markdown(sk: &SkillRecord) -> String {
  format!(
    "---\nname: {}\ndescription: {}\ncategory: {}\nscope: {}\n---\n\n{}\n",
    sk.name, sk.description, sk.category, sk.scope, sk.content
  )
}

pub fn scan_local_skills_directory(dir: &Path) -> Vec<SkillRecord> {
  let mut out = Vec::new();
  let Ok(entries) = fs::read_dir(dir) else {
    return out;
  };
  for entry in entries.flatten() {
    let p = entry.path();
    if p.is_file() && p.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("md")) {
      if let Ok(raw) = fs::read_to_string(&p) {
        let fb = p.file_stem().and_then(|s| s.to_str()).unwrap_or("skill");
        out.push(parse_skill_markdown(&raw, fb, Some(p.to_string_lossy().to_string())));
      }
    } else if p.is_dir() {
      let candidate = p.join("SKILL.md");
      if candidate.is_file() {
        if let Ok(raw) = fs::read_to_string(&candidate) {
          let fb = p.file_name().and_then(|s| s.to_str()).unwrap_or("skill");
          out.push(parse_skill_markdown(
            &raw,
            fb,
            Some(candidate.to_string_lossy().to_string()),
          ));
        }
      }
    }
  }
  out
}

pub fn validate_custom_plugin_manifest(raw: &str) -> Result<PluginRecord, String> {
  let mut pl: PluginRecord =
    serde_json::from_str(raw).map_err(|_| "插件清单 JSON 格式无效".to_string())?;
  if pl.id.trim().is_empty() || pl.name.trim().is_empty() {
    return Err("插件必须包含 id 与 name 字段".into());
  }
  pl.builtin = false;
  pl.updated_at_ms = now_ms();
  if let Some(whs) = &pl.webhooks {
    for w in whs {
      if !w.url.starts_with("https://")
        && !w.url.starts_with("http://127.0.0.1")
        && !w.url.starts_with("http://localhost")
      {
        return Err(format!("插件 Webhook「{}」仅允许 HTTPS 或 localhost", w.name));
      }
    }
  }
  Ok(pl)
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn commander_stage_instructions_include_roles_and_outputs() {
    let peers = vec![
      ("Claude".to_string(), "安全审计".to_string()),
      ("GPT".to_string(), "性能优化".to_string()),
    ];
    let dispatch = build_commander_stage_instruction("dispatch", "MuseLead", &peers, "", "", "", &[]);
    assert!(dispatch.contains("总指挥官（MuseLead）"));
    assert!(dispatch.contains("@Claude（角色：安全审计）"));
    assert!(dispatch.contains("@GPT（角色：性能优化）"));

    let exec = build_commander_stage_instruction("execute", "MuseLead", &peers, "Step 1: check XSS", "Claude", "安全审计", &[]);
    assert!(exec.contains("Step 1: check XSS"));
    assert!(exec.contains("Claude"));

    let synth = build_commander_stage_instruction(
      "synthesize",
      "MuseLead",
      &peers,
      "Step 1: check XSS",
      "",
      "",
      &[("Claude".into(), "Found 0 XSS".into())],
    );
    assert!(synth.contains("汇总拍板"));
    assert!(synth.contains("Found 0 XSS"));
  }

  #[test]
  fn discussion_round_instruction_marks_final_round() {
    let prev = vec![("Alice".to_string(), "Option A is faster".to_string())];
    let mid = build_discussion_round_instruction(2, 3, "Bob", &prev);
    assert!(mid.contains("第 2/3 轮"));
    assert!(mid.contains("Option A is faster"));
    assert!(!mid.contains("这是最后一轮"));

    let fin = build_discussion_round_instruction(3, 3, "Bob", &prev);
    assert!(fin.contains("第 3/3 轮"));
    assert!(fin.contains("这是最后一轮"));
  }

  #[test]
  fn validates_group_image_data_urls_strictly() {
    let valid = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    assert!(is_valid_group_image_data_url(valid));
    assert!(!is_valid_group_image_data_url("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="));
    assert!(!is_valid_group_image_data_url("javascript:alert(1)"));
    assert!(!is_valid_group_image_data_url("https://example.com/a.png"));
  }
}
