/**
 * Multi-tenancy helpers.
 *
 * The platform historically isolated data per-user (userId on every resource).
 * This introduces organization scoping so members of the same org share org
 * resources, governed by an org admin — without breaking existing single users.
 *
 * Design (non-breaking by construction):
 *   - `tenantWhere` scopes a query to `{ OR: [{ orgId }, { userId }] }` when the
 *     caller has an org. A user therefore ALWAYS still sees their own rows, and
 *     ADDITIONALLY sees their org's rows. It can never expose another org's data
 *     (a row matches only if its orgId equals the caller's org, or it is the
 *     caller's own row). When the caller has no org, it falls back to `{ userId }`
 *     — exactly the previous behaviour.
 *   - `tenantData` stamps both userId and orgId on writes so new rows are
 *     org-scoped going forward; a backfill (scripts/backfill-org.ts) sets orgId
 *     on historical rows.
 *
 * Pure and unit-tested.
 */

export interface SessionLike {
  // name/email/image are included so next-auth's `Session` is structurally
  // assignable (avoids TS weak-type "no common properties" errors). Only
  // id/org/role are read.
  user?: { id?: string; org?: string; role?: string; name?: string | null; email?: string | null; image?: string | null } | null;
}

export interface TenantContext {
  userId: string;
  orgId: string;
  role: string;
}

export function getTenant(session: SessionLike | null | undefined): TenantContext {
  const u = session?.user;
  return { userId: u?.id ?? "", orgId: u?.org ?? "", role: u?.role ?? "viewer" };
}

/**
 * Returns a Prisma `where` clause scoped to the caller's tenant.
 * @param extra additional conditions ANDed with the tenant scope.
 */
export function tenantWhere<T extends Record<string, unknown>>(
  session: SessionLike | null | undefined,
  extra: T = {} as T
): Record<string, unknown> {
  const { userId, orgId } = getTenant(session);
  const scope: Record<string, unknown> = orgId
    ? { OR: [{ orgId }, { userId }] }
    : { userId };
  return { ...scope, ...extra };
}

/** Stamps tenant identity onto a create/update payload. */
export function tenantData<T extends Record<string, unknown>>(
  session: SessionLike | null | undefined,
  data: T = {} as T
): T & { userId: string; orgId: string } {
  const { userId, orgId } = getTenant(session);
  return { ...data, userId, orgId };
}

/** True if the caller is an admin (org-scoped admin governs only their own org). */
export function isOrgAdmin(session: SessionLike | null | undefined): boolean {
  return getTenant(session).role === "admin";
}

/**
 * Guard for direct object access: confirms a fetched resource belongs to the
 * caller's tenant (same org, or owned by the caller). Use after a findFirst by
 * id to prevent cross-tenant access via guessed ids.
 */
export function belongsToTenant(
  session: SessionLike | null | undefined,
  resource: { userId?: string; orgId?: string } | null | undefined
): boolean {
  if (!resource) return false;
  const { userId, orgId } = getTenant(session);
  if (orgId && resource.orgId && resource.orgId === orgId) return true;
  return Boolean(userId && resource.userId === userId);
}
