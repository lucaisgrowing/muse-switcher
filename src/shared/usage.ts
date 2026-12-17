import type {
  ByokModelDayUsage,
  ByokUsageSource,
  MuseAccountDayUsage,
  UsageDayBucket,
  UsageLedger,
} from "./types";

export type UsageRange = "today" | "7d" | "30d" | "all";

export interface AggregatedMuseUsageRow {
  accountId: string;
  alias: string;
  turns: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedTotalTokens: number;
  quotaDeltaPercent: number;
}

export interface AggregatedByokUsageRow {
  key: string;
  source: ByokUsageSource;
  providerId: string;
  providerName: string;
  model: string;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  exactRequests: number;
}

export interface UsageSummary {
  range: UsageRange;
  dayCount: number;
  museTotalTurns: number;
  museEstimatedInputTokens: number;
  museEstimatedOutputTokens: number;
  museEstimatedTotalTokens: number;
  museTotalQuotaDeltaPercent: number;
  byokTotalRequests: number;
  byokExactRequests: number;
  byokInputTokens: number;
  byokOutputTokens: number;
  byokTotalTokens: number;
  museRows: AggregatedMuseUsageRow[];
  byokRows: AggregatedByokUsageRow[];
  dailySeries: Array<{
    date: string;
    museEstimatedTokens: number;
    byokTokens: number;
    museTurns: number;
    byokRequests: number;
  }>;
}

/**
 * Lightweight BPE-approximate token estimator for mixed CJK + Latin text.
 * Matches the Swift and Rust native estimators.
 */
export function estimateTextTokens(text: string): number {
  const s = text.trim();
  if (!s) return 0;
  let cjk = 0;
  let other = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3400 && code <= 0x4dbf) ||
      (code >= 0x3000 && code <= 0x303f) ||
      (code >= 0xff00 && code <= 0xffef) ||
      (code >= 0x3040 && code <= 0x30ff) ||
      (code >= 0xac00 && code <= 0xd7af)
    ) {
      cjk++;
    } else {
      other++;
    }
  }
  return Math.max(1, Math.ceil(cjk * 0.75 + other * 0.25));
}

export function formatLocalDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatCompactTokens(n: number): string {
  const v = Math.max(0, Math.round(n));
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 10_000) return `${(v / 1_000).toFixed(1)}K`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(2)}K`;
  return String(v);
}

function cutoffDateKey(range: UsageRange, now: Date): string | null {
  if (range === "all") return null;
  if (range === "today") return formatLocalDateKey(now);
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - (range === "7d" ? 6 : 29));
  return formatLocalDateKey(d);
}

export function aggregateUsageLedger(
  ledger: UsageLedger | undefined | null,
  range: UsageRange,
  now: Date = new Date()
): UsageSummary {
  const cutoff = cutoffDateKey(range, now);
  const days: UsageDayBucket[] = (ledger?.days || [])
    .filter((d) => !cutoff || d.date >= cutoff)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const museMap = new Map<string, AggregatedMuseUsageRow>();
  const byokMap = new Map<string, AggregatedByokUsageRow>();
  const dailySeries: UsageSummary["dailySeries"] = [];

  let museTotalTurns = 0;
  let museEstimatedInputTokens = 0;
  let museEstimatedOutputTokens = 0;
  let museTotalQuotaDeltaPercent = 0;
  let byokTotalRequests = 0;
  let byokExactRequests = 0;
  let byokInputTokens = 0;
  let byokOutputTokens = 0;
  let byokTotalTokens = 0;

  for (const day of days) {
    let dayMuseEst = 0;
    let dayMuseTurns = 0;
    let dayByokTok = 0;
    let dayByokReq = 0;

    for (const [accId, rec] of Object.entries<MuseAccountDayUsage>(day.museAccounts || {})) {
      const inp = Math.max(0, rec.estimatedInputTokens || 0);
      const out = Math.max(0, rec.estimatedOutputTokens || 0);
      const turns = Math.max(0, rec.turns || 0);
      const qDelta = Math.max(0, rec.quotaDeltaPercent || 0);
      dayMuseEst += inp + out;
      dayMuseTurns += turns;
      museTotalTurns += turns;
      museEstimatedInputTokens += inp;
      museEstimatedOutputTokens += out;
      museTotalQuotaDeltaPercent += qDelta;

      const existing = museMap.get(accId);
      if (existing) {
        existing.alias = rec.alias || existing.alias;
        existing.turns += turns;
        existing.estimatedInputTokens += inp;
        existing.estimatedOutputTokens += out;
        existing.estimatedTotalTokens += inp + out;
        existing.quotaDeltaPercent += qDelta;
      } else {
        museMap.set(accId, {
          accountId: accId,
          alias: rec.alias || accId,
          turns,
          estimatedInputTokens: inp,
          estimatedOutputTokens: out,
          estimatedTotalTokens: inp + out,
          quotaDeltaPercent: qDelta,
        });
      }
    }

    for (const [key, rec] of Object.entries<ByokModelDayUsage>(day.byokModels || {})) {
      const reqs = Math.max(0, rec.requests || 0);
      const exactReqs = Math.max(0, rec.exactRequests || 0);
      const inp = Math.max(0, rec.inputTokens || 0);
      const out = Math.max(0, rec.outputTokens || 0);
      const tot = Math.max(inp + out, rec.totalTokens || 0);
      dayByokTok += tot;
      dayByokReq += reqs;
      byokTotalRequests += reqs;
      byokExactRequests += exactReqs;
      byokInputTokens += inp;
      byokOutputTokens += out;
      byokTotalTokens += tot;

      const existing = byokMap.get(key);
      if (existing) {
        existing.providerName = rec.providerName || existing.providerName;
        existing.requests += reqs;
        existing.exactRequests += exactReqs;
        existing.inputTokens += inp;
        existing.outputTokens += out;
        existing.totalTokens += tot;
      } else {
        byokMap.set(key, {
          key,
          source: rec.source,
          providerId: rec.providerId,
          providerName: rec.providerName || rec.providerId,
          model: rec.model || "default",
          requests: reqs,
          inputTokens: inp,
          outputTokens: out,
          totalTokens: tot,
          exactRequests: exactReqs,
        });
      }
    }

    dailySeries.push({
      date: day.date,
      museEstimatedTokens: dayMuseEst,
      byokTokens: dayByokTok,
      museTurns: dayMuseTurns,
      byokRequests: dayByokReq,
    });
  }

  const museRows = Array.from(museMap.values()).sort(
    (a, b) =>
      b.estimatedTotalTokens - a.estimatedTotalTokens ||
      b.quotaDeltaPercent - a.quotaDeltaPercent ||
      b.turns - a.turns
  );
  const byokRows = Array.from(byokMap.values()).sort(
    (a, b) => b.totalTokens - a.totalTokens || b.requests - a.requests
  );

  return {
    range,
    dayCount: days.length,
    museTotalTurns,
    museEstimatedInputTokens,
    museEstimatedOutputTokens,
    museEstimatedTotalTokens: museEstimatedInputTokens + museEstimatedOutputTokens,
    museTotalQuotaDeltaPercent,
    byokTotalRequests,
    byokExactRequests,
    byokInputTokens,
    byokOutputTokens,
    byokTotalTokens,
    museRows,
    byokRows,
    dailySeries,
  };
}

export function usageSummaryToCsv(summary: UsageSummary): string {
  const escCsv = (v: string | number) => {
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines: string[] = [
    "category,source,name,model_or_id,turns_or_requests,input_tokens,output_tokens,total_tokens,quota_delta_pct,accuracy",
  ];
  for (const m of summary.museRows) {
    lines.push(
      [
        "muse_account",
        "muse_web",
        m.alias,
        m.accountId,
        m.turns,
        m.estimatedInputTokens,
        m.estimatedOutputTokens,
        m.estimatedTotalTokens,
        m.quotaDeltaPercent,
        "estimated",
      ]
        .map(escCsv)
        .join(",")
    );
  }
  for (const b of summary.byokRows) {
    lines.push(
      [
        "byok_external",
        b.source,
        b.providerName,
        b.model,
        b.requests,
        b.inputTokens,
        b.outputTokens,
        b.totalTokens,
        "",
        b.exactRequests === b.requests ? "exact" : b.exactRequests > 0 ? "mixed" : "estimated",
      ]
        .map(escCsv)
        .join(",")
    );
  }
  return lines.join("\n");
}
