# AWS pilot — reference implementation

End-to-end AIOps pilot for one AWS workload.

## Flow

```
ALB/App metrics ─▶ CloudWatch (SLO-burn + anomaly alarms) + DevOps Guru
                        │  (ALARM state change)
                        ▼
                  EventBridge rule ─▶ agentic RCA Lambda
                        │                 ├─ kill-switch check (SSM param)
                        │                 ├─ reason: Bedrock/Claude  ── or ──▶ external MCP agent
                        │                 ├─ create OpsItem + SNS notify
                        ▼                 └─ (optional) start approval-gated runbook
                  SSM Automation runbook ─▶ aws:approve (HUMAN) ─▶ ECS forceNewDeployment
FinOps: Cost Explorer anomaly + monthly budget ─▶ SNS
```

## Deploy

```bash
cp terraform.tfvars.example terraform.tfvars   # edit metric_dimensions etc.
terraform init
terraform plan
terraform apply
# confirm the SNS email subscription, then enable Bedrock model access in the console.
```

## Notes & prerequisites

- **Application Signals / telemetry** must be enabled on the workload so the metrics referenced
  in `metric_dimensions` exist. The defaults target an Application Load Balancer.
- **Bedrock**: enable model access for `bedrock_model_id` in the target region (`rca_mode = "bedrock"`).
- **MCP mode**: set `rca_mode = "mcp"`, `mcp_endpoint`, and a client-owned `mcp_secret_arn`.
- **Safety**: `auto_remediate = false` keeps the Lambda in propose-only mode. Even with it on, the
  SSM document's `aws:approve` step requires a human. Flip the kill-switch SSM parameter to
  `disabled` to stop all automation immediately.
- Tag in-scope resources with `aiops:pilot = aiops-pilot` so remediation IAM (tag-scoped) and
  DevOps Guru pick them up.
