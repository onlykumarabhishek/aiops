# Release notes — v1.2.0

_Expleo AIOps monorepo · 2026-06-09_

**Production-hardening + monorepo consolidation.** The SaaS control plane and the deployable
IaC data plane now live in one repository, with the production blockers closed in code/config.

## Highlights
- **One monorepo** — `apps/platform` (Next.js SaaS console), `infra/aiops` (Terraform + serverless
  AIOps across AWS/Azure/GCP/Claude/OpenAI), `packages/contracts` (shared RCA schema).
- **Postgres-ready production image** — Dockerfile swaps the Prisma provider via `DB_PROVIDER`
  (local dev stays SQLite).
- **Secrets hygiene** — dev `.env` scrubbed; root `.gitignore` blocks all `.env*`; secrets sourced
  from AWS Secrets Manager.
- **CI activated at root** — `platform-ci` (lint, typecheck, CodeQL, audit, vitest, build, Docker,
  OIDC→ECS deploy) and `infra-ci` (fmt, validate, tflint, checkov, pytest), path-scoped.
- **Remote state** — S3 backend (partial config) on every infra stack.

## What's included
- 18 infra modules · 5 stacks · MCP RCA server · LLMOps loop (RCA → approval-gated remediation →
  config) · architecture diagrams (SVG/Mermaid/PNG).
- Platform: 80 API routes, RBAC + multi-tenancy, encryption-key rotation, audit HMAC, SSRF guard,
  Redis rate-limiting, full ECS deploy topology.

## Validation
- Infra: **102 `.tf` parse · checkov 230 / 0 failed · 14/14 pytest.**
- Platform: structure + configs valid; full typecheck/build runs in `platform-ci` (not in the
  build sandbox — Prisma engine download was blocked there).

## Upgrade / migration notes
- Production DB is now PostgreSQL — provision RDS, set `DATABASE_URL`, apply the schema.
- Move any secrets out of `.env` into Secrets Manager and **rotate** dev values.
- See `PRODUCTION_READINESS.md` for the go-live checklist and `docs/DEPLOYMENT_RUNBOOK.md` to deploy.

## Tag this release
```bash
git add -A && git commit -m "v1.2.0: monorepo + production hardening"
git tag -a v1.2.0 -m "Expleo AIOps v1.2.0"
git push origin main --tags
```
