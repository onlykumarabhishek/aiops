import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/db";
import { tenantWhere, tenantData } from "@/lib/tenancy";
import { z } from "zod";

export const dynamic = "force-dynamic";

const RuleSchema = z.object({
  name:         z.string().min(1).max(128),
  condition:    z.enum(["instance_stopped", "cpu_high", "status_check_failed", "instance_terminated"]),
  threshold:    z.number().min(0).max(100).optional(),
  action:       z.enum(["start", "reboot", "notify", "scale_out"]),
  status:       z.enum(["active", "paused"]).default("active"),
  cooldownMins: z.number().min(0).max(10080).default(10),
});

const PatchRuleSchema = z.object({
  name:         z.string().min(1).max(128).optional(),
  condition:    z.enum(["instance_stopped", "cpu_high", "status_check_failed", "instance_terminated"]).optional(),
  threshold:    z.number().min(0).max(100).optional(),
  action:       z.enum(["start", "reboot", "notify", "scale_out"]).optional(),
  status:       z.enum(["active", "paused"]).optional(),
  cooldownMins: z.number().min(0).max(10080).optional(),
});

async function getCtx(req: NextRequest): Promise<{ userId: string; orgId: string } | null> {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  if (!token?.id) return null;
  return { userId: token.id as string, orgId: (token.org as string) ?? "" };
}
const sess = (c: { userId: string; orgId: string }) => ({ user: { id: c.userId, org: c.orgId } });

export async function GET(req: NextRequest) {
  const ctx = await getCtx(req);
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const rules = await prisma.healingRule.findMany({ where: tenantWhere(sess(ctx)), orderBy: { createdAt: "asc" } });
  return NextResponse.json({ ok: true, rules });
}

export async function POST(req: NextRequest) {
  const ctx = await getCtx(req);
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = RuleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: parsed.error.issues[0].message }, { status: 400 });
  }

  const rule = await prisma.healingRule.create({ data: tenantData(sess(ctx), parsed.data) });
  return NextResponse.json({ ok: true, rule });
}

export async function PATCH(req: NextRequest) {
  const ctx = await getCtx(req);
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { id, ...rest } = body;
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const parsed = PatchRuleSchema.safeParse(rest);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: parsed.error.issues[0].message }, { status: 400 });
  }

  const rule = await prisma.healingRule.findFirst({ where: tenantWhere(sess(ctx), { id }) });
  if (!rule) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const updated = await prisma.healingRule.update({ where: { id }, data: parsed.data });
  return NextResponse.json({ ok: true, rule: updated });
}

export async function DELETE(req: NextRequest) {
  const ctx = await getCtx(req);
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const rule = await prisma.healingRule.findFirst({ where: tenantWhere(sess(ctx), { id }) });
  if (!rule) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await prisma.healingRule.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
