# Production database (PostgreSQL)

SQLite (the dev default) is single-writer and does not support concurrent
multi-user load or horizontal scaling. Production must run on PostgreSQL.

The runtime already selects the database engine from `DATABASE_URL`
(`lib/db.ts`): a `file:` URL uses the SQLite adapter, a `postgresql://` /
`postgres://` URL uses PostgreSQL. One build-time change is still required.

## 1. Set the Prisma provider

`prisma/schema.prisma` ships with the SQLite provider for local dev:

```prisma
datasource db {
  provider = "sqlite"
}
```

For a Postgres deployment, set it to:

```prisma
datasource db {
  provider = "postgresql"
}
```

(Keep this change on your production build/branch; do not commit it to the dev
default unless the whole team moves to Postgres locally.)

## 2. Use a pooled connection string

Set connection limits and timeouts so the app degrades gracefully under load
instead of exhausting connections:

```
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/expleo?connection_limit=10&pool_timeout=20&connect_timeout=10&sslmode=require"
```

| Param              | Purpose                                              |
|--------------------|------------------------------------------------------|
| `connection_limit` | Max connections this instance opens (size per replica). |
| `pool_timeout`     | Seconds to wait for a free connection before erroring. |
| `connect_timeout`  | Seconds to wait when establishing a new connection.    |
| `sslmode=require`  | Enforce TLS to the database.                           |

For many replicas or serverless, front the database with **PgBouncer**
(transaction pooling) and point `DATABASE_URL` at the pooler.

## 3. Apply the schema

```bash
npx prisma generate
npx prisma migrate deploy   # or: npx prisma db push
```

## 4. Operational notes

- Run migrations as a deploy step, not at container start, for multi-replica
  rollouts (avoid concurrent `db push`).
- Back up with `pg_dump` / managed-service snapshots; the SQLite `dev.db` file
  is not a production artifact.
- The audit hash chain (`entryHash`/`prevHash`) is per-user and written in the
  request path; under very high write concurrency for a single user, consider a
  serializable transaction around the read-prev-then-insert step.
