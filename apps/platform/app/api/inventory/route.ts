import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import {
  EC2Client,
  DescribeInstancesCommand,
  DescribeVolumesCommand,
  DescribeAddressesCommand,
  DescribeVpcsCommand,
} from "@aws-sdk/client-ec2";
import { S3Client, ListBucketsCommand } from "@aws-sdk/client-s3";
import { RDSClient, DescribeDBInstancesCommand } from "@aws-sdk/client-rds";
import { LambdaClient, ListFunctionsCommand } from "@aws-sdk/client-lambda";

export const dynamic = "force-dynamic";

interface InventoryItem {
  id:           string;
  name:         string;
  type:         string;
  provider:     string;
  accountName:  string;
  accountId:    string;
  region:       string;
  status:       string;
  tags:         Record<string, string>;
  metadata:     Record<string, unknown>;
  discoveredAt: string;
}

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = (session.user as { id: string }).id;

  const { searchParams } = new URL(req.url);
  const provider = searchParams.get("provider");
  const type     = searchParams.get("type");
  const refresh  = searchParams.get("refresh") === "true";

  const whereAcc: Record<string, unknown> = { userId, status: "active" };
  if (provider) whereAcc.provider = provider;

  const accounts = await prisma.cloudAccount.findMany({ where: whereAcc });

  // If not refreshing, return cached resourcesJson
  if (!refresh) {
    const items: InventoryItem[] = [];
    for (const acc of accounts) {
      try {
        const resources = JSON.parse(acc.resourcesJson || "{}");
        const liveData  = JSON.parse(acc.liveDataJson  || "{}");
        const ec2s = liveData.ec2 ?? resources.ec2 ?? [];
        const s3s  = resources.s3  ?? [];
        const rdss = resources.rds ?? [];

        for (const i of ec2s) {
          items.push({ id: i.id ?? i.instanceId, name: i.name ?? i.id, type: "EC2 Instance", provider: acc.provider, accountName: acc.name, accountId: acc.id, region: acc.region, status: i.state ?? "unknown", tags: i.tags ?? {}, metadata: i, discoveredAt: acc.lastSync || acc.updatedAt.toISOString() });
        }
        for (const b of s3s) {
          items.push({ id: b.name ?? b.id, name: b.name ?? b.id, type: "S3 Bucket", provider: acc.provider, accountName: acc.name, accountId: acc.id, region: "global", status: "active", tags: {}, metadata: b, discoveredAt: acc.lastSync || acc.updatedAt.toISOString() });
        }
        for (const d of rdss) {
          items.push({ id: d.id ?? d.dbInstanceIdentifier, name: d.id ?? d.dbInstanceIdentifier, type: "RDS Instance", provider: acc.provider, accountName: acc.name, accountId: acc.id, region: acc.region, status: d.status ?? "unknown", tags: {}, metadata: d, discoveredAt: acc.lastSync || acc.updatedAt.toISOString() });
        }
      } catch {}
    }

    if (type) return NextResponse.json({ ok: true, items: items.filter(i => i.type === type), total: items.length });
    return NextResponse.json({ ok: true, items, total: items.length, summary: buildSummary(items) });
  }

  // Live refresh — fetch from cloud providers
  const items: InventoryItem[] = [];
  const now = new Date().toISOString();

  for (const acc of accounts) {
    let creds: Record<string, string>;
    try {
      const raw = decrypt(acc.credsEncrypted);
      creds = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch { continue; }

    if (acc.provider === "aws") {
      const region = acc.region || "us-east-1";
      const ec2    = new EC2Client({ region, credentials: creds as { accessKeyId: string; secretAccessKey: string } });
      const s3     = new S3Client({ region: "us-east-1", credentials: creds as { accessKeyId: string; secretAccessKey: string } });
      const rds    = new RDSClient({ region, credentials: creds as { accessKeyId: string; secretAccessKey: string } });
      const lambda = new LambdaClient({ region, credentials: creds as { accessKeyId: string; secretAccessKey: string } });

      // EC2
      try {
        const res = await ec2.send(new DescribeInstancesCommand({ MaxResults: 100 }));
        for (const r of res.Reservations ?? []) {
          for (const i of r.Instances ?? []) {
            if (i.State?.Name === "terminated") continue;
            const tags: Record<string, string> = {};
            for (const t of i.Tags ?? []) if (t.Key) tags[t.Key] = t.Value ?? "";
            items.push({ id: i.InstanceId!, name: tags.Name ?? i.InstanceId!, type: "EC2 Instance", provider: "aws", accountName: acc.name, accountId: acc.id, region, status: i.State?.Name ?? "unknown", tags, metadata: { instanceType: i.InstanceType, publicIp: i.PublicIpAddress, privateIp: i.PrivateIpAddress, az: i.Placement?.AvailabilityZone }, discoveredAt: now });
          }
        }
      } catch {}

      // EBS Volumes
      try {
        const res = await ec2.send(new DescribeVolumesCommand({}));
        for (const v of res.Volumes ?? []) {
          const tags: Record<string, string> = {};
          for (const t of v.Tags ?? []) if (t.Key) tags[t.Key] = t.Value ?? "";
          items.push({ id: v.VolumeId!, name: tags.Name ?? v.VolumeId!, type: "EBS Volume", provider: "aws", accountName: acc.name, accountId: acc.id, region, status: v.State ?? "unknown", tags, metadata: { sizeGb: v.Size, volumeType: v.VolumeType, encrypted: v.Encrypted, attachments: v.Attachments?.length ?? 0 }, discoveredAt: now });
        }
      } catch {}

      // S3
      try {
        const res = await s3.send(new ListBucketsCommand({}));
        for (const b of res.Buckets ?? []) {
          items.push({ id: `s3://${b.Name}`, name: b.Name!, type: "S3 Bucket", provider: "aws", accountName: acc.name, accountId: acc.id, region: "global", status: "active", tags: {}, metadata: { createdAt: b.CreationDate }, discoveredAt: now });
        }
      } catch {}

      // RDS
      try {
        const res = await rds.send(new DescribeDBInstancesCommand({}));
        for (const db of res.DBInstances ?? []) {
          items.push({ id: db.DBInstanceIdentifier!, name: db.DBInstanceIdentifier!, type: "RDS Instance", provider: "aws", accountName: acc.name, accountId: acc.id, region, status: db.DBInstanceStatus ?? "unknown", tags: {}, metadata: { engine: db.Engine, engineVersion: db.EngineVersion, instanceClass: db.DBInstanceClass, multiAZ: db.MultiAZ, storage: db.AllocatedStorage }, discoveredAt: now });
        }
      } catch {}

      // Lambda
      try {
        const res = await lambda.send(new ListFunctionsCommand({ MaxItems: 50 }));
        for (const fn of res.Functions ?? []) {
          items.push({ id: fn.FunctionArn!, name: fn.FunctionName!, type: "Lambda Function", provider: "aws", accountName: acc.name, accountId: acc.id, region, status: "active", tags: {}, metadata: { runtime: fn.Runtime, memoryMb: fn.MemorySize, timeoutSec: fn.Timeout, lastModified: fn.LastModified }, discoveredAt: now });
        }
      } catch {}

      // VPCs
      try {
        const res = await ec2.send(new DescribeVpcsCommand({}));
        for (const v of res.Vpcs ?? []) {
          const tags: Record<string, string> = {};
          for (const t of v.Tags ?? []) if (t.Key) tags[t.Key] = t.Value ?? "";
          items.push({ id: v.VpcId!, name: tags.Name ?? v.VpcId!, type: "VPC", provider: "aws", accountName: acc.name, accountId: acc.id, region, status: v.State ?? "available", tags, metadata: { cidr: v.CidrBlock, isDefault: v.IsDefault }, discoveredAt: now });
        }
      } catch {}

      // Elastic IPs
      try {
        const res = await ec2.send(new DescribeAddressesCommand({}));
        for (const addr of res.Addresses ?? []) {
          items.push({ id: addr.AllocationId ?? addr.PublicIp!, name: addr.PublicIp!, type: "Elastic IP", provider: "aws", accountName: acc.name, accountId: acc.id, region, status: addr.InstanceId ? "in-use" : "available", tags: {}, metadata: { publicIp: addr.PublicIp, instanceId: addr.InstanceId }, discoveredAt: now });
        }
      } catch {}
    }

    if (acc.provider === "azure") {
      try {
        const { ClientSecretCredential } = await import("@azure/identity");
        const { ResourceManagementClient } = await import("@azure/arm-resources");
        const { ComputeManagementClient } = await import("@azure/arm-compute");
        const credential = new ClientSecretCredential(creds.tenantId, creds.clientId, creds.clientSecret);
        const resMgmt    = new ResourceManagementClient(credential, creds.subscriptionId);
        const compute    = new ComputeManagementClient(credential, creds.subscriptionId);

        for await (const res of resMgmt.resources.list()) {
          const resType = res.type ?? "Resource";
          items.push({ id: res.id ?? res.name ?? "", name: res.name ?? "", type: resType.split("/").pop() ?? resType, provider: "azure", accountName: acc.name, accountId: acc.id, region: res.location ?? "", status: res.provisioningState ?? "unknown", tags: (res.tags ?? {}) as Record<string, string>, metadata: { kind: res.kind, sku: res.sku }, discoveredAt: now });
        }

        for await (const vm of compute.virtualMachines.listAll()) {
          const existing = items.find(i => i.id === vm.id);
          if (existing) { existing.metadata = { ...existing.metadata, vmSize: vm.hardwareProfile?.vmSize }; }
        }
      } catch {}
    }

    if (acc.provider === "gcp") {
      try {
        const { GoogleAuth } = await import("google-auth-library").catch(() => ({ GoogleAuth: null as unknown as typeof import("google-auth-library").GoogleAuth }));
        if (GoogleAuth) {
          const keyObj = typeof creds.serviceAccountKey === "string" ? JSON.parse(creds.serviceAccountKey) : creds.serviceAccountKey;
          const auth   = new GoogleAuth({ credentials: keyObj, scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
          const client = await auth.getClient();
          const token  = (await client.getAccessToken()).token;

          // List compute instances
          const resp = await fetch(
            `https://compute.googleapis.com/compute/v1/projects/${creds.projectId}/aggregated/instances`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (resp.ok) {
            const data = await resp.json();
            for (const [, zoneData] of Object.entries(data.items ?? {})) {
              for (const i of (zoneData as { instances?: { id?: string; name?: string; status?: string; machineType?: string; zone?: string; labels?: Record<string, string> }[] }).instances ?? []) {
                items.push({ id: i.id ?? i.name ?? "", name: i.name ?? "", type: "Compute Instance", provider: "gcp", accountName: acc.name, accountId: acc.id, region: (i.zone ?? "").split("/").pop() ?? "", status: (i.status ?? "").toLowerCase(), tags: i.labels ?? {}, metadata: { machineType: (i.machineType ?? "").split("/").pop() }, discoveredAt: now });
              }
            }
          }
        }
      } catch {}
    }
  }

  const filtered = type ? items.filter(i => i.type === type) : items;
  return NextResponse.json({ ok: true, items: filtered, total: items.length, summary: buildSummary(items) });
}

function buildSummary(items: InventoryItem[]) {
  const byProvider: Record<string, number> = {};
  const byType:     Record<string, number> = {};
  const byStatus:   Record<string, number> = {};
  for (const i of items) {
    byProvider[i.provider] = (byProvider[i.provider] ?? 0) + 1;
    byType[i.type]         = (byType[i.type]         ?? 0) + 1;
    byStatus[i.status]     = (byStatus[i.status]     ?? 0) + 1;
  }
  return { total: items.length, byProvider, byType, byStatus };
}
