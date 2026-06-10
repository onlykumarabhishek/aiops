import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { tenantWhere, tenantData } from "@/lib/tenancy";
import { z } from "zod";

export const dynamic = "force-dynamic";

const BudgetSchema = z.object({
  name:      z.string().min(2).max(100),
  provider:  z.enum(["aws", "azure", "gcp", "all"]).default("all"),
  limitUsd:  z.number().positive(),
  alertAt:   z.number().min(1).max(100).default(80),
  period:    z.enum(["monthly", "quarterly", "yearly"]).default("monthly"),
  accountId: z.string().optional(),
});

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const budgets = await prisma.budgetAlert.findMany({ where: tenantWhere(session), orderBy: { createdAt: "desc" } });
  return NextResponse.json({ ok: true, budgets });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = BudgetSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  const budget = await prisma.budgetAlert.create({ data: tenantData(session, parsed.data) });
  return NextResponse.json({ ok: true, budget }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const { id } = await req.json();
  await prisma.budgetAlert.deleteMany({ where: tenantWhere(session, { id }) });
  return NextResponse.json({ ok: true });
}
