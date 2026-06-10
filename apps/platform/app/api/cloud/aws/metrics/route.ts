import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  CloudWatchClient,
  GetMetricStatisticsCommand,
  ListMetricsCommand,
} from "@aws-sdk/client-cloudwatch";
import { withTimeout } from "@/lib/timeout";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  try {
    const { accessKeyId, secretAccessKey, region = "us-east-1", instanceIds = [] } = await req.json();

    if (!accessKeyId || !secretAccessKey) {
      return NextResponse.json({ error: "Missing credentials" }, { status: 400 });
    }

    const cw = new CloudWatchClient({
      region,
      credentials: { accessKeyId, secretAccessKey },
    });

    const endTime = new Date();
    const startTime = new Date(endTime.getTime() - 3 * 60 * 60 * 1000); // last 3 hours

    // List available EC2 metrics
    const metricsRes = await withTimeout(cw.send(new ListMetricsCommand({
      Namespace: "AWS/EC2",
      MetricName: "CPUUtilization",
    })), 30_000, "ListMetrics");

    // Get CPU utilization for each instanceId (up to 5)
    const targetIds = instanceIds.slice(0, 5);
    const cpuResults = await Promise.allSettled(
      targetIds.map(async (id: string) => {
        const res = await withTimeout(cw.send(new GetMetricStatisticsCommand({
          Namespace: "AWS/EC2",
          MetricName: "CPUUtilization",
          Dimensions: [{ Name: "InstanceId", Value: id }],
          StartTime: startTime,
          EndTime: endTime,
          Period: 300, // 5-minute granularity
          Statistics: ["Average", "Maximum"],
        })), 30_000, "GetMetricStatistics");
        return {
          instanceId: id,
          datapoints: (res.Datapoints ?? [])
            .sort((a, b) => (a.Timestamp?.getTime() ?? 0) - (b.Timestamp?.getTime() ?? 0))
            .map(d => ({
              time: d.Timestamp,
              avg: Math.round((d.Average ?? 0) * 10) / 10,
              max: Math.round((d.Maximum ?? 0) * 10) / 10,
            })),
        };
      })
    );

    return NextResponse.json({
      ok: true,
      cpu: cpuResults.map(r => r.status === "fulfilled" ? r.value : null).filter(Boolean),
      availableMetrics: (metricsRes.Metrics ?? []).slice(0, 20).map(m => ({
        name: m.MetricName,
        dimensions: m.Dimensions,
      })),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
