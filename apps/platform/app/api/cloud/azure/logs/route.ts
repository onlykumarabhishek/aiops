import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  try {
    const { clientId, clientSecret, tenantId, subscriptionId, filter, startTime, endTime, maxEvents } = await req.json();

    if (!clientId || !clientSecret || !tenantId || !subscriptionId) {
      return NextResponse.json({ error: "Missing credentials" }, { status: 400 });
    }

    const { ClientSecretCredential } = await import("@azure/identity");
    const { MonitorClient } = await import("@azure/arm-monitor");

    const credential = new ClientSecretCredential(tenantId, clientId, clientSecret);
    const monitor    = new MonitorClient(credential, subscriptionId);

    const end   = endTime   ? new Date(endTime)   : new Date();
    const start = startTime ? new Date(startTime) : new Date(end.getTime() - 24 * 60 * 60 * 1000);

    const timeFilter = `eventTimestamp ge '${start.toISOString()}' and eventTimestamp le '${end.toISOString()}'`;
    const fullFilter = filter ? `${timeFilter} and ${filter}` : timeFilter;

    const events: {
      id: string;
      eventTimestamp: string;
      level: string;
      status: string;
      caller: string;
      operationName: string;
      resourceType: string;
      resourceId: string;
      description: string;
    }[] = [];

    let count = 0;
    const limit = maxEvents ?? 200;

    for await (const evt of monitor.activityLogs.list(fullFilter)) {
      if (count >= limit) break;
      events.push({
        id:             evt.eventDataId ?? evt.correlationId ?? String(count),
        eventTimestamp: evt.eventTimestamp?.toISOString() ?? "",
        level:          evt.level ?? "Informational",
        status:         evt.status?.value ?? "Succeeded",
        caller:         evt.caller ?? "",
        operationName:  evt.operationName?.value ?? "",
        resourceType:   evt.resourceType?.value ?? "",
        resourceId:     evt.resourceId ?? "",
        description:    evt.description ?? "",
      });
      count++;
    }

    const byLevel   = events.reduce<Record<string, number>>((acc, e) => { acc[e.level]  = (acc[e.level]  ?? 0) + 1; return acc; }, {});
    const byStatus  = events.reduce<Record<string, number>>((acc, e) => { acc[e.status] = (acc[e.status] ?? 0) + 1; return acc; }, {});

    return NextResponse.json({
      ok:     true,
      period: { start: start.toISOString(), end: end.toISOString() },
      total:  events.length,
      events,
      summary: { byLevel, byStatus },
    });
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
