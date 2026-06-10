# Horizon 2 — Depth & Differentiation (Part 1: Orchestration & Governance)

Branch: `horizon-2-orchestration` (builds on `horizon-1-trust-and-correctness`)

This batch closes the largest competitive gap from the review — IaC orchestration
depth — and adds the governance layer (policy-as-code, state drift, agent
guardrails) that distinguishes a console from a dashboard. New persistence is
**org-aware from the start** (`orgId` on every new model) to seed the
multi-tenancy direction without the risky retrofit of existing tables.

## What changed

### 1. IaC orchestration: stacks, runs, remote state
- **New models** (`prisma/schema.prisma`): `Stack`, `StackRun`, `StateVersion`
  (org-aware; scalar `userId`/`orgId` so the `User` model is untouched).
- **`lib/iac-orchestrator.ts`** — a Terraform-Cloud-style run state machine
  (`queued → planning → awaiting_approval → applying → applied/failed/discarded`)
  and **remote-state locking** (acquire/release with holder checks), all pure
  and unit-tested.
- **Routes**:
  - `app/api/iac/stacks` — list / create stacks (+ initial state version).
  - `app/api/iac/stacks/[id]/runs` — `plan` (policy-gated), `approve` (apply with
    state lock + version bump), `reject`.
  - `app/api/iac/stacks/[id]/state` — get state, `lock` / `unlock`, and `drift`.

### 2. Policy-as-code engine + plan gating
- **`lib/policy.ts`** — built-in guardrails: required tags, forbidden resource
  types, region allowlist, public-ingress (0.0.0.0/0) block, cost ceiling.
  Returns `pass` / `warn` / `deny`. Includes a `PolicyEngine` interface so an
  external **OPA/Rego (Conftest)** engine can be plugged in.
- A run’s `plan` extracts resources from the stack HCL, evaluates policy, and the
  state machine routes a **deny** to `failed` and a **pass** to
  `awaiting_approval` (or `applying` when auto-apply is requested).
- Unit-tested end-to-end (HCL → extraction → policy decision).

### 3. State-based drift detection
- **`lib/drift-detect.ts`** — diffs a stack’s recorded state against a live
  snapshot and reports `added` / `removed` / `modified` (with changed fields),
  replacing the previous EC2-power-state heuristic. Pure and unit-tested.
- The `state` route’s `drift` action persists results as `DriftRecord`s so they
  surface in the existing Drift UI.

### 4. Agent guardrails + eval harness
- **`lib/agent-guardrails.ts`** — classifies every agent tool call
  (read / mutate / destructive) and decides `allow` / `require_approval` / `deny`
  with deny-lists and blast-radius limits. It **never loosens** the original
  guarded set (create/delete incident, apply_iac, trigger_remediation).
- **`lib/agent-eval.ts`** — a scenario harness (golden cases) to regression-test
  guardrail decisions as the tool surface grows.
- Wired into **`lib/agent-orchestrator.ts`**: the hardcoded `GUARDED_TOOLS` branch
  is replaced by `evaluateToolCall`, so destructive/high-blast-radius actions are
  gated, denials are blocked, and approvals still flow through `InfraApproval`.

## Validation done in this branch
- `npx tsc --noEmit` — **clean, 0 errors**.
- Standalone logic harness — **19/19 assertions passed** (run state machine,
  locking, policy incl. HCL extraction, drift add/remove/modify, guardrails +
  eval).
- New unit tests: `policy`, `drift-detect`, `iac-orchestrator`, `agent-guardrails`.

## Required follow-up on a networked machine
The sandbox cannot download Prisma engines. Before running with the new models:

```bash
npx prisma generate
npx prisma db push      # creates Stack / StackRun / StateVersion tables
npm test                # full suite incl. H1 + H2
```

## Deliberately deferred (Horizon 2, Part 2)
- **Full org/tenant retrofit (#7)** — adding `orgId` + tenant-scoped queries to
  the ~10 existing resource tables and 48 routes. This is high-regression and
  should be its own reviewed batch run against a live test suite; a missed query
  filter is a cross-tenant leak. New H2 models are already org-aware to ease it.
- **GCP parity (#12)** — adding metrics / logs / serverless / billing routes is
  mechanical SDK plumbing; bundled into Part 2.
- **Real Terraform execution in run apply** — the apply step currently bumps the
  state version (simulated); wiring it to the existing `/api/iac/apply` Terraform
  runner with remote state persistence is the next step.
