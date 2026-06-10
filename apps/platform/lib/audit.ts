import { prisma } from "@/lib/db";
import { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { embed } from "@/lib/ai";
import { createHmac, timingSafeEqual } from "crypto";

export interface AuditEntry {
  action:       string;
  resourceType: string;
  resourceId:   string;
  region?:      string;
  accountId?:   string;
  metadata?:    Record<string, unknown>;
  outcome?:     "success" | "failure" | "denied";
}

// ── Tamper-evidence (HMAC hash chain) ───────────────────────────────────────
// Each audit row carries an HMAC over its immutable fields plus the previous
// row's hash, forming a per-user chain. Altering or deleting a historical row
// breaks the chain, which `verifyAuditChain` detects. The async `embedding`
// enrichment is deliberately excluded from the hashed payload so it can be
// added after the row is written without invalidating the seal.

function hmacKey(): string {
  return process.env.AUDIT_HMAC_KEY
      ?? process.env.CREDS_ENCRYPTION_KEY
      ?? "expleo-dev-audit-hmac-key";
}

interface SealableFields {
  userId: string;
  accountId: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  region: string;
  ipAddress: string;
  outcome: string;
  createdAt: Date;
  metadata: string; // JSON string (the embedding key is stripped before hashing)
}

function stripVolatile(metadataJson: string): string {
  try {
    const obj = JSON.parse(metadataJson) as Record<string, unknown>;
    if ("embedding" in obj) delete obj.embedding;
    return JSON.stringify(obj);
  } catch {
    return metadataJson;
  }
}

export function computeEntryHash(f: SealableFields, prevHash: string): string {
  const canonical = JSON.stringify({
    userId: f.userId,
    accountId: f.accountId,
    action: f.action,
    resourceType: f.resourceType,
    resourceId: f.resourceId,
    region: f.region,
    ipAddress: f.ipAddress,
    outcome: f.outcome,
    createdAt: new Date(f.createdAt).toISOString(),
    metadata: stripVolatile(f.metadata),
    prevHash,
  });
  return createHmac("sha256", hmacKey()).update(canonical).digest("hex");
}

export async function writeAuditLog(req: NextRequest, entry: AuditEntry): Promise<void> {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    const userId = (token?.id as string | undefined) ?? "anonymous";
    const ip = req.headers.get("x-forwarded-for") ?? req.headers.get("x-real-ip") ?? "unknown";

    const baseMetadata = entry.metadata ?? {};
    const metadataJson = JSON.stringify(baseMetadata);
    const createdAt = new Date();

    // Link to the previous entry in this user's chain.
    const prev = await prisma.auditLog.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: { entryHash: true },
    });
    const prevHash = prev?.entryHash ?? "";

    const sealable: SealableFields = {
      userId,
      accountId: entry.accountId ?? null,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      region: entry.region ?? "",
      ipAddress: ip,
      outcome: entry.outcome ?? "success",
      createdAt,
      metadata: metadataJson,
    };
    const entryHash = computeEntryHash(sealable, prevHash);

    const log = await prisma.auditLog.create({
      data: {
        userId,
        accountId:    sealable.accountId,
        action:       sealable.action,
        resourceType: sealable.resourceType,
        resourceId:   sealable.resourceId,
        region:       sealable.region,
        metadata:     metadataJson,
        ipAddress:    ip,
        outcome:      sealable.outcome,
        createdAt,
        entryHash,
        prevHash,
      },
    });

    // Phase 4 — fire-and-forget embedding generation for semantic search.
    // Stored under metadata.embedding; excluded from the seal so it does not
    // invalidate entryHash.
    const textToEmbed = `${entry.action} ${entry.resourceType} ${entry.resourceId} ${entry.outcome ?? "success"}`;
    embed(textToEmbed).then((vector) => {
      if (!vector) return;
      return prisma.auditLog.update({
        where: { id: log.id },
        data: { metadata: JSON.stringify({ ...baseMetadata, embedding: vector }) },
      });
    }).catch(() => {});
  } catch {
    // Audit log failures must never crash the main request
  }
}

export interface ChainVerification {
  ok: boolean;
  checked: number;
  brokenAtId?: string;
  reason?: string;
}

/**
 * Recomputes the HMAC chain for a user's audit log and reports the first break.
 * Rows predating the tamper-evidence feature (empty entryHash) are skipped.
 */
export async function verifyAuditChain(userId: string): Promise<ChainVerification> {
  const rows = await prisma.auditLog.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
  });

  let prevHash = "";
  let checked = 0;
  let seenSealed = false;

  for (const r of rows) {
    if (!r.entryHash) {
      // unsealed legacy row — cannot verify, but advance prevHash if present
      prevHash = r.prevHash ?? prevHash;
      continue;
    }
    seenSealed = true;
    const expected = computeEntryHash(
      {
        userId: r.userId,
        accountId: r.accountId,
        action: r.action,
        resourceType: r.resourceType,
        resourceId: r.resourceId,
        region: r.region,
        ipAddress: r.ipAddress,
        outcome: r.outcome,
        createdAt: r.createdAt,
        metadata: r.metadata,
      },
      r.prevHash ?? ""
    );

    const a = Buffer.from(expected);
    const b = Buffer.from(r.entryHash);
    const matches = a.length === b.length && timingSafeEqual(a, b);
    if (!matches) {
      return { ok: false, checked, brokenAtId: r.id, reason: "entryHash mismatch (row altered)" };
    }
    if ((r.prevHash ?? "") !== prevHash && seenSealed && checked > 0) {
      return { ok: false, checked, brokenAtId: r.id, reason: "prevHash mismatch (row inserted/removed)" };
    }
    prevHash = r.entryHash;
    checked += 1;
  }

  return { ok: true, checked };
}
