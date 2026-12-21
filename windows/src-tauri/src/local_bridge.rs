use crate::models::LocalBridgeConfig;
use serde_json::{json, Value};
use std::fs;
use std::io::Read;
use std::path::{Component, Path, PathBuf};

const MAX_READ_BYTES: usize = 128 * 1024;
const MAX_WRITE_BYTES: usize = 512 * 1024;
const MAX_OUTPUT_CHARS: usize = 32 * 1024;

fn strip_verbatim_prefix(p: &Path) -> PathBuf {
  let s = p.to_string_lossy();
  if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
    return PathBuf::from(format!(r"\\{rest}"));
  }
  if let Some(rest) = s.strip_prefix(r"\\?\") {
    return PathBuf::from(rest);
  }
  p.to_path_buf()
}

pub fn resolve_whitelisted_path(
  raw_path: &str,
  allowed_dirs: &[String],
  allow_non_existent_leaf: bool,
) -> Result<PathBuf, String> {
  let trimmed = raw_path.trim();
  if trimmed.is_empty() {
    return Err("路径不能为空".into());
  }
  let canonical_roots: Vec<PathBuf> = allowed_dirs
    .iter()
    .map(|d| d.trim())
    .filter(|d| !d.is_empty())
    .filter_map(|d| fs::canonicalize(d).ok())
    .filter(|p| p.is_dir())
    .collect();
  if canonical_roots.is_empty() {
    return Err("尚未配置有效的本机白名单目录，请先在「本机电脑桥接」中添加目录".into());
  }

  let input_path = Path::new(trimmed);
  let candidate = if input_path.exists() {
    fs::canonicalize(input_path).map_err(|e| format!("解析路径失败: {e}"))?
  } else if allow_non_existent_leaf {
    if fs::symlink_metadata(input_path).is_ok() {
      return Err("访问被拒绝：目标路径是悬空符号链接".into());
    }
    let parent = input_path
      .parent()
      .ok_or_else(|| "无法解析目标父目录".to_string())?;
    let leaf = input_path
      .file_name()
      .and_then(|s| s.to_str())
      .ok_or_else(|| "无效的文件名".to_string())?;
    if leaf.is_empty() || leaf == "." || leaf == ".." || leaf.contains('/') || leaf.contains('\\') {
      return Err("无效的文件名".into());
    }
    if input_path
      .components()
      .any(|c| matches!(c, Component::ParentDir))
    {
      return Err("路径中不允许包含 ..".into());
    }
    let canon_parent = fs::canonicalize(parent).map_err(|_| format!("目标父目录不存在: {}", parent.display()))?;
    if !canon_parent.is_dir() {
      return Err("目标父路径不是目录".into());
    }
    canon_parent.join(leaf)
  } else {
    return Err(format!("路径不存在: {trimmed}"));
  };

  if !canonical_roots.iter().any(|root| candidate.starts_with(root)) {
    return Err("访问被拒绝：目标路径不在已授权白名单目录内".into());
  }
  Ok(candidate)
}

pub async fn execute_local_tool(
  tool: &str,
  args: &Value,
  config: &LocalBridgeConfig,
) -> Value {
  if !config.enabled {
    return json!({ "ok": false, "tool": tool, "error": "本机电脑桥接未开启" });
  }

  match tool {
    "fs_list_dir" => {
      let raw_path = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
      let dir = match resolve_whitelisted_path(raw_path, &config.allowed_dirs, false) {
        Ok(p) => p,
        Err(e) => return json!({ "ok": false, "tool": tool, "error": e }),
      };
      match fs::read_dir(&dir) {
        Ok(rd) => {
          let mut entries: Vec<(String, bool, u64)> = Vec::new();
          for item in rd.flatten() {
            let name = item.file_name().to_string_lossy().to_string();
            if name.starts_with('.') {
              continue;
            }
            let meta = item.metadata().ok();
            let is_dir = meta.as_ref().map(|m| m.is_dir()).unwrap_or(false);
            let len = meta.as_ref().map(|m| m.len()).unwrap_or(0);
            entries.push((name, is_dir, len));
          }
          entries.sort_by(|a, b| a.0.to_lowercase().cmp(&b.0.to_lowercase()));
          let total = entries.len();
          let lines: Vec<String> = entries
            .into_iter()
            .take(200)
            .map(|(name, is_dir, len)| {
              if is_dir {
                format!("[DIR]  {name}/")
              } else {
                format!("[FILE] {name} ({len} B)")
              }
            })
            .collect();
          let suffix = if total > 200 {
            format!("\n...({} more items)", total - 200)
          } else {
            String::new()
          };
          json!({ "ok": true, "tool": tool, "output": format!("{}{}", lines.join("\n"), suffix) })
        }
        Err(e) => json!({ "ok": false, "tool": tool, "error": e.to_string() }),
      }
    }

    "fs_read_file" => {
      let raw_path = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
      let file = match resolve_whitelisted_path(raw_path, &config.allowed_dirs, false) {
        Ok(p) => p,
        Err(e) => return json!({ "ok": false, "tool": tool, "error": e }),
      };
      match fs::File::open(&file) {
        Ok(f) => {
          let mut buf = Vec::new();
          if let Err(e) = f.take((MAX_READ_BYTES + 4) as u64).read_to_end(&mut buf) {
            return json!({ "ok": false, "tool": tool, "error": e.to_string() });
          }
          let truncated = buf.len() > MAX_READ_BYTES;
          let slice = if truncated { &buf[..MAX_READ_BYTES] } else { &buf[..] };
          let decoded = match std::str::from_utf8(slice) {
            Ok(txt) => Some(txt),
            Err(e) if truncated && e.error_len().is_none() => std::str::from_utf8(&slice[..e.valid_up_to()]).ok(),
            Err(_) => None,
          };
          match decoded {
            Some(txt) => {
              let note = if truncated { "\n...[truncated at 128 KB]" } else { "" };
              json!({ "ok": true, "tool": tool, "output": format!("{txt}{note}") })
            }
            None => json!({ "ok": false, "tool": tool, "error": "文件不是有效的 UTF-8 文本" }),
          }
        }
        Err(e) => json!({ "ok": false, "tool": tool, "error": e.to_string() }),
      }
    }

    "fs_write_file" => {
      let raw_path = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
      let Some(content) = args.get("content").and_then(|v| v.as_str()) else {
        return json!({ "ok": false, "tool": tool, "error": "缺少 content 字段" });
      };
      if content.len() > MAX_WRITE_BYTES {
        return json!({ "ok": false, "tool": tool, "error": "写入内容超过 512 KB 上限" });
      }
      let file = match resolve_whitelisted_path(raw_path, &config.allowed_dirs, true) {
        Ok(p) => p,
        Err(e) => return json!({ "ok": false, "tool": tool, "error": e }),
      };
      match fs::write(&file, content.as_bytes()) {
        Ok(_) => json!({
          "ok": true,
          "tool": tool,
          "output": format!("已写入 {}（{} 字节）", file.display(), content.len())
        }),
        Err(e) => json!({ "ok": false, "tool": tool, "error": e.to_string() }),
      }
    }

    "sys_open_path" => {
      let raw_path = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
      let target = match resolve_whitelisted_path(raw_path, &config.allowed_dirs, false) {
        Ok(p) => strip_verbatim_prefix(&p),
        Err(e) => return json!({ "ok": false, "tool": tool, "error": e }),
      };
      match open::that(&target) {
        Ok(_) => json!({ "ok": true, "tool": tool, "output": format!("已使用系统默认应用打开 {}", target.display()) }),
        Err(e) => json!({ "ok": false, "tool": tool, "error": e.to_string() }),
      }
    }

    "shell_run" => {
      if !config.allow_shell {
        return json!({ "ok": false, "tool": tool, "error": "本机终端命令执行未开启，请在「本机电脑桥接」中手动启用" });
      }
      let cmd = args
        .get("command")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
      if cmd.is_empty() {
        return json!({ "ok": false, "tool": tool, "error": "command 不能为空" });
      }
      let raw_cwd = args
        .get("cwd")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(String::from)
        .or_else(|| config.allowed_dirs.first().cloned())
        .unwrap_or_default();
      let cwd = match resolve_whitelisted_path(&raw_cwd, &config.allowed_dirs, false) {
        Ok(p) if p.is_dir() => strip_verbatim_prefix(&p),
        Ok(_) => return json!({ "ok": false, "tool": tool, "error": "cwd 必须是有效目录" }),
        Err(e) => return json!({ "ok": false, "tool": tool, "error": e }),
      };
      let child_fut = tokio::process::Command::new("cmd")
        .args(["/C", &cmd])
        .current_dir(&cwd)
        .kill_on_drop(true)
        .output();
      match tokio::time::timeout(std::time::Duration::from_secs(15), child_fut).await {
        Ok(Ok(out)) => {
          let code = out.status.code().unwrap_or(-1);
          let stdout = String::from_utf8_lossy(&out.stdout);
          let stderr = String::from_utf8_lossy(&out.stderr);
          let mut combined = format!("exitCode={code}\n");
          if !stdout.is_empty() {
            combined.push_str(&stdout);
          }
          if !stderr.is_empty() {
            if !stdout.is_empty() {
              combined.push_str("\n--- stderr ---\n");
            }
            combined.push_str(&stderr);
          }
          if combined.len() > MAX_OUTPUT_CHARS {
            let mut end = MAX_OUTPUT_CHARS;
            while end > 0 && !combined.is_char_boundary(end) {
              end -= 1;
            }
            combined.truncate(end);
            combined.push_str("\n...[truncated]");
          }
          json!({ "ok": out.status.success(), "tool": tool, "output": combined })
        }
        Ok(Err(e)) => json!({ "ok": false, "tool": tool, "error": e.to_string() }),
        Err(_) => json!({ "ok": false, "tool": tool, "error": "命令执行超时（15 秒）" }),
      }
    }

    _ => json!({ "ok": false, "tool": tool, "error": format!("不支持的工具: {tool}") }),
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn whitelist_blocks_escape_and_allows_children() {
    let tmp = std::env::temp_dir().join(format!("muse_lb_test_{}", uuid::Uuid::new_v4()));
    let _ = fs::create_dir_all(&tmp);
    let allowed = vec![tmp.to_string_lossy().to_string()];

    let ok_new = resolve_whitelisted_path(
      &tmp.join("hello.txt").to_string_lossy(),
      &allowed,
      true,
    );
    assert!(ok_new.is_ok());

    let esc = resolve_whitelisted_path(
      &format!("{}/../escape.txt", tmp.display()),
      &allowed,
      true,
    );
    assert!(esc.is_err());

    let _ = fs::remove_dir_all(&tmp);
  }
}
