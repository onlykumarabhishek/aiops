import { describe, it, expect } from "vitest";
import { computeSli, errorBudget, burnAlert, normalizeSeries } from "@/lib/observability";

describe("computeSli", () => {
  it("returns success percentage", () => {
    expect(computeSli(99, 100)).toBe(99);
    expect(computeSli(0, 0)).toBe(100); // no events → no failures
  });
});

describe("errorBudget", () => {
  it("reports a healthy SLO within budget", () => {
    const b = errorBudget(9995, 10000, 99.9); // 99.95% vs 99.9% target
    expect(b.healthy).toBe(true);
    expect(b.budgetConsumedPct).toBeCloseTo(50, 0); // used half of the 0.1% budget
    expect(b.burnRate).toBeCloseTo(0.5, 1);
  });
  it("flags an exhausted budget when below objective", () => {
    const b = errorBudget(990, 1000, 99.9); // 99% vs 99.9%
    expect(b.healthy).toBe(false);
    expect(b.budgetConsumedPct).toBe(100);
    expect(b.burnRate).toBeGreaterThan(1);
  });
});

describe("burnAlert", () => {
  it("classifies burn rate severity", () => {
    expect(burnAlert(0.5)).toBe("none");
    expect(burnAlert(2)).toBe("slow");
    expect(burnAlert(8)).toBe("fast");
    expect(burnAlert(20)).toBe("critical");
    expect(burnAlert(Infinity)).toBe("critical");
  });
});

describe("normalizeSeries", () => {
  it("normalizes AWS, Azure and GCP payloads to a common shape", () => {
    const aws = normalizeSeries("aws", [{ Timestamp: "2026-01-01T00:00:00Z", Average: 42 }]);
    expect(aws[0]).toEqual({ time: "2026-01-01T00:00:00.000Z", value: 42 });

    const azure = normalizeSeries("azure", [{ timeStamp: "2026-01-01T00:05:00Z", average: 7 }]);
    expect(azure[0].value).toBe(7);

    const gcp = normalizeSeries("gcp", [{ interval: { endTime: "2026-01-01T00:10:00Z" }, value: { doubleValue: 3.5 } }]);
    expect(gcp[0].value).toBe(3.5);
  });
  it("sorts by time and ignores malformed points", () => {
    const r = normalizeSeries("aws", [
      { Timestamp: "2026-01-01T02:00:00Z", Average: 2 },
      { Timestamp: "2026-01-01T01:00:00Z", Average: 1 },
      { nope: true },
    ]);
    expect(r.map(p => p.value)).toEqual([1, 2]);
  });
});
