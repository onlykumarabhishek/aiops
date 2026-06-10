import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { allocateByTag, distributeShared, unitCost, CostLineItem } from "@/lib/finops";
import { z } from "zod";

export const dynamic = "force-dynamic";

const ShowbackSchema = z.object({
  items:  z.array(z.object({
    service: z.string(),
    cost:    z.number(),
    tags:    z.record(z.string(), z.string()).optional(),
  })),
  tagKey: z.string().default("team"),
  shared: z.object({ method: z.enum(["even", "proportional"]).default("proportional") }).optional(),
  units:  z.number().optional(),   // optional denominator for unit economics
});

// POST — showback/chargeback allocation of cost line items by a tag (team, cost-centre…).
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const parsed = ShowbackSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });
  const { items, tagKey, shared, units } = parsed.data;

  const report = allocateByTag(items as CostLineItem[], tagKey);
  const chargeback = shared && report.unallocated > 0
    ? distributeShared(report.allocations, report.unallocated, shared.method)
    : report.allocations;

  return NextResponse.json({
    ok: true,
    showback: report,
    chargeback,
    unitEconomics: units ? { units, costPerUnit: unitCost(report.total, units) } : undefined,
  });
}
