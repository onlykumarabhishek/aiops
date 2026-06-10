/**
 * POST /api/audit/search
 * Phase 4 — Semantic natural-language search over the audit trail.
 *
 * Flow:
 *  1. Embed the user's query with text-embedding-3-small.
 *  2. Load recent audit logs (up to 500) that have embeddings stored in metadata.
 *  3. Rank by cosine similarity, return top-k results.
 *  4. When AI is enabled, generate a concise LLM insight paragraph summarising
 *     what patterns were found (AI-enhanced path).
 *
 * Falls back to keyword matching when OPENAI_API_KEY is absent.
 */

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { embed, cosineSimilarity, getOpenAI, isAiEnabled, CHAT_MODEL } from "@/lib/ai";
import { z } from "zod";

export const dynamic = "force-dynamic";

const SearchSchema = z.object({
  query:  z.string().min(1).max(512),
  limit:  z.number().int().min(1).max(50).default(15),
  since:  z.string().optional(), // ISO date string — restrict to logs after this date
});

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const userId = (session.user as { id: string }).id;

  const body = await req.json().catch(() => ({}));
  const parsed = SearchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: parsed.error.issues[0].message }, { status: 400 });
  }
  const { query, limit, since } = parsed.data;

  // Load candidate logs
  const where: Record<string, unknown> = { userId };
  if (since) {
    where.createdAt = { gte: new Date(since) };
  }

  const logs = await prisma.auditLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  if (!logs.length) {
    return NextResponse.json({ ok: true, results: [], query, insight: null, total: 0 });
  }

  // ── Semantic ranking ───────────────────────────────────────────────────────
  const queryVec = await embed(query);

  type LogRow = {
    id: string; action: string; resourceType: string; resourceId: string;
    region: string; outcome: string; ipAddress: string; createdAt: Date; metadata: string;
  };

  let scored: { log: LogRow; score: number; hasEmbedding: boolean }[];

  if (queryVec) {
    scored = (logs as LogRow[]).map((l) => {
      let vec: number[] | null = null;
      try {
        const meta = JSON.parse(l.metadata || "{}") as { embedding?: number[] };
        if (Array.isArray(meta.embedding) && meta.embedding.length > 0) {
          vec = meta.embedding;
        }
      } catch { /* ignore */ }

      const score = vec ? cosineSimilarity(queryVec, vec) : 0;
      return { log: l, score, hasEmbedding: !!vec };
    });

    // Sort: embedded logs by similarity, then keyword-matched fallbacks
    const q = query.toLowerCase();
    scored.sort((a, b) => {
      if (a.hasEmbedding && b.hasEmbedding) return b.score - a.score;
      if (a.hasEmbedding) return -1;
      if (b.hasEmbedding) return 1;
      // Both lack embeddings: keyword fallback score
      const scoreA = [a.log.action, a.log.resourceType, a.log.outcome].some(f => f.toLowerCase().includes(q)) ? 1 : 0;
      const scoreB = [b.log.action, b.log.resourceType, b.log.outcome].some(f => f.toLowerCase().includes(q)) ? 1 : 0;
      return scoreB - scoreA;
    });
  } else {
    // Keyword-only fallback
    const q = query.toLowerCase();
    scored = (logs as LogRow[]).map((l) => ({
      log: l,
      score: [l.action, l.resourceType, l.resourceId, l.outcome]
        .some(f => f.toLowerCase().includes(q)) ? 1 : 0,
      hasEmbedding: false,
    })).filter(s => s.score > 0);
  }

  const topResults = scored.slice(0, limit).map(s => ({
    id:           s.log.id,
    action:       s.log.action,
    resourceType: s.log.resourceType,
    resourceId:   s.log.resourceId,
    region:       s.log.region,
    outcome:      s.log.outcome,
    ipAddress:    s.log.ipAddress,
    createdAt:    s.log.createdAt,
    relevanceScore: Math.round(s.score * 100) / 100,
  }));

  // ── AI insight paragraph ───────────────────────────────────────────────────
  let insight: string | null = null;
  if (topResults.length > 0 && isAiEnabled()) {
    insight = await generateSearchInsight(query, topResults);
  }

  return NextResponse.json({
    ok:       true,
    query,
    total:    topResults.length,
    results:  topResults,
    insight,
    searchedAt: new Date().toISOString(),
    semanticSearch: !!queryVec,
  });
}

// ─── LLM insight summary ──────────────────────────────────────────────────────

async function generateSearchInsight(
  query: string,
  results: { action: string; resourceType: string; outcome: string; createdAt: Date }[]
): Promise<string | null> {
  try {
    const sample = results.slice(0, 10)
      .map(r => `[${new Date(r.createdAt).toISOString().slice(0, 10)}] ${r.action} on ${r.resourceType} — ${r.outcome}`)
      .join("\n");

    const prompt = `You are a cloud security analyst reviewing an audit log search result.

Search query: "${query}"

Matching audit events (${results.length} total, sample shown):
${sample}

Write 2 concise sentences identifying the key pattern or security insight from these results. Be specific and actionable.`;

    const res = await getOpenAI().chat.completions.create({
      model: CHAT_MODEL,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.2,
      max_tokens: 150,
    });

    return res.choices[0].message.content?.trim() ?? null;
  } catch (err) {
    console.error("[generateSearchInsight] LLM failed:", (err as Error).message);
    return null;
  }
}
