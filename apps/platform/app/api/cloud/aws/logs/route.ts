import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  CloudWatchLogsClient,
  DescribeLogGroupsCommand,
  FilterLogEventsCommand,
  LogGroup,
  FilteredLogEvent,
} from "@aws-sdk/client-cloudwatch-logs";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  try {
    const { accessKeyId, secretAccessKey, region = "us-east-1", logGroupName, filterPattern = "", limitMins = 60 } = await req.json();

    if (!accessKeyId || !secretAccessKey) {
      return NextResponse.json({ error: "Missing credentials" }, { status: 400 });
    }

    const cwl = new CloudWatchLogsClient({
      region,
      credentials: { accessKeyId, secretAccessKey },
    });

    // List log groups if none specified
    if (!logGroupName) {
      const res = await cwl.send(new DescribeLogGroupsCommand({ limit: 20 }));
      return NextResponse.json({
        ok: true,
        logGroups: (res.logGroups ?? []).map((g: LogGroup) => ({
          name: g.logGroupName,
          storedBytes: g.storedBytes,
          retentionDays: g.retentionInDays,
        })),
      });
    }

    // Fetch recent log events
    const startTime = Date.now() - limitMins * 60 * 1000;
    const res = await cwl.send(new FilterLogEventsCommand({
      logGroupName,
      startTime,
      filterPattern: filterPattern || undefined,
      limit: 100,
    }));

    return NextResponse.json({
      ok: true,
      events: (res.events ?? []).map((e: FilteredLogEvent) => ({
        timestamp: e.timestamp,
        message: e.message?.trim(),
        stream: e.logStreamName,
      })),
    });
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
