import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { decrypt } from "@/lib/crypto";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = (session.user as { id: string }).id;

  try {
    const body = await req.json();
    let serviceAccountKey: Record<string, string>;
    let projectId: string;

    if (body.accountId) {
      const account = await prisma.cloudAccount.findFirst({ where: { id: body.accountId, userId } });
      if (!account) return NextResponse.json({ ok: false, error: "Account not found" }, { status: 404 });
      if (account.provider !== "gcp") return NextResponse.json({ ok: false, error: "Account is not GCP" }, { status: 400 });
      const raw = decrypt(account.credsEncrypted);
      const c: { serviceAccountKey: Record<string, string>; projectId: string } =
        typeof raw === "string" ? JSON.parse(raw) : raw;
      serviceAccountKey = typeof c.serviceAccountKey === "string"
        ? JSON.parse(c.serviceAccountKey) : c.serviceAccountKey;
      projectId = c.projectId || body.projectId;
    } else {
      serviceAccountKey = typeof body.serviceAccountKey === "string"
        ? JSON.parse(body.serviceAccountKey) : body.serviceAccountKey;
      projectId = body.projectId;
      if (!serviceAccountKey || !projectId) {
        return NextResponse.json({ error: "accountId or serviceAccountKey+projectId required" }, { status: 400 });
      }
    }

    const { GoogleAuth } = await import("google-auth-library");
    const auth = new GoogleAuth({
      credentials: serviceAccountKey,
      scopes: ["https://www.googleapis.com/auth/cloud-platform"],
    });
    const client = await auth.getClient();
    const token  = await client.getAccessToken();
    const accessToken = typeof token === "string" ? token : token?.token ?? "";

    const baseUrl = "https://container.googleapis.com/v1";

    // List all clusters in the project across all zones
    const listRes = await fetch(
      `${baseUrl}/projects/${projectId}/locations/-/clusters`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!listRes.ok) {
      const err = await listRes.text();
      return NextResponse.json({ ok: false, error: `GKE API error: ${err}` }, { status: listRes.status });
    }
    const listData = await listRes.json();
    const rawClusters: Record<string, unknown>[] = listData.clusters ?? [];

    const clusters = rawClusters.map((c) => {
      const nodePools = (c.nodePools as Record<string, unknown>[] | undefined) ?? [];
      const totalNodes = nodePools.reduce((sum: number, np) => {
        const cfg = np.initialNodeCount as number | undefined;
        const autoscaling = np.autoscaling as Record<string, unknown> | undefined;
        return sum + (autoscaling?.totalMinNodeCount as number ?? cfg ?? 0);
      }, 0);

      return {
        name:            c.name as string,
        location:        c.location as string,
        status:          c.status as string,
        kubernetesVersion: c.currentMasterVersion as string ?? "",
        nodeVersion:     c.currentNodeVersion as string ?? "",
        endpoint:        c.endpoint as string ?? "",
        nodeCount:       totalNodes,
        nodePools:       nodePools.map((np) => ({
          name:          np.name as string,
          status:        np.status as string,
          machineType:   ((np.config as Record<string, unknown>)?.machineType as string) ?? "",
          diskSizeGb:    ((np.config as Record<string, unknown>)?.diskSizeGb as number) ?? 0,
          nodeCount:     np.initialNodeCount as number ?? 0,
          autoscaling: {
            enabled:      ((np.autoscaling as Record<string, unknown>)?.enabled as boolean) ?? false,
            minNodeCount: ((np.autoscaling as Record<string, unknown>)?.totalMinNodeCount as number) ?? 0,
            maxNodeCount: ((np.autoscaling as Record<string, unknown>)?.totalMaxNodeCount as number) ?? 0,
          },
          oauthScopes: ((np.config as Record<string, unknown>)?.oauthScopes as string[]) ?? [],
        })),
        network:         c.network as string ?? "",
        subnetwork:      c.subnetwork as string ?? "",
        loggingService:  c.loggingService as string ?? "",
        monitoringService: c.monitoringService as string ?? "",
        autopilot:       ((c.autopilot as Record<string, unknown>)?.enabled as boolean) ?? false,
        privateCluster:  ((c.privateClusterConfig as Record<string, unknown>)?.enablePrivateNodes as boolean) ?? false,
        workloadIdentity: !!(c.workloadIdentityConfig),
        createTime:      c.createTime as string ?? "",
      };
    });

    const total   = clusters.length;
    const running = clusters.filter(c => c.status === "RUNNING").length;
    const nodes   = clusters.reduce((s, c) => s + c.nodeCount, 0);

    return NextResponse.json({ ok: true, clusters, summary: { total, running, degraded: total - running, totalNodes: nodes } });
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
