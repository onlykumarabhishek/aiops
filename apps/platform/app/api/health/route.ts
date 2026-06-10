import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

// Force dynamic rendering to prevent build-time Prisma access
export const dynamic = "force-dynamic";

const START_TIME = Date.now();

export async function GET() {
  let dbStatus: "ok" | "error" = "ok";
  let dbLatencyMs = 0;

  try {
    const t0 = Date.now();
    await prisma.user.count();
    dbLatencyMs = Date.now() - t0;
  } catch {
    dbStatus = "error";
  }

  const uptimeSeconds = Math.floor((Date.now() - START_TIME) / 1000);
  const status = dbStatus === "ok" ? "ok" : "degraded";

  return NextResponse.json(
    {
      status,
      version:       process.env.npm_package_version ?? "0.1.0",
      uptime:        uptimeSeconds,
      db:            { status: dbStatus, latencyMs: dbLatencyMs },
      timestamp:     new Date().toISOString(),
    },
    { status: status === "ok" ? 200 : 503 }
  );
}
