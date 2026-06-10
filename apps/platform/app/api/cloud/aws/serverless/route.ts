import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import { cleanRegion } from "@/lib/validate";
import {
  LambdaClient,
  ListFunctionsCommand,
  GetFunctionCommand,
  GetFunctionConcurrencyCommand,
  ListEventSourceMappingsCommand,
} from "@aws-sdk/client-lambda";
import { CloudWatchClient, GetMetricStatisticsCommand } from "@aws-sdk/client-cloudwatch";

export const dynamic = "force-dynamic";

async function getMetric(
  cw: CloudWatchClient,
  fnName: string,
  metricName: string,
  stat: "Sum" | "Average" | "Maximum",
  periodDays = 1
): Promise<number> {
  try {
    const end   = new Date();
    const start = new Date(end.getTime() - periodDays * 24 * 60 * 60 * 1000);
    const res   = await cw.send(new GetMetricStatisticsCommand({
      Namespace:  "AWS/Lambda",
      MetricName: metricName,
      Dimensions: [{ Name: "FunctionName", Value: fnName }],
      StartTime:  start,
      EndTime:    end,
      Period:     periodDays * 86400,
      Statistics: [stat],
    }));
    return res.Datapoints?.[0]?.[stat] ?? 0;
  } catch { return 0; }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = (session.user as { id: string }).id;

  try {
    const body = await req.json();
    const { region: regionInput = "us-east-1", detailed = false } = body;

    let accessKeyId: string, secretAccessKey: string, region: string = regionInput;

    if (body.accountId) {
      const account = await prisma.cloudAccount.findFirst({ where: { id: body.accountId, userId } });
      if (!account) return NextResponse.json({ ok: false, error: "Account not found" }, { status: 404 });
      if (account.provider !== "aws") return NextResponse.json({ ok: false, error: "Account is not AWS" }, { status: 400 });
      const raw = decrypt(account.credsEncrypted);
      const creds: { accessKeyId: string; secretAccessKey: string } = typeof raw === "string" ? JSON.parse(raw) : raw;
      accessKeyId = creds.accessKeyId;
      secretAccessKey = creds.secretAccessKey;
      region = cleanRegion(account.region || region);
    } else {
      accessKeyId = body.accessKeyId;
      secretAccessKey = body.secretAccessKey;
      if (!accessKeyId || !secretAccessKey) {
        return NextResponse.json({ error: "accountId or accessKeyId+secretAccessKey required" }, { status: 400 });
      }
    }

    const creds  = { accessKeyId, secretAccessKey };
    const lambda = new LambdaClient({ region, credentials: creds });
    const cw     = new CloudWatchClient({ region, credentials: creds });

    const listRes = await lambda.send(new ListFunctionsCommand({ MaxItems: 50 }));
    const fns     = listRes.Functions ?? [];

    const functions = await Promise.all(fns.map(async fn => {
      const name = fn.FunctionName!;

      // Basic metrics (last 24h)
      const [invocations, errors, throttles, duration, concurrency] = await Promise.all([
        getMetric(cw, name, "Invocations",         "Sum",     1),
        getMetric(cw, name, "Errors",              "Sum",     1),
        getMetric(cw, name, "Throttles",           "Sum",     1),
        getMetric(cw, name, "Duration",            "Average", 1),
        getMetric(cw, name, "ConcurrentExecutions","Maximum", 1),
      ]);

      const errorRate = invocations > 0 ? (errors / invocations) * 100 : 0;

      // Reserved concurrency
      let reservedConcurrency: number | null = null;
      try {
        const concRes = await lambda.send(new GetFunctionConcurrencyCommand({ FunctionName: name }));
        reservedConcurrency = concRes.ReservedConcurrentExecutions ?? null;
      } catch {}

      // Event source mappings
      let eventSources: { uuid: string; eventSourceArn: string; state: string }[] = [];
      if (detailed) {
        try {
          const esRes = await lambda.send(new ListEventSourceMappingsCommand({ FunctionName: name }));
          eventSources = (esRes.EventSourceMappings ?? []).map(e => ({
            uuid:           e.UUID ?? "",
            eventSourceArn: e.EventSourceArn ?? "",
            state:          e.State ?? "Unknown",
          }));
        } catch {}
      }

      // Health status
      let healthStatus: "healthy" | "warning" | "critical" = "healthy";
      if (errorRate > 10) healthStatus = "critical";
      else if (errorRate > 2 || throttles > 10) healthStatus = "warning";

      return {
        name,
        arn:                  fn.FunctionArn,
        runtime:              fn.Runtime,
        handler:              fn.Handler,
        memoryMb:             fn.MemorySize,
        timeoutSec:           fn.Timeout,
        lastModified:         fn.LastModified,
        codeSize:             fn.CodeSize,
        description:          fn.Description,
        reservedConcurrency,
        layers:               (fn.Layers ?? []).length,
        metrics: {
          invocations24h:    Math.round(invocations),
          errors24h:         Math.round(errors),
          throttles24h:      Math.round(throttles),
          avgDurationMs:     Math.round(duration),
          maxConcurrency:    Math.round(concurrency),
          errorRatePct:      Math.round(errorRate * 10) / 10,
        },
        healthStatus,
        eventSources,
      };
    }));

    const totalInvocations = functions.reduce((s, f) => s + f.metrics.invocations24h, 0);
    const totalErrors      = functions.reduce((s, f) => s + f.metrics.errors24h, 0);
    const criticalFns      = functions.filter(f => f.healthStatus === "critical").length;
    const warningFns       = functions.filter(f => f.healthStatus === "warning").length;

    return NextResponse.json({
      ok:      true,
      region,
      functions,
      summary: {
        total:             functions.length,
        healthy:           functions.length - criticalFns - warningFns,
        warning:           warningFns,
        critical:          criticalFns,
        totalInvocations,
        totalErrors,
        overallErrorRatePct: totalInvocations > 0 ? Math.round((totalErrors / totalInvocations) * 1000) / 10 : 0,
      },
    });
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
