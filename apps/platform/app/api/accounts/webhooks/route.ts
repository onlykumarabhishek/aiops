import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/db";
import { encrypt, decrypt } from "@/lib/crypto";
import { tenantWhere, tenantData } from "@/lib/tenancy";
import { z } from "zod";

export const dynamic = "force-dynamic";

const WebhookSchema = z.object({
  name:    z.string().min(1).max(100),
  type:    z.enum(["slack", "teams"]),
  url:     z.string().url().max(2048),
  enabled: z.boolean().default(true),
});

const PatchWebhookSchema = z.object({
  enabled:    z.boolean().optional(),
  lastTested: z.string().nullable().optional(),
  lastTestOk: z.boolean().nullable().optional(),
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

  const webhooks = await prisma.alertWebhook.findMany({ where: tenantWhere(sess(ctx)), orderBy: { createdAt: "asc" } });

  return NextResponse.json({
    ok: true,
    webhooks: webhooks.map((w: { id: string; name: string; type: string; enabled: boolean; lastTested: string | null; lastTestOk: boolean | null; urlEncrypted: string }) => ({
      id:         w.id,
      name:       w.name,
      type:       w.type,
      enabled:    w.enabled,
      lastTested: w.lastTested,
      lastTestOk: w.lastTestOk,
      // Mask URL — only return first 30 chars + stars
      urlPreview: decrypt(w.urlEncrypted).slice(0, 30) + "••••••",
    })),
  });
}

export async function POST(req: NextRequest) {
  const ctx = await getCtx(req);
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = WebhookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: parsed.error.issues[0].message }, { status: 400 });
  }

  const { name, type, url, enabled } = parsed.data;
  const webhook = await prisma.alertWebhook.create({
    data: tenantData(sess(ctx), { name, type, urlEncrypted: encrypt(url), enabled }),
  });

  return NextResponse.json({ ok: true, id: webhook.id });
}

export async function DELETE(req: NextRequest) {
  const ctx = await getCtx(req);
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const webhook = await prisma.alertWebhook.findFirst({ where: tenantWhere(sess(ctx), { id }) });
  if (!webhook) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await prisma.alertWebhook.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: NextRequest) {
  const ctx = await getCtx(req);
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { id, ...rest } = body;
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const parsed = PatchWebhookSchema.safeParse(rest);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: parsed.error.issues[0].message }, { status: 400 });
  }

  const webhook = await prisma.alertWebhook.findFirst({ where: tenantWhere(sess(ctx), { id }) });
  if (!webhook) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await prisma.alertWebhook.update({
    where: { id },
    data: parsed.data,
  });

  return NextResponse.json({ ok: true });
}
