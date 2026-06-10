import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { z } from "zod";
import { applyEvent, acquireLock, releaseLock, RunStatus } from "@/lib/iac-orchestrator";
import { evaluatePolicy, extractResourcesFromTerraform, PolicyConfig } from "@/lib/policy";
import { runTerraformApply, TerraformCredentials } from "@/lib/terraform-runner";

export const dynamic = "force-dynamic";

const ActionSchema = z.object({
  action: z.enum(["plan", "approve", "reject"]),
  runId:  z.string().optional(),                 // required for approve/reject
  policy: z.record(z.string(), z.unknown()).optional(),  // optional policy config for plan
  autoApply: z.boolean().optional(),
  credentials: z.record(z.string(), z.unknown()).optional(), // provider creds for apply
});

function ctx(session: unknown) {
  const u = (session as { user?: { id?: string; org?: string } })?.user;
  return { userId: u?.id ?? "", orgId: u?.org ?? "" };
}

// GET — list runs for a stack.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const runs = await prisma.stackRun.findMany({ where: { stackId: id }, orderBy: { createdAt: "desc" }, take: 50 });
  return NextResponse.json({ ok: true, runs });
}

// POST — drive the run lifecycle: plan (with policy gate), approve (apply), reject.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const { userId, orgId } = ctx(session);
  const { id: stackId } = await params;

  const parsed = ActionSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });
  const { action, runId, policy, autoApply, credentials } = parsed.data;
  const creds = (credentials ?? {}) as TerraformCredentials;

  const stack = await prisma.stack.findFirst({ where: { id: stackId } });
  if (!stack) return NextResponse.json({ ok: false, error: "Stack not found" }, { status: 404 });

  // ── PLAN: evaluate policy, set status accordingly ──────────────────────────
  if (action === "plan") {
    const resources = extractResourcesFromTerraform(stack.terraform ?? "");
    const policyResult = evaluatePolicy(resources, (policy ?? {}) as PolicyConfig);

    let status: RunStatus = applyEvent("queued", "start_plan"); // → planning
    if (policyResult.decision === "deny") {
      status = applyEvent(status, "plan_policy_deny");          // → failed
    } else if (autoApply && policyResult.decision === "pass") {
      status = applyEvent(status, "plan_auto_apply");           // → applying
    } else {
      status = applyEvent(status, "plan_ok");                   // → awaiting_approval
    }

    const planSummary = `${resources.length} resource(s) planned — policy: ${policyResult.decision}`;
    let run = await prisma.stackRun.create({
      data: {
        stackId, orgId, userId, type: "plan", status,
        planSummary, policyResult: JSON.stringify(policyResult), createdBy: userId,
      },
    });

    if (status === "applying") run = await finalizeApply(stack, orgId, run.id, userId, creds);
    return NextResponse.json({ ok: policyResult.ok, run, policy: policyResult });
  }

  // ── APPROVE / REJECT existing run ──────────────────────────────────────────
  if (!runId) return NextResponse.json({ ok: false, error: "runId is required" }, { status: 400 });
  const existing = await prisma.stackRun.findFirst({ where: { id: runId, stackId } });
  if (!existing) return NextResponse.json({ ok: false, error: "Run not found" }, { status: 404 });

  if (action === "reject") {
    const status = applyEvent(existing.status as RunStatus, "reject"); // → discarded
    const run = await prisma.stackRun.update({ where: { id: runId }, data: { status, approvedBy: userId } });
    return NextResponse.json({ ok: true, run });
  }

  // approve → applying → applied (with state lock)
  const applying = applyEvent(existing.status as RunStatus, "approve"); // → applying
  await prisma.stackRun.update({ where: { id: runId }, data: { status: applying, approvedBy: userId } });
  const run = await finalizeApply(stack, orgId, runId, userId, creds);
  return NextResponse.json({ ok: true, run });
}

/**
 * Apply: acquires the state lock, runs Terraform when the CLI is available
 * (persisting the real resulting state), otherwise records a state-version bump
 * (plan-only fallback). Releases the lock and transitions the run accordingly.
 */
async function finalizeApply(
  stack: { id: string; terraform: string; provider: string },
  orgId: string,
  runId: string,
  userId: string,
  credentials: TerraformCredentials
) {
  const stackId = stack.id;
  const lockId = `${runId}`;
  const current = await prisma.stateVersion.findFirst({ where: { stackId }, orderBy: { version: "desc" } });
  const lock = acquireLock({ lockId: current?.lockId ?? "" }, lockId, userId);
  if (!lock.ok) {
    return prisma.stackRun.update({
      where: { id: runId },
      data: { status: applyEvent("applying", "apply_error"), logs: lock.reason ?? "state locked" },
    });
  }

  // Run Terraform when available; otherwise fall back to a recorded state bump.
  const tf = await runTerraformApply({ terraform: stack.terraform, provider: stack.provider, credentials });
  const nextVersion = (current?.version ?? 0) + 1;
  const newState = tf.available && tf.ok
    ? JSON.stringify({ resources: tf.resources, outputs: tf.outputs })
    : (current?.state ?? "{}");

  await prisma.stateVersion.create({
    data: { stackId, orgId, version: nextVersion, state: newState, lockId: "", lockedBy: "" },
  });
  releaseLock({ lockId }, lockId);

  if (tf.available && !tf.ok) {
    return prisma.stackRun.update({
      where: { id: runId },
      data: { status: applyEvent("applying", "apply_error"), logs: (tf.error ?? "terraform apply failed") },
    });
  }

  const summary = tf.available
    ? `Applied via Terraform — ${tf.resources.length} resource(s), state v${nextVersion}`
    : `Recorded state v${nextVersion} (Terraform CLI unavailable — plan only)`;
  return prisma.stackRun.update({
    where: { id: runId },
    data: { status: applyEvent("applying", "apply_ok"), logs: [summary, ...tf.logs].join("\n") },
  });
}
