import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { tenantWhere } from "@/lib/tenancy";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const [accounts, incidents, drifts, budgets, recentAudit, healingRules] = await Promise.all([
    prisma.cloudAccount.findMany({ where: tenantWhere(session) }),
    prisma.incident.findMany({ where: tenantWhere(session, { status: { not: "resolved" } }) }),
    prisma.driftRecord.findMany({ where: tenantWhere(session, { status: "drifted" }) }),
    prisma.budgetAlert.findMany({ where: tenantWhere(session) }),
    prisma.auditLog.findMany({ where: tenantWhere(session), orderBy: { createdAt: "desc" }, take: 10 }),
    prisma.healingRule.findMany({ where: tenantWhere(session, { status: "active" }) }),
  ]);

  // Aggregate resource counts from liveData
  let totalCompute = 0, totalStorage = 0, totalNetwork = 0;
  for (const acc of accounts) {
    const live = JSON.parse(acc.liveDataJson || "{}");
    if (live.ec2) totalCompute += (live.ec2 as unknown[]).length;
    if (live.s3)  totalStorage += (live.s3 as unknown[]).length;
    if (live.virtualMachines) totalCompute += (live.virtualMachines as unknown[]).length;
    if (live.storageAccounts) totalStorage += (live.storageAccounts as unknown[]).length;
  }

  // Budget health
  const triggeredBudgets = budgets.filter((b: { triggered: boolean }) => b.triggered).length;

  // Incident severity breakdown
  const criticalIncidents = incidents.filter((i: { severity: string }) => i.severity === "critical").length;

  return NextResponse.json({
    ok: true,
    stats: {
      connectedAccounts: accounts.filter((a: { status: string }) => a.status === "connected").length,
      totalAccounts: accounts.length,
      openIncidents: incidents.length,
      criticalIncidents,
      driftCount: drifts.length,
      totalCompute,
      totalStorage,
      totalNetwork,
      activeHealingRules: healingRules.length,
      triggeredBudgets,
    },
    recentAudit: recentAudit.map((a: {
      id: string; action: string; resourceType: string; resourceId: string;
      outcome: string; ipAddress: string; createdAt: Date;
    }) => ({
      id: a.id,
      action: a.action,
      resourceType: a.resourceType,
      resourceId: a.resourceId,
      outcome: a.outcome,
      ip: a.ipAddress,
      time: a.createdAt,
    })),
  });
}
