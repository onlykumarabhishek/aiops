import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import { cleanRegion } from "@/lib/validate";
import { rateLimitAsync, getRateLimitHeaders } from "@/lib/ratelimit";
import { EC2Client, DescribeInstancesCommand, DescribeVolumesCommand, DescribeAddressesCommand } from "@aws-sdk/client-ec2";
import { CloudWatchClient, GetMetricStatisticsCommand } from "@aws-sdk/client-cloudwatch";
import { RDSClient, DescribeDBInstancesCommand } from "@aws-sdk/client-rds";
import { LambdaClient, ListFunctionsCommand, GetFunctionConcurrencyCommand } from "@aws-sdk/client-lambda";
import { z } from "zod";

export const dynamic = "force-dynamic";

const OptimizeSchema = z.object({
  accountId: z.string().min(1),
  persist:   z.boolean().default(true),
});

interface Recommendation {
  category:     string;
  title:        string;
  description:  string;
  resourceId:   string;
  resourceType: string;
  region:       string;
  monthlySaving: number;
  effort:       "low" | "medium" | "high";
  metadata:     Record<string, unknown>;
}

async function getAvgCPU(cw: CloudWatchClient, instanceId: string, region: string): Promise<number> {
  try {
    const end   = new Date();
    const start = new Date(end.getTime() - 14 * 24 * 60 * 60 * 1000);
    const res = await cw.send(new GetMetricStatisticsCommand({
      Namespace:  "AWS/EC2",
      MetricName: "CPUUtilization",
      Dimensions: [{ Name: "InstanceId", Value: instanceId }],
      StartTime:  start,
      EndTime:    end,
      Period:     86400,
      Statistics: ["Average"],
    }));
    const pts = res.Datapoints ?? [];
    if (pts.length === 0) return 0;
    return pts.reduce((s, p) => s + (p.Average ?? 0), 0) / pts.length;
  } catch { return 0; }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = (session.user as { id: string }).id;

  // Expensive multi-service analysis — rate limit per user.
  const rl = await rateLimitAsync(`cost-optimize:${userId}`, 10, 60);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, error: "Rate limit exceeded — try again shortly" }, { status: 429, headers: getRateLimitHeaders(rl, 10) });
  }

  const body  = await req.json();
  const parse = OptimizeSchema.safeParse(body);
  if (!parse.success) return NextResponse.json({ ok: false, error: parse.error.flatten() }, { status: 400 });
  const { accountId, persist } = parse.data;

  const account = await prisma.cloudAccount.findFirst({ where: { id: accountId, userId } });
  if (!account) return NextResponse.json({ ok: false, error: "Account not found" }, { status: 404 });

  const recommendations: Recommendation[] = [];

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
    const cw  = new CloudWatchClient({ region, credentials: creds });
    const rds = new RDSClient({ region, credentials: creds });
    const lambda = new LambdaClient({ region, credentials: creds });

    // 1. Underutilised EC2 instances (avg CPU < 5% over 14d)
    try {
      const res       = await ec2.send(new DescribeInstancesCommand({ MaxResults: 100 }));
      const instances = (res.Reservations ?? []).flatMap(r => r.Instances ?? []).filter(i => i.State?.Name === "running");

      const EC2_PRICE: Record<string, number> = {
        "t3.micro": 8.5, "t3.small": 17, "t3.medium": 34, "t3.large": 68,
        "t3.xlarge": 136, "m5.large": 70, "m5.xlarge": 140, "m5.2xlarge": 280,
        "c5.large": 62, "c5.xlarge": 124, "r5.large": 91, "r5.xlarge": 182,
      };

      for (const i of instances) {
        const avgCPU = await getAvgCPU(cw, i.InstanceId!, region);
        const itype  = i.InstanceType ?? "";
        const price  = EC2_PRICE[itype] ?? 50;

        if (avgCPU < 5 && avgCPU > 0) {
          recommendations.push({
            category:     "idle",
            title:        `Idle EC2 instance ${i.InstanceId} (${avgCPU.toFixed(1)}% avg CPU)`,
            description:  `Instance ${i.InstanceId} (${itype}) has averaged only ${avgCPU.toFixed(1)}% CPU over the last 14 days. Consider stopping or terminating.`,
            resourceId:   i.InstanceId!,
            resourceType: "EC2 Instance",
            region,
            monthlySaving: price,
            effort:       "low",
            metadata:     { instanceType: itype, avgCpu: avgCPU, state: i.State?.Name },
          });
        } else if (avgCPU > 0 && avgCPU < 20) {
          const nextTierMap: Record<string, string> = {
            "t3.large": "t3.medium", "t3.xlarge": "t3.large",
            "m5.xlarge": "m5.large", "m5.2xlarge": "m5.xlarge",
            "c5.xlarge": "c5.large", "r5.xlarge": "r5.large",
          };
          const nextTier = nextTierMap[itype];
          if (nextTier) {
            const saving = price - (EC2_PRICE[nextTier] ?? price * 0.5);
            recommendations.push({
              category:     "rightsizing",
              title:        `Downsize ${i.InstanceId} from ${itype} to ${nextTier}`,
              description:  `Low CPU usage (${avgCPU.toFixed(1)}%) suggests ${itype} is over-provisioned. Downsize to ${nextTier}.`,
              resourceId:   i.InstanceId!,
              resourceType: "EC2 Instance",
              region,
              monthlySaving: Math.max(0, saving),
              effort:       "medium",
              metadata:     { currentType: itype, recommendedType: nextTier, avgCpu: avgCPU },
            });
          }
        }
      }
    } catch {}

    // 2. Unattached EBS volumes
    try {
      const res = await ec2.send(new DescribeVolumesCommand({ Filters: [{ Name: "status", Values: ["available"] }] }));
      for (const v of res.Volumes ?? []) {
        const sizeGb  = v.Size ?? 0;
        const saving  = sizeGb * 0.1;
        recommendations.push({
          category:     "storage",
          title:        `Unattached EBS volume ${v.VolumeId} (${sizeGb} GB)`,
          description:  `Volume ${v.VolumeId} is not attached to any instance. It is accumulating storage costs.`,
          resourceId:   v.VolumeId!,
          resourceType: "EBS Volume",
          region,
          monthlySaving: saving,
          effort:       "low",
          metadata:     { sizeGb, volumeType: v.VolumeType, createTime: v.CreateTime },
        });
      }
    } catch {}

    // 3. Unused Elastic IPs
    try {
      const res = await ec2.send(new DescribeAddressesCommand({}));
      for (const addr of res.Addresses ?? []) {
        if (!addr.InstanceId && !addr.NetworkInterfaceId) {
          recommendations.push({
            category:     "network",
            title:        `Unused Elastic IP ${addr.PublicIp}`,
            description:  `Elastic IP ${addr.PublicIp} is allocated but not associated with any resource, incurring $0.005/hr.`,
            resourceId:   addr.AllocationId ?? addr.PublicIp ?? "",
            resourceType: "Elastic IP",
            region,
            monthlySaving: 3.65,
            effort:       "low",
            metadata:     { publicIp: addr.PublicIp, allocationId: addr.AllocationId },
          });
        }
      }
    } catch {}

    // 4. Underutilised RDS instances
    try {
      const res = await rds.send(new DescribeDBInstancesCommand({}));
      for (const db of res.DBInstances ?? []) {
        if (db.DBInstanceStatus !== "available") continue;
        const RDS_PRICE: Record<string, number> = {
          "db.t3.micro": 14, "db.t3.small": 28, "db.t3.medium": 55,
          "db.m5.large": 120, "db.m5.xlarge": 240, "db.r5.large": 175,
        };
        const cls    = db.DBInstanceClass ?? "";
        const price  = RDS_PRICE[cls] ?? 80;
        const multiAZ = db.MultiAZ ?? false;
        if (!multiAZ && db.DBInstanceClass?.includes("t3.micro")) {
          recommendations.push({
            category:     "rightsizing",
            title:        `RDS ${db.DBInstanceIdentifier} may be over-provisioned`,
            description:  `Single-AZ ${cls} instance. Review connection counts and CPU metrics to confirm sizing.`,
            resourceId:   db.DBInstanceIdentifier!,
            resourceType: "RDS Instance",
            region,
            monthlySaving: price * 0.25,
            effort:       "high",
            metadata:     { engine: db.Engine, instanceClass: cls, multiAZ },
          });
        }
      }
    } catch {}

    // 5. Lambda functions with zero invocations in last 30d
    try {
      const res = await lambda.send(new ListFunctionsCommand({ MaxItems: 50 }));
      for (const fn of res.Functions ?? []) {
        try {
          const end   = new Date();
          const start = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
          const inv = await cw.send(new GetMetricStatisticsCommand({
            Namespace:  "AWS/Lambda",
            MetricName: "Invocations",
            Dimensions: [{ Name: "FunctionName", Value: fn.FunctionName! }],
            StartTime:  start,
            EndTime:    end,
            Period:     2592000,
            Statistics: ["Sum"],
          }));
          const total = inv.Datapoints?.reduce((s, p) => s + (p.Sum ?? 0), 0) ?? 0;
          if (total === 0) {
            recommendations.push({
              category:     "idle",
              title:        `Lambda ${fn.FunctionName} has no invocations in 30 days`,
              description:  `Function ${fn.FunctionName} has not been invoked in the last 30 days. Consider removing it.`,
              resourceId:   fn.FunctionArn!,
              resourceType: "Lambda Function",
              region,
              monthlySaving: 0,
              effort:       "low",
              metadata:     { runtime: fn.Runtime, lastModified: fn.LastModified },
            });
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
    const { ComputeManagementClient } = await import("@azure/arm-compute");
    const credential = new ClientSecretCredential(creds.tenantId, creds.clientId, creds.clientSecret);
    const compute    = new ComputeManagementClient(credential, creds.subscriptionId);

    try {
      for await (const vm of compute.virtualMachines.listAll()) {
        if (vm.provisioningState === "Deallocated") {
          recommendations.push({
            category:     "idle",
            title:        `Deallocated VM ${vm.name} still incurs disk costs`,
            description:  `VM ${vm.name} is stopped (deallocated) but managed disks still accrue charges.`,
            resourceId:   vm.id ?? vm.name ?? "",
            resourceType: "Azure VM",
            region:       vm.location ?? "",
            monthlySaving: 15,
            effort:       "low",
            metadata:     { size: vm.hardwareProfile?.vmSize, location: vm.location },
          });
        }
      }
    } catch {}
  }

  if (persist && recommendations.length > 0) {
    await prisma.costRecommendation.deleteMany({ where: { userId, accountId } });
    await prisma.costRecommendation.createMany({
      data: recommendations.map(r => ({
        userId,
        accountId,
        provider:     account.provider,
        category:     r.category,
        title:        r.title,
        description:  r.description,
        resourceId:   r.resourceId,
        resourceType: r.resourceType,
        region:       r.region,
        monthlySaving: r.monthlySaving,
        effort:       r.effort,
        metadata:     JSON.stringify(r.metadata),
      })),
    });
  }

  const totalSaving = recommendations.reduce((s: number, r: Recommendation) => s + r.monthlySaving, 0);
  return NextResponse.json({
    ok: true,
    recommendations,
    summary: { total: recommendations.length, totalMonthlySaving: Math.round(totalSaving * 100) / 100 },
  });
}

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = (session.user as { id: string }).id;

  const { searchParams } = new URL(req.url);
  const status   = searchParams.get("status") ?? "open";
  const provider = searchParams.get("provider");

  const where: Record<string, unknown> = { userId, status };
  if (provider) where.provider = provider;

  const recs = await prisma.costRecommendation.findMany({
    where,
    orderBy: [{ monthlySaving: "desc" }],
    take: 200,
  });
  const totalSaving = recs.reduce((s: number, r: { monthlySaving: number }) => s + r.monthlySaving, 0);
  return NextResponse.json({ ok: true, recommendations: recs, summary: { total: recs.length, totalMonthlySaving: Math.round(totalSaving * 100) / 100 } });
}

export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = (session.user as { id: string }).id;

  const { id, status } = await req.json();
  if (!id || !status) return NextResponse.json({ ok: false, error: "id and status required" }, { status: 400 });

  const rec = await prisma.costRecommendation.findFirst({ where: { id, userId } });
  if (!rec) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });

  const updated = await prisma.costRecommendation.update({ where: { id }, data: { status } });
  return NextResponse.json({ ok: true, recommendation: updated });
}
