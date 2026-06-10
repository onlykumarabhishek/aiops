import { describe, it, expect } from "vitest";
import { isBlockedIp, assertSafeUrl, SsrfError } from "@/lib/ssrf";

describe("isBlockedIp", () => {
  it("blocks the cloud metadata endpoint and link-local range", () => {
    expect(isBlockedIp("169.254.169.254")).toBe(true);
    expect(isBlockedIp("169.254.0.1")).toBe(true);
  });
  it("blocks loopback, private and CGNAT ranges", () => {
    ["127.0.0.1", "10.0.0.5", "172.16.3.4", "172.31.255.255", "192.168.1.1", "100.64.0.1", "0.0.0.0"]
      .forEach(ip => expect(isBlockedIp(ip)).toBe(true));
  });
  it("blocks IPv6 loopback, link-local, ULA and IPv4-mapped private", () => {
    ["::1", "::", "fe80::1", "fc00::1", "fd12:3456::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1"]
      .forEach(ip => expect(isBlockedIp(ip)).toBe(true));
  });
  it("allows public addresses", () => {
    ["8.8.8.8", "1.1.1.1", "93.184.216.34", "172.32.0.1", "192.169.0.1"]
      .forEach(ip => expect(isBlockedIp(ip)).toBe(false));
  });
});

describe("assertSafeUrl (no DNS needed paths)", () => {
  it("rejects non-http(s) schemes", async () => {
    await expect(assertSafeUrl("file:///etc/passwd")).rejects.toBeInstanceOf(SsrfError);
    await expect(assertSafeUrl("gopher://x/")).rejects.toBeInstanceOf(SsrfError);
  });
  it("rejects embedded credentials", async () => {
    await expect(assertSafeUrl("http://user:pass@example.com")).rejects.toBeInstanceOf(SsrfError);
  });
  it("rejects literal blocked IPs without DNS", async () => {
    await expect(assertSafeUrl("http://169.254.169.254/latest/meta-data/")).rejects.toBeInstanceOf(SsrfError);
    await expect(assertSafeUrl("http://127.0.0.1:8080/")).rejects.toBeInstanceOf(SsrfError);
  });
  it("rejects internal hostnames", async () => {
    await expect(assertSafeUrl("http://localhost/")).rejects.toBeInstanceOf(SsrfError);
    await expect(assertSafeUrl("http://metadata.google.internal/")).rejects.toBeInstanceOf(SsrfError);
  });
  it("honours the SSRF_ALLOWED_HOSTS allowlist", async () => {
    process.env.SSRF_ALLOWED_HOSTS = "127.0.0.1";
    const url = await assertSafeUrl("http://127.0.0.1:9999/hook");
    expect(url.hostname).toBe("127.0.0.1");
    delete process.env.SSRF_ALLOWED_HOSTS;
  });
});
