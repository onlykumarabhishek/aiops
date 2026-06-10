import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { slackWebhookUrl, teamsWebhookUrl, channel } = await req.json();

    const testAlert = {
      title: "✅ Expleo Platform — Test Alert",
      message: "This is a test notification from Expleo Cloud Platform. Your webhook integration is working correctly.",
      severity: "info" as const,
      provider: "Expleo Platform",
      resource: "Alert System",
      timestamp: new Date().toISOString(),
    };

    const res = await fetch(new URL("/api/alerts/send", req.url).toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slackWebhookUrl, teamsWebhookUrl, alert: testAlert }),
    });

    return NextResponse.json(await res.json());
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
