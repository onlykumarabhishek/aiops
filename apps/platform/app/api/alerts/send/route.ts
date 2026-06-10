import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { assertSafeUrl, SsrfError } from "@/lib/ssrf";

export const dynamic = "force-dynamic";

/** Validates a webhook URL against the SSRF guard, returning an error string if unsafe. */
async function guardWebhook(url: string): Promise<string | null> {
  try {
    await assertSafeUrl(url);
    return null;
  } catch (e) {
    return e instanceof SsrfError ? e.message : "Webhook URL rejected";
  }
}

export interface AlertPayload {
  title: string;
  message: string;
  severity: "critical" | "high" | "medium" | "low" | "info";
  provider?: string;
  resource?: string;
  region?: string;
  timestamp?: string;
  link?: string;
}

function severityEmoji(s: AlertPayload["severity"]) {
  return { critical: "🔴", high: "🟠", medium: "🟡", low: "🔵", info: "ℹ️" }[s];
}

function severityColor(s: AlertPayload["severity"]) {
  return { critical: 14495300, high: 15105570, medium: 16776960, low: 3447003, info: 5793266 }[s];
}

async function sendSlack(webhookUrl: string, alert: AlertPayload): Promise<{ ok: boolean; error?: string }> {
  const emoji = severityEmoji(alert.severity);
  const body = {
    blocks: [
      {
        type: "header",
        text: { type: "plain_text", text: `${emoji} ${alert.title}`, emoji: true },
      },
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: `*Severity:*\n${alert.severity.toUpperCase()}` },
          { type: "mrkdwn", text: `*Time:*\n${alert.timestamp ?? new Date().toISOString()}` },
          ...(alert.provider ? [{ type: "mrkdwn", text: `*Provider:*\n${alert.provider}` }] : []),
          ...(alert.resource ? [{ type: "mrkdwn", text: `*Resource:*\n${alert.resource}` }] : []),
          ...(alert.region   ? [{ type: "mrkdwn", text: `*Region:*\n${alert.region}` }] : []),
        ],
      },
      {
        type: "section",
        text: { type: "mrkdwn", text: alert.message },
      },
      ...(alert.link ? [{
        type: "actions",
        elements: [{ type: "button", text: { type: "plain_text", text: "View in Expleo Platform" }, url: alert.link, style: "primary" }],
      }] : []),
      {
        type: "context",
        elements: [{ type: "mrkdwn", text: "Sent by *Expleo Cloud Platform*" }],
      },
    ],
  };

  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text();
      return { ok: false, error: `Slack responded ${res.status}: ${text}` };
    }
    return { ok: true };
  } catch (e: unknown) {
    return { ok: false, error: (e as Error).message };
  }
}

async function sendTeams(webhookUrl: string, alert: AlertPayload): Promise<{ ok: boolean; error?: string }> {
  const color = { critical: "FF0000", high: "FF6600", medium: "FFCC00", low: "0078D4", info: "28A745" }[alert.severity];
  const emoji = severityEmoji(alert.severity);

  // Adaptive Card format for Teams
  const body = {
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        content: {
          $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
          type: "AdaptiveCard",
          version: "1.4",
          body: [
            {
              type: "Container",
              style: "emphasis",
              items: [
                {
                  type: "ColumnSet",
                  columns: [
                    {
                      type: "Column",
                      width: "stretch",
                      items: [
                        { type: "TextBlock", text: `${emoji} ${alert.title}`, weight: "Bolder", size: "Medium", wrap: true },
                        { type: "TextBlock", text: alert.message, wrap: true, color: "Default", spacing: "Small" },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              type: "FactSet",
              facts: [
                { title: "Severity", value: alert.severity.toUpperCase() },
                { title: "Time", value: alert.timestamp ?? new Date().toISOString() },
                ...(alert.provider ? [{ title: "Provider", value: alert.provider }] : []),
                ...(alert.resource ? [{ title: "Resource", value: alert.resource }] : []),
                ...(alert.region   ? [{ title: "Region",   value: alert.region   }] : []),
              ],
            },
          ],
          actions: alert.link ? [
            { type: "Action.OpenUrl", title: "View in Expleo Platform", url: alert.link },
          ] : [],
          msteams: { width: "Full" },
        },
      },
    ],
  };

  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text();
      return { ok: false, error: `Teams responded ${res.status}: ${text}` };
    }
    return { ok: true };
  } catch (e: unknown) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  try {
    const { slackWebhookUrl, teamsWebhookUrl, alert }: {
      slackWebhookUrl?: string;
      teamsWebhookUrl?: string;
      alert: AlertPayload;
    } = await req.json();

    if (!alert?.title || !alert?.message) {
      return NextResponse.json({ error: "alert.title and alert.message are required" }, { status: 400 });
    }

    const results: Record<string, { ok: boolean; error?: string }> = {};

    if (slackWebhookUrl) {
      const bad = await guardWebhook(slackWebhookUrl);
      results.slack = bad ? { ok: false, error: bad } : await sendSlack(slackWebhookUrl, alert);
    }
    if (teamsWebhookUrl) {
      const bad = await guardWebhook(teamsWebhookUrl);
      results.teams = bad ? { ok: false, error: bad } : await sendTeams(teamsWebhookUrl, alert);
    }
    if (!slackWebhookUrl && !teamsWebhookUrl) {
      return NextResponse.json({ error: "Provide slackWebhookUrl or teamsWebhookUrl" }, { status: 400 });
    }

    const anyOk = Object.values(results).some(r => r.ok);
    return NextResponse.json({ ok: anyOk, results });
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
