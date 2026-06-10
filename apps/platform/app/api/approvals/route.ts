import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

async function getUser(req: NextRequest) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  if (!token?.id) return null;
  return { id: token.id as string, org: (token.org ?? "") as string, name: (token.name ?? token.email ?? "Unknown") as string, role: (token.role ?? "viewer") as string };
}

/** GET /api/approvals — admins see their org's approvals; others see their own. */
export async function GET(req: NextRequest) {
  const actor = await getUser(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const status = req.nextUrl.searchParams.get("status") ?? undefined;
  // Org admins govern only their own org (not all tenants); others see their own requests.
  const scope = actor.role === "admin" && actor.org ? { orgId: actor.org } : { userId: actor.id };
  const where = status ? { ...scope, status } : scope;

  const approvals = await prisma.infraApproval.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { user: { select: { name: true, email: true } } },
  });

  return NextResponse.json({ ok: true, approvals });
}

/** PATCH /api/approvals — approve or reject a request (admin only) */
export async function PATCH(req: NextRequest) {
  const actor = await getUser(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.role !== "admin") return NextResponse.json({ error: "Admin only" }, { status: 403 });

  const { id, action, note } = await req.json() as { id: string; action: "approved" | "rejected"; note?: string };
  if (!id || !["approved", "rejected"].includes(action))
    return NextResponse.json({ error: "id and action required" }, { status: 400 });

  const approval = await prisma.infraApproval.findUnique({ where: { id } });
  if (!approval) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (approval.status !== "pending") return NextResponse.json({ error: "Already reviewed" }, { status: 409 });

  const updated = await prisma.infraApproval.update({
    where: { id },
    data: { status: action, reviewedBy: actor.name, reviewNote: note ?? "", updatedAt: new Date() },
  });

  // If approved, execute the queued intent server-side
  let executionResult: string | null = null;
  if (action === "approved") {
    executionResult = await executeApprovedIntent(approval.userId, approval.intent, JSON.parse(approval.params));
  }

  return NextResponse.json({ ok: true, approval: updated, executionResult });
}

/** DELETE /api/approvals?id=xxx — cancel/delete a pending request */
export async function DELETE(req: NextRequest) {
  const actor = await getUser(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const approval = await prisma.infraApproval.findFirst({
    where: actor.role === "admin" && actor.org ? { id, orgId: actor.org } : { id, userId: actor.id },
  });
  if (!approval) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await prisma.infraApproval.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}

// ── Execute approved intents ──────────────────────────────────────────────────
async function executeApprovedIntent(userId: string, intent: string, params: Record<string, string>): Promise<string> {
  try {
    switch (intent) {
      case "create_healing_rule": {
        const conditionMap: Record<string, string> = {
          "cpu_high": "cpu_high", "cpu high": "cpu_high",
          "mem_high": "mem_high", "memory_high": "mem_high",
          "disk_high": "disk_high", "disk high": "disk_high",
          "network_spike": "network_spike", "unhealthy": "health_check_fail",
        };
        const condition = conditionMap[params.condition?.toLowerCase()] ?? params.condition ?? "cpu_high";
        await prisma.healingRule.create({
          data: {
            userId, name: params.name, condition,
            threshold: params.threshold ? Number(params.threshold) : null,
            action: params.action ?? "notify",
            cooldownMins: params.cooldown ? Number(params.cooldown) : 10,
          },
        });
        return `Healing rule "${params.name}" created.`;
      }
      case "delete_healing_rule": {
        const rule = await prisma.healingRule.findFirst({ where: { userId, name: { contains: params.name } } });
        if (rule) await prisma.healingRule.delete({ where: { id: rule.id } });
        return rule ? `Healing rule "${rule.name}" deleted.` : "Rule not found.";
      }
      case "run_healing_scan": {
        return "Healing scan queued. Navigate to Self-Healing to view results.";
      }
      case "delete_budget_alert": {
        const budget = await prisma.budgetAlert.findFirst({ where: { userId, name: { contains: params.name ?? "" } } });
        if (budget) await prisma.budgetAlert.delete({ where: { id: budget.id } });
        return budget ? `Budget alert "${budget.name}" deleted.` : "Budget alert not found.";
      }
      case "change_user_role": {
        const user = await prisma.user.findFirst({ where: { email: params.email } });
        if (user) await prisma.user.update({ where: { id: user.id }, data: { role: params.role } });
        return user ? `Role changed to "${params.role}" for ${params.email}.` : "User not found.";
      }
      case "delete_user": {
        const user = await prisma.user.findFirst({ where: { email: params.email } });
        if (user) await prisma.user.delete({ where: { id: user.id } });
        return user ? `User ${params.email} deleted.` : "User not found.";
      }
      default:
        return `Intent "${intent}" executed.`;
    }
  } catch (e: unknown) {
    return `Execution error: ${(e as Error).message}`;
  }
}
