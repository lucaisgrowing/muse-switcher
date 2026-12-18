export interface TimezonePreset {
  value: string;
  labelZh: string;
  labelEn: string;
}

export interface LocalProxyPreset {
  url: string;
  labelZh: string;
  labelEn: string;
}

export const COMMON_TIMEZONE_PRESETS: readonly TimezonePreset[] = [
  { value: "", labelZh: "跟随系统时区（默认）", labelEn: "Follow System Time Zone (Default)" },
  { value: "America/Los_Angeles", labelZh: "美国西部 · 洛杉矶 (UTC-8/-7)", labelEn: "US West · Los Angeles (UTC-8/-7)" },
  { value: "America/New_York", labelZh: "美国东部 · 纽约 (UTC-5/-4)", labelEn: "US East · New York (UTC-5/-4)" },
  { value: "America/Chicago", labelZh: "美国中部 · 芝加哥 (UTC-6/-5)", labelEn: "US Central · Chicago (UTC-6/-5)" },
  { value: "America/Toronto", labelZh: "加拿大 · 多伦多 (UTC-5/-4)", labelEn: "Canada · Toronto (UTC-5/-4)" },
  { value: "Europe/London", labelZh: "英国 · 伦敦 (UTC+0/+1)", labelEn: "UK · London (UTC+0/+1)" },
  { value: "Europe/Berlin", labelZh: "德国 · 柏林 (UTC+1/+2)", labelEn: "Germany · Berlin (UTC+1/+2)" },
  { value: "Europe/Paris", labelZh: "法国 · 巴黎 (UTC+1/+2)", labelEn: "France · Paris (UTC+1/+2)" },
  { value: "Europe/Amsterdam", labelZh: "荷兰 · 阿姆斯特丹 (UTC+1/+2)", labelEn: "Netherlands · Amsterdam (UTC+1/+2)" },
  { value: "Asia/Singapore", labelZh: "新加坡 (UTC+8)", labelEn: "Singapore (UTC+8)" },
  { value: "Asia/Tokyo", labelZh: "日本 · 东京 (UTC+9)", labelEn: "Japan · Tokyo (UTC+9)" },
  { value: "Asia/Seoul", labelZh: "韩国 · 首尔 (UTC+9)", labelEn: "Korea · Seoul (UTC+9)" },
  { value: "Asia/Hong_Kong", labelZh: "中国香港 (UTC+8)", labelEn: "Hong Kong (UTC+8)" },
  { value: "Asia/Taipei", labelZh: "中国台北 (UTC+8)", labelEn: "Taipei (UTC+8)" },
  { value: "Asia/Shanghai", labelZh: "中国上海 (UTC+8)", labelEn: "Shanghai (UTC+8)" },
  { value: "Asia/Ho_Chi_Minh", labelZh: "越南 · 胡志明市 (UTC+7)", labelEn: "Vietnam · Ho Chi Minh (UTC+7)" },
  { value: "Asia/Bangkok", labelZh: "泰国 · 曼谷 (UTC+7)", labelEn: "Thailand · Bangkok (UTC+7)" },
  { value: "Asia/Kolkata", labelZh: "印度 · 新德里 (UTC+5:30)", labelEn: "India · Kolkata (UTC+5:30)" },
  { value: "Australia/Sydney", labelZh: "澳大利亚 · 悉尼 (UTC+10/+11)", labelEn: "Australia · Sydney (UTC+10/+11)" },
  { value: "America/Sao_Paulo", labelZh: "巴西 · 圣保罗 (UTC-3)", labelEn: "Brazil · Sao Paulo (UTC-3)" },
  { value: "UTC", labelZh: "协调世界时 (UTC)", labelEn: "UTC (UTC+0)" },
];

export const LOCAL_PROXY_PRESETS: readonly LocalProxyPreset[] = [
  { url: "http://127.0.0.1:7890", labelZh: "本机 Clash / Mihomo (HTTP :7890)", labelEn: "Local Clash / Mihomo (HTTP :7890)" },
  { url: "socks5://127.0.0.1:7890", labelZh: "本机 Clash / Mihomo (SOCKS5 :7890)", labelEn: "Local Clash / Mihomo (SOCKS5 :7890)" },
  { url: "socks5://127.0.0.1:10808", labelZh: "本机 v2rayN (SOCKS5 :10808)", labelEn: "Local v2rayN (SOCKS5 :10808)" },
  { url: "http://127.0.0.1:10809", labelZh: "本机 v2rayN (HTTP :10809)", labelEn: "Local v2rayN (HTTP :10809)" },
  { url: "http://127.0.0.1:6152", labelZh: "本机 Surge (HTTP :6152)", labelEn: "Local Surge (HTTP :6152)" },
  { url: "socks5://127.0.0.1:1080", labelZh: "本机通用 SOCKS5 (:1080)", labelEn: "Local Generic SOCKS5 (:1080)" },
];

function isValidPort(raw: string): boolean {
  if (!/^\d{1,5}$/.test(raw)) return false;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 65535;
}

/**
 * Normalizes common shorthand proxy strings pasted by users into standard URLs:
 * - Already has http://, https://, socks5://, socks5h:// -> preserved as-is
 * - host:port:user:pass -> socks5://user:pass@host:port (percent-encoding credentials)
 * - user:pass@host:port -> socks5://user:pass@host:port
 * - host:port -> http://host:port
 */
export function normalizeProxyInput(raw: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";
  if (/^(?:https?|socks5h?):\/\//i.test(trimmed)) return trimmed;

  // 1) host:port:user:pass (4-part residential proxy shorthand; password may contain '@' or ':')
  if (!/\s/.test(trimmed) && !trimmed.includes("/")) {
    const parts = trimmed.split(":");
    if (parts.length >= 4 && parts[0] && !parts[0].includes("@") && isValidPort(parts[1])) {
      const host = parts[0];
      const port = parts[1];
      const user = parts[2];
      const pass = parts.slice(3).join(":");
      return `socks5://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${host}:${port}`;
    }
    if (parts.length === 2 && parts[0] && !parts[0].includes("@") && isValidPort(parts[1])) {
      return `http://${parts[0]}:${parts[1]}`;
    }
  }

  // 2) user:pass@host:port
  const atIdx = trimmed.lastIndexOf("@");
  if (atIdx > 0 && !/\s/.test(trimmed)) {
    const authPart = trimmed.slice(0, atIdx);
    const hostPort = trimmed.slice(atIdx + 1);
    const colonIdx = hostPort.lastIndexOf(":");
    if (colonIdx > 0) {
      const host = hostPort.slice(0, colonIdx);
      const port = hostPort.slice(colonIdx + 1);
      if (host && isValidPort(port)) {
        const authColon = authPart.indexOf(":");
        if (authColon >= 0) {
          const u = authPart.slice(0, authColon);
          const p = authPart.slice(authColon + 1);
          return `socks5://${encodeURIComponent(u)}:${encodeURIComponent(p)}@${host}:${port}`;
        }
        return `socks5://${encodeURIComponent(authPart)}@${host}:${port}`;
      }
    }
  }

  return trimmed;
}
