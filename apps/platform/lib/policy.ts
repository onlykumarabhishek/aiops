/**
 * Policy-as-code engine.
 *
 * Evaluates a planned set of resources against governance guardrails before an
 * IaC run is allowed to apply. Ships with a built-in, dependency-free rule set
 * so it works out of the box; an external engine (OPA / Rego, Conftest) can be
 * slotted in via the `PolicyEngine` interface for teams that already maintain
 * Rego policies.
 *
 * Decision model:
 *   deny  → at least one hard violation; the run must not apply.
 *   warn  → soft violations; apply allowed but flagged for reviewer attention.
 *   pass  → clean.
 */

export interface PlannedResource {
  type: string;                          // e.g. "aws_instance", "aws_s3_bucket"
  name: string;                          // resource local name
  region?: string;
  tags?: Record<string, string>;
  monthlyCost?: number;
  /** Free-form config used by rules (e.g. ingress cidr blocks, public flags). */
  config?: Record<string, unknown>;
}

export interface PolicyConfig {
  requiredTags?: string[];               // every resource must carry these tag keys
  forbiddenTypes?: string[];             // resource types that may never be created
  allowedRegions?: string[];             // if set, region must be in this list
  maxMonthlyCost?: number;               // total estimated monthly cost ceiling
  denyPublicIngress?: boolean;           // block 0.0.0.0/0 ingress on security groups
}

export type PolicyDecision = "pass" | "warn" | "deny";

export interface PolicyViolation {
  rule: string;
  severity: "deny" | "warn";
  resource?: string;
  message: string;
}

export interface PolicyResult {
  decision: PolicyDecision;
  ok: boolean;                           // true when decision !== "deny"
  violations: PolicyViolation[];
  evaluated: number;                     // number of resources checked
}

const PUBLIC_CIDRS = new Set(["0.0.0.0/0", "::/0"]);

export interface PolicyEngine {
  evaluate(resources: PlannedResource[], cfg: PolicyConfig): PolicyResult;
}

export const builtinPolicyEngine: PolicyEngine = {
  evaluate(resources, cfg) {
    const violations: PolicyViolation[] = [];

    for (const r of resources) {
      const ref = `${r.type}.${r.name}`;

      // Forbidden resource types
      if (cfg.forbiddenTypes?.includes(r.type)) {
        violations.push({ rule: "forbidden_type", severity: "deny", resource: ref, message: `Resource type "${r.type}" is not permitted` });
      }

      // Required tags
      if (cfg.requiredTags?.length) {
        const tags = r.tags ?? {};
        const missing = cfg.requiredTags.filter(t => !(t in tags) || !String(tags[t] ?? "").trim());
        if (missing.length) {
          violations.push({ rule: "required_tags", severity: "deny", resource: ref, message: `Missing required tag(s): ${missing.join(", ")}` });
        }
      }

      // Region allowlist
      if (cfg.allowedRegions?.length && r.region && !cfg.allowedRegions.includes(r.region)) {
        violations.push({ rule: "allowed_regions", severity: "deny", resource: ref, message: `Region "${r.region}" is not in the allowed list` });
      }

      // Public ingress
      if (cfg.denyPublicIngress) {
        const cidrs = extractIngressCidrs(r.config);
        if (cidrs.some(c => PUBLIC_CIDRS.has(c))) {
          violations.push({ rule: "deny_public_ingress", severity: "deny", resource: ref, message: "Open ingress from 0.0.0.0/0 is not allowed" });
        }
      }
    }

    // Aggregate cost ceiling (soft → warn)
    if (typeof cfg.maxMonthlyCost === "number") {
      const total = resources.reduce((s, r) => s + (r.monthlyCost ?? 0), 0);
      if (total > cfg.maxMonthlyCost) {
        violations.push({ rule: "max_monthly_cost", severity: "warn", message: `Estimated monthly cost $${total.toFixed(2)} exceeds ceiling $${cfg.maxMonthlyCost.toFixed(2)}` });
      }
    }

    const hasDeny = violations.some(v => v.severity === "deny");
    const decision: PolicyDecision = hasDeny ? "deny" : violations.length ? "warn" : "pass";
    return { decision, ok: !hasDeny, violations, evaluated: resources.length };
  },
};

function extractIngressCidrs(config?: Record<string, unknown>): string[] {
  if (!config) return [];
  const out: string[] = [];
  const push = (v: unknown) => { if (typeof v === "string") out.push(v); else if (Array.isArray(v)) v.forEach(x => typeof x === "string" && out.push(x)); };
  push(config.cidr_blocks);
  push((config.ingress as Record<string, unknown> | undefined)?.cidr_blocks);
  if (Array.isArray(config.ingress)) {
    for (const ing of config.ingress) push((ing as Record<string, unknown>)?.cidr_blocks);
  }
  return out;
}

export function evaluatePolicy(resources: PlannedResource[], cfg: PolicyConfig, engine: PolicyEngine = builtinPolicyEngine): PolicyResult {
  return engine.evaluate(resources, cfg);
}

/**
 * Lightweight extraction of resources from Terraform HCL for policy evaluation.
 * Heuristic (regex-based) — good enough to enforce guardrails on generated HCL;
 * production can swap in `terraform show -json` plan output mapped to PlannedResource[].
 */
export function extractResourcesFromTerraform(hcl: string): PlannedResource[] {
  const resources: PlannedResource[] = [];
  const blockRe = /resource\s+"([a-z0-9_]+)"\s+"([a-zA-Z0-9_-]+)"\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(hcl))) {
    const [, type, name] = m;
    const body = sliceBlock(hcl, blockRe.lastIndex - 1);
    resources.push({
      type,
      name,
      region: matchAttr(body, "region") ?? matchAttr(body, "availability_zone")?.replace(/[a-z]$/, ""),
      tags: extractTags(body),
      config: { cidr_blocks: extractCidrList(body) },
    });
  }
  return resources;
}

function sliceBlock(src: string, openBraceIdx: number): string {
  let depth = 0;
  for (let i = openBraceIdx; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) return src.slice(openBraceIdx + 1, i); }
  }
  return src.slice(openBraceIdx + 1);
}

function matchAttr(body: string, key: string): string | undefined {
  const m = new RegExp(`\\b${key}\\s*=\\s*"([^"]+)"`).exec(body);
  return m?.[1];
}

function extractTags(body: string): Record<string, string> {
  const tags: Record<string, string> = {};
  const tagsBlock = /tags\s*=\s*\{([^}]*)\}/.exec(body);
  if (!tagsBlock) return tags;
  const kvRe = /([A-Za-z0-9_-]+)\s*=\s*"([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = kvRe.exec(tagsBlock[1]))) tags[m[1]] = m[2];
  return tags;
}

function extractCidrList(body: string): string[] {
  const m = /cidr_blocks\s*=\s*\[([^\]]*)\]/.exec(body);
  if (!m) return [];
  return Array.from(m[1].matchAll(/"([^"]+)"/g)).map(x => x[1]);
}
