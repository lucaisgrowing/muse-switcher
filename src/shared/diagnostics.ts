import type { AccountPageError, ManagerSnapshot, MuseAccountRecord, ResolvedLang } from "./types.js";
import { translateZhToTw } from "./zh-tw.js";

export interface RedactedProxyShape {
  configured: boolean;
  protocol: string | null;
  host: string | null;
  port: string | null;
  hasAuth: boolean;
  hasFrontChain: boolean;
  frontProtocol: string | null;
  frontHost: string | null;
}

export interface ProxyCheckCacheEntry {
  proxyKey: string;
  ok: boolean;
  exitIp?: string | null;
  exitCountry?: string | null;
  latencyMs?: number | null;
  checkedAtMs: number;
}

export interface DiagnosticsErrorEntry {
  atMs: number;
  source: string;
  message: string;
}

export interface DisplayMetricsInput {
  userAgent?: string;
  platform?: string;
  devicePixelRatio?: number;
  viewportWidth?: number;
  viewportHeight?: number;
  rootFontSizePx?: number;
  language?: string;
}

export const PROXY_CHECK_STALE_MS = 4 * 60 * 60 * 1000;

export function redactSensitiveText(input: string): string {
  return String(input || "")
    .replace(/([a-z][a-z0-9+.-]*:\/\/)([^/\s@:?#]+(?::[^/\s@#]*)?)@/gi, "$1***@")
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi, "$1 ***")
    .replace(/([?&](?:token|key|secret|password|pass|auth|pair|cookie|session)=)[^&\s#]+/gi, "$1***");
}

function parseSingleProxyEndpoint(raw: string): {
  protocol: string | null;
  host: string | null;
  port: string | null;
  hasAuth: boolean;
  frontRaw: string | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { protocol: null, host: null, port: null, hasAuth: false, frontRaw: null };
  }
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const u = new URL(withScheme);
    const frontRaw = u.searchParams.get("front");
    return {
      protocol: u.protocol.replace(/:$/, "").toLowerCase(),
      host: u.hostname || null,
      port: u.port || null,
      hasAuth: Boolean(u.username || u.password),
      frontRaw: frontRaw ? frontRaw.trim() : null,
    };
  } catch {
    return {
      protocol: null,
      host: "(unparseable)",
      port: null,
      hasAuth: trimmed.includes("@"),
      frontRaw: /[?&]front=/i.test(trimmed) ? "(present)" : null,
    };
  }
}

export function describeProxyShape(rawProxy: string | null | undefined): RedactedProxyShape {
  const trimmed = String(rawProxy || "").trim();
  if (!trimmed) {
    return {
      configured: false,
      protocol: null,
      host: null,
      port: null,
      hasAuth: false,
      hasFrontChain: false,
      frontProtocol: null,
      frontHost: null,
    };
  }
  const main = parseSingleProxyEndpoint(trimmed);
  let hasFrontChain = false;
  let frontProtocol: string | null = null;
  let frontHost: string | null = null;
  if (main.frontRaw) {
    hasFrontChain = true;
    if (main.frontRaw !== "(present)") {
      const front = parseSingleProxyEndpoint(main.frontRaw);
      frontProtocol = front.protocol;
      frontHost = front.host;
    }
  }
  return {
    configured: true,
    protocol: main.protocol,
    host: main.host,
    port: main.port,
    hasAuth: main.hasAuth,
    hasFrontChain,
    frontProtocol,
    frontHost,
  };
}

export type AccountLoginStage = "ready" | "proxy_error" | "page_error" | "loading" | "awaiting_login";

export function inferAccountLoginStage(params: {
  authState: string;
  errorMessage?: string | null;
  proxyCheckOk?: boolean | null;
  hasProxy?: boolean;
  isWarm?: boolean;
}): AccountLoginStage {
  const err = (params.errorMessage || "").trim();
  const isProxyErrMsg =
    /(?:proxy|socks|tunnel|timed?\s*out|econnrefused|enotfound|err_proxy|err_tunnel|err_connection|err_name_not_resolved|tls|ssl|cert|代理|超时|无法连接)/i.test(err);
  if (isProxyErrMsg || (params.authState !== "authenticated" && params.hasProxy && params.proxyCheckOk === false)) {
    return "proxy_error";
  }
  if (err) return "page_error";
  if (params.authState === "authenticated") return "ready";
  if (params.isWarm === false) return "loading";
  return "awaiting_login";
}

export function buildRedactedDiagnostics(params: {
  snapshot: ManagerSnapshot | null;
  display: DisplayMetricsInput;
  recentErrors: DiagnosticsErrorEntry[];
  nowMs?: number;
}) {
  const now = params.nowMs ?? Date.now();
  const snap = params.snapshot;
  const st = snap?.settings;
  const rootPx = params.display.rootFontSizePx && params.display.rootFontSizePx > 0 ? params.display.rootFontSizePx : 16;
  const textScalePercent = Math.round((rootPx / 16) * 100);

  const errByAcc = new Map((snap?.accountErrors || []).map((e: AccountPageError) => [e.accountId, e.message]));
  const warmSet = new Set(snap?.warmAccountIds || []);
  const accounts = (snap?.accounts || []).map((acc, idx) => ({
    index: idx + 1,
    authState: acc.authState,
    loginStage: inferAccountLoginStage({
      authState: acc.authState,
      errorMessage: errByAcc.get(acc.id),
      hasProxy: Boolean(acc.proxyUrl && acc.proxyUrl.trim()),
      isWarm: warmSet.has(acc.id),
    }),
    pinned: Boolean(acc.pinned),
    timezone: acc.timezone || "system",
    quotaUsedPercent: acc.quotaDetail?.planUsedPercent ?? acc.quotaPercent ?? null,
    extraUsedPercent: acc.quotaDetail?.extraUsedPercent ?? null,
    hasLastSync: Boolean(acc.lastSyncedAtMs),
    proxy: describeProxyShape(acc.proxyUrl),
  }));

  const accountErrors = (snap?.accountErrors || []).map((e: AccountPageError) => ({
    accountIndex: (snap?.accounts || []).findIndex((a) => a.id === e.accountId) + 1,
    message: redactSensitiveText(e.message),
  }));

  const runtimeErrors = (params.recentErrors || []).slice(-20).map((e) => ({
    at: new Date(e.atMs).toISOString(),
    source: e.source,
    message: redactSensitiveText(e.message),
  }));

  return {
    schema: "muse-switcher-diagnostics-v1",
    generatedAt: new Date(now).toISOString(),
    appVersion: snap?.updateState?.currentVersion || "unknown",
    display: {
      platform: params.display.platform || "unknown",
      devicePixelRatio: params.display.devicePixelRatio ?? 1,
      viewport:
        params.display.viewportWidth && params.display.viewportHeight
          ? `${params.display.viewportWidth}x${params.display.viewportHeight}`
          : "unknown",
      rootFontSizePx: Math.round(rootPx * 10) / 10,
      textScalePercent,
      language: params.display.language || "auto",
    },
    settings: st
      ? {
          theme: st.theme,
          downloadDirConfigured: Boolean(st.downloadDir && st.downloadDir.trim()),
          sameProxyWarmLimit: st.isolateSameProxyKeepAlive ? 1 : (st.sameProxyWarmLimit ?? 2),
          pauseBackgroundConnections: st.pauseBackgroundConnections !== false,
          desktopNotifications: st.desktopNotifications !== false,
          silentSyncIntervalMins: st.silentSyncIntervalMins,
          autoApprove: st.autoApprove,
          webdavConfigured: Boolean(st.webdav?.url && st.webdav.url.trim()),
          relayEnabled: Boolean(st.relay?.enabled),
          relayMode: st.relay?.relayUrl?.trim() ? "remote" : "lan",
        }
      : null,
    counts: {
      accounts: accounts.length,
      warmAccounts: snap?.warmAccountIds?.length ?? 0,
      groupChats: snap?.groupChats?.length ?? 0,
      skills: snap?.skills?.length ?? 0,
      plugins: snap?.plugins?.length ?? 0,
    },
    accounts,
    accountErrors,
    runtimeErrors,
  };
}

export function formatDurationCompact(ms: number, locale: ResolvedLang): string {
  if (locale === "zh-TW") return translateZhToTw(formatDurationCompact(ms, "zh-CN"));
  const totalMins = Math.max(1, Math.round(ms / 60_000));
  const days = Math.floor(totalMins / (24 * 60));
  const hours = Math.floor((totalMins % (24 * 60)) / 60);
  const mins = totalMins % 60;
  if (locale === "ko-KR") {
    if (days > 0) return `${days}일${hours > 0 ? ` ${hours}시간` : ""}`;
    if (hours > 0) return `${hours}시간${mins > 0 ? ` ${mins}분` : ""}`;
    return `${mins}분`;
  }
  if (locale === "ru-RU") {
    if (days > 0) return `${days} дн.${hours > 0 ? ` ${hours} ч` : ""}`;
    if (hours > 0) return `${hours} ч${mins > 0 ? ` ${mins} мин` : ""}`;
    return `${mins} мин`;
  }
  if (locale === "vi-VN") {
    if (days > 0) return `${days} ngày${hours > 0 ? ` ${hours}g` : ""}`;
    if (hours > 0) return `${hours}g${mins > 0 ? ` ${mins}p` : ""}`;
    return `${mins} phút`;
  }
  if (locale === "id-ID") {
    if (days > 0) return `${days} hari${hours > 0 ? ` ${hours} j` : ""}`;
    if (hours > 0) return `${hours} j${mins > 0 ? ` ${mins} mnt` : ""}`;
    return `${mins} menit`;
  }
  if (locale === "zh-CN") {
    if (days > 0) return `${days}天${hours > 0 ? `${hours}小时` : ""}`;
    if (hours > 0) return `${hours}小时${mins > 0 ? `${mins}分` : ""}`;
    return `${mins}分钟`;
  }
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function extractResetCountdownMs(subtext: string | null | undefined, nowMs: number): number | null {
  const text = String(subtext || "").trim();
  if (!text) return null;

  // Already contains relative duration like "Resets in 3h 20m", "2d 4h left", "5 hours", "3小时20分后重置"
  if (/\b(in|left|remain|reset)/i.test(text)) {
    let d = 0;
    let h = 0;
    let m = 0;
    for (const tok of text.matchAll(/\b(\d+)\s*(d(?:ays?)?|h(?:ours?|rs?)?|m(?:ins?|inutes?)?)\b/gi)) {
      const val = Number(tok[1] || 0);
      const unit = (tok[2] || "").toLowerCase();
      if (unit.startsWith("d")) d += val;
      else if (unit.startsWith("h")) h += val;
      else if (unit.startsWith("m")) m += val;
    }
    const ms = ((d * 24 + h) * 60 + m) * 60_000;
    if (ms > 0) return ms;
  }
  const relZh = text.match(/(?:(\d+)\s*天)?\s*(?:(\d+)\s*小时)?\s*(?:(\d+)\s*分钟?)?\s*(?:后重置|后刷新|后恢复)/);
  if (relZh && (relZh[1] || relZh[2] || relZh[3])) {
    const d = Number(relZh[1] || 0);
    const h = Number(relZh[2] || 0);
    const m = Number(relZh[3] || 0);
    const ms = ((d * 24 + h) * 60 + m) * 60_000;
    if (ms > 0) return ms;
  }

  // ISO or YYYY-MM-DD HH:MM
  const isoMatch = text.match(/(\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)/);
  if (isoMatch) {
    const parsed = Date.parse(isoMatch[1].replace(" ", "T"));
    if (Number.isFinite(parsed) && parsed > nowMs) return parsed - nowMs;
  }

  // Month Day, HH:MM AM/PM (e.g. "Dec 20, 2:00 PM" or "Dec 20 at 14:00")
  const mdMatch = text.match(/([A-Z][a-z]{2,8}\s+\d{1,2}(?:,\s*\d{4})?(?:[,\s]+(?:at\s+)?\d{1,2}:\d{2}(?:\s*[AP]M)?)?)/i);
  if (mdMatch) {
    const raw = mdMatch[1].replace(/\s+at\s+/i, " ");
    const nowYear = new Date(nowMs).getFullYear();
    const candidate = /\d{4}/.test(raw) ? raw : `${raw} ${nowYear}`;
    const parsed = Date.parse(candidate);
    if (Number.isFinite(parsed) && parsed > nowMs) return parsed - nowMs;
  }

  // Time-only like "14:00" or "2:30 PM" (assume today or tomorrow)
  const timeMatch = text.match(/\b(\d{1,2}):(\d{2})(?:\s*([AP]M))?\b/i);
  if (timeMatch) {
    let hh = Number(timeMatch[1]);
    const mm = Number(timeMatch[2]);
    const ampm = timeMatch[3]?.toUpperCase();
    if (ampm === "PM" && hh < 12) hh += 12;
    if (ampm === "AM" && hh === 12) hh = 0;
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      const target = new Date(nowMs);
      target.setHours(hh, mm, 0, 0);
      if (target.getTime() <= nowMs) target.setDate(target.getDate() + 1);
      return target.getTime() - nowMs;
    }
  }

  return null;
}

/** Localize known Muse quota metadata without translating arbitrary provider text. */
function localizeQuotaFieldKo(raw: string): string {
  const labels: Record<string, string> = {
    "基础额度": "기본 한도",
    "基础": "기본",
    "基础版": "기본",
    "免费版": "무료",
    "专业版": "Pro",
    "团队版": "팀",
    "额外的使用额度": "추가 한도",
    "额外额度": "추가 한도",
    "周限额": "주간 한도",
    "weekly": "주간 한도",
    "weekly quota": "주간 한도",
    "base quota": "기본 한도",
    "free": "무료",
    "basic": "기본",
    "pro": "Pro",
    "team": "팀",
    "top-up": "추가 한도",
    "extra quota": "추가 한도",
  };
  const source = raw.trim();
  const key = source.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(labels, key)) return labels[key];
  const used = source.match(/^(?:(?:已使用|已用)\s*([\d.]+)%|([\d.]+)%\s*used)$/i);
  if (used) return `${used[1] || used[2]}% 사용`;
  const left = source.match(/^(?:(?:剩余)\s*([\d.]+)%|([\d.]+)%\s*left)$/i);
  if (left) return `${left[1] || left[2]}% 남음`;
  return raw;
}

/** Localize known Muse quota metadata into Russian without translating arbitrary provider text. */
function localizeQuotaFieldRu(raw: string): string {
  const labels: Record<string, string> = {
    "基础额度": "Базовая квота",
    "基础": "Базовая",
    "基础版": "Базовый",
    "免费版": "Бесплатный",
    "专业版": "Pro",
    "团队版": "Командный",
    "额外的使用额度": "Доп. квота",
    "额外额度": "Доп. квота",
    "周限额": "Недельный лимит",
    "weekly": "Недельный лимит",
    "weekly quota": "Недельный лимит",
    "base quota": "Базовая квота",
    "free": "Бесплатный",
    "basic": "Базовый",
    "pro": "Pro",
    "team": "Командный",
    "top-up": "Доп. квота",
    "extra quota": "Доп. квота",
  };
  const source = raw.trim();
  const key = source.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(labels, key)) return labels[key];
  const used = source.match(/^(?:(?:已使用|已用)\s*([\d.]+)%|([\d.]+)%\s*used)$/i);
  if (used) return `использовано ${used[1] || used[2]}%`;
  const left = source.match(/^(?:(?:剩余)\s*([\d.]+)%|([\d.]+)%\s*left)$/i);
  if (left) return `осталось ${left[1] || left[2]}%`;
  return raw;
}

/** Localize known Muse quota metadata into Vietnamese without translating arbitrary provider text. */
function localizeQuotaFieldVi(raw: string): string {
  const labels: Record<string, string> = {
    "基础额度": "Quota cơ bản",
    "基础": "Cơ bản",
    "基础版": "Cơ bản",
    "免费版": "Miễn phí",
    "专业版": "Pro",
    "团队版": "Nhóm",
    "额外的使用额度": "Quota bổ sung",
    "额外额度": "Quota bổ sung",
    "周限额": "Hạn mức tuần",
    "weekly": "Hạn mức tuần",
    "weekly quota": "Hạn mức tuần",
    "base quota": "Quota cơ bản",
    "free": "Miễn phí",
    "basic": "Cơ bản",
    "pro": "Pro",
    "team": "Nhóm",
    "top-up": "Quota bổ sung",
    "extra quota": "Quota bổ sung",
  };
  const source = raw.trim();
  const key = source.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(labels, key)) return labels[key];
  const used = source.match(/^(?:(?:已使用|已用)\s*([\d.]+)%|([\d.]+)%\s*used)$/i);
  if (used) return `đã dùng ${used[1] || used[2]}%`;
  const left = source.match(/^(?:(?:剩余)\s*([\d.]+)%|([\d.]+)%\s*left)$/i);
  if (left) return `còn ${left[1] || left[2]}%`;
  return raw;
}

/** Localize known Muse quota metadata into Indonesian without translating arbitrary provider text. */
function localizeQuotaFieldId(raw: string): string {
  const labels: Record<string, string> = {
    "基础额度": "Kuota Dasar",
    "基础": "Dasar",
    "基础版": "Dasar",
    "免费版": "Gratis",
    "专业版": "Pro",
    "团队版": "Tim",
    "额外的使用额度": "Kuota Tambahan",
    "额外额度": "Kuota Tambahan",
    "周限额": "Batas Mingguan",
    "weekly": "Batas Mingguan",
    "weekly quota": "Batas Mingguan",
    "base quota": "Kuota Dasar",
    "free": "Gratis",
    "basic": "Dasar",
    "pro": "Pro",
    "team": "Tim",
    "top-up": "Kuota Tambahan",
    "extra quota": "Kuota Tambahan",
  };
  const source = raw.trim();
  const key = source.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(labels, key)) return labels[key];
  const used = source.match(/^(?:(?:已使用|已用)\s*([\d.]+)%|([\d.]+)%\s*used)$/i);
  if (used) return `${used[1] || used[2]}% digunakan`;
  const left = source.match(/^(?:(?:剩余)\s*([\d.]+)%|([\d.]+)%\s*left)$/i);
  if (left) return `${left[1] || left[2]}% tersisa`;
  return raw;
}

export function buildQuotaHoverTooltip(
  acc: MuseAccountRecord,
  locale: ResolvedLang,
  nowMs: number = Date.now()
): string {
  if (locale === "zh-TW") return translateZhToTw(buildQuotaHoverTooltip(acc, "zh-CN", nowMs));
  const isZh = locale === "zh-CN";
  const isKo = locale === "ko-KR";
  const isRu = locale === "ru-RU";
  const isVi = locale === "vi-VN";
  const isId = locale === "id-ID";
  const lines: string[] = [];
  const d = acc.quotaDetail;
  if (d) {
    const pct = typeof d.planUsedPercent === "number" ? Math.max(0, Math.min(100, Math.round(d.planUsedPercent))) : null;
    const rem = pct !== null ? 100 - pct : null;
    const rawPlanLabel = d.planLabel || (isKo ? "기본 한도" : isRu ? "Базовая квота" : isVi ? "Quota cơ bản" : isId ? "Kuota Dasar" : isZh ? "基础额度" : "Base Quota");
    const planLabel = isKo ? localizeQuotaFieldKo(rawPlanLabel) : isRu ? localizeQuotaFieldRu(rawPlanLabel) : isVi ? localizeQuotaFieldVi(rawPlanLabel) : isId ? localizeQuotaFieldId(rawPlanLabel) : rawPlanLabel;
    const planValue = d.planValue && isKo ? localizeQuotaFieldKo(d.planValue) : d.planValue && isRu ? localizeQuotaFieldRu(d.planValue) : d.planValue && isVi ? localizeQuotaFieldVi(d.planValue) : d.planValue && isId ? localizeQuotaFieldId(d.planValue) : d.planValue;
    const planSummary =
      pct !== null
        ? isKo
          ? `${planLabel}: ${pct}% 사용 (${rem}% 남음)${planValue ? ` · ${planValue}` : ""}`
          : isRu
            ? `${planLabel}: использовано ${pct}% (осталось ${rem}%)${planValue ? ` · ${planValue}` : ""}`
            : isVi
              ? `${planLabel}: đã dùng ${pct}% (còn ${rem}%)${planValue ? ` · ${planValue}` : ""}`
              : isId
                ? `${planLabel}: ${pct}% digunakan (${rem}% tersisa)${planValue ? ` · ${planValue}` : ""}`
              : isZh
                ? `${planLabel}：已用 ${pct}%（剩余 ${rem}%）${planValue ? ` · ${planValue}` : ""}`
                : `${planLabel}: ${pct}% used (${rem}% left)${planValue ? ` · ${planValue}` : ""}`
        : isZh
          ? `${planLabel}：${planValue || "-"}`
          : `${planLabel}: ${planValue || "-"}`;
    lines.push(planSummary);

    if (d.planSubtext) {
      const countdownMs = extractResetCountdownMs(d.planSubtext, nowMs);
      if ((isKo || isRu || isVi || isId) && countdownMs !== null &&
          /(?:\b(?:in|left|remain|reset)\b|\b(?:resets|remaining)\b|后(?:重置|刷新|恢复))/i.test(d.planSubtext)) {
        lines.push(
          isKo
            ? `초기화: ${formatDurationCompact(countdownMs, locale)} 후`
            : isRu
              ? `Сброс: через ${formatDurationCompact(countdownMs, locale)}`
              : isVi
                ? `Đặt lại: sau ${formatDurationCompact(countdownMs, locale)}`
                : `Diatur ulang: ${formatDurationCompact(countdownMs, locale)} lagi`
        );
      } else if (countdownMs !== null && !/\b(in\s+\d+|后重置|后刷新|后恢复)/i.test(d.planSubtext)) {
        const cd = formatDurationCompact(countdownMs, locale);
        lines.push(
          isKo
            ? `초기화: ${d.planSubtext} (${cd} 후)`
            : isRu
              ? `Сброс: ${d.planSubtext} (через ${cd})`
              : isVi
                ? `Đặt lại: ${d.planSubtext} (sau ${cd})`
                : isId
                  ? `Diatur ulang: ${d.planSubtext} (${cd} lagi)`
                  : isZh
                    ? `重置：${d.planSubtext}（约 ${cd} 后）`
                    : `Reset: ${d.planSubtext} (in ${cd})`
        );
      } else {
        lines.push(
          isKo ? `초기화: ${d.planSubtext}` : isRu ? `Сброс: ${d.planSubtext}` : isVi ? `Đặt lại: ${d.planSubtext}` : isId ? `Diatur ulang: ${d.planSubtext}` : isZh ? `重置：${d.planSubtext}` : `Reset: ${d.planSubtext}`
        );
      }
    }

    if (d.extraLabel) {
      const extraLabel = isKo ? localizeQuotaFieldKo(d.extraLabel) : isRu ? localizeQuotaFieldRu(d.extraLabel) : isVi ? localizeQuotaFieldVi(d.extraLabel) : isId ? localizeQuotaFieldId(d.extraLabel) : d.extraLabel;
      const extraValue = d.extraValue && isKo ? localizeQuotaFieldKo(d.extraValue) : d.extraValue && isRu ? localizeQuotaFieldRu(d.extraValue) : d.extraValue && isVi ? localizeQuotaFieldVi(d.extraValue) : d.extraValue && isId ? localizeQuotaFieldId(d.extraValue) : d.extraValue;
      const ePct = typeof d.extraUsedPercent === "number" ? Math.max(0, Math.min(100, Math.round(d.extraUsedPercent))) : null;
      const eRem = ePct !== null ? 100 - ePct : null;
      lines.push(
        ePct !== null
          ? isKo
            ? `${extraLabel}: ${ePct}% 사용 (${eRem}% 남음)${extraValue ? ` · ${extraValue}` : ""}`
            : isRu
              ? `${extraLabel}: использовано ${ePct}% (осталось ${eRem}%)${extraValue ? ` · ${extraValue}` : ""}`
              : isVi
                ? `${extraLabel}: đã dùng ${ePct}% (còn ${eRem}%)${extraValue ? ` · ${extraValue}` : ""}`
                : isId
                  ? `${extraLabel}: ${ePct}% digunakan (${eRem}% tersisa)${extraValue ? ` · ${extraValue}` : ""}`
                  : isZh
                    ? `${extraLabel}：已用 ${ePct}%（剩余 ${eRem}%）${extraValue ? ` · ${extraValue}` : ""}`
                    : `${extraLabel}: ${ePct}% used (${eRem}% left)${extraValue ? ` · ${extraValue}` : ""}`
          : isZh
            ? `${extraLabel}：${extraValue || "-"}`
            : `${extraLabel}: ${extraValue || "-"}`
      );
      if (d.extraSubtext) {
        lines.push(isKo ? `추가 안내: ${d.extraSubtext}` : isRu ? `Доп. инфо: ${d.extraSubtext}` : isVi ? `Ghi chú thêm: ${d.extraSubtext}` : isId ? `Catatan tambahan: ${d.extraSubtext}` : isZh ? `额外说明：${d.extraSubtext}` : `Extra note: ${d.extraSubtext}`);
      }
    }
  } else if (acc.quotaText) {
    lines.push(isKo ? `한도: ${localizeQuotaFieldKo(acc.quotaText)}` : isRu ? `Квота: ${localizeQuotaFieldRu(acc.quotaText)}` : isVi ? `Quota: ${localizeQuotaFieldVi(acc.quotaText)}` : isId ? `Kuota: ${localizeQuotaFieldId(acc.quotaText)}` : isZh ? `额度：${acc.quotaText}` : `Quota: ${acc.quotaText}`);
  }

  if (acc.lastSyncedAtMs && acc.lastSyncedAtMs > 0) {
    const ageMs = Math.max(0, nowMs - acc.lastSyncedAtMs);
    const ageLabel =
      ageMs < 60_000
        ? isKo
          ? "방금"
          : isRu
            ? "только что"
            : isVi
              ? "vừa xong"
              : isZh
                ? "刚刚"
                : "just now"
        : isKo
          ? `${formatDurationCompact(ageMs, locale)} 전`
          : isRu
            ? `${formatDurationCompact(ageMs, locale)} назад`
            : isVi
              ? `${formatDurationCompact(ageMs, locale)} trước`
              : isId
                ? `${formatDurationCompact(ageMs, locale)} lalu`
                : isZh
                  ? `${formatDurationCompact(ageMs, locale)}前`
                  : `${formatDurationCompact(ageMs, locale)} ago`;
    lines.push(isKo ? `동기화: ${ageLabel}` : isRu ? `Обновлено: ${ageLabel}` : isVi ? `Cập nhật: ${ageLabel}` : isId ? `Diperbarui: ${ageLabel}` : isZh ? `同步于：${ageLabel}` : `Updated: ${ageLabel}`);
  }

  return lines.join("\n");
}

export function formatProxyCheckBadge(
  entry: ProxyCheckCacheEntry,
  locale: ResolvedLang,
  nowMs: number = Date.now()
): { label: string; title: string; stale: boolean } {
  if (locale === "zh-TW") {
    const zh = formatProxyCheckBadge(entry, "zh-CN", nowMs);
    return { ...zh, label: translateZhToTw(zh.label), title: translateZhToTw(zh.title) };
  }
  const isZh = locale === "zh-CN";
  const isKo = locale === "ko-KR";
  const isRu = locale === "ru-RU";
  const isVi = locale === "vi-VN";
  const isId = locale === "id-ID";
  const ageMs = Math.max(0, nowMs - entry.checkedAtMs);
  const stale = ageMs >= PROXY_CHECK_STALE_MS;
  const ageStr =
    ageMs < 60_000
      ? isKo
        ? "방금"
        : isRu
          ? "только что"
          : isVi
            ? "vừa xong"
            : isId
              ? "baru saja"
              : isZh
                ? "刚刚"
                : "just now"
      : isKo
        ? `${formatDurationCompact(ageMs, locale)} 전`
        : isRu
          ? `${formatDurationCompact(ageMs, locale)} назад`
          : isVi
            ? `${formatDurationCompact(ageMs, locale)} trước`
            : isId
              ? `${formatDurationCompact(ageMs, locale)} lalu`
              : isZh
              ? `${formatDurationCompact(ageMs, locale)}前`
              : `${formatDurationCompact(ageMs, locale)} ago`;
  const ipPart = entry.exitIp
    ? `${entry.exitIp}${entry.exitCountry ? ` ${entry.exitCountry}` : ""}`
    : entry.ok
      ? isKo
        ? "정상"
        : isRu
          ? "ОК"
          : isVi
            ? "OK"
            : isId
              ? "OK"
              : isZh
                ? "连通"
                : "OK"
      : isKo
        ? "실패"
        : isRu
          ? "Ошибка"
          : isVi
            ? "Lỗi"
            : isId
              ? "Gagal"
              : isZh
                ? "异常"
                : "Failed";
  const label = `${ipPart} · ${ageStr}`;
  const timeFormatted = new Date(entry.checkedAtMs).toLocaleString(isKo ? "ko-KR" : isRu ? "ru-RU" : isVi ? "vi-VN" : isId ? "id-ID" : undefined);
  const latStr = typeof entry.latencyMs === "number" ? (isRu ? ` · ${entry.latencyMs} мс` : ` · ${entry.latencyMs}ms`) : "";
  const staleNote = stale
    ? isKo
      ? "\n(4시간 이상 경과 — 다시 테스트하세요)"
      : isRu
        ? "\n(Проверено >4 ч назад — проверьте снова)"
        : isVi
          ? "\n(Đã đo >4 giờ trước — hãy kiểm tra lại)"
          : isId
            ? "\n(Diukur >4 jam lalu — uji ulang untuk menyegarkan)"
            : isZh
              ? "\n（测量已超过 4 小时，建议重新测速刷新）"
              : "\n(Measured >4h ago — re-test to refresh)"
    : "";
  const title = isKo
    ? `최근 프록시 테스트: ${ipPart}${latStr}\n측정 시각: ${timeFormatted}${staleNote}`
    : isRu
      ? `Последний тест прокси: ${ipPart}${latStr}\nВремя проверки: ${timeFormatted}${staleNote}`
      : isVi
        ? `Lần đo proxy gần nhất: ${ipPart}${latStr}\nThời gian đo: ${timeFormatted}${staleNote}`
        : isId
          ? `Tes proxy terakhir: ${ipPart}${latStr}\nDiukur pada: ${timeFormatted}${staleNote}`
          : isZh
          ? `上次代理测速：${ipPart}${latStr}\n测量时间：${timeFormatted}${staleNote}`
          : `Last proxy test: ${ipPart}${latStr}\nMeasured at: ${timeFormatted}${staleNote}`;
  return { label, title, stale };
}
