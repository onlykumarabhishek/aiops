/**
 * Unit-economics FinOps.
 *
 * Pure cost-analytics primitives for showback/chargeback, shared-cost
 * distribution, spend forecasting and unit economics. Fed by cost line items
 * (from Cost Explorer / Cost Management / billing export); all functions are
 * deterministic and unit-tested.
 */

export interface CostLineItem {
  service: string;
  cost: number;
  tags?: Record<string, string>;
}

export interface Allocation {
  key: string;
  cost: number;
  percentage: number;
}

export interface AllocationReport {
  tagKey: string;
  total: number;
  allocated: number;
  unallocated: number;
  allocations: Allocation[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Group cost by a tag value (e.g. team, cost-center). Untagged → "unallocated". */
export function allocateByTag(items: CostLineItem[], tagKey: string): AllocationReport {
  const byKey = new Map<string, number>();
  let total = 0, unallocated = 0;
  for (const it of items) {
    total += it.cost;
    const key = it.tags?.[tagKey];
    if (!key) { unallocated += it.cost; continue; }
    byKey.set(key, (byKey.get(key) ?? 0) + it.cost);
  }
  const allocated = total - unallocated;
  const allocations: Allocation[] = [...byKey.entries()]
    .map(([key, cost]) => ({ key, cost: round2(cost), percentage: total ? round2((cost / total) * 100) : 0 }))
    .sort((a, b) => b.cost - a.cost);
  return { tagKey, total: round2(total), allocated: round2(allocated), unallocated: round2(unallocated), allocations };
}

/**
 * Distribute a pool of shared/untagged cost across allocations.
 *  - "even"         : split equally across teams
 *  - "proportional" : split in proportion to each team's existing spend
 */
export function distributeShared(allocations: Allocation[], sharedCost: number, method: "even" | "proportional"): Allocation[] {
  if (allocations.length === 0 || sharedCost <= 0) return allocations;
  const base = allocations.reduce((s, a) => s + a.cost, 0);
  const total = base + sharedCost;
  return allocations.map(a => {
    const share = method === "even"
      ? sharedCost / allocations.length
      : (base ? (a.cost / base) * sharedCost : sharedCost / allocations.length);
    const cost = round2(a.cost + share);
    return { key: a.key, cost, percentage: total ? round2((cost / total) * 100) : 0 };
  });
}

export interface Forecast {
  slope: number;
  intercept: number;
  forecast: number[];
}

/** Ordinary least-squares projection of a spend series. */
export function forecastSpend(history: number[], periodsAhead = 1): Forecast {
  const n = history.length;
  if (n === 0) return { slope: 0, intercept: 0, forecast: Array(periodsAhead).fill(0) };
  if (n === 1) return { slope: 0, intercept: history[0], forecast: Array(periodsAhead).fill(history[0]) };
  const xs = history.map((_, i) => i);
  const sumX = xs.reduce((a, b) => a + b, 0);
  const sumY = history.reduce((a, b) => a + b, 0);
  const sumXY = xs.reduce((a, x, i) => a + x * history[i], 0);
  const sumXX = xs.reduce((a, x) => a + x * x, 0);
  const denom = n * sumXX - sumX * sumX;
  const slope = denom === 0 ? 0 : (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  const forecast = Array.from({ length: periodsAhead }, (_, k) => round2(Math.max(0, slope * (n + k) + intercept)));
  return { slope: round2(slope), intercept: round2(intercept), forecast };
}

/** Linear projection of month-end spend from spend-to-date. */
export function projectMonthEnd(spendToDate: number, dayOfMonth: number, daysInMonth: number): number {
  if (dayOfMonth <= 0) return 0;
  return round2((spendToDate / dayOfMonth) * daysInMonth);
}

/** Cost per unit of business value (e.g. $ per active user / per 1k requests). */
export function unitCost(totalCost: number, units: number): number {
  if (units <= 0) return 0;
  return round2(totalCost / units);
}

/** Budget burn status: how much of a budget is consumed and projected overage. */
export function budgetBurn(spend: number, limit: number, dayOfMonth: number, daysInMonth: number) {
  const projected = projectMonthEnd(spend, dayOfMonth, daysInMonth);
  return {
    consumedPct: limit ? round2((spend / limit) * 100) : 0,
    projected,
    projectedOverage: round2(Math.max(0, projected - limit)),
    onTrack: projected <= limit,
  };
}
