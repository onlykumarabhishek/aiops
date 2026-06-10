import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ClientSecretCredential } from "@azure/identity";
import { ResourceManagementClient } from "@azure/arm-resources";
import { NetworkManagementClient } from "@azure/arm-network";
import { AuthorizationManagementClient } from "@azure/arm-authorization";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const logs: string[] = [];
  const log = (msg: string) => { logs.push(msg); };

  try {
    const {
      clientId, clientSecret, tenantId, subscriptionId,
      name, location = "East US", env = "production", cidr = "10.1.0.0/16",
    } = await req.json();

    if (!clientId || !clientSecret || !tenantId || !subscriptionId || !name) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const credential = new ClientSecretCredential(tenantId, clientId, clientSecret);
    const rm = new ResourceManagementClient(credential, subscriptionId);
    const network = new NetworkManagementClient(credential, subscriptionId);
    const auth = new AuthorizationManagementClient(credential, subscriptionId);
    const outputs: Record<string, string> = {};
    const tags = { environment: env, managedBy: "expleo-platform" };
    const rgName = `${name}-rg`;

    // 1. Resource Group
    log(`Creating Resource Group: ${rgName}...`);
    const rg = await rm.resourceGroups.createOrUpdate(rgName, { location, tags });
    outputs.resource_group = rg.name!;
    log(`✓ Resource Group created: ${rg.name}`);

    // 2. Network Security Group
    log("Creating Network Security Group...");
    const nsg = await network.networkSecurityGroups.beginCreateOrUpdateAndWait(rgName, `${name}-nsg`, {
      location,
      tags,
      securityRules: [
        {
          name: "AllowHTTPS",
          priority: 100, protocol: "Tcp", access: "Allow", direction: "Inbound",
          sourceAddressPrefix: "*", sourcePortRange: "*",
          destinationAddressPrefix: "*", destinationPortRange: "443",
        },
        {
          name: "AllowHTTP",
          priority: 110, protocol: "Tcp", access: "Allow", direction: "Inbound",
          sourceAddressPrefix: "*", sourcePortRange: "*",
          destinationAddressPrefix: "*", destinationPortRange: "80",
        },
        {
          name: "DenyAllInbound",
          priority: 4096, protocol: "*", access: "Deny", direction: "Inbound",
          sourceAddressPrefix: "*", sourcePortRange: "*",
          destinationAddressPrefix: "*", destinationPortRange: "*",
        },
      ],
    });
    outputs.nsg_id = nsg.id!;
    log(`✓ NSG created: ${nsg.name}`);

    // 3. Virtual Network + Subnets
    log("Creating Virtual Network...");
    const vnet = await network.virtualNetworks.beginCreateOrUpdateAndWait(rgName, `${name}-vnet`, {
      location,
      tags,
      addressSpace: { addressPrefixes: [cidr] },
      subnets: [
        {
          name: "public-subnet",
          addressPrefix: cidrSubnet(cidr, 8, 0),
          networkSecurityGroup: { id: nsg.id },
        },
        {
          name: "private-subnet",
          addressPrefix: cidrSubnet(cidr, 8, 10),
          networkSecurityGroup: { id: nsg.id },
        },
      ],
    });
    outputs.vnet_id = vnet.id!;
    outputs.public_subnet_id = vnet.subnets?.find(s => s.name === "public-subnet")?.id ?? "";
    outputs.private_subnet_id = vnet.subnets?.find(s => s.name === "private-subnet")?.id ?? "";
    log(`✓ VNet created: ${vnet.name}`);

    // 4. Role Assignment — Reader on Resource Group for the Service Principal
    log("Creating role assignment (Reader on Resource Group)...");
    try {
      const roleDefId = `/subscriptions/${subscriptionId}/providers/Microsoft.Authorization/roleDefinitions/acdd72a7-3385-48ef-bd42-f606fba81ae7`; // Reader
      await auth.roleAssignments.create(
        `/subscriptions/${subscriptionId}/resourceGroups/${rgName}`,
        crypto.randomUUID(),
        {
          roleDefinitionId: roleDefId,
          principalId: clientId,
          principalType: "ServicePrincipal",
        }
      );
      log("✓ Reader role assigned to Service Principal on Resource Group");
    } catch (roleErr: unknown) {
      // Role may already exist
      log(`⚠ Role assignment skipped: ${(roleErr as Error).message?.slice(0, 80)}`);
    }

    log("✓ Azure infrastructure bootstrap complete!");

    return NextResponse.json({ ok: true, logs, outputs });
  } catch (err: unknown) {
    const msg = (err as Error).message ?? "Unknown error";
    logs.push(`✗ Error: ${msg}`);
    return NextResponse.json({ ok: false, logs, error: msg }, { status: 500 });
  }
}

function cidrSubnet(base: string, newBits: number, netnum: number): string {
  const [ip, prefix] = base.split("/");
  const basePrefix = parseInt(prefix);
  const newPrefix = basePrefix + newBits;
  const parts = ip.split(".").map(Number);
  const ipInt = (parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3];
  const subnetSize = Math.pow(2, 32 - newPrefix);
  const newIpInt = ipInt + netnum * subnetSize;
  return `${(newIpInt >>> 24) & 255}.${(newIpInt >>> 16) & 255}.${(newIpInt >>> 8) & 255}.${newIpInt & 255}/${newPrefix}`;
}
