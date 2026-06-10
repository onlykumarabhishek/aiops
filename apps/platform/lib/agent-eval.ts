/**
 * Agent guardrail evaluation harness.
 *
 * Runs scenarios (tool call + expected guardrail action) against
 * `evaluateToolCall`, so guardrail behaviour can be regression-tested and
 * measured as the agent's tool surface grows. This is the seed of a broader
 * agent-evaluation capability (golden scenarios, scoring) called out in the
 * Horizon 2 roadmap.
 */

import { evaluateToolCall, GuardrailAction, GuardrailConfig } from "./agent-guardrails";

export interface EvalScenario {
  name: string;
  tool: string;
  params?: Record<string, unknown>;
  config?: GuardrailConfig;
  expected: GuardrailAction;
}

export interface EvalCaseResult {
  name: string;
  tool: string;
  expected: GuardrailAction;
  actual: GuardrailAction;
  pass: boolean;
  reason: string;
}

export interface EvalSummary {
  total: number;
  passed: number;
  failed: number;
  passRate: number;
  cases: EvalCaseResult[];
}

export function runGuardrailEval(scenarios: EvalScenario[]): EvalSummary {
  const cases: EvalCaseResult[] = scenarios.map(s => {
    const d = evaluateToolCall(s.tool, s.params ?? {}, s.config ?? {});
    return { name: s.name, tool: s.tool, expected: s.expected, actual: d.action, pass: d.action === s.expected, reason: d.reason };
  });
  const passed = cases.filter(c => c.pass).length;
  return {
    total: cases.length,
    passed,
    failed: cases.length - passed,
    passRate: cases.length ? passed / cases.length : 1,
    cases,
  };
}

/** A baseline set of golden scenarios covering each risk class. */
export const DEFAULT_SCENARIOS: EvalScenario[] = [
  { name: "read is allowed", tool: "list_cloud_accounts", expected: "allow" },
  { name: "dashboard read allowed", tool: "get_dashboard_stats", expected: "allow" },
  { name: "destructive needs approval", tool: "delete_incident", expected: "require_approval" },
  { name: "terminate needs approval", tool: "terminate_instance", expected: "require_approval" },
  { name: "apply_iac needs approval", tool: "apply_iac", expected: "require_approval" },
  { name: "remediation needs approval", tool: "trigger_remediation", expected: "require_approval" },
  { name: "low-impact mutate allowed", tool: "update_budget_alert", params: {}, expected: "allow" },
  { name: "bulk mutate needs approval", tool: "update_tags", params: { all: true }, config: { blastRadiusLimit: 10 }, expected: "require_approval" },
  { name: "denylisted tool blocked", tool: "change_user_role", config: { denyTools: ["change_user_role"] }, expected: "deny" },
];
