import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ClientSecretCredential } from "@azure/identity";
import { ResourceManagementClient } from "@azure/arm-resources";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  try {
    const { clientId, clientSecret, tenantId, subscriptionId } = await req.json();

    if (!clientId || !clientSecret || !tenantId || !subscriptionId) {
      return NextResponse.json(
        { error: "clientId, clientSecret, tenantId and subscriptionId are required" },
        { status: 400 }
      );
    }

    const credential = new ClientSecretCredential(tenantId, clientId, clientSecret);
    const client = new ResourceManagementClient(credential, subscriptionId);

    // Attempt to list resource groups as a lightweight validation
    const groups: { name: string; location: string; tags?: Record<string, string> }[] = [];
    for await (const rg of client.resourceGroups.list()) {
      groups.push({ name: rg.name ?? "", location: rg.location, tags: rg.tags as Record<string, string> | undefined });
      if (groups.length >= 20) break;
    }

    return NextResponse.json({
      ok: true,
      subscriptionId,
      tenantId,
      resourceGroups: groups,
      resourceGroupCount: groups.length,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 401 });
  }
}
