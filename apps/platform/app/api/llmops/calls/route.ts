import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { tenantWhere, tenantData } from "@/lib/tenancy";
import { aggregateStats, estimateCost, type LlmCallLike } from "@/lib/llmops";
import { z } from "zod";

export const dynamic = "force-dynamic";

const IngestSchema = z.object({
  provider:         z.enum(["openai", "azure-openai", "anthropic", "google"]),
  model:            z.string().min(1).max(120),
  operation:        z.enum(["chat", "completion", "embedding", "tool", "agent"]).default("chat"),
  application:      z.string().max(120).default(""),
  environment:      z.string().max(40).default("production"),
  promptTokens:     z.number().int().min(0).default(0),
  completionTokens: z.number().int().min(0).default(0),
  costUsd:          z.number().min(0).optional(),
  latencyMs:        z.number().int().min(0).default(0),
  status:           z.enum(["success", "error", "blocked"]).default("success"),
  errorMessage:     z.string().max(500).default(""),
  guardrailBlocked: z.boolean().default(false),
  guardrailReason:  z.string().max(300).default(""),
  evalScore:        z.number().min(0).max(1).nullable().optional(),
  promptKey:        z.string().max(120).default(""),
  promptVersion:    z.string().max(40).default(""),
  conversationId:   z.string().max(120).default(""),
  metadata:         z.record(z.string(), z.unknown()).default({}),
});

/** GET /api/llmops/calls — list calls (filtered) + aggregated LLMOps stats. */
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const provider = searchParams.get("provider") ?? undefined;
  const status   = searchParams.get("status") ?? undefined;
  const take     = Math.min(Number(searchParams.get("take") ?? 500), 2000);

  const where = tenantWhere(session, {
    ...(provider ? { provider } : {}),
    ...(status ? { status } : {}),
  });

  const calls = await prisma.llmCall.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take,
  });

  const stats = aggregateStats(calls as unknown as LlmCallLike[]);

  return NextResponse.json({
    ok: true,
    stats,
    calls: calls.map((c: { metadata: string }) => ({ ...c, metadata: JSON.parse(c.metadata || "{}") })),
  });
}

/** POST /api/llmops/calls — ingest a single LLM call telemetry record. */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = IngestSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  const d = parsed.data;
  const totalTokens = d.promptTokens + d.completionTokens;
  const costUsd = d.costUsd ?? estimateCost(d.model, d.promptTokens, d.completionTokens);

  const call = await prisma.llmCall.create({
    data: tenantData(session, {
      provider: d.provider,
      model: d.model,
      operation: d.operation,
      application: d.application,
      environment: d.environment,
      promptTokens: d.promptTokens,
      completionTokens: d.completionTokens,
      totalTokens,
      costUsd,
      latencyMs: d.latencyMs,
      status: d.status,
      errorMessage: d.errorMessage,
      guardrailBlocked: d.guardrailBlocked,
      guardrailReason: d.guardrailReason,
      evalScore: d.evalScore ?? null,
      promptKey: d.promptKey,
      promptVersion: d.promptVersion,
      conversationId: d.conversationId,
      metadata: JSON.stringify(d.metadata ?? {}),
    }),
  });

  return NextResponse.json({ ok: true, call: { ...call, metadata: JSON.parse(call.metadata || "{}") } }, { status: 201 });
}

/** DELETE /api/llmops/calls — clear all LLM call telemetry for the tenant. */
export async function DELETE() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  await prisma.llmCall.deleteMany({ where: tenantWhere(session) });
  return NextResponse.json({ ok: true });
}
