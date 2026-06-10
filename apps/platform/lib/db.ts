// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PrismaClient } = require("@prisma/client");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PrismaBetterSqlite3 } = require("@prisma/adapter-better-sqlite3");

type PrismaClientType = InstanceType<typeof PrismaClient>;

const globalForPrisma = globalThis as unknown as { prisma: PrismaClientType };

function createPrisma(): PrismaClientType {
  const dbUrl = process.env.DATABASE_URL ?? "file:./dev.db";
  const logLevel = process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"];

  // Defer adapter selection to avoid build-time static analysis issues
  const clientOptions: any = { log: logLevel };

  if (dbUrl.startsWith("postgresql://") || dbUrl.startsWith("postgres://")) {
    // PostgreSQL (production). Connection pooling and timeouts are configured via
    // the DATABASE_URL query params (connection_limit, pool_timeout, connect_timeout)
    // or an external pooler such as PgBouncer. See docs/PRODUCTION_DATABASE.md.
    // NOTE: prisma/schema.prisma datasource provider must be set to "postgresql"
    // at build/migrate time for a Postgres deployment.
    return new PrismaClient(clientOptions);
  }

  // SQLite: use better-sqlite3 adapter
  const filePath = dbUrl.replace(/^file:/, "");
  const adapter = new PrismaBetterSqlite3({ url: filePath });
  clientOptions.adapter = adapter;
  return new PrismaClient(clientOptions);
}

// Lazy initialization to avoid build-time execution
let _prisma: PrismaClientType | null = null;

export function getPrisma(): PrismaClientType {
  if (!_prisma) {
    _prisma = globalForPrisma.prisma ?? createPrisma();
    if (process.env.NODE_ENV !== "production") {
      globalForPrisma.prisma = _prisma;
    }
  }
  return _prisma;
}

// For backward compatibility — lazily delegates every property access to the real client.
// NOTE: do NOT assign this Proxy back into globalForPrisma.prisma; that would cause
// getPrisma() to cache the Proxy as _prisma and create infinite recursion on every
// property access (Proxy.get → getPrisma() → returns Proxy → Proxy.get → …).
export const prisma = new Proxy({} as PrismaClientType, {
  get(_target, prop) {
    return getPrisma()[prop as keyof PrismaClientType];
  },
});
