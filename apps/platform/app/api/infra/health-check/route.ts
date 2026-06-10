import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  EC2Client,
  DescribeInstancesCommand,
  DescribeInstanceStatusCommand,
} from "@aws-sdk/client-ec2";
import {
  CloudWatchClient,
  GetMetricStatisticsCommand,
} from "@aws-sdk/client-cloudwatch";
import { S3Client, ListBucketsCommand } from "@aws-sdk/client-s3";

export const dynamic = "force-dynamic";

export interface HealthItem {
  resourceId: string;
  resourceName: string;
  resourceType: "ec2" | "s3" | "rds" | "service";
  provider: string;
  region: string;
  status: "healthy" | "degraded" | "unhealthy" | "unknown";
  checks: { name: string; status: "pass" | "warn" | "fail"; value?: string }[];
  cpuPct?: number;
  lastChecked: string;
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  try {
    const { accessKeyId, secretAccessKey, region = "us-east-1" } = await req.json();

    if (!accessKeyId || !secretAccessKey) {
      return NextResponse.json({ error: "Missing credentials" }, { status: 400 });
    }

    const creds = { accessKeyId, secretAccessKey };
    const ec2 = new EC2Client({ region, credentials: creds });
    const cw  = new CloudWatchClient({ region, credentials: creds });
    const s3  = new S3Client({ region: "us-east-1", credentials: creds });
    const now = new Date().toISOString();
    const items: HealthItem[] = [];

    // --- EC2 instances ---
    const descRes = await ec2.send(new DescribeInstancesCommand({}));
    const instances = descRes.Reservations?.flatMap(r => r.Instances ?? []) ?? [];

    const statusRes = await ec2.send(new DescribeInstanceStatusCommand({
      IncludeAllInstances: true,
    }));
    const statusMap = new Map(
      (statusRes.InstanceStatuses ?? []).map(s => [s.InstanceId, s])
    );

    for (const inst of instances.slice(0, 20)) {
      const id    = inst.InstanceId ?? "";
      const name  = inst.Tags?.find(t => t.Key === "Name")?.Value ?? id;
      const state = inst.State?.Name ?? "unknown";
      const status = statusMap.get(id);

      const checks: HealthItem["checks"] = [
        {
          name: "Instance state",
          status: state === "running" ? "pass" : state === "stopped" ? "warn" : "fail",
          value: state,
        },
        {
          name: "System status",
          status: status?.SystemStatus?.Status === "ok" ? "pass" :
                  status?.SystemStatus?.Status === "initializing" ? "warn" : "fail",
          value: status?.SystemStatus?.Status ?? "unknown",
        },
        {
          name: "Instance status",
          status: status?.InstanceStatus?.Status === "ok" ? "pass" :
                  status?.InstanceStatus?.Status === "initializing" ? "warn" : "fail",
          value: status?.InstanceStatus?.Status ?? "unknown",
        },
      ];

      // CPU check via CloudWatch
      let cpuPct: number | undefined;
      if (state === "running") {
        try {
          const endTime   = new Date();
          const startTime = new Date(endTime.getTime() - 10 * 60 * 1000);
          const cwRes = await cw.send(new GetMetricStatisticsCommand({
            Namespace: "AWS/EC2", MetricName: "CPUUtilization",
            Dimensions: [{ Name: "InstanceId", Value: id }],
            StartTime: startTime, EndTime: endTime, Period: 300, Statistics: ["Average"],
          }));
          cpuPct = cwRes.Datapoints?.[0]?.Average;
          if (cpuPct !== undefined) {
            checks.push({
              name: "CPU utilisation",
              status: cpuPct > 90 ? "fail" : cpuPct > 75 ? "warn" : "pass",
              value: `${cpuPct.toFixed(1)}%`,
            });
          }
        } catch (_e) { /* skip CPU check */ }
      }

      const failCount = checks.filter(c => c.status === "fail").length;
      const warnCount = checks.filter(c => c.status === "warn").length;

      items.push({
        resourceId: id, resourceName: name, resourceType: "ec2",
        provider: "AWS", region,
        status: failCount > 0 ? "unhealthy" : warnCount > 0 ? "degraded" : "healthy",
        checks, cpuPct, lastChecked: now,
      });
    }

    // --- S3 bucket availability check ---
    try {
      const bucketsRes = await s3.send(new ListBucketsCommand({}));
      items.push({
        resourceId: "s3-service", resourceName: "S3 Service",
        resourceType: "s3", provider: "AWS", region: "global",
        status: "healthy",
        checks: [
          { name: "S3 API reachable", status: "pass", value: `${bucketsRes.Buckets?.length ?? 0} buckets accessible` },
        ],
        lastChecked: now,
      });
    } catch {
      items.push({
        resourceId: "s3-service", resourceName: "S3 Service",
        resourceType: "s3", provider: "AWS", region: "global",
        status: "unknown",
        checks: [{ name: "S3 API reachable", status: "fail", value: "API unreachable" }],
        lastChecked: now,
      });
    }

    const summary = {
      total: items.length,
      healthy: items.filter(i => i.status === "healthy").length,
      degraded: items.filter(i => i.status === "degraded").length,
      unhealthy: items.filter(i => i.status === "unhealthy").length,
      unknown: items.filter(i => i.status === "unknown").length,
    };

    return NextResponse.json({ ok: true, summary, items });
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
