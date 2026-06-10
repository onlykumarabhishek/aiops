import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import { cleanRegion } from "@/lib/validate";
import { rateLimitAsync, getRateLimitHeaders } from "@/lib/ratelimit";
import {
  EC2Client,
  DescribeSecurityGroupsCommand,
  DescribeInstancesCommand,
  DescribeVpcsCommand,
  DescribeFlowLogsCommand,
} from "@aws-sdk/client-ec2";
import {
  S3Client,
  ListBucketsCommand,
  GetBucketAclCommand,
  GetPublicAccessBlockCommand,
  GetBucketEncryptionCommand,
  GetBucketVersioningCommand,
  GetBucketLoggingCommand,
} from "@aws-sdk/client-s3";
import {
  IAMClient,
  GetAccountSummaryCommand,
  ListUsersCommand,
  ListAccessKeysCommand,
  GetLoginProfileCommand,
  ListMFADevicesCommand,
  GetAccountPasswordPolicyCommand,
} from "@aws-sdk/client-iam";
import { z } from "zod";

export const dynamic = "force-dynamic";

const AuditSchema = z.object({
  accountId: z.string().min(1),
  persist:   z.boolean().default(true),
});

interface Finding {
  checkId:     string;
  title:       string;
  severity:    "critical" | "high" | "medium" | "low" | "info";
  category:    string;
  description: string;
  resource:    string;
  region:      string;
  remediation: string;
  status:      "fail" | "pass" | "info";
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = (session.user as { id: string }).id;

  // Expensive multi-service scan — rate limit per user to prevent abuse / provider throttling.
  const rl = await rateLimitAsync(`security-audit:${userId}`, 10, 60);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, error: "Rate limit exceeded — try again shortly" }, { status: 429, headers: getRateLimitHeaders(rl, 10) });
  }

  const body = await req.json();
  const parse = AuditSchema.safeParse(body);
  if (!parse.success) return NextResponse.json({ ok: false, error: parse.error.flatten() }, { status: 400 });
  const { accountId, persist } = parse.data;

  const account = await prisma.cloudAccount.findFirst({ where: { id: accountId, userId } });
  if (!account) return NextResponse.json({ ok: false, error: "Account not found" }, { status: 404 });

  const findings: Finding[] = [];

  // ── AWS ──────────────────────────────────────────────────────────────────────
  if (account.provider === "aws") {
    let creds: { accessKeyId: string; secretAccessKey: string };
    try {
      const raw = decrypt(account.credsEncrypted);
      creds = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch {
      return NextResponse.json({ ok: false, error: "Failed to decrypt credentials" }, { status: 500 });
    }
    const region = cleanRegion(account.region);
    const ec2  = new EC2Client({ region, credentials: creds });
    const s3   = new S3Client({ region: "us-east-1", credentials: creds });
    const iam  = new IAMClient({ region: "us-east-1", credentials: creds });

    // 1. Security groups — open to world on dangerous ports
    try {
      const sgs = await ec2.send(new DescribeSecurityGroupsCommand({}));
      const dangerPorts = [22, 3389, 1433, 3306, 5432, 27017, 6379, 9200, 9300];
      for (const sg of sgs.SecurityGroups ?? []) {
        for (const rule of sg.IpPermissions ?? []) {
          const fromPort = rule.FromPort ?? 0;
          const toPort   = rule.ToPort   ?? 65535;
          const isAllPorts = fromPort === -1 && toPort === -1;
          const openCidrs  = rule.IpRanges?.filter(r => r.CidrIp === "0.0.0.0/0") ?? [];
          const openCidrsV6 = rule.Ipv6Ranges?.filter(r => r.CidrIpv6 === "::/0") ?? [];
          if (openCidrs.length === 0 && openCidrsV6.length === 0) continue;
          const matchesDanger = isAllPorts || dangerPorts.some(p => p >= fromPort && p <= toPort);
          if (matchesDanger) {
            findings.push({
              checkId:     "SG-001",
              title:       `Security Group ${sg.GroupName} has unrestricted inbound on port ${fromPort === -1 ? "all" : `${fromPort}-${toPort}`}`,
              severity:    fromPort === 22 || fromPort === 3389 ? "critical" : "high",
              category:    "network",
              description: `Security group ${sg.GroupId} (${sg.GroupName}) allows inbound from 0.0.0.0/0 on sensitive ports.`,
              resource:    sg.GroupId ?? "",
              region,
              remediation: "Restrict inbound rules to specific IP ranges. Avoid 0.0.0.0/0 for admin ports.",
              status:      "fail",
            });
          }
        }
      }
    } catch {}

    // 2. VPC Flow Logs
    try {
      const vpcs = await ec2.send(new DescribeVpcsCommand({}));
      for (const vpc of vpcs.Vpcs ?? []) {
        const flows = await ec2.send(new DescribeFlowLogsCommand({ Filter: [{ Name: "resource-id", Values: [vpc.VpcId!] }] }));
        if ((flows.FlowLogs ?? []).length === 0) {
          findings.push({
            checkId:     "VPC-001",
            title:       `VPC ${vpc.VpcId} has no flow logs enabled`,
            severity:    "medium",
            category:    "monitoring",
            description: "VPC flow logs are not enabled. Network traffic cannot be audited.",
            resource:    vpc.VpcId ?? "",
            region,
            remediation: "Enable VPC Flow Logs to CloudWatch Logs or S3 for network monitoring.",
            status:      "fail",
          });
        }
      }
    } catch {}

    // 3. S3 public buckets
    try {
      const buckets = await s3.send(new ListBucketsCommand({}));
      for (const bucket of buckets.Buckets ?? []) {
        try {
          const pab = await s3.send(new GetPublicAccessBlockCommand({ Bucket: bucket.Name! }));
          const cfg = pab.PublicAccessBlockConfiguration;
          if (!cfg?.BlockPublicAcls || !cfg?.BlockPublicPolicy || !cfg?.IgnorePublicAcls || !cfg?.RestrictPublicBuckets) {
            findings.push({
              checkId:     "S3-001",
              title:       `S3 bucket ${bucket.Name} has public access block disabled`,
              severity:    "high",
              category:    "storage",
              description: "One or more Public Access Block settings are disabled on this S3 bucket.",
              resource:    `s3://${bucket.Name}`,
              region:      "global",
              remediation: "Enable all four S3 Block Public Access settings to prevent accidental public exposure.",
              status:      "fail",
            });
          }
        } catch {}

        // S3 Encryption
        try {
          await s3.send(new GetBucketEncryptionCommand({ Bucket: bucket.Name! }));
        } catch {
          findings.push({
            checkId:     "S3-002",
            title:       `S3 bucket ${bucket.Name} has no default encryption`,
            severity:    "medium",
            category:    "encryption",
            description: "Default server-side encryption is not configured for this bucket.",
            resource:    `s3://${bucket.Name}`,
            region:      "global",
            remediation: "Enable S3 default encryption using AES-256 or AWS KMS.",
            status:      "fail",
          });
        }

        // S3 Versioning
        try {
          const ver = await s3.send(new GetBucketVersioningCommand({ Bucket: bucket.Name! }));
          if (ver.Status !== "Enabled") {
            findings.push({
              checkId:     "S3-003",
              title:       `S3 bucket ${bucket.Name} versioning is not enabled`,
              severity:    "low",
              category:    "storage",
              description: "Versioning protects against accidental deletion and overwrites.",
              resource:    `s3://${bucket.Name}`,
              region:      "global",
              remediation: "Enable S3 versioning for data protection and recovery.",
              status:      "fail",
            });
          }
        } catch {}
      }
    } catch {}

    // 4. IAM checks
    try {
      const summary = await iam.send(new GetAccountSummaryCommand({}));
      const map = summary.SummaryMap ?? {};

      // Root MFA
      if (!map["AccountMFAEnabled"]) {
        findings.push({
          checkId:     "IAM-001",
          title:       "Root account MFA is not enabled",
          severity:    "critical",
          category:    "iam",
          description: "The AWS root account does not have MFA enabled.",
          resource:    "root",
          region:      "global",
          remediation: "Enable MFA on the root account immediately. Use hardware MFA if possible.",
          status:      "fail",
        });
      }

      // Password policy
      try {
        const policy = await iam.send(new GetAccountPasswordPolicyCommand({}));
        const pp = policy.PasswordPolicy;
        if (!pp?.RequireUppercaseCharacters || !pp?.RequireLowercaseCharacters || !pp?.RequireNumbers || !pp?.RequireSymbols) {
          findings.push({
            checkId:     "IAM-002",
            title:       "IAM password policy does not enforce complexity",
            severity:    "medium",
            category:    "iam",
            description: "Password policy does not require uppercase, lowercase, numbers, and symbols.",
            resource:    "account",
            region:      "global",
            remediation: "Update the IAM password policy to enforce strong passwords (uppercase, lowercase, numbers, symbols).",
            status:      "fail",
          });
        }
        if (!pp?.MaxPasswordAge) {
          findings.push({
            checkId:     "IAM-003",
            title:       "IAM passwords have no expiry configured",
            severity:    "low",
            category:    "iam",
            description: "Passwords do not expire, increasing the risk of compromised credentials.",
            resource:    "account",
            region:      "global",
            remediation: "Set MaxPasswordAge to 90 days or less.",
            status:      "fail",
          });
        }
      } catch {}

      // IAM users — check MFA and old access keys
      try {
        const users = await iam.send(new ListUsersCommand({ MaxItems: 100 }));
        for (const u of users.Users ?? []) {
          // Check MFA
          try {
            const mfa = await iam.send(new ListMFADevicesCommand({ UserName: u.UserName }));
            let hasConsoleAccess = false;
            try { await iam.send(new GetLoginProfileCommand({ UserName: u.UserName })); hasConsoleAccess = true; } catch {}
            if (hasConsoleAccess && (mfa.MFADevices ?? []).length === 0) {
              findings.push({
                checkId:     "IAM-004",
                title:       `IAM user ${u.UserName} has console access without MFA`,
                severity:    "high",
                category:    "iam",
                description: `User ${u.UserName} can log into the console but has no MFA device configured.`,
                resource:    u.Arn ?? u.UserName ?? "",
                region:      "global",
                remediation: "Enforce MFA for all IAM users with console access.",
                status:      "fail",
              });
            }
          } catch {}

          // Check old access keys (> 90 days)
          try {
            const keys = await iam.send(new ListAccessKeysCommand({ UserName: u.UserName }));
            for (const key of keys.AccessKeyMetadata ?? []) {
              if (key.CreateDate && key.Status === "Active") {
                const ageMs  = Date.now() - key.CreateDate.getTime();
                const ageDays = ageMs / (1000 * 60 * 60 * 24);
                if (ageDays > 90) {
                  findings.push({
                    checkId:     "IAM-005",
                    title:       `Access key for ${u.UserName} is ${Math.floor(ageDays)} days old`,
                    severity:    ageDays > 180 ? "high" : "medium",
                    category:    "iam",
                    description: `Access key ${key.AccessKeyId} has not been rotated in ${Math.floor(ageDays)} days.`,
                    resource:    key.AccessKeyId ?? "",
                    region:      "global",
                    remediation: "Rotate access keys every 90 days. Deactivate unused keys.",
                    status:      "fail",
                  });
                }
              }
            }
          } catch {}
        }
      } catch {}
    } catch {}

    // 5. EC2 — public IPs without security group restriction
    try {
      const res = await ec2.send(new DescribeInstancesCommand({ MaxResults: 100 }));
      const instances = (res.Reservations ?? []).flatMap(r => r.Instances ?? []);
      for (const i of instances) {
        if (i.PublicIpAddress && i.State?.Name === "running") {
          findings.push({
            checkId:     "EC2-001",
            title:       `EC2 instance ${i.InstanceId} has a public IP`,
            severity:    "info",
            category:    "network",
            description: `Instance ${i.InstanceId} (${i.PublicIpAddress}) is publicly reachable.`,
            resource:    i.InstanceId ?? "",
            region,
            remediation: "Use private subnets and NAT gateways. Restrict public IPs to load balancers only.",
            status:      "info",
          });
        }
      }
    } catch {}
  }

  // ── Azure ────────────────────────────────────────────────────────────────────
  if (account.provider === "azure") {
    let creds: { clientId: string; clientSecret: string; tenantId: string; subscriptionId: string };
    try {
      const raw = decrypt(account.credsEncrypted);
      creds = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch {
      return NextResponse.json({ ok: false, error: "Failed to decrypt credentials" }, { status: 500 });
    }
    const { ClientSecretCredential } = await import("@azure/identity");
    const { NetworkManagementClient } = await import("@azure/arm-network");
    const { StorageManagementClient } = await import("@azure/arm-storage");

    const credential = new ClientSecretCredential(creds.tenantId, creds.clientId, creds.clientSecret);

    // NSG rules — any port open to internet
    try {
      const network = new NetworkManagementClient(credential, creds.subscriptionId);
      for await (const nsg of network.networkSecurityGroups.listAll()) {
        for (const rule of nsg.securityRules ?? []) {
          if (rule.access === "Allow" && rule.direction === "Inbound" &&
              (rule.sourceAddressPrefix === "*" || rule.sourceAddressPrefix === "Internet" || rule.sourceAddressPrefix === "0.0.0.0/0")) {
            const port = rule.destinationPortRange ?? "any";
            const dangerPorts = ["22", "3389", "1433", "3306", "5432", "*"];
            if (dangerPorts.includes(port)) {
              findings.push({
                checkId:     "AZ-NSG-001",
                title:       `NSG ${nsg.name} allows internet inbound on port ${port}`,
                severity:    port === "22" || port === "3389" ? "critical" : "high",
                category:    "network",
                description: `NSG rule '${rule.name}' permits inbound traffic from the internet on port ${port}.`,
                resource:    nsg.id ?? nsg.name ?? "",
                region:      nsg.location ?? "",
                remediation: "Restrict inbound NSG rules to specific IP ranges or use Azure Bastion for admin access.",
                status:      "fail",
              });
            }
          }
        }
      }
    } catch {}

    // Storage — public blob containers
    try {
      const storage = new StorageManagementClient(credential, creds.subscriptionId);
      for await (const acct of storage.storageAccounts.list()) {
        if (acct.allowBlobPublicAccess) {
          findings.push({
            checkId:     "AZ-STORAGE-001",
            title:       `Storage account ${acct.name} allows public blob access`,
            severity:    "high",
            category:    "storage",
            description: `Storage account ${acct.name} has AllowBlobPublicAccess enabled.`,
            resource:    acct.id ?? acct.name ?? "",
            region:      acct.location ?? "",
            remediation: "Disable AllowBlobPublicAccess on all storage accounts unless explicitly needed.",
            status:      "fail",
          });
        }
        if (acct.minimumTlsVersion !== "TLS1_2") {
          findings.push({
            checkId:     "AZ-STORAGE-002",
            title:       `Storage account ${acct.name} does not enforce TLS 1.2`,
            severity:    "medium",
            category:    "encryption",
            description: "Storage account minimum TLS version is below 1.2.",
            resource:    acct.id ?? acct.name ?? "",
            region:      acct.location ?? "",
            remediation: "Set minimumTlsVersion to TLS1_2 for all storage accounts.",
            status:      "fail",
          });
        }
      }
    } catch {}
  }

  // ── GCP ──────────────────────────────────────────────────────────────────────
  if (account.provider === "gcp") {
    let creds: { serviceAccountKey: string; projectId: string };
    try {
      const raw = decrypt(account.credsEncrypted);
      creds = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch {
      return NextResponse.json({ ok: false, error: "Failed to decrypt credentials" }, { status: 500 });
    }

    // GCP: use REST API with service account token for firewall checks
    try {
      const keyObj = typeof creds.serviceAccountKey === "string" ? JSON.parse(creds.serviceAccountKey) : creds.serviceAccountKey;
      const { GoogleAuth } = await import("google-auth-library").catch(() => ({ GoogleAuth: null }));
      if (GoogleAuth) {
        const auth = new GoogleAuth({ credentials: keyObj, scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
        const client = await auth.getClient();
        const token  = (await client.getAccessToken()).token;
        const resp   = await fetch(
          `https://compute.googleapis.com/compute/v1/projects/${creds.projectId}/global/firewalls`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (resp.ok) {
          const data = await resp.json();
          for (const fw of data.items ?? []) {
            const hasAllowIngress = fw.direction === "INGRESS";
            const openSource = (fw.sourceRanges ?? []).includes("0.0.0.0/0");
            if (hasAllowIngress && openSource) {
              findings.push({
                checkId:     "GCP-FW-001",
                title:       `Firewall rule ${fw.name} allows all inbound traffic`,
                severity:    "high",
                category:    "network",
                description: `Firewall rule ${fw.name} allows ingress from 0.0.0.0/0.`,
                resource:    fw.selfLink ?? fw.name,
                region:      "global",
                remediation: "Restrict firewall ingress rules to specific IP ranges. Remove 0.0.0.0/0 source ranges.",
                status:      "fail",
              });
            }
          }
        }
      }
    } catch {}
  }

  // ── Persist findings ─────────────────────────────────────────────────────────
  if (persist && findings.length > 0) {
    await prisma.securityFinding.deleteMany({ where: { userId, accountId } });
    await prisma.securityFinding.createMany({
      data: findings.map(f => ({
        userId,
        accountId,
        provider:    account.provider,
        severity:    f.severity,
        category:    f.category,
        checkId:     f.checkId,
        title:       f.title,
        description: f.description,
        resource:    f.resource,
        region:      f.region,
        status:      f.status === "pass" ? "resolved" : "open",
        remediation: f.remediation,
      })),
    });
  }

  const bySeverity = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) bySeverity[f.severity] = (bySeverity[f.severity] ?? 0) + 1;
  const score = Math.max(0, 100 - bySeverity.critical * 20 - bySeverity.high * 10 - bySeverity.medium * 5 - bySeverity.low * 2);

  return NextResponse.json({ ok: true, findings, summary: { total: findings.length, bySeverity, score } });
}

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = (session.user as { id: string }).id;

  const { searchParams } = new URL(req.url);
  const status   = searchParams.get("status") ?? "open";
  const provider = searchParams.get("provider");
  const severity = searchParams.get("severity");

  const where: Record<string, unknown> = { userId, status };
  if (provider) where.provider = provider;
  if (severity) where.severity = severity;

  const findings = await prisma.securityFinding.findMany({
    where,
    orderBy: [{ severity: "asc" }, { detectedAt: "desc" }],
    take: 200,
  });

  const bySeverity = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) { const k = f.severity as keyof typeof bySeverity; bySeverity[k] = (bySeverity[k] ?? 0) + 1; }
  const score = Math.max(0, 100 - bySeverity.critical * 20 - bySeverity.high * 10 - bySeverity.medium * 5 - bySeverity.low * 2);

  return NextResponse.json({ ok: true, findings, summary: { total: findings.length, bySeverity, score } });
}

export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const userId = (session.user as { id: string }).id;

  const { id, status } = await req.json();
  if (!id || !status) return NextResponse.json({ ok: false, error: "id and status required" }, { status: 400 });

  const finding = await prisma.securityFinding.findFirst({ where: { id, userId } });
  if (!finding) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });

  const updated = await prisma.securityFinding.update({
    where: { id },
    data: { status, resolvedAt: status === "resolved" ? new Date() : null },
  });
  return NextResponse.json({ ok: true, finding: updated });
}
