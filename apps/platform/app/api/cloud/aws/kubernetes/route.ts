import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import { EKSClient, ListClustersCommand, DescribeClusterCommand, ListNodegroupsCommand, DescribeNodegroupCommand } from "@aws-sdk/client-eks";
import { CloudWatchClient, GetMetricStatisticsCommand } from "@aws-sdk/client-cloudwatch";
import { cleanRegion } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const userId = (session.user as { id: string }).id;

  try {
    const body = await req.json();
    const { region: regionIn = "us-east-1" } = body;
    let accessKeyId: string, secretAccessKey: string, region = regionIn;

    if (body.accountId) {
      const account = await prisma.cloudAccount.findFirst({ where: { id: body.accountId, userId } });
      if (!account) return NextResponse.json({ ok: false, error: "Account not found" }, { status: 404 });
      const raw = decrypt(account.credsEncrypted);
      const c: { accessKeyId: string; secretAccessKey: string } = typeof raw === "string" ? JSON.parse(raw) : raw;
      accessKeyId = c.accessKeyId; secretAccessKey = c.secretAccessKey; region = cleanRegion(account.region || region);
    } else {
      accessKeyId = body.accessKeyId; secretAccessKey = body.secretAccessKey;
      if (!accessKeyId || !secretAccessKey) return NextResponse.json({ error: "accountId or credentials required" }, { status: 400 });
    }

    const creds = { accessKeyId, secretAccessKey };
    const eks = new EKSClient({ region, credentials: creds });
    const cw  = new CloudWatchClient({ region, credentials: creds });

    const clustersRes = await eks.send(new ListClustersCommand({}));
    const clusterNames = clustersRes.clusters ?? [];

    const clusters = await Promise.all(clusterNames.map(async (name) => {
      const detail = await eks.send(new DescribeClusterCommand({ name })).catch(() => null);
      const cluster = detail?.cluster;

      // Node groups
      const ngRes = await eks.send(new ListNodegroupsCommand({ clusterName: name })).catch(() => ({ nodegroups: [] }));
      const nodegroups = await Promise.all((ngRes.nodegroups ?? []).map(async (ngName) => {
        const ng = await eks.send(new DescribeNodegroupCommand({ clusterName: name, nodegroupName: ngName })).catch(() => null);
        return ng?.nodegroup ? {
          name:          ngName,
          status:        ng.nodegroup.status,
          instanceTypes: ng.nodegroup.instanceTypes,
          desiredSize:   ng.nodegroup.scalingConfig?.desiredSize,
          minSize:       ng.nodegroup.scalingConfig?.minSize,
          maxSize:       ng.nodegroup.scalingConfig?.maxSize,
          amiType:       ng.nodegroup.amiType,
        } : { name: ngName, status: "unknown" };
      }));

      // Cluster CPU and memory metrics from CloudWatch Container Insights
      let cpuUsage = 0;
      let memUsage = 0;
      try {
        const end   = new Date();
        const start = new Date(end.getTime() - 60 * 60 * 1000);
        const cpuRes = await cw.send(new GetMetricStatisticsCommand({
          Namespace:  "ContainerInsights",
          MetricName: "node_cpu_utilization",
          Dimensions: [{ Name: "ClusterName", Value: name }],
          StartTime:  start,
          EndTime:    end,
          Period:     3600,
          Statistics: ["Average"],
        }));
        cpuUsage = cpuRes.Datapoints?.[0]?.Average ?? 0;

        const memRes = await cw.send(new GetMetricStatisticsCommand({
          Namespace:  "ContainerInsights",
          MetricName: "node_memory_utilization",
          Dimensions: [{ Name: "ClusterName", Value: name }],
          StartTime:  start,
          EndTime:    end,
          Period:     3600,
          Statistics: ["Average"],
        }));
        memUsage = memRes.Datapoints?.[0]?.Average ?? 0;
      } catch {}

      return {
        name,
        status:          cluster?.status,
        version:         cluster?.version,
        endpoint:        cluster?.endpoint,
        roleArn:         cluster?.roleArn,
        vpcConfig:       cluster?.resourcesVpcConfig,
        loggingEnabled:  (cluster?.logging?.clusterLogging ?? []).some(l => l.enabled),
        secretsEncrypted: (cluster?.encryptionConfig ?? []).length > 0,
        nodegroups,
        metrics: {
          cpuUsagePct: Math.round(cpuUsage * 10) / 10,
          memUsagePct: Math.round(memUsage * 10) / 10,
        },
      };
    }));

    return NextResponse.json({
      ok:       true,
      region,
      clusters,
      summary: {
        total:   clusters.length,
        active:  clusters.filter(c => c.status === "ACTIVE").length,
        nodes:   clusters.reduce((s, c) => s + c.nodegroups.reduce((ns: number, ng: { desiredSize?: number }) => ns + (ng.desiredSize ?? 0), 0), 0),
      },
    });
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
