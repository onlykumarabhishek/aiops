import { describe, it, expect } from "vitest";
import { allocateByTag, distributeShared, forecastSpend, projectMonthEnd, unitCost, budgetBurn, CostLineItem } from "@/lib/finops";

const items: CostLineItem[] = [
  { service: "ec2", cost: 100, tags: { team: "payments" } },
  { service: "rds", cost: 60, tags: { team: "payments" } },
  { service: "s3", cost: 40, tags: { team: "search" } },
  { service: "elb", cost: 50 }, // untagged
];

describe("allocateByTag", () => {
  it("groups by tag with an unallocated bucket and percentages", () => {
    const r = allocateByTag(items, "team");
    expect(r.total).toBe(250);
    expect(r.unallocated).toBe(50);
    expect(r.allocations[0]).toEqual({ key: "payments", cost: 160, percentage: 64 });
    expect(r.allocations.find(a => a.key === "search")!.cost).toBe(40);
  });
});

describe("distributeShared", () => {
  it("proportionally distributes shared cost and conserves the total", () => {
    const base = allocateByTag(items, "team");
    const charged = distributeShared(base.allocations, base.unallocated, "proportional");
    const sum = charged.reduce((s, a) => s + a.cost, 0);
    expect(Math.round(sum)).toBe(250); // 200 allocated + 50 shared
    expect(charged.find(a => a.key === "payments")!.cost).toBeGreaterThan(160);
  });
  it("evenly distributes shared cost", () => {
    const charged = distributeShared([{ key: "a", cost: 100, percentage: 50 }, { key: "b", cost: 100, percentage: 50 }], 50, "even");
    expect(charged[0].cost).toBe(125);
    expect(charged[1].cost).toBe(125);
  });
});

describe("forecastSpend", () => {
  it("projects a linear upward trend", () => {
    const f = forecastSpend([100, 200, 300, 400], 2);
    expect(f.slope).toBe(100);
    expect(f.forecast).toEqual([500, 600]);
  });
  it("handles short series", () => {
    expect(forecastSpend([], 1).forecast).toEqual([0]);
    expect(forecastSpend([42], 2).forecast).toEqual([42, 42]);
  });
});

describe("projections & unit economics", () => {
  it("projects month-end and computes overage", () => {
    expect(projectMonthEnd(300, 10, 30)).toBe(900);
    const b = budgetBurn(300, 800, 10, 30);
    expect(b.projected).toBe(900);
    expect(b.projectedOverage).toBe(100);
    expect(b.onTrack).toBe(false);
  });
  it("computes cost per unit", () => {
    expect(unitCost(1000, 250)).toBe(4);
    expect(unitCost(1000, 0)).toBe(0);
  });
});
