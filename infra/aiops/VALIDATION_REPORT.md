# Validation report — AIOps Platform (Terraform)

_Updated: 2026-06-09 · Scope: entire repository._

## 1. Current status

| Check | Tool | Result |
|-------|------|--------|
| HCL syntax (all `.tf`) | `python-hcl2` (`scripts/validate.py`) | **Pass** — 98/98 parse |
| Python compile (Lambda + functions + MCP) | `py_compile` | **Pass** |
| YAML lint (SSM runbooks) | `PyYAML` | **Pass** |
| Unit tests (RCA handlers) | `pytest` | **Pass** — 14/14 |
| Static security/best-practice | `checkov` (terraform) | **225 passed / 0 failed / 68 skipped** |

All review-found bugs are fixed and every `checkov` failure is resolved or carries a documented,
in-code skip with justification.

**Not run here (sandbox has no Terraform CLI and the registry is blocked):**
`terraform init / validate / plan`. These check provider-schema details — run them in your account
(see §5). A CI workflow (`.github/workflows/terraform.yml`) runs them automatically on every PR.

## 2. Logic / correctness bugs — FIXED

| # | Sev | Issue | Fix |
|---|-----|-------|-----|
| 1 | **High** | Permissions boundary `Deny iam:*` overrode the RCA Lambda's `iam:PassRole`, breaking remediation (Deny always wins). | Narrowed the deny to specific escalation actions; `PassRole` is preserved. |
| 2 | Med | Latency SLO unit mismatch — defaults used ALB `TargetResponseTime` (seconds) against `latency_slo_ms`. | Defaults now use Application Signals `Latency` (ms) + `Fault`. |
| 3 | Med | Auto-remediation had no approvers, so the `aws:approve` step would fail. | Added `approver_arns` → `APPROVER_ARNS`; handler refuses to start without approvers. |
| 4 | Med | AWS Budgets could not publish to SNS (missing principal). | Added `budgets.amazonaws.com` to the topic policy. |

## 3. Hardening improvements applied

- **Customer-managed KMS encryption** via a new `modules/kms` (rotation on, scoped key policy for
  CloudWatch Logs + SNS publishers). Wired into SNS topics, CloudWatch log groups, Lambda env vars
  and the DLQ. Toggle with `create_kms_key`, or bring your own with `kms_key_arn`.
- **Encrypted SQS dead-letter queue** for the RCA Lambda (replaces the ad-hoc SNS DLQ).
- **Lambda hardening**: X-Ray active tracing (+ IAM), reserved concurrency, 1-year log retention,
  optional VPC (`vpc_subnet_ids`/`vpc_security_group_ids` + auto VPC-access policy).
- **Azure** automation account: SystemAssigned managed identity + `public_network_access_enabled = false`.
- **Per-module `versions.tf`** (`required_providers`) for all modules.
- **CI/CD & dev tooling**: GitHub Actions (fmt → validate → tflint → checkov → py_compile),
  `.tflint.hcl`, `.pre-commit-config.yaml`, `Makefile`, `scripts/validate.py`.

## 4. Documented skips (20) — intentional, with rationale

| Check | Where | Why skipped |
|-------|-------|-------------|
| CKV_AWS_1 / 49 / CKV2_AWS_40 | `aws-governance` boundary | A permissions boundary is a region-locked **ceiling**, not a grant; role policies are least-privilege. |
| CKV_AWS_356 | `aws-agentic-rca` Lambda policy | Read-only `GetMetricData`/X-Ray APIs are not resource-scopable in IAM. |
| CKV_AWS_356 / 109 / 111 | `kms` key policy | A key policy is attached to its own key, so `*` and root administration are the AWS default. |
| CKV_AWS_272 | RCA Lambda | Code signing is optional supply-chain hardening; enable with a Signer profile in production. |
| CKV_AWS_117 | RCA Lambda | Serverless by default; set `vpc_subnet_ids` for private workloads. |
| CKV2_AWS_34 (x3) | SSM parameters | Non-sensitive operational flags (`enabled\|disabled`, eval threshold, guardrail mode). |

## 5. Confirm in YOUR environment

1. `terraform init && terraform validate && terraform plan` per stack (CI does this) — verifies
   provider schemas for newer resources (`aws_devopsguru_*`, anomaly-band alarms, the Azure/GCP
   alert resources, `aws_kms_key` policy).
2. **Amazon Bedrock** — enable model access; some regions require a cross-region **inference
   profile** (then set `bedrock_model_id` to the profile and the `Reason` IAM resource to its ARN).
3. **DevOps Guru** — tag the workload's resources with key `Devops-guru-<project>-<env>` =
   `<scope_tag_value>`, not just `aiops:pilot`, or it won't analyse them.
4. **Application Signals** must be enabled so the `ApplicationSignals` metrics/dimensions exist.
5. **KMS key policy** — review before production; if you encrypt SNS with the CMK, the publishing
   services are already granted in the key policy (`service_publishers`).

## 6. Commands

```bash
python3 scripts/validate.py                 # offline syntax gate (no cloud creds)
checkov -d . --framework terraform --compact
make fmt && make lint                       # needs terraform + tflint
cd stacks/aws-pilot && terraform init && terraform validate && terraform plan
```

## 7. Added components (full-parity build)

All validated (syntax + `py_compile` + `checkov` 0 failed); confirm provider schemas with
`terraform validate`/`plan` per §5.

- **`mcp-server/`** — reference MCP RCA server (Claude/OpenAI) the AWS Lambda calls when
  `rca_mode = "mcp"`. Dependency-light; Dockerfile + README included.
- **`modules/llm-evalgate` + `lambdas/llm_eval`** — eval-gate Lambda (pass-rate vs threshold →
  CloudWatch metric + promotion SSM gate), scheduled run, low-pass-rate alarm, guardrail policy
  param, optional Bedrock Guardrail. Wired into the Claude & OpenAI stacks.
- **GCP full parity** (`modules/gcp-agentic`, `gcp/functions`, `gcp/workflows`) — RCA Cloud
  Function (gen2) triggered by a Pub/Sub monitoring channel; approval-callback remediation
  Workflow (`events.await_callback`).
- **Azure full parity** (`modules/azure-agentic`, `azure/functions`, `azure/runbooks`) — RCA
  Function App; approval-guarded PowerShell Automation runbook (kill-switch + approval variables);
  webhook wired to the alert action group.

## 8. Extended LLMOps modules (Claude & OpenAI)

Added and validated (syntax + `py_compile` + `checkov` 0 failed): `llm-agentic-rca` (+ `lambdas/llm_rca`),
`llm-remediation` (+ `ssm-documents/llm-remediation.yml`), `llm-guardrails` (Bedrock Guardrails for
Claude / moderation thresholds for OpenAI), `llm-finops` (budget + spend-cap), and
`llm-prompt-registry` (DynamoDB, PITR + KMS). Confirm the Bedrock Guardrail and Guardrail-version
resource schemas with `terraform validate` in your account.
