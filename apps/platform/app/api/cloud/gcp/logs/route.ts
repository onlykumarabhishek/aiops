import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { gcpAccessToken, gcpPost, parseServiceAccountKey } from "@/lib/gcp-rest";

export const dynamic = "force-dynamic";

// POST /api/cloud/gcp/logs — Cloud Logging entries (parity with AWS/Azure logs).
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  try {
    const { serviceAccountKey, projectId, filter, pageSize = 50 } = await req.json();
    if (!serviceAccountKey || !projectId) return NextResponse.json({ error: "Missing credentials" }, { status: 400 });

    const token = await gcpAccessToken(parseServiceAccountKey(serviceAccountKey), ["https://www.googleapis.com/auth/logging.read"]);
    const data = await gcpPost<{ entries?: Array<Record<string, unknown>> }>(
      "https://logging.googleapis.com/v2/entries:list",
      token,
      {
        resourceNames: [`projects/${projectId}`],
        orderBy: "timestamp desc",
        pageSize: Math.min(pageSize, 200),
        ...(filter ? { filter } : {}),
      }
    );

    const entries = (data.entries ?? []).map(e => ({
      timestamp: e.timestamp,
      severity: e.severity ?? "DEFAULT",
      logName: e.logName,
      resource: (e.resource as { type?: string })?.type,
      message: (e.textPayload as string) ?? (e.jsonPayload as Record<string, unknown>)?.message ?? "",
    }));

    return NextResponse.json({ ok: true, count: entries.length, entries });
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : "Unknown error" }, { status: 500 });
  }
}
