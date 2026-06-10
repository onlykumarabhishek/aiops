import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { tenantWhere, tenantData } from "@/lib/tenancy";
import { errorBudget, burnAlert } from "@/lib/observability";
import { z } from "zod";

export const dynamic = "force-dynamic";

const CreateSchema = z.object({
  service:    z.string().min(1),
  name:       z.string().min(1),
  objective:  z.number().min(1).max(100).default(99.9),
  windowDays: z.number().int().min(1).max(90).default(30),
  sliSource:  z.string().optional(),
});

const EvaluateSchema = z.object({
  id:    z.string().min(1),
  good:  z.number().min(0),
  total: z.number().min(0),
});

// GET — list SLOs for the tenant.
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const slos = await prisma.serviceLevelObjective.findMany({ where: tenantWhere(session), orderBy: { updatedAt: "desc" } });
  return NextResponse.json({ ok: true, slos });
}

// POST — define an SLO.
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const parsed = CreateSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });
  const slo = await prisma.serviceLevelObjective.create({ data: tenantData(session, { ...parsed.data, sliSource: parsed.data.sliSource ?? "" }) });
  return NextResponse.json({ ok: true, slo }, { status: 201 });
}

// PATCH — evaluate an SLO against observed good/total events; returns error budget + burn alert.
export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const parsed = EvaluateSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  const slo = await prisma.serviceLevelObjective.findFirst({ where: tenantWhere(session, { id: parsed.data.id }) });
  if (!slo) return NextResponse.json({ ok: false, error: "SLO not found" }, { status: 404 });

  const budget = errorBudget(parsed.data.good, parsed.data.total, slo.objective);
  await prisma.serviceLevelObjective.update({ where: { id: slo.id }, data: { lastSli: budget.sli, lastEvaluated: new Date() } });

  return NextResponse.json({ ok: true, budget, alert: burnAlert(budget.burnRate) });
}
