# Horizon 2 — Part 2: Tenancy, Terraform execution, GCP parity

Branch: `horizon-2-part2` (builds on `horizon-2-orchestration`)

Completes the Horizon 2 items deferred in Part 1.

## 1. Organization / tenant retrofit (#7)
- **`orgId` added to all 21 user-owned models** (`prisma/schema.prisma`) via an
  additive migration (default `""`, no relation changes).
- **`lib/tenancy.ts`** — the scoping contract, designed to be **non-breaking**:
  - `tenantWhere(session, extra?)` → `{ OR: [{ orgId }, { userId }] }` when the
    caller has an org, else `{ userId }`. A user therefore **always still sees
    their own rows** and only *additionally* sees their org's — and never another
    org's. (Unit-tested.)
  - `tenantData(session, data)` stamps `userId` + `orgId` on writes.
  - `belongsToTenant` / `isOrgAdmin` for direct-object-access guards.
- **Routes converted** to org scoping (reads scoped, writes stamped):
  `accounts`, `audit`, `dashboard/stats`, `incidents`, `drift`, `budget-alerts`.
- **`scripts/backfill-org.ts`** — idempotent backfill of `orgId` from each row's
  owner's org (run once after `db push`).
- **Tests**: `__tests__/tenancy.test.ts`.

Remaining routes keep their current per-user behaviour until converted; because
`tenantWhere` is a superset of `{ userId }`, conversion is mechanical and safe to
roll out incrementally. (Full conversion of all ~48 routes should still be run
against a live test suite.)

## 2. Real Terraform execution in apply (#11 follow-on)
- **`lib/terraform-runner.ts`** — extracts Terraform exec into a reusable
  function (`init → validate → apply`), parses `terraform.tfstate` into
  normalized resources (`parseTfState`, pure + unit-tested), and **degrades
  gracefully** when the CLI is absent.
- **Wired into the stack run apply path** (`/api/iac/stacks/[id]/runs`): on
  approve/auto-apply it acquires the state lock, runs Terraform when available
  (persisting the real resulting resources into the new `StateVersion`), releases
  the lock, and transitions the run — otherwise records a plan-only state bump.
- This makes the orchestration state real, which in turn makes the Part-1
  state-based drift detection operate on actual applied resources.
- **Tests**: `__tests__/terraform-state.test.ts`.

## 3. GCP parity (#12)
- **`lib/gcp-rest.ts`** — mints an access token from the service-account key via
  the already-present `google-auth-library` and calls GCP REST APIs (no new deps).
- **New routes** mirroring AWS/Azure: `cloud/gcp/metrics` (Cloud Monitoring time
  series), `cloud/gcp/logs` (Cloud Logging), `cloud/gcp/serverless` (Cloud
  Functions). **Correction to the original review:** GCP already had working
  `billing` and `kubernetes` routes, so only metrics/logs/serverless were missing.

## Validation done in this branch
- `npx tsc --noEmit` — **clean, 0 errors**.
- Standalone logic harness — **12/12 assertions passed** (tenancy scoping rules +
  Terraform state parsing).
- New unit tests: `tenancy`, `terraform-state`.

## Required follow-up on a networked machine
```bash
npx prisma generate
npx prisma db push          # adds orgId columns
npx tsx scripts/backfill-org.ts   # backfill orgId on existing rows
npm test                    # full suite (H1 + H2 + Part 2)
```
GCP metrics/logs/serverless and real Terraform apply require live credentials / a
Terraform CLI to exercise end-to-end; both degrade gracefully without them.
