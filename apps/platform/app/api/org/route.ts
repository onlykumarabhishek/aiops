import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getTenant } from "@/lib/tenancy";

export const dynamic = "force-dynamic";

// GET /api/org — the caller's organization, members (same org only), and a
// rollup of org-scoped resources. Makes multi-tenancy visible in the UI.
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const { orgId, role } = getTenant(session);

  if (!orgId) {
    return NextResponse.json({ ok: true, org: "", role, members: [], resources: {}, note: "No organization set on your account." });
  }

  const [members, accounts, incidents, stacks, budgets] = await Promise.all([
    prisma.user.findMany({ where: { org: orgId }, select: { id: true, name: true, email: true, role: true, createdAt: true }, orderBy: { createdAt: "asc" } }),
    prisma.cloudAccount.count({ where: { orgId } }),
    prisma.incident.count({ where: { orgId, status: { not: "resolved" } } }),
    prisma.stack.count({ where: { orgId } }).catch(() => 0),
    prisma.budgetAlert.count({ where: { orgId } }),
  ]);

  const roleCounts = members.reduce((acc: Record<string, number>, m: { role: string }) => {
    acc[m.role] = (acc[m.role] ?? 0) + 1; return acc;
  }, {});

  return NextResponse.json({
    ok: true,
    org: orgId,
    role,
    members,
    roleCounts,
    resources: { accounts, openIncidents: incidents, stacks, budgets },
  });
}
