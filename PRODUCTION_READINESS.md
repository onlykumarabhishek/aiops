# Production readiness

_Updated: 2026-06-09._

## Done in this hardening pass

### Platform (`apps/platform`)
- **Postgres build path** — the production Docker image now swaps the Prisma datasource provider
  to `postgresql` at build time (`ARG DB_PROVIDER=postgresql` in both build stages); the runner's
  `prisma db push` syncs that schema to `$DATABASE_URL`. Local dev keeps SQLite. Build a SQLite
  image with `--build-arg DB_PROVIDER=sqlite`.
- **Secrets hygiene** — the dev `.env`/`.env.local` that were copied in are scrubbed; the root
  `.gitignore` now blocks all `.env*` files. Production secrets come from AWS Secrets Manager
  (`apps/platform/terraform/secrets.tf`), not files.
- **CI activated at the monorepo root** — the app's full pipeline (lint, `tsc --noEmit`, ESLint,
  `npm audit`, CodeQL, vitest, `next build`, Docker, OIDC ECS deploy) now runs from
  `.github/workflows/platform.yml` (path-scoped to `apps/platform/**`).

### Infra (`infra/aiops`)
- **Remote state** — every stack has an S3 backend (partial config) + `backend.hcl.example`.
- Re-validated after the monorepo move: hcl2 + `py_compile` + YAML + checkov (0 failures) + pytest.

## Required before go-live (needs your environment)

- [ ] **Database** — provision PostgreSQL (RDS is in `apps/platform/terraform`), set `DATABASE_URL`
      (pooled), and confirm the schema applies (`prisma db push`, or regenerate Postgres migrations
      with `prisma migrate` if you want migration history).
- [ ] **Secrets** — populate GitHub Actions secrets for the deploy job
      (`AWS_DEPLOY_ROLE_ARN`, `AWS_REGION`, `ECR_REPOSITORY`, `ECS_CLUSTER`, `ECS_SERVICE`) and the
      runtime secrets (`NEXTAUTH_SECRET`, `CREDS_ENCRYPTION_KEY[S]`, OAuth client IDs/secrets,
      `OPENAI_API_KEY`, Upstash) via Secrets Manager. **Rotate anything that lived in a dev `.env`.**
- [ ] **App CI green** — run `platform-ci` to confirm typecheck/lint/tests/build pass (could not be
      run in the build sandbox; Prisma engine download was blocked there).
- [ ] **Infra plan/apply** — `terraform init -backend-config=backend.hcl` then `validate`/`plan`/
      `apply` per stack in the target account. Confirm provider schemas for the newer resources
      (Bedrock Guardrail/version, Cloud Functions gen2, Function App, automation webhook,
      DynamoDB SSE-CMK).
- [ ] **Cloud prerequisites** — Bedrock model access (± inference profile), DevOps Guru resource
      tagging, Application Signals enabled, KMS key-policy review, `approver_arns` set, Vertex /
      Azure OpenAI endpoints + roles provisioned.
- [ ] **Operational** — backups/PITR on the DB, log retention, alerting on the app itself, a
      WAF/TLS in front of the ALB, and runbooks. Keep `auto_remediate = false` until trusted.

## Verdict
No architectural blockers. The remaining items are standard promote-to-prod steps (provision DB +
secrets, run CI green, `terraform apply` in the account). The platform already ships a full
CI/CD pipeline, encryption-key rotation, audit integrity, SSRF/rate-limit guards, RBAC and a
production deploy topology.
