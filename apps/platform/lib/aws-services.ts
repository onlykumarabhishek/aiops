/**
 * Probe an AWS account for active services and fetch live resource data.
 * All API calls are parallel + allSettled so a single failure never blocks the rest.
 */
import type {
  DescribeInstancesCommandOutput,
  DescribeVpcsCommandOutput,
} from "@aws-sdk/client-ec2";
import type { ListBucketsCommandOutput }         from "@aws-sdk/client-s3";
import type { ListUsersCommandOutput }           from "@aws-sdk/client-iam";
import type { ListFunctionsCommandOutput }       from "@aws-sdk/client-lambda";
import type { DescribeDBInstancesCommandOutput } from "@aws-sdk/client-rds";
import type { ListTablesCommandOutput, DescribeTableCommandOutput } from "@aws-sdk/client-dynamodb";
import type { ListQueuesCommandOutput }          from "@aws-sdk/client-sqs";
import type { ListTopicsCommandOutput }          from "@aws-sdk/client-sns";
import type { ListClustersCommandOutput as EKSListOutput } from "@aws-sdk/client-eks";
import type {
  ListClustersCommandOutput as ECSListOutput,
  DescribeClustersCommandOutput,
} from "@aws-sdk/client-ecs";
import type { DescribeCacheClustersCommandOutput } from "@aws-sdk/client-elasticache";
import type { ListDistributionsCommandOutput }   from "@aws-sdk/client-cloudfront";
import type { ListHostedZonesCommandOutput }     from "@aws-sdk/client-route-53";

type AwsCreds = { accessKeyId: string; secretAccessKey: string };

export interface AwsLiveData {
  ec2:         EC2Instance[];
  s3:          S3Bucket[];
  lambda:      LambdaFn[];
  rds:         RdsDb[];
  dynamodb:    DynamoTable[];
  sqs:         SqsQueue[];
  sns:         SnsTopic[];
  eks:         EksCluster[];
  ecs:         EcsCluster[];
  elasticache: CacheCluster[];
  cloudfront:  CfDistribution[];
  route53:     HzRecord[];
  vpcs:        Vpc[];
  iam:         IamUser[];
  error?: string;
}

export interface AwsResourceSummary {
  compute: number;
  storage: number;
  network: number;
  cost: string;
}

export interface AwsDetectionResult {
  services: string[];
  liveData: AwsLiveData;
  summary:  AwsResourceSummary;
}

interface EC2Instance    { id?: string; name?: string; state?: string; type?: string; privateIp?: string; az?: string }
interface S3Bucket       { name?: string; creationDate?: string }
interface LambdaFn       { name?: string; runtime?: string; memory?: number; size?: number; modified?: string }
interface RdsDb          { id?: string; engine?: string; instanceClass?: string; status?: string; az?: string }
interface DynamoTable    { name?: string; status?: string; itemCount?: number }
interface SqsQueue       { url?: string; name?: string }
interface SnsTopic       { arn?: string; name?: string }
interface EksCluster     { name?: string; status?: string }
interface EcsCluster     { name?: string; arn?: string; status?: string; activeServices?: number; runningTasks?: number }
interface CacheCluster   { id?: string; engine?: string; status?: string; nodeType?: string }
interface CfDistribution { id?: string; domain?: string; status?: string; origins?: number }
interface HzRecord       { id?: string; name?: string; type?: string }
interface Vpc            { id?: string; cidr?: string; isDefault?: boolean; state?: string }
interface IamUser        { name?: string; id?: string }

const TIMEOUT_MS = 8_000;

function withTimeout<T>(p: Promise<T>): Promise<T | null> {
  return Promise.race([p, new Promise<null>(r => setTimeout(() => r(null), TIMEOUT_MS))]);
}

export async function detectAwsServices(region: string, creds: AwsCreds): Promise<AwsDetectionResult> {
  const r = region || "us-east-1";
  const c = { credentials: creds };

  const [
    ec2Mod, s3Mod, iamMod, lambdaMod, rdsMod,
    dynamoMod, sqsMod, snsMod, eksMod, ecsMod,
    elastiMod, cfMod, r53Mod,
  ] = await Promise.all([
    import("@aws-sdk/client-ec2"),
    import("@aws-sdk/client-s3"),
    import("@aws-sdk/client-iam"),
    import("@aws-sdk/client-lambda"),
    import("@aws-sdk/client-rds"),
    import("@aws-sdk/client-dynamodb"),
    import("@aws-sdk/client-sqs"),
    import("@aws-sdk/client-sns"),
    import("@aws-sdk/client-eks"),
    import("@aws-sdk/client-ecs"),
    import("@aws-sdk/client-elasticache"),
    import("@aws-sdk/client-cloudfront"),
    import("@aws-sdk/client-route-53"),
  ]);

  const ec2Client    = new ec2Mod.EC2Client({ region: r, ...c });
  const s3Client     = new s3Mod.S3Client({ region: "us-east-1", ...c });
  const iamClient    = new iamMod.IAMClient({ region: "us-east-1", ...c });
  const lambdaClient = new lambdaMod.LambdaClient({ region: r, ...c });
  const rdsClient    = new rdsMod.RDSClient({ region: r, ...c });
  const dynamoClient = new dynamoMod.DynamoDBClient({ region: r, ...c });
  const sqsClient    = new sqsMod.SQSClient({ region: r, ...c });
  const snsClient    = new snsMod.SNSClient({ region: r, ...c });
  const eksClient    = new eksMod.EKSClient({ region: r, ...c });
  const ecsClient    = new ecsMod.ECSClient({ region: r, ...c });
  const elastiClient = new elastiMod.ElastiCacheClient({ region: r, ...c });
  const cfClient     = new cfMod.CloudFrontClient({ region: "us-east-1", ...c });
  const r53Client    = new r53Mod.Route53Client({ region: "us-east-1", ...c });

  const [
    ec2Res, s3Res, iamRes, lambdaRes, rdsRes,
    dynamoRes, sqsRes, snsRes, eksRes, ecsRes,
    elastiRes, cfRes, r53Res, vpcsRes,
  ] = await Promise.allSettled([
    withTimeout<DescribeInstancesCommandOutput>(ec2Client.send(new ec2Mod.DescribeInstancesCommand({ MaxResults: 100 }))),
    withTimeout<ListBucketsCommandOutput>(s3Client.send(new s3Mod.ListBucketsCommand({}))),
    withTimeout<ListUsersCommandOutput>(iamClient.send(new iamMod.ListUsersCommand({ MaxItems: 50 }))),
    withTimeout<ListFunctionsCommandOutput>(lambdaClient.send(new lambdaMod.ListFunctionsCommand({ MaxItems: 50 }))),
    withTimeout<DescribeDBInstancesCommandOutput>(rdsClient.send(new rdsMod.DescribeDBInstancesCommand({}))),
    withTimeout<ListTablesCommandOutput>(dynamoClient.send(new dynamoMod.ListTablesCommand({ Limit: 50 }))),
    withTimeout<ListQueuesCommandOutput>(sqsClient.send(new sqsMod.ListQueuesCommand({ MaxResults: 50 }))),
    withTimeout<ListTopicsCommandOutput>(snsClient.send(new snsMod.ListTopicsCommand({}))),
    withTimeout<EKSListOutput>(eksClient.send(new eksMod.ListClustersCommand({}))),
    withTimeout<ECSListOutput>(ecsClient.send(new ecsMod.ListClustersCommand({ maxResults: 20 }))),
    withTimeout<DescribeCacheClustersCommandOutput>(elastiClient.send(new elastiMod.DescribeCacheClustersCommand({ MaxRecords: 20 }))),
    withTimeout<ListDistributionsCommandOutput>(cfClient.send(new cfMod.ListDistributionsCommand({}))),
    withTimeout<ListHostedZonesCommandOutput>(r53Client.send(new r53Mod.ListHostedZonesCommand({ MaxItems: 20 }))),
    withTimeout<DescribeVpcsCommandOutput>(ec2Client.send(new ec2Mod.DescribeVpcsCommand({}))),
  ]);

  // ── Parse each result ──────────────────────────────────────────────────────
  const ec2: EC2Instance[] = ec2Res.status === "fulfilled" && ec2Res.value
    ? (ec2Res.value.Reservations ?? []).flatMap(res => res.Instances ?? []).map(i => ({
        id: i.InstanceId, state: i.State?.Name, type: i.InstanceType as string,
        name: i.Tags?.find(t => t.Key === "Name")?.Value ?? i.InstanceId,
        privateIp: i.PrivateIpAddress, az: i.Placement?.AvailabilityZone,
      })) : [];

  const s3: S3Bucket[] = s3Res.status === "fulfilled" && s3Res.value
    ? (s3Res.value.Buckets ?? []).map(b => ({ name: b.Name, creationDate: b.CreationDate?.toISOString() }))
    : [];

  const iam: IamUser[] = iamRes.status === "fulfilled" && iamRes.value
    ? (iamRes.value.Users ?? []).map(u => ({ name: u.UserName, id: u.UserId }))
    : [];

  const lambda: LambdaFn[] = lambdaRes.status === "fulfilled" && lambdaRes.value
    ? (lambdaRes.value.Functions ?? []).map(f => ({
        name: f.FunctionName, runtime: f.Runtime as string,
        memory: f.MemorySize, size: f.CodeSize, modified: f.LastModified,
      })) : [];

  const rds: RdsDb[] = rdsRes.status === "fulfilled" && rdsRes.value
    ? (rdsRes.value.DBInstances ?? []).map(d => ({
        id: d.DBInstanceIdentifier, engine: d.Engine,
        instanceClass: d.DBInstanceClass, status: d.DBInstanceStatus,
        az: d.AvailabilityZone,
      })) : [];

  const dynamoTableNames: string[] = dynamoRes.status === "fulfilled" && dynamoRes.value
    ? (dynamoRes.value.TableNames ?? []) : [];
  const dynamoDetails = await Promise.allSettled(
    dynamoTableNames.slice(0, 20).map(n =>
      withTimeout<DescribeTableCommandOutput>(dynamoClient.send(new dynamoMod.DescribeTableCommand({ TableName: n })))
    )
  );
  const dynamodb: DynamoTable[] = dynamoTableNames.map((name, i) => {
    const d = dynamoDetails[i];
    return {
      name,
      status:    d.status === "fulfilled" && d.value ? d.value.Table?.TableStatus : "UNKNOWN",
      itemCount: d.status === "fulfilled" && d.value ? (d.value.Table?.ItemCount ?? 0) : 0,
    };
  });

  const sqs: SqsQueue[] = sqsRes.status === "fulfilled" && sqsRes.value
    ? (sqsRes.value.QueueUrls ?? []).map(url => ({ url, name: url.split("/").pop() }))
    : [];

  const sns: SnsTopic[] = snsRes.status === "fulfilled" && snsRes.value
    ? (snsRes.value.Topics ?? []).map(t => ({ arn: t.TopicArn, name: t.TopicArn?.split(":").pop() }))
    : [];

  const eks: EksCluster[] = eksRes.status === "fulfilled" && eksRes.value
    ? (eksRes.value.clusters ?? []).map(name => ({ name, status: "active" }))
    : [];

  const ecsArns: string[] = ecsRes.status === "fulfilled" && ecsRes.value
    ? (ecsRes.value.clusterArns ?? []) : [];
  let ecs: EcsCluster[] = ecsArns.map(a => ({ arn: a, name: a.split("/").pop() }));
  if (ecsArns.length > 0) {
    const desc = await withTimeout<DescribeClustersCommandOutput>(
      ecsClient.send(new ecsMod.DescribeClustersCommand({ clusters: ecsArns.slice(0, 10) }))
    );
    if (desc) {
      ecs = (desc.clusters ?? []).map(cl => ({
        arn: cl.clusterArn, name: cl.clusterName, status: cl.status,
        activeServices: cl.activeServicesCount, runningTasks: cl.runningTasksCount,
      }));
    }
  }

  const elasticache: CacheCluster[] = elastiRes.status === "fulfilled" && elastiRes.value
    ? (elastiRes.value.CacheClusters ?? []).map(cc => ({
        id: cc.CacheClusterId, engine: cc.Engine,
        status: cc.CacheClusterStatus, nodeType: cc.CacheNodeType,
      })) : [];

  const cloudfront: CfDistribution[] = cfRes.status === "fulfilled" && cfRes.value
    ? (cfRes.value.DistributionList?.Items ?? []).map(d => ({
        id: d.Id, domain: d.DomainName, status: d.Status,
        origins: d.Origins?.Quantity ?? 0,
      })) : [];

  const route53: HzRecord[] = r53Res.status === "fulfilled" && r53Res.value
    ? (r53Res.value.HostedZones ?? []).map(z => ({
        id: z.Id, name: z.Name,
        type: z.Config?.PrivateZone ? "private" : "public",
      })) : [];

  const vpcs: Vpc[] = vpcsRes.status === "fulfilled" && vpcsRes.value
    ? (vpcsRes.value.Vpcs ?? []).map(v => ({
        id: v.VpcId, cidr: v.CidrBlock,
        isDefault: v.IsDefault, state: v.State as string,
      })) : [];

  // ── Build services list from detected resources ───────────────────────────
  const services: string[] = ["IAM"];
  if (ec2.length)                               services.push("EC2");
  if (s3.length)                                services.push("S3");
  if (lambda.length)                            services.push("Lambda");
  if (rds.length)                               services.push("RDS");
  if (dynamodb.length)                          services.push("DynamoDB");
  if (sqs.length)                               services.push("SQS");
  if (sns.length)                               services.push("SNS");
  if (eks.length)                               services.push("EKS");
  if (ecs.length)                               services.push("ECS");
  if (elasticache.length)                       services.push("ElastiCache");
  if (cloudfront.length)                        services.push("CloudFront");
  if (route53.length)                           services.push("Route 53");
  if (vpcs.some(v => !v.isDefault))             services.push("VPC");

  const nonDefaultVpcs = vpcs.filter(v => !v.isDefault).length;

  return {
    services,
    summary: {
      compute: ec2.length + eks.length + ecs.length,
      storage: s3.length + rds.length + dynamodb.length,
      network: nonDefaultVpcs + cloudfront.length + route53.length,
      cost: "—",
    },
    liveData: { ec2, s3, lambda, rds, dynamodb, sqs, sns, eks, ecs, elasticache, cloudfront, route53, vpcs, iam },
  };
}
