import { describe, it, expect } from "vitest";
import { computeEntryHash } from "@/lib/audit";

const base = {
  userId: "u1",
  accountId: "a1",
  action: "create",
  resourceType: "ec2",
  resourceId: "i-123",
  region: "ap-south-1",
  ipAddress: "1.2.3.4",
  outcome: "success",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  metadata: JSON.stringify({ note: "hello" }),
};

describe("computeEntryHash", () => {
  it("is deterministic for identical inputs", () => {
    expect(computeEntryHash(base, "prev")).toBe(computeEntryHash(base, "prev"));
  });

  it("changes when any sealed field changes", () => {
    const h = computeEntryHash(base, "prev");
    expect(computeEntryHash({ ...base, action: "delete" }, "prev")).not.toBe(h);
    expect(computeEntryHash({ ...base, resourceId: "i-999" }, "prev")).not.toBe(h);
    expect(computeEntryHash(base, "different-prev")).not.toBe(h);
  });

  it("ignores the volatile embedding field in metadata", () => {
    const withEmbedding = { ...base, metadata: JSON.stringify({ note: "hello", embedding: [0.1, 0.2, 0.3] }) };
    expect(computeEntryHash(withEmbedding, "prev")).toBe(computeEntryHash(base, "prev"));
  });
});
