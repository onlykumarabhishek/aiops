import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { z } from "zod";
import { requireRole, AppSession } from "@/lib/rbac";

export const dynamic = "force-dynamic";

const UpdateRoleSchema = z.object({
  userId: z.string().min(1),
  role:   z.enum(["admin", "developer", "viewer"]),
});

const DeleteUserSchema = z.object({
  userId: z.string().min(1),
});

/** GET /api/users — admin only: list all users in the org */
export async function GET(req: NextRequest) {
  const { session, error } = await requireRole(req, "admin");
  if (error) return error;

  const users = await prisma.user.findMany({
    where: { org: (session as AppSession).user.org ?? "" },
    select: { id: true, name: true, email: true, role: true, org: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({ ok: true, users });
}

/** PATCH /api/users — admin only: update role */
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireRole(req, "admin");
  if (error) return error;

  const body = await req.json();
  const parsed = UpdateRoleSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  const currentUserId = (session as AppSession).user.id;
  if (parsed.data.userId === currentUserId) {
    return NextResponse.json({ ok: false, error: "Cannot change your own role" }, { status: 400 });
  }

  const updated = await prisma.user.update({
    where: { id: parsed.data.userId },
    data: { role: parsed.data.role },
    select: { id: true, name: true, email: true, role: true },
  });

  return NextResponse.json({ ok: true, user: updated });
}

/** DELETE /api/users — admin only: remove user */
export async function DELETE(req: NextRequest) {
  const { session, error } = await requireRole(req, "admin");
  if (error) return error;

  const body = await req.json();
  const parsed = DeleteUserSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  const { userId } = parsed.data;
  const currentUserId = (session as AppSession).user.id;

  if (userId === currentUserId) {
    return NextResponse.json({ ok: false, error: "Cannot delete your own account" }, { status: 400 });
  }

  await prisma.user.delete({ where: { id: userId } });
  return NextResponse.json({ ok: true });
}
