import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { z } from "zod";

export const dynamic = "force-dynamic";

const CreateStackSchema = z.object({
  name:        z.string().min(1).max(120),
  provider:    z.enum(["aws", "azure", "gcp"]),
  description: z.string().max(1000).optional(),
  terraform:   z.string().optional(),
});

function ctx(session: unknown) {
  const u = (session as { user?: { id?: string; org?: string } })?.user;
  return { userId: u?.id ?? "", orgId: u?.org ?? "" };
}

// GET /api/iac/stacks — list stacks for the caller's org (falling back to user).
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const { userId, orgId } = ctx(session);

  const stacks = await prisma.stack.findMany({
    where: orgId ? { orgId } : { userId },
    orderBy: { updatedAt: "desc" },
  });
  return NextResponse.json({ ok: true, stacks });
}

// POST /api/iac/stacks — create a stack.
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const { userId, orgId } = ctx(session);

  const parsed = CreateStackSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  const stack = await prisma.stack.create({
    data: {
      orgId,
      userId,
      name:        parsed.data.name,
      provider:    parsed.data.provider,
      description: parsed.data.description ?? "",
      terraform:   parsed.data.terraform ?? "",
      status:      "active",
    },
  });

  // Initialise an empty, unlocked state version.
  await prisma.stateVersion.create({
    data: { stackId: stack.id, orgId, version: 1, state: "{}", lockId: "", lockedBy: "" },
  });

  return NextResponse.json({ ok: true, stack }, { status: 201 });
}
