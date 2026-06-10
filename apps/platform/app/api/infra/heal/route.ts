import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { validateBody, HealSchema } from "@/lib/validate";
import { rateLimitAsync, getRateLimitHeaders } from "@/lib/ratelimit";
import {
  EC2Client,
  DescribeInstancesCommand,
  DescribeInstanceStatusCommand,
  StartInstancesCommand,
  RebootInstancesCommand,
} from "@aws-sdk/client-ec2";
import {
  CloudWatchClient,
  GetMetricStatisticsCommand,
} from "@aws-sdk/client-cloudwatch";

export const dynamic = "force-dynamic";

export interface HealRule {
  id: string;
  name: string;
  condition: "instance_stopped" | "cpu_high" | "status_check_failed" | "instance_terminated";
  threshold?: number;           // e.g. CPU % for cpu_high
  action: "start" | "reboot" | "notify" | "scale_out";
  enabled: boolean;
}

export interface HealResult {
  instanceId: string;
  instanceName: string;
  issue: string;
  action: string;
  outcome: "remediated" | "failed" | "notified" | "skipped";
  detail: string;
  timestamp: string;
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  try {
    const ip = req.headers.get("x-forwarded-for") ?? "unknown";
    const rl = await rateLimitAsync(`heal:${ip}`, 10, 60);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429, headers: getRateLimitHeaders(rl, 10) });
    }

    const body = await req.json();
    const { data, error: validationError } = validateBody(HealSchema, body);
    if (validationError) return validationError;
    const { accessKeyId, secretAccessKey, region, rules, dryRun } = data;

    const creds = { accessKeyId, secretAccessKey };
    const ec2 = new EC2Client({ region, credentials: creds });
    const cw  = new CloudWatchClient({ region, credentials: creds });
    const results: HealResult[] = [];
    const now = new Date().toISOString();

    // --- Fetch all instances ---
    const descRes = await ec2.send(new DescribeInstancesCommand({}));
    const instances = descRes.Reservations?.flatMap(r => r.Instances ?? []) ?? [];

    for (const inst of instances) {
      const id    = inst.InstanceId ?? "";
      const name  = inst.Tags?.find(t => t.Key === "Name")?.Value ?? id;
      const state = inst.State?.Name ?? "";
      if (!id) continue;

      for (const rule of rules.filter(r => r.enabled)) {

        // ── Rule: stopped instance → start ──────────────────────────
        if (rule.condition === "instance_stopped" && state === "stopped") {
          if (rule.action === "start") {
            let outcome: HealResult["outcome"] = "remediated";
            let detail = `Started instance ${id}`;
            if (!dryRun) {
              try {
                await ec2.send(new StartInstancesCommand({ InstanceIds: [id] }));
              } catch (e: unknown) {
                outcome = "failed";
                detail = (e as Error).message;
              }
            } else {
              detail = `[DRY RUN] Would start instance ${id}`;
            }
            results.push({ instanceId: id, instanceName: name, issue: "Instance stopped", action: "start", outcome, detail, timestamp: now });
          }
        }

        // ── Rule: status check failed → reboot ───────────────────────
        if (rule.condition === "status_check_failed" && state === "running") {
          try {
            const statusRes = await ec2.send(new DescribeInstanceStatusCommand({ InstanceIds: [id] }));
            const status = statusRes.InstanceStatuses?.[0];
            const sysOk  = status?.SystemStatus?.Status  === "ok";
            const instOk = status?.InstanceStatus?.Status === "ok";

            if (!sysOk || !instOk) {
              let outcome: HealResult["outcome"] = "remediated";
              let detail = `Rebooted ${id} (system: ${status?.SystemStatus?.Status}, instance: ${status?.InstanceStatus?.Status})`;
              if (!dryRun) {
                try {
                  await ec2.send(new RebootInstancesCommand({ InstanceIds: [id] }));
                } catch (e: unknown) {
                  outcome = "failed";
                  detail = (e as Error).message;
                }
              } else {
                detail = `[DRY RUN] Would reboot ${id} due to status check failure`;
              }
              results.push({ instanceId: id, instanceName: name, issue: "Status check failed", action: "reboot", outcome, detail, timestamp: now });
            }
          } catch (_e) { /* status check unavailable */ }
        }

        // ── Rule: CPU high → notify (scale_out is a webhook concern) ──
        if (rule.condition === "cpu_high" && state === "running") {
          const threshold = rule.threshold ?? 80;
          try {
            const endTime   = new Date();
            const startTime = new Date(endTime.getTime() - 5 * 60 * 1000);
            const cwRes = await cw.send(new GetMetricStatisticsCommand({
              Namespace:  "AWS/EC2",
              MetricName: "CPUUtilization",
              Dimensions: [{ Name: "InstanceId", Value: id }],
              StartTime:  startTime,
              EndTime:    endTime,
              Period:     300,
              Statistics: ["Average"],
            }));
            const avg = cwRes.Datapoints?.[0]?.Average ?? 0;
            if (avg >= threshold) {
              results.push({
                instanceId: id, instanceName: name,
                issue: `CPU at ${avg.toFixed(1)}% (threshold: ${threshold}%)`,
                action: rule.action === "notify" ? "notify" : "scale_out",
                outcome: "notified",
                detail: `CPU utilisation ${avg.toFixed(1)}% exceeded threshold ${threshold}%. ${dryRun ? "[DRY RUN]" : "Alert dispatched."}`,
                timestamp: now,
              });
            }
          } catch (_e) { /* CloudWatch unavailable */ }
        }
      }
    }

    // Summarise
    const summary = {
      total: instances.length,
      evaluated: instances.length,
      remediated: results.filter(r => r.outcome === "remediated").length,
      failed: results.filter(r => r.outcome === "failed").length,
      notified: results.filter(r => r.outcome === "notified").length,
      dryRun,
    };

    return NextResponse.json({ ok: true, summary, results });
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
