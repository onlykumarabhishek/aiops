import { describe, it, expect } from "vitest";
import { applyEvent, canTransition, isTerminal, acquireLock, releaseLock, isLocked, RunStatus } from "@/lib/iac-orchestrator";

describe("run state machine", () => {
  it("walks the happy path queued → applied", () => {
    let s: RunStatus = "queued";
    s = applyEvent(s, "start_plan");     expect(s).toBe("planning");
    s = applyEvent(s, "plan_ok");        expect(s).toBe("awaiting_approval");
    s = applyEvent(s, "approve");        expect(s).toBe("applying");
    s = applyEvent(s, "apply_ok");       expect(s).toBe("applied");
    expect(isTerminal(s)).toBe(true);
  });

  it("fails a policy-denied plan", () => {
    const s = applyEvent(applyEvent("queued", "start_plan"), "plan_policy_deny");
    expect(s).toBe("failed");
    expect(isTerminal(s)).toBe(true);
  });

  it("discards a rejected run", () => {
    let s = applyEvent("queued", "start_plan");
    s = applyEvent(s, "plan_ok");
    s = applyEvent(s, "reject");
    expect(s).toBe("discarded");
  });

  it("rejects invalid transitions", () => {
    expect(canTransition("applied", "approve")).toBe(false);
    expect(() => applyEvent("applied", "approve")).toThrow();
    expect(() => applyEvent("queued", "approve")).toThrow();
  });
});

describe("state locking", () => {
  it("acquires an unlocked state", () => {
    const res = acquireLock({ lockId: "" }, "lock-1", "alice");
    expect(res.ok).toBe(true);
    expect(res.lock?.lockId).toBe("lock-1");
  });

  it("blocks a competing lock but is idempotent for the same holder", () => {
    expect(acquireLock({ lockId: "lock-1" }, "lock-2", "bob").ok).toBe(false);
    expect(acquireLock({ lockId: "lock-1" }, "lock-1", "alice").ok).toBe(true);
  });

  it("only releases with the matching lockId unless forced", () => {
    expect(releaseLock({ lockId: "lock-1" }, "lock-2").ok).toBe(false);
    expect(releaseLock({ lockId: "lock-1" }, "lock-2", true).ok).toBe(true);
    expect(releaseLock({ lockId: "lock-1" }, "lock-1").ok).toBe(true);
  });

  it("isLocked reflects state", () => {
    expect(isLocked({ lockId: "x" })).toBe(true);
    expect(isLocked({ lockId: "" })).toBe(false);
  });
});
