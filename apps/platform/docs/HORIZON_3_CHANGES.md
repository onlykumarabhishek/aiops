# Horizon 3 — Platform Expansion

Branch: `horizon-3-platform` (builds on `horizon-2-part2`)

Expands the platform into internal-developer-platform, FinOps, and observability
territory, and hardens the delivery pipeline. New persistence is org-aware
(orgId + userId scalars), consistent with H2.

## 1. Service catalog & golden paths (#13)
- **`lib/catalog.ts`** — pure, tested: `validateParams` (type coercion, enum,
  pattern, defaults), `renderTemplate` (`{{param}}` substitution), and
  data-driven `computeScorecard` (service-maturity grading: ownership, docs,
  on-call, tier, SLO). Ships two built-in golden paths (S3 static site, ECR
  microservice).
- **Models**: `CatalogEntry`, `ServiceTemplate`, `ScaffoldRequest`.
- **Routes**: `catalog/entities` (register + scorecard), `catalog/templates`
  (built-ins + org-custom), `catalog/scaffold` (validate → render → optionally
  **materialize an IaC Stack** from the rendered HCL, reusing the H2
  orchestrator). Scaffolding is `developer`-gated.

## 2. Unit-economics FinOps (#15)
- **`lib/finops.ts`** — pure, tested: `allocateByTag` (showback by team/cost-
  centre with an unallocated bucket), `distributeShared` (even/proportional
  chargeback), `forecastSpend` (OLS), `projectMonthEnd`, `budgetBurn`,
  `unitCost`.
- **Routes**: `finops/showback` (allocation + chargeback + unit economics),
  `finops/forecast` (from an explicit series or a budget's snapshot history).

## 3. Unified observability + SLOs (#16)
- **`lib/observability.ts`** — pure, tested: `computeSli`, `errorBudget`
  (consumed/remaining capped at 100%, burn rate), `burnAlert` (multi-window
  severity), and `normalizeSeries` (AWS / Azure / GCP metric payloads → one
  `UnifiedPoint[]` shape).
- **Model**: `ServiceLevelObjective`. **Route**: `observability/slo`
  (list / define / evaluate-against-observed-events).

## 4. Real CI/CD integration (#14)
- **`lib/cicd.ts`** — pure, tested normalizers + status mappers for GitHub
  Actions / GitLab CI / Jenkins → unified `UnifiedRun`, plus `pipelineHealth`.
- **Models**: `Pipeline`, `PipelineRun`. **Routes**: `cicd/pipelines`
  (register; no secrets stored — tokens passed per request), `cicd/pipelines/
  [id]/runs` (fetch live, normalize, persist; SSRF-guarded for self-hosted
  GitLab/Jenkins hosts). Replaces the hardcoded CI/CD placeholder backend.

## 5. Test/CI gates & ops hardening (#17)
- **CI**: added a `security` job to `.github/workflows/ci.yml` — `npm audit
  --audit-level=high` + CodeQL analysis. (Lint/typecheck/test/build/docker/deploy
  jobs already existed.)
- **Dockerfile**: added a `HEALTHCHECK` hitting `/api/health`, plus a graceful-
  shutdown note.
- **Tests**: +4 suites (`catalog`, `finops`, `observability`, `cicd`).

## Validation done in this branch
- `npx tsc --noEmit` — **clean, 0 errors**.
- Standalone logic harness — **20/20 assertions passed** across all four
  libraries.

## Required follow-up on a networked machine
```bash
npx prisma generate
npx prisma db push    # creates catalog / SLO / pipeline tables
npm test              # full suite (H1 + H2 + Part 2 + H3)
```
Live GitHub/GitLab/Jenkins data and GCP/observability ingestion require real
tokens/credentials; all degrade gracefully without them.

## Status vs the original gap report
Horizons 1–3 are now implemented across five stacked branches. Remaining toward a
fully "industry-standard" posture: complete the org-scoping rollout across the
remaining ~40 routes (against a live test suite), wire SLO evaluation to live
metric sources, and build out the catalog/CI-CD/observability UIs to surface
these new backends.
