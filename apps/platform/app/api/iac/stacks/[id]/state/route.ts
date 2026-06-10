import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { z } from "zod";
import { acquireLock, releaseLock } from "@/lib/iac-orchestrator";
import { diffState, ResourceState } from "@/lib/drift-detect";

export const dynamic = "force-dynamic";

const StateActionSchema = z.object({
  action:   z.enum(["lock", "unlock", "drift"]),
  lockId:   z.string().optional(),
  force:    z.boolean().optional(),
  // For drift: the live resource snapshot (a real impl resolves this via provider SDKs).
  live:     z.array(z.object({ id: z.string(), type: z.string(), attributes: z.record(z.string(), z.unknown()) })).optional(),
});

function uid(session: unknown) {
  return (session as { user?: { id?: string } })?.user?.id ?? "";
}

// GET — current (latest) state version for a stack.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const state = await prisma.stateVersion.findFirst({ where: { stackId: id }, orderBy: { version: "desc" } });
  if (!state) return NextResponse.json({ ok: false, error: "No state for stack" }, { status: 404 });
  return NextResponse.json({ ok: true, state, locked: Boolean(state.lockId) });
}

// POST — lock / unlock the state, or run state-based drift detection.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = uid(session);
  const { id: stackId } = await params;

  const parsed = StateActionSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });
  const { action, lockId, force, live } = parsed.data;

  const state = await prisma.stateVersion.findFirst({ where: { stackId }, orderBy: { version: "desc" } });
  if (!state) return NextResponse.json({ ok: false, error: "No state for stack" }, { status: 404 });

  if (action === "lock") {
    const res = acquireLock({ lockId: state.lockId }, lockId ?? `${userId}-${Date.now()}`, userId);
    if (!res.ok) return NextResponse.json({ ok: false, error: res.reason }, { status: 409 });
    const updated = await prisma.stateVersion.update({
      where: { id: state.id },
      data: { lockId: res.lock!.lockId, lockedBy: res.lock!.lockedBy, lockedAt: new Date() },
    });
    return NextResponse.json({ ok: true, state: updated });
  }

  if (action === "unlock") {
    const res = releaseLock({ lockId: state.lockId }, lockId ?? state.lockId, force ?? false);
    if (!res.ok) return NextResponse.json({ ok: false, error: res.reason }, { status: 409 });
    const updated = await prisma.stateVersion.update({
      where: { id: state.id },
      data: { lockId: "", lockedBy: "", lockedAt: null },
    });
    return NextResponse.json({ ok: true, state: updated });
  }

  // drift — diff recorded state against the supplied live snapshot.
  const desired: ResourceState[] = (() => {
    try { return (JSON.parse(state.state).resources ?? []) as ResourceState[]; } catch { return []; }
  })();
  const report = diffState(desired, live ?? [], { ignoreFields: ["lastModified", "updatedAt"] });

  // Persist drift items so they surface in the existing Drift UI.
  if (!report.inSync) {
    await Promise.all(report.items.map(it =>
      prisma.driftRecord.create({
        data: {
          userId, accountId: stackId, resourceId: it.resourceId,
          resourceType: it.type, resourceName: it.resourceId,
          expected: JSON.stringify(it.expected ?? {}), actual: JSON.stringify(it.actual ?? {}),
          driftFields: JSON.stringify(it.changedFields ?? [it.kind]), status: "drifted",
        },
      }).catch(() => null)
    ));
  }

  return NextResponse.json({ ok: true, report });
}
