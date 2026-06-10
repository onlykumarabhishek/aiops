import { NextRequest, NextResponse } from "next/server";
import { exec } from "child_process";
import { writeFile, mkdir, rm } from "fs/promises";
import { join } from "path";
import { tmpdir } from "os";
import { promisify } from "util";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { cleanRegion } from "@/lib/validate";

export const dynamic = "force-dynamic";

const execAsync = promisify(exec);

async function isTerraformAvailable(): Promise<boolean> {
  try {
    await execAsync("terraform version");
    return true;
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const push = (msg: string) => controller.enqueue(encoder.encode(`data: ${JSON.stringify({ log: msg })}\n\n`));
      const pushError = (msg: string) => controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: msg })}\n\n`));
      const pushDone = (outputs: Record<string, string>) => controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, outputs })}\n\n`));

      try {
        const { terraform, credentials, provider, name } = await req.json();

        if (!terraform) { pushError("No Terraform HCL provided"); controller.close(); return; }

        const hasTerraform = await isTerraformAvailable();
        if (!hasTerraform) {
          push("⚠ Terraform CLI not found on this server.");
          push("📋 Generating infrastructure plan without execution...");
          push("");
          push("To apply this plan:");
          push("  1. Install Terraform: https://developer.hashicorp.com/terraform/install");
          push("  2. Save the generated HCL to main.tf");
          push("  3. Set credentials as environment variables:");
          if (provider === "aws") {
            push("     export AWS_ACCESS_KEY_ID=<your-key>");
            push("     export AWS_SECRET_ACCESS_KEY=<your-secret>");
          } else if (provider === "azure") {
            push("     export ARM_CLIENT_ID=<client-id>");
            push("     export ARM_CLIENT_SECRET=<client-secret>");
            push("     export ARM_TENANT_ID=<tenant-id>");
            push("     export ARM_SUBSCRIPTION_ID=<subscription-id>");
          } else if (provider === "gcp") {
            push("     export GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json");
          }
          push("  4. Run: terraform init && terraform plan && terraform apply -auto-approve");
          pushDone({});
          controller.close();
          return;
        }

        // Create temp workspace
        const workDir = join(tmpdir(), `expleo-iac-${Date.now()}`);
        await mkdir(workDir, { recursive: true });

        try {
          push(`📁 Workspace: ${workDir}`);
          await writeFile(join(workDir, "main.tf"), terraform, "utf-8");
          push("✓ main.tf written");

          // Write tfvars from credentials
          const tfvars: string[] = [];
          if (provider === "aws" && credentials) {
            // AWS uses env vars — write a backend config
            push("✓ AWS credentials configured via environment");
          }
          if (provider === "azure" && credentials?.subscriptionId) {
            tfvars.push(`subscription_id = "${credentials.subscriptionId}"`);
          }
          if (provider === "gcp" && credentials?.projectId) {
            tfvars.push(`project_id = "${credentials.projectId}"`);
          }
          if (tfvars.length > 0) {
            await writeFile(join(workDir, "terraform.tfvars"), tfvars.join("\n"), "utf-8");
            push("✓ terraform.tfvars written");
          }

          // Set provider-specific env vars
          const env: NodeJS.ProcessEnv = { ...process.env };
          if (provider === "aws" && credentials) {
            if (credentials.accessKeyId) env.AWS_ACCESS_KEY_ID = credentials.accessKeyId;
            if (credentials.secretAccessKey) env.AWS_SECRET_ACCESS_KEY = credentials.secretAccessKey;
            if (credentials.region) env.AWS_DEFAULT_REGION = cleanRegion(credentials.region);
          }
          if (provider === "azure" && credentials) {
            if (credentials.clientId) env.ARM_CLIENT_ID = credentials.clientId;
            if (credentials.clientSecret) env.ARM_CLIENT_SECRET = credentials.clientSecret;
            if (credentials.tenantId) env.ARM_TENANT_ID = credentials.tenantId;
            if (credentials.subscriptionId) env.ARM_SUBSCRIPTION_ID = credentials.subscriptionId;
          }

          // terraform init
          push("");
          push("▶ Running: terraform init");
          const initResult = await execAsync("terraform init -no-color", { cwd: workDir, env });
          initResult.stdout.split("\n").filter(Boolean).forEach(l => push(l));
          push("✓ terraform init complete");

          // terraform validate
          push("");
          push("▶ Running: terraform validate");
          const validateResult = await execAsync("terraform validate -no-color", { cwd: workDir, env });
          push(validateResult.stdout.trim());
          push("✓ Validation passed");

          // terraform plan
          push("");
          push("▶ Running: terraform plan");
          const planResult = await execAsync("terraform plan -no-color -out=tfplan", { cwd: workDir, env });
          planResult.stdout.split("\n").filter(Boolean).slice(0, 40).forEach(l => push(l));
          push("✓ Plan complete");

          // terraform apply
          push("");
          push("▶ Running: terraform apply");
          const applyResult = await execAsync("terraform apply -no-color -auto-approve tfplan", { cwd: workDir, env });
          applyResult.stdout.split("\n").filter(Boolean).forEach(l => push(l));
          push("✓ Apply complete");

          // capture outputs
          let outputs: Record<string, string> = {};
          try {
            const outputResult = await execAsync("terraform output -json", { cwd: workDir, env });
            const raw = JSON.parse(outputResult.stdout);
            outputs = Object.fromEntries(
              Object.entries(raw).map(([k, v]) => [k, (v as { value: string }).value])
            );
          } catch (_e) { /* outputs optional */ }

          push("");
          push("🎉 Infrastructure provisioned successfully!");
          pushDone(outputs);
        } finally {
          await rm(workDir, { recursive: true, force: true }).catch(() => {});
        }
      } catch (err: unknown) {
        const msg = (err as Error).message ?? "Unknown error";
        // Extract useful terraform error message
        const cleaned = msg.split("\n").slice(0, 10).join("\n");
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: cleaned })}\n\n`));
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: false })}\n\n`));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
    },
  });
}
