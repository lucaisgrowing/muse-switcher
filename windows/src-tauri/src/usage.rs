use crate::models::{
  now_ms, ByokModelDayUsage, MuseAccountDayUsage, UsageDayBucket, UsageHourBucket, UsageLedger,
};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Copy, Default)]
pub struct ExternalApiUsage {
  pub input_tokens: u64,
  pub output_tokens: u64,
  pub total_tokens: u64,
  pub exact: bool,
}

pub fn estimate_tokens(text: &str) -> u64 {
  let trimmed = text.trim();
  if trimmed.is_empty() {
    return 0;
  }
  let mut cjk: f64 = 0.0;
  let mut other: f64 = 0.0;
  for ch in trimmed.chars() {
    let v = ch as u32;
    if (0x4E00..=0x9FFF).contains(&v)
      || (0x3400..=0x4DBF).contains(&v)
      || (0x3000..=0x303F).contains(&v)
      || (0xFF00..=0xFFEF).contains(&v)
      || (0x3040..=0x30FF).contains(&v)
      || (0xAC00..=0xD7AF).contains(&v)
    {
      cjk += 1.0;
    } else {
      other += 1.0;
    }
  }
  ((cjk * 0.75 + other * 0.25).ceil() as u64).max(1)
}

/// Howard Hinnant's civil-from-days algorithm (UTC+0 fallback, consistent YYYY-MM-DD).
fn date_key_from_unix_secs(secs: i64) -> String {
  let z = secs.div_euclid(86_400) + 719_468;
  let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
  let doe = (z - era * 146_097) as u64;
  let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
  let y = yoe as i64 + era * 400;
  let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
  let mp = (5 * doy + 2) / 153;
  let d = doy - (153 * mp + 2) / 5 + 1;
  let m = if mp < 10 { mp + 3 } else { mp - 9 };
  let year = if m <= 2 { y + 1 } else { y };
  format!("{:04}-{:02}-{:02}", year, m, d)
}

fn today_date_key() -> String {
  let secs = SystemTime::now()
    .duration_since(UNIX_EPOCH)
    .map(|d| d.as_secs() as i64)
    .unwrap_or(0);
  date_key_from_unix_secs(secs)
}

fn current_hour_start_ms() -> i64 {
  let ms = now_ms();
  (ms / 3_600_000) * 3_600_000
}

pub struct UsageTracker {
  file_path: PathBuf,
  ledger: Mutex<UsageLedger>,
}

impl UsageTracker {
  pub fn new(user_data_dir: &Path) -> Self {
    let file_path = user_data_dir.join("usage-ledger.json");
    let ledger = fs::read_to_string(&file_path)
      .ok()
      .and_then(|s| serde_json::from_str::<UsageLedger>(&s).ok())
      .unwrap_or_default();
    Self {
      file_path,
      ledger: Mutex::new(ledger),
    }
  }

  fn ensure_today_idx(ledger: &mut UsageLedger) -> usize {
    let key = today_date_key();
    if let Some(pos) = ledger.days.iter().position(|d| d.date == key) {
      return pos;
    }
    ledger.days.push(UsageDayBucket {
      date: key.clone(),
      muse_accounts: HashMap::new(),
      byok_models: HashMap::new(),
    });
    if ledger.days.len() > 365 {
      ledger.days.sort_by(|a, b| a.date.cmp(&b.date));
      let drain = ledger.days.len() - 365;
      ledger.days.drain(0..drain);
    }
    ledger.days.iter().position(|d| d.date == key).unwrap_or(0)
  }

  fn ensure_current_hour_idx(ledger: &mut UsageLedger) -> usize {
    let hour_start = current_hour_start_ms();
    if let Some(pos) = ledger.hours.iter().position(|h| h.hour_start_ms == hour_start) {
      return pos;
    }
    ledger.hours.push(UsageHourBucket {
      hour_start_ms: hour_start,
      muse_accounts: HashMap::new(),
      byok_models: HashMap::new(),
    });
    if ledger.hours.len() > 168 {
      ledger.hours.sort_by_key(|h| h.hour_start_ms);
      let drain = ledger.hours.len() - 168;
      ledger.hours.drain(0..drain);
    }
    ledger
      .hours
      .iter()
      .position(|h| h.hour_start_ms == hour_start)
      .unwrap_or(0)
  }

  fn persist(&self, ledger: &mut UsageLedger) {
    ledger.updated_at_ms = now_ms();
    if let Ok(raw) = serde_json::to_string_pretty(ledger) {
      if let Some(parent) = self.file_path.parent() {
        let _ = fs::create_dir_all(parent);
      }
      let tmp = self.file_path.with_extension("json.tmp");
      if fs::write(&tmp, raw).is_ok() {
        if fs::rename(&tmp, &self.file_path).is_err() {
          let _ = fs::remove_file(&self.file_path);
          let _ = fs::rename(&tmp, &self.file_path);
        }
      }
    }
  }

  pub fn snapshot(&self) -> UsageLedger {
    self
      .ledger
      .lock()
      .map(|g| g.clone())
      .unwrap_or_default()
  }

  pub fn record_muse_quota(&self, account_id: &str, alias: &str, used_percent: i64) -> bool {
    let clamped = used_percent.clamp(0, 100);
    let Ok(mut ledger) = self.ledger.lock() else {
      return false;
    };
    let idx = Self::ensure_today_idx(&mut ledger);
    let mut changed = false;
    let mut quota_delta: i64 = 0;
    {
      let rec = ledger.days[idx]
        .muse_accounts
        .entry(account_id.to_string())
        .or_insert_with(|| MuseAccountDayUsage {
          account_id: account_id.to_string(),
          alias: alias.to_string(),
          turns: 0,
          estimated_input_tokens: 0,
          estimated_output_tokens: 0,
          quota_delta_percent: 0,
          last_seen_used_percent: None,
        });
      if !alias.is_empty() {
        rec.alias = alias.to_string();
      }
      if let Some(prev) = rec.last_seen_used_percent {
        if clamped > prev {
          quota_delta = clamped - prev;
          rec.quota_delta_percent += quota_delta;
          changed = true;
        }
        if clamped != prev {
          rec.last_seen_used_percent = Some(clamped);
          changed = true;
        }
      } else {
        rec.last_seen_used_percent = Some(clamped);
        changed = true;
      }
    }
    if quota_delta > 0 {
      let h_idx = Self::ensure_current_hour_idx(&mut ledger);
      let h_rec = ledger.hours[h_idx]
        .muse_accounts
        .entry(account_id.to_string())
        .or_insert_with(|| MuseAccountDayUsage {
          account_id: account_id.to_string(),
          alias: alias.to_string(),
          turns: 0,
          estimated_input_tokens: 0,
          estimated_output_tokens: 0,
          quota_delta_percent: 0,
          last_seen_used_percent: Some(clamped),
        });
      if !alias.is_empty() {
        h_rec.alias = alias.to_string();
      }
      h_rec.quota_delta_percent += quota_delta;
      h_rec.last_seen_used_percent = Some(clamped);
    }
    if changed {
      self.persist(&mut ledger);
    }
    changed
  }

  pub fn record_muse_turn(
    &self,
    account_id: &str,
    alias: &str,
    input_text: &str,
    output_text: &str,
  ) {
    let in_tok = estimate_tokens(input_text);
    let out_tok = estimate_tokens(output_text);
    if in_tok == 0 && out_tok == 0 {
      return;
    }
    let Ok(mut ledger) = self.ledger.lock() else {
      return;
    };
    let idx = Self::ensure_today_idx(&mut ledger);
    let last_seen = {
      let rec = ledger.days[idx]
        .muse_accounts
        .entry(account_id.to_string())
        .or_insert_with(|| MuseAccountDayUsage {
          account_id: account_id.to_string(),
          alias: alias.to_string(),
          turns: 0,
          estimated_input_tokens: 0,
          estimated_output_tokens: 0,
          quota_delta_percent: 0,
          last_seen_used_percent: None,
        });
      if !alias.is_empty() {
        rec.alias = alias.to_string();
      }
      rec.turns += 1;
      rec.estimated_input_tokens += in_tok;
      rec.estimated_output_tokens += out_tok;
      rec.last_seen_used_percent
    };
    let h_idx = Self::ensure_current_hour_idx(&mut ledger);
    let h_rec = ledger.hours[h_idx]
      .muse_accounts
      .entry(account_id.to_string())
      .or_insert_with(|| MuseAccountDayUsage {
        account_id: account_id.to_string(),
        alias: alias.to_string(),
        turns: 0,
        estimated_input_tokens: 0,
        estimated_output_tokens: 0,
        quota_delta_percent: 0,
        last_seen_used_percent: last_seen,
      });
    if !alias.is_empty() {
      h_rec.alias = alias.to_string();
    }
    h_rec.turns += 1;
    h_rec.estimated_input_tokens += in_tok;
    h_rec.estimated_output_tokens += out_tok;
    self.persist(&mut ledger);
  }

  pub fn record_byok(
    &self,
    source: &str,
    provider_id: &str,
    provider_name: &str,
    model: &str,
    usage: ExternalApiUsage,
  ) {
    let clean_model = if model.trim().is_empty() {
      "default".to_string()
    } else {
      model.trim().to_string()
    };
    let key = format!("{}::{}::{}", source, provider_id, clean_model);
    let tot = usage.total_tokens.max(usage.input_tokens + usage.output_tokens);
    let Ok(mut ledger) = self.ledger.lock() else {
      return;
    };
    let idx = Self::ensure_today_idx(&mut ledger);
    {
      let rec = ledger.days[idx]
        .byok_models
        .entry(key.clone())
        .or_insert_with(|| ByokModelDayUsage {
          source: source.to_string(),
          provider_id: provider_id.to_string(),
          provider_name: if provider_name.is_empty() {
            provider_id.to_string()
          } else {
            provider_name.to_string()
          },
          model: clean_model.clone(),
          requests: 0,
          input_tokens: 0,
          output_tokens: 0,
          total_tokens: 0,
          exact_requests: 0,
        });
      if !provider_name.is_empty() {
        rec.provider_name = provider_name.to_string();
      }
      rec.requests += 1;
      rec.input_tokens += usage.input_tokens;
      rec.output_tokens += usage.output_tokens;
      rec.total_tokens += tot;
      if usage.exact {
        rec.exact_requests += 1;
      }
    }
    let h_idx = Self::ensure_current_hour_idx(&mut ledger);
    let h_rec = ledger.hours[h_idx]
      .byok_models
      .entry(key)
      .or_insert_with(|| ByokModelDayUsage {
        source: source.to_string(),
        provider_id: provider_id.to_string(),
        provider_name: if provider_name.is_empty() {
          provider_id.to_string()
        } else {
          provider_name.to_string()
        },
        model: clean_model,
        requests: 0,
        input_tokens: 0,
        output_tokens: 0,
        total_tokens: 0,
        exact_requests: 0,
      });
    if !provider_name.is_empty() {
      h_rec.provider_name = provider_name.to_string();
    }
    h_rec.requests += 1;
    h_rec.input_tokens += usage.input_tokens;
    h_rec.output_tokens += usage.output_tokens;
    h_rec.total_tokens += tot;
    if usage.exact {
      h_rec.exact_requests += 1;
    }
    self.persist(&mut ledger);
  }

  pub fn reset(&self, scope: &str) {
    let Ok(mut ledger) = self.ledger.lock() else {
      return;
    };
    match scope {
      "muse" => {
        for d in &mut ledger.days {
          d.muse_accounts.clear();
        }
        ledger
          .days
          .retain(|d| !d.muse_accounts.is_empty() || !d.byok_models.is_empty());
        for h in &mut ledger.hours {
          h.muse_accounts.clear();
        }
        ledger
          .hours
          .retain(|h| !h.muse_accounts.is_empty() || !h.byok_models.is_empty());
      }
      "byok" => {
        for d in &mut ledger.days {
          d.byok_models.clear();
        }
        ledger
          .days
          .retain(|d| !d.muse_accounts.is_empty() || !d.byok_models.is_empty());
        for h in &mut ledger.hours {
          h.byok_models.clear();
        }
        ledger
          .hours
          .retain(|h| !h.muse_accounts.is_empty() || !h.byok_models.is_empty());
      }
      _ => {
        ledger.days.clear();
        ledger.hours.clear();
      }
    }
    self.persist(&mut ledger);
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn estimate_tokens_matches_cjk_and_latin() {
    assert_eq!(estimate_tokens(""), 0);
    assert_eq!(estimate_tokens("hello world"), 3);
    assert_eq!(estimate_tokens("你好世界"), 3);
  }

  #[test]
  fn date_key_formats_known_epoch() {
    assert_eq!(date_key_from_unix_secs(0), "1970-01-01");
    assert_eq!(date_key_from_unix_secs(1_734_393_600), "2024-12-17");
  }

  #[test]
  fn records_hourly_buckets_alongside_daily() {
    let dir = std::env::temp_dir().join(format!("muse-usage-test-{}", now_ms()));
    let _ = fs::create_dir_all(&dir);
    let tracker = UsageTracker::new(&dir);
    tracker.record_muse_turn("acc1", "Alpha", "hello world", "你好世界");
    tracker.record_muse_quota("acc1", "Alpha", 10);
    tracker.record_muse_quota("acc1", "Alpha", 18);
    tracker.record_byok(
      "muse_code",
      "p1",
      "OpenRouter",
      "gpt-5",
      ExternalApiUsage {
        input_tokens: 120,
        output_tokens: 80,
        total_tokens: 200,
        exact: true,
      },
    );
    let snap = tracker.snapshot();
    assert_eq!(snap.hours.len(), 1);
    let h = &snap.hours[0];
    let acc = h.muse_accounts.get("acc1").unwrap();
    assert_eq!(acc.turns, 1);
    assert_eq!(acc.quota_delta_percent, 8);
    assert_eq!(acc.estimated_input_tokens, 3);
    assert_eq!(acc.estimated_output_tokens, 3);
    let byok = h.byok_models.get("muse_code::p1::gpt-5").unwrap();
    assert_eq!(byok.total_tokens, 200);
    tracker.reset("all");
    assert!(tracker.snapshot().hours.is_empty());
    let _ = fs::remove_dir_all(&dir);
  }
}
