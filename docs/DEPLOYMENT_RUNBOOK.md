# Deployment runbook (one page)

Audience: delivery / SRE taking Expleo AIOps live. Two independent deploys — the **platform**
(hosted once) and the **AIOps infra** (per client account).

## 0 · Prerequisites
- Tools: Terraform ≥ 1.5, Node 20, Docker, AWS CLI (+ Azure/gcloud for those stacks).
- A tfstate S3 bucket + DynamoDB lock table; an AWS account/role for the platform (OIDC).
- Bedrock model access enabled; (for parity) Vertex + Azure OpenAI endpoints/roles.

## A · Platform (SaaS console)
1. **DB**: provision PostgreSQL (`apps/platform/terraform` includes RDS) and set `DATABASE_URL`
   (pooled, e.g. `?connection_limit=10`).
2. **Secrets** → AWS Secrets Manager / GitHub Actions secrets:
   `NEXTAUTH_SECRET`, `CREDS_ENCRYPTION_KEY[S]`, `OPENAI_API_KEY`, OAuth client IDs/secrets,
   Upstash; deploy: `AWS_DEPLOY_ROLE_ARN`, `AWS_REGION`, `ECR_REPOSITORY`, `ECS_CLUSTER`,
   `ECS_SERVICE`. **Rotate any dev values.**
3. **Provision app infra**: `cd apps/platform/terraform && terraform init && terraform apply`
   (VPC, ALB, ECS, ECR, RDS, secrets). Put TLS/WAF in front of the ALB.
4. **Ship**: push to `main` → `platform-ci` builds the Postgres image, pushes to ECR, forces an
   ECS deployment, and waits for stability. (Image is built with `DB_PROVIDER=postgresql`.)
5. **Verify**: `GET /api/health` 200; sign in via SSO; confirm an assessment + a dashboard render.

## B · AIOps infra (per client account)
1. `cd infra/aiops/stacks/<stack>` and `cp terraform.tfvars.example terraform.tfvars` (edit
   workload, metrics, `approver_arns`, `notification_emails`).
2. `terraform init -backend-config=../../backend.hcl -backend-config="key=aiops/<stack>/terraform.tfstate"`
3. `terraform plan` → review → `terraform apply`.
4. Post-deploy: confirm the SNS email subscription; tag workload resources for DevOps Guru
   (`Devops-guru-<prefix> = <scope_tag_value>`); enable Application Signals.
5. Keep `auto_remediate = false` for the pilot — the SSM runbook still requires human approval.

## C · Connect the planes (optional)
- Point the infra RCA at the platform agent: set `rca_mode = "mcp"`, `mcp_endpoint` + `mcp_secret_arn`.
- Both speak `packages/contracts/rca-schema.json`.

## D · Smoke test the loop
- Trigger a test alarm → RCA Lambda runs → OpsItem + SNS notification → (if approved) SSM runbook.
- Flip the kill switch off and confirm no automation runs:
  `aws ssm put-parameter --name /<prefix>/automation/enabled --value disabled --overwrite`.

## E · Rollback & safety
- **Platform**: redeploy the previous ECR image tag (or `ecs update-service` to the prior task def).
- **Infra**: `terraform apply` a reverted change, or set the kill switch to `disabled` to halt all
  auto-remediation instantly.
- **Incident**: every agent action is logged (CloudWatch + OpsItems) and reversible.
