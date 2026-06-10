import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { z } from "zod";
import { decrypt } from "@/lib/crypto";
import { withTimeout } from "@/lib/timeout";
import { tenantWhere, tenantData } from "@/lib/tenancy";

export const dynamic = "force-dynamic";

const DetectSchema = z.object({
  accountId: z.string().min(1),
});

const ResolveSchema = z.object({
  id: z.string().min(1),
});

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const records = await prisma.driftRecord.findMany({
    where: tenantWhere(session),
    orderBy: { detectedAt: "desc" },
    take: 200,
  });

  return NextResponse.json({
    ok: true,
    records: records.map((r: {
      id: string; accountId: string; resourceId: string; resourceType: string;
      resourceName: string; expected: string; actual: string; driftFields: string;
      status: string; detectedAt: Date; resolvedAt: Date | null;
    }) => ({
      ...r,
      expected: JSON.parse(r.expected),
      actual: JSON.parse(r.actual),
      driftFields: JSON.parse(r.driftFields),
    })),
  });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = DetectSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  const account = await prisma.cloudAccount.findFirst({ where: tenantWhere(session, { id: parsed.data.accountId }) });
  if (!account) return NextResponse.json({ ok: false, error: "Account not found" }, { status: 404 });

  const creds = JSON.parse(decrypt(account.credsEncrypted));
  const liveData = JSON.parse(account.liveDataJson || "{}");
  const expected = JSON.parse(account.resourcesJson || "{}");

  const drifts: {
    resourceId: string; resourceType: string; resourceName: string;
    expected: Record<string, unknown>; actual: Record<string, unknown>; driftFields: string[];
  }[] = [];

  // Compare EC2 instances: expected vs live state
  if (account.provider === "aws" && Array.isArray(liveData.ec2)) {
    for (const instance of liveData.ec2 as Record<string, unknown>[]) {
      const id = String(instance.id ?? "");
      const name = String(instance.name ?? id);
      const actualState = String(instance.state ?? "unknown");

      // Drift: instance should be running but isn't
      if (actualState !== "running" && actualState !== "pending") {
        drifts.push({
          resourceId: id,
          resourceType: "ec2:instance",
          resourceName: name,
          expected: { state: "running" },
          actual: { state: actualState },
          driftFields: ["state"],
        });
      }
    }
  }

  // Compare S3 buckets: check for public access (security drift)
  if (account.provider === "aws" && Array.isArray(liveData.s3)) {
    for (const bucket of liveData.s3 as Record<string, unknown>[]) {
      if (bucket.publicAccess === true) {
        drifts.push({
          resourceId: String(bucket.name ?? ""),
          resourceType: "s3:bucket",
          resourceName: String(bucket.name ?? ""),
          expected: { publicAccess: false },
          actual: { publicAccess: true },
          driftFields: ["publicAccess"],
        });
      }
    }
  }

  // Verify credentials still valid (detect credential drift)
  if (account.provider === "aws") {
    try {
      const { STSClient, GetCallerIdentityCommand } = await import("@aws-sdk/client-sts");
      const sts = new STSClient({ region: creds.region || "us-east-1", credentials: { accessKeyId: creds.accessKeyId, secretAccessKey: creds.secretAccessKey } });
      await withTimeout(sts.send(new GetCallerIdentityCommand({})), 10_000, "STS");
    } catch {
      drifts.push({
        resourceId: account.accountId,
        resourceType: "aws:credentials",
        resourceName: account.name,
        expected: { credentialStatus: "valid" },
        actual: { credentialStatus: "invalid_or_expired" },
        driftFields: ["credentialStatus"],
      });
    }
  }

  // Persist detected drifts (upsert by resourceId)
  let created = 0;
  for (const drift of drifts) {
    const existing = await prisma.driftRecord.findFirst({
      where: tenantWhere(session, { accountId: account.id, resourceId: drift.resourceId, status: "drifted" }),
    });
    if (!existing) {
      await prisma.driftRecord.create({
        data: tenantData(session, {
          accountId: account.id,
          resourceId: drift.resourceId,
          resourceType: drift.resourceType,
          resourceName: drift.resourceName,
          expected: JSON.stringify(drift.expected),
          actual: JSON.stringify(drift.actual),
          driftFields: JSON.stringify(drift.driftFields),
        }),
      });
      created++;
    }
  }

  // Mark previously detected drifts as resolved if no longer present
  const activeIds = drifts.map(d => d.resourceId);
  await prisma.driftRecord.updateMany({
    where: tenantWhere(session, { accountId: account.id, status: "drifted", resourceId: { notIn: activeIds } }),
    data: { status: "resolved", resolvedAt: new Date() },
  });

  return NextResponse.json({ ok: true, detected: drifts.length, newDrifts: created });
}

export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = ResolveSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.flatten() }, { status: 400 });

  await prisma.driftRecord.updateMany({
    where: tenantWhere(session, { id: parsed.data.id }),
    data: { status: "resolved", resolvedAt: new Date() },
  });
  return NextResponse.json({ ok: true });
}
