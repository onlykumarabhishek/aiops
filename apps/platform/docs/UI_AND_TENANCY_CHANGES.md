# UI Layer + Tenancy Rollout

Branch: `horizon-3-ui-tenancy` (builds on `horizon-3-platform`)

Surfaces the new H2/H3 backends in the product UI and extends org-scoping across
the remaining shared operational routes.

## A. Org-scoping rollout (tenancy)
Converted these routes to the `tenantWhere` / `tenantData` contract (org-shared
where appropriate, while a user always still sees their own rows):
- `accounts`, `audit`, `dashboard/stats`, `incidents`, `drift`, `budget-alerts`
  (Part 2) — plus now **`healing-rules`, `webhooks`, `approvals`, `scheduler`,
  `assessments`**.
- **`approvals`**: org admins now see only **their org's** approvals (previously
  an admin saw *all* tenants — a cross-tenant leak); the agent now stamps `orgId`
  on queued approvals so they're visible to org admins.

Intentionally left per-user (personal, not org-shared): **chat history** and
**API tokens**. A handful of compute-derived writes (security findings, cost
recommendations, anomaly snapshots, agent runs, TCO) remain owner-scoped and
inherit org scoping from their already-org-scoped source resources; converting
those is a small, mechanical follow-up.

## B. New API
- **`GET /api/org`** — the caller's organization, members (same org only), role
  distribution, and a rollup of org-scoped resources. Powers the Org page.

## C. UI pages (wired into the sidebar + page router + Topbar titles)
| Page | Nav location | Backend |
|------|--------------|---------|
| **Organization & Team** (`OrgPage`) | Admin | `/api/org` |
| **Service Catalog** (`CatalogPage`) | Develop | `/api/catalog/*` — entities + scorecards, golden-path scaffolding that creates an IaC Stack |
| **IaC Stacks** (`StacksPage`) | Infrastructure | `/api/iac/stacks/*` — plan (policy-gated) → approve/apply, run history |
| **SLOs** (`SLOPage`) | Operations | `/api/observability/slo` — define + evaluate, error budget & burn alert |
| **FinOps Showback** (`ShowbackPage`) | Intelligence | `/api/finops/showback` — allocation + chargeback |
| **CI/CD Pipelines** (`CICDLivePage`) | Develop | `/api/cicd/*` — real GitHub/GitLab/Jenkins runs; **replaces the hardcoded placeholder** |

All pages follow the existing component conventions (`card`, `stat-card`,
`badge-*` classes, dark theme, lucide icons) and fetch from their APIs.

## Validation
- `npx tsc --noEmit` — **clean, 0 errors** (UI components + routes).
- Backend tenancy changes are type-checked; the pure `tenantWhere`/`tenantData`
  contract is unit-tested (`__tests__/tenancy.test.ts`).
- UI is render-tested at the type level; full interactive testing requires
  `npm run dev` on a networked machine (the sandbox can't run the Next dev server
  or fetch Prisma engines).

## Required follow-up on a networked machine
```bash
npx prisma generate && npx prisma db push   # org-info + new tables
npx tsx scripts/backfill-org.ts             # backfill orgId
npm run dev                                  # exercise the new screens
```
