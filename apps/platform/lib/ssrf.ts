/**
 * SSRF (Server-Side Request Forgery) egress guard.
 *
 * Any time the server fetches a URL that originates from user input — alert
 * webhooks, integrations, callbacks — it must be validated first, otherwise an
 * attacker can point it at internal services or the cloud metadata endpoint
 * (169.254.169.254) and exfiltrate instance credentials.
 *
 * `assertSafeUrl` rejects:
 *   - non-http(s) schemes (file:, gopher:, etc.)
 *   - credentials embedded in the URL (user:pass@host)
 *   - hostnames that resolve to loopback, private, link-local, CGNAT, or
 *     unspecified IP ranges (IPv4 and IPv6, incl. IPv4-mapped IPv6)
 *
 * Escape hatches (use only in trusted/dev contexts):
 *   - SSRF_ALLOW_PRIVATE=true            disables private-range blocking
 *   - SSRF_ALLOWED_HOSTS=a.com,b.com     explicit host allowlist (bypasses checks)
 *
 * The IP-classification core (`isBlockedIp`) is pure and unit-tested.
 */

import { lookup } from "dns/promises";

export class SsrfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SsrfError";
  }
}

function ipv4ToParts(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map(p => Number(p));
  if (nums.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return nums;
}

function isBlockedIpv4(ip: string): boolean {
  const p = ipv4ToParts(ip);
  if (!p) return false;
  const [a, b] = p;
  if (a === 0) return true;                       // 0.0.0.0/8  "this network"
  if (a === 10) return true;                      // 10.0.0.0/8 private
  if (a === 127) return true;                     // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true;        // 169.254.0.0/16 link-local (incl. 169.254.169.254 metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 168) return true;        // 192.168.0.0/16 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true;                       // 224.0.0.0/4 multicast + 240/4 reserved
  return false;
}

function isBlockedIpv6(ip: string): boolean {
  const addr = ip.toLowerCase().split("%")[0]; // strip zone id
  if (addr === "::1" || addr === "::") return true;     // loopback / unspecified
  // IPv4-mapped / -compatible IPv6 → evaluate the embedded IPv4
  const mapped = addr.match(/(?:::ffff:|::)((?:\d{1,3}\.){3}\d{1,3})$/);
  if (mapped) return isBlockedIpv4(mapped[1]);
  if (addr.startsWith("fe80") || addr.startsWith("fe9") || addr.startsWith("fea") || addr.startsWith("feb")) return true; // fe80::/10 link-local
  const head = addr.split(":")[0];
  if (head.startsWith("fc") || head.startsWith("fd")) return true; // fc00::/7 unique local
  return false;
}

/** Pure classifier: is this literal IP address in a blocked range? */
export function isBlockedIp(ip: string): boolean {
  if (!ip) return true;
  return ip.includes(":") ? isBlockedIpv6(ip) : isBlockedIpv4(ip);
}

function allowlist(): string[] {
  return (process.env.SSRF_ALLOWED_HOSTS ?? "")
    .split(",")
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Validates a user-supplied URL for safe server-side fetching.
 * Throws SsrfError when the URL is unsafe. Returns the parsed URL when safe.
 */
export async function assertSafeUrl(rawUrl: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new SsrfError("Invalid URL");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new SsrfError(`Blocked URL scheme: ${url.protocol}`);
  }
  if (url.username || url.password) {
    throw new SsrfError("Credentials embedded in URL are not allowed");
  }

  const host = url.hostname.toLowerCase();

  // Explicit allowlist bypass (trusted hosts only)
  if (allowlist().includes(host)) return url;

  // Block obvious internal hostnames regardless of resolution
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host === "metadata.google.internal") {
    throw new SsrfError(`Blocked internal host: ${host}`);
  }

  if (process.env.SSRF_ALLOW_PRIVATE === "true") return url;

  // If the host is a literal IP, check it directly; otherwise resolve all A/AAAA records.
  const literal = host.replace(/^\[|\]$/g, ""); // strip IPv6 brackets
  if (isBlockedIp(literal)) {
    throw new SsrfError(`Blocked address range: ${literal}`);
  }

  let resolved: { address: string }[];
  try {
    resolved = await lookup(host, { all: true });
  } catch {
    throw new SsrfError(`Could not resolve host: ${host}`);
  }
  for (const { address } of resolved) {
    if (isBlockedIp(address)) {
      throw new SsrfError(`Host ${host} resolves to a blocked address (${address})`);
    }
  }
  return url;
}
