/**
 * lib/azure-services.ts
 * Centralised Azure service detection + live resource fetching.
 * All calls use dynamic imports and per-call timeouts so a single
 * failing service never blocks the rest.
 */

const TIMEOUT_MS = 10_000;

function withTimeout<T>(p: Promise<T>): Promise<T | null> {
  return Promise.race([
    p,
    new Promise<null>(res => setTimeout(() => res(null), TIMEOUT_MS)),
  ]);
}

// ── Shape helpers ──────────────────────────────────────────────────────────────
interface AzureVM        { id?: string; name?: string; location?: string; size?: string; state?: string }
interface AzureStorage   { id?: string; name?: string; location?: string; kind?: string; sku?: string }
interface AzureRG        { id?: string; name?: string; location?: string; state?: string }
interface AzureAKS       { id?: string; name?: string; location?: string; state?: string; k8sVersion?: string }
interface AzureFunction  { id?: string; name?: string; location?: string; state?: string; kind?: string }
interface AzureWebApp    { id?: string; name?: string; location?: string; state?: string; kind?: string }
interface AzureSQLServer { id?: string; name?: string; location?: string; state?: string }
interface AzureSQLDB     { id?: string; name?: string; serverName?: string; status?: string }
interface AzureCosmos    { id?: string; name?: string; location?: string; kind?: string }
interface AzureSBNS      { id?: string; name?: string; location?: string; sku?: string }
interface AzureKV        { id?: string; name?: string; location?: string }
interface AzureVNet      { id?: string; name?: string; location?: string; addressSpace?: string }

export interface AzureDetectionResult {
  services:  string[];
  summary:   { compute: number; storage: number; network: number; cost: string };
  liveData: {
    virtualMachines?: AzureVM[];
    storageAccounts?: AzureStorage[];
    resourceGroups?:  AzureRG[];
    aksClusters?:     AzureAKS[];
    functionApps?:    AzureFunction[];
    webApps?:         AzureWebApp[];
    sqlServers?:      AzureSQLServer[];
    sqlDatabases?:    AzureSQLDB[];
    cosmosAccounts?:  AzureCosmos[];
    serviceBusNS?:    AzureSBNS[];
    keyVaults?:       AzureKV[];
    virtualNetworks?: AzureVNet[];
  };
}

// ── Main detection function ────────────────────────────────────────────────────
export async function detectAzureServices(
  creds: { tenantId: string; clientId: string; clientSecret: string; subscriptionId: string }
): Promise<AzureDetectionResult> {
  const { ClientSecretCredential } = await import("@azure/identity");
  const credential = new ClientSecretCredential(creds.tenantId, creds.clientId, creds.clientSecret);
  const sub = creds.subscriptionId;

  // ── Dynamic client imports ─────────────────────────────────────────────────
  const [
    { ComputeManagementClient },
    { StorageManagementClient },
    { ResourceManagementClient },
    { ContainerServiceClient },
    { WebSiteManagementClient },
    { SqlManagementClient },
    { CosmosDBManagementClient },
    { ServiceBusManagementClient },
    { KeyVaultManagementClient },
    { NetworkManagementClient },
  ] = await Promise.all([
    import("@azure/arm-compute"),
    import("@azure/arm-storage"),
    import("@azure/arm-resources"),
    import("@azure/arm-containerservice"),
    import("@azure/arm-appservice"),
    import("@azure/arm-sql"),
    import("@azure/arm-cosmosdb"),
    import("@azure/arm-servicebus"),
    import("@azure/arm-keyvault"),
    import("@azure/arm-network"),
  ]);

  // ── Collectors ─────────────────────────────────────────────────────────────
  async function listVMs(): Promise<AzureVM[]> {
    const client = new ComputeManagementClient(credential, sub);
    const items: AzureVM[] = [];
    for await (const vm of client.virtualMachines.listAll()) {
      items.push({ id: vm.id, name: vm.name, location: vm.location,
        size: vm.hardwareProfile?.vmSize, state: vm.provisioningState });
      if (items.length >= 100) break;
    }
    return items;
  }

  async function listStorage(): Promise<AzureStorage[]> {
    const client = new StorageManagementClient(credential, sub);
    const items: AzureStorage[] = [];
    for await (const a of client.storageAccounts.list()) {
      items.push({ id: a.id, name: a.name, location: a.location,
        kind: a.kind, sku: a.sku?.name });
      if (items.length >= 100) break;
    }
    return items;
  }

  async function listRGs(): Promise<AzureRG[]> {
    const client = new ResourceManagementClient(credential, sub);
    const items: AzureRG[] = [];
    for await (const rg of client.resourceGroups.list()) {
      items.push({ id: rg.id, name: rg.name, location: rg.location,
        state: rg.properties?.provisioningState });
      if (items.length >= 100) break;
    }
    return items;
  }

  async function listAKS(): Promise<AzureAKS[]> {
    const client = new ContainerServiceClient(credential, sub);
    const items: AzureAKS[] = [];
    for await (const c of client.managedClusters.list()) {
      items.push({ id: c.id, name: c.name, location: c.location,
        state: c.provisioningState, k8sVersion: c.kubernetesVersion });
      if (items.length >= 50) break;
    }
    return items;
  }

  async function listApps(): Promise<{ functions: AzureFunction[]; webApps: AzureWebApp[] }> {
    const client = new WebSiteManagementClient(credential, sub);
    const funcs: AzureFunction[] = [];
    const webApps: AzureWebApp[] = [];
    for await (const app of client.webApps.list()) {
      const entry = { id: app.id, name: app.name, location: app.location,
        state: app.state, kind: app.kind };
      if (app.kind?.toLowerCase().includes("function")) funcs.push(entry);
      else webApps.push(entry);
      if (funcs.length + webApps.length >= 100) break;
    }
    return { functions: funcs, webApps };
  }

  async function listSQL(): Promise<{ servers: AzureSQLServer[]; databases: AzureSQLDB[] }> {
    const client = new SqlManagementClient(credential, sub);
    const servers: AzureSQLServer[] = [];
    for await (const s of client.servers.list()) {
      servers.push({ id: s.id, name: s.name, location: s.location, state: s.state });
      if (servers.length >= 50) break;
    }
    const databases: AzureSQLDB[] = [];
    for (const srv of servers) {
      const rgMatch = srv.id?.match(/resourceGroups\/([^/]+)/i);
      if (!rgMatch || !srv.name) continue;
      for await (const db of client.databases.listByServer(rgMatch[1], srv.name)) {
        databases.push({ id: db.id, name: db.name, serverName: srv.name,
          status: db.status });
        if (databases.length >= 100) break;
      }
      if (databases.length >= 100) break;
    }
    return { servers, databases };
  }

  async function listCosmos(): Promise<AzureCosmos[]> {
    const client = new CosmosDBManagementClient(credential, sub);
    const items: AzureCosmos[] = [];
    for await (const a of client.databaseAccounts.list()) {
      items.push({ id: a.id, name: a.name, location: a.location, kind: a.kind });
      if (items.length >= 50) break;
    }
    return items;
  }

  async function listServiceBus(): Promise<AzureSBNS[]> {
    const client = new ServiceBusManagementClient(credential, sub);
    const items: AzureSBNS[] = [];
    for await (const ns of client.namespaces.list()) {
      items.push({ id: ns.id, name: ns.name, location: ns.location, sku: ns.sku?.name });
      if (items.length >= 50) break;
    }
    return items;
  }

  async function listKeyVaults(): Promise<AzureKV[]> {
    const client = new KeyVaultManagementClient(credential, sub);
    const items: AzureKV[] = [];
    for await (const kv of client.vaults.listBySubscription()) {
      items.push({ id: kv.id, name: kv.name, location: kv.location });
      if (items.length >= 50) break;
    }
    return items;
  }

  async function listVNets(): Promise<AzureVNet[]> {
    const client = new NetworkManagementClient(credential, sub);
    const items: AzureVNet[] = [];
    for await (const vn of client.virtualNetworks.listAll()) {
      const cidr = vn.addressSpace?.addressPrefixes?.join(", ");
      items.push({ id: vn.id, name: vn.name, location: vn.location, addressSpace: cidr });
      if (items.length >= 50) break;
    }
    return items;
  }

  // ── Parallel fetch ─────────────────────────────────────────────────────────
  const [vmRes, storRes, rgRes, aksRes, appRes, sqlRes, cosmosRes, sbRes, kvRes, vnetRes] =
    await Promise.allSettled([
      withTimeout(listVMs()),
      withTimeout(listStorage()),
      withTimeout(listRGs()),
      withTimeout(listAKS()),
      withTimeout(listApps()),
      withTimeout(listSQL()),
      withTimeout(listCosmos()),
      withTimeout(listServiceBus()),
      withTimeout(listKeyVaults()),
      withTimeout(listVNets()),
    ]);

  const vms      = vmRes.status    === "fulfilled" && vmRes.value    ? vmRes.value    : [];
  const storage  = storRes.status  === "fulfilled" && storRes.value  ? storRes.value  : [];
  const rgs      = rgRes.status    === "fulfilled" && rgRes.value    ? rgRes.value    : [];
  const aks      = aksRes.status   === "fulfilled" && aksRes.value   ? aksRes.value   : [];
  const apps     = appRes.status   === "fulfilled" && appRes.value   ? appRes.value   : { functions: [], webApps: [] };
  const sql      = sqlRes.status   === "fulfilled" && sqlRes.value   ? sqlRes.value   : { servers: [], databases: [] };
  const cosmos   = cosmosRes.status === "fulfilled" && cosmosRes.value ? cosmosRes.value : [];
  const sb       = sbRes.status    === "fulfilled" && sbRes.value    ? sbRes.value    : [];
  const kv       = kvRes.status    === "fulfilled" && kvRes.value    ? kvRes.value    : [];
  const vnets    = vnetRes.status  === "fulfilled" && vnetRes.value  ? vnetRes.value  : [];

  // ── Build services list ────────────────────────────────────────────────────
  const services: string[] = [];
  if (vms.length)              services.push("Virtual Machines");
  if (storage.length)          services.push("Blob Storage");
  if (rgs.length)              services.push("Resource Groups");
  if (aks.length)              services.push("Azure Kubernetes Service");
  if (apps.functions.length)   services.push("Azure Functions");
  if (apps.webApps.length)     services.push("App Service");
  if (sql.servers.length)      services.push("Azure SQL");
  if (cosmos.length)           services.push("Cosmos DB");
  if (sb.length)               services.push("Service Bus");
  if (kv.length)               services.push("Key Vault");
  if (vnets.length)            services.push("Virtual Network");

  const summary = {
    compute: vms.length + aks.length,
    storage: storage.length,
    network: vnets.length,
    cost:    "—",
  };

  return {
    services,
    summary,
    liveData: {
      virtualMachines: vms,
      storageAccounts: storage,
      resourceGroups:  rgs,
      aksClusters:     aks,
      functionApps:    apps.functions,
      webApps:         apps.webApps,
      sqlServers:      sql.servers,
      sqlDatabases:    sql.databases,
      cosmosAccounts:  cosmos,
      serviceBusNS:    sb,
      keyVaults:       kv,
      virtualNetworks: vnets,
    },
  };
}
