import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { tenantData, getTenant } from "@/lib/tenancy";
import { estimateCost } from "@/lib/llmops";

export const dynamic = "force-dynamic";

interface ModelSpec { provider: string; model: string; weight: number; promptBase: number; compBase: number; latBase: number }

const MODELS: ModelSpec[] = [
  { provider: "anthropic",    model: "claude-3-5-sonnet", weight: 30, promptBase: 1800, compBase: 600, latBase: 1400 },
  { provider: "anthropic",    model: "claude-3-5-haiku",  weight: 12, promptBase: 1200, compBase: 350, latBase: 700 },
  { provider: "openai",       model: "gpt-4o",            weight: 22, promptBase: 1500, compBase: 550, latBase: 1100 },
  { provider: "openai",       model: "gpt-4o-mini",       weight: 18, promptBase: 1000, compBase: 300, latBase: 600 },
  { provider: "azure-openai", model: "gpt-4o",            weight: 10, promptBase: 1600, compBase: 520, latBase: 1200 },
  { provider: "google",       model: "gemini-1.5-pro",    weight: 8,  promptBase: 1700, compBase: 500, latBase: 1300 },
];

const APPS = ["rca-agent", "remediation-agent", "chat-assistant", "incident-summary", "drift-explainer"];
const GUARDRAIL_REASONS = [
  "PII detected in prompt (email address)",
  "Prompt-injection pattern blocked",
  "Output exceeded toxicity threshold",
  "Secret/credential detected in completion",
];

function pickWeighted(rand: () => number): ModelSpec {
  const total = MODELS.reduce((s, m) => s + m.weight, 0);
  let r = rand() * total;
  for (const m of MODELS) { r -= m.weight; if (r <= 0) return m; }
  return MODELS[0];
}

/** POST /api/llmops/seed — generate demo LLMOps telemetry + prompt registry. */
export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const { orgId } = getTenant(session);
  const createdBy = session.user.name ?? session.user.email ?? "system";
  const rand = Math.random;
  const jitter = (base: number, pct = 0.4) => Math.max(1, Math.round(base * (1 - pct + rand() * pct * 2)));

  const N = 320;
  const now = Date.now();
  const windowMs = 14 * 24 * 60 * 60 * 1000; // last 14 days

  const rows = Array.from({ length: N }).map(() => {
    const spec = pickWeighted(rand);
    const promptTokens = jitter(spec.promptBase);
    const completionTokens = jitter(spec.compBase);
    const totalTokens = promptTokens + completionTokens;
    const latencyMs = jitter(spec.latBase, 0.6);

    const roll = rand();
    const isError = roll < 0.04;             // ~4% errors
    const isBlocked = !isError && roll < 0.09; // ~5% guardrail blocks
    const status = isError ? "error" : isBlocked ? "blocked" : "success";

    const evalScore = status === "success" && rand() < 0.6
      ? Math.round((0.7 + rand() * 0.3) * 100) / 100
      : null;

    return tenantData(session, {
      provider: spec.provider,
      model: spec.model,
      operation: rand() < 0.2 ? "agent" : "chat",
      application: APPS[Math.floor(rand() * APPS.length)],
      environment: rand() < 0.8 ? "production" : "staging",
      promptTokens,
      completionTokens: isError ? 0 : completionTokens,
      totalTokens: isError ? promptTokens : totalTokens,
      costUsd: estimateCost(spec.model, promptTokens, isError ? 0 : completionTokens),
      latencyMs: isError ? jitter(300, 0.5) : latencyMs,
      status,
      errorMessage: isError ? "Upstream 529: provider overloaded" : "",
      guardrailBlocked: isBlocked,
      guardrailReason: isBlocked ? GUARDRAIL_REASONS[Math.floor(rand() * GUARDRAIL_REASONS.length)] : "",
      evalScore,
      promptKey: rand() < 0.5 ? "rca.root-cause.v2" : "remediation.plan.v1",
      promptVersion: rand() < 0.5 ? "2" : "1",
      conversationId: "",
      metadata: JSON.stringify({ seeded: true }),
      createdAt: new Date(now - rand() * windowMs),
    });
  });

  await prisma.llmCall.createMany({ data: rows });

  // Seed a small prompt registry if empty.
  const existingPrompts = await prisma.promptTemplate.count({ where: { OR: [{ orgId }, { userId: getTenant(session).userId }] } });
  if (existingPrompts === 0) {
    await prisma.promptTemplate.create({
      data: tenantData(session, {
        key: "rca.root-cause.v2", name: "RCA · Root Cause Analysis",
        description: "MCP-connected RCA agent system prompt for cross-cloud incident root-cause analysis.",
        provider: "anthropic", model: "claude-3-5-sonnet", currentVersion: 2,
        versions: { create: [
          { orgId, version: 1, content: "You are an SRE root-cause analyst. Given telemetry, identify the most likely root cause.", changelog: "Initial version", createdBy },
          { orgId, version: 2, content: "You are an SRE root-cause analyst with MCP tool access. Correlate telemetry across clouds, cite evidence, and propose a remediation runbook with a confidence score.", changelog: "Add MCP tool access + confidence scoring", createdBy },
        ] },
      }),
    });
    await prisma.promptTemplate.create({
      data: tenantData(session, {
        key: "remediation.plan.v1", name: "Remediation · Plan Generator",
        description: "Generates a human-in-the-loop remediation plan from an RCA finding.",
        provider: "openai", model: "gpt-4o", currentVersion: 1,
        versions: { create: [
          { orgId, version: 1, content: "Given a root-cause finding, produce a step-by-step remediation plan. Flag any step requiring human approval.", changelog: "Initial version", createdBy },
        ] },
      }),
    });
  }

  return NextResponse.json({ ok: true, inserted: rows.length });
}
