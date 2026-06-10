import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { z } from "zod";

export const dynamic = "force-dynamic";

const ScenarioSchema = z.object({
  name:      z.string().min(1).max(120),
  currency:  z.string().max(8).default("USD"),
  wacc:      z.number().min(0).max(1).default(0.10),
  yoy:       z.record(z.string(), z.number()).default({}),
  committed: z.array(z.string()).default([]),
  summary:   z.object({
    npvBase: z.number().optional(),
    npvOpt: z.number().optional(),
    committedSaving: z.number().optional(),
  }).default({}),
});

function getUserId(session: unknown): string | null {
  return (session as { user?: { id?: string } } | null)?.user?.id ?? null;
}

interface ScenarioRow {
  id: string; name: string; currency: string; wacc: number;
  yoyJson: string; committedJson: string; summaryJson: string; createdAt: Date;
}
function mapRow(r: ScenarioRow) {
  return {
    id: r.id,
    name: r.name,
    currency: r.currency,
    wacc: r.wacc,
    yoy: safeParse(r.yoyJson, {}),
    committed: safeParse<string[]>(r.committedJson, []),
    summary: safeParse(r.summaryJson, {}),
    createdAt: r.createdAt,
  };
}
function safeParse<T>(s: string, fallback: T): T {
  try { return JSON.parse(s) as T; } catch { return fallback; }
}

export async function GET() {
  const session = await getServerSession(authOptions);
  const userId = getUserId(session);
  if (!userId) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const rows = await prisma.tcoScenario.findMany({ where: { userId }, orderBy: { createdAt: "desc" } });
  return NextResponse.json({ ok: true, scenarios: rows.map(mapRow) });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = getUserId(session);
  if (!userId) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const parsed = ScenarioSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  const { name, currency, wacc, yoy, committed, summary } = parsed.data;
  const created = await prisma.tcoScenario.create({
    data: {
      userId, name, currency, wacc,
      yoyJson: JSON.stringify(yoy),
      committedJson: JSON.stringify(committed),
      summaryJson: JSON.stringify(summary),
    },
  });
  return NextResponse.json({ ok: true, scenario: mapRow(created) }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = getUserId(session);
  if (!userId) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const { id } = await req.json().catch(() => ({ id: "" }));
  if (!id) return NextResponse.json({ ok: false, error: "Missing id" }, { status: 400 });
  await prisma.tcoScenario.deleteMany({ where: { id, userId } });
  return NextResponse.json({ ok: true });
}
