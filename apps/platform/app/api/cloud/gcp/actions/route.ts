import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { rateLimitAsync, getRateLimitHeaders } from "@/lib/ratelimit";
import { z } from "zod";

export const dynamic = "force-dynamic";

const ActionsSchema = z.object({
  serviceAccountKey: z.union([z.string().min(1), z.record(z.string(), z.unknown())]),
  projectId:         z.string().min(1),
  zone:              z.string().default("us-central1-a"),
  action:            z.enum(["start", "stop", "reset", "describe", "list"]),
  instanceName:      z.string().optional(),
});

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = (session.user as { id: string }).id;

  const ip = req.headers.get("x-forwarded-for") ?? "unknown";
  const rl = await rateLimitAsync(`gcp-actions:${ip}`, 20, 60);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429, headers: getRateLimitHeaders(rl, 20) });
  }

  try {
    const body  = await req.json();
    const parse = ActionsSchema.safeParse(body);
    if (!parse.success) return NextResponse.json({ ok: false, error: parse.error.flatten() }, { status: 400 });
    const { serviceAccountKey, projectId, zone, action, instanceName } = parse.data;

    const keyObj = typeof serviceAccountKey === "string" ? JSON.parse(serviceAccountKey) : serviceAccountKey;

    const { GoogleAuth } = await import("google-auth-library").catch(() => ({ GoogleAuth: null as unknown as typeof import("google-auth-library").GoogleAuth }));
    if (!GoogleAuth) {
      return NextResponse.json({ ok: false, error: "google-auth-library not available" }, { status: 501 });
    }

    const auth   = new GoogleAuth({ credentials: keyObj, scopes: ["https://www.googleapis.com/auth/compute"] });
    const client = await auth.getClient();
    const token  = (await client.getAccessToken()).token;
    const base   = `https://compute.googleapis.com/compute/v1/projects/${projectId}/zones/${zone}/instances`;

    if (action === "list") {
      const resp = await fetch(base, { headers: { Authorization: `Bearer ${token}` } });
      if (!resp.ok) throw new Error(await resp.text());
      const data = await resp.json();
      const instances = (data.items ?? []).map((i: {
        name?: string; status?: string; machineType?: string;
        networkInterfaces?: { networkIP?: string; accessConfigs?: { natIP?: string }[] }[];
        creationTimestamp?: string;
      }) => ({
        name:        i.name,
        status:      i.status,
        machineType: i.machineType?.split("/").pop(),
        internalIp:  i.networkInterfaces?.[0]?.networkIP,
        externalIp:  i.networkInterfaces?.[0]?.accessConfigs?.[0]?.natIP,
        created:     i.creationTimestamp,
      }));
      return NextResponse.json({ ok: true, instances });
    }

    if (!instanceName) return NextResponse.json({ ok: false, error: "instanceName required for this action" }, { status: 400 });

    if (action === "describe") {
      const resp = await fetch(`${base}/${instanceName}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!resp.ok) throw new Error(await resp.text());
      const data = await resp.json();
      return NextResponse.json({ ok: true, instance: data });
    }

    const actionMap: Record<string, string> = { start: "start", stop: "stop", reset: "reset" };
    const endpoint = `${base}/${instanceName}/${actionMap[action]}`;
    const resp = await fetch(endpoint, {
      method:  "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    });

    if (!resp.ok) throw new Error(await resp.text());
    const op = await resp.json();

    await writeAuditLog(req, {
      action:       `gcp.vm.${action}`,
      resourceType: "gcp-vm",
      resourceId:   `${projectId}/${zone}/${instanceName}`,
      outcome:      "success",
      metadata:     { projectId, zone, instanceName, action, operationId: op.name },
    });

    return NextResponse.json({ ok: true, operation: { id: op.name, status: op.status, targetLink: op.targetLink } });
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
