import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  EC2Client,
  StartInstancesCommand,
  StopInstancesCommand,
  RebootInstancesCommand,
  TerminateInstancesCommand,
  DescribeInstanceStatusCommand,
} from "@aws-sdk/client-ec2";
import { S3Client, CreateBucketCommand, DeleteBucketCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { validateBody, AwsActionsSchema } from "@/lib/validate";
import { rateLimitAsync, getRateLimitHeaders } from "@/lib/ratelimit";
import { writeAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  try {
    const ip = req.headers.get("x-forwarded-for") ?? "unknown";
    const rl = await rateLimitAsync(`aws-actions:${ip}`, 30, 60);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429, headers: getRateLimitHeaders(rl, 30) });
    }

    const body = await req.json();
    const { data, error } = validateBody(AwsActionsSchema, body);
    if (error) return error;
    const { accessKeyId, secretAccessKey, region, action, params = {} } = data;

    const creds = { accessKeyId, secretAccessKey };
    const ec2 = new EC2Client({ region, credentials: creds });
    const s3  = new S3Client({ region: "us-east-1", credentials: creds });

    // Audit log for destructive actions
    if (["ec2:terminate", "ec2:stop", "s3:delete"].includes(action)) {
      await writeAuditLog(req, {
        action,
        resourceType: action.startsWith("ec2") ? "ec2" : "s3",
        resourceId:   params.instanceId ?? params.bucketName ?? "unknown",
        region,
      });
    }

    switch (action) {
      case "ec2:start": {
        const res = await ec2.send(new StartInstancesCommand({ InstanceIds: [params.instanceId] }));
        return NextResponse.json({ ok: true, state: res.StartingInstances?.[0]?.CurrentState });
      }
      case "ec2:stop": {
        const res = await ec2.send(new StopInstancesCommand({ InstanceIds: [params.instanceId] }));
        return NextResponse.json({ ok: true, state: res.StoppingInstances?.[0]?.CurrentState });
      }
      case "ec2:reboot": {
        await ec2.send(new RebootInstancesCommand({ InstanceIds: [params.instanceId] }));
        return NextResponse.json({ ok: true, state: { name: "rebooting" } });
      }
      case "ec2:terminate": {
        const res = await ec2.send(new TerminateInstancesCommand({ InstanceIds: [params.instanceId] }));
        return NextResponse.json({ ok: true, state: res.TerminatingInstances?.[0]?.CurrentState });
      }
      case "ec2:status": {
        const res = await ec2.send(new DescribeInstanceStatusCommand({ InstanceIds: [params.instanceId], IncludeAllInstances: true }));
        return NextResponse.json({ ok: true, status: res.InstanceStatuses?.[0] });
      }
      case "s3:create": {
        const cmd: ConstructorParameters<typeof CreateBucketCommand>[0] = { Bucket: params.bucketName };
        if (region !== "us-east-1") {
          cmd.CreateBucketConfiguration = { LocationConstraint: region as "ap-south-1" | "us-west-2" | "eu-west-1" };
        }
        await s3.send(new CreateBucketCommand(cmd));
        return NextResponse.json({ ok: true, bucket: params.bucketName });
      }
      case "s3:delete": {
        // Ensure bucket is empty first
        const objects = await s3.send(new ListObjectsV2Command({ Bucket: params.bucketName }));
        if ((objects.KeyCount ?? 0) > 0) {
          return NextResponse.json({ ok: false, error: "Bucket is not empty. Delete all objects first." }, { status: 400 });
        }
        await s3.send(new DeleteBucketCommand({ Bucket: params.bucketName }));
        return NextResponse.json({ ok: true });
      }
      default:
        return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
    }
  } catch (err: unknown) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
