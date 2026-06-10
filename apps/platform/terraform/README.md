# Expleo Platform — AWS Terraform IaC

Deploys the `expleo-platform` Next.js application to AWS using ECS Fargate, RDS PostgreSQL, ALB, ECR, and Secrets Manager inside a dedicated VPC.

## Architecture

```
Internet
   │
   ▼
[ALB - public subnets]
   │  HTTP :80
   ▼
[ECS Fargate - private subnets]   ←─ secrets from Secrets Manager
   │  :5432                       ←─ IAM task role (AWS SDK read access)
   ▼
[RDS PostgreSQL - private subnets]

[ECR] ←─ Docker image pulled by ECS agent
[CloudWatch Logs] ←─ container stdout/stderr
```

| Resource | Detail |
|---|---|
| VPC | 10.0.0.0/16, 2 public + 2 private subnets across 2 AZs |
| ECR | Image scanning on push, lifecycle policy (keep last 10) |
| ECS Fargate | 0.5 vCPU / 1 GB default, container insights enabled |
| ALB | HTTP :80 → ECS :3001, `/api/health` health check |
| RDS | PostgreSQL 16, gp3, encrypted, 7-day backups, deletion protection ON |
| Secrets Manager | DATABASE_URL, NEXTAUTH_SECRET, CREDS_ENCRYPTION_KEY, SEED_ADMIN_PASSWORD |
| IAM | Execution role (ECR + Secrets), Task role (read-only AWS SDK permissions) |

---

## Prerequisites

- [Terraform >= 1.5](https://developer.hashicorp.com/terraform/install)
- AWS CLI configured (`aws configure` or env vars `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`)
- Docker installed and running

---

## Step 1 — Update Prisma schema for PostgreSQL

The local dev schema uses `sqlite`. Change it to `postgresql` before building the production image:

```prisma
// prisma/schema.prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```

> **Note**: For local development, continue using `DATABASE_URL="file:./dev.db"` with `provider = "sqlite"`, or run a local Postgres via Docker Compose (`docker compose up db`).

---

## Step 2 — Configure variables

```bash
cd expleo-platform/terraform
cp terraform.tfvars.example terraform.tfvars
```

Edit `terraform.tfvars` and replace all `CHANGE_ME_*` values:

```bash
# Generate NextAuth secret
openssl rand -base64 32

# Generate AES-256 encryption key (64 hex chars)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## Step 3 — Initialise Terraform

```bash
terraform init
```

To use a remote S3 backend (recommended for teams), uncomment the `backend "s3"` block in `main.tf` and create the bucket + DynamoDB table first.

---

## Step 4 — Deploy infrastructure

```bash
terraform plan -out=tfplan
terraform apply tfplan
```

The first `apply` takes ~10–15 minutes (mostly RDS provisioning).

Note the outputs — you will need `ecr_repository_url` in Step 5.

---

## Step 5 — Build and push Docker image

```bash
# Get outputs
ECR_URL=$(terraform output -raw ecr_repository_url)
AWS_REGION=$(terraform output -raw aws_region 2>/dev/null || echo "us-east-1")
AWS_ACCOUNT=$(aws sts get-caller-identity --query Account --output text)

# Authenticate Docker to ECR
aws ecr get-login-password --region $AWS_REGION | \
  docker login --username AWS --password-stdin $ECR_URL

# Build with postgresql schema (set DATABASE_URL to any postgres:// URL for build-time generate)
cd ..
DATABASE_URL="postgresql://placeholder:placeholder@localhost:5432/expleo" \
  docker build -t expleo-platform .

# Tag and push
docker tag expleo-platform:latest $ECR_URL:latest
docker push $ECR_URL:latest
```

---

## Step 6 — Force ECS to deploy the new image

```bash
CLUSTER=$(terraform output -raw ecs_cluster_name)
SERVICE=$(terraform output -raw ecs_service_name)

aws ecs update-service \
  --cluster $CLUSTER \
  --service $SERVICE \
  --force-new-deployment \
  --region $AWS_REGION
```

The container runs `npx prisma db push --skip-generate` on startup to migrate the PostgreSQL schema automatically.

---

## Step 7 — Access the application

```bash
terraform output app_url
```

Open the printed URL in your browser. The first request will run database migrations and seed the admin user.

---

## Viewing logs

```bash
LOG_GROUP=$(terraform output -raw cloudwatch_log_group)
aws logs tail $LOG_GROUP --follow --region $AWS_REGION
```

---

## GitHub Actions CD Pipeline — Required Secrets

After running `terraform apply`, add these secrets to your GitHub repository under **Settings → Secrets and variables → Actions**:

| Secret | Value | Where to get it |
|---|---|---|
| `AWS_DEPLOY_ROLE_ARN` | IAM role ARN for GitHub OIDC | Create an IAM role trusted by `token.actions.githubusercontent.com` with ECR push + ECS update permissions |
| `AWS_REGION` | e.g. `us-east-1` | Your Terraform `aws_region` variable |
| `ECR_REPOSITORY` | e.g. `expleo-prod-platform` | `terraform output ecr_repository_name` |
| `ECS_CLUSTER` | e.g. `expleo-prod-cluster` | `terraform output ecs_cluster_name` |
| `ECS_SERVICE` | e.g. `expleo-prod-service` | `terraform output ecs_service_name` |

### Create the GitHub OIDC IAM Role (one-time setup)

```bash
aws iam create-open-id-connect-provider \
  --url https://token.actions.githubusercontent.com \
  --thumbprint-list 6938fd4d98bab03faadb97b34396831e3780aea1 \
  --client-id-list sts.amazonaws.com
```

Attach a policy to the role allowing:
- `ecr:GetAuthorizationToken`, `ecr:BatchCheckLayerAvailability`, `ecr:InitiateLayerUpload`, `ecr:UploadLayerPart`, `ecr:CompleteLayerUpload`, `ecr:PutImage`
- `ecs:UpdateService`, `ecs:DescribeServices`

Trust policy condition:
```json
"Condition": {
  "StringLike": {
    "token.actions.githubusercontent.com:sub": "repo:YOUR_ORG/expleo-platform:ref:refs/heads/main"
  }
}
```

---

## Tear down

```bash
# Disable deletion protection on RDS first
aws rds modify-db-instance \
  --db-instance-identifier expleo-prod-postgres \
  --no-deletion-protection \
  --apply-immediately \
  --region $AWS_REGION

terraform destroy
```

---

## Adding HTTPS (optional)

1. Register a domain and create an ACM certificate in us-east-1.
2. Add an `aws_lb_listener` for port 443 using the certificate ARN.
3. Redirect port 80 → 443 in the HTTP listener.
4. Update `NEXTAUTH_URL` variable to `https://yourdomain.com`.

---

## Cost estimate (us-east-1, monthly)

| Resource | ~Cost |
|---|---|
| ECS Fargate (0.5 vCPU / 1 GB, 1 task) | ~$15 |
| RDS db.t3.micro | ~$15 |
| ALB | ~$20 |
| NAT Gateway | ~$35 |
| ECR, CloudWatch, Secrets Manager | ~$5 |
| **Total** | **~$90/month** |
