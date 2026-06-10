/**
 * Unified observability primitives.
 *
 *  - SLO math: SLI, error budget, budget burn rate (Google SRE model).
 *  - Cross-cloud series normalization: map AWS CloudWatch / Azure Monitor / GCP
 *    Monitoring metric payloads into one `UnifiedPoint[]` shape so a single UI
 *    can render any provider's signals.
 *
 * Pure and unit-tested.
 */

const round = (n: number, d = 2) => { const f = 10 ** d; return Math.round(n * f) / f; };

/** Service Level Indicator as a percentage of good events. */
export function computeSli(good: number, total: number): number {
  if (total <= 0) return 100;
  return round((good / total) * 100, 3);
}

export interface ErrorBudgetResult {
  sli: number;                 // observed success %
  objective: number;           // target success % (e.g. 99.9)
  budgetConsumedPct: number;   // % of the allowed error budget used
  budgetRemainingPct: number;  // % of the allowed error budget remaining
  burnRate: number;            // actual failure rate ÷ allowed failure rate (1.0 = on budget)
  healthy: boolean;            // sli >= objective
}

/**
 * Error budget for a window. objective is the success target as a percentage
 * (99.9 means 0.1% allowed failures).
 */
export function errorBudget(good: number, total: number, objective: number): ErrorBudgetResult {
  const sli = computeSli(good, total);
  const allowedFailurePct = 100 - objective;
  const actualFailurePct = 100 - sli;
  const rawConsumed = allowedFailurePct <= 0 ? (actualFailurePct > 0 ? 100 : 0) : (actualFailurePct / allowedFailurePct) * 100;
  const consumed = Math.min(100, Math.max(0, rawConsumed)); // cap at 100% — overage is expressed by burnRate
  const burn = allowedFailurePct <= 0 ? (actualFailurePct > 0 ? Infinity : 0) : actualFailurePct / allowedFailurePct;
  return {
    sli,
    objective,
    budgetConsumedPct: round(consumed),
    budgetRemainingPct: round(100 - consumed),
    burnRate: burn === Infinity ? Infinity : round(burn),
    healthy: sli >= objective,
  };
}

/** Multi-window burn-rate alert classification (fast/slow burn). */
export function burnAlert(burnRate: number): "none" | "slow" | "fast" | "critical" {
  if (!isFinite(burnRate)) return "critical";
  if (burnRate >= 14.4) return "critical"; // exhausts a 30-day budget in ~2 days
  if (burnRate >= 6) return "fast";
  if (burnRate > 1) return "slow";
  return "none";
}

export interface UnifiedPoint { time: string; value: number }

type Provider = "aws" | "azure" | "gcp";

/**
 * Normalize a provider metric payload into UnifiedPoint[].
 *  - aws:   [{ Timestamp, Average|Maximum|Sum }]
 *  - azure: [{ timeStamp, average|total|maximum }]
 *  - gcp:   [{ interval: { endTime }, value: { doubleValue|int64Value } }]
 */
export function normalizeSeries(provider: Provider, raw: unknown[]): UnifiedPoint[] {
  if (!Array.isArray(raw)) return [];
  const out: UnifiedPoint[] = [];
  for (const p of raw as Record<string, unknown>[]) {
    if (provider === "aws") {
      const t = p.Timestamp ?? p.timestamp;
      const v = p.Average ?? p.Maximum ?? p.Sum ?? p.Minimum;
      if (t != null && v != null) out.push({ time: new Date(t as string).toISOString(), value: Number(v) });
    } else if (provider === "azure") {
      const t = p.timeStamp ?? p.timestamp;
      const v = p.average ?? p.total ?? p.maximum ?? p.count;
      if (t != null && v != null) out.push({ time: new Date(t as string).toISOString(), value: Number(v) });
    } else if (provider === "gcp") {
      const interval = p.interval as { endTime?: string } | undefined;
      const value = p.value as { doubleValue?: number; int64Value?: string | number } | undefined;
      const t = interval?.endTime;
      const v = value?.doubleValue ?? value?.int64Value;
      if (t != null && v != null) out.push({ time: new Date(t).toISOString(), value: Number(v) });
    }
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}
