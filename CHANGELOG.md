# Changelog

All notable changes to the AIOps Platform are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

> Status: pre-deployment. All releases pass the offline gate (HCL syntax, `py_compile`, YAML lint),
> `checkov` (0 failures), and unit tests. `terraform validate`/`plan` run in CI against your cloud
> accounts before apply.

## [1.2.0] - 2026-06-09

### Added
- `PRODUCTION_READINESS.md` with a go-live checklist.
- S3 remote-state backends (partial config) for every infra stack + `backend.hcl.example`.
- Root `platform-ci` workflow: the app's full pipeline (lint, typecheck, CodeQL, npm audit, vitest,
  build, Docker, OIDC ECS deploy), path-scoped to `apps/platform/**`.

### Changed
- Production Docker image targets **PostgreSQL** via `DB_PROVIDER` build arg (local dev stays SQLite).
- Infra workflow scoped to `infra/aiops/**`.

### Security
- Scrubbed the copied dev `.env`/`.env.local`; root `.gitignore` now blocks all `.env*` files.
  Production secrets are sourced from AWS Secrets Manager.

## [1.1.0] - 2026-06-09

### Changed
- **Monorepo reorganisation.** Combined the existing `expleo-platform` SaaS console and the
  `aiops-platform` IaC into one repository: web app → `apps/platform/` (clean source; original left
  as a backup), Terraform/serverless → `infra/aiops/`, shared contracts → `packages/`.
- Added `packages/contracts/rca-schema.json` (the RCA contract shared by the platform agent and the
  infra RCA engines / MCP server) and the SSM naming conventions.
- CI split into infra jobs (fmt/validate/tflint/checkov/pytest) + a platform job (lint/test);
  root `Makefile`, `.gitignore` and README updated for the monorepo.

## [1.0.0] - 2026-06-09

Reference implementation complete across AWS, Azure, GCP, Claude and OpenAI.

### Added
- **Real RCA reasoning** wired in every engine (no stubs): Amazon Bedrock (Claude) in the AWS
  Lambda, Vertex AI Gemini in the GCP Cloud Function (metadata-server token + `aiplatform.user`),
  Azure OpenAI in the Azure Function (managed-identity IMDS token + optional OpenAI-User role),
  and the standalone MCP server (Anthropic / OpenAI).
- **Per-stack examples**: `terraform.tfvars.example` for all five stacks.
- **Architecture diagrams**: `docs/architecture.svg`, `docs/llmops-loop.svg` (+ Mermaid in
  `docs/architecture.md`, + PNG renders) embedded in the README.
- **Unit tests**: `tests/` (14 `pytest` tests) covering parsing, Bedrock/MCP reasoning, incident
  classification, the eval gate, and the MCP server — all model/cloud calls mocked. Wired into CI
  and `make test`.

### Changed
- README now opens with the architecture diagram and a per-stack examples table.

## [0.4.0] - 2026-06-09

### Added
- Extended LLMOps modules so Claude & OpenAI mirror the cloud AIOps loop: `llm-agentic-rca`
  (+ `lambdas/llm_rca`), `llm-remediation` (+ `ssm-documents/llm-remediation.yml`),
  `llm-guardrails` (Bedrock Guardrails / moderation thresholds), `llm-finops` (budget + spend cap),
  and `llm-prompt-registry` (DynamoDB, PITR + KMS). Wired into both LLMOps stacks with a governance
  module (kill switch + permissions boundary).

## [0.3.0] - 2026-06-09

### Added
- **MCP RCA server** (`mcp-server/`) — external Claude/OpenAI agent for `rca_mode = "mcp"`.
- **LLMOps eval gate** (`llm-evalgate` + `lambdas/llm_eval`) — pass-rate vs threshold, promotion
  flag, scheduled run, guardrail policy.
- **Azure full parity** — RCA Function App + approval-guarded Automation runbook (kill-switch &
  approval variables) wired to the alert action group.
- **GCP full parity** — RCA Cloud Function (Pub/Sub-triggered) + approval-callback Cloud Workflow.

## [0.2.0] - 2026-06-09

### Added
- **KMS encryption** module + wiring (SNS, CloudWatch logs, Lambda env, SQS DLQ); `create_kms_key`
  toggle or bring-your-own `kms_key_arn`.
- Encrypted SQS dead-letter queue, X-Ray tracing, reserved concurrency, optional Lambda VPC.
- Per-module `versions.tf`; CI (`.github/workflows/terraform.yml`), `.tflint.hcl`,
  `.pre-commit-config.yaml`, `Makefile`, `scripts/validate.py`.

### Fixed
- **Permissions boundary** no longer blocks the RCA Lambda's `iam:PassRole` (the `Deny iam:*`
  override broke remediation).
- **Latency SLO unit mismatch** — defaults now use Application Signals `Latency` (ms).
- **Auto-remediation approvers** — added `approver_arns`; the runbook refuses to start without one.
- **AWS Budgets → SNS** publish permission (`budgets.amazonaws.com`).

### Security
- `checkov` clean (0 failures) with documented in-code skips for intentional findings.

## [0.1.0] - 2026-06-09

### Added
- Initial monorepo: **AWS reference** stack end-to-end (telemetry/SLOs → detection → EventBridge →
  agentic RCA Lambda with pluggable Bedrock/MCP → SSM Automation remediation with human approval →
  FinOps → least-privilege IAM, kill switch, audit).
- Real-but-lighter scaffolds for Azure, GCP, and Claude/OpenAI LLM observability.
- Root docs, governance model, and the offline `scripts/validate.py` gate.

[1.2.0]: #120---2026-06-09
[1.1.0]: #110---2026-06-09
[1.0.0]: #100---2026-06-09
[0.4.0]: #040---2026-06-09
[0.3.0]: #030---2026-06-09
[0.2.0]: #020---2026-06-09
[0.1.0]: #010---2026-06-09
