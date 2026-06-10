import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { tenantWhere } from "@/lib/tenancy";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const take = Math.min(parseInt(req.nextUrl.searchParams.get("take") ?? "200"), 500);

  const logs = await prisma.auditLog.findMany({
    where: tenantWhere(session),
    orderBy: { createdAt: "desc" },
    take,
    include: { cloudAccount: { select: { name: true, provider: true } } },
  });

  return NextResponse.json({ ok: true, logs });
}
