import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ProjectsClient } from "@google-cloud/resource-manager";

export const dynamic = "force-dynamic";

// GCP bootstrap uses resource-manager for project validation
// Full VPC/firewall/SA creation requires @google-cloud/compute which needs separate install
// This route validates and documents what will be created, returning
// the gcloud CLI commands that can be executed to bootstrap the infrastructure.

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const logs: string[] = [];
  const log = (msg: string) => { logs.push(msg); };

  try {
    const {
      serviceAccountKey, projectId,
      name, region = "asia-south1", env = "production", cidr = "10.2.0.0/20",
    } = await req.json();

    if (!serviceAccountKey || !projectId || !name) {
      return NextResponse.json({ error: "serviceAccountKey, projectId, and name are required" }, { status: 400 });
    }

    let keyJson: Record<string, string>;
    try {
      keyJson = typeof serviceAccountKey === "string" ? JSON.parse(serviceAccountKey) : serviceAccountKey;
    } catch {
      return NextResponse.json({ error: "Invalid service account key JSON" }, { status: 400 });
    }

    // Validate project access
    log("Validating GCP project access...");
    const client = new ProjectsClient({ credentials: keyJson });
    const projectResponse = await client.getProject({ name: `projects/${projectId}` });
    const project = projectResponse[0];
    log(`✓ Project verified: ${project.displayName} (${project.projectId})`);
    log(`  State: ${project.state}`);

    // Generate the gcloud CLI commands for full bootstrap
    log("");
    log("Generating bootstrap commands...");

    const outputs: Record<string, string> = {
      project_id: projectId,
      network_name: `${name}-vpc`,
      subnet_name: `${name}-subnet`,
      service_account: `${name}-sa@${projectId}.iam.gserviceaccount.com`,
      region,
    };

    const cliCommands = [
      `# ── GCP Infrastructure Bootstrap for: ${name} ──────────────────`,
      `# Project: ${projectId} | Region: ${region} | Env: ${env}`,
      ``,
      `# 1. Enable required APIs`,
      `gcloud services enable compute.googleapis.com --project=${projectId}`,
      `gcloud services enable iam.googleapis.com --project=${projectId}`,
      `gcloud services enable logging.googleapis.com --project=${projectId}`,
      `gcloud services enable monitoring.googleapis.com --project=${projectId}`,
      ``,
      `# 2. Create VPC network`,
      `gcloud compute networks create ${name}-vpc \\`,
      `  --project=${projectId} \\`,
      `  --subnet-mode=custom`,
      ``,
      `# 3. Create subnet`,
      `gcloud compute networks subnets create ${name}-subnet \\`,
      `  --project=${projectId} \\`,
      `  --network=${name}-vpc \\`,
      `  --region=${region} \\`,
      `  --range=${cidr} \\`,
      `  --enable-flow-logs`,
      ``,
      `# 4. Firewall rules`,
      `gcloud compute firewall-rules create ${name}-allow-https \\`,
      `  --project=${projectId} \\`,
      `  --network=${name}-vpc \\`,
      `  --allow=tcp:443 \\`,
      `  --source-ranges=0.0.0.0/0 \\`,
      `  --target-tags=${name}-server`,
      ``,
      `gcloud compute firewall-rules create ${name}-deny-all-ingress \\`,
      `  --project=${projectId} \\`,
      `  --network=${name}-vpc \\`,
      `  --action=DENY \\`,
      `  --rules=all \\`,
      `  --source-ranges=0.0.0.0/0 \\`,
      `  --priority=65534`,
      ``,
      `# 5. Service Account`,
      `gcloud iam service-accounts create ${name}-sa \\`,
      `  --project=${projectId} \\`,
      `  --display-name="${name} Service Account"`,
      ``,
      `# 6. IAM bindings (least-privilege)`,
      `gcloud projects add-iam-policy-binding ${projectId} \\`,
      `  --member="serviceAccount:${name}-sa@${projectId}.iam.gserviceaccount.com" \\`,
      `  --role="roles/logging.logWriter"`,
      ``,
      `gcloud projects add-iam-policy-binding ${projectId} \\`,
      `  --member="serviceAccount:${name}-sa@${projectId}.iam.gserviceaccount.com" \\`,
      `  --role="roles/monitoring.metricWriter"`,
      ``,
      `# 7. Label the project`,
      `gcloud projects update ${projectId} \\`,
      `  --update-labels=environment=${env},managed-by=expleo-platform`,
    ];

    cliCommands.forEach(c => log(c));
    log("");
    log("✓ GCP bootstrap plan generated successfully!");

    return NextResponse.json({ ok: true, logs, outputs, cliCommands });
  } catch (err: unknown) {
    const msg = (err as Error).message ?? "Unknown error";
    logs.push(`✗ Error: ${msg}`);
    return NextResponse.json({ ok: false, logs, error: msg }, { status: 500 });
  }
}
