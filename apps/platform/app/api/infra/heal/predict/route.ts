/**
 * POST /api/infra/heal/predict
 * Phase 4 — Predictive self-healing signals.
 *
 * Unlike reactive healing (which fires only after a condition is already true),
 * this endpoint:
 *  1. Fetches the last N CloudWatch CPU datapoints for each running EC2 instance.
 *  2. Applies OLS linear regression (lib/ai.linearForecast) to project CPU
 *     utilisation 15 minutes ahead.
 *  3. Returns a risk list of instances predicted to breach the configured threshold
 *     before they actually do — enabling pre-emptive action.
 *  4. Optionally calls the LLM for a plain-English triage summary (AI-enhanced path).
 *
 * Request body:
 *   { accessKeyId, secretAccessKey, region, threshold?, lookbackMinutes?, forecastMinutes? }
 */

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { linearForecast, getOpenAI, isAiEnabled, CHAT_MODEL } from "@/lib/ai";
import { rateLimitAsync, getRateLimitHeaders } from "@/lib/ratelimit";
import {
  EC2Client,
  DescribeInstancesCommand,
} from "@aws-sdk/client-ec2";
import {
  CloudWatchClient,
  GetMetricStatisticsCommand,
} from "@aws-sdk/client-cloudwatch";
import { z } from "zod";

export const dynamic = "force-dynamic";

const PredictSchema = z.object({
  accessKeyId:      z.string().min(1),
  secretAccessKey:  z.string().min(1),
  region:           z.string().min(1).default("us-east-1"),
  threshold:        z.number().min(1).max(100).default(80),
  lookbackMinutes:  z.number().int().min(5).max(120).default(30),
  forecastMinutes:  z.number().int().min(5).max(60).default(15),
});

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const ip = req.headers.get("x-forwarded-for") ?? "unknown";
  const rl = await rateLimitAsync(`heal-predict:${ip}`, 5, 60);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429, headers: getRateLimitHeaders(rl, 5) });
  }

  const body = await req.json().catch(() => ({}));
  const parsed = PredictSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: parsed.error.issues[0].message }, { status: 400 });
  }

  const { accessKeyId, secretAccessKey, region, threshold, lookbackMinutes, forecastMinutes } = parsed.data;
  const creds = { accessKeyId, secretAccessKey };
  const ec2 = new EC2Client({ region, credentials: creds });
  const cw  = new CloudWatchClient({ region, credentials: creds });

  // ── Enumerate running instances ───────────────────────────────────────────
  let instances: { id: string; name: string }[] = [];
  try {
    const descRes = await ec2.send(new DescribeInstancesCommand({
      Filters: [{ Name: "instance-state-name", Values: ["running"] }],
    }));
    instances = (descRes.Reservations ?? []).flatMap(r =>
      (r.Instances ?? []).map(inst => ({
        id:   inst.InstanceId ?? "",
        name: inst.Tags?.find(t => t.Key === "Name")?.Value ?? inst.InstanceId ?? "",
      }))
    ).filter(i => i.id);
  } catch (err) {
    return NextResponse.json({ ok: false, error: `EC2 describe failed: ${(err as Error).message}` }, { status: 502 });
  }

  if (!instances.length) {
    return NextResponse.json({ ok: true, predictions: [], summary: "No running EC2 instances found.", forecastMinutes, threshold });
  }

  // ── Fetch CPU time-series and forecast ────────────────────────────────────
  const endTime   = new Date();
  const startTime = new Date(endTime.getTime() - lookbackMinutes * 60_000);
  const periodSec = Math.max(60, Math.floor((lookbackMinutes * 60) / 20)); // ~20 data points

  const predictions: PredictionResult[] = [];

  await Promise.allSettled(
    instances.map(async (inst) => {
      try {
        const cwRes = await cw.send(new GetMetricStatisticsCommand({
          Namespace:  "AWS/EC2",
          MetricName: "CPUUtilization",
          Dimensions: [{ Name: "InstanceId", Value: inst.id }],
          StartTime:  startTime,
          EndTime:    endTime,
          Period:     periodSec,
          Statistics: ["Average"],
        }));

        const points = (cwRes.Datapoints ?? [])
          .sort((a, b) => (a.Timestamp?.getTime() ?? 0) - (b.Timestamp?.getTime() ?? 0))
          .map(dp => dp.Average ?? 0);

        if (points.length < 2) return;

        const stepsAhead  = Math.ceil(forecastMinutes / (periodSec / 60));
        const forecast    = linearForecast(points, stepsAhead);
        const currentAvg  = points[points.length - 1];
        const willBreach  = forecast.predicted >= threshold;
        const alreadyHigh = currentAvg >= threshold;
        const riskScore   = Math.min(100, Math.round(forecast.predicted));

        predictions.push({
          instanceId:       inst.id,
          instanceName:     inst.name,
          currentCpuPct:    Math.round(currentAvg * 10) / 10,
          forecastCpuPct:   Math.round(forecast.predicted * 10) / 10,
          threshold,
          forecastMinutes,
          slope:            Math.round(forecast.slope * 1000) / 1000,
          confidence:       Math.round(forecast.confidence * 100),
          riskScore,
          willBreach,
          alreadyBreached:  alreadyHigh,
          recommendation:   willBreach
            ? alreadyHigh
              ? `Instance already at ${currentAvg.toFixed(1)}% — immediate scale-out or reboot recommended.`
              : `CPU projected to reach ${forecast.predicted.toFixed(1)}% in ${forecastMinutes} min — trigger scale-out proactively.`
            : `No action required. CPU stable at ${currentAvg.toFixed(1)}%.`,
          dataPoints:       points.length,
        });
      } catch { /* individual instance failure is non-fatal */ }
    })
  );

  predictions.sort((a, b) => b.riskScore - a.riskScore);

  const atRisk       = predictions.filter(p => p.willBreach && !p.alreadyBreached);
  const alreadyHigh  = predictions.filter(p => p.alreadyBreached);
  const healthy      = predictions.filter(p => !p.willBreach && !p.alreadyBreached);

  // ── LLM triage summary ────────────────────────────────────────────────────
  let summary: string;
  if (isAiEnabled() && predictions.length > 0) {
    summary = await generateTriageSummary(predictions, threshold, forecastMinutes) ??
      buildTemplateSummary(alreadyHigh.length, atRisk.length, healthy.length, forecastMinutes);
  } else {
    summary = buildTemplateSummary(alreadyHigh.length, atRisk.length, healthy.length, forecastMinutes);
  }

  return NextResponse.json({
    ok:            true,
    predictions,
    summary,
    stats: {
      total:        predictions.length,
      atRisk:       atRisk.length,
      alreadyHigh:  alreadyHigh.length,
      healthy:      healthy.length,
    },
    threshold,
    forecastMinutes,
    evaluatedAt:   new Date().toISOString(),
  });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function buildTemplateSummary(
  alreadyHigh: number, atRisk: number, healthy: number, forecastMinutes: number
): string {
  if (alreadyHigh + atRisk === 0) {
    return `All ${healthy} instance(s) are within safe CPU thresholds — no action required.`;
  }
  const parts: string[] = [];
  if (alreadyHigh > 0) parts.push(`${alreadyHigh} instance(s) already breaching threshold`);
  if (atRisk > 0)      parts.push(`${atRisk} instance(s) predicted to breach within ${forecastMinutes} minutes`);
  return `⚠️ ${parts.join(", ")}. Proactive scale-out or remediation is recommended.`;
}

async function generateTriageSummary(
  predictions: PredictionResult[],
  threshold: number,
  forecastMinutes: number
): Promise<string | null> {
  try {
    const top = predictions.slice(0, 8).map(p =>
      `${p.instanceName} (${p.instanceId}): current ${p.currentCpuPct}% → forecast ${p.forecastCpuPct}% in ${forecastMinutes}min [confidence: ${p.confidence}%]`
    ).join("\n");

    const prompt = `You are a cloud SRE. Based on this predictive CPU analysis, write a 2-sentence triage brief for the on-call engineer. Mention the highest-risk instance by name and recommend the most appropriate action.

Threshold: ${threshold}% CPU
Forecast window: ${forecastMinutes} minutes

Instances (sorted by risk):
${top}`;

    const res = await getOpenAI().chat.completions.create({
      model: CHAT_MODEL,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.2,
      max_tokens: 150,
    });

    return res.choices[0].message.content?.trim() ?? null;
  } catch (err) {
    console.error("[generateTriageSummary] LLM failed:", (err as Error).message);
    return null;
  }
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface PredictionResult {
  instanceId:      string;
  instanceName:    string;
  currentCpuPct:   number;
  forecastCpuPct:  number;
  threshold:       number;
  forecastMinutes: number;
  slope:           number;
  confidence:      number;
  riskScore:       number;
  willBreach:      boolean;
  alreadyBreached: boolean;
  recommendation:  string;
  dataPoints:      number;
}
