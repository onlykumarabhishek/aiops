"use client";
import { useState } from "react";
import {
  Book, ChevronRight, ChevronDown, Copy, CheckCircle,
  Cloud, Server, Shield, Bell, Activity, Zap, GitBranch,
  DollarSign, Layers, Heart, Code2, Search, ExternalLink
} from "lucide-react";

interface DocSection {
  id: string;
  title: string;
  icon: React.ReactNode;
  color: string;
  articles: DocArticle[];
}

interface DocArticle {
  id: string;
  title: string;
  content: React.ReactNode;
}

function CodeSnippet({ code, language = "bash" }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative my-3 rounded-lg border border-white/8 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2 bg-navy-950 border-b border-white/5">
        <span className="text-xs text-slate-600 font-mono">{language}</span>
        <button onClick={() => { navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
          className="flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-300 transition-colors">
          {copied ? <CheckCircle size={10} className="text-green-400" /> : <Copy size={10} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="p-4 text-xs font-mono text-slate-300 overflow-x-auto leading-relaxed whitespace-pre">{code}</pre>
    </div>
  );
}

function Note({ children, type = "info" }: { children: React.ReactNode; type?: "info" | "warn" | "danger" }) {
  const styles = {
    info:   "border-blue-500/20 bg-blue-500/5 text-blue-300",
    warn:   "border-yellow-500/20 bg-yellow-500/5 text-yellow-300",
    danger: "border-red-500/20 bg-red-500/5 text-red-300",
  };
  return (
    <div className={`p-3 rounded-lg border text-xs leading-relaxed my-3 ${styles[type]}`}>{children}</div>
  );
}

function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="text-sm font-bold text-white mt-5 mb-2">{children}</h2>;
}
function H3({ children }: { children: React.ReactNode }) {
  return <h3 className="text-xs font-bold text-slate-300 mt-4 mb-1.5">{children}</h3>;
}
function P({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-slate-500 leading-relaxed mb-2">{children}</p>;
}
function UL({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1 my-2">
      {items.map((item, i) => (
        <li key={i} className="flex items-start gap-2 text-xs text-slate-500">
          <span className="text-gold-400 mt-0.5 shrink-0">•</span>
          <span dangerouslySetInnerHTML={{ __html: item }} />
        </li>
      ))}
    </ul>
  );
}

const DOC_SECTIONS: DocSection[] = [
  {
    id: "getting-started",
    title: "Getting Started",
    icon: <Book size={13} />,
    color: "text-gold-400",
    articles: [
      {
        id: "overview",
        title: "Platform Overview",
        content: (
          <div>
            <P>Expleo Cloud Platform is a unified multi-cloud management dashboard that enables real AWS, Azure, and GCP integrations from a single interface. It replaces mock data with real SDK calls, real infrastructure provisioning, and real-time observability.</P>
            <H2>Core Capabilities</H2>
            <UL items={[
              "<strong class='text-slate-300'>Cloud Accounts</strong> — Connect and validate AWS, Azure, GCP credentials via real SDKs",
              "<strong class='text-slate-300'>Infrastructure</strong> — 5-step wizard to provision VPC, EC2, RDS, EKS, Azure VNet/VM, GCP VPC with correct IAM policies",
              "<strong class='text-slate-300'>Monitoring & Observability</strong> — Live CloudWatch metrics, log streaming, uptime checks, incident timeline",
              "<strong class='text-slate-300'>Self-Healing</strong> — Auto-remediation rules: restart stopped instances, reboot on status failures, alert on CPU spikes",
              "<strong class='text-slate-300'>Billing & Costs</strong> — Real Cost Explorer data, budget alerts, savings recommendations",
              "<strong class='text-slate-300'>CI/CD Pipelines</strong> — Pipeline visualisation with animated stages, live build logs, rollback",
              "<strong class='text-slate-300'>Resource Actions</strong> — Start/stop/reboot/terminate EC2 instances and Azure VMs directly from the UI",
              "<strong class='text-slate-300'>Alerts</strong> — Slack and Microsoft Teams webhook integration with customisable rules",
            ]} />
            <H2>Architecture</H2>
            <P>All cloud SDK calls happen server-side in Next.js API routes — credentials are never exposed to the browser. The frontend communicates exclusively with <code className="text-blue-300 font-mono">/api/*</code> routes, which proxy to the real cloud provider APIs.</P>
            <CodeSnippet language="text" code={`Browser → Next.js Frontend
         ↓
    Next.js API Routes (server-side)
    ├── /api/cloud/aws/*     → AWS SDK v3
    ├── /api/cloud/azure/*   → @azure/arm-*
    ├── /api/cloud/gcp/*     → @google-cloud/*
    ├── /api/iac/*           → Terraform CLI / HCL generator
    ├── /api/infra/*/        → Bootstrap SDKs
    ├── /api/alerts/send     → Slack / Teams Webhooks
    └── /api/infra/heal      → Self-healing engine`} />
          </div>
        ),
      },
      {
        id: "installation",
        title: "Installation & Setup",
        content: (
          <div>
            <H2>Prerequisites</H2>
            <UL items={[
              "Node.js 18+ and npm 9+",
              "Next.js 14 with App Router",
              "Terraform CLI (optional — required for IaC apply)",
              "AWS / Azure / GCP account credentials",
            ]} />
            <H2>Install & Run</H2>
            <CodeSnippet language="bash" code={`# Clone and install
git clone https://github.com/expleo/expleo-platform
cd expleo-platform
npm install

# Start development server
npm run dev
# → http://localhost:3000

# Build for production
npm run build && npm start`} />
            <H2>Environment Variables</H2>
            <P>No environment variables are required for the dashboard to run. Cloud credentials are entered per-account in the UI and passed to the API routes at runtime. They are never persisted to disk.</P>
            <Note type="warn">For production deployments, consider adding a secrets store (AWS Secrets Manager, Azure Key Vault, GCP Secret Manager) to persist credentials securely server-side.</Note>
          </div>
        ),
      },
    ],
  },
  {
    id: "aws",
    title: "AWS Integration",
    icon: <Cloud size={13} />,
    color: "text-[#FF9900]",
    articles: [
      {
        id: "aws-credentials",
        title: "AWS Credentials Setup",
        content: (
          <div>
            <H2>Required IAM Permissions</H2>
            <P>Create a dedicated IAM user or role with the following policies. Use the principle of least privilege — do not use root credentials.</P>
            <H3>Minimum Read-Only Policy (for Connect + Sync)</H3>
            <CodeSnippet language="json" code={`{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ExpleoReadOnly",
      "Effect": "Allow",
      "Action": [
        "sts:GetCallerIdentity",
        "ec2:DescribeInstances",
        "ec2:DescribeInstanceStatus",
        "ec2:DescribeSecurityGroups",
        "ec2:DescribeSubnets",
        "ec2:DescribeVpcs",
        "s3:ListAllMyBuckets",
        "s3:GetBucketLocation",
        "iam:ListUsers",
        "lambda:ListFunctions",
        "rds:DescribeDBInstances",
        "cloudwatch:GetMetricStatistics",
        "logs:DescribeLogGroups",
        "logs:FilterLogEvents",
        "ce:GetCostAndUsage",
        "ce:GetCostForecast"
      ],
      "Resource": "*"
    }
  ]
}`} />
            <H3>Additional Permissions (for Resource Actions)</H3>
            <CodeSnippet language="json" code={`{
  "Sid": "ExpleoActions",
  "Effect": "Allow",
  "Action": [
    "ec2:StartInstances",
    "ec2:StopInstances",
    "ec2:RebootInstances",
    "ec2:TerminateInstances",
    "s3:CreateBucket",
    "s3:DeleteBucket",
    "s3:ListBucket"
  ],
  "Resource": "*"
}`} />
            <H3>Bootstrap Permissions (for Infrastructure Provisioning)</H3>
            <CodeSnippet language="json" code={`{
  "Sid": "ExpleoBootstrap",
  "Effect": "Allow",
  "Action": [
    "ec2:CreateVpc", "ec2:CreateSubnet", "ec2:CreateInternetGateway",
    "ec2:AttachInternetGateway", "ec2:CreateRouteTable", "ec2:CreateRoute",
    "ec2:AssociateRouteTable", "ec2:CreateSecurityGroup",
    "ec2:AuthorizeSecurityGroupIngress", "ec2:ModifyVpcAttribute",
    "ec2:CreateTags",
    "iam:CreateRole", "iam:PutRolePolicy",
    "iam:CreateInstanceProfile", "iam:AddRoleToInstanceProfile"
  ],
  "Resource": "*"
}`} />
            <H2>Creating an Access Key</H2>
            <CodeSnippet language="bash" code={`# Via AWS CLI
aws iam create-user --user-name expleo-platform-user
aws iam attach-user-policy \\
  --user-name expleo-platform-user \\
  --policy-arn arn:aws:iam::aws:policy/ReadOnlyAccess
aws iam create-access-key --user-name expleo-platform-user`} />
            <Note type="info">Use the <code className="font-mono">accessKeyId</code> and <code className="font-mono">secretAccessKey</code> from the output when connecting the account in the Cloud Accounts page.</Note>
          </div>
        ),
      },
      {
        id: "aws-api-routes",
        title: "AWS API Routes Reference",
        content: (
          <div>
            <H2>Available Endpoints</H2>
            {[
              { route: "POST /api/cloud/aws/validate", desc: "Validates credentials via STS GetCallerIdentity. Returns accountId and ARN.", body: '{ "accessKeyId": "...", "secretAccessKey": "...", "region": "us-east-1" }' },
              { route: "POST /api/cloud/aws/resources", desc: "Lists EC2 instances, S3 buckets, IAM users, Lambda functions, RDS databases.", body: '{ "accessKeyId": "...", "secretAccessKey": "...", "region": "..." }' },
              { route: "POST /api/cloud/aws/metrics", desc: "Fetches CloudWatch CPU utilisation for specified EC2 instances.", body: '{ "accessKeyId": "...", "secretAccessKey": "...", "region": "...", "instanceIds": ["i-..."] }' },
              { route: "POST /api/cloud/aws/billing", desc: "Returns monthly cost trend, cost by service, and 30-day forecast from Cost Explorer.", body: '{ "accessKeyId": "...", "secretAccessKey": "..." }' },
              { route: "POST /api/cloud/aws/logs", desc: "Lists CloudWatch log groups or fetches filtered log events.", body: '{ "accessKeyId": "...", "secretAccessKey": "...", "region": "...", "logGroupName": "...", "filterPattern": "" }' },
              { route: "POST /api/cloud/aws/actions", desc: "Executes ec2:start, ec2:stop, ec2:reboot, ec2:terminate, s3:create, s3:delete.", body: '{ "accessKeyId": "...", "secretAccessKey": "...", "action": "ec2:start", "params": { "instanceId": "i-..." } }' },
              { route: "POST /api/infra/aws/bootstrap", desc: "Creates VPC, subnets, IGW, route tables, security groups, IAM role + instance profile.", body: '{ "accessKeyId": "...", "secretAccessKey": "...", "region": "...", "name": "my-vpc", "env": "production", "cidr": "10.0.0.0/16" }' },
              { route: "POST /api/infra/heal", desc: "Scans instances against healing rules and auto-remediates.", body: '{ "accessKeyId": "...", "secretAccessKey": "...", "region": "...", "rules": [...], "dryRun": true }' },
              { route: "POST /api/infra/health-check", desc: "Returns health status for all EC2 instances and S3.", body: '{ "accessKeyId": "...", "secretAccessKey": "...", "region": "..." }' },
            ].map(e => (
              <div key={e.route} className="mb-4 p-3 rounded-lg bg-navy-950 border border-white/5">
                <code className="text-xs font-mono text-blue-300">{e.route}</code>
                <p className="text-xs text-slate-500 mt-1">{e.desc}</p>
                <CodeSnippet language="json" code={e.body} />
              </div>
            ))}
          </div>
        ),
      },
    ],
  },
  {
    id: "azure",
    title: "Azure Integration",
    icon: <Cloud size={13} />,
    color: "text-[#0078D4]",
    articles: [
      {
        id: "azure-credentials",
        title: "Azure Credentials Setup",
        content: (
          <div>
            <H2>Create a Service Principal</H2>
            <P>The platform uses Azure Active Directory Service Principal credentials. Create one with the minimum required roles:</P>
            <CodeSnippet language="bash" code={`# Login
az login

# Create a Service Principal with Reader role
az ad sp create-for-rbac \\
  --name "expleo-platform-sp" \\
  --role Reader \\
  --scopes /subscriptions/<SUBSCRIPTION_ID>

# Output:
# {
#   "appId": "<CLIENT_ID>",
#   "password": "<CLIENT_SECRET>",
#   "tenant": "<TENANT_ID>"
# }`} />
            <H3>Additional Roles for Resource Actions</H3>
            <CodeSnippet language="bash" code={`# Add Contributor role for VM management
az role assignment create \\
  --assignee <CLIENT_ID> \\
  --role Contributor \\
  --scope /subscriptions/<SUBSCRIPTION_ID>

# Or scoped to a specific Resource Group only (recommended)
az role assignment create \\
  --assignee <CLIENT_ID> \\
  --role Contributor \\
  --scope /subscriptions/<SUB_ID>/resourceGroups/<RG_NAME>`} />
            <H2>Credential Fields</H2>
            <UL items={[
              "<code class='text-blue-300 font-mono'>clientId</code> — App (Client) ID from the Service Principal",
              "<code class='text-blue-300 font-mono'>clientSecret</code> — Client secret value",
              "<code class='text-blue-300 font-mono'>tenantId</code> — Azure AD Tenant ID",
              "<code class='text-blue-300 font-mono'>subscriptionId</code> — Target Azure Subscription ID",
            ]} />
            <Note type="info">The platform uses <code className="font-mono text-blue-300">@azure/identity</code> ClientSecretCredential, which is the recommended approach for service-to-service authentication.</Note>
          </div>
        ),
      },
      {
        id: "azure-api-routes",
        title: "Azure API Routes Reference",
        content: (
          <div>
            {[
              { route: "POST /api/cloud/azure/validate", desc: "Validates SP credentials by listing resource groups. Returns subscription details." },
              { route: "POST /api/cloud/azure/resources", desc: "Lists Virtual Machines, Storage Accounts, and Resource Groups." },
              { route: "POST /api/infra/azure/bootstrap", desc: "Creates Resource Group, NSG with HTTPS/deny-all rules, VNet with public+private subnets, Reader role assignment." },
              { route: "POST /api/cloud/azure/actions", desc: "Executes vm:start, vm:stop, vm:restart, vm:delete on Azure Virtual Machines." },
            ].map(e => (
              <div key={e.route} className="mb-3 p-3 rounded-lg bg-navy-950 border border-white/5">
                <code className="text-xs font-mono text-blue-300">{e.route}</code>
                <p className="text-xs text-slate-500 mt-1">{e.desc}</p>
              </div>
            ))}
          </div>
        ),
      },
    ],
  },
  {
    id: "gcp",
    title: "GCP Integration",
    icon: <Cloud size={13} />,
    color: "text-[#4285F4]",
    articles: [
      {
        id: "gcp-credentials",
        title: "GCP Credentials Setup",
        content: (
          <div>
            <H2>Create a Service Account</H2>
            <CodeSnippet language="bash" code={`# Set your project
gcloud config set project YOUR_PROJECT_ID

# Create a service account
gcloud iam service-accounts create expleo-platform-sa \\
  --display-name "Expleo Platform Service Account"

# Grant Viewer role (read-only access)
gcloud projects add-iam-policy-binding YOUR_PROJECT_ID \\
  --member="serviceAccount:expleo-platform-sa@YOUR_PROJECT_ID.iam.gserviceaccount.com" \\
  --role="roles/viewer"

# Download the JSON key
gcloud iam service-accounts keys create ./expleo-sa-key.json \\
  --iam-account=expleo-platform-sa@YOUR_PROJECT_ID.iam.gserviceaccount.com`} />
            <H2>Using the Key</H2>
            <P>Open the downloaded <code className="font-mono text-blue-300">expleo-sa-key.json</code> file and paste its full contents into the "Service Account Key (JSON)" field when connecting a GCP account.</P>
            <Note type="warn">Never commit the service account key to version control. The platform keeps it in memory only and never writes it to disk.</Note>
            <H2>Enable Required APIs</H2>
            <CodeSnippet language="bash" code={`gcloud services enable cloudresourcemanager.googleapis.com
gcloud services enable compute.googleapis.com
gcloud services enable iam.googleapis.com
gcloud services enable logging.googleapis.com
gcloud services enable monitoring.googleapis.com`} />
          </div>
        ),
      },
    ],
  },
  {
    id: "alerts",
    title: "Alerts & Notifications",
    icon: <Bell size={13} />,
    color: "text-yellow-400",
    articles: [
      {
        id: "slack-setup",
        title: "Slack Webhook Setup",
        content: (
          <div>
            <H2>Step-by-Step</H2>
            <UL items={[
              "Go to <a href='https://api.slack.com/apps' class='text-blue-400 underline' target='_blank'>api.slack.com/apps</a> and click <strong class='text-slate-300'>Create New App</strong>",
              "Choose <strong class='text-slate-300'>From scratch</strong>, give it a name like 'Expleo Platform'",
              "Under <strong class='text-slate-300'>Features</strong>, select <strong class='text-slate-300'>Incoming Webhooks</strong> and toggle it on",
              "Click <strong class='text-slate-300'>Add New Webhook to Workspace</strong>",
              "Select the channel (e.g. #cloud-alerts) and click <strong class='text-slate-300'>Allow</strong>",
              "Copy the Webhook URL — it looks like <code class='text-blue-300 font-mono'>https://hooks.slack.com/services/T.../B.../...</code>",
              "Paste it into the Alerts page → Webhook Channels → Add Webhook",
            ]} />
            <H2>Message Format</H2>
            <P>Alerts are sent as Slack Block Kit messages with structured sections for severity, provider, resource, region, and a deep-link button back to the platform.</P>
            <CodeSnippet language="bash" code={`# Test your webhook directly
curl -X POST -H 'Content-type: application/json' \\
  --data '{"text":"Test from Expleo Platform"}' \\
  https://hooks.slack.com/services/YOUR/WEBHOOK/URL`} />
          </div>
        ),
      },
      {
        id: "teams-setup",
        title: "Microsoft Teams Webhook Setup",
        content: (
          <div>
            <H2>Step-by-Step</H2>
            <UL items={[
              "Open Microsoft Teams and navigate to the target channel",
              "Click <strong class='text-slate-300'>···</strong> (More options) next to the channel name",
              "Select <strong class='text-slate-300'>Connectors</strong> → search for <strong class='text-slate-300'>Incoming Webhook</strong> → click Configure",
              "Enter a name (<strong class='text-slate-300'>Expleo Cloud Platform</strong>) and optionally upload a logo",
              "Click <strong class='text-slate-300'>Create</strong> and copy the generated webhook URL",
              "Paste the URL into Alerts page → Add Webhook → select Teams",
              "Click <strong class='text-slate-300'>Test</strong> to verify delivery",
            ]} />
            <Note type="info">Teams webhooks send Adaptive Cards (v1.4) with a full-width layout showing severity, provider, resource details, and an action button to open the platform.</Note>
          </div>
        ),
      },
      {
        id: "alerts-api",
        title: "Alerts API Reference",
        content: (
          <div>
            <H3>POST /api/alerts/send</H3>
            <CodeSnippet language="json" code={`{
  "slackWebhookUrl": "https://hooks.slack.com/...",  // optional
  "teamsWebhookUrl": "https://...webhook.office.com/...",  // optional
  "alert": {
    "title": "EC2 CPU spike detected",
    "message": "prod-api-01 CPU at 94% for 5 minutes",
    "severity": "high",       // critical | high | medium | low | info
    "provider": "AWS",
    "resource": "prod-api-01",
    "region": "ap-south-1",
    "timestamp": "2026-02-27T11:00:00Z",
    "link": "https://your-platform.url/monitoring"
  }
}`} />
            <H3>POST /api/alerts/test</H3>
            <P>Sends a predefined test alert to verify the integration is working. Use this after setting up webhooks.</P>
            <CodeSnippet language="bash" code={`curl -X POST http://localhost:3000/api/alerts/test \\
  -H "Content-Type: application/json" \\
  -d '{"slackWebhookUrl":"https://hooks.slack.com/..."}'`} />
          </div>
        ),
      },
    ],
  },
  {
    id: "self-healing",
    title: "Self-Healing Infrastructure",
    icon: <Heart size={13} />,
    color: "text-green-400",
    articles: [
      {
        id: "healing-overview",
        title: "How Self-Healing Works",
        content: (
          <div>
            <H2>Overview</H2>
            <P>The self-healing engine scans your cloud infrastructure against a set of configurable rules and automatically remediates detected issues — without human intervention.</P>
            <H2>Healing Flow</H2>
            <CodeSnippet language="text" code={`1. Trigger: Manual scan, scheduled cron, or incoming CloudWatch alarm
2. Scan:    DescribeInstances → check state, status checks, CPU metrics
3. Match:   Compare results against enabled healing rules
4. Act:     Execute remediation (start / reboot / notify / scale_out)
5. Log:     Record outcome to Remediation Event Log
6. Alert:   Optionally dispatch Slack/Teams notification`} />
            <H2>Available Rules</H2>
            {[
              { condition: "instance_stopped", action: "start", desc: "Auto-starts any EC2 instance found in 'stopped' state. Useful for instances that should always be running." },
              { condition: "status_check_failed", action: "reboot", desc: "Reboots instances where system or instance status checks are failing. Resolves most OS-level issues." },
              { condition: "cpu_high", action: "notify", desc: "Sends an alert when CPU exceeds a configurable threshold (default 85%) for 5+ minutes. Can also trigger scale_out." },
            ].map(r => (
              <div key={r.condition} className="p-3 rounded-lg bg-navy-950 border border-white/5 mb-2">
                <div className="flex items-center gap-2 mb-1">
                  <code className="text-xs font-mono text-blue-300">{r.condition}</code>
                  <span className="text-xs text-slate-600">→</span>
                  <code className="text-xs font-mono text-green-300">{r.action}</code>
                </div>
                <p className="text-xs text-slate-500">{r.desc}</p>
              </div>
            ))}
            <H2>Cooldown Periods</H2>
            <P>Each rule has a configurable cooldown in minutes to prevent rapid-fire remediation loops. Set to 0 for no cooldown (only recommended for notify actions).</P>
            <H2>Dry Run Mode</H2>
            <P>Always test new rules with Dry Run enabled first. The scan runs all checks and reports what it would do, without making any real changes to your infrastructure.</P>
            <Note type="warn">Disable Dry Run only when you have verified the rules are correct and you are ready for automated remediation on live infrastructure.</Note>
          </div>
        ),
      },
      {
        id: "healing-api",
        title: "Self-Healing API Reference",
        content: (
          <div>
            <H3>POST /api/infra/heal</H3>
            <CodeSnippet language="json" code={`{
  "accessKeyId": "...",
  "secretAccessKey": "...",
  "region": "ap-south-1",
  "dryRun": true,
  "rules": [
    {
      "id": "r1",
      "name": "Auto-restart stopped",
      "condition": "instance_stopped",
      "action": "start",
      "enabled": true
    },
    {
      "id": "r2",
      "name": "Alert on CPU > 85%",
      "condition": "cpu_high",
      "threshold": 85,
      "action": "notify",
      "enabled": true
    }
  ]
}`} />
            <H3>POST /api/infra/health-check</H3>
            <P>Returns a health summary for all EC2 instances with state, status checks, and CPU utilisation.</P>
            <CodeSnippet language="json" code={`// Response
{
  "ok": true,
  "summary": { "total": 14, "healthy": 11, "degraded": 2, "unhealthy": 1, "unknown": 0 },
  "items": [
    {
      "resourceId": "i-0abc1234",
      "resourceName": "prod-api-01",
      "resourceType": "ec2",
      "status": "healthy",
      "cpuPct": 42.1,
      "checks": [
        { "name": "Instance state", "status": "pass", "value": "running" },
        { "name": "System status",  "status": "pass", "value": "ok" },
        { "name": "CPU utilisation","status": "pass", "value": "42.1%" }
      ],
      "lastChecked": "2026-02-27T11:00:00.000Z"
    }
  ]
}`} />
          </div>
        ),
      },
    ],
  },
  {
    id: "iac",
    title: "Infrastructure as Code",
    icon: <Layers size={13} />,
    color: "text-purple-400",
    articles: [
      {
        id: "iac-overview",
        title: "Terraform Generation & Apply",
        content: (
          <div>
            <H2>How IaC Works</H2>
            <P>The platform generates production-grade Terraform HCL for your chosen resource type and provider. You can either download the .tf file and apply it manually, or let the platform run terraform via the <code className="font-mono text-blue-300">/api/iac/apply</code> streaming endpoint.</P>
            <H2>Supported Resources</H2>
            <UL items={[
              "<strong class='text-slate-300'>AWS VPC</strong> — VPC, public/private subnets, IGW, route table, security group, IAM role with least-privilege inline policy",
              "<strong class='text-slate-300'>AWS EC2</strong> — Instance with encrypted EBS, IMDSv2 enforced, IAM instance profile",
              "<strong class='text-slate-300'>AWS RDS</strong> — Multi-AZ PostgreSQL/MySQL, encrypted, Secrets Manager password, deletion protection in prod",
              "<strong class='text-slate-300'>AWS EKS</strong> — Cluster with encrypted secrets, managed node group, scoped IAM roles",
              "<strong class='text-slate-300'>Azure VNet</strong> — Resource Group, NSG, VNet with public/private subnets",
              "<strong class='text-slate-300'>Azure VM</strong> — Linux VM with system-assigned managed identity, Premium SSD",
              "<strong class='text-slate-300'>GCP VPC</strong> — VPC network, subnet with flow logs, firewall rules, service account with least-privilege IAM",
            ]} />
            <H2>Install Terraform (for apply)</H2>
            <CodeSnippet language="bash" code={`# macOS
brew install terraform

# Linux
wget https://releases.hashicorp.com/terraform/1.7.0/terraform_1.7.0_linux_amd64.zip
unzip terraform_1.7.0_linux_amd64.zip && sudo mv terraform /usr/local/bin/

# Verify
terraform version`} />
            <Note type="info">If Terraform CLI is not installed, the IaC Apply endpoint gracefully falls back and provides step-by-step CLI instructions for manual apply.</Note>
            <H3>POST /api/iac/generate</H3>
            <CodeSnippet language="json" code={`{
  "provider": "aws",
  "resourceType": "vpc",
  "name": "expleo-prod",
  "region": "ap-south-1",
  "env": "production",
  "config": { "cidr": "10.0.0.0/16" }
}`} />
          </div>
        ),
      },
    ],
  },
];

export default function DocumentationPage() {
  const [activeSection, setActiveSection] = useState("getting-started");
  const [activeArticle, setActiveArticle] = useState("overview");
  const [search, setSearch] = useState("");
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    "getting-started": true,
    "aws": true,
    "azure": false,
    "gcp": false,
    "alerts": false,
    "self-healing": false,
    "iac": false,
  });

  const toggleSection = (id: string) =>
    setExpandedSections(prev => ({ ...prev, [id]: !prev[id] }));

  // Flatten articles for search
  const allArticles = DOC_SECTIONS.flatMap(s => s.articles.map(a => ({ ...a, sectionId: s.id, sectionTitle: s.title })));
  const filtered = search.trim()
    ? allArticles.filter(a => a.title.toLowerCase().includes(search.toLowerCase()))
    : [];

  const currentSection = DOC_SECTIONS.find(s => s.id === activeSection);
  const currentArticle = currentSection?.articles.find(a => a.id === activeArticle);

  return (
    <div className="flex h-full overflow-hidden">
      {/* Sidebar */}
      <div className="w-56 shrink-0 border-r border-white/8 flex flex-col overflow-hidden">
        {/* Search */}
        <div className="p-3 border-b border-white/8">
          <div className="relative">
            <Search size={11} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-600" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search docs…"
              className="w-full bg-navy-950 border border-white/8 text-white text-xs rounded-lg pl-7 pr-3 py-2 outline-none focus:border-gold-500/30 transition-colors" />
          </div>
          {search && filtered.length > 0 && (
            <div className="mt-2 flex flex-col gap-1">
              {filtered.map(a => (
                <button key={`${a.sectionId}-${a.id}`}
                  onClick={() => { setActiveSection(a.sectionId); setActiveArticle(a.id); setSearch(""); }}
                  className="text-left px-2 py-1.5 rounded text-xs text-slate-400 hover:bg-white/5 hover:text-white transition-colors">
                  <span className="text-slate-600 text-xs">{a.sectionTitle} / </span>{a.title}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Nav */}
        <div className="flex-1 overflow-y-auto py-2">
          {DOC_SECTIONS.map(section => (
            <div key={section.id}>
              <button onClick={() => toggleSection(section.id)}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-500 hover:text-slate-300 transition-colors">
                <span className={section.color}>{section.icon}</span>
                <span className="flex-1 text-left">{section.title}</span>
                {expandedSections[section.id] ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
              </button>
              {expandedSections[section.id] && (
                <div className="pl-7 pb-1">
                  {section.articles.map(article => (
                    <button key={article.id}
                      onClick={() => { setActiveSection(section.id); setActiveArticle(article.id); }}
                      className={`w-full text-left px-3 py-1.5 text-xs rounded-lg transition-colors ${
                        activeSection === section.id && activeArticle === article.id
                          ? "text-white bg-white/8"
                          : "text-slate-600 hover:text-slate-400 hover:bg-white/4"
                      }`}>
                      {article.title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-8 max-w-3xl">
        {currentSection && currentArticle && (
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-600 mb-4">
              <span className={currentSection.color}>{currentSection.icon}</span>
              <span>{currentSection.title}</span>
              <ChevronRight size={10} />
              <span className="text-slate-400">{currentArticle.title}</span>
            </div>
            <h1 className="text-lg font-black text-white mb-1">{currentArticle.title}</h1>
            <div className="h-px bg-white/8 mb-6" />
            <div>{currentArticle.content}</div>
          </div>
        )}
      </div>
    </div>
  );
}
