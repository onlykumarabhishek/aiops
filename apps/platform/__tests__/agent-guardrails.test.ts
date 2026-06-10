import { describe, it, expect } from "vitest";
import { classifyTool, evaluateToolCall, estimateBlastRadius } from "@/lib/agent-guardrails";
import { runGuardrailEval, DEFAULT_SCENARIOS } from "@/lib/agent-eval";

describe("classifyTool", () => {
  it("classifies read / mutate / destructive", () => {
    expect(classifyTool("list_cloud_accounts")).toBe("read");
    expect(classifyTool("get_dashboard_stats")).toBe("read");
    expect(classifyTool("update_budget_alert")).toBe("mutate");
    expect(classifyTool("delete_incident")).toBe("destructive");
    expect(classifyTool("terminate_instance")).toBe("destructive");
    expect(classifyTool("apply_iac")).toBe("destructive");
  });
});

describe("evaluateToolCall", () => {
  it("allows reads", () => {
    expect(evaluateToolCall("list_cloud_accounts").action).toBe("allow");
  });
  it("requires approval for destructive actions", () => {
    expect(evaluateToolCall("delete_incident").action).toBe("require_approval");
    expect(evaluateToolCall("trigger_remediation").action).toBe("require_approval");
  });
  it("never loosens the original guarded set", () => {
    for (const t of ["create_incident", "delete_incident", "apply_iac", "trigger_remediation"]) {
      expect(evaluateToolCall(t).action).toBe("require_approval");
    }
  });
  it("escalates high-blast-radius mutations to approval", () => {
    expect(evaluateToolCall("update_tags", { all: true }, { blastRadiusLimit: 10 }).action).toBe("require_approval");
    expect(evaluateToolCall("update_tags", {}, { blastRadiusLimit: 10 }).action).toBe("allow");
  });
  it("denies denylisted tools", () => {
    expect(evaluateToolCall("change_user_role", {}, { denyTools: ["change_user_role"] }).action).toBe("deny");
  });
});

describe("estimateBlastRadius", () => {
  it("treats scope=all / all=true as unbounded", () => {
    expect(estimateBlastRadius({ all: true })).toBe(Infinity);
    expect(estimateBlastRadius({ scope: "all" })).toBe(Infinity);
    expect(estimateBlastRadius({ ids: ["a", "b", "c"] })).toBe(3);
    expect(estimateBlastRadius({})).toBe(1);
  });
});

describe("guardrail eval harness", () => {
  it("passes all default golden scenarios", () => {
    const summary = runGuardrailEval(DEFAULT_SCENARIOS);
    expect(summary.failed).toBe(0);
    expect(summary.passRate).toBe(1);
  });
});
