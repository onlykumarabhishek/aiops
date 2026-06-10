/**
 * Rate limiter with a pluggable backend.
 *
 *  - `rateLimit(...)`        — synchronous, in-memory fixed window. Fine for a
 *                              single replica; used as the local fallback.
 *  - `rateLimitAsync(...)`   — uses a distributed store (Upstash Redis REST) when
 *                              UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
 *                              are set, so limits hold across replicas. Falls
 *                              back to the in-memory limiter on any error or
 *                              when Redis is not configured.
 *
 * Prefer `rateLimitAsync` in route handlers; it degrades gracefully to the
 * in-memory path in local/dev.
 */

interface WindowEntry {
  count: number;
  resetAt: number;
}

const store = new Map<string, WindowEntry>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

export function rateLimit(
  key: string,
  maxRequests: number,
  windowSeconds: number
): RateLimitResult {
  const now = Date.now();
  const resetAt = now + windowSeconds * 1000;

  const entry = store.get(key);
  if (!entry || entry.resetAt < now) {
    store.set(key, { count: 1, resetAt });
    return { allowed: true, remaining: maxRequests - 1, resetAt };
  }

  entry.count += 1;
  const remaining = Math.max(0, maxRequests - entry.count);
  return {
    allowed: entry.count <= maxRequests,
    remaining,
    resetAt: entry.resetAt,
  };
}

/**
 * Distributed fixed-window limiter backed by Upstash Redis REST.
 * Returns null when Redis is not configured or the call fails, so the caller
 * can fall back to the in-memory limiter.
 */
async function redisRateLimit(
  key: string,
  maxRequests: number,
  windowSeconds: number
): Promise<RateLimitResult | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;

  const k = `rl:${key}`;
  try {
    const res = await fetch(`${url}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      // INCR the counter, set TTL only if not already set (NX), then read remaining TTL.
      body: JSON.stringify([
        ["INCR", k],
        ["EXPIRE", k, String(windowSeconds), "NX"],
        ["PTTL", k],
      ]),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ result?: unknown }>;
    const count = Number(data[0]?.result ?? 0);
    if (!Number.isFinite(count) || count <= 0) return null;
    let pttl = Number(data[2]?.result ?? windowSeconds * 1000);
    if (!Number.isFinite(pttl) || pttl < 0) pttl = windowSeconds * 1000;
    return {
      allowed: count <= maxRequests,
      remaining: Math.max(0, maxRequests - count),
      resetAt: Date.now() + pttl,
    };
  } catch {
    return null;
  }
}

/**
 * Distributed-aware rate limit. Uses Redis when configured, else in-memory.
 */
export async function rateLimitAsync(
  key: string,
  maxRequests: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const distributed = await redisRateLimit(key, maxRequests, windowSeconds);
  return distributed ?? rateLimit(key, maxRequests, windowSeconds);
}

export function getRateLimitHeaders(result: RateLimitResult, max: number) {
  return {
    "X-RateLimit-Limit":     String(max),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset":     String(Math.ceil(result.resetAt / 1000)),
    ...(result.allowed ? {} : { "Retry-After": String(Math.ceil((result.resetAt - Date.now()) / 1000)) }),
  };
}

// Cleanup stale entries every 5 minutes
if (typeof setInterval !== "undefined") {
  setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of Array.from(store.entries())) {
      if (entry.resetAt < now) store.delete(key);
    }
  }, 5 * 60 * 1000);
}
