/**
 * Safe fetch wrapper — prevents "Unexpected end of JSON input" errors
 * by guarding against empty bodies and non-OK responses, and applies an
 * SSRF egress guard to string/URL targets before the request is made.
 *
 * Can be called two ways:
 *   safeFetch<T>(url, init?)          — fetches and parses
 *   safeJson<T>(existingResponse)     — parses an already-fetched Response
 */
import { assertSafeUrl } from "./ssrf";

export async function safeFetch<T = unknown>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<T> {
  // Guard against SSRF for absolute http(s) targets. Relative paths and
  // Request objects are passed through unchanged.
  if (typeof input === "string" && /^https?:\/\//i.test(input)) {
    await assertSafeUrl(input);
  } else if (input instanceof URL) {
    await assertSafeUrl(input.toString());
  }
  const res = await fetch(input, init);
  return safeJson<T>(res);
}

export async function safeJson<T = unknown>(res: Response): Promise<T> {
  const text = await res.text();
  if (!text) throw new Error(`Empty response (HTTP ${res.status})`);
  const data = JSON.parse(text) as T;
  if (!res.ok) {
    const err = (data as { error?: string }).error ?? `HTTP ${res.status}`;
    throw new Error(err);
  }
  return data;
}
