import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { tenantWhere, tenantData, getTenant } from "@/lib/tenancy";
import { z } from "zod";

export const dynamic = "force-dynamic";

const CreateSchema = z.object({
  key:         z.string().min(2).max(120).regex(/^[a-zA-Z0-9._-]+$/, "Use letters, numbers, dot, dash, underscore"),
  name:        z.string().min(2).max(160),
  description: z.string().max(1000).default(""),
  provider:    z.string().max(40).default(""),
  model:       z.string().max(120).default(""),
  content:     z.string().min(1).max(20000),
});

const NewVersionSchema = z.object({
  templateId: z.string().min(1),
  content:    z.string().min(1).max(20000),
  changelog:  z.string().max(1000).default(""),
});

/** GET /api/llmops/prompts — list prompt templates with their version history. */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const templates = await prisma.promptTemplate.findMany({
    where: tenantWhere(session),
    orderBy: { updatedAt: "desc" },
    include: { versions: { orderBy: { version: "desc" } } },
  });

  return NextResponse.json({ ok: true, templates });
}

/** POST /api/llmops/prompts — create a template and its v1. */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = CreateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  const { key, name, description, provider, model, content } = parsed.data;
  const { orgId } = getTenant(session);
  const createdBy = session.user.name ?? session.user.email ?? "system";

  const template = await prisma.promptTemplate.create({
    data: tenantData(session, {
      key, name, description, provider, model, currentVersion: 1,
      versions: { create: { orgId, version: 1, content, changelog: "Initial version", createdBy } },
    }),
    include: { versions: true },
  });

  return NextResponse.json({ ok: true, template }, { status: 201 });
}

/** PATCH /api/llmops/prompts — publish a new version of an existing template. */
export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = NewVersionSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  const { templateId, content, changelog } = parsed.data;
  const { orgId } = getTenant(session);
  const createdBy = session.user.name ?? session.user.email ?? "system";

  const existing = await prisma.promptTemplate.findFirst({ where: tenantWhere(session, { id: templateId }) });
  if (!existing) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });

  const nextVersion = existing.currentVersion + 1;
  await prisma.promptVersion.create({
    data: { templateId, orgId, version: nextVersion, content, changelog, createdBy },
  });
  const updated = await prisma.promptTemplate.update({
    where: { id: templateId },
    data: { currentVersion: nextVersion },
    include: { versions: { orderBy: { version: "desc" } } },
  });

  return NextResponse.json({ ok: true, template: updated });
}

/** DELETE /api/llmops/prompts?id=… — remove a template (and its versions). */
export async function DELETE(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ ok: false, error: "id required" }, { status: 400 });

  await prisma.promptTemplate.deleteMany({ where: tenantWhere(session, { id }) });
  return NextResponse.json({ ok: true });
}
