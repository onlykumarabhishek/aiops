import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { rateLimitAsync, getRateLimitHeaders } from "@/lib/ratelimit";

// Force dynamic rendering to prevent build-time Prisma access
export const dynamic = "force-dynamic";

const SignupSchema = z.object({
  name:     z.string().min(2).max(100),
  email:    z.string().email().max(200),
  password: z.string().min(8).max(128),
  org:      z.string().max(200).default(""),
});

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for") ?? req.headers.get("x-real-ip") ?? "unknown";
  const rl = await rateLimitAsync(`signup:${ip}`, 5, 3600); // 5 signups per hour per IP
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "Too many signup attempts. Please try again later." },
      { status: 429, headers: getRateLimitHeaders(rl, 5) }
    );
  }

  try {
    const body = await req.json();
    const parsed = SignupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: parsed.error.issues[0].message }, { status: 400 });
    }

    const { name, email, password, org } = parsed.data;

    const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
    if (existing) {
      return NextResponse.json({ ok: false, error: "An account with this email already exists." }, { status: 409 });
    }

    // First user in the org becomes admin; all subsequent users are viewers
    const orgUserCount = org ? await prisma.user.count({ where: { org } }) : 0;
    const role = orgUserCount === 0 ? "admin" : "viewer";

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await prisma.user.create({
      data: { name, email: email.toLowerCase().trim(), passwordHash, org, role },
    });

    return NextResponse.json({ ok: true, userId: user.id });
  } catch (err: unknown) {
    console.error("[signup] Internal error:", err);
    return NextResponse.json({ ok: false, error: "Internal server error. Please try again later." }, { status: 500 });
  }
}
