# ── Stage 1: deps ─────────────────────────────────────────────────────────────
FROM node:24.14.0-alpine AS deps
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app

COPY package.json package-lock.json ./
COPY prisma ./prisma/
RUN npm ci --frozen-lockfile
# Production image targets PostgreSQL; swap the Prisma datasource provider at build time.
# Local dev keeps SQLite. Build a SQLite image with --build-arg DB_PROVIDER=sqlite.
ARG DB_PROVIDER=postgresql
RUN sed -i "s/provider = \"sqlite\"/provider = \"${DB_PROVIDER}\"/" prisma/schema.prisma
RUN npx prisma generate

# ── Stage 2: builder ──────────────────────────────────────────────────────────
FROM node:24.14.0-alpine AS builder
RUN apk add --no-cache openssl
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production
ENV DOCKER_BUILD=1

# Match the deps stage provider (PostgreSQL for production images).
ARG DB_PROVIDER=postgresql
RUN sed -i "s/provider = \"sqlite\"/provider = \"${DB_PROVIDER}\"/" prisma/schema.prisma

# Generate Prisma client
RUN npx prisma generate

# Build the application. Provider is set by DB_PROVIDER (default postgresql);
# the runner's `prisma db push` then syncs that schema to $DATABASE_URL.
RUN npm run build

# ── Stage 3: runner ───────────────────────────────────────────────────────────
FROM node:24.14.0-alpine AS runner
RUN apk add --no-cache libc6-compat openssl python3

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Non-root user
RUN addgroup --system --gid 1001 nodejs
RUN adduser  --system --uid 1001 nextjs

# Copy only what's needed
COPY --from=builder /app/.next/standalone   ./
COPY --from=builder /app/.next/static       ./.next/static
COPY --from=builder /app/prisma             ./prisma
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder /app/node_modules/prisma ./node_modules/prisma
COPY --from=builder /app/node_modules/better-sqlite3 ./node_modules/better-sqlite3
COPY --from=builder /app/scripts ./scripts

RUN mkdir -p /app/data

RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

RUN chown -R nextjs:nodejs /app
USER nextjs

EXPOSE 3001
ENV PORT=3001
ENV HOSTNAME="0.0.0.0"

# Container health probe — hits the /api/health endpoint (Node 18+ global fetch).
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Run migrations then start. Next's standalone server handles SIGTERM for graceful
# shutdown; ensure the orchestrator (ECS/K8s) sends SIGTERM with a drain period.
CMD ["sh", "-c", "node node_modules/prisma/build/index.js db push --url \"$DATABASE_URL\" && node server.js"]
