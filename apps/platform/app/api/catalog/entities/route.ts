import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { tenantWhere, tenantData } from "@/lib/tenancy";
import { computeScorecard, DEFAULT_SCORECARD } from "@/lib/catalog";
import { z } from "zod";

export const dynamic = "force-dynamic";

const EntrySchema = z.object({
  name:     z.string().min(1).max(120),
  kind:     z.enum(["service", "library", "resource", "api"]).default("service"),
  owner:    z.string().max(120).default(""),
  repo:     z.string().max(300).default(""),
  docsUrl:  z.string().max(300).default(""),
  onCall:   z.string().max(120).default(""),
  tier:     z.enum(["1", "2", "3"]).default("3"),
  hasSlo:   z.boolean().optional(),
});

// GET — list catalog entities for the tenant, with computed maturity scorecards.
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const entries = await prisma.catalogEntry.findMany({ where: tenantWhere(session), orderBy: { updatedAt: "desc" } });
  return NextResponse.json({ ok: true, entries });
}

// POST — register a catalog entity (scorecard computed on write).
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const parsed = EntrySchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  const score = computeScorecard(parsed.data as Record<string, unknown>, DEFAULT_SCORECARD);
  const { hasSlo, ...rest } = parsed.data;
  const entry = await prisma.catalogEntry.create({
    data: tenantData(session, {
      ...rest,
      metadata: JSON.stringify({ hasSlo: Boolean(hasSlo) }),
      scoreJson: JSON.stringify(score),
    }),
  });
  return NextResponse.json({ ok: true, entry, score }, { status: 201 });
}
