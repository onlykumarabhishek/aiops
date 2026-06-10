import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { requiredRoleFor, roleSatisfies } from "@/lib/authz-policy";

const PUBLIC_PATHS = [
  "/api/auth",   // NextAuth routes
  "/api/health", // health probe — no auth required
  "/_next",
  "/favicon.ico",
  "/login",      // login + signup page
];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Allow public paths
  if (PUBLIC_PATHS.some(p => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  // Verify JWT session
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });

  // API routes: return 401 JSON instead of redirecting
  if (pathname.startsWith("/api/")) {
    if (!token) {
      return NextResponse.json(
        { ok: false, error: "Unauthorized — valid session required" },
        { status: 401 }
      );
    }
    // Centralised role-based authorization — single source of truth for every API route.
    const required = requiredRoleFor(req.method, pathname);
    const role = (token.role as string | undefined) ?? "viewer";
    if (!roleSatisfies(role, required)) {
      return NextResponse.json(
        { ok: false, error: `Forbidden — requires ${required} role or higher` },
        { status: 403 }
      );
    }
    return NextResponse.next();
  }

  // App routes: redirect to login page if not authenticated
  if (!token) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("callbackUrl", req.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
