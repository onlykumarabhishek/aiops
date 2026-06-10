import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { tenantWhere } from "@/lib/tenancy";
import { forecastSpend, budgetBurn } from "@/lib/finops";
import { z } from "zod";

export const dynamic = "force-dynamic";

const ForecastSchema = z.object({
  history:      z.array(z.number()).optional(),  // explicit spend series
  budgetId:     z.string().optional(),           // or derive from a budget's snapshots
  periodsAhead: z.number().int().min(1).max(24).default(3),
});

// POST — forecast spend from an explicit series or a budget's snapshot history.
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const parsed = ForecastSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });
  const { history, budgetId, periodsAhead } = parsed.data;

  let series = history ?? [];
  let budgetContext: unknown;
  if (!series.length && budgetId) {
    const budget = await prisma.budgetAlert.findFirst({ where: tenantWhere(session, { id: budgetId }), include: { snapshots: { orderBy: { recordedAt: "asc" }, take: 24 } } });
    if (!budget) return NextResponse.json({ ok: false, error: "Budget not found" }, { status: 404 });
    series = (budget.snapshots as Array<{ spendUsd: number }>).map(s => s.spendUsd);
    const now = new Date();
    budgetContext = budgetBurn(budget.currentUsd, budget.limitUsd, now.getDate(), new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate());
  }

  const forecast = forecastSpend(series, periodsAhead);
  return NextResponse.json({ ok: true, history: series, forecast, budget: budgetContext });
}
