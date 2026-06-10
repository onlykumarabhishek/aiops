/**
 * IaC orchestration core — pure logic for the stack run lifecycle and remote
 * state locking. Persistence (Stack / StackRun / StateVersion) and cloud calls
 * live in the route handlers; this module is dependency-free and unit-tested so
 * the state machine and locking semantics can be verified in isolation.
 *
 * Run lifecycle (Terraform-Cloud / Spacelift style):
 *   queued → planning → (awaiting_approval | failed)
 *   awaiting_approval → applying (on approve) | discarded (on reject)
 *   applying → applied | failed
 */

export type RunStatus =
  | "queued"
  | "planning"
  | "awaiting_approval"
  | "applying"
  | "applied"
  | "failed"
  | "discarded";

export type RunEvent =
  | "start_plan"
  | "plan_ok"            // plan succeeded, policy passed → needs approval to apply
  | "plan_auto_apply"   // plan succeeded, policy passed, auto-apply enabled
  | "plan_policy_deny"  // policy denied → fail
  | "plan_error"
  | "approve"
  | "reject"
  | "apply_ok"
  | "apply_error";

const TRANSITIONS: Record<RunStatus, Partial<Record<RunEvent, RunStatus>>> = {
  queued:            { start_plan: "planning" },
  planning:          {
    plan_ok: "awaiting_approval",
    plan_auto_apply: "applying",
    plan_policy_deny: "failed",
    plan_error: "failed",
  },
  awaiting_approval: { approve: "applying", reject: "discarded" },
  applying:          { apply_ok: "applied", apply_error: "failed" },
  applied:           {},
  failed:            {},
  discarded:         {},
};

export function isTerminal(status: RunStatus): boolean {
  return status === "applied" || status === "failed" || status === "discarded";
}

export function canTransition(from: RunStatus, event: RunEvent): boolean {
  return TRANSITIONS[from]?.[event] !== undefined;
}

/** Returns the next status for an event, or throws on an invalid transition. */
export function applyEvent(from: RunStatus, event: RunEvent): RunStatus {
  const next = TRANSITIONS[from]?.[event];
  if (!next) throw new Error(`Invalid run transition: ${from} —(${event})→ ?`);
  return next;
}

// ─── Remote state locking ────────────────────────────────────────────────────
// A StateVersion row carries a lockId; a non-empty lockId means the state is
// locked. Locking prevents concurrent applies from corrupting state, mirroring
// Terraform's state lock.

export interface LockInfo {
  lockId: string;
  lockedBy: string;
}

export interface LockResult {
  ok: boolean;
  reason?: string;
  lock?: LockInfo;
}

/** Acquire the state lock. Fails if already held by a different lockId. */
export function acquireLock(current: { lockId?: string }, lockId: string, lockedBy: string): LockResult {
  if (!lockId) return { ok: false, reason: "lockId is required" };
  if (current.lockId && current.lockId !== lockId) {
    return { ok: false, reason: `State is already locked (held by ${current.lockId})` };
  }
  return { ok: true, lock: { lockId, lockedBy } };
}

/** Release the state lock. Fails if a different lockId holds it (no force). */
export function releaseLock(current: { lockId?: string }, lockId: string, force = false): LockResult {
  if (force) return { ok: true, lock: { lockId: "", lockedBy: "" } };
  if (current.lockId && current.lockId !== lockId) {
    return { ok: false, reason: `Cannot unlock — held by a different lock (${current.lockId})` };
  }
  return { ok: true, lock: { lockId: "", lockedBy: "" } };
}

export function isLocked(current: { lockId?: string }): boolean {
  return Boolean(current.lockId);
}
