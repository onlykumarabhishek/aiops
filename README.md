# Expleo AIOps — monorepo

Agentic, self-healing operations for multi-cloud and GenAI workloads — one repository combining the
**control plane** (a multi-tenant SaaS console) and the **data plane** (deployable per-client
infrastructure), plus the shared contracts that link them.

```
.
├── apps/
│   └── platform/      # Next.js + TypeScript SaaS console (Prisma, RBAC, multi-tenant)
│                      #   assessments · FinOps/TCO · incidents · drift · compliance
│                      #   IaC orchestrator · agent/LLMOps · dashboards
├── infra/
│   └── aiops/         # Terraform IaC + serverless RCA/remediation deployed INTO a client cloud
│                      #   AWS · Azure · GCP stacks + LLMOps modules + MCP server
├── packages/
│   └── contracts/     # Shared RCA JSON schema + SSM naming conventions
├── .github/workflows/ # CI: terraform fmt/validate/tflint/checkov + python tests + platform lint/test
└── Makefile           # make validate | test | lint | scan | platform-*
```

## The two planes

| | `apps/platform` (control plane) | `infra/aiops` (data plane) |
|---|---|---|
| What | Hosted SaaS console | IaC deployed into the client's cloud |
| Stack | Next.js, TypeScript, Prisma | Terraform (HCL), Python Lambdas/Functions |
| Role | Reads/assesses clouds, orchestrates, dashboards, agent | Native detect → RCA → approval-gated remediate loop |
| State | Multi-tenant database | Stateless; config in SSM |

**How they connect**
- The platform's IaC orchestrator (`lib/iac-orchestrator.ts`, `terraform-runner.ts`) can **deploy**
  the `infra/aiops` stacks into a client account.
- The platform's agent (`lib/agent-orchestrator.ts`) can **be** the MCP endpoint the infra RCA
  engines call: set `rca_mode = "mcp"` and point at it. Both speak `packages/contracts/rca-schema.json`.
- The infra's OpsItems / alarms / telemetry feed the platform's incidents & observability views.

## Quick start

```bash
# Data plane — deploy an AIOps pilot into a cloud account
cd infra/aiops/stacks/aws-pilot
cp terraform.tfvars.example terraform.tfvars && terraform init && terraform plan

# Control plane — run the SaaS console locally
cd apps/platform
npm install && npm run dev
```

## Validate

```bash
make validate   # infra: hcl2 + py_compile + yaml
make scan       # infra: checkov
make test       # infra: pytest
make platform-test
```

See [`RELEASE_NOTES.md`](RELEASE_NOTES.md) · [`MIGRATION.md`](MIGRATION.md) · [`docs/DEPLOYMENT_RUNBOOK.md`](docs/DEPLOYMENT_RUNBOOK.md) · [`PRODUCTION_READINESS.md`](PRODUCTION_READINESS.md)

See [`infra/aiops/README.md`](infra/aiops/README.md), [`infra/aiops/VALIDATION_REPORT.md`](infra/aiops/VALIDATION_REPORT.md),
[`infra/aiops/docs/architecture.md`](infra/aiops/docs/architecture.md) and [`CHANGELOG.md`](CHANGELOG.md).
