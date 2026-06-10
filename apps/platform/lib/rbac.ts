import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";

export type Role = "admin" | "developer" | "viewer";

const ROLE_HIERARCHY: Record<Role, number> = {
  admin:     3,
  developer: 2,
  viewer:    1,
};

export interface AppUser {
  id: string;
  name?: string | null;
  email?: string | null;
  role: string;
  org: string;
}

export interface AppSession {
  user: AppUser;
}

export function hasRole(userRole: string, required: Role): boolean {
  return (ROLE_HIERARCHY[userRole as Role] ?? 0) >= ROLE_HIERARCHY[required];
}

export async function requireRole(
  _req: NextRequest,
  minRole: Role
): Promise<{ session: AppSession; error?: never } | { session?: never; error: NextResponse }> {
  const raw = await getServerSession(authOptions);
  if (!raw?.user) {
    return { error: NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 }) };
  }
  const session = raw as unknown as AppSession;
  if (!hasRole(session.user.role ?? "viewer", minRole)) {
    return {
      error: NextResponse.json(
        { ok: false, error: `Insufficient permissions — requires ${minRole} or higher` },
        { status: 403 }
      ),
    };
  }
  return { session };
}
