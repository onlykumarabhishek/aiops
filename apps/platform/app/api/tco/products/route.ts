import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { SEED_PRODUCTS, type TcoProduct } from "@/lib/tco";
import { z } from "zod";

export const dynamic = "force-dynamic";

const ProductSchema = z.object({
  name:  z.string().min(1).max(120),
  bu:    z.string().max(80).default(""),
  owner: z.string().max(80).default(""),
  tier:  z.string().max(20).default("Tier-2"),
  host:  z.string().max(30).default("AWS"),
  stage: z.string().max(30).default("Production"),
  users: z.number().nonnegative().default(0),
  txn:   z.number().nonnegative().default(0),
  cloud: z.number().nonnegative().default(0),
  lic:   z.number().nonnegative().default(0),
  sup:   z.number().nonnegative().default(0),
  ppl:   z.number().nonnegative().default(0),
  onp:   z.number().nonnegative().default(0),
  hid:   z.number().nonnegative().default(0),
});

function getUserId(session: unknown): string | null {
  const u = (session as { user?: { id?: string } } | null)?.user;
  return u?.id ?? null;
}

export async function GET() {
  const session = await getServerSession(authOptions);
  const userId = getUserId(session);
  if (!userId) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const rows = await prisma.tcoProduct.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
  if (rows.length === 0) {
    // Nothing persisted yet — return demo seed (not saved) so the UI is never empty.
    return NextResponse.json({ ok: true, seeded: true, products: SEED_PRODUCTS });
  }
  const products: TcoProduct[] = rows.map(mapRow);
  return NextResponse.json({ ok: true, seeded: false, products });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = getUserId(session);
  if (!userId) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));

  // ── Bulk actions ──
  if (body.action === "seed") {
    const existing = await prisma.tcoProduct.count({ where: { userId } });
    if (existing > 0) return NextResponse.json({ ok: false, error: "Products already exist" }, { status: 409 });
    await prisma.tcoProduct.createMany({
      data: SEED_PRODUCTS.map(p => ({
        userId, name: p.name, bu: p.bu, owner: p.owner, tier: p.tier, host: p.host, stage: p.stage,
        users: p.users, txn: p.txn, cloud: p.cloud, lic: p.lic, sup: p.sup, ppl: p.ppl, onp: p.onp, hid: p.hid,
        source: "manual",
      })),
    });
    const rows = await prisma.tcoProduct.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
    return NextResponse.json({ ok: true, products: rows.map(mapRow) }, { status: 201 });
  }

  if (body.action === "derive") {
    const derived = await deriveFromCloudAccounts(userId);
    if (derived.length === 0) return NextResponse.json({ ok: false, error: "No connected cloud accounts to derive from" }, { status: 404 });
    const rows = await prisma.tcoProduct.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
    return NextResponse.json({ ok: true, derived: derived.length, products: rows.map(mapRow) }, { status: 201 });
  }

  // ── Create a single product ──
  const parsed = ProductSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  const created = await prisma.tcoProduct.create({ data: { userId, source: "manual", ...parsed.data } });
  return NextResponse.json({ ok: true, product: mapRow(created) }, { status: 201 });
}

export async function PUT(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = getUserId(session);
  if (!userId) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const id = String(body.id ?? "");
  if (!id) return NextResponse.json({ ok: false, error: "Missing id" }, { status: 400 });

  const parsed = ProductSchema.partial().safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  const res = await prisma.tcoProduct.updateMany({ where: { id, userId }, data: parsed.data });
  if (res.count === 0) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  const updated = await prisma.tcoProduct.findFirst({ where: { id, userId } });
  return NextResponse.json({ ok: true, product: updated ? mapRow(updated) : null });
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = getUserId(session);
  if (!userId) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const { id } = await req.json().catch(() => ({ id: "" }));
  if (!id) return NextResponse.json({ ok: false, error: "Missing id" }, { status: 400 });
  await prisma.tcoProduct.deleteMany({ where: { id, userId } });
  return NextResponse.json({ ok: true });
}

// ── helpers ──
interface DbRow {
  id: string; name: string; bu: string; owner: string; tier: string; host: string; stage: string;
  users: number; txn: number; cloud: number; lic: number; sup: number; ppl: number; onp: number; hid: number;
}
function mapRow(r: DbRow): TcoProduct {
  return {
    id: r.id, name: r.name, bu: r.bu, owner: r.owner, tier: r.tier, host: r.host, stage: r.stage,
    users: r.users, txn: r.txn, cloud: r.cloud, lic: r.lic, sup: r.sup, ppl: r.ppl, onp: r.onp, hid: r.hid,
  };
}

/**
 * Build TcoProduct rows from the user's connected cloud accounts.
 * Cloud cost is taken from billing data when present in liveDataJson, otherwise
 * estimated from the live resource inventory. People/support are heuristic
 * multipliers so the model is populated and editable from a real baseline.
 */
async function deriveFromCloudAccounts(userId: string): Promise<TcoProduct[]> {
  const accounts = await prisma.cloudAccount.findMany({ where: { userId, status: "connected" } });
  const created: TcoProduct[] = [];

  for (const acct of accounts) {
    let live: Record<string, unknown> = {};
    try { live = JSON.parse(acct.liveDataJson || "{}"); } catch { /* ignore */ }

    // Monthly cloud spend → annualised. Billing shapes vary by provider.
    const billing = (live.billing ?? live.cost ?? {}) as Record<string, unknown>;
    const monthly =
      Number(billing.monthToDate ?? billing.total ?? billing.amount ?? 0) || 0;

    // Fallback: estimate from counted resources if no billing figure.
    const counts = countResources(live);
    const estMonthly = monthly > 0 ? monthly : counts.total * 120; // ~$120/resource/mo baseline
    const annualCloud = Math.round(estMonthly * 12);

    const host = acct.provider === "aws" ? "AWS" : acct.provider === "azure" ? "Azure" : acct.provider === "gcp" ? "GCP" : "AWS";
    const product = {
      userId,
      name: acct.name || `${host} Account`,
      bu: "Cloud Ops",
      owner: "",
      tier: "Tier-2",
      host,
      stage: "Production",
      users: 0,
      txn: 0,
      cloud: annualCloud,
      lic: Math.round(annualCloud * 0.10),
      sup: Math.round(annualCloud * 0.25),
      ppl: Math.round(annualCloud * 0.40),
      onp: 0,
      hid: Math.round(annualCloud * 0.15),
      source: "derived",
      accountId: acct.id,
    };
    const row = await prisma.tcoProduct.create({ data: product });
    created.push(mapRow(row));
  }
  return created;
}

function countResources(live: Record<string, unknown>): { total: number } {
  let total = 0;
  for (const v of Object.values(live)) {
    if (Array.isArray(v)) total += v.length;
    else if (v && typeof v === "object") {
      for (const inner of Object.values(v as Record<string, unknown>)) {
        if (Array.isArray(inner)) total += inner.length;
      }
    }
  }
  return { total };
}
