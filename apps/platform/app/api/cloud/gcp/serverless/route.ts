import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { gcpAccessToken, gcpGet, parseServiceAccountKey } from "@/lib/gcp-rest";

export const dynamic = "force-dynamic";

// POST /api/cloud/gcp/serverless — Cloud Functions (parity with AWS/Azure serverless).
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  try {
    const { serviceAccountKey, projectId } = await req.json();
    if (!serviceAccountKey || !projectId) return NextResponse.json({ error: "Missing credentials" }, { status: 400 });

    const token = await gcpAccessToken(parseServiceAccountKey(serviceAccountKey), ["https://www.googleapis.com/auth/cloud-platform.read-only"]);
    // "-" location wildcard lists functions across all regions.
    const url = `https://cloudfunctions.googleapis.com/v2/projects/${encodeURIComponent(projectId)}/locations/-/functions`;
    const data = await gcpGet<{ functions?: Array<Record<string, unknown>> }>(url, token);

    const functions = (data.functions ?? []).map(f => ({
      name: (f.name as string)?.split("/").pop(),
      state: f.state,
      environment: f.environment,
      updateTime: f.updateTime,
      runtime: (f.buildConfig as { runtime?: string })?.runtime,
      entryPoint: (f.buildConfig as { entryPoint?: string })?.entryPoint,
      uri: (f.serviceConfig as { uri?: string })?.uri,
    }));

    return NextResponse.json({ ok: true, count: functions.length, functions });
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : "Unknown error" }, { status: 500 });
  }
}
