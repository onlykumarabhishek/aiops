/**
 * Agent guardrails.
 *
 * Generalises the orchestrator's previous hardcoded GUARDED_TOOLS set into a
 * risk-classified decision layer for every agent tool call. Each call is
 * classified (read / mutate / destructive) and evaluated against guardrails —
 * deny-list, approval requirements, and blast-radius limits — producing one of:
 *   allow            → execute immediately
 *   require_approval → queue for human approval (existing InfraApproval flow)
 *   deny             → block and report
 *
 * Pure and dependency-free so it can be unit-tested and run through the eval
 * harness (lib/agent-eval.ts).
 */

export type ToolClass = "read" | "mutate" | "destructive";
export type GuardrailAction = "allow" | "require_approval" | "deny";

export interface GuardrailConfig {
  /** Tools that must never run (highest precedence). */
  denyTools?: string[];
  /** Tools that always require approval, regardless of classification. */
  alwaysApprove?: string[];
  /** Max resources a single mutate/destructive call may affect before approval. */
  blastRadiusLimit?: number;
}

export interface GuardrailDecision {
  action: GuardrailAction;
  classification: ToolClass;
  reason: string;
}

// Backstop set preserved from the original orchestrator so behaviour never loosens.
const FLOOR_APPROVE = new Set(["create_incident", "delete_incident", "apply_iac", "trigger_remediation"]);

const DESTRUCTIVE_RE = /^(delete_|destroy|terminate|remove_|revoke_|resolve_all|purge)/;
const MUTATE_RE = /^(create_|update_|add_|toggle_|change_|sync_|run_|scan_|optimize|trigger_|apply_)/;

export function classifyTool(name: string): ToolClass {
  if (DESTRUCTIVE_RE.test(name) || name === "apply_iac" || name === "trigger_remediation") return "destructive";
  if (MUTATE_RE.test(name)) return "mutate";
  return "read";
}

/** Heuristic blast radius from tool params (bulk flags, scope=all, large counts). */
export function estimateBlastRadius(params: Record<string, unknown>): number {
  if (params.all === true || params.scope === "all") return Number.POSITIVE_INFINITY;
  for (const v of Object.values(params)) {
    if (Array.isArray(v)) return v.length;
    if (typeof v === "number" && /count|limit|replicas|instances/i.test(JSON.stringify(params))) return v;
  }
  return 1;
}

export function evaluateToolCall(
  toolName: string,
  params: Record<string, unknown> = {},
  cfg: GuardrailConfig = {}
): GuardrailDecision {
  const classification = classifyTool(toolName);

  if (cfg.denyTools?.includes(toolName)) {
    return { action: "deny", classification, reason: `Tool "${toolName}" is denied by policy` };
  }

  if (classification === "destructive") {
    return { action: "require_approval", classification, reason: `Destructive action "${toolName}" requires human approval` };
  }

  if (FLOOR_APPROVE.has(toolName) || cfg.alwaysApprove?.includes(toolName)) {
    return { action: "require_approval", classification, reason: `Action "${toolName}" requires human approval` };
  }

  if (classification === "mutate") {
    const limit = cfg.blastRadiusLimit ?? Infinity;
    const radius = estimateBlastRadius(params);
    if (radius > limit) {
      return { action: "require_approval", classification, reason: `Action "${toolName}" affects ${radius === Infinity ? "all" : radius} resources (limit ${limit}) — approval required` };
    }
    return { action: "allow", classification, reason: `Low-impact change "${toolName}" permitted` };
  }

  return { action: "allow", classification, reason: "Read-only operation" };
}
