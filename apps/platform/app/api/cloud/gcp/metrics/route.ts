import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { gcpAccessToken, gcpGet, parseServiceAccountKey } from "@/lib/gcp-rest";

export const dynamic = "force-dynamic";

// POST /api/cloud/gcp/metrics — Cloud Monitoring time series (parity with AWS/Azure metrics).
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  try {
    const { serviceAccountKey, projectId, metricType, minutes = 180 } = await req.json();
    if (!serviceAccountKey || !projectId) return NextResponse.json({ error: "Missing credentials" }, { status: 400 });

    const token = await gcpAccessToken(parseServiceAccountKey(serviceAccountKey), ["https://www.googleapis.com/auth/monitoring.read"]);
    const metric = metricType || "compute.googleapis.com/instance/cpu/utilization";
    const end = new Date();
    const start = new Date(end.getTime() - minutes * 60 * 1000);

    const params = new URLSearchParams({
      "filter": `metric.type="${metric}"`,
      "interval.startTime": start.toISOString(),
      "interval.endTime": end.toISOString(),
      "aggregation.alignmentPeriod": "300s",
      "aggregation.perSeriesAligner": "ALIGN_MEAN",
    });
    const url = `https://monitoring.googleapis.com/v3/projects/${encodeURIComponent(projectId)}/timeSeries?${params}`;
    const data = await gcpGet<{ timeSeries?: Array<{ resource?: unknown; points?: Array<{ interval?: { endTime?: string }; value?: Record<string, unknown> }> }> }>(url, token);

    const series = (data.timeSeries ?? []).slice(0, 10).map(ts => ({
      resource: ts.resource,
      points: (ts.points ?? []).map(p => ({
        time: p.interval?.endTime,
        value: p.value?.doubleValue ?? p.value?.int64Value ?? null,
      })).slice(0, 60),
    }));

    return NextResponse.json({ ok: true, metric, series });
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : "Unknown error" }, { status: 500 });
  }
}
