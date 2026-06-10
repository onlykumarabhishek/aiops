import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ClientSecretCredential } from "@azure/identity";
import { ComputeManagementClient } from "@azure/arm-compute";
import { StorageManagementClient } from "@azure/arm-storage";
import { ResourceManagementClient } from "@azure/arm-resources";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  try {
    const { clientId, clientSecret, tenantId, subscriptionId } = await req.json();

    if (!clientId || !clientSecret || !tenantId || !subscriptionId) {
      return NextResponse.json({ error: "Missing credentials" }, { status: 400 });
    }

    const credential = new ClientSecretCredential(tenantId, clientId, clientSecret);

    const [vmsResult, storageResult, rgResult] = await Promise.allSettled([
      // Virtual Machines
      (async () => {
        const compute = new ComputeManagementClient(credential, subscriptionId);
        const vms: unknown[] = [];
        for await (const vm of compute.virtualMachines.listAll()) {
          vms.push({
            id: vm.id,
            name: vm.name,
            location: vm.location,
            vmSize: vm.hardwareProfile?.vmSize,
            osType: vm.storageProfile?.osDisk?.osType,
            provisioningState: vm.provisioningState,
          });
          if (vms.length >= 100) break;
        }
        return vms;
      })(),

      // Storage Accounts
      (async () => {
        const storage = new StorageManagementClient(credential, subscriptionId);
        const accounts: unknown[] = [];
        for await (const acc of storage.storageAccounts.list()) {
          accounts.push({
            id: acc.id,
            name: acc.name,
            location: acc.location,
            kind: acc.kind,
            sku: acc.sku?.name,
            provisioningState: acc.provisioningState,
          });
          if (accounts.length >= 50) break;
        }
        return accounts;
      })(),

      // Resource Groups
      (async () => {
        const rm = new ResourceManagementClient(credential, subscriptionId);
        const groups: unknown[] = [];
        for await (const rg of rm.resourceGroups.list()) {
          groups.push({ name: rg.name, location: rg.location, provisioningState: rg.properties?.provisioningState });
          if (groups.length >= 50) break;
        }
        return groups;
      })(),
    ]);

    const extract = (r: PromiseSettledResult<unknown>) =>
      r.status === "fulfilled" ? r.value : { error: (r.reason as Error)?.message };

    const vms = vmsResult.status === "fulfilled" ? (vmsResult.value as unknown[]) : [];
    const storageAccounts = storageResult.status === "fulfilled" ? (storageResult.value as unknown[]) : [];
    const resourceGroups = rgResult.status === "fulfilled" ? (rgResult.value as unknown[]) : [];

    return NextResponse.json({
      ok: true,
      virtualMachines: extract(vmsResult),
      storageAccounts: extract(storageResult),
      resourceGroups: extract(rgResult),
      summary: {
        compute: vms.length,
        storage: storageAccounts.length,
        network: resourceGroups.length,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
