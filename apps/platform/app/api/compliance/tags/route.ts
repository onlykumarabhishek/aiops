import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import { cleanRegion } from "@/lib/validate";
import { EC2Client, DescribeInstancesCommand, DescribeVolumesCommand } from "@aws-sdk/client-ec2";
import { S3Client, ListBucketsCommand, GetBucketTaggingCommand } from "@aws-sdk/client-s3";
import { RDSClient, DescribeDBInstancesCommand, ListTagsForResourceCommand } from "@aws-sdk/client-rds";
import { z } from "zod";

export const dynamic = "force-dynamic";

const TagCheckSchema = z.object({
  accountId:      z.string().min(1),
  requiredTags:   z.array(z.string()).default(["Environment", "Owner", "Project", "CostCenter"]),
});

interface TagViolation {
  resourceId:   string;
  resourceType: string;
  region:       string;
  missingTags:  string[];
  existingTags: Record<string, string>;
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = (session.user as { id: string }).id;

  const body = await req.json();
  const parse = TagCheckSchema.safeParse(body);
  if (!parse.success) return NextResponse.json({ ok: false, error: parse.error.flatten() }, { status: 400 });
  const { accountId, requiredTags } = parse.data;

  const account = await prisma.cloudAccount.findFirst({ where: { id: accountId, userId } });
  if (!account) return NextResponse.json({ ok: false, error: "Account not found" }, { status: 404 });

  const violations: TagViolation[] = [];
  let totalChecked = 0;

  if (account.provider === "aws") {
    let creds: { accessKeyId: string; secretAccessKey: string };
    try {
      const raw = decrypt(account.credsEncrypted);
      creds = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch {
      return NextResponse.json({ ok: false, error: "Failed to decrypt credentials" }, { status: 500 });
    }
    const region = cleanRegion(account.region);
    const ec2 = new EC2Client({ region, credentials: creds });
    const s3  = new S3Client({ region: "us-east-1", credentials: creds });
    const rds = new RDSClient({ region, credentials: creds });

    // EC2 instances
    try {
      const res = await ec2.send(new DescribeInstancesCommand({ MaxResults: 100 }));
      for (const r of res.Reservations ?? []) {
        for (const i of r.Instances ?? []) {
          if (i.State?.Name === "terminated") continue;
          totalChecked++;
          const tags: Record<string, string> = {};
          for (const t of i.Tags ?? []) tags[t.Key!] = t.Value ?? "";
          const missing = requiredTags.filter(t => !tags[t]);
          if (missing.length > 0) {
            violations.push({ resourceId: i.InstanceId!, resourceType: "EC2 Instance", region, missingTags: missing, existingTags: tags });
          }
        }
      }
    } catch {}

    // EBS volumes
    try {
      const res = await ec2.send(new DescribeVolumesCommand({}));
      for (const v of res.Volumes ?? []) {
        totalChecked++;
        const tags: Record<string, string> = {};
        for (const t of v.Tags ?? []) tags[t.Key!] = t.Value ?? "";
        const missing = requiredTags.filter(t => !tags[t]);
        if (missing.length > 0) {
          violations.push({ resourceId: v.VolumeId!, resourceType: "EBS Volume", region, missingTags: missing, existingTags: tags });
        }
      }
    } catch {}

    // S3 buckets
    try {
      const buckets = await s3.send(new ListBucketsCommand({}));
      for (const b of buckets.Buckets ?? []) {
        totalChecked++;
        try {
          const tagRes = await s3.send(new GetBucketTaggingCommand({ Bucket: b.Name! }));
          const tags: Record<string, string> = {};
          for (const t of tagRes.TagSet ?? []) if (t.Key) tags[t.Key] = t.Value ?? "";
          const missing = requiredTags.filter(t => !tags[t]);
          if (missing.length > 0) {
            violations.push({ resourceId: `s3://${b.Name}`, resourceType: "S3 Bucket", region: "global", missingTags: missing, existingTags: tags });
          }
        } catch {
          violations.push({ resourceId: `s3://${b.Name}`, resourceType: "S3 Bucket", region: "global", missingTags: requiredTags, existingTags: {} });
        }
      }
    } catch {}

    // RDS instances
    try {
      const res = await rds.send(new DescribeDBInstancesCommand({}));
      for (const db of res.DBInstances ?? []) {
        totalChecked++;
        try {
          const tagRes = await rds.send(new ListTagsForResourceCommand({ ResourceName: db.DBInstanceArn! }));
          const tags: Record<string, string> = {};
          for (const t of tagRes.TagList ?? []) tags[t.Key!] = t.Value ?? "";
          const missing = requiredTags.filter(t => !tags[t]);
          if (missing.length > 0) {
            violations.push({ resourceId: db.DBInstanceIdentifier!, resourceType: "RDS Instance", region, missingTags: missing, existingTags: tags });
          }
        } catch {}
      }
    } catch {}
  }

  if (account.provider === "azure") {
    let creds: { clientId: string; clientSecret: string; tenantId: string; subscriptionId: string };
    try {
      const raw = decrypt(account.credsEncrypted);
      creds = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch {
      return NextResponse.json({ ok: false, error: "Failed to decrypt credentials" }, { status: 500 });
    }
    const { ClientSecretCredential } = await import("@azure/identity");
    const { ResourceManagementClient } = await import("@azure/arm-resources");
    const credential = new ClientSecretCredential(creds.tenantId, creds.clientId, creds.clientSecret);
    const resources  = new ResourceManagementClient(credential, creds.subscriptionId);

    try {
      for await (const resource of resources.resources.list()) {
        totalChecked++;
        const tags = resource.tags ?? {};
        const missing = requiredTags.filter(t => !tags[t]);
        if (missing.length > 0) {
          violations.push({
            resourceId:   resource.id ?? resource.name ?? "",
            resourceType: resource.type ?? "Azure Resource",
            region:       resource.location ?? "",
            missingTags:  missing,
            existingTags: tags as Record<string, string>,
          });
        }
      }
    } catch {}
  }

  const complianceRate = totalChecked === 0 ? 100 :
    Math.round(((totalChecked - violations.length) / totalChecked) * 100);

  return NextResponse.json({
    ok: true,
    violations,
    summary: {
      totalViolations: violations.length,
      requiredTags,
      complianceRate,
      byType: violations.reduce<Record<string, number>>((acc, v) => {
        acc[v.resourceType] = (acc[v.resourceType] ?? 0) + 1;
        return acc;
      }, {}),
    },
  });
}
