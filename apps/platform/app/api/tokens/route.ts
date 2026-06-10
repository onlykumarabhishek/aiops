import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { z } from "zod";
import crypto from "crypto";

export const dynamic = "force-dynamic";

const CreateSchema = z.object({ name: z.string().min(1).max(100) });

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = (session.user as { id: string }).id;

  const tokens = await prisma.apiToken.findMany({
    where: { userId },
    select: { id: true, name: true, lastUsed: true, expiresAt: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ ok: true, tokens });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = (session.user as { id: string }).id;

  const body = await req.json();
  const parsed = CreateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  const rawToken = `expleo_${crypto.randomBytes(32).toString("hex")}`;
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");

  const record = await prisma.apiToken.create({
    data: { userId, name: parsed.data.name, tokenHash },
    select: { id: true, name: true, createdAt: true },
  });

  return NextResponse.json({ ok: true, id: record.id, name: record.name, token: rawToken }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = (session.user as { id: string }).id;

  const { id } = await req.json();
  await prisma.apiToken.deleteMany({ where: { id, userId } });
  return NextResponse.json({ ok: true });
}
