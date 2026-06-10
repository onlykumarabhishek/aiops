/**
 * lib/llmops.ts
 * GenAI Ops / LLMOps domain helpers — model pricing, cost estimation, and
 * telemetry aggregation. Pure (no Next.js / network imports) so the logic can
 * be unit-tested in isolation.
 *
 * Pricing is USD per 1,000,000 tokens (input / output), aligned to public list
 * prices at time of writing. These power the FinOps-for-AI cost lens; override
 * per call by passing an explicit costUsd to the ingest API.
 */

export type LlmProvider = "openai" | "azure-openai" | "anthropic" | "google";

export const LLM_PROVIDERS: { id: LlmProvider; label: string }[] = [
  { id: "openai",       label: "OpenAI" },
  { id: "azure-openai", label: "Azure OpenAI" },
  { id: "anthropic",    label: "Anthropic Claude" },
  { id: "google",       label: "Google Gemini" },
];

export interface ModelPrice {
  input: number;  // USD per 1M input (prompt) tokens
  output: number; // USD per 1M output (completion) tokens
}

/** USD per 1,000,000 tokens. Keys are normalized (lowercase) model ids. */
export const MODEL_PRICING: Record<string, ModelPrice> = {
  // OpenAI
  "gpt-4o":            { input: 2.5,  output: 10 },
  "gpt-4o-mini":       { input: 0.15, output: 0.6 },
  "gpt-4.1":           { input: 2.0,  output: 8 },
  "gpt-4.1-mini":      { input: 0.4,  output: 1.6 },
  "gpt-4-turbo":       { input: 10,   output: 30 },
  "o1":                { input: 15,   output: 60 },
  "o3-mini":           { input: 1.1,  output: 4.4 },
  "text-embedding-3-small": { input: 0.02, output: 0 },
  "text-embedding-3-large": { input: 0.13, output: 0 },
  // Anthropic Claude
  "claude-3-5-sonnet": { input: 3,    output: 15 },
  "claude-3-7-sonnet": { input: 3,    output: 15 },
  "claude-3-5-haiku":  { input: 0.8,  output: 4 },
  "claude-3-opus":     { input: 15,   output: 75 },
  "claude-3-haiku":    { input: 0.25, output: 1.25 },
  // Google Gemini
  "gemini-1.5-pro":    { input: 1.25, output: 5 },
  "gemini-1.5-flash":  { input: 0.075, output: 0.3 },
  "gemini-2.0-flash":  { input: 0.1,  output: 0.4 },
};

const DEFAULT_PRICE: ModelPrice = { input: 1, output: 3 };

/** Look up pricing for a model id (case-insensitive, prefix-tolerant). */
export function priceFor(model: string): ModelPrice {
  const key = model.toLowerCase().trim();
  if (MODEL_PRICING[key]) return MODEL_PRICING[key];
  // Prefix match (e.g. "gpt-4o-2024-08-06" → "gpt-4o")
  const match = Object.keys(MODEL_PRICING)
    .filter(k => key.startsWith(k))
    .sort((a, b) => b.length - a.length)[0];
  return match ? MODEL_PRICING[match] : DEFAULT_PRICE;
}

/** Estimate USD cost for a call from token counts. */
export function estimateCost(model: string, promptTokens: number, completionTokens: number): number {
  const p = priceFor(model);
  const cost = (promptTokens / 1e6) * p.input + (completionTokens / 1e6) * p.output;
  return Math.round(cost * 1e6) / 1e6; // round to 6dp
}

/** Percentile (0-100) of a numeric series using linear interpolation. */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];
  const rank = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (rank - lo);
}

export interface LlmCallLike {
  provider: string;
  model: string;
  totalTokens: number;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
  latencyMs: number;
  status: string;
  guardrailBlocked: boolean;
  evalScore: number | null;
}

export interface LlmStats {
  totalCalls: number;
  totalTokens: number;
  totalCostUsd: number;
  errorCount: number;
  errorRate: number;          // 0-1
  guardrailBlocks: number;
  avgLatencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  avgEvalScore: number | null; // null if no evals
  byProvider: { provider: string; calls: number; costUsd: number; tokens: number }[];
  byModel: { model: string; calls: number; costUsd: number; tokens: number }[];
}

/** Aggregate a set of LLM calls into headline LLMOps metrics. */
export function aggregateStats(calls: LlmCallLike[]): LlmStats {
  const round = (n: number, dp = 2) => Math.round(n * 10 ** dp) / 10 ** dp;
  const latencies = calls.map(c => c.latencyMs);
  const evals = calls.map(c => c.evalScore).filter((s): s is number => s != null);

  const group = (keyFn: (c: LlmCallLike) => string) => {
    const m = new Map<string, { calls: number; costUsd: number; tokens: number }>();
    for (const c of calls) {
      const k = keyFn(c);
      const cur = m.get(k) ?? { calls: 0, costUsd: 0, tokens: 0 };
      cur.calls += 1;
      cur.costUsd += c.costUsd;
      cur.tokens += c.totalTokens;
      m.set(k, cur);
    }
    return m;
  };

  const byProviderMap = group(c => c.provider);
  const byModelMap = group(c => c.model);

  const errorCount = calls.filter(c => c.status === "error").length;
  const guardrailBlocks = calls.filter(c => c.guardrailBlocked).length;
  const totalCostUsd = calls.reduce((s, c) => s + c.costUsd, 0);

  return {
    totalCalls: calls.length,
    totalTokens: calls.reduce((s, c) => s + c.totalTokens, 0),
    totalCostUsd: round(totalCostUsd, 4),
    errorCount,
    errorRate: calls.length ? round(errorCount / calls.length, 4) : 0,
    guardrailBlocks,
    avgLatencyMs: latencies.length ? Math.round(latencies.reduce((s, v) => s + v, 0) / latencies.length) : 0,
    p50LatencyMs: Math.round(percentile(latencies, 50)),
    p95LatencyMs: Math.round(percentile(latencies, 95)),
    avgEvalScore: evals.length ? round(evals.reduce((s, v) => s + v, 0) / evals.length, 3) : null,
    byProvider: [...byProviderMap.entries()]
      .map(([provider, v]) => ({ provider, calls: v.calls, costUsd: round(v.costUsd, 4), tokens: v.tokens }))
      .sort((a, b) => b.costUsd - a.costUsd),
    byModel: [...byModelMap.entries()]
      .map(([model, v]) => ({ model, calls: v.calls, costUsd: round(v.costUsd, 4), tokens: v.tokens }))
      .sort((a, b) => b.costUsd - a.costUsd),
  };
}
