# Migration — `expleo-platform` → monorepo

How the existing `expleo-platform` was folded into this monorepo, and how to finish the cutover
on your machine. (These final git/delete steps can't run in the build sandbox — deletes are
blocked there — so run them locally.)

## What happened
- The web app's **clean source** was copied to `apps/platform/` (excluding `node_modules`, `.next`,
  `.git`, `dev.db*`). The Terraform/serverless AIOps code moved to `infra/aiops/`; shared contracts
  to `packages/`.
- The original `expleo-platform/` was left **untouched as a backup**.

## What was NOT carried over (all disposable except git history)
| Item | Notes |
|------|-------|
| `.git/` | **41 commits, branch `feature/agentic-aiops-genai-ops` — the only copy of history.** Preserve before deleting. |
| `dev.db`, `dev.db.bak`, `prisma/dev.db` | Local dev databases — regenerated from migrations/seed |
| `tsconfig.tsbuildinfo` | Build cache |
| real `.env` / `.env.local` | Dev secrets — move to AWS Secrets Manager, then discard |

All source, configs, tests, Terraform and docs are present in the monorepo.

## Finish the cutover (run locally)

### Option A — keep the git history (recommended)
```bash
cd ~/ClaudeAi/cloud.ai.expleo
mv expleo-platform/.git aiops-platform/.git        # bring the 41-commit history across
cd aiops-platform
git add -A
git commit -m "Restructure into monorepo (apps/ + infra/ + packages/); v1.2.0"
git tag -a v1.2.0 -m "Expleo AIOps v1.2.0"
git push origin HEAD --tags                         # set 'origin' first if needed
```

### Option B — fresh repo (history not needed)
```bash
cd ~/ClaudeAi/cloud.ai.expleo/aiops-platform
git init && git add -A && git commit -m "Initial monorepo v1.2.0"
git remote add origin <your-remote-url>
git push -u origin main
```

### Then remove the old folder + stray files
```bash
# Verify the monorepo is committed/pushed first!
rm -rf ~/ClaudeAi/cloud.ai.expleo/expleo-platform
# Optional workspace cleanup (sandbox leftovers):
rm -rf ~/ClaudeAi/cloud.ai.expleo/_mvtest \
       ~/ClaudeAi/cloud.ai.expleo/aiops-platform/pytest-cache-files-* \
       ~/ClaudeAi/cloud.ai.expleo/'~$'*.pptx ~/ClaudeAi/cloud.ai.expleo/'~$'*.xlsx
```

## After cutover
- Move secrets to Secrets Manager and rotate any dev values (see `PRODUCTION_READINESS.md`).
- Confirm CI runs: `infra-ci` (on `infra/aiops/**`) and `platform-ci` (on `apps/platform/**`).
- Deploy with `docs/DEPLOYMENT_RUNBOOK.md`.
