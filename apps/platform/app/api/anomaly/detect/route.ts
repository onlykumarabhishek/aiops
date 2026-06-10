/**
 * POST /api/anomaly/detect
 * Phase 3 — Statistical cost anomaly detection.
 *
 * For each budget alert belonging to the authenticated user:
 *  1. Loads the rolling spending history from BudgetSnapshot.
 *  2. Records today's currentUsd as a new snapshot.
 *  3. Computes Z-score anomaly against the rolling window.
 *  4. Optionally calls the LLM for a natural-language root-cause explanation
 *     when an anomaly is detected (AI-enhanced path).
 *
 * Returns per-budget anomaly scores and an overall platform spend health summary.
 */

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { detectAnomaly, getOpenAI, isAiEnabled, CHAT_MODEL } from "@/lib/ai";

export const dynamic = "force-dynamic";

const ROLLING_WINDOW = 12; // snapshots to include in baseline (e.g. 12 months)

export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const userId = (session.user as { id: string }).id;

  const budgets = await prisma.budgetAlert.findMany({
    where: { userId },
    include: {
      snapshots: {
        orderBy: { recordedAt: "desc" },
        take: ROLLING_WINDOW + 1,
      },
    },
  });

  if (!budgets.length) {
    return NextResponse.json({ ok: true, anomalies: [], summary: "No budget alerts configured." });
  }

  const periodLabel = new Date().toISOString().slice(0, 7); // "YYYY-MM"
  const results: AnomalyReport[] = [];

  for (const budget of budgets) {
    // Record current spend as a snapshot (idempotent per period)
    const existing = (budget.snapshots as SnapshotRow[]).find(s => s.periodLabel === periodLabel);
    if (!existing) {
      await prisma.budgetSnapshot.create({
        data: {
          budgetAlertId: budget.id,
          spendUsd:      budget.currentUsd,
          periodLabel,
        },
      });
    }

    // Build rolling history (exclude current period from baseline)
    const history = (budget.snapshots as SnapshotRow[])
      .filter(s => s.periodLabel !== periodLabel)
      .slice(0, ROLLING_WINDOW)
      .map(s => s.spendUsd);

    const anomaly = detectAnomaly(history, budget.currentUsd);
    const utilizationPct = budget.limitUsd > 0
      ? Math.round((budget.currentUsd / budget.limitUsd) * 100)
      : 0;

    let explanation: string | null = null;
    if (anomaly.isAnomaly && isAiEnabled()) {
      explanation = await generateAnomalyExplanation(budget, anomaly, history);
    }

    results.push({
      budgetId:       budget.id,
      budgetName:     budget.name,
      provider:       budget.provider,
      currentUsd:     budget.currentUsd,
      limitUsd:       budget.limitUsd,
      utilizationPct,
      period:         budget.period,
      periodLabel,
      rollingMean:    Math.round(anomaly.mean * 100) / 100,
      rollingStddev:  Math.round(anomaly.stddev * 100) / 100,
      zscore:         Math.round(anomaly.zscore * 100) / 100,
      isAnomaly:      anomaly.isAnomaly,
      anomalySeverity: anomaly.severity,
      explanation,
      historyPoints:  history.length,
    });
  }

  const anomalyCount = results.filter(r => r.isAnomaly).length;
  const criticalCount = results.filter(r => r.anomalySeverity === "critical").length;

  const overallSummary = anomalyCount === 0
    ? `All ${results.length} budget(s) are within normal spending range.`
    : `${anomalyCount} of ${results.length} budget(s) show abnormal spending patterns. ${criticalCount > 0 ? `${criticalCount} critical anomaly(ies) require immediate attention.` : ""}`.trim();

  return NextResponse.json({
    ok: true,
    anomalies: results,
    summary:   overallSummary,
    detectedAt: new Date().toISOString(),
  });
}

// ─── LLM explanation (AI-enhanced path) ──────────────────────────────────────

async function generateAnomalyExplanation(
  budget: { name: string; provider: string; currentUsd: number; limitUsd: number; period: string },
  anomaly: { mean: number; stddev: number; zscore: number; severity: string },
  history: number[]
): Promise<string | null> {
  try {
    const trend = history.length >= 2
      ? history[0] > history[history.length - 1] ? "decreasing" : "increasing"
      : "stable";

    const prompt = `You are a FinOps analyst. A cloud spending anomaly was detected.

Budget: "${budget.name}" (${budget.provider.toUpperCase()}, ${budget.period})
Current Spend: $${budget.currentUsd.toFixed(2)} of $${budget.limitUsd.toFixed(2)} limit
Rolling Average: $${anomaly.mean.toFixed(2)} ± $${anomaly.stddev.toFixed(2)}
Z-Score: ${anomaly.zscore.toFixed(2)} (${anomaly.severity} anomaly)
Historical Trend: ${trend}
History (oldest → newest): ${history.slice().reverse().map(v => `$${v.toFixed(0)}`).join(", ")}

In 2 sentences, explain the likely cause of this anomaly and recommend the single most impactful action to investigate or resolve it.`;

    const res = await getOpenAI().chat.completions.create({
      model: CHAT_MODEL,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.3,
      max_tokens: 150,
    });

    return res.choices[0].message.content?.trim() ?? null;
  } catch (err) {
    console.error("[generateAnomalyExplanation] LLM failed:", (err as Error).message);
    return null;
  }
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface SnapshotRow {
  id: string;
  spendUsd: number;
  periodLabel: string;
  recordedAt: Date;
}

interface AnomalyReport {
  budgetId:        string;
  budgetName:      string;
  provider:        string;
  currentUsd:      number;
  limitUsd:        number;
  utilizationPct:  number;
  period:          string;
  periodLabel:     string;
  rollingMean:     number;
  rollingStddev:   number;
  zscore:          number;
  isAnomaly:       boolean;
  anomalySeverity: string;
  explanation:     string | null;
  historyPoints:   number;
}
