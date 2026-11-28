import type { CookieExpirySummary, CookieSpec } from "./types";

export const MUSE_ALLOWED_COOKIE_DOMAINS = [
  "muse.ai",
  "meta.com",
  "meta.ai",
  "metaaiusercontent.com",
  "ecto1usercontent.com",
  "meta-agents-apps.workers.dev",
  "facebook.com",
  "fbsbx.com",
  "fbcdn.net",
  "fb.com",
  "instagram.com",
  "cdninstagram.com",
  "appleid.apple.com",
  "idmsa.apple.com",
] as const;

export function hostMatchesDomain(host: string, domain: string): boolean {
  const cleanHost = host.trim().replace(/^\.+/, "").toLowerCase();
  const cleanDomain = domain.trim().replace(/^\.+/, "").toLowerCase();
  if (!cleanHost || !cleanDomain) return false;
  return cleanHost === cleanDomain || cleanHost.endsWith(`.${cleanDomain}`);
}

export function isMuseAllowedCookieDomain(domain: string): boolean {
  return MUSE_ALLOWED_COOKIE_DOMAINS.some((allowed) => hostMatchesDomain(domain, allowed));
}

function normalizeSameSite(raw: unknown): CookieSpec["sameSite"] {
  if (typeof raw !== "string") return "unspecified";
  const v = raw.trim().toLowerCase();
  if (v === "lax") return "lax";
  if (v === "strict") return "strict";
  if (v === "none" || v === "no_restriction") return "none";
  return "unspecified";
}

function normalizeExpiry(raw: unknown): number | undefined {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return raw > 1e11 ? Math.floor(raw / 1000) : Math.floor(raw);
  }
  if (typeof raw === "string" && raw.trim()) {
    const n = Number(raw.trim());
    if (Number.isFinite(n) && n > 0) {
      return n > 1e11 ? Math.floor(n / 1000) : Math.floor(n);
    }
    const parsed = Date.parse(raw);
    if (!Number.isNaN(parsed) && parsed > 0) {
      return Math.floor(parsed / 1000);
    }
  }
  return undefined;
}

export interface ParsedCookieImportResult {
  format: "json" | "netscape" | "header";
  cookies: CookieSpec[];
  skippedOutOfScope: number;
  skippedExpired: number;
}

/**
 * Parses cookies from JSON array (EditThisCookie / Cookie-Editor / Chrome / muse-switcher export),
 * Netscape cookies.txt, or raw HTTP `Cookie: a=b; c=d` header.
 */
export function parseCookieInput(
  rawText: string,
  defaultDomain = ".muse.ai",
  nowSec = Math.floor(Date.now() / 1000)
): ParsedCookieImportResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error("Cookie 内容为空");
  }

  let format: "json" | "netscape" | "header" = "header";
  const rawSpecs: CookieSpec[] = [];

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error("Cookie JSON 语法无效，请检查粘贴内容是否完整");
    }
    format = "json";
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && Array.isArray((parsed as Record<string, unknown>).cookies)
        ? ((parsed as Record<string, unknown>).cookies as unknown[])
        : null;
    if (!list) {
      throw new Error("JSON 必须是 Cookie 数组或包含 cookies 数组的对象");
    }
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const name = typeof obj.name === "string" ? obj.name.trim() : "";
      const value = typeof obj.value === "string" ? obj.value : String(obj.value ?? "");
      if (!name) continue;
      let domain = typeof obj.domain === "string" ? obj.domain.trim() : "";
      if (!domain && typeof obj.url === "string") {
        try {
          domain = new URL(obj.url).hostname;
        } catch {
          domain = "";
        }
      }
      if (!domain) domain = defaultDomain;
      const path = typeof obj.path === "string" && obj.path.startsWith("/") ? obj.path : "/";
      const expirationDate = normalizeExpiry(obj.expirationDate ?? obj.expires ?? obj.expiry);
      const secure =
        Boolean(obj.secure) || name.startsWith("__Host-") || name.startsWith("__Secure-");
      const hostOnly = Boolean(obj.hostOnly) || name.startsWith("__Host-");
      rawSpecs.push({
        name,
        value,
        domain: hostOnly ? domain.replace(/^\.+/, "") : domain,
        path: name.startsWith("__Host-") ? "/" : path,
        secure,
        httpOnly: Boolean(obj.httpOnly),
        sameSite: normalizeSameSite(obj.sameSite),
        expirationDate,
        hostOnly,
        session: Boolean(obj.session) || expirationDate === undefined,
      });
    }
  } else if (
    trimmed.includes("\t") &&
    trimmed
      .split(/\r?\n/)
      .some((line) => {
        const clean = line.replace(/^#HttpOnly_/i, "");
        return !clean.startsWith("#") && clean.split("\t").length >= 7;
      })
  ) {
    format = "netscape";
    for (const rawLine of trimmed.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const isHttpOnlyPrefix = /^#HttpOnly_/i.test(line);
      if (line.startsWith("#") && !isHttpOnlyPrefix) continue;
      const body = isHttpOnlyPrefix ? line.replace(/^#HttpOnly_/i, "") : line;
      const parts = body.split("\t");
      if (parts.length < 7) continue;
      const [domainRaw, includeSubRaw, pathRaw, secureRaw, expRaw, nameRaw, ...valRest] = parts;
      const name = nameRaw.trim();
      if (!name) continue;
      const value = valRest.join("\t");
      const includeSub = includeSubRaw.trim().toUpperCase() === "TRUE";
      let domain = domainRaw.trim();
      const hostOnly = name.startsWith("__Host-") || (!includeSub && !domain.startsWith("."));
      if (hostOnly) domain = domain.replace(/^\.+/, "");
      const expirationDate = normalizeExpiry(expRaw);
      rawSpecs.push({
        name,
        value,
        domain,
        path: name.startsWith("__Host-") ? "/" : pathRaw.trim() || "/",
        secure:
          secureRaw.trim().toUpperCase() === "TRUE" ||
          name.startsWith("__Host-") ||
          name.startsWith("__Secure-"),
        httpOnly: isHttpOnlyPrefix,
        sameSite: "lax",
        expirationDate,
        hostOnly,
        session: expirationDate === undefined,
      });
    }
  } else {
    format = "header";
    const cleaned = trimmed
      .replace(/^cookie\s*:\s*/i, "")
      .replace(/\r?\n+/g, "; ");
    for (const pair of cleaned.split(";")) {
      const seg = pair.trim();
      if (!seg) continue;
      const eqIdx = seg.indexOf("=");
      if (eqIdx <= 0) continue;
      const name = seg.slice(0, eqIdx).trim();
      const value = seg.slice(eqIdx + 1).trim();
      if (!name) continue;
      const isHost = name.startsWith("__Host-");
      const domain = isHost ? defaultDomain.replace(/^\.+/, "") : defaultDomain;
      rawSpecs.push({
        name,
        value,
        domain,
        path: "/",
        secure: true,
        httpOnly: false,
        sameSite: "lax",
        hostOnly: isHost,
        session: true,
      });
    }
  }

  let skippedOutOfScope = 0;
  let skippedExpired = 0;
  const dedup = new Map<string, CookieSpec>();

  for (const spec of rawSpecs) {
    if (!isMuseAllowedCookieDomain(spec.domain)) {
      skippedOutOfScope += 1;
      continue;
    }
    if (spec.expirationDate !== undefined && spec.expirationDate <= nowSec) {
      skippedExpired += 1;
      continue;
    }
    const key = `${spec.domain.toLowerCase()}|${spec.path}|${spec.name}`;
    dedup.set(key, spec);
  }

  const cookies = [...dedup.values()];
  if (cookies.length === 0) {
    if (skippedOutOfScope > 0) {
      throw new Error(
        `未找到属于 muse.ai / meta.com 域名的有效 Cookie（已过滤 ${skippedOutOfScope} 个其他站点 Cookie）`
      );
    }
    if (skippedExpired > 0) {
      throw new Error(`解析到的 ${skippedExpired} 个 Cookie 均已过期，请重新导出`);
    }
    throw new Error("未能从粘贴内容中解析出有效 Cookie，支持 JSON、Netscape cookies.txt 或 Cookie 请求头");
  }

  return { format, cookies, skippedOutOfScope, skippedExpired };
}

export function formatCookiesAsHeader(cookies: CookieSpec[], targetHost = "muse.ai"): string {
  const matched = cookies.filter((c) => hostMatchesDomain(targetHost, c.domain));
  const list = matched.length > 0 ? matched : cookies;
  return list.map((c) => `${c.name}=${c.value}`).join("; ");
}

export function formatCookiesAsNetscape(cookies: CookieSpec[]): string {
  const lines = ["# Netscape HTTP Cookie File", "# Exported by Muse Switcher"];
  for (const c of cookies) {
    const prefix = c.httpOnly ? "#HttpOnly_" : "";
    const includeSub = !c.hostOnly && c.domain.startsWith(".") ? "TRUE" : "FALSE";
    const secure = c.secure ? "TRUE" : "FALSE";
    const exp = c.expirationDate ? String(Math.floor(c.expirationDate)) : "0";
    lines.push(`${prefix}${c.domain}\t${includeSub}\t${c.path || "/"}\t${secure}\t${exp}\t${c.name}\t${c.value}`);
  }
  return lines.join("\n");
}

const NOISE_COOKIE_SUBSTRINGS = [
  "_ga",
  "_gid",
  "_fbp",
  "_fbc",
  "amplitude",
  "mixpanel",
  "segment",
  "intercom",
  "sentry",
  "datadog",
  "analytics",
  "telemetry",
  "csrf",
  "xsrf",
  "locale",
  "theme",
  "wd",
  "dpr",
];

function isNoiseCookieName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return NOISE_COOKIE_SUBSTRINGS.some((sub) => lower === sub || lower.includes(sub));
}

function isAuthCookieName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  const keywords = [
    "session",
    "sess",
    "token",
    "auth",
    "jwt",
    "refresh",
    "oauth",
    "oidc",
    "sso",
    "login",
    "credential",
    "bearer",
  ];
  if (keywords.some((kw) => lower.includes(kw))) return true;
  return (
    lower === "sid" ||
    lower === "c_user" ||
    lower === "xs" ||
    lower === "datr" ||
    lower.endsWith(".sid") ||
    lower.endsWith("_sid") ||
    lower.endsWith("-sid") ||
    lower.startsWith("__secure-") ||
    lower.startsWith("__host-")
  );
}

export function summarizeCookieExpiry(
  cookies: CookieSpec[],
  nowMs = Date.now()
): CookieExpirySummary {
  const valid: Array<{ httpOnly: boolean; auth: boolean; expiresAtMs: number | null }> = [];
  for (const c of cookies) {
    if (isNoiseCookieName(c.name)) continue;
    const expiresAtMs =
      c.session || c.expirationDate === undefined ? null : Math.floor(c.expirationDate * 1000);
    if (expiresAtMs !== null && expiresAtMs <= nowMs) continue;
    valid.push({
      httpOnly: Boolean(c.httpOnly),
      auth: isAuthCookieName(c.name),
      expiresAtMs,
    });
  }

  if (valid.length === 0) {
    return { expiresAtMs: null, sessionOnly: false };
  }

  const pickTier = (
    pred: (item: { httpOnly: boolean; auth: boolean }) => boolean
  ): CookieExpirySummary | null => {
    let matched = false;
    let maxExp: number | null = null;
    for (const item of valid) {
      if (!pred(item)) continue;
      matched = true;
      if (item.expiresAtMs !== null) {
        maxExp = maxExp === null ? item.expiresAtMs : Math.max(maxExp, item.expiresAtMs);
      }
    }
    if (!matched) return null;
    return { expiresAtMs: maxExp, sessionOnly: maxExp === null };
  };

  return (
    pickTier((x) => x.httpOnly && x.auth) ||
    pickTier((x) => x.auth) ||
    pickTier((x) => x.httpOnly) ||
    pickTier(() => true) || { expiresAtMs: null, sessionOnly: false }
  );
}

const BAD_EMAIL_RE =
  /^(?:support|privacy|help|legal|press|noreply|no-reply|info|security|contact|abuse|feedback|sales|terms|hello|team|admin|postmaster|notifications)@/i;
const PROVIDER_EMAIL_RE = /@(?:[a-z0-9-]+\.)?(?:muse\.ai|meta\.com|facebook\.com)$/i;
const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

function pushValidEmails(raw: string, out: string[]): void {
  if (!raw || !raw.includes("@")) return;
  const matches = raw.match(EMAIL_RE);
  if (!matches) return;
  for (const m of matches) {
    const clean = m.toLowerCase();
    if (
      !BAD_EMAIL_RE.test(clean) &&
      !clean.endsWith("@example.com") &&
      !clean.endsWith("@sentry.io") &&
      !out.includes(clean)
    ) {
      out.push(clean);
    }
  }
}

export function extractEmailHintFromCookies(cookies: CookieSpec[]): string | null {
  const candidates: string[] = [];
  for (const spec of cookies) {
    pushValidEmails(spec.value, candidates);
    let decoded = spec.value;
    try {
      decoded = decodeURIComponent(spec.value);
      if (decoded !== spec.value) pushValidEmails(decoded, candidates);
    } catch {
      // ignore malformed URI escape
    }
    const parts = decoded.split(".");
    const b64Candidates = parts.length >= 3 ? [parts[1], parts[2]] : [decoded];
    for (const seg of b64Candidates) {
      if (!seg || seg.length < 12 || seg.length > 8192) continue;
      try {
        const normalized = seg.replace(/-/g, "+").replace(/_/g, "/");
        const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
        const text = Buffer.from(padded, "base64").toString("utf8");
        if (text.includes("@")) {
          pushValidEmails(text, candidates);
        }
      } catch {
        // ignore non-base64
      }
    }
  }
  return candidates.find((e) => !PROVIDER_EMAIL_RE.test(e)) || candidates[0] || null;
}
