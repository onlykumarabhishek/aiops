import { NextRequest, NextResponse } from "next/server";
import { CostExplorerClient, GetCostAndUsageCommand, GetCostForecastCommand, ResultByTime, Group } from "@aws-sdk/client-cost-explorer";
import { withTimeout } from "@/lib/timeout";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  try {
    const { accessKeyId, secretAccessKey } = await req.json();
    if (!accessKeyId || !secretAccessKey) {
      return NextResponse.json({ error: "Missing credentials" }, { status: 400 });
    }

    const ce = new CostExplorerClient({
      region: "us-east-1",
      credentials: { accessKeyId, secretAccessKey },
    });

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
    const today = now.toISOString().slice(0, 10);
    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 6, 1).toISOString().slice(0, 10);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString().slice(0, 10);

    const [monthlyRes, serviceRes, forecastRes] = await Promise.allSettled([
      // Monthly spend for last 6 months
      withTimeout(ce.send(new GetCostAndUsageCommand({
        TimePeriod: { Start: sixMonthsAgo, End: today },
        Granularity: "MONTHLY",
        Metrics: ["BlendedCost"],
      })), 30_000, "GetCostAndUsage monthly"),
      // Cost by service this month
      withTimeout(ce.send(new GetCostAndUsageCommand({
        TimePeriod: { Start: startOfMonth, End: today },
        Granularity: "MONTHLY",
        Metrics: ["BlendedCost"],
        GroupBy: [{ Type: "DIMENSION", Key: "SERVICE" }],
      })), 30_000, "GetCostAndUsage by-service"),
      // 30-day forecast
      withTimeout(ce.send(new GetCostForecastCommand({
        TimePeriod: { Start: today, End: endOfMonth },
        Metric: "BLENDED_COST",
        Granularity: "MONTHLY",
      })), 30_000, "GetCostForecast"),
    ]);

    const monthly = monthlyRes.status === "fulfilled"
      ? (monthlyRes.value.ResultsByTime ?? []).map((r: ResultByTime) => ({
          period: r.TimePeriod?.Start,
          cost: parseFloat(r.Total?.BlendedCost?.Amount ?? "0"),
        }))
      : [];

    const byService = serviceRes.status === "fulfilled"
      ? (serviceRes.value.ResultsByTime?.[0]?.Groups ?? [])
          .map((g: Group) => ({ service: g.Keys?.[0], cost: parseFloat(g.Metrics?.BlendedCost?.Amount ?? "0") }))
          .sort((a: { cost: number }, b: { cost: number }) => b.cost - a.cost)
          .slice(0, 10)
      : [];

    const forecast = forecastRes.status === "fulfilled"
      ? parseFloat(forecastRes.value.Total?.Amount ?? "0")
      : null;

    return NextResponse.json({ ok: true, monthly, byService, forecast });
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
