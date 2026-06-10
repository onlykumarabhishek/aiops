import { NextRequest, NextResponse } from "next/server";
import { EC2Client, DescribeInstancesCommand, DescribeRegionsCommand } from "@aws-sdk/client-ec2";
import { S3Client, ListBucketsCommand, GetBucketLocationCommand } from "@aws-sdk/client-s3";
import { IAMClient, ListUsersCommand } from "@aws-sdk/client-iam";
import { LambdaClient, ListFunctionsCommand } from "@aws-sdk/client-lambda";
import { RDSClient, DescribeDBInstancesCommand } from "@aws-sdk/client-rds";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { accessKeyId, secretAccessKey, region = "us-east-1" } = await req.json();

    if (!accessKeyId || !secretAccessKey) {
      return NextResponse.json({ error: "Missing credentials" }, { status: 400 });
    }

    const creds = { accessKeyId, secretAccessKey };

    const [ec2Result, s3Result, iamResult, lambdaResult, rdsResult] = await Promise.allSettled([
      // EC2 instances
      (async () => {
        const ec2 = new EC2Client({ region, credentials: creds });
        const res = await ec2.send(new DescribeInstancesCommand({ MaxResults: 100 }));
        const instances = (res.Reservations ?? []).flatMap(r => r.Instances ?? []);
        return instances.map(i => ({
          id: i.InstanceId,
          type: i.InstanceType,
          state: i.State?.Name,
          az: i.Placement?.AvailabilityZone,
          privateIp: i.PrivateIpAddress,
          publicIp: i.PublicIpAddress,
          name: i.Tags?.find(t => t.Key === "Name")?.Value ?? i.InstanceId,
          launchTime: i.LaunchTime,
        }));
      })(),

      // S3 buckets
      (async () => {
        const s3 = new S3Client({ region: "us-east-1", credentials: creds });
        const res = await s3.send(new ListBucketsCommand({}));
        const buckets = res.Buckets ?? [];
        const withRegions = await Promise.allSettled(
          buckets.map(async b => {
            try {
              const loc = await s3.send(new GetBucketLocationCommand({ Bucket: b.Name! }));
              return { name: b.Name, created: b.CreationDate, region: loc.LocationConstraint ?? "us-east-1" };
            } catch {
              return { name: b.Name, created: b.CreationDate, region: "unknown" };
            }
          })
        );
        return withRegions.map(r => r.status === "fulfilled" ? r.value : null).filter(Boolean);
      })(),

      // IAM users
      (async () => {
        const iam = new IAMClient({ region: "us-east-1", credentials: creds });
        const res = await iam.send(new ListUsersCommand({ MaxItems: 100 }));
        return (res.Users ?? []).map(u => ({
          name: u.UserName,
          id: u.UserId,
          arn: u.Arn,
          created: u.CreateDate,
        }));
      })(),

      // Lambda functions
      (async () => {
        const lambda = new LambdaClient({ region, credentials: creds });
        const res = await lambda.send(new ListFunctionsCommand({ MaxItems: 50 }));
        return (res.Functions ?? []).map(f => ({
          name: f.FunctionName,
          runtime: f.Runtime,
          memory: f.MemorySize,
          timeout: f.Timeout,
          lastModified: f.LastModified,
        }));
      })(),

      // RDS instances
      (async () => {
        const rds = new RDSClient({ region, credentials: creds });
        const res = await rds.send(new DescribeDBInstancesCommand({}));
        return (res.DBInstances ?? []).map(db => ({
          id: db.DBInstanceIdentifier,
          engine: db.Engine,
          engineVersion: db.EngineVersion,
          instanceClass: db.DBInstanceClass,
          status: db.DBInstanceStatus,
          multiAZ: db.MultiAZ,
        }));
      })(),
    ]);

    const extract = (r: PromiseSettledResult<unknown>) =>
      r.status === "fulfilled" ? r.value : { error: (r.reason as Error)?.message };

    return NextResponse.json({
      ok: true,
      region,
      ec2: extract(ec2Result),
      s3: extract(s3Result),
      iam: extract(iamResult),
      lambda: extract(lambdaResult),
      rds: extract(rdsResult),
      summary: {
        compute: ec2Result.status === "fulfilled" ? (ec2Result.value as unknown[]).length : 0,
        storage: s3Result.status === "fulfilled" ? (s3Result.value as unknown[]).length : 0,
        functions: lambdaResult.status === "fulfilled" ? (lambdaResult.value as unknown[]).length : 0,
        databases: rdsResult.status === "fulfilled" ? (rdsResult.value as unknown[]).length : 0,
        iamUsers: iamResult.status === "fulfilled" ? (iamResult.value as unknown[]).length : 0,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
