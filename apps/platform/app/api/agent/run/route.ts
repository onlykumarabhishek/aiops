/**
 * app/api/agent/run/route.ts
 *
 * POST /api/agent/run          — create an AgentRun, then stream it via SSE in the same request
 * GET  /api/agent/run?id=xxx   — re-stream a completed or in-progress run's steps
 * GET  /api/agent/run           — list recent runs for the user
 */

import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/db";
import { runAgent } from "@/lib/agent-orchestrator";

export const dynamic = "force-dynamic";
export const maxDuration = 120; // 2-minute window for the agent loop

async function getUserId(req: NextRequest): Promise<{ userId: string; token: string } | null> {
  const jwt = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  if (!jwt?.id) return null;
  const cookieHeader = req.headers.get("cookie") ?? "";
  const tokenMatch = cookieHeader.match(/next-auth\.session-token=([^;]+)/);
  return { userId: jwt.id as string, token: tokenMatch?.[1] ?? "" };
}

// ── POST — start a new agent run (streams SSE directly) ───────────────────────
export async function POST(req: NextRequest) {
  const auth = await getUserId(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json() as { goal?: string; maxSteps?: number };
  const goal = (body.goal ?? "").trim();
  if (!goal) return NextResponse.json({ error: "goal is required" }, { status: 400 });

  const maxSteps = Math.min(body.maxSteps ?? 12, 20);

  // Create the run record
  const run = await prisma.agentRun.create({
    data: { userId: auth.userId, goal, status: "running", maxSteps },
  });

  // Determine the internal base URL
  const proto = req.headers.get("x-forwarded-proto") ?? "http";
  const host  = req.headers.get("host") ?? "localhost:3000";
  const internalBase = `${proto}://${host}`;

  // Return SSE stream
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      };

      // Send the run ID first so the client knows it
      send({ type: "run_start", runId: run.id, goal });

      try {
        await runAgent({
          runId:         run.id,
          userId:        auth.userId,
          goal,
          maxSteps,
          internalBase,
          sessionToken:  auth.token,
          onStep: async (event) => {
            send(event);
          },
        });
      } catch (err: unknown) {
        const msg = (err as Error).message;
        send({ type: "error", content: msg, stepIndex: -1 });
        await prisma.agentRun.update({ where: { id: run.id }, data: { status: "failed", errorMsg: msg } });
      }

      send({ type: "stream_end", runId: run.id });
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type":  "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "Connection":    "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

// ── GET — list runs or fetch steps for a specific run ─────────────────────────
export async function GET(req: NextRequest) {
  const jwt = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  if (!jwt?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = jwt.id as string;
  const runId  = req.nextUrl.searchParams.get("id");

  if (runId) {
    const run = await prisma.agentRun.findFirst({
      where: { id: runId, userId },
      include: { steps: { orderBy: { stepIndex: "asc" } } },
    });
    if (!run) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ ok: true, run });
  }

  // List recent runs
  const runs = await prisma.agentRun.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { id: true, goal: true, status: true, result: true, createdAt: true, maxSteps: true },
  });
  return NextResponse.json({ ok: true, runs });
}

// ── DELETE — delete a run ──────────────────────────────────────────────────────
export async function DELETE(req: NextRequest) {
  const jwt = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  if (!jwt?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = jwt.id as string;
  const runId  = req.nextUrl.searchParams.get("id");
  if (!runId) return NextResponse.json({ error: "id required" }, { status: 400 });

  const run = await prisma.agentRun.findFirst({ where: { id: runId, userId } });
  if (!run) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await prisma.agentRun.delete({ where: { id: runId } });
  return NextResponse.json({ ok: true });
}
