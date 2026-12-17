import test from "node:test";
import assert from "node:assert/strict";
import {
  aggregateUsageLedger,
  estimateTextTokens,
  formatCompactTokens,
  usageSummaryToCsv,
} from "../shared/usage";
import type { UsageLedger } from "../shared/types";

test("estimateTextTokens handles CJK and English text reasonably", () => {
  assert.equal(estimateTextTokens(""), 0);
  assert.equal(estimateTextTokens("   "), 0);
  assert.equal(estimateTextTokens("hello world"), 3); // 11 * 0.25 = 2.75 -> 3
  assert.equal(estimateTextTokens("你好世界"), 3); // 4 * 0.75 = 3
  assert.ok(estimateTextTokens("用 TypeScript 写一个快速排序") >= 8);
});

test("aggregateUsageLedger filters date ranges and merges Muse + BYOK rows", () => {
  const ledger: UsageLedger = {
    version: 1,
    updatedAtMs: 1700000000000,
    days: [
      {
        date: "2026-12-01",
        museAccounts: {
          acc1: {
            accountId: "acc1",
            alias: "主号",
            turns: 5,
            estimatedInputTokens: 500,
            estimatedOutputTokens: 1200,
            quotaDeltaPercent: 12,
            lastSeenUsedPercent: 30,
          },
        },
        byokModels: {
          "muse_code::p1::gemini-2.5-pro": {
            source: "muse_code",
            providerId: "p1",
            providerName: "OpenRouter",
            model: "gemini-2.5-pro",
            requests: 4,
            inputTokens: 2000,
            outputTokens: 1000,
            totalTokens: 3000,
            exactRequests: 4,
          },
        },
      },
      {
        date: "2026-12-17",
        museAccounts: {
          acc1: {
            accountId: "acc1",
            alias: "主号",
            turns: 2,
            estimatedInputTokens: 300,
            estimatedOutputTokens: 700,
            quotaDeltaPercent: 5,
            lastSeenUsedPercent: 35,
          },
        },
        byokModels: {
          "muse_code::p1::gemini-2.5-pro": {
            source: "muse_code",
            providerId: "p1",
            providerName: "OpenRouter",
            model: "gemini-2.5-pro",
            requests: 2,
            inputTokens: 1500,
            outputTokens: 500,
            totalTokens: 2000,
            exactRequests: 2,
          },
          "group_chat::ext1::gpt-4.1": {
            source: "group_chat",
            providerId: "ext1",
            providerName: "OpenAI",
            model: "gpt-4.1",
            requests: 1,
            inputTokens: 400,
            outputTokens: 200,
            totalTokens: 600,
            exactRequests: 1,
          },
        },
      },
    ],
  };

  const now = new Date(2026, 11, 17, 15, 0, 0);
  const today = aggregateUsageLedger(ledger, "today", now);
  assert.equal(today.museTotalTurns, 2);
  assert.equal(today.museEstimatedTotalTokens, 1000);
  assert.equal(today.museTotalQuotaDeltaPercent, 5);
  assert.equal(today.byokTotalRequests, 3);
  assert.equal(today.byokTotalTokens, 2600);
  assert.equal(today.byokRows.length, 2);

  const all = aggregateUsageLedger(ledger, "all", now);
  assert.equal(all.museTotalTurns, 7);
  assert.equal(all.museEstimatedTotalTokens, 2700);
  assert.equal(all.museTotalQuotaDeltaPercent, 17);
  assert.equal(all.byokTotalTokens, 5600);
  assert.equal(all.byokRows[0].totalTokens, 5000);

  const csv = usageSummaryToCsv(all);
  assert.match(csv, /muse_account,muse_web,主号,acc1,7,800,1900,2700,17,estimated/);
  assert.match(csv, /byok_external,muse_code,OpenRouter,gemini-2\.5-pro,6,3500,1500,5000,,exact/);
  assert.equal(formatCompactTokens(1_250_000), "1.25M");
  assert.equal(formatCompactTokens(12_340), "12.3K");
});
