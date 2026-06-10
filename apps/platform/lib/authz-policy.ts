/**
 * Centralised authorization policy.
 *
 * This is the single source of truth for *which role* is required to call a
 * given API route. It is enforced uniformly in `middleware.ts` so that every
 * route is governed, regardless of whether the individual handler remembers to
 * check. Individual sensitive routes (e.g. /api/users) keep their own
 * `requireRole` check as defense-in-depth.
 *
 * The module is intentionally pure (no Next.js / network imports) so the policy
 * can be unit-tested in isolation — see __tests__/authz-policy.test.ts.
 *
 * Role hierarchy: admin (3) > developer (2) > viewer (1).
 * Reads default to `viewer` (any authenticated user). State-changing or
 * action/governance routes require `developer` or `admin`.
 */

export type Role = "admin" | "developer" | "viewer";

const RANK: Record<Role, number> = { admin: 3, developer: 2, viewer: 1 };

/** True if `userRole` meets or exceeds the `required` role. */
export function roleSatisfies(userRole: string | undefined | null, required: Role): boolean {
  return (RANK[(userRole as Role)] ?? 0) >= RANK[required];
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Whether an HTTP method changes state (used to gate writes vs reads). */
export function isMutating(method: string): boolean {
  return MUTATING_METHODS.has(method.toUpperCase());
}

/**
 * Returns the minimum role required to call `path` with `method`.
 * Always returns at least "viewer" — i.e. authentication is always required;
 * public paths are filtered out earlier in middleware before this is consulted.
 */
export function requiredRoleFor(method: string, path: string): Role {
  const m = method.toUpperCase();
  const mutating = isMutating(m);

  // ── Admin-only domains ─────────────────────────────────────────────
  if (path.startsWith("/api/users")) return "admin";            // user & role management
  if (path.startsWith("/api/tokens")) return "admin";           // API token issuance/revocation
  if (path.startsWith("/api/approvals") && mutating) return "admin"; // approval decisions are a control gate

  // ── Developer+ : state-changing, action, or external-egress routes ──
  if (path.startsWith("/api/agent/run")) return "developer";    // agent can take operational actions
  if (path.startsWith("/api/iac/")) return "developer";         // generate + apply infrastructure
  if (path.startsWith("/api/infra/") && mutating) return "developer";  // heal / bootstrap / remediate
  if (/^\/api\/cloud\/[^/]+\/actions/.test(path)) return "developer";  // start/stop/terminate resources
  if (path.startsWith("/api/accounts") && mutating) return "developer"; // store/modify cloud credentials
  if (path.startsWith("/api/scheduler") && mutating) return "developer";
  if (path.startsWith("/api/incidents") && mutating) return "developer";
  if (path.startsWith("/api/drift") && mutating) return "developer";   // scan/resolve drift
  if (path.startsWith("/api/budget-alerts") && mutating) return "developer";
  if (path.startsWith("/api/compliance") && mutating) return "developer"; // apply tags / remediate
  if (path.startsWith("/api/alerts/")) return "developer";      // sends notifications to external webhooks
  if (path.startsWith("/api/catalog/scaffold")) return "developer"; // scaffolding can create real infrastructure
  if (path.startsWith("/api/cicd/") && mutating) return "developer"; // create pipelines / trigger runs
  if (path.startsWith("/api/llmops/") && mutating) return "developer"; // ingest telemetry / manage prompt registry
  // security findings: POST is a read-only posture scan (viewer); PATCH/PUT/DELETE mutate finding state
  if (path.startsWith("/api/security/") && mutating && m !== "POST") return "developer";

  // ── Everything else: any authenticated user ───────────────────────
  // dashboards, inventory, monitoring, read-only cloud queries, chat,
  // cost/anomaly/report computations, assessments, own audit trail.
  return "viewer";
}
