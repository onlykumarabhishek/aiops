import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  try {
    const { clientId, clientSecret, tenantId, subscriptionId, resourceId, metricNames, startTime, endTime, interval } = await req.json();

    if (!clientId || !clientSecret || !tenantId || !subscriptionId || !resourceId) {
      return NextResponse.json({ error: "Missing credentials or resourceId" }, { status: 400 });
    }

    const { ClientSecretCredential } = await import("@azure/identity");
    const { MonitorClient } = await import("@azure/arm-monitor");

    const credential = new ClientSecretCredential(tenantId, clientId, clientSecret);
    const monitor    = new MonitorClient(credential, subscriptionId);

    const end   = endTime   ? new Date(endTime)   : new Date();
    const start = startTime ? new Date(startTime) : new Date(end.getTime() - 60 * 60 * 1000);

    const metrics = Array.isArray(metricNames) && metricNames.length > 0
      ? metricNames
      : ["Percentage CPU", "Network In Total", "Network Out Total", "Disk Read Bytes", "Disk Write Bytes"];

    const results: Record<string, { timestamps: string[]; values: number[]; unit: string }> = {};

    for (const metricName of metrics) {
      try {
        const response = await monitor.metrics.list(resourceId, {
          metricnames:  metricName,
          timespan:     `${start.toISOString()}/${end.toISOString()}`,
          interval:     interval ?? "PT5M",
          aggregation:  "Average",
        });

        for (const metric of response.value ?? []) {
          const timestamps: string[] = [];
          const values:     number[] = [];
          for (const ts of metric.timeseries ?? []) {
            for (const dp of ts.data ?? []) {
              timestamps.push(dp.timeStamp?.toISOString() ?? "");
              values.push(dp.average ?? 0);
            }
          }
          results[metric.name?.value ?? metricName] = {
            timestamps,
            values,
            unit: metric.unit ?? "Count",
          };
        }
      } catch {}
    }

    return NextResponse.json({
      ok:         true,
      resourceId,
      period:     { start: start.toISOString(), end: end.toISOString() },
      interval:   interval ?? "PT5M",
      metrics:    results,
    });
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
