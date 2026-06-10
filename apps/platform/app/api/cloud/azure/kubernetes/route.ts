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
    let clientId: string, clientSecret: string, tenantId: string, subscriptionId: string;

    if (body.accountId) {
      const account = await prisma.cloudAccount.findFirst({ where: { id: body.accountId, userId } });
      if (!account) return NextResponse.json({ ok: false, error: "Account not found" }, { status: 404 });
      const raw = decrypt(account.credsEncrypted);
      const c: { clientId: string; clientSecret: string; tenantId: string; subscriptionId: string } = typeof raw === "string" ? JSON.parse(raw) : raw;
      clientId = c.clientId; clientSecret = c.clientSecret; tenantId = c.tenantId; subscriptionId = c.subscriptionId;
    } else {
      clientId = body.clientId; clientSecret = body.clientSecret; tenantId = body.tenantId; subscriptionId = body.subscriptionId;
      if (!clientId || !clientSecret || !tenantId || !subscriptionId) {
        return NextResponse.json({ error: "accountId or credentials required" }, { status: 400 });
      }
    }

    const { ClientSecretCredential } = await import("@azure/identity");
    const { ContainerServiceClient } = await import("@azure/arm-containerservice");

    const credential = new ClientSecretCredential(tenantId, clientId, clientSecret);
    const client     = new ContainerServiceClient(credential, subscriptionId);

    const clusters: {
      name: string;
      resourceGroup: string;
      location: string;
      kubernetesVersion: string;
      provisioningState: string;
      agentPools: { name: string; count: number; vmSize: string; osType: string; mode: string }[];
      networkProfile: { networkPlugin?: string; networkPolicy?: string };
      rbacEnabled: boolean;
      fqdn: string;
      nodeCount: number;
    }[] = [];

    for await (const cluster of client.managedClusters.list()) {
      const agentPools = (cluster.agentPoolProfiles ?? []).map(p => ({
        name:  p.name ?? "",
        count: p.count ?? 0,
        vmSize: p.vmSize ?? "",
        osType: p.osType ?? "Linux",
        mode:   p.mode ?? "System",
      }));

      clusters.push({
        name:               cluster.name ?? "",
        resourceGroup:      cluster.id?.split("/")[4] ?? "",
        location:           cluster.location ?? "",
        kubernetesVersion:  cluster.kubernetesVersion ?? "",
        provisioningState:  cluster.provisioningState ?? "Unknown",
        agentPools,
        networkProfile: {
          networkPlugin: cluster.networkProfile?.networkPlugin,
          networkPolicy: cluster.networkProfile?.networkPolicy,
        },
        rbacEnabled: cluster.enableRbac ?? false,
        fqdn:        cluster.fqdn ?? "",
        nodeCount:   agentPools.reduce((s, p) => s + p.count, 0),
      });
    }

    return NextResponse.json({
      ok: true,
      clusters,
      summary: {
        total:    clusters.length,
        running:  clusters.filter(c => c.provisioningState === "Succeeded").length,
        nodes:    clusters.reduce((s, c) => s + c.nodeCount, 0),
      },
    });
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
