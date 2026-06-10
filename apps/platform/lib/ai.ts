/**
 * lib/ai.ts
 * Central AI utility — OpenAI client singleton, embedding helper, and
 * cosine-similarity scoring.  All AI features degrade gracefully when
 * OPENAI_API_KEY is absent so the platform stays functional without it.
 */

import OpenAI from "openai";

// ─── Client singleton ─────────────────────────────────────────────────────────

let _client: OpenAI | null = null;

export function getOpenAI(): OpenAI {
  if (!_client) {
    if (!process.env.OPENAI_API_KEY) {
      throw new Error(
        "OPENAI_API_KEY is not configured. Add it to .env to enable AI features."
      );
    }
    _client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }
  return _client;
}

export function isAiEnabled(): boolean {
  return !!process.env.OPENAI_API_KEY;
}

// ─── Model config ─────────────────────────────────────────────────────────────

export const CHAT_MODEL =
  process.env.OPENAI_CHAT_MODEL ?? "gpt-4o-mini";

export const EMBEDDING_MODEL =
  process.env.OPENAI_EMBEDDING_MODEL ?? "text-embedding-3-small";

// ─── Embedding helpers ────────────────────────────────────────────────────────

/**
 * Generate a single embedding vector for `text`.
 * Returns null if AI is disabled or the call fails.
 */
export async function embed(text: string): Promise<number[] | null> {
  if (!isAiEnabled()) return null;
  try {
    const res = await getOpenAI().embeddings.create({
      model: EMBEDDING_MODEL,
      input: text.slice(0, 8192),
    });
    return res.data[0].embedding;
  } catch (err) {
    console.error("[ai.embed] failed:", (err as Error).message);
    return null;
  }
}

/**
 * Cosine similarity between two equal-length vectors.
 * Returns a value in [-1, 1]; higher = more similar.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, magA = 0, magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot  += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom > 0 ? dot / denom : 0;
}

// ─── Statistical helpers (Phase 3 — anomaly detection) ───────────────────────

export interface AnomalyResult {
  mean:   number;
  stddev: number;
  zscore: number;
  isAnomaly: boolean;
  severity: "critical" | "high" | "medium" | "normal";
}

/**
 * Compute rolling-window mean, stddev, and Z-score for `current`
 * against a series of historical values.
 * Thresholds: |z| ≥ 3 → critical, ≥ 2 → high, ≥ 1.5 → medium
 */
export function detectAnomaly(
  history: number[],
  current: number
): AnomalyResult {
  const n = history.length;
  if (n < 2) {
    return { mean: current, stddev: 0, zscore: 0, isAnomaly: false, severity: "normal" };
  }
  const mean   = history.reduce((s, v) => s + v, 0) / n;
  const variance = history.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1);
  const stddev   = Math.sqrt(variance);
  const zscore   = stddev > 0 ? (current - mean) / stddev : 0;
  const absZ     = Math.abs(zscore);

  let severity: AnomalyResult["severity"] = "normal";
  if      (absZ >= 3)   severity = "critical";
  else if (absZ >= 2)   severity = "high";
  else if (absZ >= 1.5) severity = "medium";

  return { mean, stddev, zscore, isAnomaly: absZ >= 1.5, severity };
}

// ─── Linear regression (Phase 4 — predictive healing) ─────────────────────────

export interface TrendForecast {
  slope:     number;
  intercept: number;
  predicted: number;
  confidence: number;  // R² in [0,1]
}

/**
 * Fit a simple OLS line to `points` (assumed uniform time steps)
 * and forecast `stepsAhead` steps into the future.
 */
export function linearForecast(
  points: number[],
  stepsAhead: number
): TrendForecast {
  const n = points.length;
  if (n < 2) {
    const v = points[0] ?? 0;
    return { slope: 0, intercept: v, predicted: v, confidence: 0 };
  }
  const xs = points.map((_, i) => i);
  const xMean = (n - 1) / 2;
  const yMean = points.reduce((s, v) => s + v, 0) / n;

  let num = 0, den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - xMean) * (points[i] - yMean);
    den += (xs[i] - xMean) ** 2;
  }
  const slope     = den > 0 ? num / den : 0;
  const intercept = yMean - slope * xMean;
  const predicted = slope * (n - 1 + stepsAhead) + intercept;

  // R²
  const ssTot = points.reduce((s, v) => s + (v - yMean) ** 2, 0);
  const ssRes = points.reduce((s, v, i) => s + (v - (slope * i + intercept)) ** 2, 0);
  const confidence = ssTot > 0 ? Math.max(0, 1 - ssRes / ssTot) : 0;

  return { slope, intercept, predicted: Math.max(0, predicted), confidence };
}
