import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  try {
    const { clientId, clientSecret, tenantId, subscriptionId, startDate, endDate } = await req.json();
    if (!clientId || !clientSecret || !tenantId || !subscriptionId) {
      return NextResponse.json({ error: "Missing credentials" }, { status: 400 });
    }

    const { ClientSecretCredential } = await import("@azure/identity");
    const { CostManagementClient } = await import("@azure/arm-costmanagement");

    const credential = new ClientSecretCredential(tenantId, clientId, clientSecret);
    const client     = new CostManagementClient(credential);

    const end   = endDate   ? new Date(endDate)   : new Date();
    const start = startDate ? new Date(startDate) : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);

    const fmt = (d: Date) => d.toISOString().split("T")[0];
    const scope = `/subscriptions/${subscriptionId}`;

    const queryResult = await client.query.usage(scope, {
      type: "ActualCost",
      timeframe: "Custom",
      timePeriod: { from: start, to: end },
      dataset: {
        granularity: "Monthly",
        aggregation: { totalCost: { name: "Cost", function: "Sum" } },
        grouping: [{ type: "Dimension", name: "ServiceName" }],
      },
    });

    const rows    = queryResult.rows ?? [];
    const columns = queryResult.columns ?? [];
    const costIdx    = columns.findIndex(c => c.name === "Cost");
    const serviceIdx = columns.findIndex(c => c.name === "ServiceName");
    const dateIdx    = columns.findIndex(c => c.name === "BillingMonth" || c.name === "UsageDate");

    const byService: Record<string, number> = {};
    const byMonth:   Record<string, number> = {};

    for (const row of rows) {
      const cost    = Number(row[costIdx]    ?? 0);
      const service = String(row[serviceIdx] ?? "Other");
      const date    = String(row[dateIdx]    ?? "");
      byService[service] = (byService[service] ?? 0) + cost;
      const month = date.slice(0, 7);
      if (month) byMonth[month] = (byMonth[month] ?? 0) + cost;
    }

    const totalCost    = Object.values(byService).reduce((s, v) => s + v, 0);
    const serviceBreakdown = Object.entries(byService)
      .map(([service, cost]) => ({ service, cost: Math.round(cost * 100) / 100 }))
      .sort((a, b) => b.cost - a.cost);

    const monthlyTrend = Object.entries(byMonth)
      .map(([period, cost]) => ({ period, cost: Math.round(cost * 100) / 100 }))
      .sort((a, b) => a.period.localeCompare(b.period));

    return NextResponse.json({
      ok: true,
      currency: "USD",
      period: { start: fmt(start), end: fmt(end) },
      totalCost: Math.round(totalCost * 100) / 100,
      serviceBreakdown,
      monthlyTrend,
    });
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
