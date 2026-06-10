/**
 * lib/gcp-services.ts
 * Centralised GCP service detection + live resource fetching.
 * All calls use dynamic imports and per-call timeouts.
 */

const TIMEOUT_MS = 10_000;

function withTimeout<T>(p: Promise<T>): Promise<T | null> {
  return Promise.race([
    p,
    new Promise<null>(res => setTimeout(() => res(null), TIMEOUT_MS)),
  ]);
}

// ── Shape helpers ──────────────────────────────────────────────────────────────
interface GCPInstance  { id?: string; name?: string; zone?: string; machineType?: string; status?: string; ip?: string }
interface GCPBucket    { id?: string; name?: string; location?: string; storageClass?: string; created?: string }
interface GCPCluster   { name?: string; location?: string; status?: string; k8sVersion?: string; nodeCount?: number }
interface GCPTopic     { name?: string; shortName?: string }

export interface GCPDetectionResult {
  services: string[];
  summary:  { compute: number; storage: number; network: number; cost: string };
  liveData: {
    instances?:  GCPInstance[];
    buckets?:    GCPBucket[];
    gkeClusters?: GCPCluster[];
    pubsubTopics?: GCPTopic[];
    gcpProject?:  Record<string, unknown>;
  };
}

// ── Main detection function ────────────────────────────────────────────────────
export async function detectGcpServices(
  creds: { projectId: string; serviceAccountKey: string | Record<string, unknown> }
): Promise<GCPDetectionResult> {
  const keyJson: Record<string, unknown> =
    typeof creds.serviceAccountKey === "string"
      ? (JSON.parse(creds.serviceAccountKey) as Record<string, unknown>)
      : creds.serviceAccountKey;

  const projectId = creds.projectId;
  const auth = { credentials: keyJson, projectId };

  // ── Compute Engine instances ───────────────────────────────────────────────
  async function listInstances(): Promise<GCPInstance[]> {
    const { InstancesClient } = await import("@google-cloud/compute");
    const client = new InstancesClient(auth);
    const items: GCPInstance[] = [];
    for await (const [, zoneData] of client.aggregatedListAsync({ project: projectId })) {
      for (const inst of (zoneData as { instances?: unknown[] }).instances ?? []) {
        const i = inst as {
          id?: string | bigint; name?: string; zone?: string;
          machineType?: string; status?: string;
          networkInterfaces?: { networkIP?: string }[];
        };
        items.push({
          id: String(i.id ?? ""),
          name: i.name,
          zone: (i.zone ?? "").split("/").pop(),
          machineType: (i.machineType ?? "").split("/").pop(),
          status: i.status,
          ip: i.networkInterfaces?.[0]?.networkIP,
        });
        if (items.length >= 100) break;
      }
      if (items.length >= 100) break;
    }
    return items;
  }

  // ── Cloud Storage buckets ──────────────────────────────────────────────────
  async function listBuckets(): Promise<GCPBucket[]> {
    const { Storage } = await import("@google-cloud/storage");
    const client = new Storage(auth);
    const [buckets] = await client.getBuckets();
    return buckets.slice(0, 100).map(b => ({
      id:           b.id,
      name:         b.name,
      location:     b.metadata?.location as string | undefined,
      storageClass: b.metadata?.storageClass as string | undefined,
      created:      b.metadata?.timeCreated as string | undefined,
    }));
  }

  // ── GKE clusters ─────────────────────────────────────────────────────────
  async function listGKE(): Promise<GCPCluster[]> {
    const { ClusterManagerClient } = await import("@google-cloud/container");
    const client = new ClusterManagerClient(auth);
    const [resp] = await client.listClusters({ parent: `projects/${projectId}/locations/-` });
    return (resp.clusters ?? []).slice(0, 50).map(c => ({
      name:       c.name ?? undefined,
      location:   c.location ?? undefined,
      status:     c.status?.toString(),
      k8sVersion: c.currentMasterVersion ?? undefined,
      nodeCount:  c.currentNodeCount ?? undefined,
    }));
  }

  // ── Pub/Sub topics ────────────────────────────────────────────────────────
  async function listTopics(): Promise<GCPTopic[]> {
    const { PubSub } = await import("@google-cloud/pubsub");
    const client = new PubSub(auth);
    const [topics] = await client.getTopics();
    return topics.slice(0, 100).map(t => ({
      name:      t.name,
      shortName: t.name.split("/").pop(),
    }));
  }

  // ── GCP project info ───────────────────────────────────────────────────────
  async function getProject(): Promise<Record<string, unknown>> {
    const { ProjectsClient } = await import("@google-cloud/resource-manager");
    const client = new ProjectsClient(auth);
    const [proj] = await client.getProject({ name: `projects/${projectId}` });
    return { id: proj.projectId, displayName: proj.displayName, state: proj.state };
  }

  // ── Parallel fetch ─────────────────────────────────────────────────────────
  const [instRes, buckRes, gkeRes, topicRes, projRes] = await Promise.allSettled([
    withTimeout(listInstances()),
    withTimeout(listBuckets()),
    withTimeout(listGKE()),
    withTimeout(listTopics()),
    withTimeout(getProject()),
  ]);

  const instances    = instRes.status   === "fulfilled" && instRes.value   ? instRes.value   : [];
  const buckets      = buckRes.status   === "fulfilled" && buckRes.value   ? buckRes.value   : [];
  const gkeClusters  = gkeRes.status    === "fulfilled" && gkeRes.value    ? gkeRes.value    : [];
  const pubsubTopics = topicRes.status  === "fulfilled" && topicRes.value  ? topicRes.value  : [];
  const gcpProject   = projRes.status   === "fulfilled" && projRes.value   ? projRes.value   : {};

  // ── Build services list ────────────────────────────────────────────────────
  const services: string[] = [];
  if (instances.length)    services.push("Compute Engine");
  if (buckets.length)      services.push("Cloud Storage");
  if (gkeClusters.length)  services.push("Google Kubernetes Engine");
  if (pubsubTopics.length) services.push("Cloud Pub/Sub");
  if (gcpProject?.id)      services.push("Cloud IAM");

  const summary = {
    compute: instances.length + gkeClusters.length,
    storage: buckets.length,
    network: 0,
    cost:    "—",
  };

  return {
    services,
    summary,
    liveData: { instances, buckets, gkeClusters, pubsubTopics, gcpProject },
  };
}
