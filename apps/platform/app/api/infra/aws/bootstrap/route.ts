import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  EC2Client,
  CreateVpcCommand,
  CreateSubnetCommand,
  CreateInternetGatewayCommand,
  AttachInternetGatewayCommand,
  CreateRouteTableCommand,
  CreateRouteCommand,
  AssociateRouteTableCommand,
  CreateSecurityGroupCommand,
  AuthorizeSecurityGroupIngressCommand,
  ModifyVpcAttributeCommand,
  CreateTagsCommand,
} from "@aws-sdk/client-ec2";
import {
  IAMClient,
  CreateRoleCommand,
  PutRolePolicyCommand,
  CreateInstanceProfileCommand,
  AddRoleToInstanceProfileCommand,
} from "@aws-sdk/client-iam";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const logs: string[] = [];
  const log = (msg: string) => { logs.push(msg); };

  try {
    const { accessKeyId, secretAccessKey, region = "us-east-1", name, env = "production", cidr = "10.0.0.0/16" } = await req.json();

    if (!accessKeyId || !secretAccessKey || !name) {
      return NextResponse.json({ error: "accessKeyId, secretAccessKey, and name are required" }, { status: 400 });
    }

    const creds = { accessKeyId, secretAccessKey };
    const ec2 = new EC2Client({ region, credentials: creds });
    const iam = new IAMClient({ region: "us-east-1", credentials: creds });
    const tags = [
      { Key: "Name", Value: name },
      { Key: "Environment", Value: env },
      { Key: "ManagedBy", Value: "expleo-platform" },
    ];

    const outputs: Record<string, string> = {};

    // 1. Create VPC
    log("Creating VPC...");
    const vpcRes = await ec2.send(new CreateVpcCommand({ CidrBlock: cidr, TagSpecifications: [{ ResourceType: "vpc", Tags: tags }] }));
    const vpcId = vpcRes.Vpc!.VpcId!;
    await ec2.send(new ModifyVpcAttributeCommand({ VpcId: vpcId, EnableDnsHostnames: { Value: true } }));
    await ec2.send(new ModifyVpcAttributeCommand({ VpcId: vpcId, EnableDnsSupport: { Value: true } }));
    outputs.vpc_id = vpcId;
    log(`✓ VPC created: ${vpcId}`);

    // 2. Create subnets
    log("Creating public subnet...");
    const pubSubnet = await ec2.send(new CreateSubnetCommand({
      VpcId: vpcId, CidrBlock: cidrSubnet(cidr, 8, 0),
      AvailabilityZone: `${region}a`,
      TagSpecifications: [{ ResourceType: "subnet", Tags: [...tags, { Key: "Tier", Value: "public" }] }],
    }));
    const publicSubnetId = pubSubnet.Subnet!.SubnetId!;
    outputs.public_subnet_id = publicSubnetId;
    log(`✓ Public subnet: ${publicSubnetId}`);

    log("Creating private subnet...");
    const privSubnet = await ec2.send(new CreateSubnetCommand({
      VpcId: vpcId, CidrBlock: cidrSubnet(cidr, 8, 10),
      AvailabilityZone: `${region}a`,
      TagSpecifications: [{ ResourceType: "subnet", Tags: [...tags, { Key: "Tier", Value: "private" }] }],
    }));
    const privateSubnetId = privSubnet.Subnet!.SubnetId!;
    outputs.private_subnet_id = privateSubnetId;
    log(`✓ Private subnet: ${privateSubnetId}`);

    // 3. Internet Gateway
    log("Creating Internet Gateway...");
    const igwRes = await ec2.send(new CreateInternetGatewayCommand({ TagSpecifications: [{ ResourceType: "internet-gateway", Tags: tags }] }));
    const igwId = igwRes.InternetGateway!.InternetGatewayId!;
    await ec2.send(new AttachInternetGatewayCommand({ InternetGatewayId: igwId, VpcId: vpcId }));
    outputs.igw_id = igwId;
    log(`✓ IGW created and attached: ${igwId}`);

    // 4. Route table for public subnet
    log("Creating route table...");
    const rtRes = await ec2.send(new CreateRouteTableCommand({ VpcId: vpcId, TagSpecifications: [{ ResourceType: "route-table", Tags: tags }] }));
    const rtId = rtRes.RouteTable!.RouteTableId!;
    await ec2.send(new CreateRouteCommand({ RouteTableId: rtId, DestinationCidrBlock: "0.0.0.0/0", GatewayId: igwId }));
    await ec2.send(new AssociateRouteTableCommand({ RouteTableId: rtId, SubnetId: publicSubnetId }));
    log(`✓ Route table created: ${rtId}`);

    // 5. Security group
    log("Creating security group...");
    const sgRes = await ec2.send(new CreateSecurityGroupCommand({
      GroupName: `${name}-sg`, Description: `${name} managed by Expleo Platform`, VpcId: vpcId,
    }));
    const sgId = sgRes.GroupId!;
    await ec2.send(new CreateTagsCommand({ Resources: [sgId], Tags: tags }));
    await ec2.send(new AuthorizeSecurityGroupIngressCommand({
      GroupId: sgId,
      IpPermissions: [
        { IpProtocol: "tcp", FromPort: 443, ToPort: 443, IpRanges: [{ CidrIp: "0.0.0.0/0", Description: "HTTPS" }] },
        { IpProtocol: "tcp", FromPort: 80, ToPort: 80, IpRanges: [{ CidrIp: "0.0.0.0/0", Description: "HTTP redirect" }] },
      ],
    }));
    outputs.security_group_id = sgId;
    log(`✓ Security group created: ${sgId}`);

    // 6. IAM role with least-privilege policy
    log("Creating IAM role...");
    const roleRes = await iam.send(new CreateRoleCommand({
      RoleName: `${name}-ec2-role`,
      Description: `Least-privilege role for ${name} EC2 instances`,
      AssumeRolePolicyDocument: JSON.stringify({
        Version: "2012-10-17",
        Statement: [{ Effect: "Allow", Principal: { Service: "ec2.amazonaws.com" }, Action: "sts:AssumeRole" }],
      }),
      Tags: tags.map(t => ({ Key: t.Key, Value: t.Value })),
    }));
    const roleArn = roleRes.Role!.Arn!;

    await iam.send(new PutRolePolicyCommand({
      RoleName: `${name}-ec2-role`,
      PolicyName: `${name}-least-privilege`,
      PolicyDocument: JSON.stringify({
        Version: "2012-10-17",
        Statement: [
          {
            Sid: "SSMAccess", Effect: "Allow",
            Action: ["ssm:GetParameter", "ssm:GetParameters", "ssm:GetParametersByPath"],
            Resource: `arn:aws:ssm:${region}:*:parameter/${name}/*`,
          },
          {
            Sid: "CloudWatchLogs", Effect: "Allow",
            Action: ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"],
            Resource: `arn:aws:logs:${region}:*:log-group:/aws/${name}/*`,
          },
          {
            Sid: "SecretsManagerRead", Effect: "Allow",
            Action: ["secretsmanager:GetSecretValue"],
            Resource: `arn:aws:secretsmanager:${region}:*:secret:${name}/*`,
          },
        ],
      }),
    }));

    const profileRes = await iam.send(new CreateInstanceProfileCommand({ InstanceProfileName: `${name}-instance-profile` }));
    await iam.send(new AddRoleToInstanceProfileCommand({ InstanceProfileName: `${name}-instance-profile`, RoleName: `${name}-ec2-role` }));
    outputs.iam_role_arn = roleArn;
    outputs.instance_profile = profileRes.InstanceProfile!.InstanceProfileName!;
    log(`✓ IAM role created with least-privilege policy: ${roleArn}`);

    log("✓ AWS infrastructure bootstrap complete!");

    return NextResponse.json({ ok: true, logs, outputs });
  } catch (err: unknown) {
    const msg = (err as Error).message ?? "Unknown error";
    logs.push(`✗ Error: ${msg}`);
    return NextResponse.json({ ok: false, logs, error: msg }, { status: 500 });
  }
}

// Simple CIDR subnet helper (mirrors Terraform's cidrsubnet)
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
