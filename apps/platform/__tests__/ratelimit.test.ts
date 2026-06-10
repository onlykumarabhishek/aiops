import { describe, it, expect } from "vitest";

describe("Rate limiter", () => {
  it("allows requests within limit", async () => {
    const { rateLimit } = await import("../lib/ratelimit");
    const key = `test-${Date.now()}-1`;
    for (let i = 0; i < 5; i++) {
      const result = rateLimit(key, 5, 60);
      expect(result.allowed).toBe(true);
    }
  });

  it("blocks requests over limit", async () => {
    const { rateLimit } = await import("../lib/ratelimit");
    const key = `test-${Date.now()}-2`;
    for (let i = 0; i < 3; i++) rateLimit(key, 3, 60);
    const over = rateLimit(key, 3, 60);
    expect(over.allowed).toBe(false);
    expect(over.remaining).toBe(0);
  });

  it("tracks remaining count correctly", async () => {
    const { rateLimit } = await import("../lib/ratelimit");
    const key = `test-${Date.now()}-3`;
    const r1 = rateLimit(key, 10, 60);
    expect(r1.remaining).toBe(9);
    const r2 = rateLimit(key, 10, 60);
    expect(r2.remaining).toBe(8);
  });

  it("getRateLimitHeaders returns correct keys", async () => {
    const { rateLimit, getRateLimitHeaders } = await import("../lib/ratelimit");
    const key = `test-${Date.now()}-4`;
    const result = rateLimit(key, 10, 60);
    const headers = getRateLimitHeaders(result, 10);
    expect(headers).toHaveProperty("X-RateLimit-Limit", "10");
    expect(headers).toHaveProperty("X-RateLimit-Remaining");
    expect(headers).toHaveProperty("X-RateLimit-Reset");
  });

  it("includes Retry-After header when blocked", async () => {
    const { rateLimit, getRateLimitHeaders } = await import("../lib/ratelimit");
    const key = `test-${Date.now()}-5`;
    for (let i = 0; i < 2; i++) rateLimit(key, 2, 60);
    const blocked = rateLimit(key, 2, 60);
    expect(blocked.allowed).toBe(false);
    const headers = getRateLimitHeaders(blocked, 2);
    expect(headers).toHaveProperty("Retry-After");
  });
});
