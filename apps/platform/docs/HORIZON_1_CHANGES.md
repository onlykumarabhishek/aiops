# Horizon 1 — Trust & Correctness

Branch: `horizon-1-trust-and-correctness`

This batch closes the prerequisite security and correctness gaps identified in
the capability review. Each item is implemented so the app keeps running with no
new infrastructure; the infra-dependent items activate when their env vars are
set, and fall back to the previous behaviour otherwise.

## What changed

### 1. API-level RBAC enforcement
- **New** `lib/authz-policy.ts` — pure, unit-tested policy mapping `(method, path) → required role`.
- **`middleware.ts`** now enforces that policy on every `/api/*` route after the
  auth check. Previously only authentication was checked centrally and just one
  route (user management) checked role.
- Effect: sensitive routes (Terraform apply, infra remediation, instance
  start/stop/terminate, token issuance, scheduler, agent run, cloud-account
  writes) now require `developer`; user/token/approval-decision routes require
  `admin`. Reads and read-style computations remain `viewer`.
- Tests: `__tests__/authz-policy.test.ts`.

### 2. SSRF egress controls
- **New** `lib/ssrf.ts` — `assertSafeUrl()` blocks non-http(s) schemes, embedded
  credentials, internal hostnames, and any host resolving to loopback / private /
  link-local / CGNAT ranges (IPv4, IPv6, IPv4-mapped), incl. the `169.254.169.254`
  metadata endpoint.
- Wired into `lib/safeFetch.ts` and the alert webhook sends (`app/api/alerts/send`).
- Optional: `SSRF_ALLOWED_HOSTS` allowlist, `SSRF_ALLOW_PRIVATE=true` (dev only).
- Tests: `__tests__/ssrf.test.ts`.

### 3. Distributed-ready rate limiting
- **`lib/ratelimit.ts`** gains `rateLimitAsync()` backed by Upstash Redis REST
  when `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` are set; otherwise it
  falls back to the existing in-memory limiter. Correct across replicas.
- All 8 existing callers migrated to `rateLimitAsync`. Added per-user limits to
  two expensive provider-hitting routes (`cost/optimize`, `security/audit`).

### 4. KMS-ready secret encryption + rotation
- **`lib/crypto.ts`** upgraded from AES-256-CBC to **AES-256-GCM** (authenticated;
  tampering is detected on decrypt). Versioned, key-id-tagged format
  `v2:<keyId>:<iv>:<tag>:<ct>`.
- **Key rotation**: configure `CREDS_ENCRYPTION_KEYS` (id → key map) +
  `CREDS_ENCRYPTION_KEY_ID`; `needsRotation()` and `reencrypt()` migrate old data.
- **Backward compatible**: legacy `iv:ct` CBC ciphertext still decrypts.
- KMS path documented (envelope encryption) — call sites and format unchanged.
- Tests: `__tests__/crypto-rotation.test.ts` (existing `crypto.test.ts` still passes).

### 5. Tamper-evident audit log
- **`prisma/schema.prisma`**: `AuditLog` gains `entryHash` + `prevHash`.
- **`lib/audit.ts`**: each entry is HMAC-sealed and chained to the previous entry
  per user; the async `embedding` enrichment is excluded from the seal.
- **`verifyAuditChain(userId)`** recomputes the chain and reports the first break.
- Optional dedicated key via `AUDIT_HMAC_KEY` (defaults to `CREDS_ENCRYPTION_KEY`).
- Tests: `__tests__/audit-hash.test.ts`.

### 6. Production Postgres configuration
- **`lib/db.ts`** clarified (engine already selected by `DATABASE_URL` scheme).
- **`docs/PRODUCTION_DATABASE.md`** — provider switch, pooled connection string,
  migration steps.
- **`.env.example`** documents all new env vars.

## Verification done in this branch
- `npx tsc --noEmit` — **clean, 0 errors** across the project.
- Standalone logic harness — **29/29 assertions passed** (RBAC policy, SSRF
  classification + URL rejection, GCM round-trip/tamper/rotation/legacy decrypt,
  rate limiter).

## Required follow-up on a networked machine
The sandbox could not download Prisma engines. Before running the app with the
new audit fields, run:

```bash
npx prisma generate
npx prisma db push      # adds entryHash / prevHash columns
```

(Your Dockerfile already runs `prisma db push` at startup, so a container build
picks this up automatically.) Also run the full suite there: `npm test`.

## Notes
- No source files were deleted; Prisma is accessed untyped via the existing
  `require`+Proxy pattern, so the new columns typecheck without regeneration.
- Activating Redis (#3), cloud KMS (#4) and Postgres (#6) is a config/infra step,
  not a code change.
