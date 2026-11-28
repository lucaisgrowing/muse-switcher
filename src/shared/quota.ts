import type { MuseAccountRecord, QuotaDetail } from "./types";

export const AUTO_ROUTE_STICKY_MAX_USED_PCT = 85;
export const AUTO_ROUTE_COOLDOWN_MS = 120_000;

export interface AccountQuotaEval {
  depleted: boolean;
  stickyOk: boolean;
  tier: number;
  effectiveUsedPercent: number;
}

export function isQuotaValueDepleted(val: string | null | undefined): boolean {
  const s = (val || "").trim().toLowerCase();
  if (!s) return false;
  return (
    s.includes("已用尽") ||
    s.includes("耗尽") ||
    s.includes("depleted") ||
    s.includes("out of") ||
    s === "0%" ||
    s === "已使用 100%"
  );
}

export function isQuotaValueLow(val: string | null | undefined): boolean {
  const s = (val || "").trim().toLowerCase();
  if (!s) return false;
  return s.includes("偏低") || s.includes("low");
}

export function isQuotaValueUnlimited(val: string | null | undefined): boolean {
  const s = (val || "").trim().toLowerCase();
  return s.includes("无限") || s.includes("unlimited");
}

export function evaluateAccountQuota(acc: Pick<MuseAccountRecord, "quotaDetail" | "quotaText" | "quotaPercent">): AccountQuotaEval {
  const detail: QuotaDetail | null = acc.quotaDetail ?? null;
  if (detail) {
    const planVal = detail.planValue || "";
    const planUsed = detail.planUsedPercent;
    const extraVal = detail.extraValue || "";
    const extraUsed = detail.extraUsedPercent;

    if (isQuotaValueUnlimited(planVal)) {
      return { depleted: false, stickyOk: true, tier: 0, effectiveUsedPercent: 0 };
    }

    const planDepleted =
      (typeof planUsed === "number" && planUsed >= 100) || isQuotaValueDepleted(planVal);
    const planLow =
      !planDepleted &&
      ((typeof planUsed === "number" && planUsed >= AUTO_ROUTE_STICKY_MAX_USED_PCT) ||
        isQuotaValueLow(planVal));

    const hasExtra = Boolean(detail.extraLabel || detail.extraValue || typeof extraUsed === "number");
    const extraDepleted =
      hasExtra &&
      ((typeof extraUsed === "number" && extraUsed >= 100) || isQuotaValueDepleted(extraVal));
    const extraLow =
      hasExtra &&
      !extraDepleted &&
      ((typeof extraUsed === "number" && extraUsed >= AUTO_ROUTE_STICKY_MAX_USED_PCT) ||
        isQuotaValueLow(extraVal));

    if (planDepleted) {
      if (hasExtra && !extraDepleted) {
        const eff = typeof extraUsed === "number" ? extraUsed : extraLow ? 90 : 35;
        return {
          depleted: false,
          stickyOk: !extraLow,
          tier: extraLow ? 4 : 2,
          effectiveUsedPercent: eff,
        };
      }
      return { depleted: true, stickyOk: false, tier: 9, effectiveUsedPercent: 100 };
    }

    const eff = typeof planUsed === "number" ? planUsed : planLow ? 90 : 40;
    return {
      depleted: false,
      stickyOk: !planLow,
      tier: planLow ? 4 : 1,
      effectiveUsedPercent: eff,
    };
  }

  if (isQuotaValueDepleted(acc.quotaText)) {
    return { depleted: true, stickyOk: false, tier: 9, effectiveUsedPercent: 100 };
  }
  if (typeof acc.quotaPercent === "number" && Number.isFinite(acc.quotaPercent)) {
    const rem = Math.max(0, Math.min(100, Math.round(acc.quotaPercent)));
    const used = 100 - rem;
    if (used >= 100) {
      return { depleted: true, stickyOk: false, tier: 9, effectiveUsedPercent: 100 };
    }
    const low = used >= AUTO_ROUTE_STICKY_MAX_USED_PCT || isQuotaValueLow(acc.quotaText);
    return {
      depleted: false,
      stickyOk: !low,
      tier: low ? 4 : 2,
      effectiveUsedPercent: used,
    };
  }

  // Unknown quota: allow selection behind known healthy accounts
  return { depleted: false, stickyOk: true, tier: 3, effectiveUsedPercent: 50 };
}

export function formatRemainingExpiry(
  expiresAtMs: number | null,
  sessionOnly: boolean,
  nowMs = Date.now()
): { text: string; tone: "ok" | "warn" | "danger" | "muted" } {
  if (sessionOnly) {
    return { text: "会话 Cookie", tone: "muted" };
  }
  if (!expiresAtMs) {
    return { text: "有效期未知", tone: "muted" };
  }
  const diffMs = expiresAtMs - nowMs;
  if (diffMs <= 0) {
    return { text: "Cookie 已过期", tone: "danger" };
  }
  const hours = Math.floor(diffMs / 3600_000);
  if (hours < 24) {
    return { text: `约 ${Math.max(1, hours)} 小时后过期`, tone: "warn" };
  }
  const days = Math.floor(hours / 24);
  if (days <= 3) {
    return { text: `剩余 ${days} 天`, tone: "warn" };
  }
  return { text: `剩余 ${days} 天`, tone: "ok" };
}
