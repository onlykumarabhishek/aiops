import { NextRequest, NextResponse } from "next/server";
import { ClientSecretCredential } from "@azure/identity";
import { ComputeManagementClient } from "@azure/arm-compute";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { clientId, clientSecret, tenantId, subscriptionId, action, params } = await req.json();

    if (!clientId || !clientSecret || !tenantId || !subscriptionId || !action) {
      return NextResponse.json({ error: "Missing credentials or action" }, { status: 400 });
    }

    const credential = new ClientSecretCredential(tenantId, clientId, clientSecret);
    const compute = new ComputeManagementClient(credential, subscriptionId);
    const { resourceGroup, vmName } = params;

    switch (action) {
      case "vm:start": {
        await compute.virtualMachines.beginStartAndWait(resourceGroup, vmName);
        return NextResponse.json({ ok: true, state: "running" });
      }
      case "vm:stop": {
        await compute.virtualMachines.beginDeallocateAndWait(resourceGroup, vmName);
        return NextResponse.json({ ok: true, state: "deallocated" });
      }
      case "vm:restart": {
        await compute.virtualMachines.beginRestartAndWait(resourceGroup, vmName);
        return NextResponse.json({ ok: true, state: "running" });
      }
      case "vm:delete": {
        await compute.virtualMachines.beginDeleteAndWait(resourceGroup, vmName);
        return NextResponse.json({ ok: true });
      }
      case "vm:status": {
        const view = await compute.virtualMachines.instanceView(resourceGroup, vmName);
        return NextResponse.json({ ok: true, statuses: view.statuses });
      }
      default:
        return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
    }
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
