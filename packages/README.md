# packages — shared contracts & conventions

Shared, language-neutral contracts so the **control plane** (`apps/platform`) and the
**data plane** (`infra/aiops`) interoperate.

- **`contracts/rca-schema.json`** — the RCA result every reasoning path returns: the platform
  agent (`lib/agent-orchestrator.ts`), the infra RCA Lambdas/Functions, and the MCP server all
  conform to it. This is what lets `rca_mode = "mcp"` in `infra/aiops` point at the platform's
  agent endpoint.

### SSM parameter conventions (data plane ↔ app)
| Parameter | Meaning |
|-----------|---------|
| `/<prefix>/automation/enabled` | Master kill switch (`enabled`/`disabled`) |
| `/<prefix>/llmops/model_tier` · `cache_enabled` · `route_throttle` | App runtime config set by remediation |
| `/<prefix>/llmops/active_prompt_version` | Promoted prompt the app reads |
| `/<prefix>/llmops/promotion_allowed` | Eval-gate promotion flag (CI reads) |
| `/<prefix>/llmops/guardrail_mode` · `guardrail_thresholds` | Guardrail config |
