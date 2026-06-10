import { describe, it, expect } from "vitest";
import { diffState, changedFields, ResourceState } from "@/lib/drift-detect";

const res = (id: string, attrs: Record<string, unknown>): ResourceState => ({ id, type: "aws_instance", attributes: attrs });

describe("changedFields", () => {
  it("reports differing keys and respects ignore list", () => {
    expect(changedFields({ a: 1, b: 2 }, { a: 1, b: 3 })).toEqual(["b"]);
    expect(changedFields({ a: 1, t: "x" }, { a: 2, t: "y" }, ["t"])).toEqual(["a"]);
  });
  it("deep-compares nested objects order-independently", () => {
    expect(changedFields({ x: { a: 1, b: 2 } }, { x: { b: 2, a: 1 } })).toEqual([]);
  });
});

describe("diffState", () => {
  it("returns in-sync when identical", () => {
    const report = diffState([res("i-1", { state: "running" })], [res("i-1", { state: "running" })]);
    expect(report.inSync).toBe(true);
    expect(report.total).toBe(0);
  });

  it("detects removed, added and modified resources", () => {
    const desired = [res("i-1", { state: "running", type: "t3.small" }), res("i-2", { state: "running" })];
    const live    = [res("i-1", { state: "stopped", type: "t3.small" }), res("i-3", { state: "running" })];
    const report = diffState(desired, live);
    expect(report.counts).toEqual({ added: 1, removed: 1, modified: 1 });

    const modified = report.items.find(i => i.kind === "modified")!;
    expect(modified.resourceId).toBe("i-1");
    expect(modified.changedFields).toEqual(["state"]);
    expect(report.items.find(i => i.kind === "removed")!.resourceId).toBe("i-2");
    expect(report.items.find(i => i.kind === "added")!.resourceId).toBe("i-3");
  });

  it("ignores configured fields", () => {
    const report = diffState(
      [res("i-1", { state: "running", lastModified: "t1" })],
      [res("i-1", { state: "running", lastModified: "t2" })],
      { ignoreFields: ["lastModified"] }
    );
    expect(report.inSync).toBe(true);
  });
});
