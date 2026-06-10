# AIOps Platform — Terraform reference implementation

Infrastructure-as-Code for the Expleo Cloud Practice **AIOps** offerings: agentic, self-healing
operations for cloud and GenAI workloads, delivered as time-boxed pilots and productionised under
Build & Run.

> **Maturity at a glance**
> - **`stacks/aws-pilot` — reference (built out, validated).** End-to-end pilot: telemetry & SLOs →
>   detection (CloudWatch anomaly + DevOps Guru) → EventBridge → **agentic RCA Lambda
>   (pluggable Bedrock/Claude + MCP)** → **SSM Automation remediation with human-in-the-loop
>   approval** → FinOps cost anomaly → least-privilege IAM, kill switch & audit.
> - **`stacks/azure-pilot`, `stacks/gcp-pilot` — scaffolds.** Real, deployable core (telemetry,
>   alerts, action/notification, remediation runbook, budget) ready to extend to full parity.
> - **`stacks/claude-llmops`, `stacks/openai-llmops` — scaffolds.** LLM observability (cost, latency,
>   quality), alarms, dashboard and eval/guardrail config via the shared `llm-observability` module.


## Architecture

![AIOps Platform architecture](docs/architecture.svg)

A maintainable Mermaid version is in [`docs/architecture.md`](docs/architecture.md), which also includes the **LLMOps RCA→remediation loop** ([`docs/llmops-loop.svg`](docs/llmops-loop.svg)).

## Repository layout

```
aiops-platform/
├── modules/            # reusable Terraform modules
│   ├── notifications/      # SNS topic + service publish policy (shared)
│   ├── aws-governance/     # kill switch, permissions boundary, approval topic
│   ├── aws-observability/  # SLO-burn + anomaly alarms, DevOps Guru, dashboard
│   ├── aws-remediation/    # SSM Automation runbook (HITL approve) + least-priv role
│   ├── aws-agentic-rca/    # RCA Lambda (Bedrock + MCP) + IAM
│   ├── aws-finops/         # Cost Explorer anomaly + budget
│   ├── azure-aiops/        # Azure scaffold
│   ├── gcp-aiops/          # GCP scaffold
│   └── llm-observability/  # Claude/OpenAI LLMOps scaffold
├── stacks/             # deployable compositions (one per offering)
├── lambdas/agentic_rca/    # RCA engine (Python): Bedrock + MCP hook
├── ssm-documents/          # SSM Automation runbooks (YAML)
└── scripts/                # packaging & local validation helpers
```

## Governance & safety (built in)

- **Read-only by default / human-in-the-loop.** Every remediation runs through an `aws:approve`
  step in the SSM Automation document; nothing is changed without an approver.
- **Kill switch.** `/<prefix>/automation/enabled` SSM parameter; set to `disabled` to halt all
  auto-remediation instantly. The RCA Lambda checks it before acting.
- **Least privilege.** Each role carries a permissions boundary (region-locked, no IAM/billing
  escalation); remediation actions are scoped by resource tag.
- **Auditable & reversible.** All Lambda actions are logged to CloudWatch; OpsItems record every RCA.
- **Credentials stay with the client.** No long-lived secrets in code; MCP/provider keys are read
  from a client-owned Secrets Manager ARN at runtime.

## Quick start (AWS pilot)

```bash
cd stacks/aws-pilot
cp terraform.tfvars.example terraform.tfvars   # edit for your workload
terraform init
terraform plan
terraform apply
```

Requires Terraform >= 1.5, an AWS account with Amazon Bedrock model access enabled (for `rca_mode = "bedrock"`),
and CloudWatch Application Signals enabled on the target workload.

## Local validation

```bash
python3 scripts/validate.py   # HCL syntax (python-hcl2), Python compile, YAML lint
```

See [`CHANGELOG.md`](CHANGELOG.md) for the release history.

## Security & quality

Validated with `checkov` (**106 passed / 0 failed**, 20 documented skips), HCL syntax
(`python-hcl2`), and `py_compile`. See [`VALIDATION_REPORT.md`](VALIDATION_REPORT.md).

- **Encryption**: customer-managed KMS (`modules/kms`, rotation on) across SNS, CloudWatch logs,
  Lambda env vars and the DLQ. Toggle with `create_kms_key` or bring your own `kms_key_arn`.
- **Resilience**: encrypted SQS dead-letter queue, reserved concurrency, X-Ray tracing.
- **Network**: optional Lambda VPC via `vpc_subnet_ids` / `vpc_security_group_ids`.
- **CI**: `.github/workflows/terraform.yml` runs fmt → validate → tflint → checkov → py_compile
  on every PR. Local equivalents via `make fmt|validate|lint|scan` and `.pre-commit-config.yaml`.

## Per-stack examples

Every stack ships a `terraform.tfvars.example` — copy to `terraform.tfvars` and edit:

| Stack | Example |
|-------|---------|
| `stacks/aws-pilot` | Helios Checkout&Orders on AWS (Application Signals) |
| `stacks/azure-pilot` | Same workload on Azure |
| `stacks/gcp-pilot` | Same workload on GCP |
| `stacks/claude-llmops` | Claude support assistant |
| `stacks/openai-llmops` | OpenAI / Azure OpenAI RAG search |

```bash
cd stacks/<stack> && cp terraform.tfvars.example terraform.tfvars
terraform init && terraform plan
```

## LLMOps modules (AI Ops for Claude & OpenAI)

The GenAI offerings now mirror the cloud AIOps loop end-to-end:

| Module | Purpose |
|--------|---------|
| `llm-observability` | Cost / latency / error metrics, dashboard, alarms |
| `llm-evalgate` | Eval-runner Lambda, pass-rate gate, promotion flag |
| `llm-agentic-rca` | RCA Lambda for LLM incidents (cost / latency / errors / quality) via Bedrock or MCP |
| `llm-remediation` | Approval-gated SSM runbook: model-tier routing, cache, prompt rollback, guardrail tighten, throttle |
| `llm-guardrails` | Bedrock Guardrails (Claude) + moderation / Content Safety thresholds (OpenAI) |
| `llm-finops` | Token/inference budget, daily spend-cap, cost alarm |
| `llm-prompt-registry` | Versioned prompt registry (DynamoDB, PITR + KMS) + active-version pointer |

Flow: alarms → `llm-agentic-rca` → propose action → `llm-remediation` (human approves) → app reads
the updated SSM config. Same governance as the cloud stacks: kill switch, HITL approval,
least-privilege, KMS, audit.
